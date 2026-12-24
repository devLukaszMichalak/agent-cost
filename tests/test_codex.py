"""Codex logs must give the same calls no matter how many scans they are read in."""

import json
from pathlib import Path
from typing import Any

import pytest

from agent_cost.sources import codex
from agent_cost.usage import State

PATH = Path("rollout-2026-12-07T21-34-35-01a25237-261e-7090-8148-c1c7e0368532.jsonl")


def usage(tokens: int) -> dict[str, int]:
    return {"input_tokens": tokens - 10, "output_tokens": 10, "total_tokens": tokens}


def line(kind: str, payload: dict[str, Any]) -> bytes:
    return json.dumps(
        {"timestamp": "2026-12-07T20:34:35.683Z", "type": kind, "payload": payload}
    ).encode()


def meta(**extra: str) -> bytes:
    return line("session_meta", {"id": "child", **extra})


def counter(total: int, last: int) -> bytes:
    info = {"total_token_usage": usage(total), "last_token_usage": usage(last)}
    return line("event_msg", {"type": "token_count", "info": info})


def record(response: str, tokens: int) -> bytes:
    return line("token_usage_record", {"response_id": response, "usage": usage(tokens)})


def scan_in_parts(lines: list[bytes], *cuts: int) -> list[str]:
    """Ids of the calls found when the log is read up to each cut in turn, as separate scans do."""
    ids: list[str] = []
    state: State = {}
    start = 0
    for end in (*cuts, len(lines)):
        log = codex.parse(lines[start:end], json.loads(json.dumps(state)), PATH)
        ids += [call.id for call in log.calls]
        state = log.state
        start = end
    return ids


LOGS = {
    # the order real logs use: each call writes its record, then the running counter
    "records": (
        [meta(), record("a", 100), counter(100, 100), record("b", 200), counter(300, 200)],
        ["codex:a", "codex:b"],
    ),
    "counters only": (
        [meta(), counter(100, 100), counter(100, 100), counter(300, 200)],
        ["codex:child:tc:100", "codex:child:tc:300"],
    ),
    "copied counter, then records": (
        [meta(parent_thread_id="p"), counter(500, 200), record("a", 100), record("b", 50)],
        ["codex:a", "codex:b"],
    ),
    "copied counter, counters only": (
        [meta(parent_thread_id="p"), counter(500, 200), counter(600, 100)],
        ["codex:child:tc:600"],
    ),
    # a session started in an old Codex version and continued in a new one
    "counters, then records": (
        [meta(), counter(100, 100), record("a", 200), counter(300, 200)],
        ["codex:child:tc:100", "codex:a"],
    ),
}


@pytest.mark.parametrize("name", LOGS)
def test_calls_do_not_depend_on_scan_timing(name: str) -> None:
    lines, expected = LOGS[name]
    assert scan_in_parts(lines) == expected
    for cut in range(len(lines) + 1):
        assert scan_in_parts(lines, cut) == expected
    assert scan_in_parts(lines, *range(1, len(lines))) == expected
