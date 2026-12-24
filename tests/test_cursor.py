import json
import sqlite3
from pathlib import Path
from typing import Any

from agent_cost.sources import cursor
from agent_cost.usage import Call

CREATED = 1_797_500_000_000


def read(
    folder: Path, message: dict[str, Any] | str, chat: dict[str, Any] | None = None
) -> list[Call]:
    """The calls in a Cursor database with one message in one chat."""
    path = folder / "state.vscdb"
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE cursorDiskKV (key TEXT, value BLOB)")
    entries = {"bubbleId:chat:1": message, "composerData:chat": chat or {}}
    for key, value in entries.items():
        stored = value if isinstance(value, str) else json.dumps(value)
        db.execute("INSERT INTO cursorDiskKV VALUES (?,?)", (key, stored))
    db.commit()
    db.close()
    return cursor.parse(path).calls


def message(**fields: Any) -> dict[str, Any]:
    tokens = {"inputTokens": 10, "outputTokens": 5}
    return {"tokenCount": tokens, "createdAt": CREATED, **fields}


def test_reads_a_message(tmp_path: Path) -> None:
    [call] = read(tmp_path, message(modelInfo={"modelName": "grok"}))
    assert (call.id, call.session) == ("cursor:bubbleId:chat:1", "chat")
    assert (call.input, call.output, call.model, call.ts) == (10, 5, "grok", CREATED)


def test_takes_model_and_time_from_the_chat(tmp_path: Path) -> None:
    chat = {"modelConfig": {"modelName": "gpt"}, "createdAt": CREATED + 1}
    [call] = read(tmp_path, message(createdAt=None), chat)
    assert (call.model, call.ts) == ("gpt", CREATED + 1)


def test_names_automatic_model_choice(tmp_path: Path) -> None:
    [call] = read(tmp_path, message(modelInfo={"modelName": "default"}))
    assert call.model == "cursor-auto"


def test_reads_times_written_as_text(tmp_path: Path) -> None:
    [call] = read(tmp_path, message(createdAt="1970-01-01T00:00:01Z"))
    assert call.ts == 1000


def test_skips_messages_without_tokens(tmp_path: Path) -> None:
    assert read(tmp_path, message(tokenCount={"inputTokens": 0, "outputTokens": 0})) == []


def test_skips_a_damaged_message(tmp_path: Path) -> None:
    assert read(tmp_path, '{"inputTokens": ') == []
