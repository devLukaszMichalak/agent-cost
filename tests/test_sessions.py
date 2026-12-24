from pathlib import Path

from builders import NOW, history, last_days, make_call, make_db, ms

from agent_cost.reports.period import Period
from agent_cost.reports.sessions import list_sessions
from agent_cost.reports.types import SessionUse
from agent_cost.usage import Call, SessionKey


def sessions(
    folder: Path,
    *calls: Call,
    period: Period | None = None,
    provider: str | None = None,
    folders: dict[SessionKey, str] | None = None,
) -> list[SessionUse]:
    db = make_db(folder, *calls, folders=folders)
    return list_sessions(db, history(db), period or last_days(7), provider)


def test_adds_up_a_session(tmp_path: Path) -> None:
    calls = [
        make_call("2026-12-16 12:00", input=1),
        make_call("2026-12-17 12:00", input=5, model="gpt"),
    ]
    [session] = sessions(tmp_path, *calls, folders={("claude", "session"): r"C:\code\shop"})
    assert (session["id"], session["provider"], session["project"]) == ("session", "claude", "shop")
    assert (session["cost"], session["calls"], session["tokens"]) == (6, 2, 6)
    assert (session["started"], session["ended"]) == (ms("2026-12-16 12:00"), calls[1].ts)
    assert session["models"] == ["gpt", "opus"]


def test_active_time_leaves_out_pauses(tmp_path: Path) -> None:
    times = ["2026-12-16 12:00", "2026-12-16 12:04", "2026-12-16 12:05", "2026-12-17 09:00"]
    [session] = sessions(tmp_path, *map(make_call, times))
    assert session["activeMinutes"] == 15  # three blocks of five minutes, not a day


def test_sorts_by_cost_and_can_show_one_provider(tmp_path: Path) -> None:
    calls = [make_call(session="small"), make_call(session="big", input=9)]
    calls.append(make_call(session="other", provider="codex", model="gpt", input=5))
    assert [s["id"] for s in sessions(tmp_path / "a", *calls)] == ["big", "other", "small"]
    assert [s["id"] for s in sessions(tmp_path / "b", *calls, provider="codex")] == ["other"]


def test_counts_only_the_period_but_knows_the_real_start(tmp_path: Path) -> None:
    old, new = make_call("2026-12-01 12:00", input=100), make_call("2026-12-17 14:00", input=2)
    for name, period in {
        "days": last_days(7),
        "hours": Period.choose(1, hourly=False, today=False, now=NOW),
    }.items():
        [session] = sessions(tmp_path / name, old, new, period=period)
        assert (session["cost"], session["calls"], session["activeMinutes"]) == (2, 1, 5)
        assert session["started"] == old.ts


def test_a_session_without_prices_has_no_cost(tmp_path: Path) -> None:
    [session] = sessions(tmp_path, make_call(model="secret"))
    assert (session["cost"], session["models"], session["project"]) == (
        None,
        ["secret"],
        "Unknown folder",
    )
