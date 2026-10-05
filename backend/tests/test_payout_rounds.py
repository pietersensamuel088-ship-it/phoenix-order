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
