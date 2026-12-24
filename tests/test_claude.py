import json
from pathlib import Path
from typing import Any

from builders import claude_line

from agent_cost.sources import claude
from agent_cost.usage import Call, ParsedLog

PATH = Path("session.jsonl")


def parse(*lines: bytes) -> ParsedLog:
    return claude.parse(lines, {}, PATH)


def claude_line_with(message: dict[str, Any]) -> bytes:
    return json.dumps({**json.loads(claude_line()), "message": message}).encode()


def call_with(usage: dict[str, Any]) -> Call:
    message = {"id": "m1", "model": "opus", "usage": usage}
    return parse(claude_line_with(message)).calls[0]


def test_reads_every_kind_of_token() -> None:
    call = call_with(
        {
            "input_tokens": 1,
            "cache_read_input_tokens": 2,
            "cache_creation_input_tokens": 7,
            "cache_creation": {"ephemeral_5m_input_tokens": 3, "ephemeral_1h_input_tokens": 4},
            "output_tokens": 5,
            "output_tokens_details": {"thinking_tokens": 6},
            "speed": "fast",
            "inference_geo": "us",
        }
    )
    assert (call.input, call.cache_read) == (1, 2)
    assert (call.cache_write_5m, call.cache_write_1h) == (3, 4)
    assert (call.output, call.reasoning) == (5, 6)
    assert (call.speed, call.geo) == ("fast", "us")


def test_older_logs_only_have_the_sum_of_cache_writes() -> None:
    call = call_with({"input_tokens": 1, "cache_creation_input_tokens": 7})
    assert (call.cache_write_5m, call.cache_write_1h) == (7, 0)


def test_missing_numbers_count_as_zero() -> None:
    call = call_with({"input_tokens": 1, "output_tokens": None})
    assert (call.output, call.cache_read, call.speed) == (0, 0, "standard")


def test_skips_messages_no_model_wrote() -> None:
    synthetic = {"id": "m1", "model": "<synthetic>", "usage": {"input_tokens": 1}}
    assert parse(claude_line_with(synthetic)).calls == []


def test_skips_lines_that_are_not_model_calls() -> None:
    assert parse(b'{"type":"user","message":{"usage":1}}', b"{broken", b"[1]").calls == []


def test_a_message_written_twice_has_one_id() -> None:
    calls = parse(claude_line("m1", tokens=10), claude_line("m1", tokens=20)).calls
    assert [call.id for call in calls] == ["claude:m1:r1", "claude:m1:r1"]


def test_remembers_the_first_folder_of_a_session() -> None:
    log = parse(claude_line("m1", cwd=r"C:\code\app"), claude_line("m2", cwd=r"C:\code\app\ui"))
    assert log.folders == {("claude", "session"): r"C:\code\app"}
