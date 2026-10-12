"""Discord channels the bot posts to, editable from Command Center → Settings.

Each key matches a `*_channel_id` field on the bot's config. The bot publishes its own
defaults (from the code / .env) and applies the overrides saved on the website.
"""
CHANNEL_SETTINGS: list[dict] = [
    {"key": "announcement_channel_id", "group": "Announcements", "label": "Announcements", "description": "Offered under “Post to” when publishing announcements and meeting notes."},
    {"key": "officer_announcement_channel_id", "group": "Announcements", "label": "Officer announcements", "description": "Offered under “Post to” for staff-only announcements."},
    {"key": "changelog_channel_id", "group": "Operations", "label": "Changelog", "description": "Release notes, posted once per version when the bot starts. Falls back to Officer announcements. The bot needs Send Messages and Embed Links here."},
    {"key": "welcome_channel_id", "group": "Community", "label": "Welcome", "description": "Welcome message for new members."},
    {"key": "rules_channel_id", "group": "Community", "label": "Rules", "description": "Linked from the welcome message."},
    {"key": "application_channel_id", "group": "Community", "label": "Applications", "description": "Linked from the welcome message."},
    {"key": "base_information_channel_id", "group": "Operations", "label": "Base information", "description": "Where the base info embed is posted and updated."},
    {"key": "daily_password_channel_id", "group": "Operations", "label": "Daily password", "description": "Where the new party password is posted when it changes."},
    {"key": "blacklist_channel_id", "group": "Operations", "label": "Blacklist", "description": "Blacklist embeds; also read by Sync from Discord."},
    {"key": "loa_application_channel_id", "group": "Operations", "label": "LOA requests", "description": "Where members post the LOA request form."},
    {"key": "loa_log_channel_id", "group": "Operations", "label": "LOA records", "description": "Active LOA embeds."},
    {"key": "scanner_alert_channel_id", "group": "Game alerts", "label": "Base scanner", "description": "Scanner trips reported from members' game consoles."},
    {"key": "territory_alert_channel_id", "group": "Game alerts", "label": "Territory", "description": "Gang territories being captured."},
    {"key": "raid_alert_channel_id", "group": "Game alerts", "label": "Raid alerts", "description": "When someone who tripped a scanner kills a gang member (gang chat)."},
    {"key": "payout_alert_channel_id", "group": "Game alerts", "label": "Payouts", "description": "Payouts recorded with the payout tool."},
    {"key": "audit_log_channel_id", "group": "Logs", "label": "General audit log", "description": "Every audit event that has no dedicated channel below."},
    {"key": "blacklist_removal_log_channel_id", "group": "Logs", "label": "Blacklist removals", "description": "Removed blacklist entries."},
    {"key": "loa_action_log_channel_id", "group": "Logs", "label": "LOA actions", "description": "LOAs created, edited or ended."},
    {"key": "base_change_log_channel_id", "group": "Logs", "label": "Base changes", "description": "Base information updates."},
    {"key": "purge_log_channel_id", "group": "Logs", "label": "Purges", "description": "Channel purges with /purge."},
    {"key": "member_login_log_channel_id", "group": "Logs", "label": "Logins and LOA requests", "description": "Website logins and member LOA requests."},
    {"key": "ticket_log_channel_id", "group": "Logs", "label": "Tickets", "description": "New tickets, replies and status changes."},
    {"key": "temp_party_log_channel_id", "group": "Logs", "label": "Temp party members", "description": "Temp party member grants and expirations."},
    {"key": "steam_link_log_channel_id", "group": "Logs", "label": "Steam links", "description": "Members linking their Steam account."},
    {"key": "steam_unlink_log_channel_id", "group": "Logs", "label": "Steam unlinks", "description": "Steam accounts unlinked by the member or by staff."},
    {"key": "mutiny_staff_login_channel_id", "group": "Logs", "label": "Mutiny staff logins", "description": "Staff entering the Mutiny Staff Hub with their Discord, rank, and Steam details."},
    {"key": "mutiny_command_copy_channel_id", "group": "Logs", "label": "Mutiny commands copied", "description": "Commands and punishment formats copied by staff in the Mutiny Staff Hub."},
]
CHANNEL_KEYS = {item["key"] for item in CHANNEL_SETTINGS}
ANNOUNCEMENT_KEYS = [item["key"] for item in CHANNEL_SETTINGS if item["group"] == "Announcements"]
MESSAGE_LIMIT = 2000


def split_message(text: str, limit: int = MESSAGE_LIMIT) -> list[str]:
    """Split on line breaks so each Discord message stays under the 2000-character limit."""
    chunks, current = [], ""
    for line in text.splitlines():
        while len(line) > limit:  # a single very long line is cut hard
            if current:
                chunks.append(current)
                current = ""
            chunks.append(line[:limit])
            line = line[limit:]
        candidate = f"{current}\n{line}" if current else line
        if len(candidate) > limit:
            chunks.append(current)
            current = line
        else:
            current = candidate
    if current.strip():
        chunks.append(current)
    return chunks or [text[:limit]]


def mention_line(mentions: dict | None) -> str:
    """The pings put above an announcement in Discord, e.g. "@everyone <@&123> <@456>"."""
    mentions = mentions or {}
    parts = (["@everyone"] if mentions.get("everyone") else []) + (["@here"] if mentions.get("here") else [])
    parts += [f"<@&{role}>" for role in mentions.get("roles") or []]
    parts += [f"<@{user}>" for user in mentions.get("users") or []]
    return " ".join(parts)
