"""Turn audit events into short, readable Discord messages instead of raw JSON.

Pure functions (no discord.py), so they are easy to test: `describe(event)` returns the
title, colour category and lines the bot puts in an embed.
"""
from datetime import datetime

# action -> (emoji, title, category). Unknown actions fall back to a cleaned-up name.
ACTIONS: dict[str, tuple[str, str, str]] = {
    "game_name_set": ("🎮", "In-game name set", "member"),
    "promote": ("⬆️", "Member promoted", "rank"),
    "demote": ("⬇️", "Member demoted", "rank"),
    "role_change": ("🎭", "Discord roles changed", "rank"),
    "rank_configured": ("🎖️", "Rank configured", "rank"),
    "blacklist_added": ("⛔", "Player blacklisted", "blacklist"),
    "blacklist_updated": ("✏️", "Blacklist reason updated", "blacklist"),
    "blacklist_removed": ("✅", "Blacklist removed", "blacklist"),
    "blacklist_synced": ("🔄", "Blacklist synced from Discord", "blacklist"),
    "loa_started": ("🌙", "LOA started", "loa"),
    "loa_created": ("🌙", "LOA created", "loa"),
    "loa_updated": ("🗓️", "LOA updated", "loa"),
    "loa_ended": ("☀️", "LOA ended", "loa"),
    "member_loa_request": ("📨", "LOA requested by member", "loa"),
    "temp_party_grant": ("⏳", "Temp party grant", "rank"),
    "temp_party_revoke": ("⏱️", "Temp party revoke", "rank"),
    "temp_party_granted": ("⏳", "Temp party member added", "rank"),
    "temp_party_removed": ("⏱️", "Temp party member removed", "rank"),
    "base_updated": ("🏠", "Base information updated", "base"),
    "base_command": ("🏠", "Base information posted", "base"),
    "member_left": ("👋", "Member left the server", "member"),
    "member_kicked": ("🥾", "Member kicked", "member"),
    "staff_login": ("🔐", "Staff signed in to the Command Center", "member"),
    "member_login": ("🔑", "Member signed in to the Member Panel", "member"),
    "mutiny_staff_entry": ("🛡️", "Staff entered the Mutiny Staff Hub", "member"),
    "mutiny_command_copied": ("📋", "Mutiny staff command copied", "system"),
    "ticket_created": ("🎫", "New ticket", "ticket"),
    "ticket_reply": ("💬", "Ticket reply", "ticket"),
    "ticket_status_changed": ("📌", "Ticket status changed", "ticket"),
    "ticket_deleted": ("🗑️", "Ticket deleted", "ticket"),
    "discord_ticket_created": ("🎟️", "Discord ticket opened", "ticket"),
    "discord_ticket_closed": ("🔒", "Discord ticket closed & archived", "ticket"),
    "ticket_settings_updated": ("⚙️", "Discord ticket settings updated", "system"),
    "ticket_post_panel": ("📋", "Ticket panel posted", "ticket"),
    "announcement_created": ("📣", "Announcement created", "announcement"),
    "announcement_updated": ("📝", "Announcement edited", "announcement"),
    "announcement_deleted": ("🗑️", "Announcement deleted", "announcement"),
    "announcement_posted": ("📤", "Announcement posted to Discord", "announcement"),
    "meeting_form_approved": ("✅", "Meeting form approved", "meeting"),
    "meeting_form_rejected": ("❌", "Meeting form declined", "meeting"),
    "meeting_form_pending": ("↩️", "Meeting form reset to pending", "meeting"),
    "meeting_reminder_sent": ("⏰", "Meeting reminders sent", "meeting"),
    "channels_updated": ("⚙️", "Discord channels changed", "system"),
    "temp_party_settings_updated": ("⚙️", "Temp party max duration changed", "system"),
    "game_counters_reset": ("🔄", "Game alert counters reset", "system"),
    # queued website actions (used in "<action>_failed" when the bot could not carry them out)
    "blacklist": ("⛔", "Blacklist", "blacklist"), "blacklist_edit": ("✏️", "Blacklist edit", "blacklist"), "blacklist_remove": ("✅", "Blacklist removal", "blacklist"),
    "blacklist_sync": ("🔄", "Blacklist sync", "blacklist"), "loa_create": ("🌙", "LOA creation", "loa"), "loa_edit": ("🗓️", "LOA edit", "loa"),
    "loa_remove": ("☀️", "Ending the LOA", "loa"), "base_update": ("🏠", "Base information update", "base"), "announcement_post": ("📤", "Posting the announcement", "announcement"),
    "channel_purged": ("🧹", "Channel purged", "system"),
}
# Internal bookkeeping nobody needs to read in Discord.
HIDDEN = {"message_id", "channel_id", "diagnostics", "updated_by", "updated_at", "action_id", "messages", "payload", "attempts"}
ROLE_KEYS = {"role", "role_id", "new_rank_role_id"}
LABELS = {"steam_id64": "SteamID64", "public_id": "Blacklist ID", "blacklist_id": "Blacklist ID", "is_staff": "Staff", "is_anonymous": "Anonymous",
          "ends_at": "Ends", "starts_at": "Starts", "party_name": "Party name", "party_password": "Party password", "base_location": "Base location",
          "deleted_messages": "Messages deleted", "channel_name": "Channel", "in_game_name": "In-game name", "game_name": "In-game name", "display_name": "Name"}
MAX_LINES = 12


def label(key: str) -> str:
    return LABELS.get(key) or key.replace("_", " ").capitalize()


def value(key: str, raw) -> str:
    if raw is None or raw == "":
        return "—"
    if isinstance(raw, bool):
        return "Yes" if raw else "No"
    if key in ROLE_KEYS and str(raw).isdigit():
        return f"<@&{raw}>"
    if isinstance(raw, str):
        try:
            if len(raw) >= 19 and raw[4] == "-" and raw[10] == "T":
                return f"<t:{int(datetime.fromisoformat(raw).timestamp())}:f>"
        except ValueError:
            pass
        text = raw.replace("\n", " ")
        return text if len(text) <= 120 else text[:117] + "…"
    if isinstance(raw, list):
        shown = ", ".join(value(key, item) for item in raw[:8])
        return shown + (f" +{len(raw) - 8} more" if len(raw) > 8 else "")
    if isinstance(raw, dict):
        return ", ".join(f"{label(k)}: {value(k, v)}" for k, v in raw.items() if k not in HIDDEN)[:200] or "—"
    return str(raw)


def flatten(data) -> dict:
    """Readable key/values: unwrap {"info": …} payloads and drop bookkeeping keys."""
    if not isinstance(data, dict):
        return {}
    if isinstance(data.get("info"), dict):
        data = data["info"]
    return {k: v for k, v in data.items() if k not in HIDDEN}


def change_lines(old, new) -> list[str]:
    old, new = flatten(old), flatten(new)
    lines: list[str] = []
    # The party password is posted to its own channel only; never print it in audit embeds.
    secret = "party_password"
    if secret in old or secret in new:
        if old and new:
            if old.get(secret) != new.get(secret):
                lines.append(f"**{label(secret)}:** changed")
        else:
            lines.append(f"**{label(secret)}:** hidden")
        old.pop(secret, None)
        new.pop(secret, None)
    # Promote / demote: the rank roles that were replaced, and the new rank.
    if isinstance(old.get("roles"), list) and "role" in new:
        previous = " ".join(f"<@&{r}>" for r in old.pop("roles")) or "no rank"
        lines.append(f"**Rank:** {previous} → <@&{new.pop('role')}>")
    # Role lists (role_change): show what was added and removed, as mentions.
    if isinstance(old.get("roles"), list) or isinstance(new.get("roles"), list):
        before, after = {str(r) for r in old.pop("roles", []) or []}, {str(r) for r in new.pop("roles", []) or []}
        if after - before:
            lines.append("**Added:** " + " ".join(f"<@&{r}>" for r in sorted(after - before)))
        if before - after:
            lines.append("**Removed:** " + " ".join(f"<@&{r}>" for r in sorted(before - after)))
    if old and new:
        for key in [k for k in new if k in old and old[k] == new[k] and k in {"blacklist_id", "public_id", "id"}]:
            lines.append(f"**{label(key)}:** {value(key, new[key])}")
        for key in dict.fromkeys([*new, *old]):
            if old.get(key) != new.get(key):
                lines.append(f"**{label(key)}:** {value(key, old.get(key))} → {value(key, new.get(key))}")
    else:
        for key, raw in (new or old).items():
            lines.append(f"**{label(key)}:** {value(key, raw)}")
    if len(lines) > MAX_LINES:
        lines = lines[:MAX_LINES] + [f"… and {len(lines) - MAX_LINES} more"]
    return lines


def describe(event: dict) -> dict:
    action = event["action"]
    failed = action.endswith("_failed")
    base = action[:-7] if failed else action
    emoji, title, category = ACTIONS.get(base, ("📋", base.replace("_", " ").capitalize(), "system"))
    lines = change_lines(event.get("old"), event.get("new"))
    if failed:
        error = (event.get("new") or {}).get("error") if isinstance(event.get("new"), dict) else None
        lines = [f"**Error:** {value('error', error or event.get('reason'))}"]
    return {
        "title": f"{'⚠️' if failed else emoji} {title}{' failed' if failed else ''}",
        "category": "failed" if failed else category,
        "reason": event.get("reason"),
        "lines": lines,
    }
