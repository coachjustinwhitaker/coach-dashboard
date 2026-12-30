#!/usr/bin/env python3
"""Draft U6 pictures waiting on Justin's markup (Dec 29). Same helpers as essentials_u6.py; nothing in the app uses them.
Run: python3 tools/diagrams/essentials_u6_drafts.py OUTDIR"""
import pathlib, sys
SRC = pathlib.Path(__file__).with_name('essentials_u6.py')
helpers, main = SRC.read_text().split("# Everyone starts on one line", 1)[0], SRC.read_text().split('class Quiet', 1)[1]
exec(helpers)
D.clear()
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
OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(exist_ok=True)
code = 'class Quiet' + main
code = code.replace("(ROOT / 'diagrams' / f'u6-{name}.png')", "(OUT / f'{name}.png')").replace("(pathlib.Path(__file__).parent / 'essentials_u6.json')", "(OUT / 'drafts.json')")
exec(code)
