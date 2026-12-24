"""Reads new usage from every agent's logs into the database."""

import json
import logging
import sqlite3
import threading
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import NamedTuple, TypedDict

from agent_cost import store
from agent_cost.sources import antigravity, claude, codex, cursor, grok
from agent_cost.sources.lines import find_lines, read_new
from agent_cost.usage import ParsedLog, State

log = logging.getLogger(__name__)

PARSER_VERSION = 4  # raise when a parser changes, so logs that were already read are read again


@dataclass(frozen=True)
class GrowingLogs:
    """Logs that agents append lines to. Only the new lines are read."""

    find: Callable[[], Iterable[Path]]
    markers: tuple[bytes, ...]  # only lines containing one of these matter
    parse: Callable[[Iterable[bytes], State, Path], ParsedLog]


@dataclass(frozen=True)
class WholeFiles:
    """Files that are read again completely whenever they change."""

    find: Callable[[], Iterable[Path]]
    parse: Callable[[Path], ParsedLog]


SOURCES: tuple[GrowingLogs | WholeFiles, ...] = (
    GrowingLogs(claude.find_logs, claude.MARKERS, claude.parse),
    GrowingLogs(codex.find_logs, codex.MARKERS, codex.parse),
    WholeFiles(antigravity.find_files, antigravity.parse),
    WholeFiles(cursor.find_files, cursor.parse),
    WholeFiles(grok.find_files, grok.parse),
)


class ScanResult(TypedDict):
    files: int
    records: int


class _FileState(NamedTuple):
    """A row of the `files` table: what a file looked like when it was last read."""

    size: int
    mtime: float
    offset: int
    state: State


class _Changed(NamedTuple):
    path: Path
    source: GrowingLogs | WholeFiles
    size: int
    mtime: float
    before: _FileState | None


Progress = Callable[[int, int], None]
_one_at_a_time = threading.Lock()


def scan(
    db: sqlite3.Connection,
    progress: Progress = lambda done, total: None,
    sources: Iterable[GrowingLogs | WholeFiles] = SOURCES,
) -> ScanResult:
    """Read everything that is new since the last scan."""
    with _one_at_a_time:
        changed = list(_changed_files(_known_files(db), sources))
        calls_before = store.count_calls(db)
        for done, file in enumerate(changed):
            progress(done, len(changed))
            try:
                _read(db, file)
            except Exception as error:  # unreadable or locked: try again next time
                db.rollback()
                log.warning("skipped %s: %s", file.path, error)
        return {"files": len(changed), "records": store.count_calls(db) - calls_before}


def _known_files(db: sqlite3.Connection) -> dict[str, _FileState]:
    """Files read before by the current parsers."""
    known = {}
    for path, size, mtime, offset, saved in db.execute(
        "SELECT path, size, mtime, offset, state FROM files"
    ):
        state = json.loads(saved or "{}")
        if state.pop("v", None) == PARSER_VERSION:
            known[path] = _FileState(size, mtime, offset, state)
    return known


def _changed_files(
    known: dict[str, _FileState], sources: Iterable[GrowingLogs | WholeFiles]
) -> Iterator[_Changed]:
    for source in sources:
        for path in source.find():
            size, mtime = _size_and_time(path, with_wal=isinstance(source, WholeFiles))
            before = known.get(str(path))
            if size and not (before and (before.size, before.mtime) == (size, mtime)):
                yield _Changed(path, source, size, mtime, before)


def _size_and_time(path: Path, with_wal: bool) -> tuple[int, float]:
    """Size and modified time. A database's newest changes are in its -wal file."""
    size, mtime = 0, 0.0
    for part in (path, path.with_name(path.name + "-wal")) if with_wal else (path,):
        try:
            stat = part.stat()
        except OSError:
            continue
        size += stat.st_size
        mtime = max(mtime, stat.st_mtime)
    return size, mtime


def _read(db: sqlite3.Connection, file: _Changed) -> None:
    offset = 0
    if isinstance(file.source, GrowingLogs):
        state: State = {}
        if file.before and file.before.offset and file.size >= file.before.size:
            offset, state = file.before.offset, file.before.state
        data, offset = read_new(file.path, offset)
        lines = find_lines(data, file.source.markers)
        found = file.source.parse(lines, state, file.path)
    else:
        found = file.source.parse(file.path)
    store.save(db, found)
    db.execute(
        "INSERT OR REPLACE INTO files VALUES (?,?,?,?,?)",
        (
            str(file.path),
            file.size,
            file.mtime,
            offset,
            json.dumps({**found.state, "v": PARSER_VERSION}),
        ),
    )
    db.commit()
