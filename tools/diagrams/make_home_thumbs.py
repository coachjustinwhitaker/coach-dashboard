#!/usr/bin/env python3
"""Close-up copies for Home: diagrams/home/<name>.webp. The empty edge and the "about 10 x 10 yds" line are cut off, so the
players and arrows read at a small size. Run after adding or changing a diagram, with make_thumbs.py.
Needs Pillow and numpy. Run: python3 tools/diagrams/make_home_thumbs.py"""
import json, pathlib
import numpy as np
from PIL import Image, ImageDraw

root = pathlib.Path(__file__).resolve().parents[2]
out = root / 'diagrams' / 'home'
out.mkdir(exist_ok=True)
rows = json.loads((root / 'starter-activities.json').read_text())
used = {p.strip() for a in rows for p in (a.get('diagram') or '').split(';') if p.strip().startswith('diagrams/')}


def runs(line):
    """Stretches of True, as (start, end)."""
    edge = np.flatnonzero(np.diff(np.concatenate([[0], line.astype(np.int8), [0]])))
    return list(zip(edge[::2], edge[1::2]))


def close_up(img):
    img.thumbnail((1000, 1000), Image.LANCZOS)
    # The white outside the rounded corners becomes grass, so no white shows on Home's green tile.
    for at in ((0, 0), (img.width - 1, 0), (0, img.height - 1), (img.width - 1, img.height - 1)):
        if min(img.getpixel(at)) > 240:
            ImageDraw.floodfill(img, at, (210, 228, 212), thresh=60)
    a = np.asarray(img).astype(int)
    h, w = a.shape[:2]
    white = a.min(axis=2) > 246
    # The grass is the most common color once the white corners are out. Two shades of green both count as empty.
    flat = a[~white]
    grass = np.median(flat, axis=0)
    ink = (np.abs(a - grass).sum(axis=2) > 60) & ~white
    # A light line on grass is part of the field; white outside the rounded corner is not.
    pad = max(6, w // 60)
    ink[:pad] = ink[-pad:] = False
    ink[:, :pad] = ink[:, -pad:] = False
    rows_ = runs(ink.any(axis=1))
    # The size line: low, short, alone at the bottom.
    if len(rows_) > 1 and rows_[-1][1] - rows_[-1][0] < h * .05 and rows_[-1][0] - rows_[-2][1] > h * .02 and rows_[-1][0] > h * .7:
        ink[rows_[-1][0]:] = False
    ys, xs = np.flatnonzero(ink.any(axis=1)), np.flatnonzero(ink.any(axis=0))
    if not len(ys) or (ys[-1] - ys[0]) * (xs[-1] - xs[0]) < h * w * .2:
        return img
    m = int(max(h, w) * .025)
    box = (max(0, xs[0] - m), max(0, ys[0] - m), min(w, xs[-1] + m), min(h, ys[-1] + m))
    return img.crop(tuple(int(v) for v in box))


made = 0
for name in sorted(used):
    src = root / name
    to = out / (src.stem + '.webp')
    if not src.exists() or (to.exists() and to.stat().st_mtime >= src.stat().st_mtime):
        continue
    img = close_up(Image.open(src).convert('RGB'))
    img.thumbnail((420, 320), Image.LANCZOS)
    img.save(to, 'WEBP', quality=84, method=6)
    made += 1
print(f'{made} close-ups made, {len(list(out.iterdir()))} in all')
