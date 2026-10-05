"""Tray heartbeat / status / test routes."""
from datetime import datetime, timedelta, timezone

from backend.app import main
from backend.app.models import Member

from .conftest import login
from .test_console_ingest import pair

HB = "/api/member/console-heartbeat"
OK = {"app_version": "1.0.0", "state": "connected", "gmod_running": True}


async def test_console_heartbeat_auth(client, db, staff_setup):
    assert (await client.post(HB, json=OK)).status_code == 401
    assert (await client.post(HB, json=OK, headers={"Authorization": "Bearer nope"})).status_code == 401
    login(client, 3)  # cookie is not enough
    assert (await client.post(HB, json=OK)).status_code == 401


async def test_console_heartbeat_validation(client, db, staff_setup):
    h = await pair(client)
    for bad in ({k: v for k, v in OK.items() if k != "state"}, {**OK, "state": "bogus"}, {**OK, "app_version": "x" * 51},
                {**OK, "extra": 1}, {**OK, "gmod_running": "yes"}):
        assert (await client.post(HB, json=bad, headers=h)).status_code == 400, bad


async def test_console_heartbeat_rate_limit(client, db, staff_setup):
    h = await pair(client)
    main.limiter.enabled = True
    main.limiter.reset()
    try:
        assert [(await client.post(HB, json=OK, headers=h)).status_code for _ in range(6)] == [200] * 6
        r = await client.post(HB, json=OK, headers=h)
        assert r.status_code == 429 and int(r.headers["Retry-After"]) > 0
    finally:
        main.limiter.reset()
        main.limiter.enabled = False


async def test_console_heartbeat_success(client, db, staff_setup):
    h = await pair(client)
    r = await client.post(HB, json=OK, headers=h)
    assert r.status_code == 200 and r.json() == {"ok": True, "re_read": False}
    db.expire_all()
    m = await db.get(Member, 3)
    assert (m.last_state, m.gmod_running, m.app_version) == ("connected", True, "1.0.0")
    assert m.last_seen_at is not None


async def test_console_status_auth(client, db, staff_setup):
    assert (await client.get("/api/member/console-status")).status_code in (401, 403)
    h = await pair(client)
    assert (await client.get("/api/member/console-status", headers=h)).status_code in (401, 403)


async def test_console_status_has_token(client, db, staff_setup):
    login(client, 3)
    assert (await client.get("/api/member/console-status")).json()["has_token"] is False
    await client.post("/api/member/console-token")
    assert (await client.get("/api/member/console-status")).json()["has_token"] is True
    (await db.get(Member, 3)).console_token_hash = ""
    await db.commit()
    assert (await client.get("/api/member/console-status")).json()["has_token"] is False


async def test_console_status_connected(client, db, staff_setup):
    login(client, 3)
    s = (await client.get("/api/member/console-status")).json()
    assert s["connected"] is False and s["last_seen_at"] is None and s["state"] is None
    m = await db.get(Member, 3)
    now = datetime.now(timezone.utc)
    for ago, want in ((10, True), (120, False)):
        m.last_seen_at = now - timedelta(seconds=ago)
        await db.commit()
        assert (await client.get("/api/member/console-status")).json()["connected"] is want


async def test_console_status_isolation(client, db, staff_setup):
    h = await pair(client, 3)
    await client.post(HB, json=OK, headers=h)
    client.cookies.clear()
    login(client, 4)
    s = (await client.get("/api/member/console-status")).json()
    assert s["last_seen_at"] is None and s["app_version"] is None and s["has_token"] is False


async def test_console_test_records_timestamp(client, db, staff_setup):
    h = await pair(client)
    assert (await client.post("/api/member/console-test")).status_code == 401
    r = await client.post("/api/member/console-test", headers=h)
    assert r.status_code == 200 and r.json()["ok"] is True
    db.expire_all()
    ts = (await db.get(Member, 3)).last_test_at
    assert abs((datetime.now(timezone.utc) - ts.replace(tzinfo=ts.tzinfo or timezone.utc)).total_seconds()) < 10
    login(client, 3)
    assert (await client.get("/api/member/console-status")).json()["last_test_at"] == r.json()["at"]


async def test_console_revoke_token_clears_has_token(client, db, staff_setup):
    h = await pair(client)
    await client.post(HB, json=OK, headers=h)
    login(client, 3)
    await client.delete("/api/member/console-token")
    s = (await client.get("/api/member/console-status")).json()
    assert s["has_token"] is False and s["state"] == "connected" and s["app_version"] == "1.0.0" and s["last_seen_at"]


async def test_heartbeat_re_read_flag(client, db, staff_setup):
    h = await pair(client)
    login(client, 3)
    assert (await client.post("/api/member/payout-round/open")).status_code == 200
    assert (await client.post("/api/member/payout-round/request-re-read")).status_code == 200
    assert (await client.post("/api/member/payout-round/close")).status_code == 200  # flag survives round close
    for _ in range(2):  # stays true until acked (tray restart safe)
        assert (await client.post(HB, json=OK, headers=h)).json()["re_read"] is True
    assert (await client.post(HB, json={**OK, "re_read_done": True}, headers=h)).json()["re_read"] is False
    assert (await client.post(HB, json={**OK, "re_read_done": True}, headers=h)).json()["re_read"] is False  # idempotent
    assert (await client.post(HB, json=OK, headers=h)).json()["re_read"] is False


async def test_history_lines_skip_payout_round(client, db, staff_setup):
    h = await pair(client)
    now = int(datetime.now(timezone.utc).timestamp())
    body = {"sent_at": now, "rules_version": "x", "lines": [{"at": now - 3600, "text": "[Printer] You withdrew $25,000"}]}
    r = await client.post("/api/member/console-ingest", json=body, headers=h)
    assert r.json()["saved"] == 0
    login(client, 3)
    assert "withdrawals" not in (await client.get("/api/member/payout-round")).json()
