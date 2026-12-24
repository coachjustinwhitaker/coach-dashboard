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

@d('scan-and-find-the-free-player')
def _():
    k = 17.0; CW = 440; W = 14; L = 14
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'about 10 to 12 yds apart')
    A = P(-5, 3); Bp = P(5, 3); F = P(0, 9.5); C = P(0, 12.5)
    B += [tri(*A), tri(*Bp), tri(*C), rc(*F) if False else tri(*P(0, 8.2)), ball2(A[0]-14, A[1]+4), ball2(Bp[0]+14, Bp[1]+4)]
    B += [pas(*A, *P(-0.5, 7.6)), pas(*P(0.4, 7.6), *C)]
    return B, CW, H, 'Two outer players start with a ball. A passes in, the middle player scans and passes to the outer player with no ball.'

@d('soccer-tennis')
def _():
    k = 17.0; CW = 440; W = 8; L = 16
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W * 1.6, L, 'about 8 x 16 yds with a net')
    nx0 = P(-W*0.8, L/2); nx1 = P(W*0.8, L/2)
    B.append(f'<line x1="{nx0[0]}" y1="{nx0[1]}" x2="{nx1[0]}" y2="{nx1[1]}" stroke="#1F2A33" stroke-width="5"/>')
    B += [tri(*P(-2.5, 12.5)), tri(*P(2.5, 14)), rc(*P(-2.5, 3.5)), rc(*P(2.5, 2)), ball2(*P(-1.4, 12.2))]
    B += [f'<path d="M{P(-2.5,12.5)[0]},{P(-2.5,12.5)[1]-10} Q{P(0,2)[0]},{P(0,2)[1]} {P(1.5,4)[0]},{P(1.5,4)[1]}" fill="none" stroke="#1F2A33" stroke-width="2.5" stroke-dasharray="6 4"/>']
    return B, CW, H, 'Two against two across the net. The ball must land on the other side without being controlled. One bounce allowed.'

@d('mine')
def _():
    k = 17.0; CW = 440; W = 14; L = 16
    set_size(k, 42, CW)
    B, P, X, Y, H = area(k, CW, W, L, 'players start about 8 yds from the hoop')
    hx, hy = P(0, 4)
    B.append(f'<circle cx="{hx}" cy="{hy}" r="13" fill="none" stroke="#E8731C" stroke-width="4"/>')
    B += [mann(*P(0, 1.2)), ball2(hx, hy)]
    B += [tri(*P(-2.6, 12.5)), tri(*P(-2.6, 14)), rc(*P(2.6, 12.5)), rc(*P(2.6, 14))]
    B += [run(*P(-2.6, 12.2), *P(-0.9, 4.9)), run(*P(2.6, 12.2), *P(0.9, 4.9))]
    return B, CW, H, 'The coach serves into the hoop. Both players sprint. The one who wins it shields inside the hoop for 5 seconds.'

for slug, f in DRAW.items():
    if WANT and slug not in WANT: continue
    body, CW_, H_, cap = f()
    render(slug, CW_, H_, body)
    print(slug, '|', cap)
