#!/usr/bin/env python3
"""Essentials U6 diagrams (Dec 29), drawn with the app's own drawing engine (draw/).
Run: python3 tools/diagrams/essentials_u6.py   Writes diagrams/<name>.png and essentials_u6.json (the drawings, to open in the builder)."""
import base64, functools, http.server, json, math, pathlib, threading
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
D = {}

def make(name, w, l, items, lines, corners=True):
    corner = [{'t': 'cone', 'x': x, 'y': y} for x in (0, w) for y in (0, l)] if corners else []
    D[name] = {'name': name, 'setup': False, 'stages': [{'name': '', 'kind': 'progression', 'd': {'view': {'kind': 'grid', 'width': w, 'length': l}, 'items': corner + items, 'lines': lines}}]}

def us(*at, ball=True):   # players with a ball at their feet, named p0, p1...
    out = []
    for i, (x, y, *side) in enumerate(at):
        s = side[0] if side else 1
        out += [{'t': 'us', 'id': f'p{i}', 'x': x, 'y': y}] + ([{'t': 'ball', 'x': x + s * U, 'y': y + U * .55}] if ball else [])
    return out
them = lambda i, x, y: {'t': 'them', 'id': i, 'x': x, 'y': y}
coach = lambda x, y: {'t': 'coach', 'id': 'c', 'x': x, 'y': y}
cone = lambda x, y: {'t': 'cone', 'x': x, 'y': y}
drib = lambda a, b, bend=None: {'t': 'dribble', 'from': a, 'to': b, **({'bend': bend} if bend else {})}
run = lambda a, b, bend=None: {'t': 'run', 'from': a, 'to': b, **({'bend': bend} if bend else {})}
shot = lambda a, b: {'t': 'shot', 'from': a, 'to': b}
U = 1.05
# Everyone starts on one line and dribbles to the other side (Justin, Dec 29).
start = (3, 7.75, 12.5, 17.25, 22)
make('red-light-green-light', 25, 20, us(*[(x, 18.2) for x in start]) + [coach(12.5, -1.6)],
     [drib(f'p{i}', [x, 1.2]) for i, x in enumerate(start)])
# The opening free play and the closing small game share this picture.
U = .75
make('small-game', 15, 20, [{'t': 'minigoal', 'x': 7.5, 'y': 0, 'up': True}, {'t': 'minigoal', 'x': 7.5, 'y': 20}]
     + us((8.6, 12.4))
     + [{'t': 'us', 'id': 'q1', 'x': 3.2, 'y': 10.2}, {'t': 'us', 'id': 'q2', 'x': 11.6, 'y': 15.8}]
     + [them('r1', 8.2, 7.4), them('r2', 3.6, 5.2), them('r3', 12.2, 9.6)],
     [drib('p0', [5.4, 6.4], [5.2, 10.4])])
U = 1.05
tri3 = lambda x, y: [cone(x, y - 1.1), cone(x - 1.2, y + .8), cone(x + 1.2, y + .8)]
make('101-dalmatians', 25, 20, sum([tri3(*t) for t in ((4.5, 4.5), (12.5, 3.6), (20.5, 5), (6.5, 12), (18.5, 12.5), (12.5, 16.6))], []) + us((3, 17), (9.5, 7.6), (22.2, 9.2, -1), (21, 17.4, -1), (16.6, 7.2), (8.4, 17.6)) + [coach(13, 10.2)],
     [drib('p0', [7.4, 10.4]), drib('p1', [3.4, 3.4]), drib('p3', [17.3, 11])])
make('sharks-and-minnows', 25, 20, us((3, 18.2), (8, 18.2), (12.8, 18.2), (17.4, 18.2), (22, 18.2)) + [coach(12.5, 9.5)],
     [drib('p0', [4, 1.6]), drib('p1', [9, 1.6], [3.5, 9]), drib('p3', [16.6, 1.6], [22.5, 9])])
make('octopus', 25, 20, us((5, 5), (9, 15), (18.6, 6, -1), (19, 15.5), (4, 12)) + [coach(12.5, 9.6)],
     [drib('p0', [10, 2]), drib('p1', [3, 17.6]), drib('p2', [22.6, 11]), run('c', 'p2')])
gate = lambda x, y, dx, dy: [cone(x, y + dy), cone(x + dx, y)]
make('wreck-it-ralph', 25, 20, gate(0, 0, 3.4, 3.4) + gate(25, 0, -3.4, 3.4) + gate(0, 20, 3.4, -3.4) + gate(25, 20, -3.4, -3.4) + us((6.5, 11), (15.5, 5.5), (17.5, 15), (9, 16.6)) + [coach(12.3, 9.8)],
     [drib('p0', [1.2, 1.4], [2.6, 7.4]), drib('p1', [23.6, 1.3]), drib('p2', [23.7, 18.6]), run('c', [14.6, 7.6])], corners=False)  # each pair of cones is a goal and marks the corner
make('dinosaur-tag', 9, 8, [cone(4.5, 1.6), cone(1.8, 6.2), cone(7.2, 6.2), {'t': 'us', 'id': 'p0', 'x': 6.9, 'y': 3.4}, {'t': 'ball', 'x': 7.4, 'y': 3.7}, them('d', 3.3, 7.05), {'t': 'ball', 'x': 3.8, 'y': 7.25}],
     [drib('d', [8.3, 5], [8.8, 8.2]), drib('p0', [1.8, 4.3], [4.2, -2.8])], corners=False)
make('kangaroo-jacks', 20, 15, us((3, 13.6), (7.6, 13.6), (12.6, 13.6), (17, 13.6)) + [them('k1', 6.6, 7.4), them('k2', 13.6, 6.6)],
     [drib('p0', [3, 1.4]), drib('p2', [10, 1.4], [9.4, 8.6]), run('k2', [17, 8.2])])
side = lambda x, y, v: [cone(x, y - 1.6), cone(x, y + 1.6)] if v else [cone(x - 1.6, y), cone(x + 1.6, y)]
make('shooting-gallery', 20, 20, side(10, 0, 0) + side(10, 20, 0) + side(0, 10, 1) + side(20, 10, 1) + us((6, 13.6), (13.8, 5.4), (5.4, 5), (15, 15)),
     [drib('p0', [9.4, 9.4]), shot([9.6, 8.6], [10, .8]), shot('p3', [19.3, 10.6]), shot('p2', [.8, 9.6])])
U = .8
make('mosquitoes', 15, 15, us((3, 11.6), (11.6, 12.4), (4, 3.4)) + [them('a', 9.6, 5), them('b', 5.6, 7.6), them('e', 12.4, 7.4)],
     [drib('p0', [7.8, 9.6], [6, 12]), shot([8.1, 9], [9.3, 6.4]), run('a', [12.4, 3.4]), run('b', [3.2, 6.2]), run('e', [12.9, 10.4])])
ring = [(6 + 4.6 * math.sin(i * math.pi / 4), 6 - 4.6 * math.cos(i * math.pi / 4)) for i in range(8)]
inn = lambda i, r=3.5: (6 + r * math.sin(i * math.pi / 4), 6 - r * math.cos(i * math.pi / 4))
bunny = []
U = .55
for i in range(8):
    x, y = ring[i]; bunny += [{'t': 'us', 'id': f'b{i}', 'x': x, 'y': y}, {'t': 'ball', 'x': x + U, 'y': y + U * .55}]
make('bunny-trail', 12, 12, [cone(6 + 5.6 * math.sin(i * math.pi / 4), 6 - 5.6 * math.cos(i * math.pi / 4)) for i in range(8)] + bunny,
     [drib(f'b{i}', f'b{(i + 1) % 8}') for i in range(8)], corners=False)
U = 1.0
make('snake', 20, 20, [them('h', 10.4, 9), them('s1', 8.4, 10.4), them('s2', 6.4, 11.8)] + us((15, 7), (4, 5), (14.6, 15.6), (6.6, 16.6)),
     [run('h', [13.2, 7.6]), drib('p0', [17.6, 2.6]), drib('p2', [17.6, 11.6]), drib('p3', [2.4, 14.6])])

# Five more games (Justin, Dec 29).
ball = lambda x, y: {'t': 'ball', 'x': x, 'y': y}
passed = lambda a, b: {'t': 'pass', 'from': a, 'to': b}
U = .85
make('feed-the-monster', 20, 15, [cone(7, 0), cone(13, 0)] + us((3, 12.6), (8, 11.6), (13, 13, 1), (17, 11.4, -1)) + [coach(10, -1.5)],
     [drib('p0', [4.4, 7.6]), drib('p1', [8.6, 5.6]), shot([8.9, 4.7], [9.7, .5]), drib('p3', [15.2, 6.4])])
make('clean-your-room', 16, 20, [cone(x, 10) for x in (4, 8, 12)] + [cone(0, 10), cone(16, 10)] + us((3, 15.4), (8.2, 13.4), (13, 16.4))
     + [them('r0', 3.4, 4.4), ball(4.25, 4.9), them('r1', 8.4, 6.4), them('r2', 12.8, 3.6), ball(13.65, 4.1), ball(6.4, 2.2), ball(10.4, 18)],
     [passed('p0', [5.4, 7.4]), passed('p1', [10.6, 4.4]), passed('r0', [1.6, 12.4]), passed('r2', [14.2, 12.8])])
make('duck-parade', 25, 20, us((11.6, 7.4, -1), (8.2, 9.8, -1), (5.6, 13), (4.6, 16.8)) + [coach(15.4, 5.8), ball(16.7, 6.5)],
     [drib('c', [20.6, 14.4], [25.4, 5])])
make('copycats', 20, 17, us((3, 10), (9, 10), (15, 10), (5.4, 15.2), (12, 15.2)) + [coach(9, 3.6), ball(10.1, 4.1)],
     [drib(k, [x + 2.6, y - 3]) for k, x, y in (('c', 9, 3.6), ('p0', 3, 10), ('p1', 9, 10), ('p2', 15, 10), ('p3', 5.4, 15.2), ('p4', 12, 15.2))])
make('bear-hunt', 20, 20, [cone(8, 0), cone(12, 0)] + [cone(x, y) for x, y in ((4, 6.4), (8, 7.6), (12, 6.2), (15.6, 8.4), (5.6, 10), (11.4, 10.6))]
     + us((3, 18.4), (7.4, 18.4), (12, 18.4), (16.4, 18.4)) + [coach(13.6, 14)],
     [drib('p1', [9.8, 1.6], [10.6, 9]), drib([11.4, 1.8], [18.4, 17], [20, 6])])


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

if __name__ == '__main__':
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        page = p.chromium.launch().new_page()
        page.goto(f'http://127.0.0.1:{server.server_port}/privacy.html')
        for name, doc in D.items():
            out = page.evaluate('''async d => { const { toPng } = await import('/draw/picture.js'), { check } = await import('/draw/diagram-engine.js');
              const b = new Uint8Array(await (await toPng(d)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
              return [btoa(s), check(d)]; }''', doc['stages'][0]['d'])
            (ROOT / 'diagrams' / f'u6-{name}.png').write_bytes(base64.b64decode(out[0]))
            if out[1]: print(name, out[1])
    (pathlib.Path(__file__).parent / 'essentials_u6.json').write_text(json.dumps(D, indent=1))
    print(len(D), 'drawn')
