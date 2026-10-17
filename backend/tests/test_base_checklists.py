"""Tests for Base Checklists system (official rules, checklists, rechecks, permissions, and images)."""
from __future__ import annotations
import io
import pytest
from backend.tests.conftest import login

VALID_PNG = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082")


@pytest.mark.asyncio
async def test_base_checklist_permissions(client, staff_setup):
    # Unauthenticated -> 401
    res = await client.get("/api/base-checks")
    assert res.status_code == 401

    # Non-staff recruit -> 403
    login(client, staff_setup["recruit"], [100])
    res = await client.get("/api/base-checks")
    assert res.status_code == 403

    # Authorized officer -> 200
    login(client, staff_setup["officer"], [500])
    res = await client.get("/api/base-checks")
    assert res.status_code == 200
    data = res.json()
    assert "checks" in data
    assert "stats" in data
    assert data["stats"]["total"] == 0


@pytest.mark.asyncio
async def test_get_rules_templates(client, staff_setup):
    login(client, staff_setup["officer"], [500])
    res = await client.get("/api/base-checks/rules")
    assert res.status_code == 200
    data = res.json()
    assert "normal" in data
    assert "megabase" in data

    normal_rules = {r["id"]: r for r in data["normal"]}
    megabase_rules = {r["id"]: r for r in data["megabase"]}

    # Normal bases allow max 4 keypad doors
    assert "rule_3_2_max_keypad_doors" in normal_rules
    assert "Maximum 4 Keypad Fading Doors" in normal_rules["rule_3_2_max_keypad_doors"]["title"]

    # Megabases allow max 3 keypad doors and require rule 3.16 items
    assert "rule_3_2_max_keypad_doors_megabase" in megabase_rules
    assert "Maximum 3 Keypad Fading Doors" in megabase_rules["rule_3_2_max_keypad_doors_megabase"]["title"]
    assert "rule_3_16_party_count" in megabase_rules
    assert "rule_3_16_moderator_approval" in megabase_rules
    assert "rule_3_16_1_gang_area_limit" in megabase_rules


@pytest.mark.asyncio
async def test_create_base_check_minimal_fields(client, staff_setup):
    login(client, staff_setup["officer"], [500])

    # Only base_type is provided (owner name, steam id, notes optional)
    res = await client.post("/api/base-checks", json={"base_type": "normal"})
    assert res.status_code == 200
    data = res.json()
    assert data["id"] is not None
    assert data["base_type"] == "normal"
    assert data["owner_name"] is None
    assert data["steam_id64"] is None
    assert data["status"] == "in_progress"
    assert data["created_by_id"] == staff_setup["officer"]
    assert data["created_by_name"] == "Officer"
    assert len(data["items"]) >= 15
    assert len(data["recheck_history"]) == 1
    assert data["recheck_history"][0]["action"] == "created"


@pytest.mark.asyncio
async def test_create_megabase_check_with_details(client, staff_setup):
    login(client, staff_setup["officer"], [500])

    payload = {
        "base_type": "megabase",
        "owner_name": "PhoenixLeader",
        "steam_id64": "76561198012345678",
        "reset_period": "Reset 14",
        "notes": "Large 3-building megabase in District 4",
    }
    res = await client.post("/api/base-checks", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["base_type"] == "megabase"
    assert data["owner_name"] == "PhoenixLeader"
    assert data["steam_id64"] == "76561198012345678"
    assert data["reset_period"] == "Reset 14"
    assert data["notes"] == "Large 3-building megabase in District 4"

    # Verify megabase specific items are in the checklist
    item_ids = [it["id"] for it in data["items"]]
    assert "rule_3_16_party_count" in item_ids
    assert "rule_3_16_moderator_approval" in item_ids
    assert "rule_3_2_max_keypad_doors_megabase" in item_ids
    assert "rule_3_2_max_keypad_doors" not in item_ids  # Should NOT have the normal 4 door rule


@pytest.mark.asyncio
async def test_checklist_progress_and_rule_enforcement(client, staff_setup):
    login(client, staff_setup["officer"], [500])

    # Create check
    create_res = await client.post("/api/base-checks", json={"base_type": "normal", "owner_name": "TestSubject"})
    check_id = create_res.json()["id"]

    # Mark an item as having an issue
    update_res = await client.put(
        f"/api/base-checks/{check_id}",
        json={
            "items": [
                {
                    "id": "rule_3_11_spacing_2x2",
                    "status": "issue",
                    "note": "Only 1 player gap between door 1 and door 2",
                    "needs_fixing": True,
                }
            ]
        },
    )
    assert update_res.status_code == 200
    updated = update_res.json()
    assert updated["status"] == "issues_found"
    assert updated["issues_count"] == 1
    assert len(updated["outstanding_issues"]) == 1
    assert updated["outstanding_issues"][0]["id"] == "rule_3_11_spacing_2x2"
    assert "Only 1 player gap" in updated["outstanding_issues"][0]["note"]

    # RULE ENFORCEMENT: Cannot mark base as 'passed' while an issue remains!
    pass_attempt = await client.put(
        f"/api/base-checks/{check_id}",
        json={"status": "passed"},
    )
    assert pass_attempt.status_code == 400
    assert "unresolved" in pass_attempt.json()["detail"].lower()

    # Mark all items as compliant
    items_to_pass = [
        {"id": it["id"], "status": "compliant", "note": ""}
        for it in updated["items"]
    ]
    pass_res = await client.put(
        f"/api/base-checks/{check_id}",
        json={"items": items_to_pass, "status": "passed"},
    )
    assert pass_res.status_code == 200
    passed_data = pass_res.json()
    assert passed_data["status"] == "passed"
    assert passed_data["issues_count"] == 0
    assert passed_data["compliant_count"] == passed_data["total_items"]


@pytest.mark.asyncio
async def test_recheck_history_and_notes(client, staff_setup):
    login(client, staff_setup["officer"], [500])

    create_res = await client.post("/api/base-checks", json={"base_type": "normal"})
    check_id = create_res.json()["id"]

    # Officer records issue
    await client.put(
        f"/api/base-checks/{check_id}",
        json={
            "items": [
                {"id": "rule_3_1_kos_signs", "status": "issue", "note": "KOS sign missing at front entrance"}
            ]
        },
    )

    # Admin performs recheck
    login(client, staff_setup["admin"], [900])
    recheck_res = await client.post(
        f"/api/base-checks/{check_id}/recheck",
        json={
            "notes": "Base owner placed new KOS sign with 3 legitimate reasons. Spacing verified.",
            "items": [
                {"id": "rule_3_1_kos_signs", "status": "compliant", "note": "Verified fixed"}
            ],
            "status": "awaiting_recheck",
        },
    )
    assert recheck_res.status_code == 200
    data = recheck_res.json()
    assert data["last_checked_by_id"] == staff_setup["admin"]
    assert data["last_checked_by_name"] == "Admin"
    assert data["status"] == "awaiting_recheck"

    # History should contain created, updated, and recheck entries
    actions = [h["action"] for h in data["recheck_history"]]
    assert "created" in actions
    assert "updated" in actions
    assert "recheck" in actions


@pytest.mark.asyncio
async def test_base_check_images_upload_and_security(client, staff_setup):
    login(client, staff_setup["officer"], [500])

    create_res = await client.post("/api/base-checks", json={"base_type": "normal"})
    check_id = create_res.json()["id"]

    # Upload invalid file (text file disguised as png)
    res_bad = await client.post(
        f"/api/base-checks/{check_id}/images",
        files={"file": ("fake.png", b"not an image", "image/png")},
    )
    assert res_bad.status_code == 415

    # Upload valid PNG image
    res_img = await client.post(
        f"/api/base-checks/{check_id}/images",
        files={"file": ("base_entrance.png", VALID_PNG, "image/png")},
    )
    assert res_img.status_code == 200
    img_data = res_img.json()
    assert img_data["id"] is not None
    assert img_data["image_type"] == "image/png"
    assert img_data["byte_size"] == len(VALID_PNG)
    image_id = img_data["id"]

    # Fetch image and test security headers
    get_res = await client.get(f"/api/base-checks/{check_id}/images/{image_id}")
    assert get_res.status_code == 200
    assert get_res.content == VALID_PNG
    assert get_res.headers.get("x-content-type-options") == "nosniff"
    assert "default-src 'none'" in get_res.headers.get("content-security-policy", "")

    # Delete image
    del_res = await client.delete(f"/api/base-checks/{check_id}/images/{image_id}")
    assert del_res.status_code == 200

    # Ensure it's gone
    get_res2 = await client.get(f"/api/base-checks/{check_id}/images/{image_id}")
    assert get_res2.status_code == 404


@pytest.mark.asyncio
async def test_search_filter_and_delete_checks(client, staff_setup):
    login(client, staff_setup["officer"], [500])

    # Create two checks
    c1 = (await client.post("/api/base-checks", json={"base_type": "normal", "owner_name": "AlphaOwner", "reset_period": "Reset12"})).json()
    c2 = (await client.post("/api/base-checks", json={"base_type": "megabase", "owner_name": "BetaOwner", "reset_period": "Reset14"})).json()

    # Filter by base_type
    res_megabase = await client.get("/api/base-checks?base_type=megabase")
    assert res_megabase.status_code == 200
    checks = res_megabase.json()["checks"]
    assert any(c["id"] == c2["id"] for c in checks)
    assert not any(c["id"] == c1["id"] for c in checks)

    # Search by owner name
    res_search = await client.get("/api/base-checks?search=AlphaOwner")
    assert res_search.status_code == 200
    assert len(res_search.json()["checks"]) == 1
    assert res_search.json()["checks"][0]["id"] == c1["id"]

    # Delete check: non-creator non-admin cannot delete
    # Clerk (role 300) doesn't have members.read so they can't even access; let's test admin can delete c1
    login(client, staff_setup["admin"], [900])
    del_res = await client.delete(f"/api/base-checks/{c1['id']}")
    assert del_res.status_code == 200

    # Verify c1 is gone
    get_c1 = await client.get(f"/api/base-checks/{c1['id']}")
    assert get_c1.status_code == 404


@pytest.mark.asyncio
async def test_daily_restart_active_past_modes(client, staff_setup, db):
    from datetime import datetime, timedelta, timezone
    from backend.app.models import BaseCheck
    from backend.app.base_checklist_rules import get_daily_restart_window

    login(client, staff_setup["officer"], [500])

    cycle_start, cycle_end = get_daily_restart_window()

    # Create check created right now -> active
    c_active = (await client.post("/api/base-checks", json={"base_type": "normal", "owner_name": "ActivePlayer"})).json()
    assert c_active["is_active_reset"] is True

    # Manually create a check with created_at 2 days ago -> past
    past_time = cycle_start - timedelta(days=2)
    past_check = BaseCheck(
        base_type="normal",
        owner_name="PastPlayer",
        created_by_id=staff_setup["officer"],
        created_by_name="Officer",
        status="passed",
        items=[],
        created_at=past_time,
    )
    db.add(past_check)
    await db.commit()
    await db.refresh(past_check)

    # Filter period_mode=active
    res_active = await client.get("/api/base-checks?period_mode=active")
    assert res_active.status_code == 200
    active_ids = [c["id"] for c in res_active.json()["checks"]]
    assert c_active["id"] in active_ids
    assert past_check.id not in active_ids

    # Filter period_mode=past
    res_past = await client.get("/api/base-checks?period_mode=past")
    assert res_past.status_code == 200
    past_ids = [c["id"] for c in res_past.json()["checks"]]
    assert past_check.id in past_ids
    assert c_active["id"] not in past_ids

    # Check stats contain active_count and past_count
    stats = res_active.json()["stats"]
    assert stats["active_count"] >= 1
    assert stats["past_count"] >= 1

