# Mining batch 1 (Dec 16): B3 from Justin's sessions. W2S1 Battle Box, 1v2, 2v3; The Trap (Sep 2) four; W14S1 Punt Defense.
# Run: python3 group4_flat.py [slug ...]
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
WANT4 = set(sys.argv[1:]); sys.argv = sys.argv[:1] + ['__none__']
src = open(os.path.join(HERE, 'group3_flat.py')).read().split('for slug, f in DRAW.items():')[0]
exec(src)
DRAW = {}

def half_field(k, CW, top=40, depth=54, W=70):
    """Their goal at the top, full width, down to just past halfway."""
    X = (CW - W * k) / 2; Y = top
    P = lambda u, v: (X + (W / 2 + u) * k, Y + v * k)
    cx = X + W * k / 2
    B = [f'<rect x="{X-14}" y="{Y-24}" width="{W*k+28}" height="{depth*k+24}" fill="{FIELD}"/>',
         wl(X, Y, X + W * k, Y), wl(X, Y, X, Y + depth * k), wl(X + W * k, Y, X + W * k, Y + depth * k),
         wr(cx - 22 * k, Y, 44 * k, 18 * k), wr(cx - 10 * k, Y, 20 * k, 6 * k),
         f'<circle cx="{cx}" cy="{Y+12*k}" r="2" fill="#fff"/>',
         f'<path d="M{cx-6*k},{Y+18*k} A{10*k},{10*k} 0 0 0 {cx+6*k},{Y+18*k}" fill="none" stroke="#fff" stroke-width="3"/>',
         netgoal(cx, Y, 8 * k, 12, True)]
    if depth > 50:
        B += [wl(X, Y + 50 * k, X + W * k, Y + 50 * k),
              f'<path d="M{cx-10*k},{Y+50*k} A{10*k},{10*k} 0 0 1 {cx+10*k},{Y+50*k}" fill="none" stroke="#fff" stroke-width="3"/>']
    return B, P, X, Y, int(Y + depth * k)

def curve_pas(a,c,ctrl):
    pts=[(((1-t)**2)*a[0]+2*(1-t)*t*ctrl[0]+t*t*c[0], ((1-t)**2)*a[1]+2*(1-t)*t*ctrl[1]+t*t*c[1]) for t in [i/40 for i in range(41)]]
    d=" ".join(f"{x:.1f},{y:.1f}" for x,y in pts[1:-1])
    return f'<polyline points="{d}" fill="none" stroke="{LINE}" stroke-width="2.2"/>'+head(*pts[-3],*pts[-2],LINE)
def side_pugg(x, y, ang): return f'<g transform="rotate({ang} {x} {y})">{pugg(x, y, True)}</g>'
def zone(P, u0, v0, u1, v1, col='#9BE08A'):
    a = P(u0, v0); b = P(u1, v1)
    return f'<rect x="{a[0]}" y="{a[1]}" width="{b[0]-a[0]}" height="{b[1]-a[1]}" fill="{col}" opacity=".75"/>'

def d4(slug):
    def deco(f): DRAW[slug] = f; return f
    return deco

# ---------- The Trap (goal-kick press). Us = Blue, attacking up into their goal; they build out from their keeper.
REDS = {'4': (-13, 2.4), '5': (11, 2.4), '2': (-33.6, 17), '3': (24, 12), '6': (3, 21), '8': (14, 23), '11': (24, 26), '10': (8, 31), '7': (-16, 35)}
BLUES = {'9': (-9, 16.6), '10': (8, 16.6), '7': (20, 15.5), '11': (-27, 17.5), '6': (-8, 27), '8': (5, 28), '2': (21, 30), '3': (-18, 37.5)}

@d4('arc-sprint-press')
def _():
    k = 6.0; CW = 460
    set_size(k, 42, CW)
    B, P, X, Y, H = half_field(k, CW, top=46, depth=44)
    B += [rcn(*P(-12, -3.4), ''), rcn(*P(-14.6, -3.4), ''), rcn(*P(12, -3.4), ''), rcn(*P(14.6, -3.4), ''),
          gkr(*P(0, 3.2)), rcn(*P(-13, 2.4), '4'),
          tri(*P(-9, 16.6), '9'), tri(*P(-17, 24), '11'),
          tri(*P(-6, 30)), tri(*P(-4, 33)), tri(*P(2, 30)), tri(*P(4, 33)),
          side_pugg(*P(-34, 20), -135), side_pugg(*P(27, 13), 135), ball2(*P(1.6, 4.2))]
    B += [pas(*P(-1.4, 3.6), *P(-11.4, 2.8)),
          crun(P(-8.6, 15.2), P(-4, 10), P(-5, 5), P(-10.8, 3.8)),
          crun(P(-17.6, 22.4), P(-22, 19), P(-23, 15), P(-25.4, 12.6))]
    return B, CW, H, 'The keeper plays to their 4. Our 9 arcs onto the 4 to cut off the pass back; our 11 shuts the wide outlet.'

@d4('4v4-coordinated-press-shape')
def _():
    k = 6.0; CW = 460
    set_size(k, 42, CW)
    B, P, X, Y, H = half_field(k, CW, top=40, depth=48)
    B += [zone(P, -35, 34, -24, 45), side_pugg(*P(28, 16), 135), pugg(*P(0, 44), False),
          gkr(*P(0, 3.2)), rcn(*P(-13, 2.4), '4'), rcn(*P(-33.6, 17), '2'), rcn(*P(-16, 35), '7'),
          tri(*P(-9, 16.6), '9'), tri(*P(-27, 17.5), '11'), tri(*P(-8, 27), '6'), tri(*P(-18, 37.5), '3'), ball2(*P(1.6, 4.2))]
    B += [pas(*P(-1.4, 3.6), *P(-11.4, 2.8)),
          crun(P(-8.6, 15.2), P(-4, 10), P(-5, 5), P(-10.8, 3.8)),
          run(*P(-27.6, 16.2), *P(-30.4, 13.2)), run(*P(-9.2, 25.8), *P(-14.4, 21.6)), run(*P(-18, 36), *P(-17.4, 32.6))]
    return B, CW, H, 'Add the 6 and the 3. Their 2 scores in the end zone, their 7 in the middle goal, their keeper in the right goal; their 4 cannot score.'

def full_shape(P, arrows=True):
    B = [gkr(*P(0, 3.2))] + [rcn(*P(*p), t) for t, p in REDS.items() if t not in ('8', '10')] + \
        [rcn(*P(14, 23), '8'), rcn(*P(9, 31), '10')] + [tri(*P(*p), t) for t, p in BLUES.items()] + [ball2(*P(1.6, 4.2))]
    B += [pas(*P(-1.4, 3.6), *P(-11.4, 2.8)), crun(P(-8.6, 15.2), P(-4, 10), P(-5, 5), P(-10.8, 3.8))]
    if arrows:
        B += [run(*P(7, 16.4), *P(1.6, 16.4)), run(*P(19, 14.4), *P(10, 8.6)), run(*P(-27.6, 16.2), *P(-30.4, 13.2)),
              run(*P(-9.2, 25.8), *P(-14.4, 21.6)), run(*P(4, 27.4), *P(0, 26.4)), run(*P(21.4, 28.6), *P(22.6, 25.4)),
              run(*P(-18, 36), *P(-17.4, 32.6))]
    return B

@d4('8v8-press-recognize-and-execute')
def _():
    k = 6.0; CW = 460
    set_size(k, 42, CW)
    B, P, X, Y, H = half_field(k, CW, top=40, depth=54)
    B.insert(1, zone(P, -35, 45, 35, 50))
    B += full_shape(P)
    return B, CW, H, 'Their 4 and 5 split wide and deep: call it, confirm it, and every player moves to their spot. They score by getting into the end zone at halfway.'

@d4('8v8-goal-kick-press-live')
def _():
    k = 6.0; CW = 460
    set_size(k, 42, CW)
    B, P, X, Y, H = half_field(k, CW, top=40, depth=54)
    B += [pugg(*P(-27, 50), False), pugg(*P(0, 50), False), pugg(*P(27, 50), False)]
    B += full_shape(P, arrows=False)
    return B, CW, H, 'The trap live: their keeper builds out or goes long, we press. They score in any of the three goals at halfway.'

# ---------- W2S1: 1v1, 1v2, 2v3 defending. Blue defends the bottom; Red attacks down.
def battle_grid(k, CW, W=15, L=20):
    B, P, X, Y, H = area(k, CW, W, L, f'about {W} x {L} yds', top=70)
    B.insert(0, f'<rect x="{X-24}" y="{Y-60}" width="{W*k+48}" height="100" rx="14" fill="{GRASS}"/>')
    B += [pugg(*P(W / 2 - 2.4, L), False), gate(P, -W / 2 + 2.4, 0)]
    return B, P, X, Y, H

@d4('battle-box-1v1-defending')
def _():
    k = 15.0; CW = 440; W, L = 15, 20
    set_size(k, 60, CW)
    B, P, X, Y, H = battle_grid(k, CW)
    B += [coachs(*P(0, -3.6)), pile(*P(2.2, -2.2)), rc(*P(-3, 4)), tri(*P(1, 13), '')]
    B += [pas(*P(-0.6, -2.4), *P(-2.6, 2.8)), run(*P(0.8, 11.8), *P(-1.6, 6.6)),
          drib(*P(-3.6, 5), *P(-6.2, 15))]
    return B, CW, H, 'The coach plays it in. Blue reads the touch, closes touch tight and shows Red outside, away from the goal in the far corner.'

@d4('1v2-pressure-cover')
def _():
    k = 15.0; CW = 440; W, L = 15, 20
    set_size(k, 60, CW)
    B, P, X, Y, H = battle_grid(k, CW)
    B += [coachs(*P(0, -3.6)), pile(*P(2.2, -2.2)), rc(*P(-3, 4)), tri(*P(1, 12)), tri(*P(2.6, 16.4))]
    B += [pas(*P(-0.6, -2.4), *P(-2.6, 2.8)), run(*P(0.8, 10.8), *P(-1.6, 6.6)), run(*P(2.6, 15.2), *P(0.8, 11.6)),
          tag_text(*P(-1.4, 8.6), ''), drib(*P(-3.6, 5), *P(-6.2, 14))]
    return B, CW, H, 'One steps, one covers. Pressure closes Red down; cover sits behind on the inside lane and calls it, so pressure can commit.'

@d4('2v3-pressure-cover-support')
def _():
    k = 11.0; CW = 440; W, L = 28, 22
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 28 x 22 yds', top=76)
    B.insert(0, f'<rect x="{X-24}" y="{Y-66}" width="{W*k+48}" height="100" rx="14" fill="{GRASS}"/>')
    B += [netgoal(*P(0, L), 6 * k, 9, False), coachs(*P(0, -3.4)), pile(*P(2.2, -2.2)),
          rc(*P(-5, 5)), rc(*P(6, 7)),
          tri(*P(-3, 10)), tri(*P(1, 13.2)), tri(*P(6, 12))]
    B += [pas(*P(-0.6, -2.2), *P(-4.4, 3.8)), run(*P(-2.8, 9), *P(-4.2, 7)), run(*P(1, 12), *P(-0.6, 11.4)),
          run(*P(5.6, 11), *P(5.8, 9.4))]
    return B, CW, H, 'Pressure on the ball, cover behind on the inside lane, support on the second attacker. Win it and play out over the top line.'

# ---------- W14S1 Punt Defense (back line group). Our goal at the bottom; a long ball comes from the top.
@d4('punt-defense')
def _():
    k = 7.0; CW = 440; W, L = 44, 46
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 44 x 46 yds', top=76)
    B.insert(0, f'<rect x="{X-24}" y="{Y-66}" width="{W*k+48}" height="100" rx="14" fill="{GRASS}"/>')
    B += [serv(*P(0, -3.6)), ball2(*P(1.8, -3)),
          tri(*P(-15, 18), '3'), tri(*P(-5, 20), '4'), tri(*P(5, 20), '5'), tri(*P(15, 18), '2'),
          tri(*P(-8, 34), '6'), tri(*P(8, 34), '8'), rc(*P(-6, 13)), rc(*P(4, 10))]
    B += [curve_pas(P(0.4, -2.2), P(-3.6, 12.4), P(4, 2)),
          run(*P(-5, 18.8), *P(-4.2, 14.2)), run(*P(5, 18.8), *P(1.8, 16.6)),
          run(*P(-6, 14.4), *P(-4.8, 12.8)), run(*P(-8, 33), *P(-12, 29)),
          pas(*P(-3.2, 14), *P(-11.4, 28.4))]
    return B, CW, H, 'Read the punt, drop, then squeeze up after the first touch. Win it and play the first pass forward to a mid within 3 seconds.'

for slug, f in DRAW.items():
    if WANT4 and slug not in WANT4: continue
    body, CW_, H_, cap = f()
    render(slug, CW_, H_, body)
    print(slug, '|', cap)
