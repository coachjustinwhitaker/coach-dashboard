#!/usr/bin/env python3
"""Last step for every diagram: Fieldwork colors, field-size players, rounded corners, 2400 px picture.
The drawing scripts still draw in their first colors; this turns their .svg into the finished picture, so there is one place to change the look.
Colors and sizes: claude/diagram-style-guide.md in the project. Needs rsvg-convert (librsvg2-bin), the Inter font, shapely and Pillow (pip).
Run: python3 tools/diagrams/restyle.py drawing.svg diagrams/new-name.png [--keep-size]"""
import json, pathlib, re, subprocess, sys
from PIL import Image, ImageChops
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points

NAVY, BLUE, RED, SHOT, YELLOW = '#192B45', '#1F4E9E', '#B54B35', '#D93A2B', '#F2B705'
COLORS = {'#2463C4': BLUE, '#2B3440': NAVY, '#313D5A': NAVY, '#1F2A33': NAVY, '#2C3E50': NAVY,
          '#E4F4DE': '#D1E4D4',   # playing area
          '#BFE3B4': '#A3C8AB',   # field with white lines
          '#C3E6B9': '#BAD6C0',   # zones inside a playing area
          '#FBEBB5': '#F0DDA6',   # neutrals' zone
          '#9BE08A': '#D1E4D4',   # marked patch on a field
          '#F2C230': YELLOW, '#E8731C': '#E8743B'}
GROW = 3.5 / 3                    # players on fields: 3 yards in the scripts, 3.5 finished
SMALL_GRID = 55                   # players already wider than this (on 1200 px) are the small-grid size: left alone

num = lambda tag, k: float(re.search(rf'\b{k}="(-?[\d.]+)"', tag)[1])
points = lambda tag: [tuple(map(float, p.split(','))) for p in re.search(r'points="([^"]+)"', tag)[1].split()]

def parts(svg):
    return re.findall(r'<text\b.*?</text>|<[^>]+>|[^<]+', svg, re.S)

def player(tag):
    """(x, y, half width) for a triangle, outline of one, opponent, keeper or coach; else None."""
    if tag.startswith('<polygon') and re.search(r'fill="(#2463C4|#F2B705)" stroke|stroke="#2463C4"', tag):
        p = points(tag); xs = [a for a, _ in p]; ys = [b for _, b in p]
        return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (max(xs) - min(xs)) / 2
    if re.match(r'<circle[^>]*fill="(#D93A2B|#F2C230)" stroke="#fff"', tag):
        return num(tag, 'cx'), num(tag, 'cy'), num(tag, 'r')
    if tag.startswith('<rect') and re.search(r'fill="#313D5A"', tag) and num(tag, 'width') == num(tag, 'height'):
        w = num(tag, 'width'); return num(tag, 'x') + w / 2, num(tag, 'y') + w / 2, w / 2
    return None

def nudges(els, near, k):
    """Small moves so players that were clear of each other, and of the lines, still are once they grow."""
    def shape(i, kk):
        x, y, h = near[i]
        g = Polygon(points(els[i])) if els[i].startswith('<polygon') else Point(x, y).buffer(h)
        return affinity.scale(g, kk, kk, origin=(x, y)).buffer(.75)
    ids = [i for i in near if 'stroke-dasharray' not in els[i]]
    before, now = {i: shape(i, 1) for i in ids}, {i: shape(i, k) for i in ids}
    lines = []
    for e in els:
        if e.startswith('<line') and re.search('#2B3440|#D93A2B', e) and 'linecap' not in e:
            lines.append(LineString([(num(e, 'x1'), num(e, 'y1')), (num(e, 'x2'), num(e, 'y2'))]))
        elif e.startswith('<polyline'): lines.append(LineString(points(e)))
        elif re.match(r'<polygon[^>]*fill="#(2B3440|D93A2B)"/', e): lines.append(Polygon(points(e)))
    pairs = [(a, b) for n, a in enumerate(ids) for b in ids[:n] if not before[a].intersects(before[b])]
    by = [(a, l) for a in ids for l in lines if not before[a].intersects(l)]
    move = {i: [0, 0] for i in ids}
    def shift(i, dx, dy):
        move[i][0] += dx; move[i][1] += dy
        now[i] = affinity.translate(now[i], dx, dy)
    for _ in range(60):
        still = True
        for a, b in pairs:
            if now[a].distance(now[b]) < .6:
                still = False
                (x, y), (u, v) = now[a].centroid.coords[0], now[b].centroid.coords[0]
                d = ((x - u) ** 2 + (y - v) ** 2) ** .5 or 1
                shift(a, (x - u) / d * .3, (y - v) / d * .3); shift(b, (u - x) / d * .3, (v - y) / d * .3)
        for a, l in by:
            if now[a].distance(l) < .6:
                still = False
                c = now[a].centroid; q = nearest_points(c, l)[1]
                d = c.distance(q) or 1
                shift(a, (c.x - q.x) / d * .3, (c.y - q.y) / d * .3)
        if still: break
    return move

def restyle(svg, grow=True):
    els = parts(svg)
    W = float(re.search(r'viewBox="0 0 ([\d.]+)', svg)[1])
    who = [(i, player(e)) for i, e in enumerate(els)]
    who = [(i, p) for i, p in who if p]
    tri = [p[2] for i, p in who if els[i].startswith('<polygon')] or [p[2] for _, p in who]
    k = GROW if grow and tri and max(tri) * 2 * 1200 / W < SMALL_GRID else 1
    near = {i: p for i, p in who}
    balls = [(i, num(e, 'cx'), num(e, 'cy')) for i, e in enumerate(els)
             if re.match(r'<circle[^>]*fill="#fff" stroke="#2B3440"', e) and not (i + 1 < len(els) and els[i + 1].startswith('<text'))]
    move = nudges(els, near, k) if k != 1 else {}
    out, skip = [], set()
    biggest = max((num(e, 'width') * num(e, 'height') for e in els if re.match(r'<rect[^>]*fill="#(E4F4DE|BFE3B4)"', e)), default=0)
    # Size and stage lines printed under the green: the app's header says them now.
    floor = max((num(e, 'y') + num(e, 'height') for e in els if re.match(r'<rect[^>]*fill="#(E4F4DE|BFE3B4)"', e)), default=1e9)
    for i, e in enumerate(els):
        if i in skip: continue
        if e.startswith('<text') and 'rotate' not in e and num(e, 'y') > floor + 4: continue
        if i in near:
            x, y, _ = near[i]
            if '#F2C230' in e:                                 # a neutral drawn as a circle: neutrals are triangles
                r = num(e, 'r')
                e = f'<polygon points="{x},{y-r*1.13} {x+r*1.07},{y+r*.8} {x-r*1.07},{y+r*.8}" fill="#F2B705" stroke="#fff" stroke-width="1.5"/>'
            e = e.replace('fill="#D93A2B"', f'fill="{RED}"')
            if 'fill="#F2B705"' in e: e = e.replace('stroke="#fff"', f'stroke="{NAVY}"')
            j = i + 1
            if j < len(els) and els[j].startswith('<text') and abs(num(els[j], 'x') - x) < 2 and abs(num(els[j], 'y') - y) < 14:
                e += els[j]; skip.add(j)
            mx, my = move.get(i, (0, 0))
            if k != 1: e = f'<g transform="translate({x+mx:.2f} {y+my:.2f}) scale({k:.4f}) translate({-x:.2f} {-y:.2f})">{e}</g>'
        elif k != 1 and any(i == b[0] for b in balls):
            x, y = num(e, 'cx'), num(e, 'cy')
            if not any(b[0] != i and abs(b[1] - x) + abs(b[2] - y) < 16 for b in balls):   # a ball pile stays as drawn
                own = [(((x - a) ** 2 + (y - b) ** 2) ** .5, a, b, h) for a, b, h in near.values()]
                d, a, b, h = min(own, default=(99, 0, 0, 0))
                if 0 < d < h + 9:                             # at a player's feet: step out as he grows
                    s = (h * (k - 1) + .4) / d; dx, dy = (x - a) * s, (y - b) * s
                else: dx = dy = 0
                e = f'<g transform="translate({x+dx:.2f} {y+dy:.2f}) scale({k:.4f}) translate({-x:.2f} {-y:.2f})">{e}</g>'
        elif biggest and re.match(r'<rect[^>]*fill="#(E4F4DE|BFE3B4)"', e) and num(e, 'width') * num(e, 'height') == biggest:
            e = re.sub(r' rx="[\d.]+"', '', e).replace('<rect', f'<rect rx="{num(e, "width")*.028:.1f}"', 1)
        out.append(e)
    svg = ''.join(out)
    for a, b in COLORS.items(): svg = svg.replace(a, b)
    return svg

def key_letters(svg):
    """What the drawing uses, for the Key in the app. Letters are explained in diagramcard.js."""
    els, found = parts(svg), set()
    for a, b in zip(els, els[1:]):
        if not re.match(r'<polygon[^>]*fill="#(2B3440|D93A2B)"/', b): continue        # an arrowhead: the line before it says which
        if '#D93A2B' in b: found.add('s')
        elif 'linecap="round"' in a: found.add('j')
        elif 'dasharray' in a: found.add('r')
        elif a.startswith('<polyline') and re.search(r'stroke-width="(2|1.8)"', a): found.add('d')
        else: found.add('p')
    for i, e in enumerate(els):
        said = els[i + 1] if i + 1 < len(els) and els[i + 1].startswith('<text') else ''
        if e.startswith('<polygon') and 'fill="#2463C4"' in e: found.add('u')
        if 'fill="#F2B705" stroke' in e or 'fill="#F2C230" stroke' in e: found.add('n')
        if re.match(r'<circle[^>]*fill="#D93A2B" stroke="#fff"', e): found.add('e')
        if re.search(r'stroke="#2463C4"[^>]*dasharray', e): found.add('z')
        if e.startswith('<rect') and said.endswith('>C</text>'): found.add('c')
        if e.startswith('<rect') and said.endswith('>S</text>'): found.add('v')
        if re.match(r'<circle[^>]*fill="#fff" stroke="#2B3440"', e) and not said: found.add('b')
        if '#6B7680' in e and not e.startswith('<text'): found.add('m')
    return ''.join(k for k in 'uencvbprjdszm' if k in found)

def save_key(name, letters):
    f = pathlib.Path(__file__).resolve().parents[2] / 'diagramkeys.js'
    keys = json.loads(f.read_text().split('=', 1)[1].rstrip().rstrip(';')) if f.exists() else {}
    keys[name] = letters
    f.write_text("'use strict';\n// Symbols in each diagram, for the Key (letters explained in diagramcard.js). Written by tools/diagrams/restyle.py.\nconst DIAGRAM_KEYS = "
                 + json.dumps(dict(sorted(keys.items())), indent=0) + ';\n')

def picture(svg_text, png, width=2400):
    """Draws it with no white margin, about 2400 px wide."""
    def draw(w):
        subprocess.run(['rsvg-convert', '-w', str(int(w)), '-b', 'white', '-o', str(png)], input=svg_text.encode(), check=True)
        img = Image.open(png).convert('RGB')
        return img.crop(ImageChops.difference(img, Image.new('RGB', img.size, 'white')).point(lambda v: 255 if v > 6 else 0).getbbox())
    first = draw(1200)
    img = draw(min(4000, 1200 * width / first.width))
    img.quantize(128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(png)

if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x != '--keep-size']
    drawing = open(a[0]).read()
    picture(restyle(drawing, '--keep-size' not in sys.argv), a[1])
    save_key(pathlib.Path(a[1]).stem, key_letters(drawing))
