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
    during = meetings.schedule_info(datetime(2026, 10, 9, 21, 30, tzinfo=UTC))
    assert during["meeting_date"] == "2026-10-09"
    assert during["forms_open"] is False


def test_next_meeting_cfg_override_monday_2000():
    start = meetings.next_meeting(datetime(2026, 10, 8, 12, tzinfo=UTC), cfg={"weekday": 0, "time": "20:00"})
    assert (start.date(), start.weekday(), start.hour, start.minute) == (date(2026, 10, 12), 0, 20, 0)
