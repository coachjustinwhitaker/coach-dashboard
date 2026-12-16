# Diagram batch, Dec 16: the 3v3, 4v4 and 5v4 opening games, drawn from their text.
# All share one base: a field about 30 wide by 35 long (U12 and U14 size), a mini goal at each end, no keepers.
# Blue attacks up the page. Run: python3 group2_flat.py [slug ...]   (no slug: all)
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
sys.argv = sys.argv[:1] + [a for a in sys.argv[1:]]
WANT = set(sys.argv[1:])
os.environ.setdefault('V', 'none')
exec(open(os.path.join(HERE, 'group1_flat.py')).read().split("\nV = os.environ.get('V', 'jokers')")[0])

AW, AL = 30, 35
k = 11.0; CW = 440
set_size(k, 42, CW)
X = (CW - AW * k) / 2; Y = 46
P = lambda u, v: (X + (AW / 2 + u) * k, Y + v * k)     # u from the middle, v from the top end line
H = int(Y + AL * k + 24 + 46)

def base(goals=((0,),), lines=()):
    B = [f'<rect x="{X-24}" y="{Y-30}" width="{AW*k+48}" height="{AL*k+30+24+36}" rx="14" fill="{GRASS}"/>',
         f'<rect x="{X}" y="{Y}" width="{AW*k}" height="{AL*k}" fill="none" stroke="{LINE}" stroke-width="1.5" stroke-dasharray="6 5"/>',
         edge(CW / 2, Y + AL * k + 44, 'about 30 x 35 yds')]
    for u, v in ((-15, 0), (15, 0), (-15, AL), (15, AL)): B.append(smallcone(*P(u, v)))
    for v in lines:   # marked lines the rules depend on: thin grey dashed, a cone at each end
        B += [f'<line x1="{P(-15,v)[0]}" y1="{P(0,v)[1]}" x2="{P(15,v)[0]}" y2="{P(0,v)[1]}" stroke="#4C606A" stroke-width="1.2" stroke-dasharray="4 5"/>',
              smallcone(*P(-15, v)), smallcone(*P(15, v))]
    us = goals[0]
    for u in us: B += [pugg(*P(u, 0), True), pugg(*P(u, AL), False)]
    return B

def blue_ball(u, v): return ball2(*P(u + 1.3, v + 1.1))
GAMES = {}
def game(slug):
    def deco(f): GAMES[slug] = f; return f
    return deco

@game('3v3-beat-your-player-bonus')
def _():
    B = base()
    B += [rc(*P(-6, 9)), rc(*P(5, 12)), rc(*P(-1, 20)),
          tri(*P(-4, 26)), tri(*P(8, 21)), tri(*P(-10, 16))]
    B += [drib(*P(-4, 25.4), *P(-3.5, 16.5)), drib(*P(-3.5, 16.5), *P(1.5, 12.5)),  # take on the defender and go past
          shot(*P(1.5, 12), *P(0, 0.8)), blue_ball(-4, 26)]
    return B, 'Blue beats the defender with a dribble and scores within five seconds: the goal counts double.'

@game('3v3-four-goals')
def _():
    B = base(goals=((-6, 6),))
    B += [rc(*P(-6, 6)), rc(*P(-2, 13)), rc(*P(7, 18)),
          tri(*P(-8, 15)), tri(*P(2, 22)), tri(*P(9, 9))]
    B += [drib(*P(-8, 14.4), *P(-7, 10.2)), pas(*P(-7, 9.8), *P(8.6, 8.4)),
          shot(*P(9, 8.4), *P(6, 0.8)), blue_ball(-8, 15)]
    return B, 'Red closes the near goal, so Blue switches it and scores in the open one.'

@game('3v3-protect-it-for-three')
def _():
    B = base()
    B += [rc(*P(-3, 18)), rc(*P(7, 14)), rc(*P(-9, 10)),
          tri(*P(-2, 22)), tri(*P(9, 25)), tri(*P(-11, 27))]
    B += [run(*P(-2, 21.4), *P(-2.8, 18.8)),                     # step in and win it
          pas(*P(-3, 19.6), *P(8.4, 24.4)),                     # pass to the free teammate to keep it
          ball2(*P(-1.6, 17.6))]
    return B, 'Blue wins it and keeps it by passing to the free teammate. Three seconds on the ball is a point.'

@game('4v4-open-space-drive')
def _():
    B = base(lines=(AL / 2,))
    B += [rc(*P(-8, 12)), rc(*P(5, 10)), rc(*P(-2, 4)), rc(*P(9, 15.6)),
          tri(*P(-3, 27)), tri(*P(8, 24)), tri(*P(-10, 23)), tri(*P(2, 31))]
    B += [drib(*P(-3, 26.4), *P(-2.5, 14.5)), blue_ball(-3, 27)]
    return B, 'Red waits behind the halfway line while Blue has it in its own half, so Blue drives into the open grass.'

@game('3v3-pick-up-your-player')
def _():
    B = base()
    B += [rc(*P(-7, 20)), rc(*P(4, 24)), rc(*P(10, 17)),
          tri(*P(-1, 14), '1'), tri(*P(7, 15), '2'), tri(*P(13, 9), '3')]
    reds = [(-7, 20, '1'), (4, 24, '2'), (10, 17, '3')]
    B = [b for b in B]
    B += [f'<text x="{P(u,v)[0]}" y="{P(u,v)[1]+4}" font-size="8" font-weight="800" fill="#fff" text-anchor="middle">{t}</text>' for u, v, t in reds]
    B += [ball2(*P(-5.8, 21.2)),
          run(*P(-1, 14.6), *P(-6, 22.8)), run(*P(7, 15.6), *P(6.2, 26.4)), run(*P(13, 9.6), *P(10.4, 19.8))]
    return B, 'Blue loses it and every Blue player finds the Red with their number, close and goal side.'

@game('3v3-pressure-and-cover')
def _():
    B = base()
    B += [rc(*P(-2, 16)), rc(*P(-10, 13)), rc(*P(8, 14)),
          tri(*P(-1, 24)), tri(*P(-8, 27)), tri(*P(7, 25))]
    B += [ball2(*P(-0.6, 17.2)),
          run(*P(-1, 23.4), *P(-1.6, 19.2)),                     # first defender presses the ball
          run(*P(-8, 26.4), *P(-4.6, 22.6))]                     # cover: behind and to the side
    return B, 'One Blue presses the ball, a teammate covers behind and to the side.'

@game('4v4-do-not-dive-in')
def _():
    B = base()
    B += [rc(*P(-2, 15)), rc(*P(-11, 12)), rc(*P(9, 11)), rc(*P(3, 6)),
          tri(*P(-2, 26)), tri(*P(-9, 28)), tri(*P(8, 27)), tri(*P(2, 32))]
    B += [ball2(*P(-0.6, 16.2)),
          run(*P(-2, 25.4), *P(-1.6, 21)),                       # close down, stop short, stay on your feet
          drib(*P(-1.4, 16.6), *P(-9, 20))]                      # shown wide, away from goal
    return B, 'Blue closes down, stops short and shows the attacker wide instead of diving in.'

@game('4v4-two-in-the-final-third')
def _():
    B = base(lines=(AL / 3, AL * 2 / 3))
    B += [rc(*P(-6, 6)), rc(*P(5, 5)), rc(*P(-1, 10)), rc(*P(9, 9.5)),
          tri(*P(-4, 9)), tri(*P(6, 8)), tri(*P(-8, 15.5)), tri(*P(4, 18))]
    B += [pas(*P(4, 17.4), *P(-3.6, 9.8)), shot(*P(-3.8, 8.4), *P(-0.8, 0.8)), blue_ball(4, 18)]
    return B, 'Two Blue in the final third, two behind it. A pass in from behind and a finish.'

@game('3v3-win-it-back-in-five')
def _():
    B = base()
    B += [rc(*P(-3, 15)), rc(*P(8, 21)), rc(*P(-10, 9)),
          tri(*P(-6, 11)), tri(*P(3, 10)), tri(*P(9, 14))]
    B += [ball2(*P(-1.6, 16.2)),
          run(*P(-6, 11.6), *P(-3.8, 14)), run(*P(3, 10.6), *P(-1.6, 13.8))]   # lose it, two press straight away
    return B, 'Blue just lost it. Two Blue press straight away to win it back inside five seconds.'

@game('4v4-win-it-and-go')
def _():
    B = base()
    B += [rc(*P(-2, 22)), rc(*P(-9, 28)), rc(*P(8, 29)), rc(*P(3, 13)),
          tri(*P(-2, 19)), tri(*P(-9, 14)), tri(*P(7, 17)), tri(*P(1, 31))]
    B += [drib(*P(-2, 18.4), *P(-3, 11)), pas(*P(-3, 10.4), *P(6.6, 7.2)), run(*P(7, 16.4), *P(7, 7.6)),
          shot(*P(7, 6.8), *P(1, 0.8)), blue_ball(-2, 19)]
    return B, 'Blue wins it and goes forward at once: a carry, a pass into the run and a finish inside eight seconds.'

@game('3v3-everybody-plays')
def _():
    B = base()
    B += [rc(*P(-5, 9)), rc(*P(6, 11)), rc(*P(0, 20)),
          tri(*P(-8, 26), '1'), tri(*P(6, 22), '2'), tri(*P(-2, 13), '3')]
    B += [pas(*P(-8, 25.4), *P(5.4, 22)), num(*P(-1, 25.4), '1'),
          pas(*P(6, 21.4), *P(-1.6, 13.6)), num(*P(4.6, 17), '2'),
          shot(*P(-2, 12.4), *P(0, 0.8)), blue_ball(-8, 26)]
    return B, 'All three Blue touch it before the goal counts.'

@game('3v3-give-and-go-bonus')
def _():
    B = base()
    B += [rc(*P(1, 17)), rc(*P(8, 12)), rc(*P(-9, 8)),
          tri(*P(-3, 24)), tri(*P(6, 19)), tri(*P(-11, 21))]
    B += [pas(*P(-3, 23.4), *P(5.4, 19.4)), run(*P(-3.6, 23.2), *P(-2, 12.6)),
          pas(*P(5.6, 18.6), *P(-1.6, 12.8)), shot(*P(-1.8, 12), *P(0, 0.8)), blue_ball(-3, 24)]
    return B, 'Pass, run past the defender, get it back and score: the goal counts double.'

@game('4v4-pass-and-move')
def _():
    B = base()
    B += [rc(*P(-6, 14)), rc(*P(6, 13)), rc(*P(0, 6)), rc(*P(-11, 22)),
          tri(*P(-7, 26)), tri(*P(6, 24)), tri(*P(-1, 18)), tri(*P(10, 9))]
    B += [pas(*P(-7, 25.4), *P(5.4, 24)), run(*P(-7.2, 25.2), *P(-4, 18.4)),
          pas(*P(6, 23.4), *P(-3.6, 18.6)), run(*P(6.4, 23.6), *P(9.6, 16)), blue_ball(-7, 26)]
    return B, 'After every pass the passer moves into new space.'

@game('4v4-use-the-width')
def _():
    B = base()
    for u0 in (-15, 10):
        x0, _ = P(u0, 0)
        B.insert(1, f'<rect x="{x0}" y="{Y}" width="{5*k}" height="{AL*k}" fill="{ZONE}"/>')
    for u in (-10, 10):
        B += [f'<line x1="{P(u,0)[0]}" y1="{Y}" x2="{P(u,0)[0]}" y2="{Y+AL*k}" stroke="#4C606A" stroke-width="1.2" stroke-dasharray="4 5"/>',
              smallcone(*P(u, 0)), smallcone(*P(u, AL))]
    B += [rc(*P(-4, 11)), rc(*P(4, 13)), rc(*P(0, 5)), rc(*P(6, 21)),
          tri(*P(-2, 22)), tri(*P(12.5, 17)), tri(*P(-6, 16)), tri(*P(3, 28))]
    B += [pas(*P(-2, 21.4), *P(12, 17.6)), drib(*P(12.5, 16.4), *P(12.5, 9.5)),
          pas(*P(12, 9), *P(3.6, 6.4)), run(*P(-6, 15.4), *P(3, 7)), shot(*P(3, 6.2), *P(0.6, 0.8)), blue_ball(-2, 22)]
    return B, 'A Blue in the side lane gets it and plays it back inside. Red cannot enter the lane.'

@game('5v4-with-a-floater')
def _():
    B = base()
    B += [rc(*P(-6, 13)), rc(*P(5, 12)), rc(*P(0, 5)), rc(*P(-10, 22)),
          tri(*P(-2, 25)), tri(*P(9, 21)), tri(*P(-9, 17)), tri(*P(4, 30)),
          tri(*P(1, 17), col=YEL, tc=LINE)]
    B += [pas(*P(-2, 24.4), *P(0.6, 17.6)), pas(*P(1.4, 16.6), *P(8.4, 20.4)),
          drib(*P(9, 20.4), *P(8, 10)), shot(*P(7.6, 9.4), *P(1, 0.8)), blue_ball(-2, 25)]
    return B, 'The floater (yellow) plays for whoever has the ball and never scores.'

@game('3v3-4v4-ssg')
def _():
    B = base()
    B += [pile(*P(3.4, -1.7)), pile(*P(3.4, AL + 1.0))]            # backup balls beside each mini goal
    B += [rc(*P(-6, 9)), rc(*P(6, 12)), rc(*P(-2, 20)), rc(*P(3.6, 1.6)),
          tri(*P(-9, 17)), tri(*P(9, 22)), tri(*P(1, 27)), tri(*P(10, 6))]
    off = P(12.5, -1.4)
    B += [ball2(*off), run(*P(10, 5.4), off[0] - 6, off[1] + 8),     # Blue shot it wide: the shooter goes to get it
          drib(*P(3.4, 2.4), *P(1, 11.5)), ball2(*P(4.9, 2.6))]                          # Red grabs a backup ball and goes, numbers up
    return B, 'Blue shoots it well wide. The shooter goes to get it while Red takes a backup ball by the goal and attacks four against three.'

for slug, f in GAMES.items():
    if WANT and slug not in WANT: continue
    body, cap = f()
    render(slug, CW, H, body)
    print(slug, '|', cap)
