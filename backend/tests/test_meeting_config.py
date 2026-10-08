"""Meeting config, custom meetings and test DM endpoints."""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from backend.app.models import ManagedAction, Setting
from .conftest import login

UTC = timezone.utc


@pytest.fixture
async def admin(client, staff_setup):
    login(client, staff_setup["admin"], [900])


def future(h=2):
    return (datetime.now(UTC) + timedelta(hours=h)).isoformat()


async def test_settings_round_trip(client, admin):
    r = await client.put("/api/meeting/settings", json={"weekday": 0, "time": "20:00", "reminder_minutes": 30})
    assert r.status_code == 200
    got = (await client.get("/api/meeting/settings")).json()
    assert got["weekday"] == 0 and got["time"] == "20:00" and got["reminder_minutes"] == 30


@pytest.mark.parametrize("body", [{"weekday": 9, "time": "20:00", "reminder_minutes": 30}, {"weekday": 1, "time": "25:00", "reminder_minutes": 30}, {"weekday": 1, "time": "20:00", "reminder_minutes": 30, "timezone": "Nope/Zone"}])
async def test_settings_invalid_422(client, admin, body):
    assert (await client.put("/api/meeting/settings", json=body)).status_code == 422


async def test_custom_create_list_delete(client, admin):
    r = await client.post("/api/meeting/custom", json={"title": "Raid", "scheduled_at": future(), "audience": "officers"})
    assert r.status_code == 200  # endpoint returns 200, not 201
    mid = r.json()["id"]
    rows = (await client.get("/api/meeting/custom")).json()
    assert [m["id"] for m in rows] == [mid] and rows[0]["past"] is False
    assert (await client.delete(f"/api/meeting/custom/{mid}")).status_code == 200
    assert (await client.delete(f"/api/meeting/custom/{mid}")).status_code == 404


@pytest.mark.parametrize("body", [
    {"title": "", "scheduled_at": future(), "audience": "everyone"},
    {"title": "x", "scheduled_at": future(-2), "audience": "everyone"},
    {"title": "x", "scheduled_at": future(), "audience": "nobody"},
])
async def test_custom_invalid_422(client, admin, body):
    assert (await client.post("/api/meeting/custom", json=body)).status_code == 422


async def test_test_dm_queues_one_action_no_reminder_setting(client, admin, db):
    r = await client.post("/api/meeting/send-test-dm", json={"mode": "me"})
    assert r.status_code == 200
    (a,) = (await db.scalars(select(ManagedAction).where(ManagedAction.action == "meeting_test_dm"))).all()
    assert a.payload["user_ids"] == ["1"]
    assert (await db.scalars(select(Setting).where(Setting.key.like("meeting_reminder%")))).all() == []


async def test_test_dm_targets_empty_422(client, admin):
    assert (await client.post("/api/meeting/send-test-dm", json={"mode": "targets"})).status_code == 422


async def test_non_manager_403(client, staff_setup):
    login(client, staff_setup["recruit"], [100])
    assert (await client.get("/api/meeting/custom")).status_code in (401, 403)


# --- history ---
from datetime import date

from backend.app.models import Announcement, MeetingForm


def _form(d, member, att="yes", st="pending"):
    return MeetingForm(meeting_date=d, member_id=member, attendance=att, status=st)


async def test_history_list_counts_and_custom(client, admin, db):
    d = date(2024, 3, 1)
    db.add_all([_form(d, 1, "yes"), _form(d, 2, "yes"), _form(d, 3, "maybe"), _form(d, 4, "no", "approved")])
    await db.commit()
    await client.post("/api/meeting/custom", json={"title": "Raid", "scheduled_at": future(), "audience": "everyone"})
    rows = (await client.get("/api/meeting/history")).json()
    ids = [r["id"] for r in rows]
    assert "w-2024-03-01" in ids and any(i.startswith("c-") for i in ids)
    assert len([i for i in ids if i.startswith("w-")]) >= 53
    dates = [r["date"] for r in rows]
    assert dates == sorted(dates, reverse=True)
    r = next(r for r in rows if r["id"] == "w-2024-03-01")
    assert (r["attendance_count"], r["maybe_count"], r["no_count"], r["total_count"], r["status"]) == (2, 1, 1, 4, "past")


async def test_history_member_filter_drops_custom(client, admin, db):
    db.add_all([_form(date(2024, 3, 1), 1), _form(date(2024, 3, 8), 2)])
    await db.commit()
    await client.post("/api/meeting/custom", json={"title": "Raid", "scheduled_at": future(), "audience": "everyone"})
    rows = (await client.get("/api/meeting/history", params={"member_id": 1})).json()
    assert [r["id"] for r in rows] == ["w-2024-03-01"]
    assert [r["id"] for r in (await client.get("/api/meeting/history", params={"type": "custom"})).json()][0].startswith("c-")


async def test_history_detail_forms_and_announcements(client, admin, db):
    d = date(2024, 3, 1)
    from backend.app import meetings
    start = meetings.meeting_start(d, None)
    def ann(t, h): return Announcement(title=t, body="b", published=True, kind="meeting", author_id=1, published_at=start + timedelta(hours=h))
    db.add_all([_form(d, 1), ann("late", 20), ann("early", -10), ann("out", 25)])
    await db.commit()
    j = (await client.get("/api/meeting/history/w-2024-03-01")).json()
    assert len(j["forms"]) == 1 and j["meeting"]["id"] == "w-2024-03-01"
    assert [a["title"] for a in j["announcements"]] == ["early", "late"]


async def test_history_custom_detail_and_bad_key(client, admin):
    mid = (await client.post("/api/meeting/custom", json={"title": "Raid", "scheduled_at": future(), "audience": "everyone"})).json()["id"]
    j = (await client.get(f"/api/meeting/history/c-{mid}")).json()
    assert j["forms"] == [] and j["meeting"]["title"] == "Raid"
    for k in ("x-1", "w-nope", "c-999999", "c-abc", "junk"):
        assert (await client.get(f"/api/meeting/history/{k}")).status_code == 404


async def test_history_non_manager_403(client, staff_setup):
    login(client, staff_setup["recruit"], [100])
    assert (await client.get("/api/meeting/history")).status_code in (401, 403)
    assert (await client.get("/api/meeting/history/w-2024-03-01")).status_code in (401, 403)
