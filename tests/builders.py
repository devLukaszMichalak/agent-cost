"""Small helpers that make test data. Tests state only what they are about."""

import datetime as dt
import json
import sqlite3
from pathlib import Path
from typing import Any

from agent_cost import store
from agent_cost.pricing import PriceTable
from agent_cost.reports.groups import History
from agent_cost.reports.period import Period
from agent_cost.usage import Call, ParsedLog, SessionKey, local_day

NOW = dt.datetime(2026, 12, 17, 14, 30)  # a Thursday

# Round prices in dollars per token, so expected costs are easy to work out.
PRICES = PriceTable(
    {
        "opus": {
            "input_cost_per_token": 1.0,
            "output_cost_per_token": 10.0,
            "cache_read_input_token_cost": 0.1,
            "cache_creation_input_token_cost": 2.0,
            "cache_creation_input_token_cost_above_1hr": 4.0,
        },
        "gpt": {"input_cost_per_token": 1.0, "output_cost_per_token": 10.0},
    }
)


def ms(local_time: str) -> int:
    """A local time such as "2026-12-17 14:30" as the app stores it: epoch milliseconds."""
    return int(dt.datetime.fromisoformat(local_time).timestamp() * 1000)


def make_call(time: str = "2026-12-17 12:00", **changes: Any) -> Call:
    """A Claude call that cost $1, unless changed. Every call gets its own id."""
    ts = ms(time)
    call = Call(
        id=f"{time} {sorted(changes.items())}",
        provider="claude",
        session="session",
        ts=ts,
        day=local_day(ts),
        model="opus",
        input=1,
    )
    return call._replace(**changes)


def make_db(
    folder: Path, *calls: Call, folders: dict[SessionKey, str] | None = None
) -> sqlite3.Connection:
    """A new database that holds the calls."""
    db = store.connect(folder / "usage.db")
    store.save(db, ParsedLog(calls=list(calls), folders=folders or {}))
    db.commit()
    return db


def history(db: sqlite3.Connection) -> History:
    return History.load(db, PRICES)


def last_days(days: int | None) -> Period:
    return Period.choose(days, hourly=False, today=False, now=NOW)


def claude_line(message: str = "m1", tokens: int = 100, **entry: Any) -> bytes:
    """A line of a Claude Code log with one model call."""
    usage = {"input_tokens": tokens, "output_tokens": 5}
    return json.dumps(
        {
            "type": "assistant",
            "timestamp": "2026-12-17T12:00:00.000Z",
            "sessionId": "session",
            "requestId": "r1",
            "message": {"id": message, "model": "opus", "usage": usage},
            **entry,
        }
    ).encode()
