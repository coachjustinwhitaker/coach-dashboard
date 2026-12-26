# Diagram tools

**Last step for every diagram (Dec 24):** `python3 tools/diagrams/restyle.py drawing.svg diagrams/new-name.png`. The scripts still draw in their first colors and 3 yard players; `restyle.py` turns the .svg into the finished 2400 px picture in the Fieldwork colors with 3.5 yard players and rounded corners, and nudges players that would touch. Don't put a script's own .png in the app. Change the look in `restyle.py`, not in the scripts.

Draws activity diagrams in the house style. The rules are in the Methodology project doc `claude/diagram-style-guide.md`.

Player size (Dec 12): small grids (squares, rondos, up to about 20 yds) draw players about 60 px on the 1200 px image. Everything bigger, with or without field lines, draws players 3 yards across, never more than about 42 px. Each script sets its size near the top (`_sc(...)` or `SC=`).

- `squares_flat.py`: the four Square Passing variations at the anywhere size. Writes `sqsize75_1..4.png`.
- `end_zones_flat.py`: 3v3 With End Zones (zoned grid, 30 yds wide, players at the cap). Writes `ez75.png`.
- `four_v_two_flat.py`: 4v2 to Goal on the field (real goal, 6-yard and 18-yard boxes, spot and arc to scale, 8 px per yard), players at the field cap. Writes `42size.png`.
- `low_block_switch_flat.py`: Low Block Switch, three stages on a full half field (80 by 60 yds, 5.5 px per yard), players 3 yards. Writes `lbsA/B/C.png`; run with `CURVE=1` for stage 3 with the curved run (`lbsCcurve.png`, the one in the app).
- `six_v_three_flat.py`: Time the Run (6v3 Combination Overload), with Yellow moving it wide and a Blue run, end of the field cropped to about 36 yards, 6 px per yard, players 3 yards, yellow triangle neutrals. Writes `6v3-overload.png`.

Run anywhere: `python3 <script>` (needs Python and Playwright with Chromium). Each writes an .svg and a 1200 px wide .png here. Copy the .png into `diagrams/` under a new file name (the app keeps old copies offline, so never reuse a name), then point the activity's `diagram` at it. Then run `python3 tools/diagrams/make_thumbs.py` for the small copy lists show, and `python3 tools/diagrams/make_home_thumbs.py` for the close-up Home shows.

Start a new diagram by copying the closest one and editing positions. The symbol functions (blue, red, tri, gk, cone, netgoal, pas, run, ghost, lab, coach, balls) carry the style; don't restyle them per diagram.
- `drive_two_lanes_flat.py`: Drive With Two Wide Lanes on a half field flipped so Blue's real goal is at the bottom (Blue attacks up), portable goal at the bottom of the center circle, lanes 18 yds wide and 47 long. `V=plain` draws setup only. Writes `drive-center.png`.

Dribble lines taper into a straight tip so the arrowhead sits on the line (Dec 12).
- `check_in_check_away_flat.py`: Check In, Check Away, Finish. Box and goal cropped tight (8 px per yard), players at the field cap, mirrored setups, the in-between case drawn on the left. Writes `cico.png`.

- `back_to_back_goals_flat.py`: 4v4 Back to Back Goals, turned so Blue attacks up, no field lines, players at the cap (big area), dashed split line, area size label. Writes `b2b.png`.

- `two_lines_finish_flat.py`: 2 Lines vs GK Combination Finish, left side only, numbered players (order of first touch) and numbered passes 1 to 5. Writes `twolines.png`.

- `wide_outlets_flat.py`: 1v1 + Two Active Wide Outlets + GK. Dribble at the defender, wall pass with the right outlet, finish. No pass numbers. Writes `outlets.png`.

- `corner_loop_flat.py`: Corner: The Loop, from the right, real box scale, touchline about 35 yds from the middle of the goal. Has `curve_pas` for a lofted delivery. Writes `loop.png`.

- `corners_flat.py`: Corner: The Bus Queue (`V=bus`) and Corner: Inward Loop (`V=inward`), same layout as The Loop. Writes `bus.png` and `inward.png`.

- `rondo_release_flat.py`: 6v2 Rondo Release to Finish. Whole width of the field to 45 yds, lanes tinted, grid dashed with cones, Puggs on the grid's bottom line. Writes `rondo.png`.

- `rondo_4v1_flat.py`: Rondo (4v1), about 10 by 10, small-grid player size, one pass and one slide along a line. Writes `r41.png`.

- `rondo_5v1_flat.py`: Rondo 5v1, about 12 by 12, into the middle player and out the far side. Writes `r51.png`.

- `rondo_6v2_flat.py`: Rondo 6v2, about 15 by 15, no numbers, split pass into a central player and forward. Writes `r62.png`.

- `finishing_circuit_flat.py`: Finishing Circuit, the box cropped tight, three serves into one goal, check away and back for 3 and 6. Writes `fc.png`.

- `batch1_flat.py`: set `V=otce` for One-Two, Correction Touch, Engage (dribble round the inside of 2, curled shot) or `V=wallpass` for Wall Pass Combo Finish (players 1, 2, 3; pass numbers kept). `V=straight1`, `straight2`, `straight3` draw Straight Finishing, one image per shot (shot outline, run back behind the dummy). Writes `<V>.png`. Also holds earlier symbol and square-passing drafts.

- `linebreak_flat.py`: 3v2 Line-Break and Wide Finish as two swipe images, Phase 1 and Phase 2. Writes `linebreak-1.png` and `linebreak-2.png`. Also writes old symbol sheets.

Small goals (Puggs) are sized against the symbols: about 1.5 player widths, roughly 3 drawn balls, about 4 yards on field diagrams (Dec 12). Field lines and full-size goals are true scale; players, ball, cones and small goals are sized to read.

- `dynamic_warmup_flat.py`: the Lanes warm-ups (Dynamic Warm-Up: Lanes and Plyo Warm-Up: Lanes share it), four lanes of four cones, lines move together and jog back. Writes `dwu.png`.
- `mirror_warmup_flat.py`: the Mirror warm-ups (Dynamic and Plyo share it), four lanes with players at both ends, partners mirror to the middle cone, then jog across. Writes `mir.png`.
