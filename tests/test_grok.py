import json
from pathlib import Path

from agent_cost.sources import grok
from agent_cost.usage import ParsedLog, parse_time

TIME = "2026-12-17T12:00:00.000Z"
LINE = (
    f"{TIME} info Setting token details for client token ring "
    '{ modelName: "grok-build", inputTokens: 100, outputTokens: 5'
    ", cacheReadTokens: 60, cacheWriteTokens: 30 }\n"
)


def parse(folder: Path, text: str) -> ParsedLog:
    log = folder / "daemon.log"
    log.write_text(text, encoding="utf8")
    return grok.parse(log)


def add_session(folder: Path, name: str, starts: int, ends: int) -> None:
    """A session that was active from `starts` to `ends` seconds around the call."""
    meta = {
        "sessionId": name,
        "createdAtMs": parse_time(TIME) + starts * 1000,
        "updatedAtMs": parse_time(TIME) + ends * 1000,
        "workspacePaths": [rf"C:\code\{name}"],
    }
    path = folder / "sessions" / name / "meta.json"
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps(meta), encoding="utf8")


def test_reads_a_call_between_other_lines(tmp_path: Path) -> None:
    [call] = parse(tmp_path, f"{TIME} info started\n{LINE}").calls
    assert (call.provider, call.model) == ("cursor", "grok-build")
    # the log counts cached tokens as input, the app counts them once
    assert (call.input, call.cache_read, call.cache_write_5m, call.output) == (10, 60, 30, 5)


def test_a_call_belongs_to_the_latest_active_session(tmp_path: Path) -> None:
    add_session(tmp_path, "older", starts=-100, ends=100)
    add_session(tmp_path, "newer", starts=-50, ends=100)
    add_session(tmp_path, "over", starts=-40, ends=-10)
    log = parse(tmp_path, LINE)
    assert log.calls[0].session == "newer"
    assert log.folders[("cursor", "newer")] == r"C:\code\newer"


def test_a_call_without_a_session_is_kept(tmp_path: Path) -> None:
    assert parse(tmp_path, LINE).calls[0].session == "grok-build"


def test_ignores_a_damaged_session_file(tmp_path: Path) -> None:
    broken = tmp_path / "sessions" / "broken" / "meta.json"
    broken.parent.mkdir(parents=True)
    broken.write_text("{")
    assert len(parse(tmp_path, LINE).calls) == 1
