# Diagram builder

Draws activity diagrams in the house style. Rules: `claude/diagram-style-guide.md` in the Methodology project. Plan: the Diagram builder item in `claude/coach-dashboard-todo.md`.

Not connected to Fieldwork yet. Nothing in the app loads these files.

- `diagram-engine.js`: turns a saved diagram (plain data, in yards) into an SVG. Colors and sizes are in `STYLE`, field sizes in `FIELDS`. It knows nothing about the editor, so the Library, Session Builder, Run it and Essentials can all use it. The data format is described at the top of the file.
- `editor.js`, `index.html`: the drawing screen. Tools stay put, Pencil draws and fingers move the field, every change saves.
- `examples.js`: approved diagrams to start from.
- `inter-700.woff2`: put inside saved pictures so numbers look right.

A drawing is `{ name, setup, stages: [{ name, kind, d }] }`. `kind` is `phase` for the next moment of the same rep, otherwise a progression. Setup is never stored: it is the first stage without its lines. Marks made while presenting are never saved. Equipment is counted from the drawing (`needs()` in `editor.js`), the most any one stage shows.

Also running on its own page: https://claude.ai/artifact/S1TZ51i12yuFeh45axDKdH . There, `window.claude` gives it account saving and picture downloads. Anywhere else it saves on the device only. Keep the two copies the same until the builder is in Fieldwork.

To connect it: replace the `store`, `sync` and `connect` parts of `editor.js` with saving on the activity (needs a new column), and add a "Draw it" button beside the picture upload in `library.js`.

Test: `python3 tests/draw.py`

## Inside Fieldwork
`drawings.js` opens this page in a frame (`draw/index.html?app=1`). There the app keeps the drawing: the page hands it over after every change and has no list of its own. On its own (the builder page) it saves as described above.
- `facts.js`: stage names, equipment, players and size read from a drawing. `picture.js`: a drawing as a PNG.
- Drafts live in their own table (`activity_drafts`), on the device first. Only their author can read them.
- Saving an activity makes one picture per stage (Setup first, if there is one) and keeps the drawing in `activities.drawing`.
- Needs migration `073_drawings_drafts.sql`. **Not applied to the test database yet.** Apply it before this code goes on the test site.
- Test: `python3 tests/drawings.py`.
