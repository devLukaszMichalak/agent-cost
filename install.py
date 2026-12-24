"""Creates the Desktop and Start menu shortcuts: python install.py"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))

from agent_cost.shortcuts import main

if __name__ == "__main__":
    main()
