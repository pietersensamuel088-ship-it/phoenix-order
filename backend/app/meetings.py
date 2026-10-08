"""Weekly gang meeting schedule, shared by the API (meeting forms) and the bot (reminder DMs).

Defaults: every Friday at 23:00 GMT+2. Africa/Johannesburg is GMT+2 all year (no daylight
saving) and is the bot's local timezone already. Override with MEETING_TIMEZONE,
MEETING_WEEKDAY (0 = Monday … 4 = Friday), MEETING_TIME and MEETING_REMINDER_MINUTES.
"""
import os
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

MEETING_TZ = ZoneInfo(os.getenv("MEETING_TIMEZONE", "Africa/Johannesburg"))
MEETING_WEEKDAY = int(os.getenv("MEETING_WEEKDAY", "4"))
MEETING_TIME = time.fromisoformat(os.getenv("MEETING_TIME", "23:00"))
REMINDER_MINUTES = int(os.getenv("MEETING_REMINDER_MINUTES", "60"))
# After the start time, a meeting still counts as "current" for this long (forms close, notes get written).
MEETING_LENGTH = timedelta(hours=2)


def resolve(cfg: dict | None = None) -> tuple[ZoneInfo, int, time, int]:
    """(timezone, weekday, time, reminder minutes): saved config over the env defaults."""
    cfg = cfg or {}
    tz = ZoneInfo(cfg["timezone"]) if cfg.get("timezone") else MEETING_TZ
    at = time.fromisoformat(cfg["time"]) if cfg.get("time") else MEETING_TIME
    return tz, int(cfg.get("weekday", MEETING_WEEKDAY)), at, int(cfg.get("reminder_minutes") or REMINDER_MINUTES)


def meeting_start(day: date, cfg: dict | None = None) -> datetime:
    tz, _, at, _ = resolve(cfg)
    return datetime.combine(day, at, tzinfo=tz)


def next_meeting(now: datetime | None = None, cfg: dict | None = None) -> datetime:
    """Start of the next meeting that has not finished yet, in the meeting timezone."""
    tz, weekday, _, _ = resolve(cfg)
    now = (now or datetime.now(timezone.utc)).astimezone(tz)
    # Count from when a meeting still running could have started, so one that runs past midnight stays current.
    earliest = now - MEETING_LENGTH
    day = earliest.date() + timedelta(days=(weekday - earliest.weekday()) % 7)
    start = meeting_start(day, cfg)
    if start + MEETING_LENGTH <= now:
        start = meeting_start(day + timedelta(days=7), cfg)
    return start


def reminder_due(now: datetime | None = None, cfg: dict | None = None) -> datetime | None:
    """The meeting whose reminder window is open right now (reminder time <= now < start), if any."""
    tz, _, _, minutes = resolve(cfg)
    now = (now or datetime.now(timezone.utc)).astimezone(tz)
    start = next_meeting(now, cfg)
    return start if start - timedelta(minutes=minutes) <= now < start else None


def schedule_info(now: datetime | None = None, cfg: dict | None = None) -> dict:
    tz, _, _, minutes = resolve(cfg)
    start = next_meeting(now, cfg)
    return {
        "next_meeting": start.isoformat(),
        "meeting_date": start.date().isoformat(),
        "forms_open": (now or datetime.now(timezone.utc)) < start,
        "timezone": str(tz),
        "label": f"{start:%A} {start:%H:%M} (GMT{start:%z}"[:-2] + ")",
        "reminder_minutes": minutes,
    }
