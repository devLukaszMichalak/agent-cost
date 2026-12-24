"""Made-up usage for the README screenshots."""

import datetime as dt
import random
from collections.abc import Iterator
from typing import NamedTuple

from agent_cost.usage import Call, ParsedLog, SessionKey

SEED = 7  # the same data every time, apart from the dates
DAYS = 160
SESSION_CALLS = 45  # calls in one session, made within about an hour


class ModelPlan(NamedTuple):
    """How a model was used."""

    provider: str
    model: str
    calls: int  # on a busy day
    first: int  # days ago
    last: int
    context: int  # average tokens per call
    output: int
    speed: str = "standard"
    thinking: float = 0.35  # share of the output


MODELS = (
    ModelPlan("claude", "claude-opus-5-6", 130, 45, 0, 95_000, 1000),
    ModelPlan("claude", "claude-opus-5-5", 120, 150, 40, 110_000, 850),
    ModelPlan("claude", "claude-sonnet-5-6", 90, 120, 0, 70_000, 650),
    ModelPlan("claude", "claude-haiku-5-5", 70, 150, 0, 35_000, 350),
    ModelPlan("codex", "gpt-6.3-astra", 80, 60, 0, 80_000, 700),
    ModelPlan("codex", "gpt-6.3-astra", 15, 30, 0, 80_000, 700, speed="fast"),
    ModelPlan("antigravity", "gemini-4-hydrogen", 60, 100, 0, 120_000, 1200),
    ModelPlan("antigravity", "gemini-4-helium", 40, 20, 0, 60_000, 1450),
    ModelPlan("cursor", "grok-4.7", 60, 40, 0, 50_000, 400, thinking=0),
)

# How often each project is worked on. The empty name is a chat without a project.
PROJECTS = {
    "web-shop": 9,
    "mobile-app": 6,
    "billing-api": 5,
    "design-system": 3,
    "data-pipeline": 2,
    "docs-site": 1,
    "": 1,
}


def sample_usage(now: dt.datetime) -> ParsedLog:
    """Several months of usage that end now."""
    rnd = random.Random(SEED)
    days_off = _days_off(rnd, now.date())
    calls = [call for plan in MODELS for call in _calls(rnd, plan, days_off, now)]
    calls = [call._replace(id=f"demo:{number}") for number, call in enumerate(calls)]
    return ParsedLog(calls=calls, folders=_folders(rnd, calls))


def _days_off(rnd: random.Random, today: dt.date) -> set[dt.date]:
    days = [today - dt.timedelta(days=ago) for ago in range(1, DAYS)]
    return {day for day in days if rnd.random() < (0.6 if day.weekday() >= 5 else 0.05)}


def _calls(
    rnd: random.Random, plan: ModelPlan, days_off: set[dt.date], now: dt.datetime
) -> Iterator[Call]:
    for ago in range(plan.first, plan.last - 1, -1):
        day = now.date() - dt.timedelta(days=ago)
        if day in days_off:
            continue
        busy = rnd.uniform(0.35, 1.2) * (0.12 if day.weekday() >= 5 else 1)
        begin = now
        for number in range(int(plan.calls * busy)):
            if number % SESSION_CALLS == 0:
                hours = min(15, max(1, rnd.gauss(7, 3)))
                begin = dt.datetime.combine(day, dt.time(6)) + dt.timedelta(hours=hours)
            at = begin + dt.timedelta(minutes=rnd.uniform(0, 70))
            if at <= now:
                session = f"{plan.model}:{ago}:{number // SESSION_CALLS}"
                yield _call(rnd, plan, session, day, at)


def _call(rnd: random.Random, plan: ModelPlan, session: str, day: dt.date, at: dt.datetime) -> Call:
    written = _about(rnd, 6000) if plan.provider == "claude" else 0
    output = _about(rnd, plan.output)
    return Call(
        id="",  # numbered later
        provider=plan.provider,
        session=session,
        ts=int(at.timestamp() * 1000),
        day=day.isoformat(),
        model=plan.model,
        speed=plan.speed,
        input=_about(rnd, 2500),
        cache_read=int(plan.context * rnd.uniform(0.3, 1.7)),
        cache_write_5m=written,
        output=output,
        reasoning=int(output * plan.thinking),
    )


def _about(rnd: random.Random, average: int) -> int:
    """Mostly small numbers and a few large ones, like real token counts."""
    return int(rnd.expovariate(1 / average))


def _folders(rnd: random.Random, calls: list[Call]) -> dict[SessionKey, str]:
    folders: dict[SessionKey, str] = {}
    for key in sorted({(call.provider, call.session or "") for call in calls}):
        project = rnd.choices(list(PROJECTS), list(PROJECTS.values()))[0]
        folders[key] = rf"C:\Users\you\code\{project}" if project else r"C:\Users\you\.t3\scratch"
    return folders
