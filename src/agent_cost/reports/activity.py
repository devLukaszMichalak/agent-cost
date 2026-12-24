"""How much the agents worked, from five-minute blocks in which a session made a call."""

import sqlite3

from agent_cost.reports.period import Period
from agent_cost.reports.types import Activity
from agent_cost.usage import SessionKey

BLOCK_MINUTES = 5
BLOCK = BLOCK_MINUTES * 60 * 1000

SESSIONS_PER_BLOCK = """
SELECT block, count(*)
FROM (SELECT DISTINCT provider, session, ts / ? AS block FROM usage WHERE ts >= ? AND day >= ?)
GROUP BY block
"""
BLOCKS_PER_SESSION = """
SELECT provider, session, count(DISTINCT ts / ?)
FROM usage WHERE ts >= ? AND day >= ?
GROUP BY provider, session
"""
WRITTEN = "SELECT sum(max(0, output - reasoning)) FROM usage WHERE ts >= ? AND day >= ?"


def measure_activity(db: sqlite3.Connection, period: Period) -> Activity:
    start = _start(period)
    blocks = db.execute(SESSIONS_PER_BLOCK, (BLOCK, *start)).fetchall()
    block, sessions = max(blocks, key=lambda row: row[1], default=(None, 0))
    return {
        "hours": sum(count for _, count in blocks) * BLOCK / 3_600_000,
        "atOnce": sessions,
        "atOnceTs": None if block is None else block * BLOCK,
        "written": db.execute(WRITTEN, start).fetchone()[0] or 0,
    }


def active_minutes(db: sqlite3.Connection, period: Period) -> dict[SessionKey, int]:
    """How long each session worked. Pauses do not count, as a session can stay open for days."""
    rows = db.execute(BLOCKS_PER_SESSION, (BLOCK, *_start(period)))
    return {(provider, session): blocks * BLOCK_MINUTES for provider, session, blocks in rows}


def _start(period: Period) -> tuple[int, str]:
    return period.since or 0, period.first_day or ""
