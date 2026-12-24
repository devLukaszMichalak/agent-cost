"""The functions the page can call. Keep in step with ui/src/api/client.ts."""

import logging
import sqlite3
import threading
import time
from collections.abc import Callable
from contextlib import closing

from agent_cost import store
from agent_cost.pricing import PriceTable, refresh_prices
from agent_cost.reports.groups import History
from agent_cost.reports.insights import find_insights
from agent_cost.reports.period import Period
from agent_cost.reports.sessions import list_sessions
from agent_cost.reports.space import SpaceData, space_data
from agent_cost.reports.summary import summarize
from agent_cost.reports.types import Insights, SessionUse, Status, Summary
from agent_cost.scan import scan

log = logging.getLogger(__name__)

PROGRESS_STEP = 25  # tell the page about progress every so many files


class Api:
    """pywebview runs every call on its own thread and hides names that start with `_`."""

    def __init__(self) -> None:
        self._notify: Callable[[str], None] = lambda event: None  # set once the window exists
        self._history: History | None = None
        self._scans = 0
        self._status: Status = {
            "scanning": False,
            "done": 0,
            "total": 0,
            "last": None,
            "error": None,
        }

    def get_summary(
        self,
        days: int | None = None,
        provider: str | None = None,
        hourly: bool = False,
        today: bool = False,
    ) -> Summary:
        with closing(store.connect()) as db:
            period = Period.choose(days, hourly, today)
            return summarize(db, self._load_history(db), period, provider)

    def get_sessions(
        self,
        days: int | None = None,
        provider: str | None = None,
        hourly: bool = False,
        today: bool = False,
    ) -> list[SessionUse]:
        with closing(store.connect()) as db:
            period = Period.choose(days, hourly, today)
            return list_sessions(db, self._load_history(db), period, provider)

    def get_insights(
        self, days: int | None = None, hourly: bool = False, today: bool = False
    ) -> Insights:
        with closing(store.connect()) as db:
            period = Period.choose(days, hourly, today)
            return find_insights(db, self._load_history(db), period)

    def get_space(self, days: int, hourly: bool, today: bool) -> SpaceData:
        with closing(store.connect()) as db:
            return space_data(db, self._load_history(db).prices, Period.choose(days, hourly, today))

    def get_status(self) -> Status:
        return self._status

    def rescan(self) -> None:
        """Start reading new logs in the background, unless that is already running."""
        if not self._status["scanning"]:
            self._status["scanning"] = True
            threading.Thread(target=self._scan, daemon=True).start()

    def mark(self, message: str) -> None:
        """Write a line from the page to the log, such as how long a view took."""
        log.info("page: %s", message)

    def _load_history(self, db: sqlite3.Connection) -> History:
        """All usage, kept in memory until a scan finishes: only scans change usage or prices."""
        if self._history:
            return self._history
        scans = self._scans
        history = History.load(db, PriceTable.load())
        if scans == self._scans:  # otherwise a scan finished meanwhile and this may be outdated
            self._history = history
        return history

    def _scan(self) -> None:
        self._status["error"] = None
        self._progress(0, 0)
        started = time.perf_counter()
        try:
            refresh_prices()
            with closing(store.connect()) as db:
                result = scan(db, self._progress)
            self._status["last"] = {**result, "at": time.time()}
            log.info("scan took %.1f s: %s", time.perf_counter() - started, result)
        except Exception as error:  # shown on the page; the app keeps working on stored usage
            log.exception("scan failed")
            self._status["error"] = str(error)
        self._scans += 1
        self._history = None
        self._status["scanning"] = False
        self._notify("onScanDone")

    def _progress(self, done: int, total: int) -> None:
        self._status["done"], self._status["total"] = done, total
        if done % PROGRESS_STEP == 0:
            self._notify("onScanProgress")
