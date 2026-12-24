"""Draws the app icon: a small stacked bar chart in the agents' colors on a dark rounded tile.

Writes agent-cost.ico (16-256 px) and agent-cost.png (256 px) to assets/. Bar edges are snapped
to whole pixels at every size, so small icons stay sharp. Run: uv run python scripts/make_icon.py
"""

import argparse
from pathlib import Path
from typing import NamedTuple

from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / "assets"
SIZES = (16, 20, 24, 32, 40, 48, 64, 128, 256)
SCALE = 8  # draw this much larger, then shrink for smooth edges

TOP, BOTTOM = (42, 42, 46), (20, 20, 22)  # the tile's background fades from one to the other
CORNER = 0.22  # radius of the tile's corners, as a share of the icon size
RIM = (255, 255, 255, 34)

SEGMENTS = (("#e76624", 0.55), ("#e8e8e8", 0.33), ("#9887ef", 0.12))  # each bar, bottom to top
HEIGHTS = (0.34, 0.50, 0.40, 0.62)  # of the bars, as a share of the icon size


class Layout(NamedTuple):
    """Where the bars go, in whole pixels."""

    width: int
    gap: int
    left: int
    base: int
    heights: list[int]


def main() -> None:
    parser = argparse.ArgumentParser(description="Draw the app icon.")
    parser.add_argument("--out", type=Path, default=ASSETS, help="folder for the icon files")
    folder: Path = parser.parse_args().out
    folder.mkdir(parents=True, exist_ok=True)

    images = [draw_icon(size) for size in SIZES]
    largest = images[-1]
    largest.save(folder / "agent-cost.png")
    largest.save(
        folder / "agent-cost.ico",
        sizes=[(size, size) for size in SIZES],
        append_images=images[:-1],
    )


def draw_icon(size: int) -> Image.Image:
    icon = draw_tile(size)
    draw_bars(ImageDraw.Draw(icon), size)
    return icon.reduce(SCALE)


def draw_tile(size: int) -> Image.Image:
    big = size * SCALE
    background = Image.new("RGBA", (big, big))
    lines = ImageDraw.Draw(background)
    for y in range(big):
        down = y / (big - 1)
        color = [round(a + (b - a) * down) for a, b in zip(TOP, BOTTOM, strict=True)]
        lines.line([(0, y), (big, y)], fill=(color[0], color[1], color[2]))

    edge = [0, 0, big - 1, big - 1]
    shape = Image.new("L", (big, big))
    ImageDraw.Draw(shape).rounded_rectangle(edge, radius=CORNER * big, fill=255)
    tile = Image.new("RGBA", (big, big))
    tile.paste(background, mask=shape)

    if size >= 24:  # a faint rim keeps the tile visible on dark taskbars
        rim = Image.new("RGBA", (big, big))
        ImageDraw.Draw(rim).rounded_rectangle(edge, radius=CORNER * big, outline=RIM, width=SCALE)
        tile.alpha_composite(rim)
    return tile


def draw_bars(canvas: ImageDraw.ImageDraw, size: int) -> None:
    layout = plan_bars(size)
    radius = 0.015 * size * SCALE if size >= 64 else 0
    for number, height in enumerate(layout.heights):
        left = (layout.left + number * (layout.width + layout.gap)) * SCALE
        right = left + layout.width * SCALE - 1
        bottom = layout.base * SCALE
        parts = split_bar(height)
        for (color, _), part in zip(SEGMENTS, parts, strict=True):
            top = bottom - part * SCALE
            is_top = color == SEGMENTS[-1][0]
            canvas.rounded_rectangle(
                [left, top, right, bottom - 1],
                radius=radius if is_top else 0,
                fill=color,
                corners=(True, True, False, False),
            )
            bottom = top


def plan_bars(size: int) -> Layout:
    gap = max(1, round(0.055 * size))
    width = max(2, round((size * 0.68 - 3 * gap) / 4))
    return Layout(
        width=width,
        gap=gap,
        left=(size - (4 * width + 3 * gap)) // 2,
        base=round(0.80 * size),
        heights=[max(4, round(share * size)) for share in HEIGHTS],
    )


def split_bar(height: int) -> list[int]:
    """The height of each segment. Every one gets at least a pixel, taken from the lowest."""
    parts, share, below = [], 0.0, 0
    for _, part in SEGMENTS:
        share += part
        top = round(share * height)
        parts.append(top - below)
        below = top
    for number, part_height in enumerate(parts):
        if part_height < 1:
            parts[number] = 1
            parts[0] -= 1
    return parts


if __name__ == "__main__":
    main()
