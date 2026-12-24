"""Reads usage from the database, grouped just finely enough for every view.

One query replaces a separate one per chart. Reading and grouping the calls is the slow part of
opening a view, so the app keeps a History in memory until the next scan.
"""

import sqlite3
from dataclasses import dataclass
from typing import NamedTuple

from agent_cost.pricing import Cost, PriceTable, Tokens
from agent_cost.reports.period import Period

QUERY = """
SELECT provider, model, session, day,
       CAST(strftime('%H', ts / 1000, 'unixepoch', 'localtime') AS INTEGER) AS hour,
       speed, geo, count(*),
       min(ts), max(ts),
       sum(input), sum(cache_read), sum(cache_write_5m), sum(cache_write_1h),
       sum(min(reasoning, output)), sum(max(0, output - reasoning))
FROM usage
WHERE ts >= ?
GROUP BY provider, model, session, day, hour, speed, geo
"""


class Group(NamedTuple):
    """The calls of one session to one model within one clock hour."""

    provider: str
    model: str | None
    session: str | None
    day: str
    hour: int
    speed: str
    calls: int
    first: int  # time of the first and last call, in epoch milliseconds
    last: int
    tokens: Tokens
    cost: Cost | None  # None when the model has no price

    @property
    def dollars(self) -> float:
        return self.cost.total if self.cost else 0.0


@dataclass(frozen=True)
class History:
    """All usage, priced."""

    groups: list[Group]
    prices: PriceTable

    @classmethod
    def load(cls, db: sqlite3.Connection, prices: PriceTable) -> "History":
        return cls(load_groups(db, prices), prices)

    def in_period(self, db: sqlite3.Connection, period: Period) -> list[Group]:
        """The groups of a period. Hourly ones can start within an hour, so they are read again."""
        if period.since is not None:
            return load_groups(db, self.prices, period.since)
        return [g for g in self.groups if g.day >= (period.first_day or "")]


def load_groups(db: sqlite3.Connection, prices: PriceTable, since: int = 0) -> list[Group]:
    groups = []
    for row in db.execute(QUERY, (since,)):
        provider, model, session, day, hour, speed, geo, calls, first, last, *counts = row
        tokens = Tokens(*counts)
        groups.append(
            Group(
                provider=provider,
                model=model,
                session=session,
                day=day,
                hour=hour,
                speed=speed or "standard",
                calls=calls,
                first=first,
                last=last,
                tokens=tokens,
                cost=prices.cost(provider, model, speed, geo, tokens),
            )
        )
    return groups
