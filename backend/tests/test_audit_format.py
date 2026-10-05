from backend.app.audit_format import MAX_LINES, change_lines, describe, flatten, label, value


def test_label_uses_known_names_then_humanizes():
    assert label("steam_id64") == "SteamID64"
    assert label("party_password") == "Party password"
    assert label("some_new_field") == "Some new field"


def test_value_formats():
    assert value("x", None) == "—"
    assert value("x", "") == "—"
    assert value("x", True) == "Yes"
    assert value("x", False) == "No"
    assert value("role_id", 123) == "<@&123>"
    assert value("new_rank_role_id", "456") == "<@&456>"
    assert value("count", 5) == "5"
    assert value("note", "a\nb") == "a b"


def test_value_turns_iso_timestamps_into_discord_timestamps():
    assert value("ends_at", "2026-01-01T00:00:00+00:00") == "<t:1767225600:f>"
    assert value("note", "2026-13-45T99:99:99") == "2026-13-45T99:99:99"  # looks like a date, isn't one


def test_value_truncates_long_text_and_lists():
    assert value("reason", "x" * 200) == "x" * 117 + "…"
    assert value("names", list(range(10))) == "0, 1, 2, 3, 4, 5, 6, 7 +2 more"


def test_value_dict_hides_bookkeeping():
    assert value("info", {"message_id": 1, "party_name": "P"}) == "Party name: P"
    assert value("info", {"message_id": 1}) == "—"


def test_flatten_unwraps_info_and_drops_hidden_keys():
    assert flatten({"info": {"party_name": "P", "message_id": 9}, "diagnostics": {}}) == {"party_name": "P"}
    assert flatten(None) == {}
    assert flatten(["not", "a", "dict"]) == {}


def test_change_lines_for_promotion():
    assert change_lines({"roles": [1, 2]}, {"role": 3}) == ["**Rank:** <@&1> <@&2> → <@&3>"]


def test_change_lines_for_promotion_without_previous_rank():
    assert change_lines({"roles": []}, {"role": 3}) == ["**Rank:** no rank → <@&3>"]


def test_change_lines_for_role_change():
    assert change_lines({"roles": [1, 2]}, {"roles": [2, 3]}) == ["**Added:** <@&3>", "**Removed:** <@&1>"]


def test_change_lines_shows_only_changed_values_plus_identifier():
    lines = change_lines({"blacklist_id": "PO-BL-0001", "reason": "old", "active": True}, {"blacklist_id": "PO-BL-0001", "reason": "new", "active": True})
    assert lines == ["**Blacklist ID:** PO-BL-0001", "**Reason:** old → new"]


def test_change_lines_with_only_new_values():
    assert change_lines(None, {"title": "Hi", "published": True}) == ["**Title:** Hi", "**Published:** Yes"]


def test_change_lines_are_capped():
    lines = change_lines(None, {f"field_{i}": i for i in range(MAX_LINES + 5)})
    assert len(lines) == MAX_LINES + 1
    assert lines[-1] == "… and 5 more"


def test_describe_known_action():
    info = describe({"action": "promote", "old": {"roles": [1]}, "new": {"role": 2}, "reason": "Good work"})
    assert info["title"] == "⬆️ Member promoted"
    assert info["category"] == "rank"
    assert info["reason"] == "Good work"
    assert info["lines"] == ["**Rank:** <@&1> → <@&2>"]


def test_describe_unknown_action_falls_back():
    info = describe({"action": "steam_unlinked_by_staff", "old": None, "new": None, "reason": None})
    assert info["title"] == "📋 Steam unlinked by staff"
    assert info["category"] == "system"
    assert info["lines"] == []


def test_describe_failed_action_shows_only_the_error():
    info = describe({"action": "loa_create_failed", "old": None, "new": {"action_id": 5, "payload": {"reason": "x"}, "error": "Member left"}, "reason": "Member left"})
    assert info["title"] == "⚠️ LOA creation failed"
    assert info["category"] == "failed"
    assert info["lines"] == ["**Error:** Member left"]


def test_describe_failed_action_without_error_uses_reason():
    info = describe({"action": "blacklist_failed", "old": None, "new": None, "reason": "Steam down"})
    assert info["lines"] == ["**Error:** Steam down"]


def test_describe_expired_loa_from_bot_sync():
    info = describe({"action": "loa_ended", "old": {"active": True}, "new": {"active": False, "ends_at": "2026-01-01T00:00:00+00:00"}, "reason": "LOA expired"})
    assert info["category"] == "loa"
    assert "**Active:** Yes → No" in info["lines"]


def test_party_password_never_shown_in_audit_lines():
    old = {"party_name": "P", "party_password": "old1", "base_location": "L"}
    new = {"party_name": "P", "party_password": "new2", "base_location": "L"}
    lines = change_lines(old, new)
    assert lines == ["**Party password:** changed"]
    assert change_lines(old, old) == []
    assert change_lines(None, new) == ["**Party password:** hidden", "**Party name:** P", "**Base location:** L"]
    assert "old1" not in str(describe({"action": "base_updated", "old": old, "new": {"info": new}, "reason": None}))
