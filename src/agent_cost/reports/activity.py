"""How much the agents worked, from five-minute blocks in which a session made a call."""

import sqlite3

from agent_cost.reports.period import Period
from agent_cost.reports.types import Activity

BLOCK = 5 * 60 * 1000

SESSIONS_PER_BLOCK = """
SELECT block, count(*)
FROM (SELECT DISTINCT provider, session, ts / ? AS block FROM usage WHERE ts >= ? AND day >= ?)
GROUP BY block
"""
WRITTEN = "SELECT sum(max(0, output - reasoning)) FROM usage WHERE ts >= ? AND day >= ?"


def measure_activity(db: sqlite3.Connection, period: Period) -> Activity:
    start = (period.since or 0, period.first_day or "")
    blocks = db.execute(SESSIONS_PER_BLOCK, (BLOCK, *start)).fetchall()
    block, sessions = max(blocks, key=lambda row: row[1], default=(None, 0))
    return {
        "hours": sum(count for _, count in blocks) * BLOCK / 3_600_000,
        "atOnce": sessions,
        "atOnceTs": None if block is None else block * BLOCK,
        "written": db.execute(WRITTEN, start).fetchone()[0] or 0,
    }
