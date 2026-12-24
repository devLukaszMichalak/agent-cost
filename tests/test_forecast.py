import datetime as dt

from agent_cost.reports.forecast import forecast_month

TODAY = dt.date(2026, 12, 17)  # a Thursday; two more follow this month


def test_a_weekday_costs_its_average_of_four_weeks() -> None:
    thursdays = {"2026-11-19": 4.0, "2026-11-26": 8.0, "2026-12-10": 4.0}  # none on December 3
    assert forecast_month(thursdays, TODAY)["rest"] == 3 * 4


def test_a_short_history_is_averaged_over_fewer_weeks() -> None:
    assert forecast_month({"2026-12-10": 6.0}, TODAY)["rest"] == 3 * 6


def test_the_unfinished_day_does_not_count_as_usual() -> None:
    """Next Thursday must look at last Thursday, not at today."""
    assert forecast_month({"2026-12-10": 6.0, "2026-12-17": 100.0}, TODAY)["rest"] == 2 * 6


def test_today_only_adds_what_is_still_missing() -> None:
    assert forecast_month({"2026-12-10": 6.0, "2026-12-17": 5.0}, TODAY)["rest"] == 1 + 2 * 6


def test_shows_four_months_without_empty_ones_at_the_start() -> None:
    costs = {"2026-08-01": 1.0, "2026-10-05": 2.0, "2026-12-01": 3.0, "2026-12-02": 4.0}
    assert forecast_month(costs, TODAY)["months"] == [
        {"month": "2026-10", "cost": 2},
        {"month": "2026-11", "cost": 0},
        {"month": "2026-12", "cost": 7},
    ]


def test_works_without_any_usage() -> None:
    assert forecast_month({}, TODAY) == {"months": [{"month": "2026-12", "cost": 0}], "rest": 0}
