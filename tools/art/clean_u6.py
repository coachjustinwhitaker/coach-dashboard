#!/usr/bin/env python3
"""One-time clean up of the U6 drawings (Dec 30): small fixes, and the same cream behind every one.
Run: python3 tools/art/clean_u6.py FOLDER_OF_ORIGINALS   -> tools/art/u6/<name>.webp, which make_art.py cuts to size."""
import pathlib, sys
from PIL import Image, ImageDraw, ImageFilter
SRC, OUT, CREAM = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent / 'u6', (253, 243, 230)

def even(i, bg):
    return Image.merge('RGB', [c.point(lambda v, k=CREAM[n] / bg[n]: min(255, round(v * k))) for n, c in enumerate(i.split())])

def no_teal(i, boxes, bg):  # the broom's long swooshes and dots
    for b in boxes:
        c = i.crop(b); r, g, bl = c.split()
        m = Image.new('L', c.size); m.putdata([255 if y - x > 25 and z - x > 25 and y > 100 else 0 for x, y, z in c.getdata()])
        c.paste(bg, (0, 0), m.filter(ImageFilter.MaxFilter(7))); i.paste(c, b[:2])

for f in sorted(SRC.glob('*.png')):
    i = Image.open(f)
    if i.mode == 'RGBA':
        a = i.getchannel('A').point(lambda v: 0 if v < 60 else v); o = Image.new('RGB', i.size, CREAM); o.paste(i.convert('RGB'), (0, 0), a); i = o
    i = i.convert('RGB'); bg = i.getpixel((12, 12)) if f.stem != 'bear-hunt' else i.getpixel((20, 1000))
    if f.stem == 'clean-your-room':
        no_teal(i, [(490, 185, 1255, 375), (170, 475, 295, 582), (950, 428, 990, 467), (1020, 738, 1118, 795), (585, 768, 1295, 885)], bg)
    if f.stem == 'copycats':
        d = ImageDraw.Draw(i); navy = i.getpixel((400, 600))
        d.polygon([(662, 218.5), (670, 225), (680, 231.5), (690, 239), (716, 222), (710, 194), (690, 194)], fill=bg)
        px = i.load()
        for x in range(575, 632):
            for y in range(238, 282):
                r, g, b = px[x, y]
                if r - b > 60 or (r - b > 8 and r < 225): px[x, y] = navy
    even(i, bg).save(OUT / (f.stem + '.webp'), quality=94, method=6)
