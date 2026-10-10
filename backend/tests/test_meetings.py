from datetime import date, datetime, timedelta, timezone

from backend.app import meetings

UTC = timezone.utc
# Defaults pinned in conftest: Friday 23:00 Africa/Johannesburg (UTC+2, no DST) = Friday 21:00 UTC.
FRIDAY = date(2026, 10, 9)


def test_meeting_start_is_in_meeting_timezone():
    start = meetings.meeting_start(FRIDAY)
    assert start.weekday() == 4 and start.hour == 23
    assert start.astimezone(UTC) == datetime(2026, 10, 9, 21, 0, tzinfo=UTC)


def test_next_meeting_earlier_in_the_week():
    assert meetings.next_meeting(datetime(2026, 10, 5, 12, tzinfo=UTC)).date() == FRIDAY


def test_next_meeting_is_current_while_it_runs():
    during = datetime(2026, 10, 9, 22, 30, tzinfo=UTC)  # 00:30 Saturday local, still within the 2 hours
    assert meetings.next_meeting(during).date() == FRIDAY


def test_meeting_past_midnight_keeps_forms_closed():
    # Regression: at 00:30 Saturday local the Friday 23:00 meeting is still running; it used to
    # jump to next week, reopening forms and switching the staff view mid-meeting.
    info = meetings.schedule_info(datetime(2026, 10, 9, 22, 30, tzinfo=UTC))
    assert info["meeting_date"] == "2026-10-09"
    assert info["forms_open"] is False


def test_next_meeting_moves_on_after_it_ends():
    after = datetime(2026, 10, 9, 23, 0, tzinfo=UTC)  # exactly start + 2h
    assert meetings.next_meeting(after).date() == FRIDAY + timedelta(days=7)


def test_reminder_window():
    start = datetime(2026, 10, 9, 21, 0, tzinfo=UTC)
    assert meetings.reminder_due(start - timedelta(minutes=61)) is None
    assert meetings.reminder_due(start - timedelta(minutes=60)) == start
    assert meetings.reminder_due(start - timedelta(minutes=1)) == start
    assert meetings.reminder_due(start) is None


def test_schedule_info_before_and_during_meeting():
    before = meetings.schedule_info(datetime(2026, 10, 8, 10, tzinfo=UTC))
    assert before["meeting_date"] == "2026-10-09"
    assert before["forms_open"] is True
    assert before["label"] == "Friday 23:00 (GMT+02)"
    assert before["timezone"] == "Africa/Johannesburg"
    assert before["reminder_minutes"] == 60
    assert before["dm_reminders"] is True
    during = meetings.schedule_info(datetime(2026, 10, 9, 21, 30, tzinfo=UTC))
    assert during["meeting_date"] == "2026-10-09"
    assert during["forms_open"] is False


def test_next_meeting_cfg_override_monday_2000():
    start = meetings.next_meeting(datetime(2026, 10, 8, 12, tzinfo=UTC), cfg={"weekday": 0, "time": "20:00"})
    assert (start.date(), start.weekday(), start.hour, start.minute) == (date(2026, 10, 12), 0, 20, 0)


# --- frequency and skips ---
NOW = datetime(2026, 10, 5, 12, tzinfo=UTC)  # Monday


def test_every_two_weeks_with_anchor():
    cfg = {"interval_days": 14, "anchor": "2026-10-09"}
    assert meetings.next_meeting(NOW, cfg).date() == FRIDAY
    after = datetime(2026, 10, 10, 12, tzinfo=UTC)
    assert meetings.next_meeting(after, cfg).date() == FRIDAY + timedelta(days=14)
    assert meetings.is_occurrence(FRIDAY + timedelta(days=28), cfg) and not meetings.is_occurrence(FRIDAY + timedelta(days=7), cfg)


def test_every_three_days():
    cfg = {"interval_days": 3, "anchor": "2026-10-01"}
    assert meetings.next_meeting(NOW, cfg).date() == date(2026, 10, 7)


def test_skip_jumps_to_following_occurrence():
    cfg = {"skip": [FRIDAY.isoformat()]}
    assert meetings.next_meeting(NOW, cfg).date() == FRIDAY + timedelta(days=7)
    assert meetings.reminder_due(datetime(2026, 10, 9, 20, 30, tzinfo=UTC), cfg) is None


def test_old_config_unchanged_and_upcoming_flags_skips():
    assert meetings.next_meeting(NOW, {"weekday": 4}) == meetings.next_meeting(NOW)
    up = meetings.upcoming(NOW, {"skip": [FRIDAY.isoformat()]}, 2)
    assert up == [{"date": "2026-10-09", "skipped": True}, {"date": "2026-10-16", "skipped": False}]
