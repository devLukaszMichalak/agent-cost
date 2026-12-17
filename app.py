"""Agent Cost: desktop window that scans agent logs on launch and shows API-equivalent cost."""
import ctypes
import os
import sys
import threading
import time
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import webview  # noqa: E402

import report  # noqa: E402
import scanner  # noqa: E402

T0 = time.time()

HERE = os.path.dirname(os.path.abspath(__file__))
UI = os.path.join(HERE, "ui", "index.html")
ICON = os.path.join(HERE, "assets", "agent-cost.ico")
# Own taskbar identity, so the window gets its own button and icon instead of grouping under
# Python. install.py puts the same ID on the shortcuts so a pinned icon matches the window.
APP_ID = "AgentCost.App"


class Api:
    def __init__(self):
        self._window = None
        self._status = {"scanning": False, "done": 0, "total": 0, "last": None, "error": None}

    def get_summary(self, days=None, provider=None, model=None, hourly=False, today=False):
        t = time.time()
        db = scanner.connect()
        try:
            return report.summary(db, days or None, provider or None, model or None, bool(hourly),
                                  bool(today))
        finally:
            db.close()
            print(f"summary days={days} hourly={bool(hourly)} today={bool(today)} "
                  f"{time.time() - t:.3f}s (t+{time.time() - T0:.2f}s)")

    def mark(self, what):
        print(f"ui {what} at t+{time.time() - T0:.2f}s")

    def get_status(self):
        return self._status

    def rescan(self):
        if not self._status["scanning"]:
            threading.Thread(target=self._scan, daemon=True).start()
        return True

    def _scan(self):
        st = self._status
        st.update(scanning=True, done=0, total=0, error=None)
        self._push()
        try:
            report.refresh_rates()
            db = scanner.connect()

            def progress(i, n):
                st.update(done=i, total=n)
                if i % 25 == 0:
                    self._push()

            res = scanner.scan(db, progress)
            db.close()
            st["last"] = {**res, "at": time.time()}
        except Exception as e:
            st["error"] = str(e)
            traceback.print_exc()
        st["scanning"] = False
        if self._window:
            self._window.evaluate_js("window.onScanDone && window.onScanDone()")

    def _push(self):
        if self._window:
            self._window.evaluate_js("window.onScanProgress && window.onScanProgress()")


def main():
    os.makedirs(scanner.DATA_DIR, exist_ok=True)
    sys.stdout = sys.stderr = open(os.path.join(scanner.DATA_DIR, "app.log"), "a", encoding="utf8",
                                   buffering=1)
    print(f"--- start {time.ctime()}")
    ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(APP_ID)
    api = Api()
    # The page's modified time in the URL makes WebView2 reload it after an edit instead of
    # serving its cached copy.
    url = f"{UI}?v={int(os.path.getmtime(UI))}"
    api._window = webview.create_window(
        "Agent Cost", url, js_api=api, width=1200, height=940, min_size=(900, 640),
        background_color="#121212")
    api._window.events.loaded += lambda: api.rescan()
    webview.start(gui="edgechromium", private_mode=False,
                  storage_path=os.path.join(scanner.DATA_DIR, "webview"), icon=ICON)


if __name__ == "__main__":
    main()
