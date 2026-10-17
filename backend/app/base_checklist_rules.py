"""Official Mutiny DarkRP rule definitions for Base Checklists.

Derived directly from official server rules at https://rules.mty.gg (Section 3 Property/Building Rules and Section 4).
Separate checklists are maintained for Normal Bases and Megabases.
"""
from __future__ import annotations
from typing import Any

NORMAL_BASE_RULES = [
    {
        "id": "rule_3_1_kos_signs",
        "category": "entrance",
        "rule_number": "Rule 3.1",
        "title": "KOS Signs & Justifiable Reasons",
        "description": "Up to 3 KOS signs with up to 3 legitimate, justifiable reasons (loitering, unwanted, or annoying are NOT allowed). Same reasons on all signs, visible, legible font/color, min font size 50. Must be placed at the front door (Rule 3.5).",
        "rule_url": "https://rules.mty.gg/#3.1",
    },
    {
        "id": "rule_3_1_no_funnelling_public",
        "category": "entrance",
        "rule_number": "Rule 3.1",
        "title": "No Non-Raider Obstacle Funnelling",
        "description": "Base does not funnel or force non-raiders to navigate around base obstacles along traditional walkways or public paths (except small walkway or supports).",
        "rule_url": "https://rules.mty.gg/#3.1",
    },
    {
        "id": "rule_3_1_no_collided_props",
        "category": "defenses",
        "rule_number": "Rule 3.1",
        "title": "No-Collided Props Restrictions",
        "description": "No no-collided props may be used as part of base defenses. Any no-collided props in base cannot be an opaque material/color.",
        "rule_url": "https://rules.mty.gg/#3.1",
    },
    {
        "id": "rule_3_2_max_keypad_doors",
        "category": "fading_doors",
        "rule_number": "Rule 3.2",
        "title": "Maximum 4 Keypad Fading Doors",
        "description": "Maximum 4 keypad-controlled fading doors a raider must crack to reach all items of value (printers, bitminers, meth, etc.). Each keypad controls max 1 fading door.",
        "rule_url": "https://rules.mty.gg/#3.2",
    },
    {
        "id": "rule_3_2_door_dimensions_delay",
        "category": "fading_doors",
        "rule_number": "Rule 3.2",
        "title": "Fading Door Sizing & Immediate Opening",
        "description": "Fading doors must have 0-second opening delay, owned by the same person who placed keypads, cannot be hollowed out, and must be at least cube05x1x05 in size.",
        "rule_url": "https://rules.mty.gg/#3.2",
    },
    {
        "id": "rule_3_2_1_viable_entrance",
        "category": "entrance",
        "rule_number": "Rule 3.2.1",
        "title": "Viable Entrance Maintained",
        "description": "If an entrance is prop-blocked, there must still be at least one viable entrance into the base.",
        "rule_url": "https://rules.mty.gg/#3.2.1",
    },
    {
        "id": "rule_3_3_no_button_main_entrance",
        "category": "fading_doors",
        "rule_number": "Rule 3.3",
        "title": "No Button Doors on Main Entrance & Max 3 Buttons",
        "description": "No button-controlled fading doors on main entrance/path to slow raiders. Buttons may only control shooting windows or small rooms/shelves. Max 3 buttons per base.",
        "rule_url": "https://rules.mty.gg/#3.3",
    },
    {
        "id": "rule_3_3_3_4_door_timers",
        "category": "fading_doors",
        "rule_number": "Rule 3.3 & 3.4",
        "title": "Fading Door Open Hold Timers",
        "description": "Keypad doors must stay open for at least 5 seconds. Button doors must have toggle enabled and stay open for at least 3 seconds. Max 1 keypad/button on each side, clearly identifiable.",
        "rule_url": "https://rules.mty.gg/#3.4",
    },
    {
        "id": "rule_3_3_3_7_shooting_windows",
        "category": "defenses",
        "rule_number": "Rule 3.3 & 3.7",
        "title": "Shooting Windows & Peek Visibility",
        "description": "Shooting windows must be at least 075x1x075 cube. Defender head and upper torso must be clearly visible when peeking/firing. No head-glitching, unfair concealed angles, or ceiling shooting directly above player heads.",
        "rule_url": "https://rules.mty.gg/#3.7",
    },
    {
        "id": "rule_3_5_location_grounding",
        "category": "location",
        "rule_number": "Rule 3.5",
        "title": "Location & Grounding",
        "description": "Base is not built in or around spawn tunnels or map tunnels. Base cannot be floating off the ground.",
        "rule_url": "https://rules.mty.gg/#3.5",
    },
    {
        "id": "rule_3_6_accessibility_on_foot",
        "category": "entrance",
        "rule_number": "Rule 3.6",
        "title": "On-Foot Accessibility (No Crouch/Jump/Water/Pipes)",
        "description": "Must be accessible on foot without crouching, jumping, world doors parkour, sewer pipes, ledges, or water prop-hopping.",
        "rule_url": "https://rules.mty.gg/#3.6",
    },
    {
        "id": "rule_3_6_linearity_turns",
        "category": "entrance",
        "rule_number": "Rule 3.6",
        "title": "Linear Entrance (Max 4 Turns, No Mazes/Zig-Zags)",
        "description": "Entrance must be linear, not a maze, no dead ends, no zig-zags. Maximum 4 turns in entrance (90° = 1 turn, 180° = 2 turns, counting both world and player props).",
        "rule_url": "https://rules.mty.gg/#3.6",
    },
    {
        "id": "rule_3_6_no_invisible_blackout",
        "category": "defenses",
        "rule_number": "Rule 3.6",
        "title": "No Invisible Props, Blackout Bases, or One-Way Shoot-Through",
        "description": "No invisible props, disorienting materials, or blackout bases. Cannot shoot through one-way props. Camera/scanner entities must be destructible (not concealed inside/behind props).",
        "rule_url": "https://rules.mty.gg/#3.6",
    },
    {
        "id": "rule_3_7_trip_scanners",
        "category": "defenses",
        "rule_number": "Rule 3.7",
        "title": "Trip Scanner Limit (Max 3)",
        "description": "Maximum 3 Trip Scanners per base. Both raiders and defenders must be visible to each other when gunfire begins.",
        "rule_url": "https://rules.mty.gg/#3.7",
    },
    {
        "id": "rule_3_8_no_pixel_perfect",
        "category": "defenses",
        "rule_number": "Rule 3.8",
        "title": "No Pixel-Perfect Gaps",
        "description": "No narrow gaps that are only a few pixels larger than the player hitbox designed to restrict or slow down movement.",
        "rule_url": "https://rules.mty.gg/#3.8",
    },
    {
        "id": "rule_3_10_no_map_blocking",
        "category": "location",
        "rule_number": "Rule 3.10",
        "title": "No Map Area or NPC Blocking",
        "description": "Cannot block off large map areas (e.g. industrial, residential, beach). Smaller dead ends allowed without interfering with RP. NPCs must not be inside base.",
        "rule_url": "https://rules.mty.gg/#3.10",
    },
    {
        "id": "rule_3_11_spacing_2x2",
        "category": "fading_doors",
        "rule_number": "Rule 3.11",
        "title": "Fading Door Spacing (2x2 Player Box)",
        "description": "Distance between fading doors must support 2 players in all directions (2x2 box / 4 players in box formation). Cannot funnel raiders into confined straight line of fire.",
        "rule_url": "https://rules.mty.gg/#3.11",
    },
    {
        "id": "rule_3_14_rooftop_bases",
        "category": "location",
        "rule_number": "Rule 3.14",
        "title": "Rooftop Base Restrictions (If Applicable)",
        "description": "Single building rooftop only; cannot extend to adjacent roofs/tunnels. Requires permission from building owner below. No overhang onto street; easily accessible on foot.",
        "rule_url": "https://rules.mty.gg/#3.14",
    },
    {
        "id": "rule_3_15_traps_pitfalls",
        "category": "entrance",
        "rule_number": "Rule 3.15",
        "title": "No Traps or Unretreatable Slopes",
        "description": "No trap floors or ditches where raiders fall through or get stuck. Raiders must be able to exit the exact same way they entered (no steep ledges preventing retreat).",
        "rule_url": "https://rules.mty.gg/#3.15",
    },
    {
        "id": "rule_4_12_territory_flags",
        "category": "location",
        "rule_number": "Rule 4.12",
        "title": "Territory Flags Not Enclosed",
        "description": "Bases cannot be built to encase or block off a Territory Flag. All flags must remain accessible to the public and not accessible to occupants from inside.",
        "rule_url": "https://rules.mty.gg/#4.12",
    },
]

MEGABASE_RULES = [
    {
        "id": "rule_3_16_party_count",
        "category": "megabase",
        "rule_number": "Rule 3.16",
        "title": "Party Member Requirements (6 to 15 Players)",
        "description": "Must have at least 6 players inside a single party at creation/construction time. Maximum 15 players total in the base, and all members must be in the same party.",
        "rule_url": "https://rules.mty.gg/#3.16",
    },
    {
        "id": "rule_3_16_moderator_approval",
        "category": "megabase",
        "rule_number": "Rule 3.16",
        "title": "Moderator+ Approval Required",
        "description": "Must be officially approved by a Moderator or above before building at that location. Cannot pre-build before approval.",
        "rule_url": "https://rules.mty.gg/#3.16",
    },
    {
        "id": "rule_3_16_max_buildings",
        "category": "megabase",
        "rule_number": "Rule 3.16",
        "title": "Maximum 3 Buildings / Rooftops",
        "description": "Megabase may take up to a maximum of 3 buildings or rooftops. Cannot block off a large/full section of the map (Rule 3.10).",
        "rule_url": "https://rules.mty.gg/#3.16",
    },
    {
        "id": "rule_3_16_entity_ownership",
        "category": "megabase",
        "rule_number": "Rule 3.16",
        "title": "Entity Ownership by Building",
        "description": "Each base owner/user must keep their entities (printers, bitminers, meth, etc.) strictly within their own assigned base/building.",
        "rule_url": "https://rules.mty.gg/#3.16",
    },
    {
        "id": "rule_3_16_kos_sign_megabase",
        "category": "megabase",
        "rule_number": "Rule 3.16",
        "title": "KOS Sign Explicitly States 'Mega-Base'",
        "description": "The KOS sign must explicitly state that it is a 'Mega-Base' in clear, legible lettering (font size >= 50, valid justifiable reasons).",
        "rule_url": "https://rules.mty.gg/#3.16",
    },
    {
        "id": "rule_3_16_server_limit",
        "category": "megabase",
        "rule_number": "Rule 3.16",
        "title": "Server Megabase Cap (Max 5)",
        "description": "A maximum of 5 megabases can be approved/active across the entire server at one time, including single-structure megabases.",
        "rule_url": "https://rules.mty.gg/#3.16",
    },
    {
        "id": "rule_3_16_1_gang_area_limit",
        "category": "megabase",
        "rule_number": "Rule 3.16.1",
        "title": "Gang Limit: 1 Megabase Per Map Area",
        "description": "Each gang is limited to one megabase per area of the map (e.g. a gang cannot have two megabases in the Sewers).",
        "rule_url": "https://rules.mty.gg/#3.16.1",
    },
    {
        "id": "rule_3_2_max_keypad_doors_megabase",
        "category": "fading_doors",
        "rule_number": "Rule 3.2",
        "title": "Maximum 3 Keypad Fading Doors (Megabase Rule)",
        "description": "Megabases are restricted to a maximum of 3 keypad-controlled fading doors that a raider must crack to access all items of value (compared to 4 for normal bases).",
        "rule_url": "https://rules.mty.gg/#3.2",
    },
    {
        "id": "rule_3_2_door_dimensions_delay",
        "category": "fading_doors",
        "rule_number": "Rule 3.2",
        "title": "Fading Door Sizing & Immediate Opening",
        "description": "Fading doors must have 0-second opening delay, owned by the same person who placed keypads, cannot be hollowed out, and must be at least cube05x1x05 in size.",
        "rule_url": "https://rules.mty.gg/#3.2",
    },
    {
        "id": "rule_3_2_1_viable_entrance",
        "category": "entrance",
        "rule_number": "Rule 3.2.1",
        "title": "Viable Entrance Maintained",
        "description": "If an entrance is prop-blocked, there must still be at least one viable entrance into the base.",
        "rule_url": "https://rules.mty.gg/#3.2.1",
    },
    {
        "id": "rule_3_3_no_button_main_entrance",
        "category": "fading_doors",
        "rule_number": "Rule 3.3",
        "title": "No Button Doors on Main Entrance & Max 3 Buttons",
        "description": "No button-controlled fading doors on main entrance/path to slow raiders. Buttons may only control shooting windows or small rooms/shelves. Max 3 buttons per base.",
        "rule_url": "https://rules.mty.gg/#3.3",
    },
    {
        "id": "rule_3_3_3_4_door_timers",
        "category": "fading_doors",
        "rule_number": "Rule 3.3 & 3.4",
        "title": "Fading Door Open Hold Timers",
        "description": "Keypad doors must stay open for at least 5 seconds. Button doors must have toggle enabled and stay open for at least 3 seconds. Max 1 keypad/button on each side, clearly identifiable.",
        "rule_url": "https://rules.mty.gg/#3.4",
    },
    {
        "id": "rule_3_3_3_7_shooting_windows",
        "category": "defenses",
        "rule_number": "Rule 3.3 & 3.7",
        "title": "Shooting Windows & Peek Visibility",
        "description": "Shooting windows must be at least 075x1x075 cube. Defender head and upper torso must be clearly visible when peeking/firing. No head-glitching, unfair concealed angles, or ceiling shooting directly above player heads.",
        "rule_url": "https://rules.mty.gg/#3.7",
    },
    {
        "id": "rule_3_5_location_grounding",
        "category": "location",
        "rule_number": "Rule 3.5",
        "title": "Location & Grounding",
        "description": "Base is not built in or around spawn tunnels or map tunnels. Base cannot be floating off the ground.",
        "rule_url": "https://rules.mty.gg/#3.5",
    },
    {
        "id": "rule_3_6_accessibility_on_foot",
        "category": "entrance",
        "rule_number": "Rule 3.6",
        "title": "On-Foot Accessibility (No Crouch/Jump/Water/Pipes)",
        "description": "Must be accessible on foot without crouching, jumping, world doors parkour, sewer pipes, ledges, or water prop-hopping.",
        "rule_url": "https://rules.mty.gg/#3.6",
    },
    {
        "id": "rule_3_6_linearity_turns",
        "category": "entrance",
        "rule_number": "Rule 3.6",
        "title": "Linear Entrance (Max 4 Turns, No Mazes/Zig-Zags)",
        "description": "Entrance must be linear, not a maze, no dead ends, no zig-zags. Maximum 4 turns in entrance (90° = 1 turn, 180° = 2 turns, counting both world and player props).",
        "rule_url": "https://rules.mty.gg/#3.6",
    },
    {
        "id": "rule_3_6_no_invisible_blackout",
        "category": "defenses",
        "rule_number": "Rule 3.6",
        "title": "No Invisible Props, Blackout Bases, or One-Way Shoot-Through",
        "description": "No invisible props, disorienting materials, or blackout bases. Cannot shoot through one-way props. Camera/scanner entities must be destructible (not concealed inside/behind props).",
        "rule_url": "https://rules.mty.gg/#3.6",
    },
    {
        "id": "rule_3_7_trip_scanners",
        "category": "defenses",
        "rule_number": "Rule 3.7",
        "title": "Trip Scanner Limit (Max 3)",
        "description": "Maximum 3 Trip Scanners per base. Both raiders and defenders must be visible to each other when gunfire begins.",
        "rule_url": "https://rules.mty.gg/#3.7",
    },
    {
        "id": "rule_3_8_no_pixel_perfect",
        "category": "defenses",
        "rule_number": "Rule 3.8",
        "title": "No Pixel-Perfect Gaps",
        "description": "No narrow gaps that are only a few pixels larger than the player hitbox designed to restrict or slow down movement.",
        "rule_url": "https://rules.mty.gg/#3.8",
    },
    {
        "id": "rule_3_10_no_map_blocking",
        "category": "location",
        "rule_number": "Rule 3.10",
        "title": "No Map Area or NPC Blocking",
        "description": "Cannot block off large map areas (e.g. industrial, residential, beach). Smaller dead ends allowed without interfering with RP. NPCs must not be inside base.",
        "rule_url": "https://rules.mty.gg/#3.10",
    },
    {
        "id": "rule_3_11_spacing_2x2",
        "category": "fading_doors",
        "rule_number": "Rule 3.11",
        "title": "Fading Door Spacing (2x2 Player Box)",
        "description": "Distance between fading doors must support 2 players in all directions (2x2 box / 4 players in box formation). Cannot funnel raiders into confined straight line of fire.",
        "rule_url": "https://rules.mty.gg/#3.11",
    },
    {
        "id": "rule_3_14_rooftop_bases",
        "category": "location",
        "rule_number": "Rule 3.14",
        "title": "Rooftop Base Restrictions (If Applicable)",
        "description": "Max 3 rooftops; cannot extend to unapproved roofs/tunnels. Requires permission from building owner below. No overhang onto street; easily accessible on foot.",
        "rule_url": "https://rules.mty.gg/#3.14",
    },
    {
        "id": "rule_3_15_traps_pitfalls",
        "category": "entrance",
        "rule_number": "Rule 3.15",
        "title": "No Traps or Unretreatable Slopes",
        "description": "No trap floors or ditches where raiders fall through or get stuck. Raiders must be able to exit the exact same way they entered (no steep ledges preventing retreat).",
        "rule_url": "https://rules.mty.gg/#3.15",
    },
    {
        "id": "rule_4_12_territory_flags",
        "category": "location",
        "rule_number": "Rule 4.12",
        "title": "Territory Flags Not Enclosed",
        "description": "Bases cannot be built to encase or block off a Territory Flag. All flags must remain accessible to the public and not accessible to occupants from inside.",
        "rule_url": "https://rules.mty.gg/#4.12",
    },
]

VALID_BASE_TYPES = {"normal", "megabase"}
VALID_STATUSES = {"in_progress", "issues_found", "awaiting_recheck", "passed"}


def get_rules_for_type(base_type: str) -> list[dict[str, str]]:
    if base_type == "megabase":
        return MEGABASE_RULES
    return NORMAL_BASE_RULES


def generate_initial_items(base_type: str) -> list[dict[str, Any]]:
    rules = get_rules_for_type(base_type)
    return [
        {
            "id": r["id"],
            "rule_number": r["rule_number"],
            "title": r["title"],
            "description": r["description"],
            "rule_url": r["rule_url"],
            "category": r.get("category", "general"),
            "status": "pending",  # "compliant" | "issue" | "pending"
            "note": "",
            "needs_fixing": False,
            "verified_at": None,
            "verified_by": None,
        }
        for r in rules
    ]


def summarize_items(items: list[dict[str, Any]]) -> dict[str, Any]:
    total = len(items)
    compliant = sum(1 for it in items if it.get("status") == "compliant")
    issues = [it for it in items if it.get("status") == "issue" or it.get("needs_fixing")]
    pending = [it for it in items if it.get("status") not in ("compliant", "issue")]
    return {
        "total": total,
        "compliant": compliant,
        "issues_count": len(issues),
        "pending_count": len(pending),
        "outstanding_issues": [
            {
                "id": it.get("id"),
                "rule_number": it.get("rule_number"),
                "title": it.get("title"),
                "note": it.get("note", ""),
            }
            for it in issues
        ],
    }


def compute_derived_status(items: list[dict[str, Any]], current_status: str | None = None) -> str:
    summary = summarize_items(items)
    if summary["issues_count"] > 0:
        if current_status == "awaiting_recheck":
            return "awaiting_recheck"
        return "issues_found"
    if summary["total"] > 0 and summary["compliant"] == summary["total"]:
        return "passed"
    if current_status == "awaiting_recheck":
        return "awaiting_recheck"
    return "in_progress"


def get_daily_restart_window(now: datetime | None = None) -> tuple[datetime, datetime]:
    """Calculate the 24-hour DarkRP server reset window based on the daily 7:00 AM GMT+2 (05:00 UTC) restart.
    
    Returns (cycle_start_utc, cycle_end_utc).
    """
    from datetime import datetime, timedelta, timezone
    if now is None:
        now = datetime.now(timezone.utc)
    elif now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    
    today_restart = now.replace(hour=5, minute=0, second=0, microsecond=0)
    if now >= today_restart:
        start = today_restart
        end = today_restart + timedelta(days=1)
    else:
        start = today_restart - timedelta(days=1)
        end = today_restart
    return start, end


def is_active_reset(dt: datetime | None, now: datetime | None = None) -> bool:
    """Return True if the datetime falls within the active daily reset window (since most recent 7:00 AM GMT+2)."""
    if not dt:
        return False
    from datetime import timezone
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    start, _ = get_daily_restart_window(now)
    return dt >= start

