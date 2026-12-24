"""This month's likely total."""

import calendar
import datetime as dt
from collections import defaultdict

from agent_cost.reports.types import Forecast

WEEKS = 4  # how far back a weekday's average looks
MONTHS = 4  # how many months to show


def forecast_month(cost_by_day: dict[str, float], today: dt.date) -> Forecast:
    """Assumes each remaining day costs what that weekday averaged over the last four weeks
    (fewer if the history is shorter)."""
    first = dt.date.fromisoformat(min(cost_by_day, default=today.isoformat()))
    weeks = max(1, min(WEEKS, -(-(today - first).days // 7)))
    last_day = calendar.monthrange(today.year, today.month)[1]

    rest = 0.0
    for number in range(today.day, last_day + 1):
        day = today.replace(day=number)
        # weeks back to the last such weekday that is already over
        back = (day - today).days // 7 + 1
        past = [day - dt.timedelta(weeks=back + week) for week in range(weeks)]
        usual = sum(cost_by_day.get(d.isoformat(), 0.0) for d in past) / weeks
        rest += max(0.0, usual - cost_by_day.get(day.isoformat(), 0.0))

    by_month: defaultdict[str, float] = defaultdict(float)
    for key, cost in cost_by_day.items():
        by_month[key[:7]] += cost
    months = _last_months(today)
    while len(months) > 1 and not by_month.get(months[0]):
        months.pop(0)
    return {"months": [{"month": m, "cost": by_month.get(m, 0.0)} for m in months], "rest": rest}


def _last_months(today: dt.date) -> list[str]:
    months: list[str] = []
    at = today.replace(day=1)
    for _ in range(MONTHS):
        months.insert(0, f"{at:%Y-%m}")
        at = (at - dt.timedelta(days=1)).replace(day=1)
    return months
