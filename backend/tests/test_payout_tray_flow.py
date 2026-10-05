"""The real sequence from the tray: printer withdrawal, member presses Copy /give, then pays in game."""
from .conftest import login
from .test_console_ingest import URL, body, pair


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
