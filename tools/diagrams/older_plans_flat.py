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
def sgoal(x, y, horiz=True):
    w, h = (34, 10) if horiz else (10, 34)
    return f'<rect x="{x-w/2}" y="{y-h/2}" width="{w}" height="{h}" rx="2" fill="#fff" stroke="#1F2A33" stroke-width="3"/>'
def midline(P, W, v):
    a = P(-W/2, v); b = P(W/2, v)
    return f'<line x1="{a[0]}" y1="{a[1]}" x2="{b[0]}" y2="{b[1]}" stroke="#fff" stroke-width="3" stroke-dasharray="6 4"/>'

@d('pass-and-move-two-teams')
def _():
    k = 17.0; CW = 440; W = 20
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, W, 'about 20 x 20 yds')
    B.append(midline(P, W, W/2).replace('stroke-dasharray="6 4"','stroke-dasharray="1 0" opacity=".0"'))
    B += [tri(*P(-6, 4)), tri(*P(-2.5, 7)), tri(*P(-6.5, 12)), tri(*P(-3, 16)), ball2(*P(-4.6, 4.2))]
    B += [rc(*P(6, 5)), rc(*P(2.5, 9)), rc(*P(6.5, 14)), rc(*P(3, 17)), ball2(*P(4.6, 9.2))]
    B += [pas(*P(-6, 4), *P(-2.5, 7)), run(*P(-6, 4), *P(-7.5, 9)), pas(*P(2.5, 9), *P(6.5, 14)), run(*P(2.5, 9), *P(1, 14))]
    return B, CW, H, 'Two teams, one ball each, in their own half of the grid. Pass, then move to a new spot right away.'

@d('street-skills-showdown')
def _():
    k = 15.0; CW = 440; W = 8; L = 20
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 8 x 20 yds')
    B += [gate(P, 0, 0, True, 4), gate(P, 0, L, True, 4)]
    B += [tri(*P(-1, 12)), rc(*P(1.2, 9.5)), ball2(*P(-2.2, 12.2))]
    B += [tri(*P(-6, 4)), tri(*P(-6, 8)), tri(*P(-6, 12)), rc(*P(6, 5)), rc(*P(6, 10)), rc(*P(6, 15))]
    B += [run(*P(-1, 12), *P(-1.6, 1.8))]
    return B, CW, H, 'Two players inside. Score by dribbling through a gate, a nutmeg, or a coach-called move. Teams wait outside.'

@d('gates-attack')
def _():
    k = 8.5; CW = 440; W = 44; L = 36
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 44 x 36 yds, attacking half')
    B += [netgoal(*P(0, 0), 8 * k, 11, True), gkr(*P(0, 1.2))]
    B += [gate(P, -15, 14, False, 4), gate(P, 15, 14, False, 4)]
    B += [tri(*P(-6, 26)), tri(*P(6, 26)), tri(*P(-17, 22)), tri(*P(17, 22)), tri(*P(0, 19)), ball2(*P(-4.6, 26.4))]
    B += [rc(*P(-10, 12)), rc(*P(-3, 8)), rc(*P(4, 8)), rc(*P(10, 12)), rc(*P(0, 14))]
    B += [pas(*P(-6, 26), *P(-17, 22.4)), run(*P(-17, 22), *P(-15, 14.8))]
    return B, CW, H, 'The ball has to go through a side gate before the attack can finish on goal.'

@d('rondo-5v3-drive-the-gate')
def _():
    k = 18.0; CW = 440; W = 15
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, W, 'about 15 x 15 yds')
    B += [gate(P, 0, W, True, 4)]
    B += [tri(*P(-7, 3)), tri(*P(7, 3)), tri(*P(-7, 11)), tri(*P(7, 11)), tri(*P(0, 0.2)), rc(*P(-1.5, 6)), rc(*P(2.5, 8)), rc(*P(-3, 10)), ball2(*P(1.4, 0.4))]
    B += [run(*P(-3, 10), *P(-1, 14.4))]
    return B, CW, H, 'Five keep it from three. A defender who wins the ball scores by driving it through the gate.'

@d('build-out-under-pressure')
def _():
    k = 8.5; CW = 440; W = 44; L = 40
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 44 x 40 yds, half of a 9v9 field')
    B += [netgoal(*P(0, L), 8 * k, 11, False), gkb(*P(0, L - 1.2))]
    B.append(midline(P, W, 12))
    B += [pugg(*P(-12, 12), True), pugg(*P(-4, 12), True), pugg(*P(4, 12), True), pugg(*P(12, 12), True)]
    B += [gate(P, 0, 22, True, 8)]
    B += [tri(*P(-12, 31)), tri(*P(-5, 33)), tri(*P(5, 33)), tri(*P(12, 31)), tri(*P(-8, 27)), tri(*P(8, 27)), ball2(*P(-6.6, 33.4))]
    B += [rc(*P(-9, 20)), rc(*P(-3, 16)), rc(*P(3, 16)), rc(*P(9, 20))]
    B += [pas(*P(-5, 33), *P(-8, 27.4)), pas(*P(-8, 27), *P(0, 22.5)), run(*P(8, 27), *P(8, 17))]
    return B, CW, H, 'Blue builds out through the gate to the puggs across the midline. Red presses. If red wins it, they attack the goal.'

@d('battle-box-fast-break')
def _():
    k = 8.5; CW = 440; W = 44; L = 40
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 44 x 40 yds, half field')
    B += [netgoal(*P(0, 0), 8 * k, 11, True), gkr(*P(0, 1.2))]
    B += [tri(*P(-6, 22)), tri(*P(6, 22)), tri(*P(-3, 28)), tri(*P(3, 28)), rc(*P(-5, 14)), rc(*P(5, 14)), rc(*P(-2, 9)), rc(*P(2, 9)), ball2(*P(-4.6, 22.4))]
    B += [tri(*P(-20, 18)), tri(*P(20, 18))]
    B += [pas(*P(-6, 22), *P(-20, 18.4)), run(*P(6, 22), *P(6, 12)), pas(*P(-20, 18), *P(6, 13))]
    return B, CW, H, 'Blue breaks out fast with two outside options. After the shot, blue turns and defends four new attackers.'

@d('rondo-4v1-press-and-intercept')
def _():
    k = 22.0; CW = 440; W = 8
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, W, 'about 8 x 8 yds')
    B += [tri(*P(0, 0.2)), tri(*P(0, 7.8)), tri(*P(-3.8, 4)), tri(*P(3.8, 4)), rc(*P(0.6, 3)), ball2(*P(1.5, 0.4))]
    B += [pas(*P(0, 0.2), *P(3.8, 4)), run(*P(0.6, 3), *P(2.6, 3.9))]
    return B, CW, H, 'Four pass around one. Eight passes in a row is a point. The defender presses and tries to intercept.'

@d('receive-drive-shoot')
def _():
    k = 10.0; CW = 440; W = 40; L = 36
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 40 x 36 yds, half field')
    B += [sgoal(*P(-12, 0.6), True), sgoal(*P(W/2 - 0.6, 5), False)]
    B += [mann(*P(4, 24)), ball2(*P(5.6, 24.6))]
    B += [tri(*P(-4, 33)), tri(*P(-4, 35.5)), tri(*P(4, 33)), tri(*P(4, 35.5)), tri(*P(-7, 30)), tri(*P(-7, 33))]
    B += [pas(*P(4, 24), *P(-4, 30)), run(*P(-4, 30.5), *P(-9, 19)), shot(*P(-9, 19), *P(-12, 1.6))]
    return B, CW, H, 'The coach plays a diagonal ball. Open your hips, drive about 10 yards and finish into the angled corner goal.'

@d('breakaway-decision-game')
def _():
    k = 10.0; CW = 440; W = 40; L = 36
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 40 x 36 yds, half field')
    B += [sgoal(*P(-12, 0.6), True), sgoal(*P(W/2 - 0.6, 5), False)]
    B += [gkr(*P(-12, 2.2)), gkr(*P(W/2 - 2.2, 5))]
    B += [mann(*P(4, 24)), ball2(*P(5.6, 24.6)), tri(*P(-2, 20))]
    B += [run(*P(-2, 20), *P(-9, 8)), run(*P(-2, 20), *P(12, 8))]
    return B, CW, H, 'One attacker, two goals with keepers. Scan early and commit to the goal that gives the best angle.'

@d('finishing-chaos-game')
def _():
    k = 8.5; CW = 440; W = 44; L = 40
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 44 x 40 yds, half field')
    B += [sgoal(*P(-12, 0.6), True), sgoal(*P(W/2 - 0.6, 6), False), gkr(*P(-12, 2.4)), gkr(*P(W/2 - 2.4, 6))]
    B += [tri(*P(-8, 16)), tri(*P(2, 14)), tri(*P(-1, 22)), tri(*P(10, 20)), rc(*P(-4, 12)), rc(*P(6, 18)), rc(*P(-6, 20)), rc(*P(12, 12)), ball2(*P(3.6, 14.4))]
    B += [mann(*P(-18, 30)), pas(*P(-8, 16), *P(-10, 3.4))]
    return B, CW, H, 'Two goals in the corners with keepers. The coach feeds random balls: throw-ins, rebounds, second balls.'

for slug, f in DRAW.items():
    if WANT and slug not in WANT: continue
    body, CW_, H_, cap = f()
    render(slug, CW_, H_, body)
    print(slug, '|', cap)
