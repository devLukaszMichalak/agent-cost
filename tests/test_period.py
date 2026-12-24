import datetime as dt

from builders import NOW, ms

from agent_cost.reports.period import Period


def choose(
    days: int | None, hourly: bool = False, today: bool = False, now: dt.datetime = NOW
) -> Period:
    return Period.choose(days, hourly, today, now)


def test_today_is_shown_from_midnight_to_midnight() -> None:
    period = choose(1, today=True)
    keys = period.keys(None)
    assert period.since == ms("2026-12-17 00:00")
    assert (len(keys), keys[0], keys[-1]) == (24, "2026-12-17T00", "2026-12-17T23")


def test_24_hours_touch_25_clock_hours() -> None:
    period = choose(1)
    keys = period.keys(None)
    assert period.since == ms("2026-12-16 14:30")
    assert (len(keys), keys[0], keys[-1]) == (25, "2026-12-16T14", "2026-12-17T14")


def test_seven_days_by_hour() -> None:
    period = choose(7, hourly=True)
    assert period.by_hour
    assert period.since == ms("2026-12-10 14:30")
    assert len(period.keys(None)) == 7 * 24 + 1


def test_seven_days_are_whole_days_including_today() -> None:
    period = choose(7)
    assert (period.by_hour, period.since, period.first_day) == (False, None, "2026-12-11")
    assert period.keys(None) == [f"2026-12-{day}" for day in range(11, 18)]


def test_all_time_starts_with_the_first_usage() -> None:
    period = choose(0)
    assert (period.since, period.first_day) == (None, None)
    assert period.keys("2026-12-15") == ["2026-12-15", "2026-12-16", "2026-12-17"]


def test_all_time_without_usage_shows_today() -> None:
    assert choose(None).keys(None) == ["2026-12-17"]


def test_a_period_just_after_midnight() -> None:
    midnight = dt.datetime(2026, 12, 17)
    assert choose(1, today=True, now=midnight).since == ms("2026-12-17 00:00")
    assert choose(1, now=midnight).keys(None)[0] == "2026-12-16T00"
    assert choose(1, now=midnight).keys(None)[-1] == "2026-12-17T00"
