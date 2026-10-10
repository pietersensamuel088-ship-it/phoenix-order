"""Payout flow through the shared ingest pipeline: tray and browser picker, implicit rounds, matched and settled payments."""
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


# The real sequence from the tray: printer withdrawal, member presses Copy /give, then pays in game.
async def test_withdrawal_then_copy_give_then_payment_is_matched(client, db, staff_setup):
    h = await pair(client)
    r = await client.post(URL, json=body("[Printer] You withdrew $50,844"), headers=h)
    assert r.json()["saved"] == 1, r.json()

    login(client, 3)
    rnd = (await client.get("/api/member/payout-round")).json()
    assert [w["amount"] for w in rnd["withdrawals"]] == [50844] and rnd["tray_active"] is True
    assert (await client.post("/api/member/payout-round/set-amount", json={"amount": 40676})).json() == {"copied_amount": 40676}
    client.cookies.clear()

    r = await client.post(URL, json=body("[DarkRP] You gave Frostii $40,676"), headers=h)
    assert r.json()["saved"] == 1, r.json()

    login(client, 3)
    rnd = (await client.get("/api/member/payout-round")).json()
    assert [(p["name"], p["amount"]) for p in rnd["payments"]] == [("Frostii", 40676)], rnd


async def _round(client):
    login(client, 3)
    data = (await client.get("/api/member/payout-round")).json()
    client.cookies.clear()
    return data


async def test_recorded_payment_settles_the_withdrawals_and_the_next_collection_starts_clean(client, db, staff_setup):
    h = await pair(client)
    await client.post(URL, json=body("[Printer] You withdrew $41,228"), headers=h)
    login(client, 3)
    await client.post("/api/member/payout-round/set-amount", json={"amount": 32983})
    client.cookies.clear()
    r = await client.post(URL, json=body("[DarkRP] You gave Kayn Phoenix $32,983"), headers=h)
    assert r.json()["saved"] == 1
    rnd = await _round(client)
    assert rnd["withdrawals"] == [] and rnd["copied_amount"] is None  # collection closed, like the browser
    assert [(p["name"], p["amount"]) for p in rnd["payments"]] == [("Kayn Phoenix", 32983)]  # payouts stay for the report
    assert rnd["last_ignored_payment"] is None
    await client.post(URL, json=body("[Printer] You withdrew $1,000"), headers=h)
    assert [w["amount"] for w in (await _round(client))["withdrawals"]] == [1000]  # next player starts from zero


async def test_ignored_payment_is_reported_with_the_reason_and_not_counted_as_saved(client, db, staff_setup):
    h = await pair(client)
    await client.post(URL, json=body("[Printer] You withdrew $2,499,448", "[Printer] You withdrew $41,228"), headers=h)
    # no /give copied yet
    r = await client.post(URL, json=body("[DarkRP] You gave Kayn Phoenix $32,983"), headers=h)
    assert r.json()["saved"] == 0 and r.json()["ignored"] == 1
    ign = (await _round(client))["last_ignored_payment"]
    assert ign["reason"] == "no-copy" and ign["amount"] == 32983 and ign["name"] == "Kayn Phoenix"
    # copied the whole-round net, then paid something else
    login(client, 3)
    await client.post("/api/member/payout-round/set-amount", json={"amount": 2032541})
    client.cookies.clear()
    await client.post(URL, json=body("[DarkRP] You gave Kayn Phoenix $32,983"), headers=h)
    rnd = await _round(client)
    assert rnd["last_ignored_payment"]["reason"] == "mismatch" and rnd["last_ignored_payment"]["expected"] == 2032541
    assert rnd["payments"] == [] and len(rnd["withdrawals"]) == 2 and rnd["copied_amount"] == 2032541


async def test_same_ignored_payment_seen_twice_keeps_one_ts(client, db, staff_setup):
    h = await pair(client)
    line = "[DarkRP] You have donated $15,473 to TTVRecod [AFK]!"
    await client.post(URL, json=body(line), headers=h)
    first = (await _round(client))["last_ignored_payment"]
    await client.post(URL, json=body(line), headers=h)
    again = (await _round(client))["last_ignored_payment"]
    assert (first["name"], first["amount"]) == ("TTVRecod", 15473) and again["ts"] == first["ts"]


async def test_bearer_and_cookie_ingest_give_identical_payout_state(client, db, staff_setup):
    from sqlalchemy import delete
    h = await pair(client)
    seq = ["[Printer] You withdrew $1,000", "[DarkRP] You gave Kayn Phoenix $5", "[DarkRP] You gave Kayn Phoenix $900"]
    snaps = []
    for via in ("bearer", "cookie"):
        for step, line in enumerate(seq):
            if step == 1:  # copy 900: the 5 mismatches, the 900 matches
                login(client, 3)
                await client.post("/api/member/payout-round/set-amount", json={"amount": 900})
                client.cookies.clear()
            if via == "bearer":
                await client.post(URL, json=body(line), headers=h)
            else:
                login(client, 3)
                await client.post(LOG, json=body(line))
                client.cookies.clear()
        r = await _round(client)
        r.pop("tray_active", None)
        for x in r["payments"] + r["withdrawals"] + r["ignored_payments"] + [r["last_ignored_payment"] or {}]:
            x.pop("ts", None)
        db.expire_all()
        snaps.append((r, sorted((p.amount, p.tax) for p in (await db.scalars(select(PayoutPayment))).all())))
        for m in (PayoutPayment, PayoutWithdrawal, PayoutRound, GameAlert):
            await db.execute(delete(m))
        await db.commit()
    assert snaps[0] == snaps[1], snaps


async def test_donation_and_give_take_the_same_path_with_the_same_result(client, db, staff_setup):
    from app.game_alerts import parse_line
    d = parse_line("[DarkRP] You have donated $15,473 to TTVRecod [AFK]!\r")
    g = parse_line("[DarkRP] You gave TTVRecod $15,473")
    assert d["kind"] == g["kind"] == "payment" and (d["info"]["name"], d["info"]["amount"]) == (g["info"]["name"], g["info"]["amount"]) == ("TTVRecod", 15473)
    h = await pair(client)
    snaps = []
    for line in ("[DarkRP] You have donated $15,473 to TTVRecod [AFK]!", "[DarkRP] You gave TTVRecod $15,473"):
        await client.post(URL, json=body("[Printer] You withdrew $15,473"), headers=h)
        await client.post(URL, json=body(line), headers=h)
        r = await _round(client)
        snaps.append([{k: x[k] for k in ("name", "amount", "reason", "expected")} for x in r["ignored_payments"]])
        login(client, 3); await client.post("/api/member/payout-round/close"); client.cookies.clear()
    assert snaps[0] == snaps[1] and snaps[0][0]["amount"] == 15473


async def test_unmatched_payments_queue_per_person_and_a_match_only_clears_that_person(client, db, staff_setup):
    h = await pair(client)
    for line in ("[DarkRP] You have donated $100 to Ann!", "[DarkRP] You gave Bob $200", "[DarkRP] You have donated $300 to Ann [AFK]!"):
        await client.post(URL, json=body(line), headers=h)
    q = (await _round(client))["ignored_payments"]
    assert [(x["name"], x["amount"]) for x in q] == [("Ann", 100), ("Bob", 200), ("Ann", 300)]
    login(client, 3); await client.post("/api/member/payout-round/set-amount", json={"amount": 200}); client.cookies.clear()
    await client.post(URL, json=body("[DarkRP] You gave Bob $200"), headers=h)
    r = await _round(client)
    assert [x["name"] for x in r["ignored_payments"]] == ["Ann", "Ann"] and r["last_ignored_payment"]["amount"] == 300


async def test_exact_match_keeps_older_unmatched_for_same_person_and_web_mark_pops_only_its_ts(client, db, staff_setup):
    h = await pair(client)
    for line in ("[DarkRP] You gave Ann $100", "[DarkRP] You gave Ann $200", "[DarkRP] You gave Ann $300"):
        await client.post(URL, json=body(line), headers=h)
    login(client, 3); await client.post("/api/member/payout-round/set-amount", json={"amount": 200}); client.cookies.clear()
    await client.post(URL, json=body("[DarkRP] You gave Ann $200"), headers=h)
    q = (await _round(client))["ignored_payments"]
    assert [(x["name"], x["amount"]) for x in q] == [("Ann", 100), ("Ann", 300)]
    login(client, 3)
    r = await client.post("/api/member/payout-round/mark", json={"name": "ann", "amount": 100, "kind": "partial", "ignored_ts": q[0]["ts"]})
    assert r.status_code == 200
    assert [x["amount"] for x in (await _round(client))["ignored_payments"]] == [300]
