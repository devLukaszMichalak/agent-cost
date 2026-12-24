"""Codex: one JSON object per line in ~/.codex, sometimes compressed.

Newer logs write a `token_usage_record` for each call, followed by a running `token_count`.
Older logs only have the counter. Every line is judged by the lines before it, never by later
ones, so the result does not depend on how many scans a log is read in.
"""

import json
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import Any

from agent_cost.paths import HOME
from agent_cost.usage import Call, ParsedLog, State, local_day, parse_time

MARKERS = (
    b'"session_meta"',
    b'"turn_context"',
    b'"thread_settings_applied"',
    b'"token_usage_record"',
    b'"token_count"',
)


def find_logs() -> Iterator[Path]:
    codex = HOME / ".codex"
    for pattern in ("sessions/**/rollout-*", "archived_sessions/rollout-*"):
        for path in codex.glob(pattern):
            if path.name.endswith((".jsonl", ".jsonl.zst")):
                yield path


def parse(lines: Iterable[bytes], state: State, path: Path) -> ParsedLog:
    reader = _Reader(state, path)
    for line in lines:
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        if isinstance(entry.get("payload"), dict):
            reader.read(entry["type"], entry["payload"], entry)
    reader.log.state = reader.state()
    return reader.log


class _Reader:
    """Follows the session, model and speed through a log and collects its calls."""

    def __init__(self, state: State, path: Path) -> None:
        self.log = ParsedLog()
        self.session: str = state.get("sid") or path.name.split(".")[0][-36:]
        self.model: str | None = state.get("model")
        self.tier: str = state.get("tier", "default")
        self.last_total: dict[str, int] | None = state.get("last_total")
        self.has_records: bool = state.get("has_rec", False)

    def state(self) -> State:
        return {
            "sid": self.session,
            "model": self.model,
            "tier": self.tier,
            "last_total": self.last_total,
            "has_rec": self.has_records,
        }

    def read(self, kind: str, payload: dict[str, Any], entry: dict[str, Any]) -> None:
        if kind == "event_msg":
            kind = payload.get("type", "")
        match kind:
            case "session_meta":
                self.session = payload.get("id") or self.session
                if payload.get("cwd"):
                    self.log.folders.setdefault(("codex", self.session), payload["cwd"])
            case "turn_context":
                self.model = payload.get("model") or self.model
                self.tier = payload.get("service_tier") or self.tier
            case "thread_settings_applied":
                settings = payload.get("thread_settings")
                settings = settings if isinstance(settings, dict) else payload
                if "service_tier" in settings:
                    self.tier = settings["service_tier"] or "default"
            case "token_usage_record" if payload.get("usage"):
                self._record(payload, entry)
            case "token_count" if payload.get("info") and not self.has_records:
                self._counter(payload["info"], entry["timestamp"])

    def _record(self, payload: dict[str, Any], entry: dict[str, Any]) -> None:
        self.has_records = True  # from here on the counters repeat the records
        key = payload.get("response_id") or f"{self.session}:{entry.get('ordinal')}"
        model = payload.get("model") or self.model
        self._add(f"codex:{key}", entry["timestamp"], model, payload["usage"])

    def _counter(self, info: dict[str, Any], time: str) -> None:
        total, last = info.get("total_token_usage"), info.get("last_token_usage")
        if total != self.last_total and last:
            total_tokens = (total or {}).get("total_tokens")
            key = f"codex:{self.session}:tc:{total_tokens}"
            # A sub-agent's log can open with its parent's counter. It shows as a first counter
            # whose total already holds more than its own call; the parent's log has that call.
            if self.last_total is None and total and total_tokens != last.get("total_tokens"):
                self.log.not_calls.append(key)
            else:
                self._add(key, time, self.model, last)
        self.last_total = total

    def _add(self, key: str, time: str, model: str | None, usage: dict[str, int]) -> None:
        ts = parse_time(time)
        cached = usage.get("cached_input_tokens") or 0
        self.log.calls.append(
            Call(
                id=key,
                provider="codex",
                session=self.session,
                ts=ts,
                day=local_day(ts),
                model=model,
                speed="fast" if self.tier in ("fast", "priority") else "standard",
                input=max(0, (usage.get("input_tokens") or 0) - cached),
                cache_read=cached,
                cache_write_5m=usage.get("cache_write_input_tokens") or 0,
                output=usage.get("output_tokens") or 0,
                reasoning=usage.get("reasoning_output_tokens") or 0,
            )
        )
