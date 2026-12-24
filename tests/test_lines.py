from pathlib import Path

import pytest
import zstandard

from agent_cost.sources.lines import find_lines, parse_object, read_new


def test_finds_marked_lines_once_and_in_order() -> None:
    data = b'{"b":1}\n{"x":0}\n{"a":1,"b":2}\n{"a":2}'
    assert find_lines(data, [b'"a"', b'"b"']) == [b'{"b":1}', b'{"a":1,"b":2}', b'{"a":2}']


def test_a_line_separator_inside_text_does_not_split_the_line() -> None:
    line = '{"text":"one\u2028two","usage":1}'.encode()
    assert find_lines(line + b"\n", [b'"usage"']) == [line]


def test_reads_only_complete_new_lines(tmp_path: Path) -> None:
    log = tmp_path / "log.jsonl"
    log.write_bytes(b"one\ntwo\nhal")
    data, offset = read_new(log, 0)
    assert (data, offset) == (b"one\ntwo\n", 8)
    log.write_bytes(b"one\ntwo\nhalf\n")
    assert read_new(log, offset) == (b"half\n", 13)


def test_reads_compressed_logs_whole(tmp_path: Path) -> None:
    log = tmp_path / "log.jsonl.zst"
    log.write_bytes(zstandard.compress(b"one\ntwo\n"))
    assert read_new(log, 4) == (b"one\ntwo\n", 0)


@pytest.mark.parametrize(
    ("line", "expected"),
    [
        (b'{"a": 1}', {"a": 1}),
        (b'{"cut emoji": "\\ud83d"}', {"cut emoji": "\ud83d"}),  # orjson alone would refuse this
        (b'{"cut off', None),
        (b"[1]", None),
    ],
)
def test_parses_objects(line: bytes, expected: dict[str, object] | None) -> None:
    assert parse_object(line) == expected
