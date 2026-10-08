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
