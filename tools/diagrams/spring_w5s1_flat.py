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

@d('offset-shoot-and-chase')
def _():
    k = 7.2; CW = 440; W = 50; L = 55
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 50 x 55 yds, goals offset about 18 yds')
    B += [netgoal(*P(9, 0), 8 * k, 11, True), gkr(*P(9, 1.2)), netgoal(*P(-9, L), 8 * k, 11, False)]
    B += [tri(*P(7, 46)), tri(*P(9.5, 50)), tri(*P(4.5, 50)), rc(*P(-12, 4)), rc(*P(-15, 8)), rc(*P(-9, 8))]
    B += [drib(*P(7, 46), *P(8, 18)), shot(*P(8.2, 14), *P(9, 1.6)), ball2(*P(10, 45.6))]
    B += [run(*P(8, 20), *P(-7, 40)), drib(*P(-12, 4), *P(-9, 26)), gh(*P(-6, 41))]
    return B, CW, H, 'A dribbles up and shoots on the top goal. As soon as A shoots, B starts toward the other goal and A sprints back to close B down.'

@d('second-ball-competition')
def _():
    k = 22.0; CW = 440; S = 10
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, S, S, 'about 10 x 10 yds')
    B += [pugg(*P(0, 0), True), pugg(*P(0, S), False)]
    B += [tri(*P(-5.6, 3)), tri(*P(1.6, 6.6)), tri(*P(5.6, 5)), rc(*P(-3, 4.2)), rc(*P(4, 3)), rc(*P(-5.6, 8))]
    B += [ball2(*P(0.4, 5)), mann(*P(-8, 4.5), 1.0)]
    B += [pas(*P(-8, 4.5), *P(0, 5.0))]
    return B, CW, H, 'The coach serves into the middle. The first player to win it attacks one of the two small goals.'

@d('four-line-split')
def _():
    k = 10.5; CW = 440; W = 30; L = 36
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 30 x 36 yds')
    B += [netgoal(*P(0, 0), 8 * k, 11, True), netgoal(*P(0, L), 8 * k, 11, False), gkr(*P(0, 1.2)), gkb(*P(0, L - 1.2))]
    # Line 1 (blue) v=5, Line 2 (red) v=13, Line 3 (blue) v=23, Line 4 (red) v=31
    for v in (7, 23): B += [tri(*P(u, v)) for u in (-9, 0, 9)]
    for v in (15, 31): B += [rc(*P(u, v)) for u in (-9, 0, 9)]
    B += [pas(*P(-9, 7), *P(-9, 23)), pas(*P(-9, 23), *P(0, 7)), shot(*P(0, 7), *P(0, 1.6)), ball2(*P(-11, 6.4))]
    return B, CW, H, 'Blue splits the ball from the first line to the third, plays it back, then turns and shoots. Red steps in to intercept and does the same at the other end.'

for slug, f in DRAW.items():
    if WANT and slug not in WANT: continue
    body, CW_, H_, cap = f()
    render(slug, CW_, H_, body)
    print(slug, '|', cap)
