"""What the page receives. Keep in step with ui/src/api/types.ts."""

from typing import TypedDict


class ProviderShare(TypedDict):
    id: str
    name: str
    cost: float
    tokens: int
    sessions: int
    share: float


class Amounts(TypedDict):
    cost: float
    tokens: int
    calls: int


class Bucket(TypedDict):
    """One bar of the chart: a day, or an hour such as 2026-12-17T14."""

    key: str
    providers: dict[str, Amounts]
    models: dict[str, Amounts]


class ModelShare(TypedDict):
    model: str
    provider: str
    cost: float
    tokens: int
    calls: int
    share: float
    priced: bool  # False if the price table does not list the model


class Month(TypedDict):
    month: str
    cost: float
    tokens: int
    providers: dict[str, float]


class TokenTotals(TypedDict):
    processed: int
    cacheRead: int
    cacheWrite: int
    uncached: int
    output: int
    savings: float


class CostByType(TypedDict):
    input: float
    cacheRead: float
    cacheWrite: float
    thinking: float
    written: float


class CostBySpeed(TypedDict):
    standard: float
    fast: float


class StoreInfo(TypedDict):
    records: int
    firstDay: str | None
    dataDir: str


class Summary(TypedDict):
    """The Overview tab."""

    total: float
    sessions: int
    providers: list[ProviderShare]
    bucket: str  # "hour" or "day"
    buckets: list[Bucket]
    totals: TokenTotals
    byType: CostByType
    bySpeed: CostBySpeed
    models: list[ModelShare]
    months: list[Month]
    unpriced: dict[str, int]
    ranks: dict[str, list[str]]
    store: StoreInfo


class SessionUse(TypedDict):
    """A row of the session list."""

    id: str
    provider: str
    project: str
    path: str
    started: int  # epoch milliseconds, also when that was before the period
    ended: int
    activeMinutes: int
    calls: int
    tokens: int
    cost: float | None  # None if none of its models has a price
    models: list[str]  # most expensive first


class BusiestDay(TypedDict):
    day: str
    cost: float


class TopSession(TypedDict):
    cost: float
    project: str
    provider: str


class Streak(TypedDict):
    days: int
    end: str


class Activity(TypedDict):
    hours: float
    atOnce: int
    atOnceTs: int | None
    written: int


class MonthCost(TypedDict):
    month: str
    cost: float


class Forecast(TypedDict):
    months: list[MonthCost]
    rest: float


class ModelUse(TypedDict):
    provider: str
    model: str
    calls: int
    cost: float
    context: float
    output: float
    days: dict[str, float]


class ProjectSession(TypedDict):
    provider: str
    cost: float
    day: str


class Project(TypedDict):
    name: str
    path: str
    cost: float
    sessions: list[ProjectSession]
    providers: dict[str, float]


class Calendar(TypedDict):
    start: str
    end: str
    days: dict[str, float]


class Insights(TypedDict):
    """The Insights and 3D tabs."""

    total: float
    savings: float
    activeDays: int
    busiest: BusiestDay | None
    topSession: TopSession | None
    streak: Streak | None
    activity: Activity
    forecast: Forecast
    models: list[ModelUse]
    ranks: dict[str, list[str]]
    projects: list[Project]
    hours: list[list[float]]
    calendar: Calendar


class LastScan(TypedDict):
    files: int
    records: int
    at: float


class Status(TypedDict):
    scanning: bool
    done: int
    total: int
    last: LastScan | None
    error: str | None
