"""Where the app finds its own files, its data and the agents' folders."""

import os
from pathlib import Path

HOME = Path.home()
APP_DIR = Path(__file__).resolve().parents[2]  # the repository: src/agent_cost/paths.py -> two up
PAGE = APP_DIR / "dist" / "index.html"
ICON = APP_DIR / "assets" / "agent-cost.ico"

DATA_DIR = Path(os.environ.get("LOCALAPPDATA", HOME)) / "AgentCost"
DATABASE = DATA_DIR / "usage.db"
PRICES = DATA_DIR / "rates.json"
LOG = DATA_DIR / "app.log"
