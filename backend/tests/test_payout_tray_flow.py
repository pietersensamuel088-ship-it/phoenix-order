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
