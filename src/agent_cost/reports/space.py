"""Time-ordered calls for the 3D tab. Intern repeated names for the webview bridge."""

import sqlite3
from typing import TypedDict

from agent_cost.pricing import PriceTable, Tokens
from agent_cost.reports.period import Period
from agent_cost.reports.projects import ProjectNames, project_label
from agent_cost.usage import SessionKey

Event = tuple[int, int, int, float | None, int, int, int, int, int]


class SpaceData(TypedDict):
    sessions: list[tuple[str, int]]
    projects: list[str]
    models: list[str]
    events: list[Event]


def space_data(db: sqlite3.Connection, prices: PriceTable, period: Period) -> SpaceData:
    names = ProjectNames.load(db)
    sessions: dict[SessionKey, int] = {}
    folders: dict[str | None, int] = {}
    models: dict[str, int] = {}
    result: SpaceData = {"sessions": [], "projects": [], "models": [], "events": []}
    rows = db.execute(
        """SELECT ts,provider,session,model,speed,geo,input,cache_read,cache_write_5m,
                  cache_write_1h,min(reasoning,output),max(0,output-reasoning)
           FROM usage WHERE ts >= ? AND day >= ? ORDER BY ts,id""",
        (period.since or 0, period.first_day or ""),
    )
    for ts, provider, session, model, speed, geo, *counts in rows:
        key = (provider, session)
        if key not in sessions:
            folder = names.folder(key)
            project = folders.setdefault(folder, len(folders))
            sessions[key] = len(sessions)
            result["sessions"].append((provider, project))
        mid = models.setdefault(model or "Unknown model", len(models))
        t = Tokens(*counts)
        price = prices.cost(provider, model, speed, geo, t)
        result["events"].append(
            (
                ts,
                sessions[key],
                mid,
                price.total if price else None,
                t.input,
                t.cache_read,
                t.cache_write_5m + t.cache_write_1h,
                t.thinking,
                t.written,
            )
        )
    result["projects"] = [project_label(folder) for folder in folders]
    result["models"] = list(models)
    return result
