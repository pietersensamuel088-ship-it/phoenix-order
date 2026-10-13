"""Tests for the Phoenix Order Discord Ticket System (settings, bot lifecycle, transcripts, and safety)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from backend.app import bot_sync, discord_tickets_bot
from backend.app.discord_tickets import (
    DEFAULT_TICKET_SETTINGS,
    format_ticket_channel_name,
    validate_ticket_settings,
)
from backend.tests.conftest import login


@pytest.mark.asyncio
async def test_ticket_settings_admin_only_and_defaults(client, staff_setup):
    # Unauthenticated -> 401
    res = await client.get("/api/ticket-settings")
    assert res.status_code == 401

    # Ordinary officer (non-admin) -> 403
    login(client, staff_setup["officer"], [500])
    res = await client.get("/api/ticket-settings")
    assert res.status_code == 403
    res_put = await client.put("/api/ticket-settings", json=DEFAULT_TICKET_SETTINGS)
    assert res_put.status_code == 403

    # Admin -> 200 with exact initial defaults from specification
    login(client, staff_setup["admin"], [900])
    res = await client.get("/api/ticket-settings")
    assert res.status_code == 200
    data = res.json()["settings"]
    assert data["panel_channel_id"] == "1559425944886710393"
    assert data["moderator_role_ids"] == ["1516016434088640544"]
    assert data["admin_role_ids"] == ["1516016434151428186"]
    assert data["log_channel_opened_id"] == "1559560039486726194"
    assert data["log_channel_closed_id"] == "1559560097850458112"
    assert data["log_channel_notes_id"] == "1559560185813663905"

    types_by_name = {t["name"]: t["category_id"] for t in data["ticket_types"]}
    assert types_by_name == {
        "Support": "1559425160988327976",
        "Player Report": "1559425237571870820",
        "Blacklist Appeal": "1559425525972471818",
        "Other": "1559425620956545064",
    }


@pytest.mark.asyncio
async def test_ticket_settings_update_and_validation(client, staff_setup):
    login(client, staff_setup["admin"], [900])

    # Invalid panel channel ID -> 422
    bad_payload = {**DEFAULT_TICKET_SETTINGS, "panel_channel_id": "not-a-snowflake"}
    res = await client.put("/api/ticket-settings", json=bad_payload)
    assert res.status_code == 422

    # Invalid naming format without {id} or {num} -> 422
    bad_naming = {**DEFAULT_TICKET_SETTINGS, "channel_naming_format": "static-ticket-name"}
    res = await client.put("/api/ticket-settings", json=bad_naming)
    assert res.status_code == 422

    # Valid update: add a custom ticket type, disable "Other", change default priority
    updated_types = [
        *DEFAULT_TICKET_SETTINGS["ticket_types"][:3],
        {**DEFAULT_TICKET_SETTINGS["ticket_types"][3], "enabled": False},
        {
            "key": "gang_diplomacy",
            "name": "Gang Diplomacy",
            "category_id": "1559425160988327976",
            "description": "Alliance and diplomacy inquiries",
            "emoji": "🤝",
            "enabled": True,
        },
    ]
    valid_payload = {
        **DEFAULT_TICKET_SETTINGS,
        "default_priority": "High",
        "ticket_types": updated_types,
    }
    res = await client.put("/api/ticket-settings", json=valid_payload)
    assert res.status_code == 200
    saved = res.json()["settings"]
    assert saved["default_priority"] == "High"
    assert len(saved["ticket_types"]) == 5
    assert saved["ticket_types"][3]["enabled"] is False
    assert saved["ticket_types"][4]["name"] == "Gang Diplomacy"

    # Queue panel post action
    post_res = await client.post("/api/ticket-settings/post-panel", json={"channel_id": "1559425944886710393"})
    assert post_res.status_code == 200
    assert post_res.json()["queued"] is True


@pytest.mark.asyncio
async def test_ticket_lifecycle_claims_priority_members_and_closure(sessions):
    # 1. Allocate ticket numbers and allow a member to create multiple tickets
    num1 = await bot_sync.allocate_discord_ticket_number(session_factory=sessions)
    num2 = await bot_sync.allocate_discord_ticket_number(session_factory=sessions)
    assert num1 == 1
    assert num2 == 2

    t1 = await bot_sync.create_discord_ticket(
        ticket_number=num1,
        ticket_code=format_ticket_channel_name("ticket-{id}", num1),
        type_key="support",
        type_name="Support",
        category_id=1559425160988327976,
        channel_id=700001,
        channel_name="ticket-0001",
        creator_id=3001,
        creator_name="PlayerOne",
        creator_avatar=None,
        priority="Medium",
        session_factory=sessions,
    )
    t2 = await bot_sync.create_discord_ticket(
        ticket_number=num2,
        ticket_code=format_ticket_channel_name("ticket-{id}", num2),
        type_key="player_report",
        type_name="Player Report",
        category_id=1559425237571870820,
        channel_id=700002,
        channel_name="ticket-0002",
        creator_id=3001,
        creator_name="PlayerOne",
        creator_avatar=None,
        priority="High",
        session_factory=sessions,
    )
    assert t1["ticket_code"] == "ticket-0001"
    assert t2["ticket_code"] == "ticket-0002"

    # 2. Claiming: only one staff member can claim at a time
    ok, _, claimed = await bot_sync.claim_discord_ticket(700001, 2001, "ModAlpha", session_factory=sessions)
    assert ok is True
    assert claimed["claimed_by_id"] == "2001"

    # Second staff member trying to claim while claimed -> rejected
    ok2, msg2, _ = await bot_sync.claim_discord_ticket(700001, 2002, "ModBravo", session_factory=sessions)
    assert ok2 is False
    assert "already claimed" in msg2

    # Non-claimer non-admin trying to release -> rejected
    ok_rel_bad, _, _ = await bot_sync.release_discord_ticket_claim(
        700001, 2002, "ModBravo", is_admin=False, session_factory=sessions
    )
    assert ok_rel_bad is False

    # Claimer releases claim -> succeeds
    ok_rel, _, released = await bot_sync.release_discord_ticket_claim(
        700001, 2001, "ModAlpha", is_admin=False, session_factory=sessions
    )
    assert ok_rel is True
    assert released["claimed_by_id"] is None

    # Now ModBravo can claim
    ok3, _, claimed2 = await bot_sync.claim_discord_ticket(700001, 2002, "ModBravo", session_factory=sessions)
    assert ok3 is True
    assert claimed2["claimed_by_name"] == "ModBravo"

    # 3. Add & remove members (safeguard: cannot remove ticket owner)
    ok_add, _, added = await bot_sync.record_ticket_member_added(
        700001, 2002, "ModBravo", 4005, "WitnessUser", session_factory=sessions
    )
    assert ok_add is True
    assert any(m["id"] == "4005" for m in added["added_members"])

    ok_rem_owner, rem_msg, _ = await bot_sync.record_ticket_member_removed(
        700001, 2002, "ModBravo", 3001, "PlayerOne", session_factory=sessions
    )
    assert ok_rem_owner is False
    assert "ticket owner" in rem_msg

    ok_rem, _, removed = await bot_sync.record_ticket_member_removed(
        700001, 2002, "ModBravo", 4005, "WitnessUser", session_factory=sessions
    )
    assert ok_rem is True
    assert removed["added_members"] == []

    # 4. Set priority
    ok_prio, _, prio_updated = await bot_sync.set_discord_ticket_priority(
        700001, 2002, "ModBravo", "Critical", session_factory=sessions
    )
    assert ok_prio is True
    assert prio_updated["priority"] == "Critical"

    # 5. Private notes thread
    with_notes = await bot_sync.set_ticket_notes_thread(
        700001, 990001, 2002, "ModBravo", session_factory=sessions
    )
    assert with_notes["notes_thread_id"] == "990001"

    # 6. Close request & cancellation
    now = datetime.now(timezone.utc)
    ok_close, _, pending = await bot_sync.request_discord_ticket_close(
        700001, 2002, "ModBravo", "1h", "Issue resolved with player", now=now, session_factory=sessions
    )
    assert ok_close is True
    assert pending["status"] == "close_pending"
    assert pending["close_delay_seconds"] == 3600

    # Duplicate close request while pending -> rejected
    ok_dup, dup_msg, _ = await bot_sync.request_discord_ticket_close(
        700001, 2002, "ModBravo", "15m", "Duplicate", now=now, session_factory=sessions
    )
    assert ok_dup is False
    assert "already pending" in dup_msg

    # Cancel pending closure
    ok_cancel, _, cancelled = await bot_sync.cancel_discord_ticket_close(
        700001, 3001, "PlayerOne", session_factory=sessions
    )
    assert ok_cancel is True
    assert cancelled["status"] == "open"
    assert cancelled["close_at"] is None


@pytest.mark.asyncio
async def test_transcript_safety_never_deletes_channel_if_transcript_fails(sessions, monkeypatch):
    monkeypatch.setattr(bot_sync, "SessionLocal", sessions)

    num = await bot_sync.allocate_discord_ticket_number(session_factory=sessions)
    now = datetime.now(timezone.utc)
    ticket = await bot_sync.create_discord_ticket(
        ticket_number=num,
        ticket_code="ticket-0001",
        type_key="support",
        type_name="Support",
        category_id=1559425160988327976,
        channel_id=880001,
        channel_name="ticket-0001",
        creator_id=5001,
        creator_name="TicketOwner",
        creator_avatar=None,
        priority="Medium",
        notes_thread_id=889999,
        session_factory=sessions,
    )
    # Schedule closure in the past so timer is expired
    past = now - timedelta(minutes=20)
    await bot_sync.request_discord_ticket_close(
        880001, 5001, "TicketOwner", "15m", "Problem solved", now=past, session_factory=sessions
    )

    due = await bot_sync.due_ticket_closures(now=now, session_factory=sessions)
    assert len(due) == 1

    # Mock a Discord channel and guild where history fails first
    deleted_flag = {"deleted": False}

    class FailingChannel:
        id = 880001

        def history(self, limit=None, oldest_first=True):
            async def _broken():
                raise RuntimeError("Discord API rate-limit / network failure while reading history")
                yield  # pragma: no cover

            return _broken()

        async def delete(self, reason=None):
            deleted_flag["deleted"] = True

    import discord

    # Make isinstance(ch, discord.TextChannel) pass or test via collect_channel_transcript monkeypatch
    async def broken_collect(guild, channel, t, cfg):
        raise RuntimeError("Simulated transcript collection error")

    monkeypatch.setattr(discord_tickets_bot, "collect_channel_transcript", broken_collect)

    fake_guild = SimpleNamespace(
        get_channel=lambda cid: FailingChannel(),
        fetch_channel=lambda cid: None,
    )
    result = await discord_tickets_bot.archive_and_close_ticket(fake_guild, due[0])
    assert result is False
    assert deleted_flag["deleted"] is False

    # Ticket must still be close_pending (NOT closed) and last_close_error recorded
    still_pending = await bot_sync.get_ticket_by_channel(880001, session_factory=sessions)
    assert still_pending["status"] == "close_pending"
    assert still_pending["transcript_saved"] is False
    assert "Simulated transcript collection error" in (still_pending["last_close_error"] or "")

    # Now restore successful transcript collection with conversation messages + private staff notes
    sample_messages = [
        {
            "id": "101",
            "author_id": "5001",
            "author_name": "ticketowner",
            "author_display_name": "TicketOwner",
            "author_avatar": None,
            "is_bot": False,
            "is_staff": False,
            "content": "Hello, I need help with my printer payout.",
            "attachments": [{"id": "1", "filename": "screenshot.png", "url": "https://cdn.discordapp.com/screenshot.png", "size": 2048}],
            "embeds": [],
            "created_at": now.isoformat(),
            "edited_at": None,
        },
        {
            "id": "102",
            "author_id": "2001",
            "author_name": "modalpha",
            "author_display_name": "ModAlpha",
            "author_avatar": None,
            "is_bot": False,
            "is_staff": True,
            "content": "I have checked the logs and credited your account.",
            "attachments": [],
            "embeds": [],
            "created_at": now.isoformat(),
            "edited_at": None,
        },
    ]
    sample_notes = [
        {
            "id": "901",
            "author_id": "2001",
            "author_name": "modalpha",
            "author_display_name": "ModAlpha",
            "author_avatar": None,
            "is_bot": False,
            "is_staff": True,
            "content": "Internal staff note: verified in payout round #42.",
            "attachments": [],
            "embeds": [],
            "created_at": now.isoformat(),
            "edited_at": None,
        }
    ]

    async def working_collect(guild, channel, t, cfg):
        return sample_messages, sample_notes

    monkeypatch.setattr(discord_tickets_bot, "collect_channel_transcript", working_collect)
    ok_archive = await discord_tickets_bot.archive_and_close_ticket(fake_guild, due[0])
    assert ok_archive is True

    # Verify closed ticket cannot be reopened or claimed
    closed_ticket = await bot_sync.get_ticket_by_channel(880001, session_factory=sessions)
    assert closed_ticket["status"] == "closed"
    assert closed_ticket["transcript_saved"] is True
    assert closed_ticket["message_count"] == 2
    assert closed_ticket["notes_count"] == 1
    assert len(closed_ticket["messages"]) == 2
    assert len(closed_ticket["staff_notes_messages"]) == 1

    ok_reopen, reopen_msg, _ = await bot_sync.cancel_discord_ticket_close(
        880001, 5001, "TicketOwner", session_factory=sessions
    )
    assert ok_reopen is False
    assert "cannot be reopened" in reopen_msg


@pytest.mark.asyncio
async def test_transcripts_api_admin_only_and_search(client, staff_setup, sessions):
    # Seed a closed ticket with messages and separated private staff notes
    now = datetime.now(timezone.utc)
    t = await bot_sync.create_discord_ticket(
        ticket_number=10,
        ticket_code="ticket-0010",
        type_key="blacklist_appeal",
        type_name="Blacklist Appeal",
        category_id=1559425525972471818,
        channel_id=910010,
        channel_name="ticket-0010",
        creator_id=7777,
        creator_name="AppealingMember",
        creator_avatar=None,
        priority="High",
        session_factory=sessions,
    )
    await bot_sync.request_discord_ticket_close(
        910010, 1, "Admin", "1h", "Appeal reviewed and approved", now=now - timedelta(hours=2), session_factory=sessions
    )
    await bot_sync.save_ticket_transcript_and_close(
        ticket_id=t["id"],
        messages=[
            {
                "id": "m1",
                "author_id": "7777",
                "author_name": "appealing",
                "author_display_name": "AppealingMember",
                "content": "Here is my video evidence for the appeal.",
                "attachments": [{"filename": "appeal_clip.mp4", "url": "https://example.com/appeal_clip.mp4", "size": 102400}],
                "created_at": now.isoformat(),
            }
        ],
        staff_notes_messages=[
            {
                "id": "n1",
                "author_id": "1",
                "author_name": "admin",
                "author_display_name": "Admin",
                "content": "CONFIDENTIAL STAFF NOTE: Senior leadership approved removal.",
                "attachments": [],
                "created_at": now.isoformat(),
            }
        ],
        closed_by_id=1,
        closed_by_name="Admin",
        now=now,
        session_factory=sessions,
    )

    # Non-admin officer -> 403 on both list and detail endpoints
    login(client, staff_setup["officer"], [500])
    res_forbidden = await client.get("/api/discord-tickets/transcripts")
    assert res_forbidden.status_code == 403
    res_detail_forbidden = await client.get("/api/discord-tickets/transcripts/ticket-0010")
    assert res_detail_forbidden.status_code == 403

    # Admin -> 200 with search, filters, and separated private staff notes
    login(client, staff_setup["admin"], [900])
    res_list = await client.get("/api/discord-tickets/transcripts?type_key=blacklist_appeal&priority=High")
    assert res_list.status_code == 200
    body = res_list.json()
    assert body["total"] == 1
    assert body["items"][0]["ticket_code"] == "ticket-0010"
    assert body["items"][0]["message_count"] == 1
    assert body["items"][0]["notes_count"] == 1

    # Detail view has messages and staff_notes_messages clearly separated
    res_detail = await client.get("/api/discord-tickets/transcripts/ticket-0010")
    assert res_detail.status_code == 200
    detail = res_detail.json()
    assert len(detail["messages"]) == 1
    assert detail["messages"][0]["attachments"][0]["filename"] == "appeal_clip.mp4"
    assert len(detail["staff_notes_messages"]) == 1
    assert "CONFIDENTIAL STAFF NOTE" in detail["staff_notes_messages"][0]["content"]
    # Ensure private note is NOT in conversation messages
    assert all("CONFIDENTIAL STAFF NOTE" not in m["content"] for m in detail["messages"])


@pytest.mark.asyncio
async def test_ticket_activity_logging_and_close_now_button(client, staff_setup):
    # 1. Check TicketClosePendingView has both Cancel Closure and Close Now buttons
    view = discord_tickets_bot.TicketClosePendingView()
    button_custom_ids = [item.custom_id for item in view.children if hasattr(item, "custom_id")]
    assert "po_ticket:btn_cancel_close" in button_custom_ids
    assert "po_ticket:btn_close_now" in button_custom_ids

    # 2. Check format_ticket_duration helper
    assert discord_tickets_bot.format_ticket_duration(45) == "45s"
    assert discord_tickets_bot.format_ticket_duration(125) == "2m 5s"
    assert discord_tickets_bot.format_ticket_duration(3665) == "1h 1m 5s"
    assert discord_tickets_bot.format_ticket_duration(90061) == "1d 1h 1m 1s"

    # 3. Test mock logging dispatch without crashing
    sent_opened_embeds = []
    sent_notes_embeds = []
    sent_closed_embeds = []

    class MockChannel:
        def __init__(self, ch_id, store):
            self.id = ch_id
            self.name = f"channel-{ch_id}"
            self.mention = f"<#{ch_id}>"
            self.store = store

        async def send(self, *args, **kwargs):
            if "embed" in kwargs:
                self.store.append(kwargs["embed"])
            return SimpleNamespace(id=123)

    opened_ch = MockChannel(1559560039486726194, sent_opened_embeds)
    notes_ch = MockChannel(1559560185813663905, sent_notes_embeds)
    closed_ch = MockChannel(1559560097850458112, sent_closed_embeds)

    channels_map = {
        1559560039486726194: opened_ch,
        1559560185813663905: notes_ch,
        1559560097850458112: closed_ch,
    }

    mock_guild = SimpleNamespace(
        id=1000,
        get_channel=lambda cid: channels_map.get(cid),
        fetch_channel=lambda cid: channels_map.get(cid),
    )

    mock_user = SimpleNamespace(
        id=7777,
        name="testuser",
        display_name="Test User",
        mention="<@7777>",
    )
    mock_staff = SimpleNamespace(
        id=9999,
        name="staffmember",
        display_name="Staff Member",
        mention="<@9999>",
    )
    mock_thread = SimpleNamespace(
        id=5555,
        name="staff-notes-0001",
        mention="<#5555>",
    )
    sample_ticket = {
        "id": 1,
        "ticket_number": 1,
        "ticket_code": "ticket-0001",
        "type_name": "Support",
        "creator_id": 7777,
        "creator_name": "Test User",
        "claimed_by_discord_id": 9999,
        "claimed_by_name": "Staff Member",
        "priority": "High",
        "created_at": (datetime.now(timezone.utc) - timedelta(hours=2, minutes=15)).isoformat(),
        "close_reason": "Issue fully solved",
        "added_members": [{"id": "8888", "name": "Helper"}],
    }

    # Dispatch opened log
    await discord_tickets_bot.send_ticket_opened_log(
        mock_guild, sample_ticket, mock_user, opened_ch, DEFAULT_TICKET_SETTINGS
    )
    assert len(sent_opened_embeds) == 1
    assert "Ticket Opened — #1" in sent_opened_embeds[0].title

    # Dispatch notes created log
    await discord_tickets_bot.send_ticket_notes_created_log(
        mock_guild, sample_ticket, mock_staff, mock_thread, opened_ch, DEFAULT_TICKET_SETTINGS
    )
    assert len(sent_notes_embeds) == 1
    assert "Ticket Notes Created — #1" in sent_notes_embeds[0].title

    # Dispatch closed log
    await discord_tickets_bot.send_ticket_closed_log(
        mock_guild, sample_ticket, 9999, "Staff Member", DEFAULT_TICKET_SETTINGS
    )
    assert len(sent_closed_embeds) == 1
    assert "Ticket Closed — #1" in sent_closed_embeds[0].title
    # Check that time open, participants, and closed by are in the fields
    field_names = [f.name for f in sent_closed_embeds[0].fields]
    assert "Time Open" in field_names
    assert "Closed By" in field_names
    assert "Ticket Owner" in field_names
    assert "Claimed By" in field_names
    assert "Additional Members" in field_names
    assert "Closure Reason" in field_names

