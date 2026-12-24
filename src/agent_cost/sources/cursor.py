"""Cursor: token counts of some chat messages in the editor's state database."""

import json
import os
import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

from agent_cost.usage import Call, ParsedLog, local_day, parse_time


def find_files() -> Iterator[Path]:
    path = Path(os.environ.get("APPDATA", "")) / "Cursor/User/globalStorage/state.vscdb"
    if path.exists():
        yield path


def parse(path: Path) -> ParsedLog:
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        chats = {key.split(":", 1)[1]: chat for key, chat in _entries(db, "composerData:")}
        messages = _entries(db, "bubbleId:", containing=b'"inputTokens"')
        calls = (_call(key, message, chats) for key, message in messages)
        return ParsedLog(calls=[call for call in calls if call])
    finally:
        db.close()


def _entries(
    db: sqlite3.Connection, prefix: str, containing: bytes = b""
) -> Iterator[tuple[str, dict[str, Any]]]:
    query = "SELECT key, value FROM cursorDiskKV WHERE key LIKE ?"
    for key, value in db.execute(query, (prefix + "%",)):
        raw = value.encode() if isinstance(value, str) else value
        if not raw or containing not in raw:
            continue
        try:
            entry = json.loads(raw)
        except ValueError:
            continue
        if isinstance(entry, dict):
            yield key, entry


def _call(key: str, message: dict[str, Any], chats: dict[str, dict[str, Any]]) -> Call | None:
    tokens = message.get("tokenCount") or {}
    written, read = tokens.get("outputTokens") or 0, tokens.get("inputTokens") or 0
    session = key.split(":")[1]
    chat = chats.get(session, {})
    created = message.get("createdAt") or chat.get("createdAt")
    if not (written or read) or not isinstance(created, str | int | float):
        return None
    ts = parse_time(created) if isinstance(created, str) else int(created)
    model = (message.get("modelInfo") or {}).get("modelName")
    model = model or (chat.get("modelConfig") or {}).get("modelName")
    return Call(
        id=f"cursor:{key}",
        provider="cursor",
        session=session,
        ts=ts,
        day=local_day(ts),
        model=model if model and model != "default" else "cursor-auto",
        input=read,
        output=written,
    )
