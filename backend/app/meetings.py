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


def meeting_start(day: date) -> datetime:
    return datetime.combine(day, MEETING_TIME, tzinfo=MEETING_TZ)


def next_meeting(now: datetime | None = None) -> datetime:
    """Start of the next meeting that has not finished yet, in the meeting timezone."""
    now = (now or datetime.now(timezone.utc)).astimezone(MEETING_TZ)
    # Count from when a meeting still running could have started, so one that runs past midnight stays current.
    earliest = now - MEETING_LENGTH
    day = earliest.date() + timedelta(days=(MEETING_WEEKDAY - earliest.weekday()) % 7)
    start = meeting_start(day)
    if start + MEETING_LENGTH <= now:
        start = meeting_start(day + timedelta(days=7))
    return start


def reminder_due(now: datetime | None = None) -> datetime | None:
    """The meeting whose reminder window is open right now (reminder time ≤ now < start), if any."""
    now = (now or datetime.now(timezone.utc)).astimezone(MEETING_TZ)
    start = next_meeting(now)
    return start if start - timedelta(minutes=REMINDER_MINUTES) <= now < start else None


def schedule_info(now: datetime | None = None) -> dict:
    start = next_meeting(now)
    return {
        "next_meeting": start.isoformat(),
        "meeting_date": start.date().isoformat(),
        "forms_open": (now or datetime.now(timezone.utc)) < start,
        "timezone": str(MEETING_TZ),
        "label": f"{start:%A} {start:%H:%M} (GMT{start:%z}"[:-2] + ")",
        "reminder_minutes": REMINDER_MINUTES,
    }
