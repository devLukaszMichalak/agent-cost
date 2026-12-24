"""Runs before any test: points the app at an empty folder, never at your real usage."""

import atexit
import os
import shutil
import tempfile

_empty = tempfile.mkdtemp(prefix="agent-cost-tests-")
atexit.register(shutil.rmtree, _empty, ignore_errors=True)
for name in ("LOCALAPPDATA", "APPDATA", "USERPROFILE"):
    os.environ[name] = _empty
