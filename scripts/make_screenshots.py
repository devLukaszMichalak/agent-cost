"""Redraws the README screenshots from made-up data, never from your own usage.

Fills a temporary database, puts its numbers into the built page (run `npm run build` first) and
captures it with headless Edge. Run: uv run python scripts/make_screenshots.py [name ...]
"""

import argparse
import concurrent.futures
import datetime as dt
import functools
import http.server
import json
import os
import shutil
import subprocess
import tempfile
import threading
from collections.abc import Iterator
from contextlib import closing, contextmanager
from dataclasses import dataclass
from pathlib import Path
from sqlite3 import Connection

from sample_data import sample_usage

from agent_cost import store
from agent_cost.pricing import PriceTable
from agent_cost.reports.groups import History
from agent_cost.reports.insights import find_insights
from agent_cost.reports.period import Period
from agent_cost.reports.sessions import list_sessions
from agent_cost.reports.space import space_data
from agent_cost.reports.summary import summarize

ROOT = Path(__file__).resolve().parents[1]
EDGE = Path(os.environ["PROGRAMFILES(X86)"], "Microsoft/Edge/Application/msedge.exe")
DATA_FOLDER = r"C:\Users\you\AppData\Local\AgentCost"  # shown at the bottom of the page

AT_ONCE = 3  # browsers running at the same time
TIMEOUT = 25  # seconds; headless Edge sometimes hangs on start, so it gets a second try


@dataclass(frozen=True)
class Shot:
    name: str
    width: int
    height: int
    days: int = 90  # 0 means all time
    hourly: bool = False
    tab: str = "overview"
    scene: str = "year"  # view of the 3D tab
    chart: str = "bar"
    provider: str | None = None  # narrows the Overview to one agent
    clicks: tuple[str, ...] = ()  # CSS selectors, clicked in turn after loading


SHOTS = (
    Shot("overview", 1200, 1240),
    Shot("models", 1200, 395, days=30, provider="claude"),
    Shot("hourly", 1200, 420, days=7, hourly=True, chart="line"),
    Shot("months", 1200, 1090, days=0, clicks=('[data-value="month"]',)),
    Shot(
        "sessions",
        1200,
        1100,
        days=30,
        clicks=('[data-value="session"]', '[title="Sort by started"]'),
    ),
    Shot("insights", 1200, 1690, tab="insights"),
    *(
        Shot(f"3d-{name}", 1200, 760, tab="3d", scene=name)
        for name in (
            "thinking",
            "network",
            "mountains",
            "dna",
            "parallel",
            "cache",
            "evolution",
            "replay",
        )
    ),
    Shot("3d-year", 1200, 680, tab="3d", scene="year"),
    Shot("3d-week", 1200, 680, tab="3d", scene="week"),
    Shot("3d-models", 1200, 700, days=0, tab="3d", scene="models"),
    Shot("3d-map", 1200, 760, tab="3d", scene="map"),
    Shot("3d-galaxy", 1200, 760, tab="3d", scene="galaxy"),
)

# Stands in for the Python app. The functions match ui/src/api/client.ts.
FAKE_APP = """<script>
Object.assign(localStorage, %(settings)s);
const SUMMARIES = %(summaries)s, SESSIONS = %(sessions)s, INSIGHTS = %(insights)s;
window.pywebview = { api: {
  get_summary: async (days, provider) => SUMMARIES[provider ?? ""],
  get_sessions: async () => SESSIONS,
  get_space: async () => (%(space)s),
  get_insights: async () => INSIGHTS,
  get_status: async () => ({ scanning: false, done: 0, total: 0, error: null,
    last: { files: 0, records: 0, at: Date.now() / 1000 } }),
  rescan: async () => {},
  mark: async () => {},
} };
addEventListener("load", () => %(clicks)s.forEach((selector, i) =>
  setTimeout(() => document.querySelector(selector).click(), 500 * (i + 1))));
</script>"""


def main() -> None:
    args = _arguments()
    args.out.mkdir(parents=True, exist_ok=True)
    now = dt.datetime.now()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        temp = Path(folder)
        site = temp / "site"
        shutil.copytree(args.page, site)
        with closing(store.connect(temp / "usage.db")) as db:
            store.save(db, sample_usage(now))
            history = History.load(db, PriceTable.load())
            shots = [shot for shot in SHOTS if not args.names or shot.name in args.names]
            for shot in shots:
                page = build_page(site / "index.html", shot, db, history, now)
                (site / f"{shot.name}.html").write_text(page, encoding="utf8")
        with _serve(site) as address, concurrent.futures.ThreadPoolExecutor(AT_ONCE) as pool:
            jobs = [
                pool.submit(
                    capture, f"{address}/{shot.name}.html", shot, args.out, temp / shot.name
                )
                for shot in shots
            ]
            for job in concurrent.futures.as_completed(jobs):
                path = job.result()
                print("wrote", path, path.stat().st_size // 1024, "KB")


def build_page(built: Path, shot: Shot, db: Connection, history: History, now: dt.datetime) -> str:
    """The built page with made-up numbers in place of the app's."""
    period = Period.choose(shot.days, shot.hourly, today=False, now=now)
    summaries = {}
    for provider in {None, shot.provider}:
        summary = summarize(db, history, period, provider)
        summary["store"]["dataDir"] = DATA_FOLDER
        summaries[provider or ""] = summary
    clicks = [f'[data-provider="{shot.provider}"]'] if shot.provider else []
    settings = {
        "view": shot.tab,
        "days": f"{shot.days}h" if shot.hourly else str(shot.days),
        "chartType": shot.chart,
        "scene": shot.scene,
    }
    fake_app = FAKE_APP % {
        "settings": json.dumps(settings),
        "summaries": json.dumps(summaries),
        "sessions": json.dumps(list_sessions(db, history, period, shot.provider)),
        "space": json.dumps(space_data(db, history.prices, period)) if shot.tab == "3d" else "null",
        "insights": json.dumps(find_insights(db, history, period)),
        "clicks": json.dumps([*clicks, *shot.clicks]),
    }
    return built.read_text(encoding="utf8").replace("<head>", "<head>" + fake_app, 1)


def capture(url: str, shot: Shot, out: Path, profile: Path) -> Path:
    """Screenshot a page with headless Edge."""
    path = out / f"{shot.name}.png"
    command = [
        str(EDGE),
        "--headless=new",
        "--use-angle=swiftshader",  # draws 3D without a graphics card
        "--enable-unsafe-swiftshader",
        "--hide-scrollbars",
        "--no-first-run",
        "--lang=en-US",
        "--force-device-scale-factor=1.5",
        f"--window-size={shot.width},{shot.height}",
        "--virtual-time-budget=5000",
        f"--screenshot={path}",
    ]
    try:
        _run([*command, f"--user-data-dir={profile}-1", url])
    except subprocess.TimeoutExpired:
        _run([*command, f"--user-data-dir={profile}-2", url])
    return path


def _run(command: list[str]) -> None:
    # Without pipes: Edge's helper processes would keep them open after a hanging Edge is stopped.
    quiet = subprocess.DEVNULL
    subprocess.run(command, check=True, stdout=quiet, stderr=quiet, timeout=TIMEOUT)


def _arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Redraw the README screenshots.")
    names = [shot.name for shot in SHOTS]
    parser.add_argument("names", nargs="*", metavar="name", help=f"any of {', '.join(names)}")
    parser.add_argument("--out", type=Path, default=ROOT / "docs", help="folder for the pictures")
    parser.add_argument("--page", type=Path, default=ROOT / "dist", help="folder of the built page")
    args = parser.parse_args()
    if unknown := set(args.names) - set(names):
        parser.error(f"unknown screenshot: {', '.join(sorted(unknown))}")
    return args


class _Handler(http.server.SimpleHTTPRequestHandler):
    def guess_type(self, path: str | os.PathLike[str]) -> str:
        # Windows can have another type registered for .js, which the browser would refuse to run.
        return "text/javascript" if str(path).endswith(".js") else super().guess_type(path)

    def log_message(self, format: str, *args: object) -> None:
        pass


@contextmanager
def _serve(folder: Path) -> Iterator[str]:
    """Serves a folder on this computer only, and gives its address."""
    handler = functools.partial(_Handler, directory=str(folder))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        yield f"http://127.0.0.1:{server.server_port}"
        server.shutdown()


if __name__ == "__main__":
    main()
