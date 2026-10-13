"""Configuration defaults, validation, permissions, and formatting for the Discord Ticket System."""
from __future__ import annotations

import copy
import re
from datetime import datetime, timezone

SNOWFLAKE_RE = re.compile(r"^[0-9]{15,21}$")
HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,48}$")

ALL_PRIORITIES: list[str] = ["Low", "Medium", "High", "Critical"]

CLOSE_DELAY_MAP: dict[str, dict] = {
    "15m": {"key": "15m", "label": "15 minutes", "seconds": 15 * 60},
    "1h": {"key": "1h", "label": "1 hour", "seconds": 60 * 60},
    "6h": {"key": "6h", "label": "6 hours", "seconds": 6 * 60 * 60},
    "12h": {"key": "12h", "label": "12 hours", "seconds": 12 * 60 * 60},
    "24h": {"key": "24h", "label": "24 hours", "seconds": 24 * 60 * 60},
    "3d": {"key": "3d", "label": "3 days", "seconds": 3 * 24 * 60 * 60},
}

ALL_CLOSE_DELAY_KEYS: list[str] = list(CLOSE_DELAY_MAP.keys())

DEFAULT_TICKET_TYPES: list[dict] = [
    {
        "key": "support",
        "name": "Support",
        "category_id": "1559425160988327976",
        "description": "General questions, assistance, and support requests",
        "emoji": "💬",
        "enabled": True,
    },
    {
        "key": "player_report",
        "name": "Player Report",
        "category_id": "1559425237571870820",
        "description": "Report a player for rule breaking or misconduct",
        "emoji": "🚨",
        "enabled": True,
    },
    {
        "key": "blacklist_appeal",
        "name": "Blacklist Appeal",
        "category_id": "1559425525972471818",
        "description": "Appeal an active Phoenix Order blacklist",
        "emoji": "⚖️",
        "enabled": True,
    },
    {
        "key": "other",
        "name": "Other",
        "category_id": "1559425620956545064",
        "description": "Any other inquiries or requests for Phoenix Order staff",
        "emoji": "📋",
        "enabled": True,
    },
]

DEFAULT_TICKET_SETTINGS: dict = {
    "panel_channel_id": "1559425944886710393",
    "ticket_types": DEFAULT_TICKET_TYPES,
    "moderator_role_ids": ["1516016434088640544"],
    "admin_role_ids": ["1516016434151428186"],
    "extra_staff_role_ids": [],
    "default_priority": "Medium",
    "available_priorities": ["Low", "Medium", "High", "Critical"],
    "available_close_delays": ["15m", "1h", "6h", "12h", "24h", "3d"],
    "permissions": {
        "create": "everyone",  # everyone | roles
        "allowed_create_role_ids": [],
        "claim": "staff_and_admin",  # staff_and_admin | admin_only
        "manage": "staff_and_admin",  # staff_and_admin | admin_only
        "close_request": "owner_and_staff",  # owner_and_staff | staff_and_admin | admin_only
        "close_cancel": "owner_and_staff",  # owner_and_staff | staff_and_admin | admin_only
    },
    "channel_naming_format": "ticket-{id}",
    "panel_title": "Phoenix Order — Support & Tickets",
    "panel_description": "Select a category from the dropdown menu below to open a private ticket channel with Phoenix Order staff.",
    "panel_color": "#ff5a1f",
    "panel_placeholder": "Select a ticket category…",
    "panel_footer": "Phoenix Order Ticket System",
    "welcome_message": "Welcome to your ticket! Phoenix Order staff have been notified and will assist you shortly. Please describe your request in detail below.",
    "notes_thread_enabled": True,
    "notes_thread_name_format": "staff-notes-{id}",
    "notes_auto_create": False,
    "transcript_include_attachments": True,
    "transcript_include_staff_notes": True,
    "transcript_log_channel_id": None,
    "log_channel_opened_id": "1559560039486726194",
    "log_channel_closed_id": "1559560097850458112",
    "log_channel_notes_id": "1559560185813663905",
}


def is_valid_snowflake(val: object) -> bool:
    return isinstance(val, (str, int)) and bool(SNOWFLAKE_RE.fullmatch(str(val).strip()))


def slugify_type_key(name: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "_", name.strip().lower()).strip("_")
    return (cleaned or "ticket")[:48]


def resolve_ticket_settings(stored: dict | None) -> dict:
    """Merge stored settings over defaults so newly added fields always have safe values."""
    base = copy.deepcopy(DEFAULT_TICKET_SETTINGS)
    if not stored or not isinstance(stored, dict):
        return base
    for key, val in stored.items():
        if key == "permissions" and isinstance(val, dict):
            base["permissions"] = {**base["permissions"], **val}
        elif key in base and val is not None:
            base[key] = copy.deepcopy(val)
    if "panel_message_id" in stored:
        base["panel_message_id"] = stored.get("panel_message_id")
    return base


def validate_ticket_settings(raw: dict) -> dict:
    """Validate and normalize ticket settings payload before saving to the database.
    Raises ValueError with a human-readable message on invalid configuration.
    """
    if not isinstance(raw, dict):
        raise ValueError("Settings payload must be a JSON object.")

    merged = resolve_ticket_settings(raw)

    panel_channel = str(merged.get("panel_channel_id") or "").strip()
    if not is_valid_snowflake(panel_channel):
        raise ValueError("Panel channel ID must be a valid 15-21 digit Discord channel ID.")
    merged["panel_channel_id"] = panel_channel

    log_ch = merged.get("transcript_log_channel_id")
    if log_ch is not None and str(log_ch).strip() != "":
        log_ch_str = str(log_ch).strip()
        if not is_valid_snowflake(log_ch_str):
            raise ValueError("Transcript log channel ID must be a valid 15-21 digit Discord channel ID or empty.")
        merged["transcript_log_channel_id"] = log_ch_str
    else:
        merged["transcript_log_channel_id"] = None

    # Validate activity log channel IDs
    for log_field, label in (
        ("log_channel_opened_id", "Tickets opened log channel ID"),
        ("log_channel_closed_id", "Tickets closed log channel ID"),
        ("log_channel_notes_id", "Ticket notes created log channel ID"),
    ):
        raw_val = raw.get(log_field, merged.get(log_field))
        if raw_val is not None and str(raw_val).strip() != "":
            raw_val_str = str(raw_val).strip()
            if not is_valid_snowflake(raw_val_str):
                raise ValueError(f"{label} must be a valid 15-21 digit Discord channel ID or empty.")
            merged[log_field] = raw_val_str
        elif log_field in raw:
            merged[log_field] = None

    # Validate role ID lists
    for role_field, label in (
        ("moderator_role_ids", "Moderator role IDs"),
        ("admin_role_ids", "Admin role IDs"),
        ("extra_staff_role_ids", "Additional staff role IDs"),
    ):
        items = merged.get(role_field)
        if not isinstance(items, list):
            raise ValueError(f"{label} must be a list of Discord role IDs.")
        normalized_roles: list[str] = []
        seen_roles: set[str] = set()
        for r in items:
            r_str = str(r).strip()
            if not r_str:
                continue
            if not is_valid_snowflake(r_str):
                raise ValueError(f"Invalid Discord role ID '{r_str}' in {label}.")
            if r_str not in seen_roles:
                seen_roles.add(r_str)
                normalized_roles.append(r_str)
        merged[role_field] = normalized_roles

    if not merged["moderator_role_ids"] and not merged["admin_role_ids"]:
        raise ValueError("At least one Moderator or Admin role ID must be configured.")

    # Validate ticket types
    raw_types = merged.get("ticket_types")
    if not isinstance(raw_types, list) or len(raw_types) == 0:
        raise ValueError("At least one ticket type must be configured.")
    if len(raw_types) > 25:
        raise ValueError("Discord dropdown menus support at most 25 ticket types.")

    normalized_types: list[dict] = []
    seen_keys: set[str] = set()
    for idx, t in enumerate(raw_types, start=1):
        if not isinstance(t, dict):
            raise ValueError(f"Ticket type #{idx} must be an object.")
        name = str(t.get("name") or "").strip()
        if not name or len(name) > 100:
            raise ValueError(f"Ticket type #{idx} must have a display name between 1 and 100 characters.")
        raw_key = str(t.get("key") or "").strip().lower()
        key = raw_key if SLUG_RE.fullmatch(raw_key) else slugify_type_key(name)
        if key in seen_keys:
            raise ValueError(f"Duplicate ticket type key '{key}'. Each ticket type must have a unique key/name.")
        seen_keys.add(key)

        cat_id = str(t.get("category_id") or "").strip()
        if not is_valid_snowflake(cat_id):
            raise ValueError(f"Ticket type '{name}' must have a valid 15-21 digit Discord category ID.")

        desc = str(t.get("description") or "").strip()[:100]
        emoji = str(t.get("emoji") or "").strip()[:32] or None
        enabled = bool(t.get("enabled", True))
        normalized_types.append(
            {
                "key": key,
                "name": name,
                "category_id": cat_id,
                "description": desc,
                "emoji": emoji,
                "enabled": enabled,
            }
        )
    merged["ticket_types"] = normalized_types

    # Validate priorities
    avail_prio = merged.get("available_priorities")
    if not isinstance(avail_prio, list) or not avail_prio:
        raise ValueError("At least one priority level must be enabled.")
    clean_prio = [p for p in ALL_PRIORITIES if p in avail_prio]
    if not clean_prio or len(clean_prio) != len(set(avail_prio)):
        invalid_p = set(str(x) for x in avail_prio) - set(ALL_PRIORITIES)
        if invalid_p:
            raise ValueError(f"Unsupported priority level(s): {', '.join(sorted(invalid_p))}. Allowed: {', '.join(ALL_PRIORITIES)}.")
    merged["available_priorities"] = clean_prio

    default_prio = str(merged.get("default_priority") or "Medium").strip()
    if default_prio not in clean_prio:
        raise ValueError(f"Default priority '{default_prio}' must be one of the available priority levels ({', '.join(clean_prio)}).")
    merged["default_priority"] = default_prio

    # Validate closure delays
    avail_delays = merged.get("available_close_delays")
    if not isinstance(avail_delays, list) or not avail_delays:
        raise ValueError("At least one closure delay must be enabled.")
    invalid_d = [str(d) for d in avail_delays if str(d) not in CLOSE_DELAY_MAP]
    if invalid_d:
        raise ValueError(f"Unsupported closure delay(s): {', '.join(invalid_d)}. Allowed: {', '.join(ALL_CLOSE_DELAY_KEYS)}.")
    merged["available_close_delays"] = [k for k in ALL_CLOSE_DELAY_KEYS if k in avail_delays]

    # Validate permissions
    perms = merged.get("permissions") or {}
    if not isinstance(perms, dict):
        raise ValueError("Permissions configuration must be an object.")
    create_rule = str(perms.get("create") or "everyone")
    if create_rule not in {"everyone", "roles"}:
        raise ValueError("Create permission must be 'everyone' or 'roles'.")
    allowed_create_roles = perms.get("allowed_create_role_ids") or []
    if not isinstance(allowed_create_roles, list):
        raise ValueError("allowed_create_role_ids must be a list.")
    clean_create_roles: list[str] = []
    for r in allowed_create_roles:
        r_str = str(r).strip()
        if not r_str:
            continue
        if not is_valid_snowflake(r_str):
            raise ValueError(f"Invalid Discord role ID '{r_str}' in allowed creator roles.")
        if r_str not in clean_create_roles:
            clean_create_roles.append(r_str)
    if create_rule == "roles" and not clean_create_roles:
        raise ValueError("Select at least one allowed creator role when ticket creation is restricted to specific roles.")

    claim_rule = str(perms.get("claim") or "staff_and_admin")
    if claim_rule not in {"staff_and_admin", "admin_only"}:
        raise ValueError("Claim permission must be 'staff_and_admin' or 'admin_only'.")

    manage_rule = str(perms.get("manage") or "staff_and_admin")
    if manage_rule not in {"staff_and_admin", "admin_only"}:
        raise ValueError("Manage permission must be 'staff_and_admin' or 'admin_only'.")

    close_req_rule = str(perms.get("close_request") or "owner_and_staff")
    if close_req_rule not in {"owner_and_staff", "staff_and_admin", "admin_only"}:
        raise ValueError("Close request permission must be 'owner_and_staff', 'staff_and_admin', or 'admin_only'.")

    close_cancel_rule = str(perms.get("close_cancel") or "owner_and_staff")
    if close_cancel_rule not in {"owner_and_staff", "staff_and_admin", "admin_only"}:
        raise ValueError("Close cancel permission must be 'owner_and_staff', 'staff_and_admin', or 'admin_only'.")

    merged["permissions"] = {
        "create": create_rule,
        "allowed_create_role_ids": clean_create_roles,
        "claim": claim_rule,
        "manage": manage_rule,
        "close_request": close_req_rule,
        "close_cancel": close_cancel_rule,
    }

    # Validate channel naming format
    naming = str(merged.get("channel_naming_format") or "ticket-{id}").strip().lower()
    if not naming or len(naming) > 60:
        raise ValueError("Channel naming format must be between 1 and 60 characters.")
    if "{id}" not in naming and "{num}" not in naming:
        raise ValueError("Channel naming format must include {id} or {num} so every ticket channel has a unique identifier.")
    test_rendered = format_ticket_channel_name(naming, 1, "support", "member")
    if not re.fullmatch(r"[a-z0-9_-]{1,90}", test_rendered):
        raise ValueError("Channel naming format may only contain lowercase letters, numbers, hyphens, underscores, and placeholders ({id}, {num}, {type}, {user}).")
    merged["channel_naming_format"] = naming

    # Validate panel appearance
    panel_title = str(merged.get("panel_title") or "").strip()
    if not panel_title or len(panel_title) > 200:
        raise ValueError("Panel title must be between 1 and 200 characters.")
    merged["panel_title"] = panel_title

    panel_desc = str(merged.get("panel_description") or "").strip()
    if not panel_desc or len(panel_desc) > 2000:
        raise ValueError("Panel description must be between 1 and 2000 characters.")
    merged["panel_description"] = panel_desc

    panel_color = str(merged.get("panel_color") or "#ff5a1f").strip()
    if not HEX_COLOR_RE.fullmatch(panel_color):
        raise ValueError("Panel color must be a 6-digit hex color such as #ff5a1f.")
    merged["panel_color"] = panel_color.lower()

    placeholder = str(merged.get("panel_placeholder") or "Select a ticket category…").strip()
    if not placeholder or len(placeholder) > 150:
        raise ValueError("Panel placeholder must be between 1 and 150 characters.")
    merged["panel_placeholder"] = placeholder

    footer = str(merged.get("panel_footer") or "Phoenix Order Ticket System").strip()[:200]
    merged["panel_footer"] = footer

    welcome = str(merged.get("welcome_message") or "").strip()
    if not welcome or len(welcome) > 2000:
        raise ValueError("Welcome message must be between 1 and 2000 characters.")
    merged["welcome_message"] = welcome

    notes_fmt = str(merged.get("notes_thread_name_format") or "staff-notes-{id}").strip()
    if not notes_fmt or len(notes_fmt) > 80:
        raise ValueError("Notes thread name format must be between 1 and 80 characters.")
    merged["notes_thread_name_format"] = notes_fmt
    merged["notes_thread_enabled"] = bool(merged.get("notes_thread_enabled", True))
    merged["notes_auto_create"] = bool(merged.get("notes_auto_create", False))
    merged["transcript_include_attachments"] = bool(merged.get("transcript_include_attachments", True))
    merged["transcript_include_staff_notes"] = bool(merged.get("transcript_include_staff_notes", True))

    return merged


def format_ticket_channel_name(fmt: str, ticket_number: int, type_key: str = "ticket", username: str = "user") -> str:
    """Format a Discord channel name from the configured template (default: ticket-{id} -> ticket-0001)."""
    clean_type = re.sub(r"[^a-z0-9_-]", "", (type_key or "ticket").lower())[:24] or "ticket"
    clean_user = re.sub(r"[^a-z0-9_-]", "", (username or "user").lower())[:20] or "user"
    padded_id = f"{ticket_number:04d}"
    result = (
        (fmt or "ticket-{id}")
        .replace("{id}", padded_id)
        .replace("{num}", str(ticket_number))
        .replace("{type}", clean_type)
        .replace("{user}", clean_user)
    )
    result = re.sub(r"[^a-z0-9_-]+", "-", result.lower()).strip("-")
    return (result or f"ticket-{padded_id}")[:90]


def format_notes_thread_name(fmt: str, ticket_number: int, type_key: str = "ticket") -> str:
    padded_id = f"{ticket_number:04d}"
    result = (
        (fmt or "staff-notes-{id}")
        .replace("{id}", padded_id)
        .replace("{num}", str(ticket_number))
        .replace("{type}", (type_key or "ticket").lower())
    )
    return (result.strip() or f"staff-notes-{padded_id}")[:90]


def all_staff_role_ids(cfg: dict) -> set[int]:
    """All configured Moderator, Admin, and extra staff Discord role IDs."""
    ids: set[int] = set()
    for field in ("moderator_role_ids", "admin_role_ids", "extra_staff_role_ids"):
        for raw in cfg.get(field) or []:
            if is_valid_snowflake(raw):
                ids.add(int(raw))
    return ids


def admin_role_ids_set(cfg: dict) -> set[int]:
    return {int(r) for r in (cfg.get("admin_role_ids") or []) if is_valid_snowflake(r)}


def is_user_ticket_admin(role_ids: set[int], is_guild_admin: bool, cfg: dict) -> bool:
    if is_guild_admin:
        return True
    return bool(role_ids & admin_role_ids_set(cfg))


def is_user_ticket_staff(role_ids: set[int], is_guild_admin: bool, cfg: dict) -> bool:
    if is_guild_admin:
        return True
    return bool(role_ids & all_staff_role_ids(cfg))


def can_user_create_ticket(role_ids: set[int], is_guild_admin: bool, cfg: dict) -> bool:
    if is_user_ticket_staff(role_ids, is_guild_admin, cfg):
        return True
    perms = cfg.get("permissions") or {}
    if perms.get("create") == "roles":
        allowed = {int(r) for r in (perms.get("allowed_create_role_ids") or []) if is_valid_snowflake(r)}
        return bool(role_ids & allowed)
    return True


def can_user_claim_ticket(role_ids: set[int], is_guild_admin: bool, cfg: dict) -> bool:
    perms = cfg.get("permissions") or {}
    if perms.get("claim") == "admin_only":
        return is_user_ticket_admin(role_ids, is_guild_admin, cfg)
    return is_user_ticket_staff(role_ids, is_guild_admin, cfg)


def can_user_manage_ticket(role_ids: set[int], is_guild_admin: bool, cfg: dict) -> bool:
    perms = cfg.get("permissions") or {}
    if perms.get("manage") == "admin_only":
        return is_user_ticket_admin(role_ids, is_guild_admin, cfg)
    return is_user_ticket_staff(role_ids, is_guild_admin, cfg)


def can_user_request_close(user_id: int, creator_id: int, role_ids: set[int], is_guild_admin: bool, cfg: dict) -> bool:
    perms = cfg.get("permissions") or {}
    rule = perms.get("close_request", "owner_and_staff")
    if rule == "admin_only":
        return is_user_ticket_admin(role_ids, is_guild_admin, cfg)
    if rule == "staff_and_admin":
        return is_user_ticket_staff(role_ids, is_guild_admin, cfg)
    return int(user_id) == int(creator_id) or is_user_ticket_staff(role_ids, is_guild_admin, cfg)


def can_user_cancel_close(user_id: int, creator_id: int, role_ids: set[int], is_guild_admin: bool, cfg: dict) -> bool:
    perms = cfg.get("permissions") or {}
    rule = perms.get("close_cancel", "owner_and_staff")
    if rule == "admin_only":
        return is_user_ticket_admin(role_ids, is_guild_admin, cfg)
    if rule == "staff_and_admin":
        return is_user_ticket_staff(role_ids, is_guild_admin, cfg)
    return int(user_id) == int(creator_id) or is_user_ticket_staff(role_ids, is_guild_admin, cfg)


def make_history_event(
    event_type: str,
    actor_id: int | None,
    actor_name: str,
    details: dict | None = None,
    now: datetime | None = None,
) -> dict:
    ts = (now or datetime.now(timezone.utc)).isoformat()
    return {
        "type": event_type,
        "actor_id": str(actor_id) if actor_id else None,
        "actor_name": actor_name,
        "details": details or {},
        "timestamp": ts,
    }


def serialize_ticket_summary(row) -> dict:
    return {
        "id": row.id,
        "ticket_number": row.ticket_number,
        "ticket_code": row.ticket_code,
        "type_key": row.type_key,
        "type_name": row.type_name,
        "category_id": str(row.category_id),
        "channel_id": str(row.channel_id) if row.channel_id else None,
        "channel_name": row.channel_name,
        "creator_id": str(row.creator_id),
        "creator_name": row.creator_name,
        "creator_avatar": row.creator_avatar,
        "claimed_by_id": str(row.claimed_by_id) if row.claimed_by_id else None,
        "claimed_by_name": row.claimed_by_name,
        "claimed_at": row.claimed_at.isoformat() if row.claimed_at else None,
        "priority": row.priority,
        "status": row.status,
        "close_reason": row.close_reason,
        "close_requested_by_id": str(row.close_requested_by_id) if row.close_requested_by_id else None,
        "close_requested_by_name": row.close_requested_by_name,
        "close_delay_key": row.close_delay_key,
        "close_delay_seconds": row.close_delay_seconds,
        "close_at": row.close_at.isoformat() if row.close_at else None,
        "closed_at": row.closed_at.isoformat() if row.closed_at else None,
        "closed_by_id": str(row.closed_by_id) if row.closed_by_id else None,
        "closed_by_name": row.closed_by_name,
        "notes_thread_id": str(row.notes_thread_id) if row.notes_thread_id else None,
        "added_members": list(row.added_members or []),
        "message_count": int(row.message_count or len(row.messages or [])),
        "notes_count": int(row.notes_count or len(row.staff_notes_messages or [])),
        "transcript_saved": bool(row.transcript_saved),
        "last_close_error": row.last_close_error,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def serialize_ticket_detail(row) -> dict:
    base = serialize_ticket_summary(row)
    base["history"] = list(row.history or [])
    base["messages"] = list(row.messages or [])
    base["staff_notes_messages"] = list(row.staff_notes_messages or [])
    return base
