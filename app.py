"""Starts Agent Cost from this folder, without installing the package. Shortcuts point here."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from agent_cost.window import main

if __name__ == "__main__":
    main()
