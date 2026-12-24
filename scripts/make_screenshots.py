"""Redraws the README screenshots from made-up sample data, never from your own usage.

Fills a temporary database, puts its summaries into the built page (run `npm run build`
first) and captures it with headless Edge. Run: python docs/make_screenshots.py [name ...]
"""

import concurrent.futures
import datetime as dt
import functools
import http.server
import json
import os
import random
import shutil
import subprocess
import sys
import tempfile
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
sys.path.insert(0, APP)

import report  # noqa: E402
import scanner  # noqa: E402

EDGE = os.path.join(
    os.environ["ProgramFiles(x86)"], "Microsoft", "Edge", "Application", "msedge.exe"
)

# provider, model, speed, calls on a busy day, days ago it was in use (from, to), average context and output
MODELS = [
    ("claude", "claude-opus-5-6", "standard", 130, (45, 0), 95_000, 1000),
    ("claude", "claude-opus-5-5", "standard", 120, (150, 40), 110_000, 850),
    ("claude", "claude-sonnet-5-6", "standard", 90, (120, 0), 70_000, 650),
    ("claude", "claude-haiku-5-5", "standard", 70, (150, 0), 35_000, 350),
    ("codex", "gpt-6.3-astra", "standard", 80, (60, 0), 80_000, 700),
    ("codex", "gpt-6.3-astra", "fast", 15, (30, 0), 80_000, 700),
    ("antigravity", "gemini-4-hydrogen", "standard", 60, (100, 0), 120_000, 1200),
    ("antigravity", "gemini-4-helium", "standard", 40, (20, 0), 60_000, 1450),
    ("cursor", "grok-4.7", "standard", 60, (40, 0), 50_000, 400),
]

PROJECTS = {
    "web-shop": 9,
    "mobile-app": 6,
    "billing-api": 5,
    "design-system": 3,
    "data-pipeline": 2,
    "docs-site": 1,
    "": 1,
}

# file name, tab, period (days, hourly), provider, chart type or 3D view, clicks after loading, size
SHOTS = [
    ("overview", "overview", (90, False), "", "bar", [], (1200, 1185)),
    ("models", "overview", (30, False), "claude", "bar", [], (1200, 395)),
    ("hourly", "overview", (7, True), "", "line", [], (1200, 420)),
    ("months", "overview", (0, False), "", "bar", ["#breakdownMode [data-m=month]"], (1200, 1035)),
    ("insights", "insights", (90, False), "", "bar", [], (1200, 1690)),
    ("3d-year", "3d", (90, False), "", "year", [], (1200, 680)),
    ("3d-week", "3d", (90, False), "", "week", [], (1200, 680)),
    ("3d-models", "3d", (0, False), "", "models", [], (1200, 700)),
    ("3d-map", "3d", (90, False), "", "map", [], (1200, 760)),
    ("3d-galaxy", "3d", (90, False), "", "galaxy", [], (1200, 760)),
]


def fill(db):
    rnd = random.Random(7)
    now = dt.datetime.now()
    rows = []
    days_off = {
        now.date() - dt.timedelta(days=d)
        for d in range(1, 160)
        if rnd.random() < (0.6 if (now.date() - dt.timedelta(days=d)).weekday() >= 5 else 0.05)
    }
    for provider, model, speed, calls, (oldest, newest), context, output in MODELS:
        for ago in range(oldest, newest - 1, -1):
            date = now.date() - dt.timedelta(days=ago)
            if date in days_off:
                continue
            busy = rnd.uniform(0.35, 1.2) * (0.12 if date.weekday() >= 5 else 1)
            for i in range(int(calls * busy)):
                if i % 45 == 0:  # a new session: 45 calls within about an hour
                    begin = dt.datetime.combine(date, dt.time(6)) + dt.timedelta(
                        hours=min(15, max(1, rnd.gauss(7, 3)))
                    )
                at = begin + dt.timedelta(minutes=rnd.uniform(0, 70))
                if at > now:
                    continue
                written = int(rnd.expovariate(1 / 6000)) if provider == "claude" else 0
                rows.append(
                    (
                        f"demo:{len(rows)}",
                        provider,
                        f"{model}:{ago}:{i // 45}",
                        int(at.timestamp() * 1000),
                        date.isoformat(),
                        model,
                        speed,
                        None,
                        int(rnd.expovariate(1 / 2500)),
                        int(context * rnd.uniform(0.3, 1.7)),
                        written,
                        0,
                        int(rnd.expovariate(1 / output)),
                        0,
                    )
                )
    db.executemany(scanner.UPSERT, rows)
    for session in sorted({(r[1], r[2]) for r in rows}):
        name = rnd.choices(list(PROJECTS), list(PROJECTS.values()))[0]
        db.execute(
            "INSERT INTO sessions VALUES (?,?,?)", (*session, name and rf"C:\Users\you\code\{name}")
        )
    db.commit()


def page(db, tab, args, provider, chart, clicks):
    """The built page with sample summaries in place of the app's API."""
    days, hourly = args
    data = {p: report.summary(db, days or None, p or None, None, hourly) for p in {"", provider}}
    clicks = ([f'.prov[data-p="{provider}"]'] if provider else []) + clicks
    saved = {
        "view": tab,
        "days": f"{days}h" if hourly else str(days),
        "chartType": chart,
        "scene": chart,
    }
    stub = f"""<script>
Object.assign(localStorage, {json.dumps(saved)});
const DATA = {json.dumps(data)}, INSIGHTS = {json.dumps(report.insights(db, days or None, hourly))};
window.pywebview = {{ api: {{ mark() {{}}, rescan() {{}}, get_summary: async (d, p) => DATA[p || ""], get_insights: async () => INSIGHTS,
  get_status: async () => ({{ scanning: false, last: {{ files: 0, records: 0, at: Date.now() / 1000 }} }}) }} }};
addEventListener("load", () => {json.dumps(clicks)}.forEach((c, i) =>
  setTimeout(() => document.querySelector(c).click(), 500 * (i + 1))));
</script>"""
    html = open(os.path.join(APP, "dist", "index.html"), encoding="utf8").read()
    return html.replace("<head>", "<head>" + stub, 1)


class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
    }

    def log_message(self, *args):
        pass


def capture(url, out, size, profile):
    for attempt in (1, 2):  # headless Edge sometimes hangs on start
        try:
            subprocess.run(
                [
                    EDGE,
                    "--headless=new",
                    "--use-angle=swiftshader",
                    "--enable-unsafe-swiftshader",
                    "--hide-scrollbars",
                    "--no-first-run",
                    "--lang=en-US",
                    f"--user-data-dir={profile}-{attempt}",
                    "--force-device-scale-factor=1.5",
                    f"--window-size={size[0]},{size[1]}",
                    "--virtual-time-budget=5000",
                    f"--screenshot={out}",
                    url,
                ],
                check=True,
                capture_output=True,
                timeout=25,
            )
            break
        except subprocess.TimeoutExpired:
            if attempt == 2:
                raise
    print("wrote", out, os.path.getsize(out) // 1024, "KB")


def main():
    report.rates()  # real prices, read before the data folder changes
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        scanner.DATA_DIR, scanner.DB_PATH = tmp, os.path.join(tmp, "usage.db")
        report.DATA_DIR = r"C:\Users\you\AppData\Local\AgentCost"  # shown in the page footer
        db = scanner.connect()
        fill(db)
        site = os.path.join(tmp, "site")
        shutil.copytree(os.path.join(APP, "dist"), site)
        server = http.server.ThreadingHTTPServer(
            ("127.0.0.1", 0), functools.partial(Quiet, directory=site)
        )
        threading.Thread(target=server.serve_forever, daemon=True).start()
        jobs = []
        for name, tab, args, provider, chart, clicks, size in SHOTS:
            if sys.argv[1:] and name not in sys.argv[1:]:
                continue
            with open(os.path.join(site, name + ".html"), "w", encoding="utf8") as fh:
                fh.write(page(db, tab, args, provider, chart, clicks))
            jobs.append(
                (
                    f"http://127.0.0.1:{server.server_port}/{name}.html",
                    os.path.join(HERE, name + ".png"),
                    size,
                    os.path.join(tmp, "edge-" + name),
                )
            )
        with concurrent.futures.ThreadPoolExecutor(3) as pool:
            list(pool.map(lambda job: capture(*job), jobs))
        server.shutdown()
        db.close()


if __name__ == "__main__":
    main()
