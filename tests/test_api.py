import sqlite3
from pathlib import Path

import pytest
from builders import PRICES, make_db

from agent_cost import api as api_module
from agent_cost import store
from agent_cost.api import Api
from agent_cost.pricing import PriceTable
from agent_cost.reports.groups import History
from agent_cost.scan import Progress, ScanResult

RESULT: ScanResult = {"files": 1, "records": 2}


@pytest.fixture
def api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Api:
    """The app's functions on an empty test database, without downloads and real logs."""
    make_db(tmp_path).close()
    connect = store.connect
    monkeypatch.setattr(store, "connect", lambda: connect(tmp_path / "usage.db"))
    monkeypatch.setattr(api_module, "refresh_prices", lambda: False)
    monkeypatch.setattr(api_module, "scan", lambda db, progress: RESULT)
    return Api()


@pytest.fixture
def loads(monkeypatch: pytest.MonkeyPatch) -> list[History]:
    """Collects the history each time it is read from the database."""
    loaded: list[History] = []

    def load(db: sqlite3.Connection, prices: PriceTable) -> History:
        loaded.append(History([], PRICES))
        return loaded[-1]

    monkeypatch.setattr(History, "load", load)
    return loaded


def test_reads_the_history_once_for_all_views(api: Api, loads: list[History]) -> None:
    api.get_summary(7)
    api.get_summary(30, "claude")
    api.get_sessions(7)
    api.get_insights(7)
    assert len(loads) == 1


def test_reads_the_history_again_after_a_scan(api: Api, loads: list[History]) -> None:
    api.get_summary(7)
    api._scan()
    api.get_summary(7)
    assert len(loads) == 2


def test_does_not_keep_a_history_a_scan_made_outdated(
    api: Api, monkeypatch: pytest.MonkeyPatch
) -> None:
    loads = 0

    def load(db: sqlite3.Connection, prices: PriceTable) -> History:
        nonlocal loads
        loads += 1
        if loads == 1:
            api._scan()  # a scan finishes while the history is being read
        return History([], PRICES)

    monkeypatch.setattr(History, "load", load)
    for _ in range(3):
        api.get_summary(7)
    assert loads == 2  # the first one was not kept, the second one was


def test_a_finished_scan_reaches_the_page(api: Api) -> None:
    events: list[str] = []
    api._notify = events.append
    api._scan()
    status = api.get_status()
    assert events == ["onScanProgress", "onScanDone"]
    assert status["last"] is not None
    assert (status["scanning"], status["error"]) == (False, None)
    assert (status["last"]["files"], status["last"]["records"]) == (1, 2)


def test_a_failed_scan_reaches_the_page(api: Api, monkeypatch: pytest.MonkeyPatch) -> None:
    def fail(db: sqlite3.Connection, progress: Progress) -> ScanResult:
        raise OSError("disk is full")

    monkeypatch.setattr(api_module, "scan", fail)
    events: list[str] = []
    api._notify = events.append
    api._scan()
    assert (api.get_status()["error"], api.get_status()["scanning"]) == ("disk is full", False)
    assert events[-1] == "onScanDone"


def test_a_scan_does_not_start_twice(api: Api, monkeypatch: pytest.MonkeyPatch) -> None:
    started: list[bool] = []

    class FakeThread:
        """Remembers that it was started, without running anything."""

        def __init__(self, **options: object) -> None: ...

        def start(self) -> None:
            started.append(True)

    monkeypatch.setattr("agent_cost.api.threading.Thread", FakeThread)
    api.rescan()
    api.rescan()
    assert started == [True]
