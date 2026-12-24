"""Numbers per model."""

import datetime as dt
from collections import defaultdict
from collections.abc import Iterable

from agent_cost.reports.groups import Group
from agent_cost.reports.types import ModelUse

RECENT_DAYS = 90


def rank_models(everything: Iterable[Group], today: dt.date) -> dict[str, list[str]]:
    """Each provider's models ordered by recent cost, then by all-time cost.

    The page picks a model's shade by this order. It does not depend on the period on screen, so
    a model keeps its color, and the models in current use get the most distinct shades.
    """
    since = (today - dt.timedelta(days=RECENT_DAYS - 1)).isoformat()
    recent: defaultdict[tuple[str, str], float] = defaultdict(float)
    total: defaultdict[tuple[str, str], float] = defaultdict(float)
    for group in everything:
        if group.model:
            key = (group.provider, group.model)
            total[key] += group.dollars
            recent[key] += group.dollars if group.day >= since else 0.0
    ranks: defaultdict[str, list[str]] = defaultdict(list)
    for provider, model in sorted(total, key=lambda key: (-recent[key], -total[key], key)):
        ranks[provider].append(model)
    return dict(ranks)


def model_use(groups: Iterable[Group]) -> list[ModelUse]:
    """Calls, cost and average sizes of every model with a cost."""
    by_model: defaultdict[tuple[str, str], list[Group]] = defaultdict(list)
    for group in groups:
        if group.model:
            by_model[group.provider, group.model].append(group)
    result: list[ModelUse] = []
    for (provider, model), used in by_model.items():
        cost = sum(g.dollars for g in used)
        if not cost:
            continue
        calls = sum(g.calls for g in used)
        days: defaultdict[str, float] = defaultdict(float)
        for group in used:
            days[group.day] += group.dollars
        result.append(
            {
                "provider": provider,
                "model": model,
                "calls": calls,
                "cost": cost,
                "context": sum(g.tokens.context for g in used) / calls,
                "output": sum(g.tokens.output for g in used) / calls,
                "days": dict(days),
            }
        )
    return result
