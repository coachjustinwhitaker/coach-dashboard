# Full-Field Scrimmage (Dec 17). Run: python3 group5_flat.py
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
WANT5 = set(sys.argv[1:]); sys.argv = sys.argv[:1] + ['__none__']
src = open(os.path.join(HERE, 'group3_flat.py')).read().split('for slug, f in DRAW.items():')[0]
exec(src)
DRAW = {}

def full_field(k, CW, top=40, W=64, L=100):
    """Both goals, halfway line and circle. We attack up."""
    X = (CW - W * k) / 2; Y = top
    P = lambda u, v: (X + (W / 2 + u) * k, Y + v * k)
    cx = X + W * k / 2; bot = Y + L * k
    B = [f'<rect x="{X-14}" y="{Y-24}" width="{W*k+28}" height="{L*k+48}" fill="{FIELD}"/>',
         wr(X, Y, W * k, L * k),
         wl(X, Y + L / 2 * k, X + W * k, Y + L / 2 * k),
         f'<circle cx="{cx}" cy="{Y+L/2*k}" r="{10*k}" fill="none" stroke="#fff" stroke-width="3"/>',
         f'<circle cx="{cx}" cy="{Y+L/2*k}" r="2.5" fill="#fff"/>']
    for top_end in (True, False):
        y0 = Y if top_end else bot
        s = 1 if top_end else -1
        B += [wr(cx - 22 * k, y0 if top_end else y0 - 18 * k, 44 * k, 18 * k),
              wr(cx - 10 * k, y0 if top_end else y0 - 6 * k, 20 * k, 6 * k),
              f'<circle cx="{cx}" cy="{y0+s*12*k}" r="2" fill="#fff"/>',
              netgoal(cx, y0, 8 * k, 12, top_end)]
    return B, P, X, Y, int(bot + 24)

@lambda f: DRAW.__setitem__('full-field-scrimmage', f) or f
def _():
    k = 4.2; CW = 400
    set_size(k, 42, CW)
    B, P, X, Y, H = full_field(k, CW, top=46)
    # Them (red): keeper and a 4-4-2, defending the top goal.
    reds = [(-22, 23), (-8, 21.5), (8, 21.5), (22, 23), (-22, 35), (-8, 33.5), (8, 33.5), (22, 35), (-6, 45), (6, 45)]
    # Us (blue): keeper and a 3-5-2 in game positions, attacking up. Your own shape works the same.
    blues = [(-14, 78.5), (0, 79.5), (14, 78.5), (-26, 64), (-9, 68), (9, 68), (26, 64), (0, 61), (-7, 55), (7, 55)]
    B += [gkr(*P(0, 3.4))] + [rc(*P(u, v)) for u, v in reds]
    B += [gkb(*P(0, 96.6))] + [tri(*P(u, v)) for u, v in blues]
    return B, CW, H, 'Full field, two full-size goals with keepers, up to 11v11. Players line up in their game positions; we attack up.'

for slug, f in DRAW.items():
    if WANT5 and slug not in WANT5: continue
    body, CW_, H_, cap = f()
    render(slug, CW_, H_, body)
    print(slug, '|', cap)
