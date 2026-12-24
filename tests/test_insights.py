from pathlib import Path

import pytest
from builders import history, last_days, make_call, make_db

from agent_cost.reports.insights import find_insights, longest_streak
from agent_cost.reports.types import Insights
from agent_cost.usage import Call, SessionKey


def insights(
    folder: Path, *calls: Call, folders: dict[SessionKey, str] | None = None, days: int = 30
) -> Insights:
    db = make_db(folder, *calls, folders=folders)
    return find_insights(db, history(db), last_days(days))


def test_finds_the_records(tmp_path: Path) -> None:
    result = insights(
        tmp_path,
        make_call("2026-12-15 12:00", input=2, session="a"),
        make_call("2026-12-15 13:00", input=2, session="b"),
        make_call("2026-12-16 12:00", input=3, session="a"),
        folders={("claude", "a"): r"C:\code\shop"},
    )
    assert (result["total"], result["activeDays"]) == (7, 2)
    assert result["busiest"] == {"day": "2026-12-15", "cost": 4}
    assert result["topSession"] == {"cost": 5, "project": "shop", "provider": "Claude Code"}
    assert result["streak"] == {"days": 2, "end": "2026-12-16"}


def test_has_no_records_without_usage(tmp_path: Path) -> None:
    result = insights(tmp_path)
    assert (result["busiest"], result["topSession"], result["streak"]) == (None, None, None)
    assert result["projects"] == []
    assert result["models"] == []


def test_adds_up_what_caching_saved(tmp_path: Path) -> None:
    assert insights(tmp_path, make_call(cache_read=10))["savings"] == 9


@pytest.mark.parametrize(
    ("days", "length", "end"),
    [
        (["2026-12-01"], 1, "2026-12-01"),
        (["2026-12-03", "2026-12-01", "2026-12-04"], 2, "2026-12-04"),
        (["2026-11-30", "2026-12-01", "2026-12-05", "2026-12-06"], 2, "2026-12-01"),
    ],
)
def test_longest_streak(days: list[str], length: int, end: str) -> None:
    assert longest_streak(days) == {"days": length, "end": end}


def test_groups_sessions_by_project(tmp_path: Path) -> None:
    result = insights(
        tmp_path,
        make_call(session="a", input=1),
        make_call(session="b", input=2, provider="codex", model="gpt"),
        make_call(session="chat", input=5),
        make_call(session="unknown", input=4),
        folders={
            ("claude", "a"): r"C:\code\shop",
            ("codex", "b"): r"C:\code\shop",
            ("claude", "chat"): r"C:\Users\me\.t3\scratch\question",
        },
    )
    assert [(p["name"], p["cost"]) for p in result["projects"]] == [
        ("Chats without a project", 5),
        ("Unknown folder", 4),
        ("shop", 3),
    ]
    shop = result["projects"][-1]
    assert (shop["path"], shop["providers"]) == (r"C:\code\shop", {"claude": 1, "codex": 2})
    assert [s["cost"] for s in shop["sessions"]] == [2, 1]


def test_a_project_inside_another_belongs_to_it(tmp_path: Path) -> None:
    result = insights(
        tmp_path,
        make_call(session="a"),
        make_call(session="b"),
        make_call(session="c"),
        folders={
            ("claude", "a"): r"C:\code\shop",
            ("claude", "b"): r"c:\Code\shop\packages\ui",
            ("claude", "c"): r"C:\code\shop-2",  # only the name starts the same
        },
    )
    assert {p["name"]: p["cost"] for p in result["projects"]} == {"shop": 2, "shop-2": 1}


def test_a_session_starts_on_its_first_day(tmp_path: Path) -> None:
    result = insights(tmp_path, make_call("2026-12-16 12:00"), make_call("2026-12-15 12:00"))
    assert result["projects"][0]["sessions"] == [
        {"provider": "claude", "cost": 2, "day": "2026-12-15"}
    ]


def test_adds_up_cost_by_weekday_and_hour(tmp_path: Path) -> None:
    result = insights(tmp_path, make_call("2026-12-10 09:15"), make_call("2026-12-17 09:45"))
    thursday = 3
    assert result["hours"][thursday][9] == 2
    assert sum(map(sum, result["hours"])) == 2


def test_averages_model_use_per_call(tmp_path: Path) -> None:
    [use] = insights(
        tmp_path,
        make_call("2026-12-15 12:00", input=10, cache_read=80, output=2),
        make_call("2026-12-16 12:00", input=10, cache_read=0, output=4),
    )["models"]
    assert (use["calls"], use["context"], use["output"]) == (2, 50, 3)
    assert use["days"] == {"2026-12-15": 38, "2026-12-16": 50}


def test_the_calendar_covers_53_weeks_whatever_the_period(tmp_path: Path) -> None:
    calendar = insights(
        tmp_path, make_call("2026-01-01 12:00"), make_call("2025-12-14 12:00"), days=7
    )["calendar"]
    assert (calendar["start"], calendar["end"]) == ("2025-12-15", "2026-12-17")
    assert calendar["days"] == {"2026-01-01": 1}
