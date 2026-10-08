"""Behaviour of the main API endpoints against an in-memory database."""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from backend.app import main, meetings
from backend.app.models import Announcement, AuditLog, Loa, ManagedAction, Member, Setting, Ticket

from .conftest import add_member, login

UTC = timezone.utc


async def actions(db, name=None):
    query = select(ManagedAction).order_by(ManagedAction.id)
    if name:
        query = query.where(ManagedAction.action == name)
    return (await db.scalars(query)).all()


# --- members & ranks -------------------------------------------------------------------

async def test_members_list_and_filters(client, db, staff_setup):
    db.add(Loa(member_id=3, reason="away", ends_at=datetime.now(UTC) + timedelta(days=3), active=True))
    await db.commit()
    login(client, staff_setup["officer"])
    rows = (await client.get("/api/members")).json()
    assert {r["discord_id"] for r in rows} == {"1", "2", "3", "4"}
    recruit = next(r for r in rows if r["discord_id"] == "3")
    assert recruit["rank"]["name"] == "Recruit" and recruit["loa"] is True and recruit["blacklisted"] is False
    assert [r["discord_id"] for r in (await client.get("/api/members", params={"loa": True})).json()] == ["3"]
    assert [r["discord_id"] for r in (await client.get("/api/members", params={"rank": 500})).json()] == ["2"]
    assert [r["discord_id"] for r in (await client.get("/api/members", params={"q": "cler"})).json()] == ["4"]


async def test_member_profile_404(client, staff_setup):
    login(client, staff_setup["officer"])
    assert (await client.get("/api/members/999")).status_code == 404


@pytest.mark.parametrize("target,new_role,action,status", [
    (3, 300, "promote", 202),   # recruit (10) -> clerk (30), below the officer (50)
    (3, 500, "promote", 403),   # to the officer's own rank
    (3, 900, "promote", 403),   # above the officer
    (1, 100, "demote", 403),    # the admin outranks the officer
    (2, 100, "demote", 400),    # own rank
    (4, 300, "promote", 400),   # already that rank: not a promotion
    (4, 100, "demote", 202),
    (3, 300, "demote", 400),    # higher rank is not a demotion
])
async def test_rank_changes_respect_hierarchy(client, db, staff_setup, target, new_role, action, status):
    login(client, staff_setup["officer"])
    response = await client.post(f"/api/members/{target}/{action}", json={"new_rank_role_id": new_role, "reason": "Rank review"})
    assert response.status_code == status, response.text
    assert len(await actions(db, action)) == (1 if status == 202 else 0)


async def test_rank_change_needs_members_rank(client, staff_setup):
    login(client, staff_setup["clerk"])
    response = await client.post("/api/members/3/promote", json={"new_rank_role_id": 300, "reason": "Rank review"})
    assert response.status_code == 403


async def test_rank_change_for_member_without_synced_roles(client, db, staff_setup):
    # Regression: a member row with discord_roles NULL crashed with a 500 (in_(None)).
    member = Member(discord_id=60, username="new", display_name="New", discord_roles=None)
    db.add(member)
    await db.commit()
    login(client, staff_setup["officer"])
    response = await client.post("/api/members/60/promote", json={"new_rank_role_id": 100, "reason": "Welcome"})
    assert response.status_code == 202


async def test_rank_change_validates_input(client, staff_setup):
    login(client, staff_setup["officer"])
    assert (await client.post("/api/members/3/promote", json={"new_rank_role_id": 300, "reason": "x"})).status_code == 422
    assert (await client.post("/api/members/3/promote", json={"new_rank_role_id": 12345, "reason": "Rank review"})).status_code == 404


async def test_upsert_rank(client, db, staff_setup):
    login(client, staff_setup["admin"])
    payload = {"discord_role_id": 950, "name": "Council", "position": 95, "staff_access": True, "permissions": ["members.read"], "active": True}
    assert (await client.put("/api/ranks/950", json=payload)).json()["ok"] is True
    assert (await client.put("/api/ranks/951", json=payload)).status_code == 400  # path/body mismatch
    taken = {**payload, "discord_role_id": 952, "position": 90}
    assert (await client.put("/api/ranks/952", json=taken)).status_code == 409


# --- action status ---------------------------------------------------------------------

async def test_action_status_only_for_its_owner(client, db, staff_setup):
    login(client, staff_setup["admin"])
    action_id = (await client.post("/api/blacklists/sync")).json()["action_id"]
    status = (await client.get(f"/api/actions/{action_id}")).json()
    assert status == {"id": action_id, "action": "blacklist_sync", "status": "pending", "error": None, "result": None}
    from .conftest import add_rank
    await add_rank(db, 600, 60, permissions=["blacklist.manage"])
    await add_member(db, 6, [600])
    login(client, 6)
    assert (await client.get(f"/api/actions/{action_id}")).status_code == 404


# --- blacklists & LOAs -----------------------------------------------------------------

async def test_blacklist_request_validation(client, db, staff_setup):
    login(client, staff_setup["admin"])
    assert (await client.post("/api/blacklists", json={"steam_id64": "123", "reason": "Griefing"})).status_code == 422
    assert (await client.post("/api/blacklists", json={"steam_id64": "76561198000000000", "reason": "Griefing"})).status_code == 202
    (row,) = await actions(db, "blacklist")
    assert row.payload == {"steam_id64": "76561198000000000", "reason": "Griefing", "in_game_name": None}


async def test_loa_create_validation(client, db, staff_setup):
    from .conftest import add_rank
    await add_rank(db, 650, 65, permissions=["loa.manage"])
    await add_member(db, 65, [650])
    login(client, 65)
    start = datetime(2026, 11, 1, tzinfo=UTC)
    body = {"member_id": 3, "reason": "Holiday", "starts_at": start.isoformat(), "ends_at": (start + timedelta(days=5)).isoformat()}
    assert (await client.post("/api/loas", json={**body, "ends_at": start.isoformat()})).status_code == 422
    assert (await client.post("/api/loas", json={**body, "starts_at": "2026-11-01T00:00:00"})).status_code == 422  # no timezone
    assert (await client.post("/api/loas", json={**body, "member_id": 999})).status_code == 404
    assert (await client.post("/api/loas", json=body)).status_code == 202
    db.add(Loa(member_id=3, reason="away", ends_at=start, active=True))
    await db.commit()
    assert (await client.post("/api/loas", json=body)).status_code == 409


async def test_member_loa_request(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    start = datetime(2026, 11, 1, tzinfo=UTC)
    body = {"reason": "Exams", "starts_at": start.isoformat(), "ends_at": (start + timedelta(days=5)).isoformat()}
    response = await client.post("/api/member/loa", json=body)
    assert response.status_code == 202
    (row,) = await actions(db, "loa_create")
    assert row.actor_id == row.target_id == 3
    assert await db.scalar(select(AuditLog).where(AuditLog.action == "member_loa_request"))


# --- base info -------------------------------------------------------------------------

async def test_base_info_update_needs_admin_and_a_field(client, db, staff_setup):
    login(client, staff_setup["officer"])
    assert (await client.put("/api/base-info", json={"party_name": "P", "reason": "New season"})).status_code == 403
    login(client, staff_setup["admin"])
    assert (await client.put("/api/base-info", json={"reason": "New season"})).status_code == 422
    assert (await client.put("/api/base-info", json={"party_name": "P", "reason": "New season"})).status_code == 202
    (row,) = await actions(db, "base_update")
    assert row.payload == {"party_name": "P", "reason": "New season"}


# --- tickets ---------------------------------------------------------------------------

async def test_ticket_audit_names_the_author(client, db, staff_setup):
    # Regression: the audit reason read user["display_name"], which is never set, so it always showed the raw ID.
    login(client, staff_setup["recruit"])
    response = await client.post("/api/member/tickets", json={"category": "general_ticket", "title": "Help me", "description": "Something broke"})
    assert response.status_code == 201
    audit = await db.scalar(select(AuditLog).where(AuditLog.action == "ticket_created"))
    assert audit.reason == "New general ticket ticket submitted by Recruit"
    assert audit.actor_id == 3


async def test_anonymous_ticket_never_reveals_the_author(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    ticket_id = (await client.post("/api/member/tickets", json={"category": "report_officer", "title": "Abuse", "description": "Officer abused power", "is_anonymous": True})).json()["id"]
    reply = await client.post(f"/api/member/tickets/{ticket_id}/reply", json={"text": "More details"})
    assert reply.status_code == 200
    created = await db.scalar(select(AuditLog).where(AuditLog.action == "ticket_created"))
    assert created.actor_id is None and "Recruit" not in created.reason

    login(client, staff_setup["officer"])
    (ticket,) = (await client.get("/api/admin/tickets")).json()
    assert ticket["author_id"] is None and ticket["author"] is None
    # Regression: the member's reply carried "sender_id": "3", unmasking the reporter to every staff member.
    assert ticket["messages"][0]["sender_id"] is None
    assert ticket["messages"][0]["sender_name"] == "Anonymous"


async def test_anonymous_tickets_saved_before_the_fix_are_masked(client, db, staff_setup):
    db.add(Ticket(category="anonymous", title="Old", description="Old report", is_anonymous=True, author_id=3, status="open",
                  messages=[{"sender_id": "3", "sender_name": "Anonymous", "is_staff": False, "text": "hi", "at": "2026-01-01T00:00:00+00:00"},
                            {"sender_id": "2", "sender_name": "Officer (Staff)", "is_staff": True, "text": "ok", "at": "2026-01-01T00:01:00+00:00"}]))
    await db.commit()
    login(client, staff_setup["officer"])
    (ticket,) = (await client.get("/api/admin/tickets")).json()
    assert [m["sender_id"] for m in ticket["messages"]] == [None, "2"]


async def test_named_ticket_replies_keep_the_sender(client, staff_setup):
    login(client, staff_setup["recruit"])
    ticket_id = (await client.post("/api/member/tickets", json={"category": "suggestion", "title": "Idea", "description": "More events"})).json()["id"]
    messages = (await client.post(f"/api/member/tickets/{ticket_id}/reply", json={"text": "Also this"})).json()["messages"]
    assert messages[0]["sender_id"] == "3" and messages[0]["sender_name"] == "Recruit"


async def test_members_cannot_reply_to_other_tickets(client, db, staff_setup):
    db.add(Ticket(category="suggestion", title="Theirs", description="Not yours", author_id=1, status="open", messages=[]))
    await db.commit()
    login(client, staff_setup["recruit"])
    assert (await client.post("/api/member/tickets/1/reply", json={"text": "hi"})).status_code == 404
    assert (await client.get("/api/member/tickets")).json() == []


async def test_staff_ticket_flow(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    ticket_id = (await client.post("/api/member/tickets", json={"category": "general_ticket", "title": "Help me", "description": "Something broke"})).json()["id"]
    login(client, staff_setup["officer"])
    reply = (await client.post(f"/api/admin/tickets/{ticket_id}/reply", json={"text": "On it"})).json()
    assert reply["status"] == "in_progress"
    closed = await client.patch(f"/api/admin/tickets/{ticket_id}/status", json={"status": "closed", "staff_notes": "done"})
    assert closed.json() == {"ok": True, "status": "closed", "staff_notes": "done"}
    assert (await client.patch(f"/api/admin/tickets/{ticket_id}/status", json={"status": "bogus"})).status_code == 422
    login(client, staff_setup["recruit"])
    assert (await client.post(f"/api/member/tickets/{ticket_id}/reply", json={"text": "thanks"})).status_code == 400


# --- channel settings ------------------------------------------------------------------

async def test_channel_settings_round_trip(client, db, staff_setup):
    db.add(Setting(key="channel_defaults", value={"announcement_channel_id": "111111111111111111"}))
    await db.commit()
    login(client, staff_setup["admin"])
    saved = await client.put("/api/channel-settings", json={"values": {"announcement_channel_id": "222222222222222222"}})
    assert saved.json() == {"ok": True, "changed": ["announcement_channel_id"]}
    settings = (await client.get("/api/channel-settings")).json()
    item = next(s for s in settings["settings"] if s["key"] == "announcement_channel_id")
    assert item["default"] == "111111111111111111" and item["value"] == "222222222222222222"
    assert settings["bot_reported"] is True


async def test_channel_settings_empty_string_resets_to_default(client, db, staff_setup):
    # Regression: "" (an emptied input) failed the digit check with a 422 instead of resetting the override.
    db.add(Setting(key="channel_overrides", value={"welcome_channel_id": "333333333333333333"}))
    await db.commit()
    login(client, staff_setup["admin"])
    response = await client.put("/api/channel-settings", json={"values": {"welcome_channel_id": ""}})
    assert response.status_code == 200
    assert response.json()["changed"] == ["welcome_channel_id"]
    db.expire_all()
    assert (await db.get(Setting, "channel_overrides")).value == {}


@pytest.mark.parametrize("value", ["abc", "12 34", "²²²²²²²²²²²²²²²²²²", "-1", "1"])
async def test_channel_settings_reject_non_ids(client, staff_setup, value):
    # "²" passes str.isdigit() but the bot's int() rejects it, so it used to be saved and silently ignored.
    login(client, staff_setup["admin"])
    response = await client.put("/api/channel-settings", json={"values": {"welcome_channel_id": value}})
    assert response.status_code == 422


async def test_channel_settings_reject_unknown_keys(client, staff_setup):
    login(client, staff_setup["admin"])
    response = await client.put("/api/channel-settings", json={"values": {"token": "1"}})
    assert response.status_code == 422


# --- announcements ---------------------------------------------------------------------

async def test_public_announcements_hide_meeting_notes_and_drafts(client, db):
    # Regression: the unauthenticated list included meeting notes (rank changes, kicks and their reasons).
    now = datetime.now(UTC)
    db.add_all([
        Announcement(title="Hello", body="Public news", published=True, kind="general", author_id=1, published_at=now),
        Announcement(title="Meeting", body="Kicked X for Y", published=True, kind="meeting", author_id=1, published_at=now),
        Announcement(title="Draft", body="Not yet", published=False, kind="general", author_id=1),
    ])
    await db.commit()
    rows = (await client.get("/api/announcements")).json()
    assert [r["title"] for r in rows] == ["Hello"]


async def test_announcement_lifecycle(client, db, staff_setup):
    login(client, staff_setup["admin"])
    created = (await client.post("/api/announcements", json={"title": "News", "body": "Big news", "published": True})).json()
    assert created["discord"] is None and created["rank_changes"] is None
    assert created["audit_id"].startswith("PO-AUD-")
    no_channel = (await client.patch(f"/api/announcements/{created['id']}", json={"title": "News", "body": "Bigger news", "published": True, "post_to": "announcement_channel_id"})).json()
    assert no_channel["discord"]["ok"] is False  # no channel configured yet
    db.add(Setting(key="channel_defaults", value={"announcement_channel_id": "111111111111111111"}))
    await db.commit()
    queued = (await client.patch(f"/api/announcements/{created['id']}", json={"title": "News", "body": "Bigger news", "published": True, "post_to": "announcement_channel_id"})).json()
    assert queued["discord"]["queued"] is True
    unknown = (await client.patch(f"/api/announcements/{created['id']}", json={"title": "News", "body": "Bigger news", "published": True, "post_to": "welcome_channel_id"})).json()
    assert unknown["discord"] == {"ok": False, "error": "Unknown announcement channel."}
    assert (await client.delete(f"/api/announcements/{created['id']}")).status_code == 200
    assert (await client.delete(f"/api/announcements/{created['id']}")).status_code == 404


async def test_meeting_notes_queue_rank_changes_once(client, db, staff_setup):
    login(client, staff_setup["admin"])
    details = {"promotions": [{"member_id": "3", "member": "Recruit", "to_id": "500", "to": "Officer"},
                              {"member_id": "", "member": "Typed name", "to_id": "", "to": "Something"},
                              {"member_id": "1", "member": "Admin", "to_id": "500", "to": "Officer"},
                              {"member_id": "999", "member": "Ghost", "to_id": "500", "to": "Officer"}]}
    body = {"title": "Week 40", "body": "Notes", "published": True, "kind": "meeting", "details": details}
    first = (await client.post("/api/announcements", json=body)).json()["rank_changes"]
    assert first["queued"] == 1
    assert first["failed"] == ["Admin: you cannot change your own rank", "Ghost: not in the Discord"]
    second = (await client.patch("/api/announcements/1", json=body)).json()["rank_changes"]
    assert second["queued"] == 0 and second["already"] == 1
    assert len(await actions(db, "promote")) == 1


# --- wheels ----------------------------------------------------------------------------

async def test_wheels(client, staff_setup):
    login(client, staff_setup["officer"])
    wheel = (await client.post("/api/wheels", json={"title": "Giveaway", "names": ["a", "b"]})).json()
    client.cookies.clear()
    public = await client.get(f"/api/wheels/{wheel['id']}")
    assert public.status_code == 200 and public.json()["names"] == ["a", "b"]
    assert (await client.post(f"/api/wheels/{wheel['id']}/winners", json={"name": "a"})).status_code == 401
    login(client, staff_setup["officer"])
    winners = (await client.post(f"/api/wheels/{wheel['id']}/winners", json={"name": "a"})).json()["winners"]
    assert [w["name"] for w in winners] == ["a"]
    assert (await client.get("/api/wheels/nope")).status_code == 404


# --- meeting forms ---------------------------------------------------------------------

@pytest.fixture
def forms_open(monkeypatch):
    original = meetings.schedule_info
    monkeypatch.setattr(meetings, "schedule_info", lambda now=None, cfg=None: original(datetime(2026, 10, 8, 10, tzinfo=UTC), cfg))
    monkeypatch.setattr(main, "meetings_reminder_role", lambda: 0)  # the recipient count uses a PostgreSQL JSONB query


@pytest.fixture
def forms_closed(monkeypatch):
    original = meetings.schedule_info
    monkeypatch.setattr(meetings, "schedule_info", lambda now=None, cfg=None: original(datetime(2026, 10, 9, 21, 30, tzinfo=UTC), cfg))


async def test_meeting_form_flow(client, db, staff_setup, forms_open):
    login(client, staff_setup["recruit"])
    assert (await client.put("/api/member/meeting-form", json={"attendance": "no"})).status_code == 422
    saved = (await client.put("/api/member/meeting-form", json={"attendance": "yes", "topics": "  Events  ", "concerns": "   "})).json()
    assert saved["meeting_date"] == "2026-10-09" and saved["topics"] == "Events" and saved["concerns"] is None
    current = (await client.get("/api/member/meeting-form")).json()
    assert current["form"]["id"] == saved["id"]

    from .conftest import add_rank
    await add_rank(db, 550, 55, permissions=["meetings.manage"])
    await add_member(db, 55, [550])
    login(client, 55)
    listing = (await client.get("/api/meeting-forms")).json()
    assert [f["member"]["display_name"] for f in listing["forms"]] == ["Recruit"]
    reviewed = (await client.patch(f"/api/meeting-forms/{saved['id']}", json={"status": "approved", "staff_note": " ok "})).json()
    assert reviewed["status"] == "approved" and reviewed["staff_note"] == "ok"

    login(client, staff_setup["recruit"])
    assert (await client.put("/api/member/meeting-form", json={"attendance": "maybe"})).status_code == 409  # locked after review


async def test_meeting_form_closed_during_meeting(client, staff_setup, forms_closed):
    login(client, staff_setup["recruit"])
    assert (await client.put("/api/member/meeting-form", json={"attendance": "yes"})).status_code == 409


# --- steam linking ---------------------------------------------------------------------

async def test_steam_link_and_unlink(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    assert (await client.put("/api/member/steam", json={"steam": "not a steam id"})).status_code == 400
    linked = (await client.put("/api/member/steam", json={"steam": "https://steamcommunity.com/profiles/76561198000000001/"})).json()
    assert linked["steam_id64"] == "76561198000000001" and linked["blacklisted"] is False
    login(client, staff_setup["clerk"])
    assert (await client.put("/api/member/steam", json={"steam": "76561198000000001"})).status_code == 409  # someone else's

    login(client, staff_setup["officer"])
    assert (await client.post("/api/members/3/steam/unlink", json={"reason": "Wrong account"})).json() == {"ok": True}
    assert (await client.post("/api/members/3/steam/unlink", json={"reason": "Wrong account"})).status_code == 409
    audit = await db.scalar(select(AuditLog).where(AuditLog.action == "steam_unlinked_by_staff"))
    assert audit.old_value["steam_id64"] == "76561198000000001"


async def test_staff_sets_game_name(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    assert (await client.put("/api/members/3/game-name", json={"game_name": "Bob"})).status_code == 403
    login(client, staff_setup["officer"])
    assert (await client.put("/api/members/999/game-name", json={"game_name": "Bob"})).status_code == 404
    assert (await client.put("/api/members/3/game-name", json={"game_name": "Bob [TAG]"})).json() == {"game_name": "Bob"}
    audit = await db.scalar(select(AuditLog).where(AuditLog.action == "game_name_set"))
    assert audit.old_value == {"game_name": None} and audit.new_value == {"game_name": "Bob"}
