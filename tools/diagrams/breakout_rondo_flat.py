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
def zbox(P, u0, v0, u1, v1):
    a, b = P(u0, v0), P(u1, v1)
    return (f'<rect x="{a[0]}" y="{a[1]}" width="{b[0]-a[0]}" height="{b[1]-a[1]}" fill="{ZONE}" stroke="{LINE}" stroke-width="1.5" stroke-dasharray="5 4"/>'
            + ''.join(smallcone(*P(u, v)) for u in (u0, u1) for v in (v0, v1)))

def small_base(stage):
    k = 11.0; CW = 440; W = 25; L = 25
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 25 x 25 yds, rondo box about 8 x 8')
    B += [zbox(P, -4, 8.5, 4, 16.5), pugg(*P(0, 0), True), pugg(*P(0, L), False)]
    return B, P, CW, H

@d('breakout-rondo-4v1-1')
def _():
    B, P, CW, H = small_base(1)
    B += [tri(*P(0, 7.6)), tri(*P(-5, 12.5)), tri(*P(5, 12.5)), tri(*P(0, 17.6)), rc(*P(-0.4, 12.6)),
          rc(*P(-7.5, 3.5)), rc(*P(7.5, 3.5)), rc(*P(11, 6)), rc(*P(-9, 21)), rc(*P(9, 21.5))]
    B += [pas(*P(0, 7.6), *P(-5, 12.5)), pas(*P(-5, 12.5), *P(0, 17.6)), ball2(*P(2, 7.6))]
    return B, CW, H, 'Rondo: the four keep it from the one defender inside the box. Connect 10 passes for a point.'

@d('breakout-rondo-4v1-2')
def _():
    B, P, CW, H = small_base(2)
    B += [tri(*P(0, 8)), tri(*P(-5.5, 12.5)), tri(*P(6, 11)), tri(*P(1, 18)), rc(*P(-1.6, 11.8)),
          rc(*P(-7.5, 3.5)), rc(*P(7.5, 3.5)), rc(*P(11, 6)), rc(*P(-9, 21)), rc(*P(9, 21.5))]
    B += [pas(*P(-1.6, 11.8), *P(7.5, 3.5)), shot(*P(7.5, 3.5), *P(1.2, 0.4)), ball2(*P(-3.4, 12.6))]
    B += [gh(*P(-6, 6.5)), run(*P(-5.5, 12.5), *P(-6, 6.5)), gh(*P(5, 6.5)), run(*P(6, 11), *P(5, 6.5))]
    return B, CW, H, 'The defender wins it, passes out and joins the five outside: six attack the four, who drop back to defend. Either goal counts.'

def big_base():
    k = 9.5; CW = 440; W = 30; L = 40
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 30 x 40 yds, rondo box about 15 x 15')
    B += [zbox(P, -7.5, 21.5, 7.5, 36.5), pugg(*P(-6, 0), True), pugg(*P(6, 0), True), pugg(*P(-6, L), False), pugg(*P(6, L), False)]
    return B, P, CW, H

@d('breakout-rondo-5v2-1')
def _():
    B, P, CW, H = big_base()
    B += [tri(*P(0, 37.4)), tri(*P(-8.6, 29)), tri(*P(8.6, 29)), tri(*P(1.5, 20.4)), tri(*P(-1.2, 29.6)),
          rc(*P(-3, 26.6)), rc(*P(3.6, 32)), rc(*P(-8, 9)), rc(*P(8, 9)), rc(*P(0, 4))]
    B += [pas(*P(0, 37.4), *P(-8.6, 29)), pas(*P(-8.6, 29), *P(-1.2, 29.6)), pas(*P(-1.2, 29.6), *P(1.5, 20.4)), ball2(*P(2.4, 37.4))]
    return B, CW, H, 'Rondo: five keep it from two defenders in the box. Eight passes in a row earns the breakout.'

@d('breakout-rondo-5v2-2')
def _():
    B, P, CW, H = big_base()
    B += [tri(*P(0, 22.4)), tri(*P(-8.6, 24)), tri(*P(8.6, 24)), tri(*P(0, 30.4)), tri(*P(-3, 17)), tri(*P(11, 36)),
          rc(*P(-3, 26.6)), rc(*P(3.6, 28)), rc(*P(-8, 9)), rc(*P(8, 9)), rc(*P(0, 4)), rc(*P(-11, 14))]
    B += [pas(*P(0, 22.4), *P(-3, 17)), shot(*P(-3, 17), *P(-6, 0.8))]
    B += [run(*P(-8.6, 22.6), *P(-9.6, 16)), run(*P(8.6, 22.6), *P(8.4, 15)), run(*P(10, 35), *P(8, 28))]
    return B, CW, H, 'Eight passes: the five break into the bigger space, a waiting teammate joins, and it is six against six until a goal or the ball goes out.'

for slug, f in DRAW.items():
    if WANT and slug not in WANT: continue
    body, CW_, H_, cap = f()
    render(slug, CW_, H_, body)
    print(slug, '|', cap)
