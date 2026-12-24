"""The local SQLite database that keeps every model call.

Each call is one row in `usage` under a unique id, so reading a log twice never counts a call
twice. Calls are never deleted, so the history outlives the agents' own log cleanup.
"""

import sqlite3
from pathlib import Path

from agent_cost.paths import DATABASE
from agent_cost.projects import project_of
from agent_cost.usage import ParsedLog

SCHEMA = """
CREATE TABLE IF NOT EXISTS usage (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  session TEXT,
  ts INTEGER NOT NULL,          -- epoch ms
  day TEXT NOT NULL,            -- local YYYY-MM-DD
  model TEXT,
  speed TEXT,                   -- standard | fast
  geo TEXT,
  input INTEGER DEFAULT 0,      -- uncached input
  cache_read INTEGER DEFAULT 0,
  cache_write_5m INTEGER DEFAULT 0,
  cache_write_1h INTEGER DEFAULT 0,
  output INTEGER DEFAULT 0,     -- includes reasoning
  reasoning INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS usage_day ON usage(day);
CREATE TABLE IF NOT EXISTS files (  -- how far each log was read, so a rescan reads only new data
  path TEXT PRIMARY KEY,
  size INTEGER, mtime REAL, offset INTEGER, state TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  provider TEXT, session TEXT,
  project TEXT,                 -- project folder; '' for chats without one
  PRIMARY KEY (provider, session)
);
"""

UPSERT = """
INSERT INTO usage (id, provider, session, ts, day, model, speed, geo, input, cache_read,
                   cache_write_5m, cache_write_1h, output, reasoning)
VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
ON CONFLICT(id) DO UPDATE SET
  speed=excluded.speed, model=coalesce(excluded.model, model),
  input=max(input, excluded.input), cache_read=max(cache_read, excluded.cache_read),
  cache_write_5m=max(cache_write_5m, excluded.cache_write_5m),
  cache_write_1h=max(cache_write_1h, excluded.cache_write_1h),
  output=max(output, excluded.output), reasoning=max(reasoning, excluded.reasoning)
"""


def connect(path: Path = DATABASE) -> sqlite3.Connection:
    """Open the database, creating it if needed."""
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, check_same_thread=False)
    db.execute("PRAGMA journal_mode=WAL")
    # Waits for the disk far less often. After a power cut the last files are read again.
    db.execute("PRAGMA synchronous=NORMAL")
    db.executescript(SCHEMA)
    return db


def save(db: sqlite3.Connection, log: ParsedLog) -> None:
    """Store what a parser found. The caller commits."""
    db.executemany(UPSERT, log.calls)
    db.executemany("DELETE FROM usage WHERE id = ?", [(id_,) for id_ in log.not_calls])
    db.executemany(
        "INSERT OR IGNORE INTO sessions VALUES (?,?,?)",  # a session's first folder counts
        [
            (provider, session, project_of(folder))
            for (provider, session), folder in log.folders.items()
            if session
        ],
    )


def count_calls(db: sqlite3.Connection) -> int:
    count: int = db.execute("SELECT count(*) FROM usage").fetchone()[0]
    return count
