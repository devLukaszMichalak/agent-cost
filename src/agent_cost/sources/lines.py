"""Reads the JSON log files that agents append lines to.

Logs are mostly conversation text: of more than 1 GB only about a tenth is lines with token
counts. Searching the raw bytes for those lines, and parsing only them, is most of the speed.
"""

import json
from collections.abc import Iterable
from pathlib import Path
from typing import Any

import orjson
import zstandard


def read_new(path: Path, offset: int) -> tuple[bytes, int]:
    """The complete lines after `offset`, and where to continue next time.

    Compressed logs are always read whole.
    """
    if path.suffix == ".zst":
        with path.open("rb") as file:
            return zstandard.ZstdDecompressor().stream_reader(file).read(), 0
    with path.open("rb") as file:
        file.seek(offset)
        data = file.read()
    end = data.rfind(b"\n") + 1  # leave a half-written last line for next time
    return data[:end], offset + end


def find_lines(data: bytes, markers: Iterable[bytes]) -> list[bytes]:
    """The lines that contain any of the markers, in order."""
    found: dict[int, int] = {}  # where each line starts and ends
    for marker in markers:
        at = data.find(marker)
        while at >= 0:
            end = data.find(b"\n", at)
            end = len(data) if end < 0 else end
            found[data.rfind(b"\n", 0, at) + 1] = end
            at = data.find(marker, end)
    return [data[start:end] for start, end in sorted(found.items())]


def parse_object(line: bytes) -> dict[str, Any] | None:
    """The JSON object on a line, or None if there is none."""
    try:
        entry = orjson.loads(line)
    except orjson.JSONDecodeError:
        # orjson refuses half an emoji, which agents write when they cut a text short
        try:
            entry = json.loads(line)
        except ValueError:
            return None
    return entry if isinstance(entry, dict) else None
