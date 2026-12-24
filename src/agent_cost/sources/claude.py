"""Claude Code: one JSON object per line in ~/.claude/projects."""

import json
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import Any

from agent_cost.paths import HOME
from agent_cost.usage import Call, ParsedLog, State, local_day, parse_time

MARKERS = (b'"usage"',)  # only lines containing one of these can matter


def find_logs() -> Iterator[Path]:
    return (HOME / ".claude" / "projects").glob("**/*.jsonl")


def parse(lines: Iterable[bytes], state: State, _path: Path) -> ParsedLog:
    log = ParsedLog(state=state)
    for line in lines:
        if MARKERS[0] not in line:
            continue
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        call = _call(entry)
        if not call:
            continue
        log.calls.append(call)
        if entry.get("cwd"):
            log.folders.setdefault(("claude", call.session), entry["cwd"])
    return log


def _call(entry: dict[str, Any]) -> Call | None:
    message = entry.get("message")
    if entry.get("type") != "assistant" or not isinstance(message, dict):
        return None
    usage, model = message.get("usage"), message.get("model")
    if not usage or not model or model == "<synthetic>":
        return None
    created = usage.get("cache_creation") or {}
    written_1h = created.get("ephemeral_1h_input_tokens") or 0
    written_5m = created.get("ephemeral_5m_input_tokens")
    if written_5m is None:  # older logs only have the sum
        written_5m = max(0, (usage.get("cache_creation_input_tokens") or 0) - written_1h)
    ts = parse_time(entry["timestamp"])
    return Call(
        id=f"claude:{message.get('id')}:{entry.get('requestId')}",
        provider="claude",
        session=entry.get("sessionId"),
        ts=ts,
        day=local_day(ts),
        model=model,
        speed=usage.get("speed") or "standard",
        geo=usage.get("inference_geo"),
        input=usage.get("input_tokens") or 0,
        cache_read=usage.get("cache_read_input_tokens") or 0,
        cache_write_5m=written_5m,
        cache_write_1h=written_1h,
        output=usage.get("output_tokens") or 0,
        reasoning=(usage.get("output_tokens_details") or {}).get("thinking_tokens") or 0,
    )
