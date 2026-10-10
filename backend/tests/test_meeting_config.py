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


# --- frequency, skip, dm_reminders ---
from backend.app import meetings as _m

BASE = {"weekday": 4, "time": "23:00", "reminder_minutes": 60}


def _next_days(n=3):
    return [u["date"] for u in _m.upcoming(count=n)]


async def test_frequency_round_trip_and_anchor_required(client, admin):
    assert (await client.put("/api/meeting/settings", json={**BASE, "every": 2, "unit": "weeks"})).status_code == 422
    assert (await client.put("/api/meeting/settings", json={**BASE, "every": 3, "unit": "days"})).status_code == 422
    r = await client.put("/api/meeting/settings", json={**BASE, "every": 2, "unit": "weeks", "anchor": "2026-10-09", "dm_reminders": False})
    assert r.status_code == 200
    got = (await client.get("/api/meeting/settings")).json()
    assert (got["every"], got["unit"], got["anchor"], got["dm_reminders"]) == (2, "weeks", "2026-10-09", False)
    assert got["skip"] == [] and len(got["upcoming"]) == 6


async def test_defaults_for_old_config(client, admin):
    got = (await client.get("/api/meeting/settings")).json()
    assert (got["every"], got["unit"], got["dm_reminders"], got["skip"]) == (1, "weeks", True, [])


async def test_skip_unskip_and_put_keeps_skips(client, admin, db):
    day = _next_days()[1]
    r = await client.post("/api/meeting/skip", json={"date": day})
    assert r.status_code == 200 and r.json()["action_id"] is None
    assert (await client.get("/api/meeting/settings")).json()["skip"] == [day]
    assert (await client.put("/api/meeting/settings", json={**BASE, "reminder_minutes": 30})).status_code == 200
    got = (await client.get("/api/meeting/settings")).json()
    assert got["skip"] == [day] and got["reminder_minutes"] == 30
    assert any(u == {"date": day, "skipped": True} for u in got["upcoming"])
    hist = (await client.get("/api/meeting/history", params={"status": "skipped"})).json()
    assert [h["id"] for h in hist] == [f"w-{day}"]
    assert (await client.delete(f"/api/meeting/skip/{day}")).status_code == 200
    assert (await client.delete(f"/api/meeting/skip/{day}")).status_code == 404
    assert (await client.get("/api/meeting/settings")).json()["skip"] == []


async def test_skip_422_not_occurrence_and_past(client, admin):
    nxt = date.fromisoformat(_next_days(1)[0])
    assert (await client.post("/api/meeting/skip", json={"date": (nxt + timedelta(days=1)).isoformat()})).status_code == 422
    assert (await client.post("/api/meeting/skip", json={"date": (nxt - timedelta(days=28)).isoformat()})).status_code == 422


async def test_skip_notify_queues_dm_only_when_true(client, admin, db):
    a, b = _next_days()[:2]
    await client.post("/api/meeting/skip", json={"date": a})
    q = select(ManagedAction).where(ManagedAction.action == "meeting_skip_dm")
    assert (await db.scalars(q)).all() == []
    r = await client.post("/api/meeting/skip", json={"date": b, "notify": True})
    assert r.json()["notify"] is True
    (act,) = (await db.scalars(q)).all()
    assert act.id == r.json()["action_id"] and act.payload["meeting"].startswith(b)


async def test_skip_non_manager_403(client, staff_setup):
    login(client, staff_setup["recruit"], [100])
    assert (await client.post("/api/meeting/skip", json={"date": "2030-01-04"})).status_code in (401, 403)
    assert (await client.delete("/api/meeting/skip/2030-01-04")).status_code in (401, 403)
