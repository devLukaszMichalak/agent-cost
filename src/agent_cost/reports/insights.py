"""The Insights and 3D tabs: records, projects, models, working hours and a forecast."""

import datetime as dt
import sqlite3
from collections import defaultdict
from collections.abc import Iterable

from agent_cost.reports.activity import measure_activity
from agent_cost.reports.forecast import forecast_month
from agent_cost.reports.groups import Group, History
from agent_cost.reports.models import model_use, rank_models
from agent_cost.reports.period import Period
from agent_cost.reports.projects import ProjectNames, cost_by_project, project_label
from agent_cost.reports.types import BusiestDay, Insights, Streak, TopSession
from agent_cost.usage import PROVIDERS, SessionKey

CALENDAR_WEEKS = 53


def find_insights(db: sqlite3.Connection, history: History, period: Period) -> Insights:
    """Everything the Insights and 3D tabs show. The calendar and forecast ignore the period."""
    groups = history.in_period(db, period)
    names = ProjectNames.load(db)
    by_day = {day: cost for day, cost in _cost_by_day(groups).items() if cost > 0}

    today = period.now.date()
    start = today - dt.timedelta(days=today.weekday(), weeks=CALENDAR_WEEKS - 1)
    calendar = _cost_by_day(g for g in history.groups if g.cost and g.day >= start.isoformat())
    return {
        "total": sum(by_day.values()),
        "savings": sum(g.cost.savings for g in groups if g.cost),
        "activeDays": len(by_day),
        "busiest": _busiest(by_day),
        "topSession": _top_session(groups, names),
        "streak": longest_streak(by_day),
        "activity": measure_activity(db, period),
        "forecast": forecast_month(calendar, today),
        "models": model_use(groups),
        "ranks": rank_models(history.groups, today),
        "projects": cost_by_project(groups, names),
        "hours": _cost_by_hour(groups),
        "calendar": {"start": start.isoformat(), "end": today.isoformat(), "days": calendar},
    }


def longest_streak(days: Iterable[str]) -> Streak | None:
    """The longest run of days in a row; the first one if several are equally long."""
    best: Streak | None = None
    length, previous = 0, None
    for day in sorted(map(dt.date.fromisoformat, days)):
        follows = previous is not None and (day - previous).days == 1
        length = length + 1 if follows else 1
        if best is None or length > best["days"]:
            best = {"days": length, "end": day.isoformat()}
        previous = day
    return best


def _cost_by_day(groups: Iterable[Group]) -> dict[str, float]:
    days: defaultdict[str, float] = defaultdict(float)
    for group in groups:
        days[group.day] += group.dollars
    return dict(days)


def _cost_by_hour(groups: Iterable[Group]) -> list[list[float]]:
    """Seven weekdays, Monday first, of 24 hours each."""
    hours = [[0.0] * 24 for _ in range(7)]
    for group in groups:
        hours[dt.date.fromisoformat(group.day).weekday()][group.hour] += group.dollars
    return hours


def _busiest(by_day: dict[str, float]) -> BusiestDay | None:
    day = max(by_day, key=lambda key: by_day[key], default=None)
    return {"day": day, "cost": by_day[day]} if day else None


def _top_session(groups: Iterable[Group], names: ProjectNames) -> TopSession | None:
    sessions: defaultdict[SessionKey, float] = defaultdict(float)
    for group in groups:
        sessions[group.provider, group.session] += group.dollars
    top = max(sessions, key=lambda key: sessions[key], default=None)
    if top is None or not sessions[top]:
        return None
    return {
        "cost": sessions[top],
        "project": project_label(names.folder(top)),
        "provider": PROVIDERS[top[0]],
    }
