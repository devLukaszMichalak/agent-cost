"""The desktop window."""

import ctypes
import logging
import os
import sys

import webview

from agent_cost.api import Api
from agent_cost.paths import DATA_DIR, ICON, LOG, PAGE

log = logging.getLogger(__name__)

# Own taskbar identity, so the window gets its own button and icon instead of grouping under
# Python. shortcuts.py puts the same id on the shortcuts, so a pinned icon matches the window.
APP_ID = "AgentCost.App"
BACKGROUND = "#121212"

NOT_BUILT = f"""<body style="background:{BACKGROUND};color:#eee;font:15px Segoe UI;padding:40px">
The page is not built yet. In the app folder run <code>npm install</code> and
<code>npm run build</code>, then reopen.</body>"""


def main() -> None:
    _start_log()
    ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(APP_ID)
    api = Api()
    url, html = _page()
    window = webview.create_window(
        "Agent Cost",
        url=url,
        html=html,
        js_api=api,
        width=1200,
        height=940,
        min_size=(900, 640),
        background_color=BACKGROUND,
    )
    if window is None:
        raise RuntimeError("the window could not be created")
    api._notify = lambda event: window.evaluate_js(f"window.{event}?.()")
    window.events.loaded += lambda: api.rescan()
    webview.start(
        gui="edgechromium",
        private_mode=False,
        storage_path=str(DATA_DIR / "webview"),
        icon=str(ICON),
    )


def _page() -> tuple[str | None, str]:
    """The address and fallback content of the window. While developing it shows Vite's server."""
    if dev_server := os.environ.get("AGENT_COST_DEV_URL"):
        return dev_server, ""
    if PAGE.is_file():
        # The modified time makes WebView2 load a rebuilt page instead of its cached copy.
        return f"{PAGE}?v={int(PAGE.stat().st_mtime)}", ""
    return None, NOT_BUILT


def _start_log() -> None:
    """Send messages and errors to the log file: pythonw.exe has no console to show them."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    sys.stdout = sys.stderr = LOG.open("a", encoding="utf8", buffering=1)
    logging.basicConfig(
        stream=sys.stderr,
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    log.info("start")
