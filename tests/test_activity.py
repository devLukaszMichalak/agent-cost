from pathlib import Path

from builders import last_days, make_call, make_db, ms

from agent_cost.reports.activity import measure_activity
from agent_cost.reports.types import Activity
from agent_cost.usage import Call


def activity(folder: Path, *calls: Call) -> Activity:
    return measure_activity(make_db(folder, *calls), last_days(7))


def test_counts_five_minutes_per_session_with_a_call(tmp_path: Path) -> None:
    result = activity(
        tmp_path,
        make_call("2026-12-17 12:00"),
        make_call("2026-12-17 12:04"),  # the same five minutes
        make_call("2026-12-17 12:05"),
        make_call("2026-12-17 12:05", session="other"),
    )
    assert result["hours"] == 3 * 5 / 60
    assert (result["atOnce"], result["atOnceTs"]) == (2, ms("2026-12-17 12:05"))


def test_written_tokens_leave_out_reasoning(tmp_path: Path) -> None:
    assert activity(tmp_path, make_call(output=100, reasoning=30))["written"] == 70


def test_leaves_out_usage_from_before_the_period(tmp_path: Path) -> None:
    assert activity(tmp_path, make_call("2026-12-10 12:00", output=5)) == {
        "hours": 0,
        "atOnce": 0,
        "atOnceTs": None,
        "written": 0,
    }
