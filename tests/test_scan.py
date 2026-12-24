import sqlite3
from pathlib import Path

import pytest
from builders import claude_line, make_call, make_db

from agent_cost import scan as scan_module
from agent_cost.scan import GrowingLogs, WholeFiles, scan
from agent_cost.sources import claude
from agent_cost.usage import ParsedLog


def logs(folder: Path) -> GrowingLogs:
    """Claude Code logs in a test folder."""
    return GrowingLogs(lambda: sorted(folder.glob("*.jsonl")), claude.MARKERS, claude.parse)


class Files:
    """Files read whole. Each holds the ids of its calls, one per line."""

    def __init__(self, folder: Path) -> None:
        self.read: list[str] = []  # names of the files read, in order
        self.source = WholeFiles(lambda: sorted(folder.glob("*.db")), self._parse)

    def _parse(self, path: Path) -> ParsedLog:
        self.read.append(path.name)
        calls = [make_call(id=id_) for id_ in path.read_text().split()]
        if "broken" in path.name:
            calls.append(make_call(ts=None))  # the database refuses a call without a time
        return ParsedLog(calls=calls)


def stored(db: sqlite3.Connection) -> list[str]:
    return [id_ for (id_,) in db.execute("SELECT id FROM usage ORDER BY id")]


def append(path: Path, *lines: bytes) -> None:
    with path.open("ab") as file:
        file.writelines(line + b"\n" for line in lines)


def test_reads_only_the_new_lines(tmp_path: Path) -> None:
    db, log = make_db(tmp_path), tmp_path / "a.jsonl"
    append(log, claude_line("m1"))
    assert scan(db, sources=[logs(tmp_path)]) == {"files": 1, "records": 1}
    db.execute("DELETE FROM usage")  # would come back if the first line were read again
    append(log, claude_line("m2"))
    assert scan(db, sources=[logs(tmp_path)]) == {"files": 1, "records": 1}
    assert stored(db) == ["claude:m2:r1"]


def test_an_unchanged_log_is_not_read(tmp_path: Path) -> None:
    db = make_db(tmp_path)
    append(tmp_path / "a.jsonl", claude_line())
    scan(db, sources=[logs(tmp_path)])
    assert scan(db, sources=[logs(tmp_path)]) == {"files": 0, "records": 0}


def test_waits_for_the_rest_of_a_half_written_line(tmp_path: Path) -> None:
    db, log = make_db(tmp_path), tmp_path / "a.jsonl"
    line = claude_line("m1")
    log.write_bytes(line[:50])
    scan(db, sources=[logs(tmp_path)])
    log.write_bytes(line + b"\n")
    scan(db, sources=[logs(tmp_path)])
    assert stored(db) == ["claude:m1:r1"]


def test_a_shorter_log_is_a_new_one(tmp_path: Path) -> None:
    db, log = make_db(tmp_path), tmp_path / "a.jsonl"
    append(log, claude_line("m1"), claude_line("m2"))
    scan(db, sources=[logs(tmp_path)])
    log.write_bytes(claude_line("m3") + b"\n")
    scan(db, sources=[logs(tmp_path)])
    assert "claude:m3:r1" in stored(db)


def test_new_parsers_read_everything_again(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db = make_db(tmp_path)
    append(tmp_path / "a.jsonl", claude_line("m1"))
    scan(db, sources=[logs(tmp_path)])
    db.execute("DELETE FROM usage")
    monkeypatch.setattr(scan_module, "PARSER_VERSION", scan_module.PARSER_VERSION + 1)
    scan(db, sources=[logs(tmp_path)])
    assert stored(db) == ["claude:m1:r1"]


def test_a_changed_file_is_read_whole(tmp_path: Path) -> None:
    db, files = make_db(tmp_path / "data"), Files(tmp_path)
    (tmp_path / "a.db").write_text("one")
    scan(db, sources=[files.source])
    scan(db, sources=[files.source])
    assert files.read == ["a.db"]
    (tmp_path / "a.db").write_text("one two")
    scan(db, sources=[files.source])
    assert stored(db) == ["one", "two"]


def test_a_change_in_the_wal_file_counts(tmp_path: Path) -> None:
    """SQLite writes new data to a -wal file next to the database first."""
    db, files = make_db(tmp_path / "data"), Files(tmp_path)
    (tmp_path / "a.db").write_text("one")
    scan(db, sources=[files.source])
    (tmp_path / "a.db-wal").write_text("new data")
    scan(db, sources=[files.source])
    assert files.read == ["a.db", "a.db"]


def test_a_broken_file_does_not_stop_the_others(tmp_path: Path) -> None:
    db, files = make_db(tmp_path / "data"), Files(tmp_path)
    (tmp_path / "1-broken.db").write_text("half")
    (tmp_path / "2-good.db").write_text("good")
    scan(db, sources=[files.source])
    assert stored(db) == ["good"]  # and nothing from the broken file


def test_a_broken_file_is_tried_again(tmp_path: Path) -> None:
    db, files = make_db(tmp_path / "data"), Files(tmp_path)
    (tmp_path / "broken.db").write_text("half")
    scan(db, sources=[files.source])
    scan(db, sources=[files.source])
    assert files.read == ["broken.db", "broken.db"]


def test_reports_progress(tmp_path: Path) -> None:
    for name in ("a", "b"):
        append(tmp_path / f"{name}.jsonl", claude_line(name))
    seen: list[tuple[int, int]] = []
    scan(
        make_db(tmp_path / "data"),
        lambda done, total: seen.append((done, total)),
        [logs(tmp_path)],
    )
    assert seen == [(0, 2), (1, 2)]
