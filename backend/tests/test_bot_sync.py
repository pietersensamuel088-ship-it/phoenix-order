"""The bot's database bridge, run against the in-memory database."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from backend.app import bot_sync
from backend.app.models import ActionStatus, AuditLog, Loa, ManagedAction, Member, Rank

UTC = timezone.utc


@pytest.fixture(autouse=True)
def bridge(monkeypatch, sessions):
    monkeypatch.setattr(bot_sync, "SessionLocal", sessions)


async def test_end_expired_loas_closes_only_past_records(db):
    # Regression: the hourly expiry only removed the Discord role; the record stayed active forever,
    # so the member showed "on LOA" and every new LOA request was refused with 409.
    now = datetime(2026, 10, 4, 12, tzinfo=UTC)
    db.add_all([
        Loa(member_id=1, reason="old", ends_at=now - timedelta(hours=1), active=True),
        Loa(member_id=2, reason="current", ends_at=now + timedelta(days=1), active=True),
        Loa(member_id=3, reason="already ended", ends_at=now - timedelta(days=9), active=False),
    ])
    await db.commit()
    assert await bot_sync.end_expired_loas(now) == [1]
    db.expire_all()
    rows = {row.member_id: row.active for row in (await db.scalars(select(Loa))).all()}
    assert rows == {1: False, 2: True, 3: False}
    (audit,) = (await db.scalars(select(AuditLog).where(AuditLog.action == "loa_ended"))).all()
    assert audit.target_id == 1 and audit.reason == "LOA expired"
    assert await bot_sync.end_expired_loas(now) == []  # idempotent


async def test_pending_actions_are_claimed_once(db):
    db.add_all([ManagedAction(action="promote", actor_id=1, target_id=2, payload={}), ManagedAction(action="demote", actor_id=1, target_id=3, payload={})])
    await db.commit()
    claimed = await bot_sync.pending_actions()
    assert [a["action"] for a in claimed] == ["promote", "demote"]
    assert await bot_sync.pending_actions() == []
    db.expire_all()
    assert {a.status for a in (await db.scalars(select(ManagedAction))).all()} == {ActionStatus.processing}


async def test_finish_action_records_result_or_failure(db):
    db.add_all([ManagedAction(action="blacklist_sync", actor_id=1, payload={}), ManagedAction(action="loa_create", actor_id=1, target_id=2, payload={"reason": "x"})])
    await db.commit()
    await bot_sync.finish_action(1, result={"added": 2})
    await bot_sync.finish_action(2, error="Member left")
    db.expire_all()
    ok, failed = (await db.scalars(select(ManagedAction).order_by(ManagedAction.id))).all()
    assert ok.status == ActionStatus.completed and ok.payload == {"result": {"added": 2}}
    assert failed.status == ActionStatus.failed and failed.error == "Member left"
    audit = await db.scalar(select(AuditLog).where(AuditLog.action == "loa_create_failed"))
    assert audit.new_value["error"] == "Member left"


async def test_audit_delivery_retries_then_gives_up(db):
    db.add(AuditLog(action="promote", actor_id=1, target_id=2))
    await db.commit()
    for attempt in range(1, 6):
        (event,) = await bot_sync.pending_audits()
        assert event["attempts"] == attempt and event["reference"] == "PO-AUD-000001"
        await bot_sync.finish_audit(event["id"], error="Missing access")
    assert await bot_sync.pending_audits() == []
    db.expire_all()
    row = await db.get(AuditLog, 1)
    assert row.discord_status == "failed" and row.discord_error == "Missing access"


async def test_audit_delivery_success(db):
    db.add(AuditLog(action="promote", actor_id=1, target_id=2))
    await db.commit()
    (event,) = await bot_sync.pending_audits()
    await bot_sync.finish_audit(event["id"], message_id=555)
    db.expire_all()
    row = await db.get(AuditLog, 1)
    assert row.discord_status == "sent" and row.discord_message_id == 555


def fake_role(role_id, name, permissions=0):
    return SimpleNamespace(id=role_id, name=name, position=1, color=SimpleNamespace(value=0), managed=False,
                           permissions=SimpleNamespace(value=permissions), is_default=lambda: False)


async def test_sync_auto_ranks(db):
    db.add(Rank(discord_role_id=50, name="Gone 『V", position=95, staff_access=True, permissions=[], active=True, auto=True))
    await db.commit()
    guild = SimpleNamespace(roles=[fake_role(10, "Eternal Flame 『I", permissions=1 << 3), fake_role(20, "Ember 『IV"), fake_role(30, "Member")])
    await bot_sync.sync_auto_ranks(db, guild)
    await db.commit()
    ranks = {r.discord_role_id: r for r in (await db.scalars(select(Rank))).all()}
    assert set(ranks) == {10, 20, 50}
    assert ranks[10].position == 99 and ranks[10].staff_access is True and ranks[10].permissions == ["admin"]
    assert ranks[20].position == 96 and ranks[20].staff_access is False
    assert ranks[50].active is False  # its Discord role no longer has a rank name


async def test_upsert_member_and_mark_left(db):
    member = SimpleNamespace(id=42, name="neo", display_name="Neo", display_avatar=SimpleNamespace(url="https://cdn/a.png"),
                             joined_at=None, status="online", roles=[fake_role(1, "@everyone"), fake_role(500, "Officer")])
    member.roles[0].is_default = lambda: True
    await bot_sync.upsert_member(member)
    await bot_sync.mark_left(42, kicked_by=1, reason="Inactive")
    db.expire_all()
    row = await db.get(Member, 42)
    assert row.discord_roles == [500] and row.is_online is True and row.left_at is not None
    audit = await db.scalar(select(AuditLog).where(AuditLog.action == "member_kicked"))
    assert audit.actor_id == 1 and audit.target_id == 42


async def test_claim_custom_meeting_reminders(db):
    from backend.app.models import CustomMeeting
    now = datetime(2026, 10, 4, 12, tzinfo=UTC)
    db.add_all([
        CustomMeeting(title="soon", scheduled_at=now + timedelta(minutes=30), audience="everyone", created_by=1),
        CustomMeeting(title="later", scheduled_at=now + timedelta(hours=5), audience="everyone", created_by=1),
        CustomMeeting(title="past", scheduled_at=now - timedelta(minutes=5), audience="everyone", created_by=1),
    ])
    await db.commit()
    got = await bot_sync.claim_custom_meeting_reminders(now, 60)
    assert [m["title"] for m in got] == ["soon"]
    assert await bot_sync.claim_custom_meeting_reminders(now, 60) == []
