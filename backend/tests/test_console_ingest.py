"""Tray app: pairing token, Bearer-only console routes, ingest of console.log lines."""
import time
from datetime import timedelta

from sqlalchemy import select

from backend.app import game_alerts
from backend.app.models import GameAlert, Member

from .conftest import login

URL = "/api/member/console-ingest"
SCANNER = "Scanner 2 was tripped by John Doe (Thief)."


async def pair(client, member_id=3):
    login(client, member_id)
    token = (await client.post("/api/member/console-token")).json()["token"]
    client.cookies.clear()
    return {"Authorization": f"Bearer {token}"}


def body(*lines, sent_at=None):
    now = int(time.time())
    return {"sent_at": sent_at or now, "rules_version": game_alerts.RULES_VERSION,
            "lines": [{"at": at if at is not None else now, "text": text} for text, at in ((l, None) if isinstance(l, str) else l for l in lines)]}


async def rows(db):
    db.expire_all()
    return (await db.scalars(select(GameAlert).order_by(GameAlert.id))).all()


async def test_token_create_regen_revoke(client, db, staff_setup):
    login(client, 3)
    assert (await client.get("/api/member/console-token")).json() == {"has_token": False}
    t1 = (await client.post("/api/member/console-token")).json()["token"]
    assert t1.startswith("po_") and (await client.get("/api/member/console-token")).json() == {"has_token": True}
    m = await db.get(Member, 3)
    assert m.console_token_hash == game_alerts_hash(t1) and t1 not in m.console_token_hash
    t2 = (await client.post("/api/member/console-token")).json()["token"]
    client.cookies.clear()
    assert (await client.get("/api/member/console-filter-rules", headers={"Authorization": f"Bearer {t1}"})).status_code == 401
    assert (await client.get("/api/member/console-filter-rules", headers={"Authorization": f"Bearer {t2}"})).status_code == 200
    login(client, 3)
    await client.delete("/api/member/console-token")
    assert (await client.get("/api/member/console-token")).json() == {"has_token": False}
    client.cookies.clear()
    assert (await client.get("/api/member/console-filter-rules", headers={"Authorization": f"Bearer {t2}"})).status_code == 401


def game_alerts_hash(t):
    from backend.app.main import hash_token
    return hash_token(t)


async def test_auth_boundaries(client, db, staff_setup):
    h = await pair(client)
    assert (await client.get("/api/member/me", headers=h)).status_code == 401  # Bearer only works on console routes
    assert (await client.get("/api/member/console-filter-rules")).status_code == 401
    login(client, 3)  # cookie only
    assert (await client.post(URL, json=body(SCANNER))).status_code == 401
    assert (await client.get("/api/member/console-filter-rules", headers={"Authorization": "Bearer nope"})).status_code == 401


async def test_left_member_token_rejected(client, db, staff_setup):
    h = await pair(client)
    (await db.get(Member, 3)).left_at = game_alerts.datetime.now(game_alerts.timezone.utc)
    await db.commit()
    assert (await client.get("/api/member/console-filter-rules", headers=h)).status_code == 401


async def test_filter_rules_accept_cookie(client, db, staff_setup):
    login(client, 3)
    assert (await client.get("/api/member/console-filter-rules")).json()["version"] == game_alerts.RULES_VERSION


async def test_log_ingest_cookie_only_and_stores(client, db, staff_setup):
    h = await pair(client)
    assert (await client.post("/api/member/log-ingest", json=body(SCANNER))).status_code == 401
    assert (await client.post("/api/member/log-ingest", headers=h, json=body(SCANNER))).status_code == 401
    login(client, 3)
    r = (await client.post("/api/member/log-ingest", json=body(SCANNER, SCANNER))).json()
    assert (r["saved"], r["dup"], r["tray"]) == (1, 1, False)
    assert len(await rows(db)) == 1


async def test_log_ingest_stores_nothing_while_tray_is_live(client, db, staff_setup):
    h = await pair(client)
    hb = {"app_version": "1", "state": "connected", "gmod_running": True}
    await client.post("/api/member/console-heartbeat", headers=h, json=hb)
    login(client, 3)
    r = (await client.post("/api/member/log-ingest", json=body(SCANNER))).json()
    assert r["tray"] is True and r["saved"] == 0 and [e["status"] for e in r["events"]] == ["tray"]
    assert await rows(db) == []
    client.cookies.clear()
    await client.post("/api/member/console-heartbeat", headers=h, json={**hb, "state": "paused"})
    login(client, 3)
    assert (await client.post("/api/member/log-ingest", json=body(SCANNER))).json()["tray"] is False
    assert len(await rows(db)) == 1


async def test_filter_rules_and_etag(client, db, staff_setup):
    h = await pair(client)
    r = await client.get("/api/member/console-filter-rules", headers=h)
    assert r.json() == {"version": game_alerts.RULES_VERSION, "contains": game_alerts.CONSOLE_RULES}
    assert r.headers["etag"] == f'"{game_alerts.RULES_VERSION}"'
    r = await client.get("/api/member/console-filter-rules", headers={**h, "If-None-Match": r.headers["etag"]})
    assert r.status_code == 304


async def test_live_line_is_posted_history_is_not(client, db, staff_setup):
    h = await pair(client)
    now = int(time.time())
    r = await client.post(URL, headers=h, json=body(SCANNER, ("Scanner 5 was tripped by Old Guy (Thief).", now - 3600), "chatter", sent_at=now))
    j = r.json()
    assert (j["saved"], j["dup"], j["ignored"], j["rules_version"]) == (2, 0, 1, game_alerts.RULES_VERSION)
    assert j["by_kind"] == {"scanner": {"saved": 2, "dup": 0, "old": 0, "ignored": 0}}
    assert [(e["kind"], e["status"]) for e in j["events"]] == [("scanner", "saved"), ("scanner", "history")]
    assert j["events"][0]["text"] == "Scanner 2 tripped by John Doe (Thief)" and set(j["events"][0]) == {"kind", "text", "status", "info", "at"}
    live, old = await rows(db)
    assert live.error is None and live.attempts == 0 and live.reporters == [3]
    assert old.attempts == 3 and old.error == game_alerts.HISTORY_NOTE


async def test_too_old_is_dropped_and_clock_skew_is_harmless(client, db, staff_setup):
    h = await pair(client)
    sent = int(time.time()) + 7200  # PC clock 2h fast: ages still relative to sent_at
    r = await client.post(URL, headers=h, json=body((SCANNER, sent - 5), ("Scanner 9 was tripped by X (Y).", sent - 15 * 86400), sent_at=sent))
    assert (r.json()["saved"], r.json()["ignored"]) == (1, 1)
    [row] = await rows(db)
    assert row.attempts == 0


async def test_tray_and_browser_reports_merge(client, db, staff_setup):
    h = await pair(client)
    await client.post(URL, headers=h, json=body(SCANNER))
    login(client, 3)
    r = await client.post("/api/member/game-alerts", json={"kind": "scanner", "num": "2", "who": "John Doe", "job": "Thief"})
    assert r.json()["duplicate"] is True
    client.cookies.clear()
    assert (await client.post(URL, headers=h, json=body(SCANNER))).json()["dup"] == 1
    assert len(await rows(db)) == 1


async def test_kills_go_through_the_raid_filter(client, db, staff_setup):
    h = await pair(client)
    kill = "Raider killed Our Guy using m9k_ak47"
    assert (await client.post(URL, headers=h, json=body(kill))).json()["ignored"] == 1  # no raid yet
    r = await client.post(URL, headers=h, json=body(SCANNER, "^1John Doe killed Our Guy using m9k_ak47"))
    assert r.json()["saved"] == 2


async def test_limits(client, db, staff_setup):
    h = await pair(client)
    assert (await client.post(URL, headers=h, json=body(*["x"] * 501))).status_code == 422
    assert (await client.post(URL, headers=h, json=body("x" * 1001))).status_code == 422
    big = {**body(), "pad": "x" * (257 * 1024)}
    assert (await client.post(URL, headers=h, json=big)).status_code == 413


def test_parse_line_parity():
    p = game_alerts.parse_line
    assert p(SCANNER) == {"kind": "scanner", "info": {"num": "2", "who": "John Doe", "job": "Thief"}}
    assert p("Your gang territory Car Park is being captured!") == {"kind": "territory", "info": {"name": "Car Park"}}
    assert p("{red TURF WAR} started for {yellow Park}!") == {"kind": "turfwar", "info": {"name": "Park"}}
    assert p("| {orange MUTINY Turf} | {red Plinko 1000x} won the turf battle for {yellow Park}") == {"kind": "turf_won", "info": {"name": "Park", "winner": "Plinko 1000x"}}
    assert p("^1A B killed C D using m9k_ak47") == {"kind": "kill", "info": {"killer": "A B", "victim": "C D", "weapon": "m9k_ak47"}}
    assert p(" PO_SIT_TAKEN ") == {"kind": "sit", "info": {}}
    assert p("[DarkRP] +500$") == {"kind": "withdrawal", "info": {"amount": 500, "src": "bot"}}
    assert p("[DarkRP] Successfully transferred 378000 USD to your vault!") == {"kind": "withdrawal", "info": {"amount": 378000, "src": "vault"}}
    assert p("hello") is None
    assert len(game_alerts.RULES_VERSION) == 12


def test_bearer_keys_only_console_routes():
    from starlette.requests import Request
    from backend.app.main import rate_limit_key

    def key(path):
        return rate_limit_key(Request({"type": "http", "path": path, "headers": [(b"authorization", b"Bearer po_rand")], "client": ("1.2.3.4", 1)}))
    assert key("/api/member/console-ingest").startswith("console:")
    assert key("/api/member/me") == "ip:1.2.3.4"


DL = "/api/member/download-tray-app"


async def test_download_requires_member(client, staff_setup):
    assert (await client.get(DL)).status_code == 401


async def test_download_404_when_missing(client, staff_setup, monkeypatch, tmp_path):
    monkeypatch.setenv("TRAY_EXE_PATH", str(tmp_path / "nope.exe"))
    login(client, 3)
    assert (await client.get(DL)).status_code == 404


async def test_download_serves_attachment(client, staff_setup, monkeypatch, tmp_path):
    exe = tmp_path / "phoenix_tray.exe"
    exe.write_bytes(b"MZfake")
    monkeypatch.setenv("TRAY_EXE_PATH", str(exe))
    login(client, 3)
    r = await client.get(DL)
    assert r.status_code == 200 and r.content == b"MZfake"
    assert r.headers["content-disposition"].startswith("attachment")


def test_tray_dotnet_built_in_rules_match_the_server_rules():
    """The .NET tray ships a copy of CONSOLE_RULES as its fallback; keep it in sync (tray-dotnet/PhoenixTray/Core/Filtering.cs)."""
    from pathlib import Path
    src = (Path(__file__).resolve().parents[2] / "tray-dotnet" / "PhoenixTray" / "Core" / "Filtering.cs").read_text(encoding="utf-8")
    missing = [r for r in game_alerts.CONSOLE_RULES if f'"{r}"' not in src]
    assert not missing, f"add these to DefaultContains in Filtering.cs: {missing}"


# --- event log ---------------------------------------------------------------------------------
from backend.app.models import EventLog  # noqa: E402
from .test_game_alerts import END, LOCK, START, join, leave  # noqa: E402

EVENTS = "/api/member/events/recent"


async def event_rows(db):
    db.expire_all()
    return [(r.kind, r.event_name, r.player) for r in (await db.scalars(select(EventLog).order_by(EventLog.id))).all()]


async def test_bearer_and_cookie_ingest_give_identical_event_rows(client, db, staff_setup):
    h = await pair(client)
    lines = [START, join("Hålet"), LOCK, leave("Hålet"), END]
    assert (await client.post(URL, json=body(*lines), headers=h)).json()["saved"] == 5
    bearer = await event_rows(db)
    await db.execute(EventLog.__table__.delete()); await db.commit()
    login(client, 3)
    assert (await client.post("/api/member/log-ingest", json=body(*lines))).json()["saved"] == 5
    assert await event_rows(db) == bearer == [("event_start", "Wall FFA", None), ("event_join", None, "Hålet"), ("event_locked", None, None),
                                              ("event_leave", None, "Hålet"), ("event_end", "Wall FFA", None)]
    assert await rows(db) == []  # never in game_alerts


async def test_two_reporters_same_event_line_is_one_row(client, db, staff_setup):
    h = await pair(client, 3)
    assert (await client.post(URL, json=body(leave("Lung")), headers=h)).json()["dup"] == 0
    h2 = await pair(client, 2)
    assert (await client.post(URL, json=body(leave("Lung")), headers=h2)).json()["dup"] == 1
    assert await event_rows(db) == [("event_leave", None, "Lung")]


async def test_history_event_lines_dedup_against_live_rows(client, db, staff_setup):
    h = await pair(client)
    await client.post(URL, json=body(leave("Lung")), headers=h)
    old = (leave("Lung"), int(time.time()) - 300)  # read later: estimated time, merges within HISTORY_SLACK
    assert (await client.post(URL, json=body(old), headers=h)).json()["dup"] == 1
    assert len(await event_rows(db)) == 1


async def test_events_recent_needs_cookie_and_has_shape(client, db, staff_setup):
    h = await pair(client)
    assert (await client.get(EVENTS, headers=h)).status_code == 401
    assert (await client.get(EVENTS)).status_code == 401
    login(client, 3)
    assert (await client.get(EVENTS)).json() == []
    await client.post("/api/member/log-ingest", json=body(START, join("Lung"), LOCK, leave("Lung")))
    [e] = (await client.get(EVENTS)).json()
    assert {"name", "started_at", "locked_at", "ended_at", "joined", "left", "joined_count", "left_after_lock_count"} <= set(e)
    assert e["name"] == "Wall FFA" and e["ended_at"] is None and e["left"][0]["player"] == "Lung"


async def test_replay_real_event_sequence(client, db, staff_setup):
    h = await pair(client)
    leavers = ["PopaOG", "CARL G", "Lung", "the wunk", "Hålet", "HewoStoopid", "Nils pyssling", "Spooky Angry Buffguy"]
    seq = [START] + [join(n) for n in ("Nils pyssling", "the wunk", "nettspend", "Hålet")] + [LOCK] + [leave(n) for n in leavers] + [END]
    assert (await client.post(URL, json=body(*seq), headers=h)).json()["saved"] == len(seq)
    login(client, 3)
    [e] = (await client.get(EVENTS)).json()
    assert e["name"] == "Wall FFA" and e["locked_at"] and e["ended_at"]
    assert e["joined_count"] == 4 and [x["player"] for x in e["left"]] == leavers and e["left_after_lock_count"] == 8
    assert all(x["after_lock"] for x in e["left"])
