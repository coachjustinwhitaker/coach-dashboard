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

def neu(x, y):
    return f'<circle cx="{x}" cy="{y}" r="9" fill="#F2C230" stroke="#fff" stroke-width="2"/>'
def sgoal(x, y, horiz=True):
    w, h = (34, 10) if horiz else (10, 34)
    return f'<rect x="{x-w/2}" y="{y-h/2}" width="{w}" height="{h}" rx="2" fill="#fff" stroke="#1F2A33" stroke-width="3"/>'

@d('play-through-the-neutral')
def _():
    k = 10.5; CW = 440; W = 30; L = 40
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 30 x 40 yds, three zones')
    for v in (L/3, 2*L/3):
        a = P(-W/2, v); b = P(W/2, v)
        B.append(f'<line x1="{a[0]}" y1="{a[1]}" x2="{b[0]}" y2="{b[1]}" stroke="#fff" stroke-width="3"/>')
    B += [pugg(*P(0, 0), True), pugg(*P(0, L), False)]
    B += [neu(*P(-6, L/3)), neu(*P(7, 2*L/3))]
    B += [tri(*P(-3, 33)), tri(*P(-9, 29)), tri(*P(2, 30)), rc(*P(-4, 21)), rc(*P(5, 20)), rc(*P(0, 9)), ball2(*P(-1.8, 33.3))]
    B += [pas(*P(-3, 33), *P(6.4, 27.2)), run(*P(-9, 29), *P(-9, 16))]
    return B, CW, H, 'To move up a zone the ball goes through the neutral on that line. Then run into the next zone.'

@d('corner-box-goals')
def _():
    k = 13.5; CW = 440; S = 25
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, S, S, 'about 25 x 25 yds')
    for (u, v) in ((-S/2, 0), (S/2, S)):
        sx = -1 if u < 0 else 1
        x0, y0 = P(u, v)
        w = 5 * k
        rx = x0 if sx > 0 else x0
        B.append(f'<rect x="{(x0 if sx>0 else x0)-(w if sx>0 else 0)}" y="{y0 if v==0 else y0-w}" width="{w}" height="{w}" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="5 4"/>')
    B += [sgoal(*P(-S/2+2.2, 2.2), True), sgoal(*P(S/2-2.2, S-2.2), True)]
    B += [tri(*P(7, 20)), tri(*P(0, 17)), tri(*P(-8, 8)), rc(*P(-3, 6)), rc(*P(3, 12)), rc(*P(-8, 16)), ball2(*P(8.4, 20.2))]
    B += [pas(*P(7, 20), *P(0, 17.3)), pas(*P(0, 17), *P(-8, 8.4))]
    return B, CW, H, 'The ball must go into the corner zone before a one-touch finish. No shots from outside the zone.'

@d('numbers-forward')
def _():
    k = 13.5; CW = 440; W = 20; L = 25
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 20 x 25 yds')
    B += [pugg(*P(-4.5, 0), True), pugg(*P(4.5, 0), True), pugg(*P(-4.5, L), False), pugg(*P(4.5, L), False)]
    ty = P(0, L/3)[1]
    B.append(f'<line x1="{P(-W/2,L/3)[0]}" y1="{ty}" x2="{P(W/2,L/3)[0]}" y2="{ty}" stroke="#fff" stroke-width="3" stroke-dasharray="6 4"/>')
    B += [tri(*P(-6, 5)), tri(*P(2, 6)), tri(*P(7, 4)), tri(*P(0, 15)), rc(*P(-3, 3.5)), rc(*P(4, 3)), rc(*P(0, 9)), rc(*P(-6, 16)), ball2(*P(2.8, 6.2))]
    B += [pas(*P(0, 15), *P(-6, 5.4)), shot(*P(-6, 5), *P(-4.5, 0.8))]
    return B, CW, H, 'Score with 3 or more teammates in the attacking third (dashed line) and the goal counts double.'

@d('the-pit')
def _():
    k = 13.5; CW = 440; S = 18
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, S, S, 'about 15 to 20 yds')
    B += [sgoal(*P(0, 0.6), True), sgoal(*P(0, S-0.6), True), sgoal(*P(-S/2+0.6, S/2), False), sgoal(*P(S/2-0.6, S/2), False)]
    B += [tri(*P(-6, 9)), tri(*P(0, 9)), tri(*P(6, 9)), rc(*P(0, 3.5)), rc(*P(-1, 12.5)), rc(*P(0, 15.5)), ball2(*P(-6, 10.3))]
    B += [pas(*P(-6, 9), *P(0, 9)), pas(*P(0, 9), *P(6, 9))]
    return B, CW, H, 'Blue works the ball from one side to the other through the middle player. Red presses, delays and intercepts.'

for slug, f in DRAW.items():
    if WANT and slug not in WANT: continue
    body, CW_, H_, cap = f()
    render(slug, CW_, H_, body)
    print(slug, '|', cap)
