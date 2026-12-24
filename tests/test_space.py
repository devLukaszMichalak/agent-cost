from contextlib import closing
from pathlib import Path

from builders import PRICES, last_days, make_call, make_db, ms

from agent_cost.reports.space import space_data


def test_order_prices_and_session_identity(tmp_path: Path) -> None:
    with closing(
        make_db(
            tmp_path,
            make_call(output=4, reasoning=8),
            make_call("2026-12-17 11:00", provider="codex", model="unknown"),
            make_call("2026-12-10 14:00"),
        )
    ) as db:
        data = space_data(db, PRICES, last_days(2))
    assert data["sessions"] == [("codex", 0), ("claude", 0)]
    assert data["events"] == [
        (ms("2026-12-17 11:00"), 0, 0, None, 1, 0, 0, 0, 0),
        (ms("2026-12-17 12:00"), 1, 1, 41, 1, 0, 0, 4, 0),
    ]
