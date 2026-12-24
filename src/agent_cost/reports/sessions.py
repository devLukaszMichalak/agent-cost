"""The session list on the Overview tab."""

import sqlite3
from collections import defaultdict

from agent_cost.reports.activity import active_minutes
from agent_cost.reports.groups import Group, History
from agent_cost.reports.period import Period
from agent_cost.reports.projects import ProjectNames, project_label
from agent_cost.reports.types import SessionUse


def list_sessions(
    db: sqlite3.Connection, history: History, period: Period, provider: str | None = None
) -> list[SessionUse]:
    """What each session used in the period, most expensive first."""
    names = ProjectNames.load(db)
    minutes = active_minutes(db, period)
    started: dict[tuple[str, str], int] = {}
    for group in history.groups:
        if group.session:
            key = (group.provider, group.session)
            started[key] = min(group.first, started.get(key, group.first))

    by_session: defaultdict[tuple[str, str], list[Group]] = defaultdict(list)
    for group in history.in_period(db, period):
        if group.session and provider in (None, group.provider):
            by_session[group.provider, group.session].append(group)

    # A call can arrive between the two reads, so fall back to what the period itself knows.
    sessions = [
        _session(
            key,
            used,
            names.folder(key),
            started.get(key, min(g.first for g in used)),
            minutes.get(key, 0),
        )
        for key, used in by_session.items()
    ]
    return sorted(sessions, key=lambda session: -(session["cost"] or 0))


def _session(
    key: tuple[str, str], used: list[Group], folder: str | None, started: int, minutes: int
) -> SessionUse:
    models: defaultdict[str, float] = defaultdict(float)
    for group in used:
        if group.model:
            models[group.model] += group.dollars
    return {
        "id": key[1],
        "provider": key[0],
        "project": project_label(folder),
        "path": folder or "",
        "started": started,
        "ended": max(g.last for g in used),
        "activeMinutes": minutes,
        "calls": sum(g.calls for g in used),
        "tokens": sum(g.tokens.total for g in used),
        "cost": sum(g.dollars for g in used) if any(g.cost for g in used) else None,
        "models": sorted(models, key=lambda model: -models[model]),
    }
