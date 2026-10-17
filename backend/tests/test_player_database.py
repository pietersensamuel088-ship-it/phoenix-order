"""Tests for Permanent Player Database, In-Game Name Tracking & Staff Tools."""
from __future__ import annotations
import io
import pytest
from backend.tests.conftest import login
from backend.app.player_parser import clean_player_name, normalize_name, parse_player_line


def test_clean_and_normalize_name():
    assert clean_player_name("{yellow Recod}") == "Recod"
    assert clean_player_name("{blue Alice}") == "Alice"
    assert clean_player_name("^1Bob") == "Bob"
    assert clean_player_name("  John Doe  ") == "John Doe"
    assert normalize_name("{yellow Recod}") == "recod"
    assert normalize_name("  JOHN DOE  ") == "john doe"


def test_parse_player_lines():
    # 1. Join
    j = parse_player_line("Player Recod has joined the game")
    assert j is not None
    assert j["event_type"] == "join"
    assert j["player_name"] == "Recod"

    # 2. Leave / Timeout
    t = parse_player_line("Player Recod left the game (timed out)")
    assert t is not None
    assert t["event_type"] == "timeout"
    assert t["player_name"] == "Recod"

    l = parse_player_line("Player Alice left the game")
    assert l is not None
    assert l["event_type"] == "leave"
    assert l["player_name"] == "Alice"

    # 3. Kill
    k = parse_player_line("Alice killed Bob using ak47")
    assert k is not None
    assert k["event_type"] == "kill"
    assert k["player_name"] == "Alice"
    assert k["target_name"] == "Bob"
    assert k["weapon"] == "ak47"

    # 4. Death & Suicide
    d = parse_player_line("Bob was killed by prop_physics")
    assert d is not None
    assert d["event_type"] == "death"
    assert d["player_name"] == "Bob"
    assert d["weapon"] == "prop_physics"

    s = parse_player_line("Bob suicided!")
    assert s is not None
    assert s["event_type"] == "suicide"
    assert s["player_name"] == "Bob"

    # 5. Job Change
    jc = parse_player_line("[DarkRP] Recod has been made a Gun Dealer!")
    assert jc is not None
    assert jc["event_type"] == "job_change"
    assert jc["player_name"] == "Recod"
    assert jc["details"]["job"] == "Gun Dealer"

    # 6. RPName Change (Explicit evidence)
    nc = parse_player_line("[DarkRP] TTVRecod changed their RPName to: Recod")
    assert nc is not None
    assert nc["event_type"] == "rpname_change"
    assert nc["player_name"] == "Recod"
    assert nc["target_name"] == "TTVRecod"
    assert nc["details"]["old_name"] == "TTVRecod"
    assert nc["details"]["new_name"] == "Recod"

    # 7. Arrest & Release
    arr = parse_player_line("[DarkRP] Bob has been arrested by Officer Alice!")
    assert arr is not None
    assert arr["event_type"] == "arrest"
    assert arr["player_name"] == "Bob"
    assert arr["target_name"] == "Officer Alice"

    rel = parse_player_line("[DarkRP] Bob has been released from jail!")
    assert rel is not None
    assert rel["event_type"] == "release"
    assert rel["player_name"] == "Bob"

    # 8. Cuffs
    cuff = parse_player_line("[Cuffs] Officer Alice has handcuffed Bob with Handcuffs")
    assert cuff is not None
    assert cuff["event_type"] == "handcuff"
    assert cuff["player_name"] == "Officer Alice"
    assert cuff["target_name"] == "Bob"

    # 9. Bank Robbery
    bank = parse_player_line("{blue MUTINY Bank |} {yellow Recod} has started robbing the bank!")
    assert bank is not None
    assert bank["event_type"] == "bank_robbery"
    assert bank["player_name"] == "Recod"


@pytest.mark.asyncio
async def test_player_db_endpoints_and_ingestion(client, staff_setup, db):
    login(client, staff_setup["officer"], [500])

    # 1. Overview initially empty
    res = await client.get("/api/player-db/overview")
    assert res.status_code == 200
    ov = res.json()
    assert ov["total_players"] == 0
    assert ov["total_events"] == 0

    # 2. Ingest lines via tray ingest simulation (or historical import)
    sample_log = """Player Recod has joined the game
[DarkRP] Recod has been made a Gun Dealer!
Player Alice has joined the game
Alice killed Recod using ak47
[DarkRP] TTVRecod changed their RPName to: Recod
Player Recod left the game (timed out)
"""
    files = {"file": ("test_console.log", io.BytesIO(sample_log.encode("utf-8")), "text/plain")}
    imp_res = await client.post("/api/player-db/import", files=files)
    assert imp_res.status_code == 200
    imp_data = imp_res.json()
    assert imp_data["ok"] is True
    assert imp_data["events_created"] >= 5
    assert imp_data["players_created"] >= 2  # Recod, Alice (and old TTVRecod)

    # 3. Overview should reflect players
    ov2 = (await client.get("/api/player-db/overview")).json()
    assert ov2["total_players"] >= 2
    assert ov2["total_events"] >= 5

    # 4. Search autocomplete
    search_res = await client.get("/api/player-db/search?q=rec")
    assert search_res.status_code == 200
    matches = search_res.json()
    assert len(matches) >= 1
    recod_match = next(m for m in matches if m["name"] == "Recod")
    assert recod_match["last_job"] == "Gun Dealer"
    assert recod_match["death_count"] >= 1
    assert recod_match["join_count"] >= 1

    # 5. List players
    list_res = await client.get("/api/player-db?search=Recod")
    assert list_res.status_code == 200
    plist = list_res.json()["players"]
    assert len(plist) >= 1
    recod_id = plist[0]["id"]

    # 6. Player profile
    prof_res = await client.get(f"/api/player-db/{recod_id}")
    assert prof_res.status_code == 200
    prof = prof_res.json()
    assert prof["player"]["name"] == "Recod"
    assert len(prof["name_history"]) >= 1
    assert prof["name_history"][0]["old_name"] == "TTVRecod"
    assert prof["name_history"][0]["new_name"] == "Recod"
    assert len(prof["recent_events"]) >= 1

    # 7. Update player notes and watchlist
    patch_res = await client.patch(
        f"/api/player-db/{recod_id}",
        json={"is_watchlisted": True, "notes": "Suspected RDM on bank heist", "steam_id64": "76561198000000001"}
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["is_watchlisted"] is True
    assert patch_res.json()["steam_id64"] == "76561198000000001"

    # 8. Identity linking / Relationships
    alice_match = next(m for m in (await client.get("/api/player-db/search?q=alice")).json() if m["name"] == "Alice")
    alice_id = alice_match["id"]

    rel_create = await client.post(
        "/api/player-db/relationships",
        json={
            "player_a_id": recod_id,
            "player_b_id": alice_id,
            "relationship_type": "alias",
            "confidence_score": 85,
            "evidence_notes": "Mentioned being on alt in Discord",
        }
    )
    assert rel_create.status_code == 200
    rel_id = rel_create.json()["id"]

    # Confirm relationship
    rel_rev = await client.patch(
        f"/api/player-db/relationships/{rel_id}",
        json={"status": "confirmed", "evidence_notes": "Confirmed by IP log matching"}
    )
    assert rel_rev.status_code == 200
    assert rel_rev.json()["status"] == "confirmed"

    # List relationships
    rels = (await client.get("/api/player-db/relationships")).json()
    assert len(rels) >= 1
    assert rels[0]["status"] == "confirmed"

    # 9. Global Name History log
    nh_res = await client.get("/api/player-db/name-history")
    assert nh_res.status_code == 200
    nh_data = nh_res.json()
    assert len(nh_data["history"]) >= 1
    assert nh_data["history"][0]["old_name"] == "TTVRecod"

    # 10. Global recent events feed
    events_res = await client.get("/api/player-db/events/recent")
    assert events_res.status_code == 200
    assert len(events_res.json()) >= 1

    # 11. Collector health endpoint
    collectors_res = await client.get("/api/player-db/collectors")
    assert collectors_res.status_code == 200
    assert isinstance(collectors_res.json(), list)
