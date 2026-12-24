"""Reads log files that agents append lines to."""

from pathlib import Path

import zstandard


def read_lines(path: Path, offset: int) -> tuple[list[bytes], int]:
    """The complete lines after `offset`, and where to continue next time.

    Compressed logs are always read whole.
    """
    if path.suffix == ".zst":
        with path.open("rb") as file:
            data = zstandard.ZstdDecompressor().stream_reader(file).read()
        return data.split(b"\n"), 0
    with path.open("rb") as file:
        file.seek(offset)
        data = file.read()
    end = data.rfind(b"\n") + 1  # leave a half-written last line for next time
    return data[:end].split(b"\n"), offset + end
