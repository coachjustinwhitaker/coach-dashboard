#!/usr/bin/env python3
"""Cuts the drawings in tools/art/u6 to the two sizes the app shows: big (top of the week, welcome, thank you)
and small (game cards). A changed drawing needs a new number in ESS_ART in essentials.js.
Run: python3 tools/art/make_art.py"""
import pathlib
from PIL import Image, ImageChops
HERE = pathlib.Path(__file__).parent; OUT = HERE.parent.parent / 'essentials/art'; CREAM = (253, 243, 230)
HANGS = {'bear-hunt', 'goal-wrecker', 'red-light-green-light'}  # runs off the top edge

for f in sorted((HERE / 'u6').glob('*.webp')):
    i = Image.open(f).convert('RGB')
    diff = ImageChops.difference(i, Image.new('RGB', i.size, CREAM)).convert('L').point(lambda v: 255 if v > 40 else 0)
    x0, y0, x1, y1 = diff.getbbox(); hangs = f.stem in HANGS
    if hangs: y0 = 0
    c = i.crop((x0, y0, x1, y1))
    for size, (W, H), pad in (('big', (900, 562), 28), ('small', (264, 198), 9)):
        r = min((W - 2 * pad) / c.width, (H - (pad if hangs else 2 * pad)) / c.height)
        t = c.resize((round(c.width * r), round(c.height * r)), Image.LANCZOS)
        o = Image.new('RGB', (W, H), CREAM); o.paste(t, ((W - t.width) // 2, 0 if hangs else (H - t.height) // 2))
        o.save(OUT / f'{f.stem}-{size}.webp', quality=84 if size == 'big' else 88, method=6)
