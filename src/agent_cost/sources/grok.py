"""Grok Build: Cursor's newer agent. Its token counts are only in its daemon's text log."""

import json
import re
from collections.abc import Iterator
from pathlib import Path
from typing import NamedTuple

from agent_cost.paths import HOME
from agent_cost.usage import Call, ParsedLog, local_day, parse_time

ROOT = HOME / ".grok" / "agent-host-daemon"
CALL = re.compile(
    r"^(?P<time>\S+Z) .*Setting token details for client token ring"
    r'.*modelName: "(?P<model>[^"]+)"'
    r".*inputTokens: (?P<input>\d+), outputTokens: (?P<output>\d+)"
    r", cacheReadTokens: (?P<cached>\d+), cacheWriteTokens: (?P<written>\d+)"
)


class _Session(NamedTuple):
    created: int
    updated: int
    id: str


def find_files() -> Iterator[Path]:
    path = ROOT / "daemon.log"
    if path.exists():
        yield path


def parse(path: Path) -> ParsedLog:
    log = ParsedLog()
    sessions = _sessions(path.parent / "sessions", log)
    with path.open(encoding="utf8", errors="replace") as file:
        for line in file:
            if match := CALL.match(line):
                log.calls.append(_call(match, sessions))
    return log


def _sessions(folder: Path, log: ParsedLog) -> list[_Session]:
    sessions = []
    for path in folder.glob("*/meta.json"):
        try:
            meta = json.loads(path.read_text(encoding="utf8"))
            session = _Session(meta["createdAtMs"], meta["updatedAtMs"], meta["sessionId"])
        except (OSError, ValueError, KeyError):
            continue
        sessions.append(session)
        if meta.get("workspacePaths"):
            log.folders[("cursor", session.id)] = meta["workspacePaths"][0]
    return sessions


def _call(match: re.Match[str], sessions: list[_Session]) -> Call:
    ts = parse_time(match["time"])
    read, output, cached, written = (
        int(match[name]) for name in ("input", "output", "cached", "written")
    )
    # The log does not name the session, so take the latest one that was active at that time.
    active = [s for s in sessions if s.created <= ts <= s.updated]
    return Call(
        id=f"grok:{match['time']}:{read}:{output}",
        provider="cursor",
        session=max(active).id if active else "grok-build",
        ts=ts,
        day=local_day(ts),
        model=match["model"],
        input=max(0, read - cached - written),
        cache_read=cached,
        cache_write_5m=written,
        output=output,
    )
