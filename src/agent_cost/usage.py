"""The data every part of the app shares: one model call, and what reading a log gives."""

import datetime as dt
from dataclasses import dataclass, field
from typing import Any, NamedTuple

# Agents in the order the page lists them.
PROVIDERS = {
    "claude": "Claude Code",
    "codex": "Codex",
    "antigravity": "Antigravity",
    "cursor": "Cursor / Grok Build",
}

SessionKey = tuple[str, str | None]  # provider, session id
State = dict[str, Any]  # what a parser remembers between scans; must fit in JSON


class Call(NamedTuple):
    """One model call. The fields match the columns of the `usage` table."""

    id: str
    provider: str
    session: str | None
    ts: int  # epoch milliseconds
    day: str  # local YYYY-MM-DD
    model: str | None
    speed: str = "standard"  # or "fast"
    geo: str | None = None
    input: int = 0  # without cached tokens
    cache_read: int = 0
    cache_write_5m: int = 0
    cache_write_1h: int = 0
    output: int = 0  # includes reasoning
    reasoning: int = 0


@dataclass
class ParsedLog:
    """What a parser found in a log."""

    calls: list[Call] = field(default_factory=list)
    folders: dict[SessionKey, str] = field(default_factory=dict)  # where each session ran
    state: State = field(default_factory=dict)
    not_calls: list[str] = field(default_factory=list)  # ids an earlier version stored by mistake


def local_day(ts: int) -> str:
    """The local calendar day of an epoch time in milliseconds."""
    return dt.datetime.fromtimestamp(ts / 1000).strftime("%Y-%m-%d")


def parse_time(text: str) -> int:
    """An ISO time such as 2026-12-07T20:34:35.683Z as epoch milliseconds."""
    return int(dt.datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp() * 1000)
