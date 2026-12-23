"""Redraws the README screenshots from made-up sample data, never from your own usage.

Fills a temporary database, puts its summaries into the built page (run `npm run build`
first) and captures it with headless Edge. Run: python docs/make_screenshots.py
"""
import datetime as dt
import glob
import json
import os
import random
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
sys.path.insert(0, APP)

import report  # noqa: E402
import scanner  # noqa: E402

EDGE = os.path.join(os.environ["ProgramFiles(x86)"], "Microsoft", "Edge", "Application", "msedge.exe")

# provider, model, speed, calls on a busy day, days ago it was in use (from, to)
MODELS = [
    ("claude", "claude-opus-5-6", "standard", 130, (45, 0)),
    ("claude", "claude-opus-5-5", "standard", 120, (150, 40)),
    ("claude", "claude-sonnet-5-6", "standard", 90, (120, 0)),
    ("claude", "claude-haiku-5-5", "standard", 70, (150, 0)),
    ("codex", "gpt-6.3-astra", "standard", 80, (60, 0)),
    ("codex", "gpt-6.3-astra", "fast", 15, (30, 0)),
    ("antigravity", "gemini-4-hydrogen", "standard", 60, (100, 0)),
    ("antigravity", "gemini-4-helium", "standard", 40, (20, 0)),
    ("cursor", "grok-4.7", "standard", 60, (40, 0)),
]

# file name, get_summary arguments (days, hourly), provider, chart type, clicks after loading, size
SHOTS = [
    ("overview", (90, False), "", "bar", [], (1200, 1185)),
    ("models", (30, False), "claude", "bar", [], (1200, 395)),
    ("hourly", (7, True), "", "line", [], (1200, 420)),
    ("months", (0, False), "", "bar", ["#breakdownMode [data-m=month]"], (1200, 1035)),
]


def fill(db):
    rnd = random.Random(7)
    now = dt.datetime.now()
    rows = []
    for provider, model, speed, calls, (oldest, newest) in MODELS:
        for ago in range(oldest, newest - 1, -1):
            date = now.date() - dt.timedelta(days=ago)
            busy = rnd.uniform(0.35, 1.2) * (0.12 if date.weekday() >= 5 else 1)
            for i in range(int(calls * busy)):
                hour = min(23, max(6, int(rnd.gauss(13.5, 3))))
                at = dt.datetime.combine(date, dt.time(hour, rnd.randrange(60), rnd.randrange(60)))
                if at > now:
                    continue
                written = int(rnd.expovariate(1 / 6000)) if provider == "claude" else 0
                rows.append((f"demo:{len(rows)}", provider, f"{model}:{ago}:{i // 45}", int(at.timestamp() * 1000),
                             date.isoformat(), model, speed, None, int(rnd.expovariate(1 / 2500)),
                             int(rnd.uniform(20_000, 150_000)), written, 0, int(rnd.expovariate(1 / 900)), 0))
    db.executemany(scanner.UPSERT, rows)
    db.commit()


def page(db, args, provider, chart, clicks):
    days, hourly = args
    data = {p: report.summary(db, days or None, p or None, None, hourly) for p in {"", provider}}
    html = open(os.path.join(APP, "dist", "index.html"), encoding="utf8").read()
    js = open(glob.glob(os.path.join(APP, "dist", "assets", "*.js"))[0], encoding="utf8").read()
    clicks = ([f'.prov[data-p="{provider}"]'] if provider else []) + clicks
    stub = f"""<script>
localStorage.days = {json.dumps(f"{days}h" if hourly else str(days))}; localStorage.chartType = {json.dumps(chart)};
const DATA = {json.dumps(data)};
window.pywebview = {{ api: {{ mark() {{}}, rescan() {{}}, get_summary: async (d, p) => DATA[p || ""],
  get_status: async () => ({{ scanning: false, last: {{ files: 0, records: 0, at: Date.now() / 1000 }} }}) }} }};
addEventListener("load", () => {json.dumps(clicks)}.forEach((c, i) =>
  setTimeout(() => document.querySelector(c).click(), 500 * (i + 1))));
</script>"""
    html = re.sub(r'<script type="module"[^>]*></script>', "", html)
    return html.replace("<head>", "<head>" + stub, 1).replace("</body>", f'<script type="module">{js}</script></body>')


def main():
    report.rates()  # real prices, read before the data folder changes
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        scanner.DATA_DIR, scanner.DB_PATH = tmp, os.path.join(tmp, "usage.db")
        report.DATA_DIR = r"C:\Users\you\AppData\Local\AgentCost"  # shown in the page footer
        db = scanner.connect()
        fill(db)
        for name, args, provider, chart, clicks, (w, h) in SHOTS:
            src, out = os.path.join(tmp, name + ".html"), os.path.join(HERE, name + ".png")
            with open(src, "w", encoding="utf8") as fh:
                fh.write(page(db, args, provider, chart, clicks))
            subprocess.run([EDGE, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--lang=en-US",
                            f"--user-data-dir={os.path.join(tmp, 'edge')}", "--force-device-scale-factor=1.5",
                            f"--window-size={w},{h}", "--virtual-time-budget=5000",
                            f"--screenshot={out}", "file:///" + src.replace("\\", "/")],
                           check=True, capture_output=True, timeout=60)
            print("wrote", out, os.path.getsize(out) // 1024, "KB")
        db.close()


if __name__ == "__main__":
    main()
