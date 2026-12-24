"""Draws the app icon: a small stacked bar chart in the provider colors on a dark rounded tile.

Writes agent-cost.ico (16-256 px) and agent-cost.png (256 px) next to this file.
Bar edges are snapped to whole pixels at every size so small icons stay sharp.
Requires Pillow.
"""

import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
SS = 8  # supersampling factor
SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]

BG_TOP, BG_BOTTOM = (42, 42, 46), (20, 20, 22)
# stack segments bottom to top: claude, codex, antigravity, with their share of each bar
SEGMENTS = [("#e76624", 0.55), ("#e8e8e8", 0.33), ("#9887ef", 0.12)]
HEIGHTS = (0.34, 0.50, 0.40, 0.62)  # bar heights as a fraction of the icon size


def geometry(size):
    """Whole-pixel layout: (bar width, gap, left x, baseline y, bar heights)."""
    gap = max(1, round(0.055 * size))
    width = max(2, round((size * 0.68 - 3 * gap) / 4))
    left = (size - (4 * width + 3 * gap)) // 2
    base = round(0.80 * size)
    heights = [max(4, round(f * size)) for f in HEIGHTS]
    return width, gap, left, base, heights


def split(h):
    """Pixel heights of each stack segment, each at least 1 px."""
    out, acc = [], 0.0
    for _, share in SEGMENTS:
        acc += share
        out.append(round(acc * h))
    parts = [b - a for a, b in zip([0] + out, out)]
    for i, p in enumerate(parts):
        if p < 1:
            parts[i] = 1
            parts[0] -= 1
    return parts


def draw(size):
    big = size * SS
    tile = Image.new("RGBA", (big, big))
    g = ImageDraw.Draw(tile)
    for y in range(big):
        t = y / (big - 1)
        g.line(
            [(0, y), (big, y)],
            fill=tuple(round(a + (b - a) * t) for a, b in zip(BG_TOP, BG_BOTTOM)),
        )
    mask = Image.new("L", (big, big))
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, big - 1, big - 1], radius=0.22 * big, fill=255)
    img = Image.new("RGBA", (big, big))
    img.paste(tile, mask=mask)

    if size >= 24:  # faint rim so the tile stays visible on dark taskbars
        rim = Image.new("RGBA", (big, big))
        ImageDraw.Draw(rim).rounded_rectangle(
            [0, 0, big - 1, big - 1], radius=0.22 * big, outline=(255, 255, 255, 34), width=SS
        )
        img.alpha_composite(rim)
    d = ImageDraw.Draw(img)
    width, gap, left, base, heights = geometry(size)
    top_r = 0.015 * big if size >= 64 else 0
    for i, h in enumerate(heights):
        x0 = (left + i * (width + gap)) * SS
        x1 = x0 + width * SS - 1
        y = base * SS
        parts = split(h)
        for j, ((color, _), p) in enumerate(zip(SEGMENTS, parts)):
            box = [x0, y - p * SS, x1, y - 1]
            if j == len(parts) - 1 and top_r:
                d.rounded_rectangle(
                    box, radius=top_r, fill=color, corners=(True, True, False, False)
                )
            else:
                d.rectangle(box, fill=color)
            y -= p * SS
    return img.reduce(SS)


def main():
    images = [draw(s) for s in SIZES]
    images[-1].save(os.path.join(HERE, "agent-cost.png"))
    images[-1].save(
        os.path.join(HERE, "agent-cost.ico"),
        sizes=[(s, s) for s in SIZES],
        append_images=images[:-1],
    )


if __name__ == "__main__":
    main()
