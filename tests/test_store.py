import sqlite3
from pathlib import Path

from builders import make_call, make_db

from agent_cost import store
from agent_cost.usage import ParsedLog


def stored(db: sqlite3.Connection) -> list[tuple[str, int, int]]:
    return db.execute("SELECT id, input, output FROM usage ORDER BY id").fetchall()


def test_a_call_saved_twice_keeps_the_larger_numbers(tmp_path: Path) -> None:
    db = make_db(tmp_path, make_call(id="a", input=10, output=1))
    store.save(db, ParsedLog(calls=[make_call(id="a", input=5, output=9)]))
    store.save(db, ParsedLog(calls=[make_call(id="a", input=1, output=2)]))
    assert stored(db) == [("a", 10, 9)]


def test_a_later_line_can_add_the_model(tmp_path: Path) -> None:
    db = make_db(tmp_path, make_call(id="a", model=None))
    store.save(db, ParsedLog(calls=[make_call(id="a", model="opus")]))
    store.save(db, ParsedLog(calls=[make_call(id="a", model=None)]))
    assert db.execute("SELECT model FROM usage").fetchall() == [("opus",)]


def test_removes_what_was_stored_as_a_call_by_mistake(tmp_path: Path) -> None:
    db = make_db(tmp_path, make_call(id="a"), make_call(id="b"))
    store.save(db, ParsedLog(not_calls=["b", "never stored"]))
    assert [id_ for id_, *_ in stored(db)] == ["a"]


def test_a_session_keeps_its_first_project(tmp_path: Path) -> None:
    db = make_db(tmp_path, folders={("claude", "s"): r"C:\code\first", ("claude", None): "x"})
    store.save(db, ParsedLog(folders={("claude", "s"): r"C:\code\second"}))
    assert db.execute("SELECT * FROM sessions").fetchall() == [("claude", "s", r"C:\code\first")]


def test_usage_survives_reopening(tmp_path: Path) -> None:
    make_db(tmp_path, make_call()).close()
    assert store.count_calls(store.connect(tmp_path / "usage.db")) == 1
