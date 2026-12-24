"""The Overview tab: totals, the chart, and the breakdowns by model and month."""

import sqlite3
from collections import defaultdict
from collections.abc import Iterable

from agent_cost.paths import DATA_DIR
from agent_cost.pricing import Cost
from agent_cost.reports.groups import Group, History
from agent_cost.reports.models import rank_models
from agent_cost.reports.period import Period
from agent_cost.reports.types import (
    Amounts,
    Bucket,
    CostBySpeed,
    CostByType,
    ModelShare,
    Month,
    ProviderShare,
    Summary,
    TokenTotals,
)
from agent_cost.usage import PROVIDERS

UNKNOWN_MODEL = "unknown model"


def summarize(
    db: sqlite3.Connection, history: History, period: Period, provider: str | None = None
) -> Summary:
    """Everything the Overview shows for a period, for one provider or all of them."""
    groups = history.in_period(db, period)
    if provider:
        groups = [g for g in groups if g.provider == provider]
    total = sum(g.dollars for g in groups)
    first_day = min((g.day for g in history.groups), default=None)
    providers = _providers(groups, total)
    by_type = _by_type(groups)
    return {
        "total": total,
        "sessions": sum(p["sessions"] for p in providers),
        "providers": providers,
        "bucket": "hour" if period.by_hour else "day",
        "buckets": _buckets(groups, period, first_day),
        "totals": _token_totals(groups, by_type.savings),
        "byType": CostByType(
            input=by_type.input,
            cacheRead=by_type.cache_read,
            cacheWrite=by_type.cache_write,
            thinking=by_type.thinking,
            written=by_type.written,
        ),
        "bySpeed": CostBySpeed(
            standard=sum(g.dollars for g in groups if g.speed != "fast"),
            fast=sum(g.dollars for g in groups if g.speed == "fast"),
        ),
        "models": _models(groups, total),
        "months": _months(groups),
        "unpriced": _unpriced(groups),
        "ranks": rank_models(history.groups, period.now.date()),
        "store": {
            "records": sum(g.calls for g in history.groups),
            "firstDay": first_day,
            "dataDir": str(DATA_DIR),
        },
    }


def _providers(groups: list[Group], total: float) -> list[ProviderShare]:
    shares: list[ProviderShare] = []
    for id_, name in PROVIDERS.items():
        used = [g for g in groups if g.provider == id_]
        if not used:
            continue
        cost = sum(g.dollars for g in used)
        shares.append(
            {
                "id": id_,
                "name": name,
                "cost": cost,
                "tokens": sum(g.tokens.total for g in used),
                "sessions": len({g.session for g in used if g.session is not None}),
                "share": cost / total if total else 0.0,
            }
        )
    return shares


def _buckets(groups: Iterable[Group], period: Period, first_day: str | None) -> list[Bucket]:
    by_key: dict[str, Bucket] = {
        key: {"key": key, "providers": {}, "models": {}} for key in period.keys(first_day)
    }
    for group in groups:
        bucket = by_key.get(f"{group.day}T{group.hour:02d}" if period.by_hour else group.day)
        if bucket:
            _add(bucket["providers"], group.provider, group)
            _add(bucket["models"], group.model or UNKNOWN_MODEL, group)
    return list(by_key.values())


def _add(amounts: dict[str, Amounts], name: str, group: Group) -> None:
    entry = amounts.setdefault(name, {"cost": 0.0, "tokens": 0, "calls": 0})
    entry["cost"] += group.dollars
    entry["tokens"] += group.tokens.total
    entry["calls"] += group.calls


def _by_type(groups: Iterable[Group]) -> Cost:
    costs = [g.cost for g in groups if g.cost]
    return Cost(*(sum(column) for column in zip(*costs, strict=True)))


def _token_totals(groups: list[Group], savings: float) -> TokenTotals:
    return {
        "processed": sum(g.tokens.total for g in groups),
        "cacheRead": sum(g.tokens.cache_read for g in groups),
        "cacheWrite": sum(g.tokens.cache_write_5m + g.tokens.cache_write_1h for g in groups),
        "uncached": sum(g.tokens.input for g in groups),
        "output": sum(g.tokens.output for g in groups),
        "savings": savings,
    }


def _models(groups: Iterable[Group], total: float) -> list[ModelShare]:
    models: dict[tuple[str, str], ModelShare] = {}
    for group in groups:
        name = group.model or UNKNOWN_MODEL
        entry = models.setdefault(
            (group.provider, name),
            {
                "model": name,
                "provider": group.provider,
                "cost": 0.0,
                "tokens": 0,
                "calls": 0,
                "share": 0,
                "priced": group.cost is not None,
            },
        )
        entry["cost"] += group.dollars
        entry["tokens"] += group.tokens.total
        entry["calls"] += group.calls
    for entry in models.values():
        entry["share"] = entry["cost"] / total if total else 0.0
    return sorted(models.values(), key=lambda entry: -entry["cost"])


def _months(groups: Iterable[Group]) -> list[Month]:
    """Newest first."""
    months: dict[str, Month] = {}
    for group in groups:
        if group.cost is None:
            continue
        key = group.day[:7]
        month = months.setdefault(key, {"month": key, "cost": 0.0, "tokens": 0, "providers": {}})
        month["cost"] += group.dollars
        month["tokens"] += group.tokens.total
        costs = month["providers"]
        costs[group.provider] = costs.get(group.provider, 0.0) + group.dollars
    return sorted(months.values(), key=lambda month: month["month"], reverse=True)


def _unpriced(groups: Iterable[Group]) -> dict[str, int]:
    """Tokens of the models without a price."""
    tokens: defaultdict[str, int] = defaultdict(int)
    for group in groups:
        if group.cost is None and group.tokens.total:
            tokens[group.model or UNKNOWN_MODEL] += group.tokens.total
    return dict(tokens)
