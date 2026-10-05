"""Temp party member: grant/revoke endpoints, bot_sync helpers, expiry, profile, audit."""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from backend.app import bot_sync
from backend.app.models import ActionStatus, AuditLog, Blacklist, ManagedAction, TempPartyGrant
from .conftest import add_member, login

UTC = timezone.utc
STEAM = "76561198000000009"


@pytest.fixture
def bridge(monkeypatch, sessions):
    monkeypatch.setattr(bot_sync, "SessionLocal", sessions)


async def actions(db, name):
    return (await db.scalars(select(ManagedAction).where(ManagedAction.action == name))).all()


async def grant_row(db, member_id=50, expires=None, active=True):
    row = TempPartyGrant(member_id=member_id, reason="visiting", expires_at=expires or datetime.now(UTC) + timedelta(hours=2), granted_by=2, active=active)
    db.add(row)
    await db.commit()
    return row


def body(member_id=50, hours=4):
    return {"member_id": member_id, "hours": hours, "reason": "visiting friend"}


@pytest.fixture
async def officer(client, staff_setup, db):
    login(client, staff_setup["officer"], [500])
    await add_member(db, 50, [], steam_id64=STEAM)


# ---- grant ----
async def test_grant_queues_action(client, officer, db):
    r = await client.post("/api/temp-party/grant", json=body())
    assert r.status_code == 202
    (a,) = await actions(db, "temp_party_grant")
    assert a.target_id == 50 and a.actor_id == 2 and a.status == ActionStatus.pending
    assert a.payload["reason"] == "visiting friend" and "expires_at" in a.payload


async def test_grant_unknown_member_404(client, officer):
    assert (await client.post("/api/temp-party/grant", json=body(member_id=999))).status_code == 404


async def test_grant_left_member_404(client, officer, db):
    await add_member(db, 51, [], left_at=datetime.now(UTC))
    assert (await client.post("/api/temp-party/grant", json=body(member_id=51))).status_code == 404


async def test_grant_gang_member_409(client, officer, db):
    await add_member(db, 52, [100])  # Recruit rank role
    assert (await client.post("/api/temp-party/grant", json=body(member_id=52))).status_code == 409


async def test_grant_active_grant_409(client, officer, db):
    await grant_row(db)
    assert (await client.post("/api/temp-party/grant", json=body())).status_code == 409


async def test_grant_ended_grant_allowed(client, officer, db):
    await grant_row(db, active=False)
    assert (await client.post("/api/temp-party/grant", json=body())).status_code == 202


@pytest.mark.parametrize("status", [ActionStatus.pending, ActionStatus.processing])
async def test_grant_queued_action_409(client, officer, db, status):
    db.add(ManagedAction(action="temp_party_grant", actor_id=2, target_id=50, payload={}, status=status))
    await db.commit()
    assert (await client.post("/api/temp-party/grant", json=body())).status_code == 409


async def test_grant_blacklisted_409(client, officer, db):
    db.add(Blacklist(public_id="BL-T", steam_id64=STEAM, reason="bad", active=True, created_by=1))
    await db.commit()
    assert (await client.post("/api/temp-party/grant", json=body())).status_code == 409


@pytest.mark.parametrize("hours", [25, 0])
async def test_grant_hours_out_of_range_422(client, officer, hours):
    assert (await client.post("/api/temp-party/grant", json=body(hours=hours))).status_code == 422


async def test_grant_needs_permission(client, staff_setup, db):
    await add_member(db, 50, [])
    login(client, staff_setup["clerk"], [300])
    assert (await client.post("/api/temp-party/grant", json=body())).status_code == 403


# ---- revoke ----
async def test_revoke_queues_action(client, officer, db):
    g = await grant_row(db)
    r = await client.post("/api/temp-party/revoke", json={"member_id": 50, "reason": "done early"})
    assert r.status_code == 202
    (a,) = await actions(db, "temp_party_revoke")
    assert a.target_id == 50 and a.payload == {"grant_id": g.id, "reason": "done early"}


async def test_revoke_without_grant_404(client, officer):
    assert (await client.post("/api/temp-party/revoke", json={"member_id": 50, "reason": "done early"})).status_code == 404


async def test_revoke_needs_permission(client, staff_setup, db):
    await add_member(db, 50, [])
    await grant_row(db)
    login(client, staff_setup["clerk"], [300])
    assert (await client.post("/api/temp-party/revoke", json={"member_id": 50, "reason": "done early"})).status_code == 403


# ---- bot_sync ----
async def test_record_temp_party(bridge, db):
    exp = datetime(2026, 10, 5, 18, tzinfo=UTC)
    await bot_sync.record_temp_party(50, "visiting", exp, 2)
    (g,) = (await db.scalars(select(TempPartyGrant))).all()
    assert g.member_id == 50 and g.active and g.granted_by == 2 and g.reason == "visiting"
    (log,) = (await db.scalars(select(AuditLog).where(AuditLog.action == "temp_party_granted"))).all()
    assert log.actor_id == 2 and log.target_id == 50 and log.reason == "visiting"
    assert log.new_value == {"expires_at": exp.isoformat()}


async def test_expired_temp_party_only_active_past(bridge, db):
    now = datetime.now(UTC)
    old = await grant_row(db, 50, now - timedelta(hours=1))
    await grant_row(db, 51, now + timedelta(hours=1))
    await grant_row(db, 52, now - timedelta(hours=1), active=False)
    assert await bot_sync.expired_temp_party(now) == [{"id": old.id, "member_id": 50}]


async def test_expired_temp_party_empty(bridge, db):
    await grant_row(db, 50, datetime.now(UTC) + timedelta(hours=1))
    assert await bot_sync.expired_temp_party() == []


async def test_end_temp_party_and_idempotent(bridge, db):
    gid = (await grant_row(db)).id
    await bot_sync.end_temp_party(gid, 2, "revoked")
    await bot_sync.end_temp_party(gid, 2, "revoked")
    db.expire_all()
    row = await db.get(TempPartyGrant, gid)
    assert row.active is False and row.ended_at is not None and row.ended_by == 2
    (log,) = (await db.scalars(select(AuditLog).where(AuditLog.action == "temp_party_removed"))).all()
    assert log.actor_id == 2 and log.target_id == 50 and log.reason == "revoked"
    assert log.old_value == {"active": True} and log.new_value["active"] is False


async def test_expiry_flow(bridge, db):
    gid = (await grant_row(db, 50, datetime.now(UTC) - timedelta(minutes=5))).id
    (hit,) = await bot_sync.expired_temp_party(datetime.now(UTC))
    assert hit["id"] == gid
    await bot_sync.end_temp_party(hit["id"], None, "Temp party expired")
    assert await bot_sync.expired_temp_party(datetime.now(UTC)) == []
    (log,) = (await db.scalars(select(AuditLog).where(AuditLog.action == "temp_party_removed"))).all()
    assert log.actor_id is None and log.reason == "Temp party expired"
    db.expire_all()
    assert (await db.get(TempPartyGrant, gid)).ended_by is None


# ---- profile ----
async def test_profile_includes_temp_party(client, officer, db):
    g = await grant_row(db)
    r = await client.get("/api/members/50")
    assert r.status_code == 200
    tp = r.json()["temp_party"]
    assert tp["id"] == g.id and tp["active"] is True and tp["granted_by"] == "2"


async def test_profile_temp_party_null(client, officer):
    r = await client.get("/api/members/50")
    assert r.status_code == 200 and r.json()["temp_party"] is None


# ---- max hours setting ----
@pytest.fixture
async def admin(client, staff_setup, db):
    login(client, staff_setup["admin"], [900])
    await add_member(db, 50, [], steam_id64=STEAM)


async def test_settings_get_default(client, admin):
    r = await client.get("/api/temp-party/settings")
    assert r.status_code == 200 and r.json() == {"max_hours": 24, "ceiling": 168}


async def test_settings_raise_max(client, admin):
    assert (await client.put("/api/temp-party/settings", json={"max_hours": 48})).status_code == 200
    assert (await client.get("/api/temp-party/settings")).json()["max_hours"] == 48
    assert (await client.post("/api/temp-party/grant", json=body(hours=30))).status_code == 202


async def test_settings_lower_max_rejects_grant(client, admin, db):
    assert (await client.put("/api/temp-party/settings", json={"max_hours": 12})).status_code == 200
    assert (await client.post("/api/temp-party/grant", json=body(hours=13))).status_code == 422
    (log,) = (await db.scalars(select(AuditLog).where(AuditLog.action == "temp_party_settings_updated"))).all()
    assert log.old_value == {"max_hours": 24} and log.new_value == {"max_hours": 12}


@pytest.mark.parametrize("hours", [0, 169])
async def test_settings_out_of_range_422(client, admin, hours):
    assert (await client.put("/api/temp-party/settings", json={"max_hours": hours})).status_code == 422


async def test_settings_admin_only(client, officer):
    assert (await client.get("/api/temp-party/settings")).status_code == 403
    assert (await client.put("/api/temp-party/settings", json={"max_hours": 48})).status_code == 403


async def test_profile_includes_max_hours(client, officer):
    assert (await client.get("/api/members/50")).json()["temp_party_max_hours"] == 24
