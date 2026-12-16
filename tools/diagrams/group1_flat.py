# Diagram batch, Dec 16: 3v3 + 2 Wide Jokers + GK (V=jokers), Two Pugg SSG (V=twopugg), 5v5 First-Time Finish (V=ftf).
# Borrows the house-style symbols from back_to_back_goals_flat.py (its helper part only, nothing written).
import os, sys, types, math
HERE = os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)

# Load the helpers without letting the borrowed script write its own sample files.
src = open(os.path.join(HERE, 'back_to_back_goals_flat.py')).read().split('\nk=10.0;')[0]
class _Null:
    def __getattr__(self, n): return self
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def __call__(self, *a, **k): return self
fake = types.ModuleType('playwright.sync_api'); fake.sync_playwright = lambda: _Null()
real = sys.modules.get('playwright.sync_api')
sys.modules['playwright.sync_api'] = fake
_open = open
def quiet_open(f, mode='r', *a, **k): return _Null() if 'w' in mode else _open(f, mode, *a, **k)
ns = {'__file__': os.path.join(HERE, 'back_to_back_goals_flat.py'), 'open': quiet_open}
exec(src, ns)
if real: sys.modules['playwright.sync_api'] = real
else: del sys.modules['playwright.sync_api']
globals().update({k: v for k, v in ns.items() if not k.startswith('__') and k != 'open'})
open = _open

def set_size(k, cap_px, canvas_w):
    """Players 3 yards across at this scale, never more than cap_px on the 1200 px image."""
    global SC
    SC = min(3.0 * k, cap_px / (1200 / canvas_w)) / 30
def tri(x, y, t='', col=BLUE, tc='#fff'):
    a, b = 18 * SC, 14 * SC
    return (f'<polygon points="{x},{y-a} {x+b+2},{y+b-2} {x-b-2},{y+b-2}" fill="{col}" stroke="#fff" stroke-width="1.5"/>'
            + (f'<text x="{x}" y="{y+4}" font-size="{6.5 if len(t)>1 else 8}" font-weight="800" fill="{tc}" text-anchor="middle">{t}</text>' if t else ''))
def rc(x, y): return f'<circle cx="{x}" cy="{y}" r="{15*SC+1}" fill="{RED}" stroke="#fff" stroke-width="1.5"/>'
def gkr(x, y): return rc(x, y) + f'<text x="{x}" y="{y+3}" font-size="6.5" font-weight="800" fill="#fff" text-anchor="middle">GK</text>'
def gkb(x, y): return tri(x, y, 'GK')
def ball2(x, y): return f'<circle cx="{x}" cy="{y}" r="3.6" fill="#fff" stroke="{LINE}" stroke-width="1.4"/>'
def coachs(x, y): s = 9; return f'<rect x="{x-s}" y="{y-s}" width="{2*s}" height="{2*s}" rx="5" fill="{NAVY}"/><text x="{x}" y="{y+4}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle">C</text>'
def pile(x, y): return ''.join(ball2(x + dx, y + dy) for dx, dy in ((0, 0), (8, 0), (16, 0), (4, -7), (12, -7)))
def edge(x, y, t): return f'<text x="{x}" y="{y}" font-size="12" font-weight="500" fill="#4C606A" text-anchor="middle">{t}</text>'
def pugg(x, y, opens_up):
    """Small goal on the line at y, net away from the team that scores into it, about 1.5 player widths wide."""
    w = 3.0 * 30 * SC * 1.5 / 3.0 * 1.0
    return netgoal(x, y, w, 7, opens_up)
def render(name, w, h, body):
    open(name + '.svg', 'w').write(svg(w, h, ''.join(body)))
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(device_scale_factor=1200 / w); pg.set_viewport_size({'width': w, 'height': h})
        pg.goto('file://' + HERE + '/' + name + '.svg'); pg.screenshot(path=HERE + '/' + name + '.png'); b.close()

V = os.environ.get('V', 'jokers')

if V == 'jokers':
    # Half field, goal line to halfway, measured off the original (box = 44 yds): field 91 wide, 68 deep.
    k = 5.2; CW = 520; FW, FD = 91, 68; X = (CW - FW * k) / 2; Y = 40
    set_size(k, 42, CW)
    P = lambda u, v: (X + (FW / 2 + u) * k, Y + v * k)   # u: yards from the middle, v: yards from the goal line
    W, D = FW * k, FD * k; cxm = X + W / 2; m = 14
    B = [f'<rect x="{X-m}" y="{Y-28}" width="{W+2*m}" height="{D+28+m}" fill="{FIELD}"/>']
    # wide channels: box edge to touchline, the full depth
    for u0 in (-FW / 2, 22):
        x0, _ = P(u0, 0); B.append(f'<rect x="{x0}" y="{Y}" width="{(FW/2-22)*k}" height="{D}" fill="{GRASS}" stroke="{LINE}" stroke-width="1.2" stroke-dasharray="5 4"/>')
    B += [wl(X, Y, X + W, Y), wl(X, Y, X, Y + D), wl(X + W, Y, X + W, Y + D), wl(X, Y + D, X + W, Y + D),
          wr(cxm - 22 * k, Y, 44 * k, 18 * k), wr(cxm - 10 * k, Y, 20 * k, 6 * k),
          f'<circle cx="{cxm}" cy="{Y+12*k}" r="2" fill="#fff"/>',
          f'<path d="M{cxm-6*k},{Y+18*k} A{10*k},{10*k} 0 0 0 {cxm+6*k},{Y+18*k}" fill="none" stroke="#fff" stroke-width="3"/>',
          f'<path d="M{cxm-10*k},{Y+D} A{10*k},{10*k} 0 0 1 {cxm+10*k},{Y+D}" fill="none" stroke="#fff" stroke-width="3"/>',
          f'<circle cx="{cxm}" cy="{Y+D}" r="2" fill="#fff"/>',
          netgoal(cxm, Y, 8 * k, 14, True)]
    for u in (-FW / 2, 22, -22, FW / 2):   # cones where the channel lines meet the halfway line and the goal line
        B += [smallcone(*P(u, 0.6)), smallcone(*P(u, FD - 0.6))] if abs(u) == 22 else []
    # counter Puggs for Red, about 53 yds out, nets toward the halfway line
    B += [pugg(*P(-16, 54), False), pugg(*P(16, 54), False)]
    B += [gkr(*P(0.8, 1.2)), rc(*P(-11.7, 11.2)), rc(*P(11.1, 11.9)), rc(*P(0.4, 18.5)),
          tri(*P(0.2, 34.5)), tri(*P(-14.8, 41.8)), tri(*P(13.3, 41.5)),
          tri(*P(-28, 27), col=YEL), tri(*P(28, 27), col=YEL),
          coachs(*P(-31, 50)), pile(*P(-29.5, 54.5))]
    # Key action: drive at the middle, wall pass with the left joker, finish inside the near post.
    B += [drib(*P(0.2, 33.5), *P(-9.5, 28.5)),
          pas(*P(-9.5, 28.5), *P(-27.2, 27.2)),
          run(*P(-9.5, 28.5), *P(-8, 17.5)),
          pas(*P(-27.2, 26.4), *P(-8.6, 17.8)),
          shot(*P(-8, 17), *P(-3.4, 0.6)),
          ball2(*P(-1.6, 35.4))]
    render('jokers', CW, int(Y + D + m + 6), B)

if V == 'twopugg':
    # About 20 wide by 30 long, two Puggs on each end line. Blue attacks up the page.
    k = 11.0; CW = 440; AW, AL = 20, 30
    set_size(k, 42, CW)
    X = (CW - AW * k) / 2; Y = 40
    P = lambda u, v: (X + (AW / 2 + u) * k, Y + v * k)   # u from the middle, v from the top end line
    B = [f'<rect x="{X-24}" y="{Y-24}" width="{AW*k+48}" height="{AL*k+48+40}" rx="14" fill="{GRASS}"/>',
         f'<rect x="{X}" y="{Y}" width="{AW*k}" height="{AL*k}" fill="none" stroke="{LINE}" stroke-width="1.5" stroke-dasharray="6 5"/>',
         edge(CW / 2, Y + AL * k + 52, 'about 20 x 30 yds')]
    for u, v in ((-10, 0), (10, 0), (-10, 30), (10, 30), (-10, 15), (10, 15)): B.append(smallcone(*P(u, v)))
    B += [pugg(*P(-5.5, 0), True), pugg(*P(5.5, 0), True), pugg(*P(-5.5, 30), False), pugg(*P(5.5, 30), False)]
    # from the original, turned a quarter so the end lines run across
    B += [tri(*P(-4.2, 19.8)), tri(*P(1.4, 12.7)), tri(*P(2.0, 24.4)), tri(*P(6.8, 25.4)),
          rc(*P(-3.0, 23.0)), rc(*P(-0.6, 7.4)), rc(*P(6.1, 15.6)), rc(*P(5.0, 4.2))]
    # Key action: scan, play the wall pass instead of dribbling, finish in the open Pugg.
    B += [pas(*P(-4.2, 19.0), *P(1.0, 13.4)),
          run(*P(-4.2, 18.6), *P(-5.0, 9.2 + 3.4)),
          pas(*P(1.0, 12.4), *P(-4.6, 12.8)),
          shot(*P(-4.8, 11.8), *P(-5.5, 1.0)),
          ball2(*P(-3.2, 20.6))]
    B += [coachs(*P(12.8, 16.5)), pile(*P(12.0, 20.0))]
    render('twopugg', CW, int(Y + AL * k + 24 + 40 + 20), B)

def goal_end_field(k, CW, AW=40, AL=30, show_w=58, show_d=36, top=0):
    """The real goal at the top with its boxes, a 40 by 30 area marked from the goal line, a portable goal at the far end."""
    X = (CW - show_w * k) / 2; Y = 40 + top * k
    P = lambda u, v: (X + (show_w / 2 + u) * k, Y + v * k)   # u from the middle of the goal, v from the goal line
    cx = X + show_w * k / 2
    B = [f'<rect x="{X}" y="{Y-26-top*k}" width="{show_w*k}" height="{show_d*k+26+top*k}" fill="{FIELD}"/>',
         f'<rect x="{P(-AW/2,0)[0]}" y="{Y}" width="{AW*k}" height="{AL*k}" fill="{GRASS}" opacity=".55"/>',
         wl(X, Y, X + show_w * k, Y), wr(cx - 22 * k, Y, 44 * k, 18 * k), wr(cx - 10 * k, Y, 20 * k, 6 * k),
         f'<circle cx="{cx}" cy="{Y+12*k}" r="2" fill="#fff"/>',
         f'<path d="M{cx-6*k},{Y+18*k} A{10*k},{10*k} 0 0 0 {cx+6*k},{Y+18*k}" fill="none" stroke="#fff" stroke-width="3"/>',
         f'<rect x="{P(-AW/2,0)[0]}" y="{Y}" width="{AW*k}" height="{AL*k}" fill="none" stroke="{LINE}" stroke-width="1.5" stroke-dasharray="6 5"/>',
         netgoal(cx, Y, 8 * k, 13, True), netgoal(*P(0, AL), 8 * k, 13, False)]
    for u, v in ((-AW/2, 0), (AW/2, 0), (-AW/2, AL), (AW/2, AL), (-AW/2, AL/2), (AW/2, AL/2)): B.append(smallcone(*P(u, v)))
    return B, P, X, Y

if V == 'ftf':
    # On the field: the real goal at the top, a portable full-size goal 30 yds out, the area 40 wide. Blue attacks up.
    k = 8.6; CW = 520
    set_size(k, 42, CW)
    B, P, X, Y = goal_end_field(k, CW)
    B += [gkr(*P(0, 1.2)), gkb(*P(0, 28.8)),
          rc(*P(-8, 6)), rc(*P(7, 7)), rc(*P(-2, 11)), rc(*P(-12, 14)), rc(*P(10, 16)),
          tri(*P(15, 10)), tri(*P(2, 6.5)), tri(*P(-6, 15)), tri(*P(4, 19)), tri(*P(-13, 21))]
    B += [drib(*P(15, 10.6), *P(16, 3.2)),
          run(*P(2, 7.4), *P(4.5, 4.6)),
          pas(*P(15.6, 3.0), *P(5.2, 4.4)),
          shot(*P(4.6, 4.0), *P(3.4, 0.5)),
          ball2(*P(16.6, 11.4))]
    B += [coachs(*P(24, 33)), pile(*P(20.5, 33.4))]
    render('ftf', CW, int(Y + 36 * k + 10), B)

if V in ('waves1', 'waves2'):
    # 2v2 waves on the First-Time Finish field. Each team lines up on its own end line, one line each side of its goal.
    k = 8.6; CW = 520
    set_size(k, 42, CW)
    B, P, X, Y = goal_end_field(k, CW, show_d=39, top=6)
    B += [gkr(*P(0, 1.2)), gkb(*P(0, 28.8))]
    def lines(red_front, blue_front):
        """Two lines beside each goal. *_front: whether the front player of each line is still there."""
        o = []
        for u in (-8, 8):
            o += [rc(*P(u, -2.6 - 3.0 * n)) for n in range(0 if red_front else 1, 2)]
            o += [tri(*P(u, 32.6 + 3.0 * n)) for n in range(0 if blue_front else 1, 2)]
        o += [pile(*P(-13.5, -3.6)), pile(*P(-13.5, 33.2))]
        return o
    tag = lambda t: f'<rect x="{X+8}" y="{Y-22-6*k}" width="74" height="18" rx="5" fill="{NAVY}"/><text x="{X+45}" y="{Y-9-6*k}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle">{t}</text>'
    if V == 'waves1':
        # Phase 1: the front Blue from each line come on with a ball and attack Red's goal; two Red defend.
        B += lines(True, False) + [tag('Phase 1'),
              rc(*P(-4, 11)), rc(*P(5, 13)),
              tri(*P(-8, 24)), tri(*P(8, 24)),
              drib(*P(-8, 23.4), *P(-8.5, 16.5)),
              run(*P(8, 23.4), *P(10.5, 15)),
              pas(*P(-8.2, 16), *P(10, 14.6)),
              shot(*P(10.2, 14), *P(3.6, 0.6)),
              ball2(*P(-6.6, 25.2))]
        render('waves-1', CW, int(Y + 39 * k + 8), B)
    else:
        # Phase 2: on the shot, the front Red from each line come on with a ball and attack Blue's goal.
        # The two Blue turn and defend; last wave's Red defenders go to the back of the Red lines.
        B += lines(False, False) + [tag('Phase 2'),
              rc(*P(-8, 5)), rc(*P(8, 5)),
              drib(*P(-8, 5.6), *P(-9, 13)),
              run(*P(8, 5.6), *P(11.5, 10.5)),
              tri(*P(-6, 14)), tri(*P(9, 13.2)),
              run(*P(-6, 14.6), *P(-4.5, 20.5)), run(*P(9, 13.8), *P(6, 20)),
              f'<g opacity=".3">{rc(*P(-4, 10.4))}{rc(*P(4, 11.4))}</g>',
              ball2(*P(-6.6, 6.6))]
        render('waves-2', CW, int(Y + 39 * k + 8), B)
