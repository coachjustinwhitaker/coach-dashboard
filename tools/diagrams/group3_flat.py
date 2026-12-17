# Diagram batch 3, Dec 16: scrimmages, SSGs and finishing patterns drawn from their text.
# Run: python3 group3_flat.py [slug ...]   (no slug: all). Prints each slug with its caption.
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
WANT = set(sys.argv[1:])
os.environ.setdefault('V', 'none')
exec(open(os.path.join(HERE, 'group1_flat.py')).read().split("\nV = os.environ.get('V', 'jokers')")[0])

def serv(x, y): s = 9; return f'<rect x="{x-s}" y="{y-s}" width="{2*s}" height="{2*s}" rx="5" fill="#fff" stroke="{NAVY}" stroke-width="2"/><text x="{x}" y="{y+4}" font-size="11" font-weight="700" fill="{NAVY}" text-anchor="middle">S</text>'
def mann(x, y, s=0.75):
    return (f'<g transform="translate({x},{y}) scale({s})"><circle cx="0" cy="-15" r="5" fill="#6B7680"/><path d="M-9,-8 h18 l-3,16 h-12 z" fill="#6B7680"/>'
            f'<line x1="0" y1="8" x2="0" y2="16" stroke="#6B7680" stroke-width="3"/><ellipse cx="0" cy="17" rx="8" ry="2.5" fill="#6B7680"/></g>')
def nogo(x, y, w, h, tag='ng'):
    lines = ''.join(f'<line x1="{x+i}" y1="{y}" x2="{x+i-h}" y2="{y+h}" stroke="{RED}" stroke-width="1.2" opacity=".5"/>' for i in range(8, int(w + h), 9))
    return (f'<clipPath id="{tag}"><rect x="{x}" y="{y}" width="{w}" height="{h}"/></clipPath><rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#FBE6E3" stroke="{RED}" stroke-width="1.5" stroke-dasharray="6 4"/>'
            f'<g clip-path="url(#{tag})">{lines}</g>')
def tag_text(x, y, t): return f'<text x="{x}" y="{y}" font-size="10" font-weight="700" fill="#4C606A" text-anchor="middle" letter-spacing=".06em">{t}</text>'
def gate(P, u, v, horizontal=True, w=4):
    a, b = ((u - w / 2, v), (u + w / 2, v)) if horizontal else ((u, v - w / 2), (u, v + w / 2))
    return smallcone(*P(*a)) + smallcone(*P(*b))

def area(k, CW, AW, AL, label, top=46, extra_bottom=0):
    X = (CW - AW * k) / 2; Y = top
    P = lambda u, v: (X + (AW / 2 + u) * k, Y + v * k)
    B = [f'<rect x="{X-24}" y="{Y-30}" width="{AW*k+48}" height="{AL*k+30+24+36+extra_bottom}" rx="14" fill="{GRASS}"/>',
         f'<rect x="{X}" y="{Y}" width="{AW*k}" height="{AL*k}" fill="none" stroke="{LINE}" stroke-width="1.5" stroke-dasharray="6 5"/>',
         edge(CW / 2, Y + AL * k + 44 + extra_bottom, label)]
    for u, v in ((-AW / 2, 0), (AW / 2, 0), (-AW / 2, AL), (AW / 2, AL)): B.append(smallcone(*P(u, v)))
    return B, P, X, Y, int(Y + AL * k + 24 + 46 + extra_bottom)

def field_end(k, CW, show_w, show_d, top=40, halfway=False):
    """The real end of the field: goal at the top, 18 and 6, spot and arc, grass past the lines."""
    X = (CW - show_w * k) / 2; Y = top
    P = lambda u, v: (X + (show_w / 2 + u) * k, Y + v * k)
    cx = X + show_w * k / 2
    B = [f'<rect x="{X}" y="{Y-26}" width="{show_w*k}" height="{show_d*k+26}" fill="{FIELD}"/>',
         wl(X, Y, X + show_w * k, Y), wr(cx - 22 * k, Y, 44 * k, 18 * k), wr(cx - 10 * k, Y, 20 * k, 6 * k),
         f'<circle cx="{cx}" cy="{Y+12*k}" r="2" fill="#fff"/>',
         f'<path d="M{cx-6*k},{Y+18*k} A{10*k},{10*k} 0 0 0 {cx+6*k},{Y+18*k}" fill="none" stroke="#fff" stroke-width="3"/>',
         netgoal(cx, Y, 8 * k, 13, True)]
    return B, P, X, Y, int(Y + show_d * k)

def gh(x, y):
    a, b = 18 * SC, 14 * SC
    return f'<polygon points="{x},{y-a} {x+b+2},{y+b-2} {x-b-2},{y+b-2}" fill="none" stroke="{BLUE}" stroke-width="1.5" stroke-dasharray="3 2"/>'
def rcn(x, y, t): return rc(x, y) + f'<text x="{x}" y="{y+3}" font-size="{6.5 if len(t)>1 else 8}" font-weight="800" fill="#fff" text-anchor="middle">{t}</text>'

DRAW = {}
def d(slug):
    def deco(f): DRAW[slug] = f; return f
    return deco

def scrimmage_base():
    k = 6.6; CW = 400
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, 40, 60, 'about 40 x 60 yds (7v7)')
    B += [netgoal(*P(0, 0), 8 * k, 11, True), netgoal(*P(0, 60), 8 * k, 11, False),
          gkr(*P(0, 1.2)), gkb(*P(0, 58.8))]
    reds = [(-12, 12), (0, 10), (12, 12), (-7, 22), (7, 23), (-15, 32), (14, 31)]
    blues = [(-13, 48), (0, 50), (13, 48), (-6, 38), (8, 37), (-1, 28), (15, 24)]
    B += [rc(*P(u, v)) for u, v in reds] + [tri(*P(u, v)) for u, v in blues]
    return B, P, CW, H

@d('closing-scrimmage')
def _():
    B, P, CW, H = scrimmage_base()
    B += [ball2(*P(1.3, 29.1))]
    return B, CW, H, 'Even teams, normal rules, as close to the real game as the space allows.'

@d('focus-scrimmage')
def _():
    # On the field: the real goal at the top, a portable full-size goal 60 yds out, the area 40 wide. 7v7.
    k = 5.8; CW = 440
    set_size(k, 42, CW)
    B, P, X, Y, H = field_end(k, CW, 64, 64)
    x0, _ = P(-20, 0)
    B.insert(1, f'<rect x="{x0}" y="{Y}" width="{40*k}" height="{60*k}" fill="{GRASS}" opacity=".55"/>')
    B += [f'<rect x="{x0}" y="{Y}" width="{40*k}" height="{60*k}" fill="none" stroke="{LINE}" stroke-width="1.5" stroke-dasharray="6 5"/>',
          netgoal(*P(0, 60), 8 * k, 11, False)]
    for u, v in ((-20, 0), (20, 0), (-20, 60), (20, 60), (-20, 30), (20, 30)): B.append(smallcone(*P(u, v)))
    reds = [(-12, 12), (0, 10), (12, 12), (-7, 22), (7, 23), (-15, 32), (14, 31)]
    blues = [(-13, 48), (0, 50), (13, 48), (-6, 38), (8, 37), (-1, 28), (15, 24)]
    B += [gkr(*P(0, 1.2)), gkb(*P(0, 58.8))] + [rc(*P(u, v)) for u, v in reds] + [tri(*P(u, v)) for u, v in blues]
    B += [pas(*P(-1, 27.4), *P(14.4, 24.2)), run(*P(-1.2, 27.2), *P(3, 17)),
          pas(*P(14.6, 23.4), *P(3.4, 17.4)), shot(*P(3, 16.6), *P(2.6, 0.6)), ball2(*P(0.3, 29.1))]
    return B, CW, H + 8, 'The bonus shown is the B2 example: a give and go, then the goal counts double. Pick the bonus from this week\'s focus.'

@d('half-field-scrimmage-small-goals')
def _():
    k = 5.2; CW = 520; FW, FD = 76, 55
    set_size(k, 42, CW)
    X = (CW - FW * k) / 2; Y = 40
    P = lambda u, v: (X + (FW / 2 + u) * k, Y + v * k)
    W, D = FW * k, FD * k; cx = X + W / 2
    B = [f'<rect x="{X-14}" y="{Y-28}" width="{W+28}" height="{D+28+14}" fill="{FIELD}"/>',
         wl(X, Y, X + W, Y), wl(X, Y, X, Y + D), wl(X + W, Y, X + W, Y + D), wl(X, Y + D, X + W, Y + D),
         wr(cx - 22 * k, Y, 44 * k, 18 * k), wr(cx - 10 * k, Y, 20 * k, 6 * k), f'<circle cx="{cx}" cy="{Y+12*k}" r="2" fill="#fff"/>',
         f'<path d="M{cx-6*k},{Y+18*k} A{10*k},{10*k} 0 0 0 {cx+6*k},{Y+18*k}" fill="none" stroke="#fff" stroke-width="3"/>',
         f'<path d="M{cx-10*k},{Y+D} A{10*k},{10*k} 0 0 1 {cx+10*k},{Y+D}" fill="none" stroke="#fff" stroke-width="3"/>',
         netgoal(cx, Y, 8 * k, 13, True), pugg(*P(-15, FD), False), pugg(*P(15, FD), False)]
    # 7v7: Blue 9, 11, 7, 10, 8, 4, 5 attack; Red GK, 2, 3, 4, 5, 6, 8 defend and counter.
    B += [gkr(*P(0, 1.2)), rcn(*P(-19, 15), '2'), rcn(*P(23, 16.5), '3'), rcn(*P(-7, 11), '4'), rcn(*P(7, 11), '5'),
          rcn(*P(-4, 18.5), '6'), rcn(*P(8, 25), '8')]
    B += [tri(*P(3, 24), '9'), tri(*P(-24, 25), '11'), tri(*P(24, 25), '7'), tri(*P(-4, 31), '10'), tri(*P(9, 36), '8'),
          tri(*P(-10, 44), '4'), tri(*P(10, 44), '5')]
    B += [coachs(*P(0, 52)), pile(*P(3.2, 53.6)),
          pas(*P(0, 50.6), *P(8.4, 37.4)), pas(*P(9.6, 35.2), *P(23.4, 26.2)),
          drib(*P(23.4, 24), *P(16.6, 19.4)), shot(*P(16, 18.6), *P(3.4, 0.6)), ball2(*P(-1.4, 50.4))]
    return B, CW, int(Y + D + 14), '7v7. The coach restarts at halfway. Blue go at the big goal; if Red win it, they counter to a small goal.'

@d('flying-numbers')
def _():
    k = 7.2; CW = 500
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, 40, 44, 'about 40 x 44 yds')
    B.insert(0, f'<rect x="{X-24}" y="{Y-30}" width="{48*k+48}" height="{44*k+30+24+36}" rx="14" fill="{GRASS}"/>')
    B += [pugg(*P(0, 0), True), pugg(*P(0, 44), False)]
    # Two teams on the touchline, either side of the coach: Red toward Red's end, Blue toward Blue's.
    for n in range(4):
        B += [rc(*P(23.4, 18 - 3.4 * n)), tri(*P(23.4, 26 + 3.4 * n))]
    B += [coachs(*P(23.4, 22)), pile(*P(25.6, 24.6))]
    # The call: 2v1. Two Blue and one Red come on; the coach plays the ball in to Blue.
    B += [tri(*P(10, 26)), tri(*P(13, 33)), rc(*P(9, 15)),
          run(*P(22.6, 26), *P(11.4, 26)), run(*P(22.6, 29.4), *P(14.2, 32.4)), run(*P(22.6, 18), *P(10.4, 15.4)),
          pas(*P(22.2, 22.6), *P(11.2, 25.4)), ball2(*P(24.8, 21.2))]
    return B, CW, H, 'The coach calls 2v1: two Blue and one Red come on and the coach plays the ball in.'

@d('crisscross')
def _():
    k = 11.0; CW = 440; S = 28
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, S, S, 'about 28 x 28 yds')
    B += [gate(P, 0, 0), gate(P, 0, S), gate(P, -S / 2, S / 2, False), gate(P, S / 2, S / 2, False)]
    B += [tag_text(*P(-7, 1.6), 'BLUE'), tag_text(*P(-7, S - 0.8), 'BLUE'),
          f'<text x="{P(-S/2+2.2,S/2)[0]}" y="{P(0,S/2)[1]}" font-size="10" font-weight="700" fill="#4C606A" text-anchor="middle" transform="rotate(-90 {P(-S/2+2.2,S/2)[0]} {P(0,S/2)[1]})">RED</text>',
          f'<text x="{P(S/2-2.2,S/2)[0]}" y="{P(0,S/2)[1]}" font-size="10" font-weight="700" fill="#4C606A" text-anchor="middle" transform="rotate(90 {P(S/2-2.2,S/2)[0]} {P(0,S/2)[1]})">RED</text>']
    B += [tri(*P(-5, 10)), tri(*P(6, 14)), tri(*P(2, -1.9)), rc(*P(-1, 6)), rc(*P(8, 20)), rc(*P(-9, 18))]
    B += [drib(*P(-5, 9.4), *P(-3, 6.8)), pas(*P(-2.8, 6.2), *P(1.6, -1.3)), ball2(*P(-3.8, 11))]
    return B, CW, H, 'Blue score through the end-line gates, Red through the side gates. A goal is a pass through a gate to a teammate.'

@d('barcelona')
def _():
    k = 11.0; CW = 440
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, 25, 30, 'about 25 x 30 yds')
    B += [pugg(*P(0, 0), True), pugg(*P(0, 30), False)]
    B += [rc(*P(-11, 7)), rc(*P(5, 10)), rc(*P(-2, 17.6)), rc(*P(2, 21)),
          tri(*P(-8, 24)), tri(*P(3, 26)), tri(*P(9, 16)), tri(*P(-7, 14))]
    pts = [(-8, 24), (3, 26), (9, 16), (-7, 14)]
    for n, (a, b) in enumerate(zip(pts, pts[1:]), 1):
        B += [pas(*P(*a), *P(*b))]
        L = math.hypot(b[0] - a[0], b[1] - a[1]); nx, ny = (b[1] - a[1]) / L, -(b[0] - a[0]) / L
        px, py = a[0] + (b[0] - a[0]) * 0.3, a[1] + (b[1] - a[1]) * 0.3
        if nx * px + ny * (py - 18) < 0: nx, ny = -nx, -ny     # the side away from the middle
        B += [num(*P(px + nx * 1.6, py + ny * 1.6), str(n))]
    B += [drib(*P(-7, 13.4), *P(-4, 6)), shot(*P(-3.6, 5.2), *P(0, 0.8)), ball2(*P(-6.6, 25.2))]
    return B, CW, H, 'Three passes, then the goal: 3 points. A miss scores nothing.'

@d('hotbox')
def _():
    k = 8.0; CW = 440
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, 40, 44, 'about 40 x 44 yds')
    x0, y0 = P(-7, 15); B.insert(2, nogo(x0, y0, 14 * k, 14 * k, 'hb'))
    B += [tag_text(*P(0, 27.8), 'HOTBOX'), pugg(*P(0, 0), True), pugg(*P(0, 44), False)]
    B += [rc(*P(-12, 18)), rc(*P(-14, 9)), rc(*P(10, 8)), rc(*P(2, 6)),
          tri(*P(-11, 30)), tri(*P(13, 27)), tri(*P(-2, 36)), tri(*P(6, 12))]
    B += [drib(*P(-11, 29.4), *P(-11, 24)), pas(*P(-10.4, 23), *P(12.4, 20.4)),
          drib(*P(13, 19.4), *P(11, 12)), shot(*P(10.4, 11.2), *P(1, 0.8)), ball2(*P(-9.6, 31))]
    return B, CW, H, 'Blocked on one side, Blue switch it through the hotbox and attack the other side. Nobody may enter the hotbox.'

@d('shrinking-field-defending')
def _():
    k = 11.0; CW = 440
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, 30, 25, 'about 30 x 25 yds to start')
    for u in (-12, 12):   # where the touchlines move in to after a few minutes
        B.insert(2, f'<line x1="{P(u,0)[0]}" y1="{P(0,0)[1]}" x2="{P(u,0)[0]}" y2="{P(0,25)[1]}" stroke="#4C606A" stroke-width="1.2" stroke-dasharray="3 5" opacity=".7"/>')
        B += [smallcone(*P(u, 0)), smallcone(*P(u, 25))]
    B += [f'<path d="M{P(-15,12.5)[0]+4},{P(0,12.5)[1]} l{2.4*k},0" stroke="#4C606A" stroke-width="1.4" marker-end="none"/>',
          head(P(-15, 12.5)[0] + 4, P(0, 12.5)[1], P(-15, 12.5)[0] + 4 + 2.4 * k, P(0, 12.5)[1], '#4C606A'),
          head(P(15, 12.5)[0] - 4, P(0, 12.5)[1], P(15, 12.5)[0] - 4 - 2.4 * k, P(0, 12.5)[1], '#4C606A'),
          f'<path d="M{P(15,12.5)[0]-4},{P(0,12.5)[1]} l{-2.4*k},0" stroke="#4C606A" stroke-width="1.4"/>']
    B += [pugg(*P(0, 0), True), pugg(*P(0, 25), False)]
    # Red attack, Blue defend (the focus): first defender presses, cover tucks in behind, the far defender narrows.
    B += [rc(*P(-5, 7)), rc(*P(4, 9)), rc(*P(9, 4)), rc(*P(-10, 14)),
          tri(*P(-3, 14)), tri(*P(5, 16)), tri(*P(0, 21)), tri(*P(9, 11))]
    B += [ball2(*P(-3.8, 8.2)), run(*P(-3, 13.4), *P(-4.2, 9.6)), run(*P(5, 15.4), *P(0.4, 13.4)), run(*P(9, 10.4), *P(6, 10.8))]
    return B, CW, H, 'Every minute the touchlines move in by three steps. Watch Blue defend: press the ball, cover behind, stay compact.'

@d('duels-to-goal')
def _():
    k = 8.0; CW = 520
    set_size(k, 42, CW)
    B, P, X, Y, H = field_end(k, CW, 58, 34)
    B += [gkr(*P(0, 1.2)), coachs(*P(0, 27.4)), pile(*P(2.6, 29.4)),
          tri(*P(-6, 25)), tri(*P(-6, 28)), tri(*P(-6, 31)), rc(*P(6, 25)), rc(*P(6, 28)), rc(*P(6, 31))]
    B += [pas(*P(0, 26.6), *P(0.6, 19.6)), run(*P(-6, 24.4), *P(-0.8, 19.6)), run(*P(6, 24.4), *P(2.4, 19)),
          drib(*P(0, 18.6), *P(-3, 13)), shot(*P(-3.2, 12.2), *P(-3.4, 0.6))]
    return B, CW, H, 'The coach plays it in, the first Blue and first Red race for it and it is 1v1 to goal.'

@d('volleys-and-half-volleys')
def _():
    k = 8.0; CW = 520
    set_size(k, 42, CW)
    B, P, X, Y, H = field_end(k, CW, 58, 30)
    zx, zy = P(-6, 11)
    B.insert(1, f'<rect x="{zx}" y="{zy}" width="{12*k}" height="{6*k}" fill="{GRASS}" stroke="{LINE}" stroke-width="1.2" stroke-dasharray="5 4"/>')
    for u, v in ((-6, 11), (6, 11), (-6, 17), (6, 17)): B.append(smallcone(*P(u, v)))
    B += [gkr(*P(0, 1.2)), serv(*P(11, 14)), pile(*P(12, 17.6)),
          tri(*P(0, 14)), tri(*P(0, 24)), tri(*P(0, 27))]
    B += [pas(*P(10, 14), *P(1.4, 13.6)), shot(*P(0, 13.2), *P(-3.4, 0.6))]
    return B, CW, H, 'The server tosses or bounces it in and the shooter strikes first time from the zone: a volley or a half-volley.'

@d('wide-service-finishing')
def _():
    k = 8.0; CW = 520
    set_size(k, 42, CW)
    B, P, X, Y, H = field_end(k, CW, 62, 30)
    B += [gkr(*P(0, 1.2)), tri(*P(-25, 12)), tri(*P(25, 12)), pile(*P(26.4, 15.4)), pile(*P(-27.6, 15.4)),
          tri(*P(-6, 24)), tri(*P(1, 26)), tri(*P(7, 23))]
    B += [drib(*P(25, 11.4), *P(24, 6.6)), pas(*P(23.6, 6), *P(4, 4.2)),
          run(*P(7, 22.4), *P(4.6, 5)), run(*P(1, 25.4), *P(0, 10)), run(*P(-6, 23.4), *P(-6, 6.6)),
          shot(*P(4, 4.2), *P(3.2, 0.6))]
    return B, CW, H, 'A low ball from the flank, three arrive: near post, penalty spot and far post. Finish with feet.'

@d('wall-pass-grid')
def _():
    k = 12.0; CW = 440
    set_size(k, 60, CW)
    B, P, X, Y, H = area(k, CW, 20, 24, 'about 20 x 24 yds', top=76, extra_bottom=30)
    B.insert(0, f'<rect x="{X-24}" y="{Y-60}" width="{20*k+48}" height="60" rx="14" fill="{GRASS}"/>')
    B += [mann(*P(0, 12.4)),
          tri(*P(0, 24)), tri(*P(0, 26.8)), tri(*P(0, 0)), tri(*P(0, -2.8)),
          tri(*P(-8, 12), col=YEL, tc=LINE), tri(*P(8, 12), col=YEL, tc=LINE)]
    # Drive at the dummy, pass to the wall, go round the dummy, take it back and drive out.
    B += [drib(*P(0, 23.4), *P(0, 17)), pas(*P(-0.6, 16.6), *P(-7.4, 12.6)),
          run(*P(0.6, 16.6), *P(3.4, 12.8)), run(*P(3.4, 12.8), *P(1.4, 8.2)),
          pas(*P(-7.4, 11.4), *P(0.8, 7.8)), drib(*P(1.2, 7.2), *P(0.6, 1.6)), ball2(*P(1.4, 25))]
    return B, CW, H, 'Drive at the dummy, pass to the wall player, go round the dummy, take the return and drive on.'

@d('jukebox')
def _():
    # One court, gates set inside it so a player who dribbles through is still in play. Next pair waits beside it.
    k = 13.0; CW = 440; W = 10; L = 15
    set_size(k, 42, CW)
    X0 = CW / 2 - 3 * k; Y = 50
    P = lambda u, v: (X0 + u * k, Y + v * k)
    x, y = P(-W / 2, 0)
    B = [f'<rect x="{P(-W/2-5,0)[0]}" y="{Y-30}" width="{(W+16)*k}" height="{L*k+30+58}" rx="14" fill="{GRASS}"/>',
         f'<rect x="{x}" y="{y}" width="{W*k}" height="{L*k}" fill="none" stroke="{LINE}" stroke-width="1.5" stroke-dasharray="6 5"/>',
         gate(P, 0, 3, w=3), gate(P, 0, L - 3, w=3)]
    for u, v in ((-W / 2, 0), (W / 2, 0), (-W / 2, L), (W / 2, L)): B.append(smallcone(*P(u, v)))
    # The juke: drive at the defender, sell it one way, cut the other way, through the gate and keep going.
    B += [rc(*P(1.8, 5.6)), tri(*P(-1, 10.6)),
          drib(*P(-0.8, 9.8), *P(1.2, 7.6)), drib(*P(1, 7.2), *P(-1.8, 5.2)), drib(*P(-1.8, 4.8), *P(-0.6, 1.8)),
          ball2(*P(-2.4, 11))]
    # The next pair waits beside the court; the coach keeps balls coming.
    wx = W / 2 + 2.6
    B += [tri(*P(-W / 2 - 2.4, 5)), tri(*P(-W / 2 - 2.4, 7.6)), rc(*P(-W / 2 - 2.4, 10.2)), rc(*P(-W / 2 - 2.4, 12.8)),
          coachs(*P(wx, 8)), pile(*P(wx + 1.8, 9.6))]
    sx, sy = P(wx, 3.4)
    B += [f'<rect x="{sx-10}" y="{sy-13}" width="20" height="26" rx="4" fill="{NAVY}"/><circle cx="{sx}" cy="{sy-4}" r="4" fill="#fff"/><circle cx="{sx}" cy="{sy+6}" r="2.5" fill="#fff"/>',
          tag_text(sx, sy - 19, 'MUSIC'),
          edge(P(0, 0)[0], Y + L * k + 38, 'about 10 x 15 yds')]
    return B, CW, int(Y + L * k + 64), '1v1, first to 3. The juke commits the defender and Blue dribbles through the gate, still in play. At 3, both tag out and the next two step in; the coach plays in a new ball.'

@d('throw-in-get-free')
def _():
    # Along a touchline: the thrower on the line, the target checks in, then spins away onto a long throw over the shoulder,
    # with a defender on them; the target plays it on to the end player up the line.
    k = 11.0; CW = 440; W = 20; L = 30
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 20 x 30 yds along a touchline')
    tx = P(-W / 2, 0)[0]
    B.insert(2, f'<rect x="{tx-30}" y="{Y-30}" width="30" height="{L*k+30+24}" fill="{FIELD}"/>')
    B.append(f'<line x1="{tx}" y1="{Y-30}" x2="{tx}" y2="{Y+L*k+24}" stroke="#fff" stroke-width="3"/>')
    B += [tri(*P(-W / 2 - 0.2, 24), '1'), ball2(*P(-W / 2 - 0.2, 22.4)),
          tri(*P(-W / 2 - 2.6, 27)), tri(*P(-W / 2 - 2.6, 29.4)), pile(*P(-W / 2 - 2.4, 31.6)),
          tri(*P(-4.4, 15), '2'), rc(*P(-1.8, 12.6)), tri(*P(-2, 1.6), '3')]
    B += [run(*P(-4.8, 15.8), *P(-6.6, 18.6)), gh(*P(-6.8, 19.4)),
          curve_run(P(-6.4, 18.2), P(-6.4, 8.2), P(-4.4, 12.6)), gh(*P(-6.4, 7.4)),
          pas(*P(-W / 2 + 0.6, 22.4), *P(-7.4, 8.6)),
          drib(*P(-6.4, 6.4), *P(-5.6, 3.4)), pas(*P(-5.2, 3), *P(-2.8, 2))]
    return B, CW, H, '2 checks in to pull the defender, then spins away; 1 throws long over the shoulder and 2 plays it on to 3.'

def pnum(x, y, n): return f'<circle cx="{x}" cy="{y}" r="7.5" fill="#fff" stroke="{LINE}" stroke-width="1.3"/><text x="{x}" y="{y+3}" font-size="8.5" font-weight="700" fill="{LINE}" text-anchor="middle">{n}</text>'

@d('y-passing')
def _():
    # Y passing pattern, Justin's whiteboard (Dec 16). Bottom, middle, top left, top right. This rep goes right; the next goes left.
    # 1 bottom to middle, 2 middle sets it to the bottom player arriving, 3 long to the middle player arriving up top,
    # 4 across to the top-right player coming in, 5 back down to the next at the bottom. Follow your pass.
    k = 13.0; CW = 440
    set_size(k, 42, CW)
    X0 = CW / 2; Y = 50
    P = lambda u, v: (X0 + u * k, Y + v * k)
    B = [f'<rect x="{P(-13,0)[0]}" y="{Y-26}" width="{26*k}" height="{28*k+60}" rx="14" fill="{GRASS}"/>']
    cones = {'B': (0, 25), 'M': (0, 14), 'TL': (-9, 2.5), 'TR': (9, 2.5)}
    for u, v in cones.values(): B.append(smallcone(*P(u - 1.6, v + 0.6)))
    B += [tri(*P(0, 25), '1'), tri(*P(0, 27.6)), ball2(*P(1.4, 25.8)),
          tri(*P(0, 14), '2'), tri(*P(-9, 2.5), '4'), tri(*P(9, 2.5), '3')]
    Bg, Mg, Tg = (1.9, 18.8), (-1.2, 6), (7, 6.4)
    B += [gh(*P(*Bg)), gh(*P(*Mg)), gh(*P(*Tg)),
          run(*P(0.7, 24), *P(1.8, 20)), run(*P(-0.4, 13), *P(-1.1, 7.2)), run(*P(8.8, 3.6), *P(7.4, 5.3)),
          pas(*P(-1, 24), *P(-0.7, 15.2)), pnum(*P(-2.4, 20), '1'),
          pas(*P(0.6, 14.8), *P(1.6, 17.6)), pnum(*P(0.4, 17.3), '2'),
          pas(*P(2.1, 17.6), *P(-0.5, 7.2)), pnum(*P(1.4, 10.8), '3'),
          pas(*P(0, 5.8), *P(5.8, 6.2)), pnum(*P(2.8, 4.6), '4'),
          pas(*P(7.2, 7.4), *P(1.6, 24.4)), pnum(*P(6.4, 15.4), '5'),
          edge(CW / 2, Y + 28 * k + 22, 'about 18 x 22 yds')]
    return B, CW, int(Y + 28 * k + 40), '1 · Right: follow your pass. The next rep goes left.'

def wdrib2(a, ctrl, c):
    pts=[(((1-t)**2)*a[0]+2*(1-t)*t*ctrl[0]+t*t*c[0], ((1-t)**2)*a[1]+2*(1-t)*t*ctrl[1]+t*t*c[1]) for t in [i/160 for i in range(161)]]
    out=[]; dist=0
    for i in range(len(pts)):
        if i: dist+=math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1])
        x0,y0=pts[max(i-1,0)]; x1,y1=pts[min(i+1,len(pts)-1)]; Ln=math.hypot(x1-x0,y1-y0) or 1
        nx,ny=-(y1-y0)/Ln,(x1-x0)/Ln; w=3*math.sin(dist/3.2) if i<len(pts)-12 else 0
        out.append(f'{pts[i][0]+nx*w:.1f},{pts[i][1]+ny*w:.1f}')
    return f'<polyline points="{" ".join(out)}" fill="none" stroke="{LINE}" stroke-width="2"/>'+head(*pts[-4],*pts[-1],LINE)
def crun(a, c1, c2, b):
    # dashed run along a cubic curve, one arrowhead
    pts=[(((1-t)**3)*a[0]+3*((1-t)**2)*t*c1[0]+3*(1-t)*t*t*c2[0]+t**3*b[0], ((1-t)**3)*a[1]+3*((1-t)**2)*t*c1[1]+3*(1-t)*t*t*c2[1]+t**3*b[1]) for t in [i/80 for i in range(81)]]
    d=" ".join(f"{x:.1f},{y:.1f}" for x,y in pts[1:-1])
    return f'<polyline points="{d}" fill="none" stroke="{LINE}" stroke-width="2.2" stroke-dasharray="7 5"/>'+head(*pts[-4],*pts[-2],LINE)
def ring(x, y, r=11): return f'<ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r*0.62}" fill="none" stroke="#8A5A2B" stroke-width="2"/>'
def tline(P, v, W): a, b = P(-W / 2, v), P(W / 2, v); return f'<line x1="{a[0]}" y1="{a[1]}" x2="{b[0]}" y2="{b[1]}" stroke="#8C979E" stroke-width="1.2" stroke-dasharray="5 4"/>'

@d('2v2-first-touch-transition-game')
def _():
    # Square box, two small goals on each end line. Central gate in the middle of each end, side gap between the corner and the far goal.
    # Red attacks up, Blue attacks down. One rep from the bottom: the coach serves Red, Red's first touch goes through the central gate,
    # Blue enters through the side gap at the same moment; each team has a player waiting near the goal it attacks.
    k = 10.5; CW = 440; W = 30; L = 25
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 30 x 25 yds', top=70, extra_bottom=50)
    B.insert(0, f'<rect x="{X-24}" y="{Y-66}" width="{W*k+48}" height="60" rx="14" fill="{GRASS}"/>')
    B += [pugg(*P(-8, 0), True), pugg(*P(8, 0), True), pugg(*P(-8, L), False), pugg(*P(8, L), False),
          gate(P, 0, 0), gate(P, 0, L)]
    # lines outside each end
    B += [rc(*P(-4.6, -3.6)), rc(*P(-7.2, -3.6)), tri(*P(4.6, -3.6)), tri(*P(7.2, -3.6)),
          rc(*P(-4.6, L + 3.6)), rc(*P(-7.2, L + 3.6)), tri(*P(6.6, L + 3.6)), tri(*P(9.2, L + 3.6)), ball2(*P(5.2, L + 4.6))]
    # Blue passes to Red; Red's first touch and dribble go through the bottom gate; Blue chases through the same gate.
    B += [pas(*P(5.2, L + 3.8), *P(-3.4, L + 3.8)),
          wdrib2(P(-4.2, L + 2.6), P(0.4, L + 1.4), P(-0.4, L - 7.4)),
          curve_run(P(5.6, L + 2.6), P(1.2, L - 5), P(-0.8, L + 2.4))]
    # At the same time the top pair run in through the top gate.
    B += [curve_run(P(-3.8, -2.4), P(-1.4, 4.6), P(-0.8, -1.6)),
          curve_run(P(3.8, -2.4), P(1.4, 4.6), P(0.8, -1.6))]
    return B, CW, H, 'Blue passes to Red, who touches and dribbles in through the gate with Blue chasing. The top pair run in at the same time: 2v2, Red scores up, Blue scores down.'

@d('first-to-the-ball')
def _():
    # Real goal with a keeper, two lines either side, a flag at each line's start, a loose ball in the middle, a second ball with the coach.
    k = 6.4; CW = 440
    set_size(k, 42, CW)
    B, P, X, Y, H = field_end(k, CW, 60, 44)
    B += [gkr(*P(0, 1.2)),
          tri(*P(-25, 3)), tri(*P(-25, 5.6)), tri(*P(-25, 8.2)), tri(*P(25, 3)), tri(*P(25, 5.6)), tri(*P(25, 8.2)),
          poleC(*P(-12, 26)), poleC(*P(12, 26)), ball2(*P(0, 20)),
          coachs(*P(0, 38)), ball2(*P(2.2, 36.6))]
    B += [crun(P(-25, 9.6), P(-24, 34), P(-6, 34), P(-1.4, 21.2)),
          crun(P(25, 9.6), P(24, 34), P(6, 34), P(1.6, 21.6)),
          shot(*P(-0.6, 19), *P(-3, 0.6)),
          run(*P(2.2, 23), *P(2.2, 35.2))]
    return B, CW, H + 6, 'Both lines run out round their pole to the loose ball. The winner shoots in one or two touches, then defends; the loser fetches the second ball and attacks.'

@d('scan-and-decide')
def _():
    # Square grid, a mini goal on each side. End goals 3 points (each team attacks one), side goals 1 point for either team.
    k = 10.0; CW = 440; W = 30; L = 32
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 30 x 32 yds', top=60)
    lx, ly = P(-W / 2, L / 2); rx, _ = P(W / 2, L / 2)
    side = lambda x, flip: f'<g transform="rotate({90 if flip else -90} {x} {ly})">{pugg(x, ly, True)}</g>'
    B += [pugg(*P(0, 0.0), True), pugg(*P(0, L), False), side(lx, False), side(rx, True),
          ]
    B += [tri(*P(-6, 23.0)), tri(*P(5, 17.9)), tri(*P(-3, 10.2)), tri(*P(8, 6.4)),
          rc(*P(-1, 16.6)), rc(*P(4, 11.5)), rc(*P(-8, 12.8)), rc(*P(9, 23.0))]
    B += [pas(*P(-6, 21.8), *P(4.4, 18.4)), drib(*P(5.6, 17.2), *P(8.6, 14.6)), shot(*P(9.2, 14.6), *P(W / 2 - 0.8, L / 2))]
    return B, CW, H, 'Blue receives, scans, and the first touch opens up the side goal because the end goal is closed.'

@d('shield-or-release')
def _():
    # 5v5, thirds marked, two small goals, five circles. A point for shielding on a circle for 3 seconds; shots only from the final thirds.
    k = 10.5; CW = 440; W = 25; L = 30
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 25 x 30 yds')
    B += [tline(P, 10, W), tline(P, 20, W)]
    for v in (10, 20):
        B += [smallcone(*P(-W / 2, v)), smallcone(*P(W / 2, v))]
    B += [pugg(*P(0, 0), True), pugg(*P(0, L), False)]
    B += [ring(*P(0, 15)), ring(*P(-7, 5)), ring(*P(7, 5)), ring(*P(-7, 25)), ring(*P(7, 25))]
    B += [tri(*P(7, 5.6)), rc(*P(7.4, 2.8)),
          tri(*P(-4, 7.6)), tri(*P(-6, 16)), tri(*P(3, 15)), tri(*P(-2, 23)),
          rc(*P(-2, 10)), rc(*P(2, 12)), rc(*P(-6, 22)), rc(*P(5, 19))]
    B += [pas(*P(1.6, 14), *P(6.4, 7)), pas(*P(6, 6.4), *P(-3, 7.8)), shot(*P(-3.4, 6.6), *P(-0.8, 0.6))]
    return B, CW, H, 'Blue shields on the circle with the defender behind, then releases to a teammate who shoots from the final third.'

for slug, f in DRAW.items():
    if WANT and slug not in WANT: continue
    body, CW_, H_, cap = f()
    render(slug, CW_, H_, body)
    print(slug, '|', cap)
