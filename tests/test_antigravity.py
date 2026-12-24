"""Antigravity stores undocumented protobuf messages, so these tests write small ones."""

import sqlite3
from pathlib import Path

import pytest
from protobuf_encoder import encode

from agent_cost.sources import antigravity
from agent_cost.usage import Call

STARTED = 1_797_500_000  # epoch seconds
FAST_BACKEND, OTHER_BACKEND = 1, 2


def usage(request: str, backend: int = FAST_BACKEND) -> bytes:
    """100 new, 20 cached and 30 written tokens, of which 7 were reasoning."""
    return encode((2, 100), (5, 20), (3, 30), (9, 7), (6, backend), (7, request))


def step(recorded: bytes | None = None, started: int = STARTED) -> bytes:
    time = (1, encode((1, started), (2, 500_000_000)))
    return encode(time, (28, encode((2, recorded)))) if recorded else encode(time)


def generation(
    request: str, step: int = 0, model: str = "gemini", backend: int = FAST_BACKEND
) -> bytes:
    """A recorded model call that took two seconds."""
    last_step = encode((1, "last_step_index"), (2, str(step)))
    session = encode((1, "cascade_id"), (2, "session"))
    call = encode(
        (4, usage(request, backend)),
        (11, encode((1, 2))),
        (19, model),
        (20, last_step),
        (20, session),
    )
    return encode((1, call))


def conversation(
    folder: Path, steps: list[bytes], generations: list[bytes], project: str | None = None
) -> Path:
    path = folder / "conversation.db"
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE steps (idx INTEGER, metadata BLOB)")
    db.execute("CREATE TABLE gen_metadata (data BLOB)")
    db.execute("CREATE TABLE trajectory_metadata_blob (data BLOB)")
    db.executemany("INSERT INTO steps VALUES (?,?)", enumerate(steps))
    db.executemany("INSERT INTO gen_metadata VALUES (?)", [(g,) for g in generations])
    if project:
        blob = encode((1, encode((1, project))))
        db.execute("INSERT INTO trajectory_metadata_blob VALUES (?)", (blob,))
    db.commit()
    db.close()
    return path


def calls(path: Path) -> dict[str, Call]:
    """The calls by request id."""
    return {call.id.split(":")[-1]: call for call in antigravity.parse(path).calls}


def test_reads_a_call(tmp_path: Path) -> None:
    call = calls(conversation(tmp_path, [step()], [generation("a")]))["a"]
    assert call.id == "antigravity:conversation:a"
    assert (call.model, call.session) == ("gemini", "session")
    assert (call.input, call.cache_read, call.output, call.reasoning) == (100, 20, 30, 7)


def test_a_call_ends_after_its_step_started(tmp_path: Path) -> None:
    call = calls(conversation(tmp_path, [step()], [generation("a")]))["a"]
    assert call.ts == (STARTED + 2) * 1000 + 500


def test_counts_a_call_recorded_only_on_its_step(tmp_path: Path) -> None:
    path = conversation(tmp_path, [step(), step(usage("b"))], [generation("a")])
    assert sorted(calls(path)) == ["a", "b"]


def test_a_call_in_both_places_counts_once(tmp_path: Path) -> None:
    path = conversation(tmp_path, [step(usage("a"))], [generation("a")])
    assert len(antigravity.parse(path).calls) == 1


def test_a_step_without_a_model_takes_the_nearest_on_its_backend(tmp_path: Path) -> None:
    steps = [step(), step(), step(), step(usage("unnamed"))]
    generations = [
        generation("far", step=0, model="far"),
        generation("near", step=1, model="near"),
        generation("nearest", step=2, model="other backend", backend=OTHER_BACKEND),
    ]
    assert calls(conversation(tmp_path, steps, generations))["unnamed"].model == "near"


def test_reads_the_project_folder(tmp_path: Path) -> None:
    path = conversation(tmp_path, [step()], [generation("a")], "file:///c%3A/code/app")
    assert antigravity.parse(path).folders == {("antigravity", "session"): r"c:\code\app"}


@pytest.mark.parametrize("damaged", [b"\xff\xff", b""])
def test_skips_a_damaged_entry(tmp_path: Path, damaged: bytes) -> None:
    path = conversation(tmp_path, [step()], [damaged, generation("a")])
    assert list(calls(path)) == ["a"]
