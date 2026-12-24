from pathlib import Path

from builders import NOW, history, last_days, make_call, make_db

from agent_cost.reports.period import Period
from agent_cost.reports.summary import summarize
from agent_cost.reports.types import Summary
from agent_cost.usage import Call


def summary(
    folder: Path, *calls: Call, period: Period | None = None, provider: str | None = None
) -> Summary:
    db = make_db(folder, *calls)
    return summarize(db, history(db), period or last_days(7), provider)


CLAUDE = make_call(input=3)
CODEX = make_call(provider="codex", model="gpt", session="other", input=1)


def test_adds_up_providers(tmp_path: Path) -> None:
    result = summary(tmp_path, CLAUDE, CODEX)
    assert (result["total"], result["sessions"]) == (4, 2)
    assert [(p["id"], p["cost"], p["share"]) for p in result["providers"]] == [
        ("claude", 3, 0.75),
        ("codex", 1, 0.25),
    ]


def test_can_show_a_single_provider(tmp_path: Path) -> None:
    result = summary(tmp_path, CLAUDE, CODEX, provider="codex")
    assert (result["total"], [p["id"] for p in result["providers"]]) == (1, ["codex"])
    assert result["store"]["records"] == 2  # the footer still counts everything


def test_leaves_out_usage_from_before_the_period(tmp_path: Path) -> None:
    old = make_call("2026-12-10 23:59")
    assert summary(tmp_path, CLAUDE, old)["total"] == 3


def test_an_hourly_period_can_start_within_an_hour(tmp_path: Path) -> None:
    before, after = make_call("2026-12-16 14:29"), make_call("2026-12-16 14:31")
    day = Period.choose(1, hourly=False, today=False, now=NOW)
    result = summary(tmp_path, before, after, period=day)
    assert (result["bucket"], result["total"]) == ("hour", 1)
    assert result["buckets"][0]["key"] == "2026-12-16T14"
    assert result["buckets"][0]["models"] == {"opus": {"cost": 1, "tokens": 1, "calls": 1}}


def test_the_chart_has_a_bucket_for_every_day(tmp_path: Path) -> None:
    result = summary(tmp_path, CLAUDE, CODEX)
    assert len(result["buckets"]) == 7
    assert result["buckets"][0]["providers"] == {}
    assert result["buckets"][-1]["providers"] == {
        "claude": {"cost": 3, "tokens": 3, "calls": 1},
        "codex": {"cost": 1, "tokens": 1, "calls": 1},
    }


def test_splits_cost_by_type_and_speed(tmp_path: Path) -> None:
    every_type = make_call(input=1, cache_read=10, cache_write_5m=1, cache_write_1h=1, output=3)
    every_type = every_type._replace(reasoning=2)
    result = summary(tmp_path, every_type, make_call(speed="fast"))
    assert result["byType"] == {
        "input": 2,
        "cacheRead": 1,
        "cacheWrite": 6,
        "thinking": 20,
        "written": 10,
    }
    assert result["bySpeed"] == {"standard": 38, "fast": 1}


def test_counts_tokens(tmp_path: Path) -> None:
    call = make_call(input=1, cache_read=10, cache_write_5m=2, cache_write_1h=3, output=4)
    totals = summary(tmp_path, call)["totals"]
    assert (totals["processed"], totals["uncached"], totals["output"]) == (20, 1, 4)
    assert (totals["cacheRead"], totals["cacheWrite"], totals["savings"]) == (10, 5, 9)


def test_sorts_models_by_cost_and_months_by_date(tmp_path: Path) -> None:
    november = make_call("2026-11-30 12:00", input=2)
    result = summary(tmp_path, CODEX, CLAUDE, november, period=last_days(None))
    assert [(m["model"], m["cost"]) for m in result["models"]] == [("opus", 5), ("gpt", 1)]
    assert [(m["month"], m["cost"]) for m in result["months"]] == [("2026-12", 4), ("2026-11", 2)]


def test_lists_models_without_a_price(tmp_path: Path) -> None:
    result = summary(tmp_path, make_call(model="secret", input=5), make_call(model=None, input=2))
    assert result["total"] == 0
    assert result["unpriced"] == {"secret": 5, "unknown model": 2}


def test_charts_the_tokens_and_calls_of_models_without_a_price(tmp_path: Path) -> None:
    result = summary(tmp_path, make_call(model="secret", input=5), CLAUDE)
    assert result["buckets"][-1]["providers"]["claude"] == {"cost": 3, "tokens": 8, "calls": 2}
    assert result["buckets"][-1]["models"]["secret"] == {"cost": 0, "tokens": 5, "calls": 1}
    assert [(m["model"], m["priced"]) for m in result["models"]] == [
        ("opus", True),
        ("secret", False),
    ]


def test_ranks_models_by_recent_cost_whatever_the_period(tmp_path: Path) -> None:
    once = make_call("2026-01-01 12:00", model="gpt", input=100)
    recent = make_call("2026-12-01 12:00", model="opus", input=1)
    assert summary(tmp_path, once, recent)["ranks"] == {"claude": ["opus", "gpt"]}


def test_works_without_any_usage(tmp_path: Path) -> None:
    result = summary(tmp_path, period=last_days(None))
    assert (result["total"], result["providers"], result["models"]) == (0, [], [])
    assert result["store"]["firstDay"] is None
    assert len(result["buckets"]) == 1
