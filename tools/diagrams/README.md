# Diagram tools

Draws activity diagrams in the house style. The rules are in the Methodology project doc `claude/diagram-style-guide.md`.

- `squares_flat.py`: the four Square Passing variations. Shows the anywhere-activity look (soft panel, disc cones, size line, pass numbers, runner outlines).
- `low_block_switch_flat.py`: Low Block Switch, three stages on a full half field (80 by 60 yds, 5.5 px per yard, smaller players). Run with `CURVE=1` for stage 3 with the curved run.
- `field_flat.py`: 3v3 With End Zones (zoned area) and 4v2 to Goal (on the field: real goal, 6-yard and 18-yard boxes, spot and arc to scale, 8 px per yard).

Run anywhere: `python3 squares_flat.py` or `python3 field_flat.py` (needs Python and Playwright with Chromium). Each writes an .svg and a 1200 px wide .png here. Copy the .png into `diagrams/` under a new file name (the app keeps old copies offline, so never reuse a name), then point the activity's `diagram` at it.

Start a new diagram by copying the closest one and editing positions. The symbol functions (blue, red, gk, cone, netgoal, pas, run, ghost, lab, coach, balls) carry the style; don't restyle them per diagram.
