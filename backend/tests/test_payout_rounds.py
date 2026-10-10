"""Payout round endpoints: tracking withdrawals and payments."""
import pytest
from sqlalchemy import select

from backend.app.models import PayoutRound, PayoutWithdrawal, PayoutPayment
from .conftest import login


async def test_open_payout_round(client, db, staff_setup):
    """Create a new payout round."""
    login(client, staff_setup["recruit"])
    result = await client.post("/api/member/payout-round/open")
    assert result.status_code == 200
    data = result.json()
    assert "id" in data and data["tax_rate"] == 0
    # verify in database
    row = await db.get(PayoutRound, data["id"])
    assert row.member_id == staff_setup["recruit"] and row.closed_at is None


async def test_open_payout_round_returns_existing(client, db, staff_setup):
    """Re-opening a round returns the existing one."""
    login(client, staff_setup["recruit"])
    r1 = (await client.post("/api/member/payout-round/open")).json()
    r2 = (await client.post("/api/member/payout-round/open")).json()
    assert r1["id"] == r2["id"]


async def test_member_isolation(client, db, staff_setup):
    """Members don't see each other's rounds."""
    login(client, staff_setup["recruit"])
    r1 = (await client.post("/api/member/payout-round/open")).json()
    login(client, staff_setup["officer"])
    r2 = (await client.post("/api/member/payout-round/open")).json()
    assert r1["id"] != r2["id"]


async def test_set_copied_amount(client, db, staff_setup):
    """Set the copied /give amount."""
    login(client, staff_setup["recruit"])
    round_data = (await client.post("/api/member/payout-round/open")).json()
    result = await client.post("/api/member/payout-round/set-amount", json={"amount": 9000})
    assert result.status_code == 200
    assert result.json()["copied_amount"] == 9000
    # verify in database
    row = await db.get(PayoutRound, round_data["id"])
    assert row.copied_amount == 9000


async def test_get_payout_round_empty(client, db, staff_setup):
    """Get empty payout round."""
    login(client, staff_setup["recruit"])
    result = await client.get("/api/member/payout-round")
    assert result.status_code == 200
    assert result.json() == {"tray_active": False}


async def test_get_payout_round_with_data(client, db, staff_setup):
    """Get payout round with withdrawals and payments."""
    login(client, staff_setup["recruit"])
    round_data = (await client.post("/api/member/payout-round/open")).json()

    # Add a withdrawal via console-ingest
    # (normally done by tray, but here we'll add directly to DB)
    from datetime import datetime, timezone
    withdrawal = PayoutWithdrawal(
        round_id=round_data["id"],
        source="printer",
        amount=10000,
        withdrawn_at=datetime.now(timezone.utc)
    )
    db.add(withdrawal)
    await db.commit()

    # Get round
    result = await client.get("/api/member/payout-round")
    data = result.json()
    assert data["id"] == round_data["id"]
    assert len(data["withdrawals"]) == 1
    assert data["withdrawals"][0]["amount"] == 10000
    assert data["withdrawals"][0]["src"] == "printer"


async def test_close_payout_round(client, db, staff_setup):
    """Close a payout round."""
    login(client, staff_setup["recruit"])
    round_data = (await client.post("/api/member/payout-round/open")).json()
    result = await client.post("/api/member/payout-round/close")
    assert result.status_code == 200
    # verify closed in database
    row = await db.get(PayoutRound, round_data["id"])
    assert row.closed_at is not None


async def test_close_nonexistent_round_fails(client, db, staff_setup):
    """Closing without an open round fails."""
    login(client, staff_setup["recruit"])
    result = await client.post("/api/member/payout-round/close")
    assert result.status_code == 404


async def test_set_amount_opens_round_and_stores_tax_share(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    r = await client.post("/api/member/payout-round/set-amount", json={"amount": 500, "tax_rate": 10, "share": False})
    assert r.status_code == 200
    row = (await db.scalars(select(PayoutRound))).one()
    assert (row.copied_amount, row.tax_rate, row.share, row.closed_at) == (500, 10, False, None)


async def test_set_amount_validation(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    for bad in ({"amount": 0}, {"amount": 5, "tax_rate": 101}, {"amount": 5, "tax_rate": -1}):
        assert (await client.post("/api/member/payout-round/set-amount", json=bad)).status_code == 422


async def test_request_re_read_opens_round(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    assert (await client.post("/api/member/payout-round/request-re-read")).status_code == 200
    row = (await db.scalars(select(PayoutRound))).one()
    assert row.re_read_requested_at is not None


async def _mark(client, name, amount, kind, tax=0):
    return (await client.post("/api/member/payout-round/mark", json={"name": name, "amount": amount, "kind": kind, "tax": tax})).json()


async def test_marks_append_iou_delete_and_post_once(client, db, staff_setup):
    from backend.app.models import GameAlert
    login(client, staff_setup["recruit"])
    a = await _mark(client, "Bob", 500, "partial", 10)
    b = await _mark(client, "Bob", 500, "partial", 10)  # same line again: kept, posts again
    c = await _mark(client, "Bob", 900, "iou")
    assert len({a["id"], b["id"], c["id"]}) == 3
    data = (await client.get("/api/member/payout-round")).json()
    assert [(p["name"], p["amount"], p["kind"], p["tax"]) for p in data["payments"]] == [("Bob", 500, "partial", 10), ("Bob", 500, "partial", 10), ("Bob", 900, "iou", 0)]
    assert sum(p["amount"] for p in data["payments"] if p["kind"] != "iou") == 1000  # iou is not paid
    alerts = (await db.scalars(select(GameAlert).where(GameAlert.kind == "payout"))).all()
    assert len(alerts) == 3 and sorted(x.details["status"] for x in alerts) == ["iou", "partial", "partial"]
    assert (await client.delete(f"/api/member/payout-round/mark/{b['id']}")).status_code == 200
    data = (await client.get("/api/member/payout-round")).json()
    assert [p["id"] for p in data["payments"]] == [a["id"], c["id"]]
    assert len((await db.scalars(select(GameAlert).where(GameAlert.kind == "payout"))).all()) == 3  # undo does not post
    assert (await client.delete(f"/api/member/payout-round/mark/{b['id']}")).status_code == 404


async def test_mark_validation_and_isolation(client, db, staff_setup):
    login(client, staff_setup["recruit"])
    for bad in ({"name": "A", "amount": -1, "kind": "paid"}, {"name": "A", "amount": 1, "kind": "x"}):
        assert (await client.post("/api/member/payout-round/mark", json=bad)).status_code == 422
    m = await _mark(client, "Bob", 0, "iou")
    login(client, staff_setup["officer"])
    assert (await client.delete(f"/api/member/payout-round/mark/{m['id']}")).status_code == 404


# --- one edited Discord report per round ---------------------------------------------------

from types import SimpleNamespace  # noqa: E402
from backend.app import bot_sync  # noqa: E402
from backend.app.game_alerts import payout_report  # noqa: E402

E = "\x1b"
GOLDEN = (
    "```ansi\n"
    f"{E}[33m💰 PAYOUT REPORT — 2 PLAYERS{E}[0m\n\n"
    f"{E}[37m👤 TTVRecod{E}[0m\n{E}[32m💵 Paid: $61,172{E}[0m\n{E}[31m🏦 Tax: 90%{E}[0m\n\n"
    f"{E}[37m👤 Bob{E}[0m\n{E}[35m📝 IOU (owed, not paid): $3,076{E}[0m\n{E}[31m🏦 Tax: 90%{E}[0m\n\n"
    f"{E}[36m{'─' * 32}{E}[0m\n{E}[36m💰 TOTAL PAID: {E}[33m$61,172{E}[0m\n{E}[35m📝 TOTAL IOU: $3,076{E}[0m\n"
    "```\nPaid by <@5>"
)
ENTRIES = [{"name": "TTVRecod", "amount": 61172, "tax": 90, "kind": "paid"}, {"name": "Bob", "amount": 3076, "tax": 90, "kind": "iou"}]


def test_report_golden_and_closed():
    assert payout_report(ENTRIES, paid_by=5) == GOLDEN
    closed = payout_report(ENTRIES, closed=True)
    assert closed.endswith(f"{E}[33m🔒 ROUND CLOSED{E}[0m\n```")
    assert "TOTAL IOU" not in payout_report(ENTRIES[:1])  # no IOU line at zero
    assert "1 PLAYER" in payout_report([ENTRIES[0], ENTRIES[0]]) and "1 PLAYERS" not in payout_report(ENTRIES[:1])


def test_report_golden_matches_web_fixture_and_sums():
    import json, pathlib
    fx = json.loads((pathlib.Path(__file__).parents[2] / "web/src/test/fixtures/payout-report.json").read_text("utf8"))
    assert payout_report(fx["entries"]) == fx["expected"]  # same file the web vitest pins against discordReport
    text = payout_report(fx["entries"])
    assert text.count("Paid: $1,000") == 1 and "3 PLAYERS" in text  # 10 x 100 -> one block; tag/case variants merge
    one = payout_report([{"name": "Ann", "amount": 5, "tax": 1, "kind": "paid"}, {"name": "ann", "amount": 7, "tax": 2, "kind": "iou"}])
    assert "1 PLAYER" in one and "1 PLAYERS" not in one and one.count("👤 ann") == 2
    assert "Paid: $5" in one and "IOU (owed, not paid): $7" in one and one.index("Paid: $5") < one.index("IOU (owed")


def test_report_overflow_drops_oldest_but_keeps_totals():
    many = [{"name": f"P{i:03}", "amount": 1000, "tax": 5, "kind": "paid"} for i in range(100)]
    text = payout_report(many, paid_by=5)
    assert len(text) <= 2000 and text.count("```") == 2
    assert "P099" in text and "P000" not in text and "earlier entries" in text
    assert "100 PLAYERS" in text and "$100,000" in text


async def test_dirty_flag_and_claim_cycle(monkeypatch, sessions, client, db, staff_setup):
    monkeypatch.setattr(bot_sync, "SessionLocal", sessions)
    login(client, staff_setup["recruit"])
    assert await bot_sync.claim_payout_reports() == []
    a = await _mark(client, "Bob", 500, "paid")
    await _mark(client, "Bob", 900, "iou")
    [r] = await bot_sync.claim_payout_reports()
    assert [(e["name"], e["amount"], e["kind"]) for e in r["entries"]] == [("Bob", 500, "paid"), ("Bob", 900, "iou")] and r["message_id"] is None and not r["closed"]
    assert await bot_sync.claim_payout_reports() == []  # claimed: nothing until the next change
    await bot_sync.set_payout_report_message(r["id"], 777)
    await client.delete(f"/api/member/payout-round/mark/{a['id']}")
    [r] = await bot_sync.claim_payout_reports()
    assert r["message_id"] == 777 and len(r["entries"]) == 1
    await client.post("/api/member/payout-round/close")
    [r] = await bot_sync.claim_payout_reports()
    assert r["closed"] and r["message_id"] == 777


async def test_mark_while_dirty_still_flags_next_claim(monkeypatch, sessions, client, db, staff_setup):
    monkeypatch.setattr(bot_sync, "SessionLocal", sessions)
    login(client, staff_setup["recruit"])
    await _mark(client, "Bob", 1, "paid")
    await _mark(client, "Bob", 2, "paid")  # already dirty: must still end up dirty, not lose the flag
    [r] = await bot_sync.claim_payout_reports()
    assert len(r["entries"]) == 2
    await _mark(client, "Bob", 3, "paid")  # after the claim cleared it
    [r] = await bot_sync.claim_payout_reports()
    assert len(r["entries"]) == 3


async def test_failed_discord_write_reflags_dirty(monkeypatch, sessions, client, db, staff_setup):
    bot = pytest.importorskip("bot")
    monkeypatch.setattr(bot_sync, "SessionLocal", sessions)
    monkeypatch.setattr(bot, "bot_sync", bot_sync)
    monkeypatch.setattr(bot, "config", SimpleNamespace(payout_alert_channel_id=0))  # no channel: the write raises
    login(client, staff_setup["recruit"])
    await _mark(client, "Bob", 500, "paid")
    await bot.deliver_payout_reports(None)
    [r] = await bot_sync.claim_payout_reports()  # flag came back, so the report is retried
    assert len(r["entries"]) == 1


async def test_bot_posts_once_then_edits_and_reposts_on_404(monkeypatch):
    bot = pytest.importorskip("bot")
    calls = []
    class Part:
        def __init__(self, channel, id): self.id = id
        async def edit(self, **kw):
            calls.append(("edit", self.id))
            if self.id == 1: raise bot.discord.NotFound(SimpleNamespace(status=404, reason="Not Found"), "gone")
    class Chan:
        async def send(self, **kw):
            calls.append(("send", kw["content"])); return SimpleNamespace(id=2)
    monkeypatch.setattr(bot.discord, "PartialMessage", Part)
    r = {"id": 1, "member_id": 5, "message_id": None, "closed": False, "entries": ENTRIES}
    assert await bot.write_payout_report(Chan(), r) == 2 and calls == [("send", GOLDEN)]  # first entry: posts
    calls.clear()
    assert await bot.write_payout_report(Chan(), {**r, "message_id": 2}) == 2 and calls == [("edit", 2)]  # next: edits, no post
    calls.clear()
    assert await bot.write_payout_report(Chan(), {**r, "message_id": 1}) == 2 and [c[0] for c in calls] == ["edit", "send"]  # deleted: new post


async def test_bot_retries_edit_once_then_posts_new(monkeypatch):
    bot = pytest.importorskip("bot")
    calls = []
    class Part:
        def __init__(self, channel, id): pass
        async def edit(self, **kw):
            calls.append("edit"); raise bot.discord.HTTPException(SimpleNamespace(status=500, reason="boom"), "boom")
    class Chan:
        async def send(self, **kw):
            calls.append("send"); return SimpleNamespace(id=9)
    monkeypatch.setattr(bot.discord, "PartialMessage", Part)
    r = {"id": 1, "member_id": 5, "message_id": 4, "closed": True, "entries": ENTRIES}
    assert await bot.write_payout_report(Chan(), r) == 9 and calls == ["edit", "edit", "send"]
