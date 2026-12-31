#!/usr/bin/env python3
"""Essentials U8 diagrams (Dec 30), drawn with the app's own drawing engine (draw/).
Run: python3 tools/diagrams/essentials_u8.py   Writes diagrams/u8-<name>.png and essentials_u8.json (the drawings, to open in the builder)."""
import base64, functools, http.server, json, pathlib, sys, threading
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/diagrams')); sys.dont_write_bytecode = True
import essentials_u6 as u
from essentials_u6 import make, them, coach, cone, ball, drib, run, shot, passed
u.D.clear()
P = lambda i, x, y, label=None: {'t': 'us', 'id': i, 'x': x, 'y': y, **({'label': label} if label else {})}
R = lambda i, x, y, label=None: {**them(i, x, y), **({'label': label} if label else {})}

items, lines = [], []
for i, x in enumerate((3, 9, 15)):
    items += [cone(x - 1.5, 7), cone(x + 1.5, 7), P(f'a{i}', x, 12), P(f'b{i}', x, 2), ball(x + .95, 12.3)]
    lines += [shot(f'a{i}', f'b{i}')]
make('ping-pong', 18, 14, items, lines, corners=False)

make('get-there-together', 12, 15, [P('p0', 4, 10.6), ball(4.75, 11), P('p1', 9.4, 8.2), R('r0', 4.4, 6), R('r1', 8, 3.4), ball(6, -1), ball(6, 16)],
     [passed('p0', 'p1'), drib('p1', [10.8, -.7], [11.6, 4]), run('p0', [1.4, 4.4], [1.2, 8])])

isl = lambda x, y, sx, sy: [cone(x + sx * 5, y), cone(x, y + sy * 5), cone(x + sx * 5, y + sy * 5)]
make('island-hopper', 24, 24, isl(0, 0, 1, 1) + isl(24, 0, -1, 1) + isl(0, 24, 1, -1) + isl(24, 24, -1, -1)
     + [P('p0', 1.8, 22), ball(3, 22.6), P('p1', 21.6, 2.6), ball(20.4, 3.2), P('p2', 8, 13), ball(9.2, 13.6), P('p3', 15, 15), ball(13.8, 15.6), P('p4', 2.4, 2.6), ball(3.6, 3.2), coach(13, 8.6)],
     [drib('p3', [20.6, 21.4], [15.4, 21]), drib('p2', [3.4, 17.6]), drib('p4', [18.4, 2], [11, 4.6]), run('c', [10.2, 5.2])])

u.D['island-hopper']['stages'][0]['d']['zones'] = [{'x': x, 'y': y, 'w': 5, 'h': 5, 'fill': 'neutral'} for x in (0, 19) for y in (0, 19)]
spots = ((3, 3), (9, 2.4), (14.6, 5), (3.4, 9.4), (9.4, 8.4), (13.6, 12))
make('open-spot', 17, 15, [{**cone(x, y)} for x, y in spots]
     + [P('p0', 3.4, 8.1), ball(4.4, 8.4), P('p1', 9, 1.1), P('p2', 13.6, 10.7)],
     [passed('p0', 'p1'), run('p0', [9.4, 7.4], [6.6, 9.2])], corners=False)

goal = lambda x, y: {'t': 'minigoal', 'x': x, 'y': y, **({'up': True} if y == 0 else {})}
make('just-play', 20, 25, [goal(10, 0), goal(10, 25), ball(10, -1.7), ball(10, 26.7), P('p0', 11.4, 16), ball(12.6, 16.6), P('p1', 4.4, 13), P('p2', 15.6, 19.8),
     R('r1', 11, 9.6), R('r2', 4.6, 6.4), R('r3', 16.4, 12)], [drib('p0', [7.4, 8.4], [7, 13.4])])
make('last-game', 25, 35, [cone(10.5, 0), cone(14.5, 0), cone(10.5, 35), cone(14.5, 35), ball(12.5, -2), ball(12.5, 37), P('g', 12.5, 32, 'GK'), R('h', 12.5, 3, 'GK'), P('p0', 14, 21.4), ball(15.4, 22.1), P('p1', 5.4, 18.4), P('p2', 19.8, 26),
     R('r1', 14, 13), R('r2', 5.8, 10), R('r3', 20.4, 16.6)], [drib('p0', [9.4, 11.6], [8.8, 18.6])])

W = lambda i, x, y, side=1: [P(i, x, y), ball(x + side * 1.05, y + .58)]   # a player with a ball
two = [goal(10, 0), goal(10, 25), ball(10, -1.7), ball(10, 26.7)]
make('beat-your-player', 20, 25, two + [P('p0', 10.4, 16.6), ball(11.6, 17.2), P('p1', 3.6, 14), P('p2', 16.6, 19.6), R('r1', 10.2, 11.4), R('r2', 4, 7.6), R('r3', 16.8, 13)],
     [drib('p0', [12.8, 5.4], [15, 11.4]), shot([12.6, 4.6], [10.6, .7])])
make('find-the-open-goal', 20, 25, [goal(4.5, 0), goal(15.5, 0), goal(4.5, 25), goal(15.5, 25), ball(4.5, -1.7), ball(15.5, 26.7), P('p0', 7.6, 15.6), ball(8.8, 16.2), P('p1', 15.6, 12.6), P('p2', 13.4, 20.4),
     R('r1', 6.4, 10.4), R('r2', 4.4, 4.6), R('r3', 10.6, 8.4)], [passed('p0', 'p1'), drib('p1', [16.2, 5.2], [18, 8.8]), shot([16.1, 4.4], [15.6, .7])])
make('protect-it', 20, 25, two + [P('p0', 8.8, 14.4), ball(7.7, 15.2), P('p1', 3.4, 18.6), P('p2', 15.8, 17.4), R('r1', 11.4, 12.2), R('r2', 5.2, 8), R('r3', 15.6, 7.6)],
     [passed('p0', 'p1'), run('p2', [12.6, 20.8])])
make('two-for-teamwork', 20, 25, two + [P('p0', 5.4, 15.4), ball(6.6, 16), P('p1', 14.6, 10.6), P('p2', 12.4, 20.4), R('r1', 7, 10.6), R('r2', 6, 4.8), R('r3', 16.8, 14.6)],
     [passed('p0', 'p1'), shot('p1', [10.6, .7]), run('p0', [3.6, 7.4], [2.6, 11.6])])
make('sharks-and-minnows', 25, 20, sum([W(f'p{i}', x, 18.2) for i, x in enumerate((3, 8, 13, 18, 22.4))], []) + [R('s1', 9, 9.4), R('s2', 17.4, 8.2)],
     [drib('p0', [4, 1.4]), drib('p2', [13, 1.4], [13.4, 9]), drib('p4', [21.6, 1.4], [23.6, 9]), run('s1', [6.4, 11.8]), run('s2', [20, 10.4])])
make('shadow-dribbling', 25, 20, W('a', 8.4, 6.4) + W('b', 4.6, 9.4) + W('c', 16.6, 12.2, -1) + W('d', 20.4, 15),
     [drib('a', [17.4, 4], [12.6, 2.6]), drib('b', [7, 7.7]), drib('c', [7.4, 15.6], [12.4, 11.6]), drib('d', [18, 13.4])])
gt = lambda x, y, v=False: [cone(x, y - 1), cone(x, y + 1)] if v else [cone(x - 1, y), cone(x + 1, y)]
make('gates-dribbling', 25, 20, gt(4.4, 4.2) + gt(12.6, 3.2, True) + gt(20.6, 4.6) + gt(8.4, 9.6, True) + gt(16.6, 9.4) + gt(4, 15.6, True) + gt(12.4, 15) + gt(21, 15.6, True)
     + W('p0', 4.4, 8.4) + W('p1', 16.4, 13.8) + W('p2', 9, 18) + W('p3', 22, 10.4), [drib('p0', [4.4, 2]), drib('p1', [16.6, 7]), drib('p3', [20.6, 2.6], [21.6, 7])])
col = lambda c, *at: [{**cone(x, y), 'color': c} for x, y in at]
make('color-tag', 25, 20, col('#1F4E9E', (4, 4), (17.6, 16.6), (12, 9)) + col('#F2B705', (21.4, 4.6), (7, 14.4), (13.4, 2.6)) + col('#D93A2B', (3.4, 10.4), (20.8, 11.4), (12.4, 17))
     + W('p0', 9, 6.2) + W('p1', 16.4, 7.4) + W('p2', 9.6, 12.4) + W('p3', 17.4, 13) + [coach(12.5, -1.5)],
     [drib('p0', [12.7, 3.6]), drib('p1', [20.4, 5]), drib('p2', [7.9, 13.8])])
tri = lambda x, y: [cone(x, y - 1.1), cone(x - 1.2, y + .8), cone(x + 1.2, y + .8)]
make('race-to-101', 25, 20, sum([tri(*t) for t in ((4.6, 4.6), (13, 3.8), (20.6, 6.6), (6, 13.4), (16.6, 14.6))], []) + W('p0', 3, 17.6) + W('p1', 9, 8) + W('p2', 22.2, 11.4, -1) + W('p3', 21.4, 17.6, -1) + W('p4', 16.8, 8.2) + W('p5', 10.6, 17.4) + W('p6', 13, 3.8) + [coach(12.6, 11)],
     [drib('p0', [6.8, 10.8], [4.8, 13]), drib('p1', [3.4, 3.2]), drib('p3', [16.2, 12.6])])
make('duck-tails', 20, 20, W('p0', 5, 6) + W('p1', 10.4, 8.6) + W('p2', 15.6, 5.2) + W('p3', 5.4, 15) + W('p4', 14, 14.4),
     [drib('p0', [8.6, 7.7]), drib('p1', [13.2, 11.2], [13.4, 8.6]), drib('p2', [17.6, 11.6], [18.6, 8]), drib('p3', [11.4, 16.2], [8.4, 18])])
make('knockout', 20, 20, W('p0', 6.4, 8) + W('p1', 11.4, 10.6) + W('p2', 15.6, 4.8) + W('p3', 4.6, 15.4) + W('p4', 15.4, 15.8, -1),
     [drib('p0', [9.4, 9.6]), passed([12.8, 11.4], [21.6, 12.4]), drib('p3', [10.8, 16.6], [7.6, 18.4]), drib('p2', [8.6, 3.2], [12.4, 2])])
def lanes(name, goals):
    it, li = [], []
    for k in range(3):
        x = 8 * k + 4
        it += [P(f'a{k}', x - .6, 9), ball(x + .5, 9.6), R(f'b{k}', x + .2, 4.4)] + ([cone(x - 1, 0), cone(x + 1, 0), cone(x - 1, 12), cone(x + 1, 12)] if goals else [])
        li += [drib(f'a{k}', [x + 2.6, 2.8 if goals else -.8], [x + 3.2, 6.6])] + ([shot([x + 2.5, 2.1], [x + .3, .3])] if goals else [])
    make(name, 24, 12, it + [cone(x, y) for x in (8, 16) for y in (0, 12)], li)
    u.D[name]['stages'][0]['d']['zones'] = [{'x': 8, 'y': 0, 'w': 8, 'h': 12, 'fill': 'dark'}]
lanes('get-to-the-line', False); lanes('get-to-the-line-goals', True)
side = lambda x, y, v: [cone(x, y - 1.6), cone(x, y + 1.6)] if v else [cone(x - 1.6, y), cone(x + 1.6, y)]
make('shooting-gallery', 20, 20, side(10, 0, 0) + side(10, 20, 0) + side(0, 10, 1) + side(20, 10, 1) + W('p0', 6, 13.6) + W('p1', 13.8, 5.4) + W('p2', 5.4, 5) + W('p3', 15, 15),
     [drib('p0', [9.4, 9.4]), shot([9.6, 8.6], [10, .8]), shot('p3', [19.3, 10.6]), shot('p2', [.8, 9.6])])
cg = lambda x, y, dx, dy: [cone(x, y + dy), cone(x + dx, y)]
make('goal-wrecker', 25, 20, cg(0, 0, 3.4, 3.4) + cg(25, 0, -3.4, 3.4) + cg(0, 20, 3.4, -3.4) + cg(25, 20, -3.4, -3.4) + W('p0', 6.5, 10) + W('p1', 15.5, 5.5) + W('p2', 17.5, 14.6) + W('p3', 8.6, 16.6) + [coach(11.8, 9.4), R('w', 20.4, 9.6)],
     [drib('p0', [1.2, 1.4], [2.6, 6.8]), drib('p1', [23.6, 1.3]), drib('p2', [23.7, 18.6]), run('w', [21.6, 14]), run('c', [13.4, 6.8])], corners=False)
make('partner-gates', 25, 20, gt(5, 5) + gt(13, 4, True) + gt(20.6, 6) + gt(5.4, 14.6, True) + gt(13, 11) + gt(20.6, 15)
     + [P('a', 13, 14.2), ball(14.05, 14.8), P('b', 13, 7.8), P('c', 20.6, 18), ball(21.65, 18.6), P('d', 20.6, 12), P('e', 2.4, 14.6), ball(3.4, 15.2), P('f', 8.6, 14.6)],
     [passed('a', 'b'), passed('c', 'd'), passed([4, 14.6], [7.2, 14.6]), run('b', [5, 7.4], [8.6, 5.6])])
make('two-against-one', 10, 12, [cone(3, 0), cone(7, 0), P('p0', 3, 9.8), ball(3.65, 10.1), P('p1', 7.8, 8), R('d', 4, 4.4)],
     [drib('p0', [3.6, 6.4]), passed([4, 6.2], [7.5, 5.2]), run('p1', [7.9, 5.2]), shot([7.7, 4.6], [6, .4])])
make('red-light-green-light', 25, 20, sum([W(f'p{i}', x, 18.2) for i, x in enumerate((3, 7.75, 12.5, 17.25, 22))], []) + [coach(12.5, -1.6)], [drib(f'p{i}', [x, 1.2]) for i, x in enumerate((3, 7.75, 12.5, 17.25, 22))])
make('dinosaur-tag', 9, 8, [cone(4.5, 1.6), cone(1.8, 6.2), cone(7.2, 6.2), P('p0', 6.9, 3.4), ball(7.4, 3.7), R('d', 3.3, 7.05), ball(3.8, 7.25)],
     [drib('d', [8.3, 5], [8.8, 8.2]), drib('p0', [1.8, 4.3], [4.2, -2.8])], corners=False)

tallc = lambda *at: [{**cone(x, y), 'tall': True} for x, y in at]
make('knock-down-the-castle', 25, 20, [cone(x, y) for x in (8, 17) for y in (5.5, 14.5)] + tallc((10.4, 8.4), (12.5, 7.8), (14.6, 8.4), (10.4, 12.4), (14.6, 12.4), (12.5, 13.2)) + [coach(12.5, 10)]
     + W('p0', 4.4, 3.6) + W('p1', 14, 2.4, -1) + W('p2', 4, 10.6) + W('p3', 21, 8.4, -1) + W('p4', 10, 17.4) + W('p5', 20.4, 16.4, -1),
     [shot([5.2, 10.2], [9.7, 8.6]), shot([19.7, 8.4], [15.5, 8.2]), shot([10.6, 16.3], [12.2, 13.6]), drib('p5', [20.4, 12])], corners=False)
u.D['knock-down-the-castle']['stages'][0]['d']['zones'] = [{'x': 8, 'y': 5.5, 'w': 9, 'h': 9, 'fill': 'neutral'}]

# Two rivers side by side: a group of 3 and a group of 4, each with a pirate who stays in the river.
make('river-crossing', 26, 14, [cone(x, y) for x in (4, 9, 17, 22) for y in (2, 12)]
     + [P('a0', 1.9, 9.8), ball(2.95, 10.38), P('a1', 11, 9.4), R('x', 6.5, 8.2), P('b0', 15, 3.6), ball(16.05, 4.18), P('b1', 15, 10.2), P('b2', 24, 4.4), R('y', 19.3, 4.4)],
     [run('a1', [11, 4]), passed([2.7, 8.4], [9.9, 3.2]), passed([15, 5.1], [15, 8.9]), run('b2', [24, 9.4])], corners=False)
u.D['river-crossing']['stages'][0]['d']['zones'] = [{'x': x, 'y': 2, 'w': 5, 'h': 10, 'fill': 'neutral'} for x in (4, 17)]

# Pairs in lanes: one hops out over the cones and dribbles back, one waits their turn.
it, li = [], []
for k in range(3):
    x = 6 * k + 3
    it += [cone(x - .8, y) for y in (4.6, 6.8, 9)] + [ball(x - .8, 1.4), P(f'a{k}', x - .8, 11.4), P(f'b{k}', x - .8, 13.9)]
    li += [run([x - .8, y], [x - .8, y - 1.9], [x - 2.4, y - .95]) for y in (10, 7.9, 5.7)] + [drib([x - .1, 1.6], [x + .8, 11.4], [x + 1.6, 6])]
make('ninja-course', 18, 15, it, li, corners=False)

make('tag-the-coach', 25, 20, [coach(12.5, 9.4)] + W('p0', 7, 13.4) + W('p1', 19, 6.4, -1) + W('p2', 11, 17) + W('p3', 20, 14.8, -1) + W('p4', 5, 5),
     [run('c', [12.5, 5.4]), passed([8.8, 13], [11.7, 10.4]), passed([17, 7.2], [13.7, 8.9]), drib('p3', [15.6, 11.4])])

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def colored(route):   # Color Tag needs cones in more than one color, and the castle needs tall ones; the app's own engine draws flat orange ones
    src = (ROOT / 'draw/diagram-engine.js').read_text().replace("case 'cone': return cone(x, y);", "case 'cone': return i.tall ? tall(x, y) : i.color ? cone(x, y).replaceAll(S.cone, i.color).replace(S.coneHole, '#192B45') : cone(x, y);")
    src = src.replace("  const cone = (x, y) =>", "  const tall = (x, y) => { const u = L.player / 19; return `<g transform=\"translate(${n(x)} ${n(y)}) scale(${n(u)})\"><path d=\"M-8,0 L-2.200,-22 H2.200 L8,0 Z\" fill=\"${S.cone}\"/><path d=\"M-3.200,-17.500 H3.200 L4.200,-13.500 H-4.200Z\" fill=\"#fff\"/><rect x=\"-9.500\" y=\"-1.200\" width=\"19\" height=\"3\" fill=\"${S.cone}\"/></g>`; };\n  const cone = (x, y) =>", 1)
    assert 'const tall' in src
    assert 'i.color' in src
    route.fulfill(body=src, content_type='text/javascript')

if __name__ == '__main__':
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        page = p.chromium.launch().new_page()
        page.route('**/draw/diagram-engine.js*', colored)
        page.goto(f'http://127.0.0.1:{server.server_port}/privacy.html')
        for name, doc in u.D.items():
            out = page.evaluate('''async d => { const { toPng } = await import('/draw/picture.js'), { check } = await import('/draw/diagram-engine.js');
              const b = new Uint8Array(await (await toPng(d)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
              return [btoa(s), check(d)]; }''', doc['stages'][0]['d'])
            (ROOT / 'diagrams' / f'u8-{name}.png').write_bytes(base64.b64decode(out[0]))
            if out[1]: print(name, out[1])
    (pathlib.Path(__file__).parent / 'essentials_u8.json').write_text(json.dumps(u.D, indent=1))
    print(len(u.D), 'drawn')
