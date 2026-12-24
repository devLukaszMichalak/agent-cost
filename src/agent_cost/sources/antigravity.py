"""Antigravity: a SQLite database per conversation, with undocumented protobuf messages.

The field numbers below were found by looking at the data.
"""

import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import NamedTuple

from agent_cost.paths import HOME
from agent_cost.projects import folder_from_uri
from agent_cost.sources.protobuf import Message, child, integer, message, text
from agent_cost.usage import Call, ParsedLog, local_day


class _Used(NamedTuple):
    step: int
    backend: int
    model: str


def find_files() -> Iterator[Path]:
    # Antigravity itself (IDE and CLI), then the private copy T3 Code runs, one home per account.
    yield from (HOME / ".gemini").glob("antigravity*/conversations/*.db")
    t3_code = HOME / ".t3" / "userdata" / "providers" / "antigravity"
    yield from t3_code.glob("*/antigravity*/conversations/*.db")


def parse(path: Path) -> ParsedLog:
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        return _read(db, path.name.split(".")[0])
    finally:
        db.close()


def _read(db: sqlite3.Connection, conversation: str) -> ParsedLog:
    log = ParsedLog()
    step_times, step_usage = _steps(db)
    seen: set[str | None] = set()
    used: list[_Used] = []

    for (blob,) in db.execute("SELECT data FROM gen_metadata"):
        generation = child(message(blob), 1)
        usage = child(generation, 4)
        if not usage or not step_times:
            continue
        values = _key_values(generation)
        step = int(values.get("last_step_index", "-1"))
        started = step_times.get(step) or max(step_times.values())
        duration = integer(child(generation, 11), 1)
        model = text(generation, 19)
        request = text(usage, 7) or values.get("request_id")
        session = values.get("cascade_id", conversation)
        seen.add(request)
        log.calls.append(_call(usage, conversation, request, session, started + duration, model))
        if model:
            used.append(_Used(step, integer(usage, 6), model))

    # A few calls are recorded only on their step, without a model name. Assume the model used
    # closest to that step on the same backend.
    for step, usage in step_usage:
        request = text(usage, 7)
        if request in seen:
            continue
        same_backend = [u for u in used if u.backend == integer(usage, 6)]
        nearest = min(same_backend, key=lambda u: abs(u.step - step), default=None)
        model = nearest.model if nearest else None
        seen.add(request)
        log.calls.append(_call(usage, conversation, request, conversation, step_times[step], model))

    for (blob,) in db.execute("SELECT data FROM trajectory_metadata_blob"):
        folder = folder_from_uri(text(child(message(blob), 1), 1) or "")
        if folder:
            log.folders.update({("antigravity", call.session): folder for call in log.calls})
    return log


def _steps(db: sqlite3.Connection) -> tuple[dict[int, float], list[tuple[int, Message]]]:
    """When each step started, and the usage of steps that recorded some."""
    times: dict[int, float] = {}
    usage: list[tuple[int, Message]] = []
    for step, blob in db.execute("SELECT idx, metadata FROM steps"):
        metadata = message(blob)
        started = child(metadata, 1)
        if integer(started, 1):
            times[step] = integer(started, 1) + integer(started, 2) / 1e9
        step_usage = child(child(metadata, 28), 2)
        if step_usage.get(7) and step in times:
            usage.append((step, step_usage))
    return times, usage


def _key_values(generation: Message) -> dict[str, str]:
    pairs = [message(entry) for entry in generation.get(20, [])]
    return {text(p, 1) or "": text(p, 2) or "" for p in pairs if p.get(1) and p.get(2)}


def _call(
    usage: Message,
    conversation: str,
    request: str | None,
    session: str,
    seconds: float,
    model: str | None,
) -> Call:
    ts = int(seconds * 1000)
    return Call(
        id=f"antigravity:{conversation}:{request}",
        provider="antigravity",
        session=session,
        ts=ts,
        day=local_day(ts),
        model=model,
        input=integer(usage, 2),
        cache_read=integer(usage, 5),
        output=integer(usage, 3),
        reasoning=integer(usage, 9),
    )
