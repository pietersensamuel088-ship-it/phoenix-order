"""Payout flow through the shared ingest pipeline: tray and browser picker, implicit rounds, matched payments."""
import time

from sqlalchemy import select

from backend.app.models import GameAlert, PayoutPayment, PayoutRound, PayoutWithdrawal

from .conftest import login
from .test_console_ingest import URL, body, pair

WITHDRAW = "[DarkRP] +500$"
PAY = "[DarkRP] You gave John Doe $450"
LOG = "/api/member/log-ingest"
HB = {"app_version": "1", "state": "connected", "gmod_running": True}


async def set_amount(client, **kw):
    login(client, 3)
    await client.post("/api/member/payout-round/set-amount", json=kw)
    client.cookies.clear()


async def test_withdrawal_opens_round_and_emits_round_event(client, db, staff_setup):
    h = await pair(client)
    r = (await client.post(URL, headers=h, json=body(WITHDRAW))).json()
    assert [e["kind"] for e in r["events"]] == ["round", "withdrawal"]
    assert r["events"][0]["text"] == "Payout round started"
    assert (await db.scalars(select(PayoutRound))).one().share is True
    r = (await client.post(URL, headers=h, json=body("[DarkRP] +100$"))).json()
    assert [e["kind"] for e in r["events"]] == ["withdrawal"]  # round already open
    assert len((await db.scalars(select(PayoutWithdrawal))).all()) == 2


async def test_matched_payment_records_tax_and_posts_payout_alert(client, db, staff_setup):
    h = await pair(client)
    await set_amount(client, amount=450, tax_rate=10)
    assert (await client.post(URL, headers=h, json=body(PAY))).json()["saved"] == 1
    db.expire_all()
    p = (await db.scalars(select(PayoutPayment))).one()
    assert (p.amount, p.tax, p.payer_name) == (450, 10, "John Doe")
    [alert] = (await db.scalars(select(GameAlert).where(GameAlert.kind == "payout"))).all()
    assert alert.details["tax"] == 10 and alert.details["amount"] == 450


async def test_payment_not_shared_when_share_off(client, db, staff_setup):
    h = await pair(client)
    await set_amount(client, amount=450, share=False)
    await client.post(URL, headers=h, json=body(PAY))
    db.expire_all()
    assert len((await db.scalars(select(PayoutPayment))).all()) == 1
    assert (await db.scalars(select(GameAlert).where(GameAlert.kind == "payout"))).all() == []


async def test_unmatched_payment_is_ignored_with_reason(client, db, staff_setup):
    h = await pair(client)
    r = (await client.post(URL, headers=h, json=body(PAY))).json()
    assert (r["saved"], r["ignored"]) == (0, 1)
    ev = [e for e in r["events"] if e["kind"] == "payment"][0]
    assert ev["status"] == "ignored" and ev["info"]["reason"]
    assert (await db.scalars(select(PayoutPayment))).all() == []
    assert (await db.scalars(select(GameAlert))).all() == []


async def test_browser_picker_opens_round_and_tray_wins(client, db, staff_setup):
    login(client, 3)
    r = (await client.post(LOG, json=body(WITHDRAW))).json()
    assert [e["kind"] for e in r["events"]] == ["round", "withdrawal"] and r["tray"] is False
    h = await pair(client)
    await client.post("/api/member/console-heartbeat", headers=h, json=HB)
    login(client, 3)
    r = (await client.post(LOG, json=body("[DarkRP] +700$"))).json()
    assert r["tray"] is True and [e["status"] for e in r["events"]] == ["tray"]
    client.cookies.clear()
    await client.post(URL, headers=h, json=body("[DarkRP] +700$"))
    db.expire_all()
    assert sorted(w.amount for w in (await db.scalars(select(PayoutWithdrawal))).all()) == [500, 700]  # each counted once


async def test_history_withdrawal_never_counts_and_old_is_reported(client, db, staff_setup):
    h = await pair(client)
    now = int(time.time())
    r = (await client.post(URL, headers=h, json=body((WITHDRAW, now - 3600), (WITHDRAW, now - 20 * 86400), sent_at=now))).json()
    assert r["by_kind"]["withdrawal"]["old"] == 1
    assert sorted(e["status"] for e in r["events"]) == ["ignored", "old"]
    assert (await db.scalars(select(PayoutWithdrawal))).all() == []
