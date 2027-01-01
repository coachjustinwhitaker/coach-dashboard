#!/usr/bin/env python3
"""Cuts the drawings in tools/art/u6 and u8 to the two sizes the app shows: big (top of the week, welcome, thank you)
and small (game cards), and copies the short films in tools/art/film with the picture each one ends on.
A changed drawing or film needs a new number in ESS_ART in essentials.js.
U6's cards have their own small drawings from the artist (u6/small), closer together so they fill the card.
Run: python3 tools/art/make_art.py"""
import pathlib, shutil, subprocess
from PIL import Image, ImageChops
HERE = pathlib.Path(__file__).parent; OUT = HERE.parent.parent / 'essentials/art'; CREAM = (253, 243, 230)
HANGS = {'bear-hunt', 'goal-wrecker', 'red-light-green-light', 'red-light-green-light-u8', 'river-crossing'}  # runs off the top edge
SPANS = {'river-crossing'}  # and off the bottom edge

for f in sorted(HERE.glob('u[68]/*.webp')):
    i = Image.open(f).convert('RGB')
    diff = ImageChops.difference(i, Image.new('RGB', i.size, CREAM)).convert('L').point(lambda v: 255 if v > 40 else 0)
    x0, y0, x1, y1 = diff.getbbox(); hangs, spans = f.stem in HANGS, f.stem in SPANS
    if hangs: y0 = 0
    if spans: y1 = i.height
    c = i.crop((x0, y0, x1, y1))
    for size, (W, H), pad in (('big', (900, 562), 28), ('small', (264, 198), 9)):
        own = f.parent / 'small' / f.name
        if size == 'small' and own.is_file():
            shutil.copyfile(own, OUT / f'{f.stem}-small.webp'); continue
        r = min((W - 2 * pad) / c.width, (H - (0 if spans else pad if hangs else 2 * pad)) / c.height)
        t = c.resize((round(c.width * r), round(c.height * r)), Image.LANCZOS)
        x, y = (W - t.width) // 2, (H - t.height) // 2 if spans or not hangs else 0
        o = Image.new('RGB', (W, H), CREAM)
        if spans:  # its lines carry on to the edges
            o.paste(t.crop((0, 2, t.width, 3)).resize((t.width, y + 2)), (x, 0))
            o.paste(t.crop((0, t.height - 3, t.width, t.height - 2)).resize((t.width, H - y - t.height + 2)), (x, y + t.height - 2))
        o.paste(t, (x, y))
        o.save(OUT / f'{f.stem}-{size}.webp', quality=84 if size == 'big' else 88, method=6)

for f in sorted(HERE.glob('film/*.mp4')):
    shutil.copyfile(f, OUT / f.name)
    shot = OUT / (f.stem + '-end.png')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-sseof', '-0.08', '-i', str(f), '-update', '1', '-frames:v', '1', str(shot)], check=True)
    Image.open(shot).convert('RGB').resize((900, 600), Image.LANCZOS).save(OUT / f'{f.stem}-end.webp', quality=86, method=6); shot.unlink()
