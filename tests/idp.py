#!/usr/bin/env python3
"""IDPs: typed words survive moving between boxes on a slow connection, a block nobody rated says Not seen yet, a later rating moves
Met along, and "Plan a practice" on Home opens one still to plan. Run: python3 tests/idp.py [alpha] [--shots]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness
ROOT = pathlib.Path(__file__).resolve().parent.parent
if 'alpha' in sys.argv: ROOT /= 'alpha'
failures = []
open_app = harness.opener(ROOT, failures, at='2026-12-29T09:00:00')
# One player, no ratings yet. Every read and save takes a moment, and IDP saves are applied to the made-up data.
SET = """async lag => { const d = await loadIdp(), pl = d.allPlayers[0], cp = openCheckpoint(d.checkpoints), real = q; let n = (window.mockWrites ||= []).length;
  mockDb.idp_ratings = mockDb.idp_ratings.filter(r => r.player_id !== pl.id); mockDb.idp_plans = mockDb.idp_plans.filter(r => r.player_id !== pl.id);
  window.plan = { checkpoint_id: cp.id, player_id: pl.id, team_id: state.teamId, author_id: state.user.id, status: 'draft', met: {} }; mockDb.idp_plans.push(plan);
  window.failNext = false; window.idpPlayer = pl; window.idpCp = cp;
  window.q = async p => { const r = await real(p); await new Promise(ok => setTimeout(ok, lag));
    for (; n < mockWrites.length; n++) { const [t, kind, v] = mockWrites[n];
      if (window.failNext && (t === 'idp_plans' && kind === 'update')) { window.failNext = false; n++; throw Object.assign(new Error('nope'), { code: '42501' }); }
      if (t === 'idp_plans' && kind === 'update') Object.assign(plan, v, v.status === 'approved' && { approved_by: state.user.id });
      if (t === 'idp_ratings' && kind === 'upsert') { const row = mockDb.idp_ratings.find(x => x.player_id === v.player_id && x.checkpoint_id === v.checkpoint_id && x.source === v.source && x.kind === v.kind && x.block === v.block && x.area === v.area);
        if (row) Object.assign(row, v); else mockDb.idp_ratings.push({ id: 'r' + n, rater_id: state.user.id, note: null, level: null, ...v }); } }
    return r; };
  window.rate = (step, talk) => { state.idpRate = { cp: cp.id, player: pl.id, step: IDP_STEPS.indexOf(step), talk, who: talk ? 'player' : 'coach' }; goTo('idprate'); }; }"""
GOOD, GOAL = 'I can dribble past people', 'I want to receive under pressure without panicking'
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (390, 1180):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        def start(lag=150):
            ctx, page, errors = open_app(b, width, {'role': 'head'}); page.evaluate(SET, lag); return ctx, page, errors
        wait = lambda ms=1500: page.wait_for_timeout(ms)
        text = lambda: page.locator('main').inner_text()
        for lag, delay in ((0, 60), (150, 0), (150, 60), (400, 60)):
            ctx, page, errors = start(lag); page.evaluate("rate('notes', true)"); wait(3000 if lag == 400 else 1500)
            box = page.locator('main textarea'); box.nth(0).click(); page.keyboard.type(GOOD, delay=10)
            box.nth(1).click(); page.keyboard.type(GOAL, delay=delay)
            page.get_by_role('button', name='Finish').click(); wait(5000 if lag == 400 else 2500)
            expect(f'words kept, lag {lag} typing {delay}', page.evaluate('[plan.player_good_at, plan.player_goal, plan.status]'), [GOOD, GOAL, 'approved'])
            failures += [f'{width} {e}' for e in errors]; ctx.close()

        ctx, page, errors = start()
        # Typing, then switching who's tapping straight away and back.
        page.evaluate("rate('notes', true)"); wait(); page.locator('main textarea').nth(1).click(); page.keyboard.type(GOAL)
        page.get_by_role('button', name='Coach', exact=True).click(); wait(); expect('still there after a switch', page.locator('main textarea').nth(1).input_value(), GOAL)
        # Leaving with the box still open.
        page.locator('main textarea').nth(2).click(); page.keyboard.type('Brave on the ball'); page.evaluate("goTo('player')"); wait()
        expect('leaving saves it', page.evaluate('plan.going_well'), 'Brave on the ball')
        # A save that fails keeps the words and says so.
        page.evaluate("rate('notes', false)"); wait(); page.evaluate('failNext = true'); page.locator('main textarea').nth(2).click(); page.keyboard.type('More starts'); wait(1900)
        expect('failed save says so', ['Your words are still here' in text(), page.locator('main textarea').nth(2).input_value()], [True, 'More starts'])
        page.get_by_role('button', name='Finish').click(); wait(2000); expect('and saves on Finish', page.evaluate('plan.supports'), 'More starts')
        # A note typed and a level tapped straight after: both kept.
        page.evaluate("rate('game', false)"); wait(); page.locator('main textarea').first.click(); page.keyboard.type('Pressed after losing it')
        page.locator('.ans button').nth(1).click(); wait(2000)
        expect('note and level', page.evaluate("(() => { const r = mockDb.idp_ratings.find(r => r.player_id === idpPlayer.id && r.area === 'game'); return [r?.level, r?.note]; })()"), [2, 'Pressed after losing it'])
        # Typing while a tapped level is still saving.
        page.locator('.ans button').nth(0).click(); page.locator('main textarea').first.click(); page.keyboard.press('End'); page.keyboard.type(' and again and again', delay=60); wait(2000)
        expect('typing over a redraw', page.locator('main textarea').first.input_value(), 'Pressed after losing it and again and again')
        failures += [f'{width} {e}' for e in errors if '42501' not in e and 'nope' not in e]; ctx.close()

        # Not seen: Ball Proficient, Game Developing, the rest not rated.
        ctx, page, errors = start()
        for step, n in (('ball', 2), ('game', 1)): page.evaluate("s => rate(s, false)", step); wait(); page.locator('.ans button').nth(n).click(); wait()
        page.evaluate("rate('defending', false)"); wait(); expect('nothing to decide yet', page.get_by_role('button', name='Met', exact=True).is_disabled())
        page.get_by_role('button', name='Not seen enough yet').click(); wait(); page.evaluate("rate('notes', false)"); wait(); page.get_by_role('button', name='Finish').click(); wait(2000)
        words = lambda: page.locator('.brow .met').all_inner_texts()
        expect('player page', [words(), 'Working toward it' in text(), page.locator('.summary .big').inner_text(), '3 not seen yet' in text()], [['Met', 'Not seen yet', 'Not seen yet', 'Not yet', 'Not seen yet'], False, '1', True])
        expect('only rated blocks saved', page.evaluate('plan.met'), {'ball': True, 'game': False})
        expect('fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        if '--shots' in sys.argv: page.screenshot(path=f'/tmp/idp-player-{width}.png', full_page=True)
        page.evaluate("goTo('handout')"); wait(); expect('handout', page.locator('.ho-met').all_inner_texts(), ['At the U13 target', 'Not seen yet', 'Not seen yet', 'Working toward it', 'Not seen yet'])
        expect('handout count', page.locator('.ho-count').inner_text().replace('\n', ' '), '1 area at the U13 target, 3 not seen yet')
        if '--shots' in sys.argv: page.screenshot(path=f'/tmp/idp-handout-{width}.png')
        expect('handout is one card', page.evaluate("[document.querySelectorAll('.handout .ho-block').length, document.querySelectorAll('.ho-block').length, document.querySelectorAll('.handout .ho-chars').length]"), [5, 5, 1])
        page.evaluate("goTo('idps')"); wait(); expect('list', '1 · 3 not seen' in text())
        # Rated after Finish: Met follows. The coach's own call against the suggestion stays.
        page.evaluate("rate('defending', false)"); wait(); page.locator('.ans button').nth(3).click(); wait(); page.evaluate("rate('game', false)"); wait(); page.locator('.ans button').nth(2).click(); wait()
        page.evaluate("goTo('player')"); wait(); expect('rated later', words(), ['Met', 'Not seen yet', 'Met', 'Met', 'Not seen yet'])
        expect('saved for the DOC count', page.evaluate("Object.entries(plan.met).filter(([, v]) => v).map(([k]) => k).sort()"), ['ball', 'defending', 'game'])
        page.evaluate("rate('game', false)"); wait(); page.get_by_role('button', name='Not yet', exact=True).click(); wait(); page.locator('.ans button').nth(3).click(); wait()
        expect('the coach decided', page.evaluate('plan.met.game'), False)
        # A player note from the side of the player page: what's wrong shows by the button, and nothing typed is lost.
        page.evaluate("goTo('player')"); wait(); page.get_by_text('Add a note', exact=True).click(); form = page.locator('.pnote-form'); save = form.get_by_role('button', name='Save note')
        near = lambda: form.locator('.msg').is_visible() and page.evaluate("(() => { const r = document.querySelector('.pnote-form .msg').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()")
        notes = lambda: page.evaluate("mockWrites.filter(w => w[0] === 'player_notes').length")
        save.click(); wait(400); expect('empty note says so', [form.locator('.msg').inner_text(), near(), notes()], ['Write a line first.', True, 0])
        form.locator('textarea').fill('Scanned twice'); form.locator('input').first.fill('see veo clip'); expect('boxes keep their names', [t.lower() for t in form.locator('.pnote-field .sec-label').all_inner_texts()], ['what you saw', 'clip link (optional)']); save.click(); wait(400); expect('bad link says so', ['clip link' in form.locator('.msg').inner_text(), near(), notes(), form.locator('textarea').input_value()], [True, True, 0, 'Scanned twice'])
        page.evaluate("() => { const real = window.q; let once = true; window.q = async p => { if (once) { once = false; await p; throw Object.assign(new Error('nope'), { code: '42501' }); } return real(p); }; }")
        form.locator('input').first.fill(''); save.click(); wait(500); expect('failed save says so', ['still here' in form.locator('.msg').inner_text(), form.locator('textarea').input_value(), save.is_enabled()], [True, 'Scanned twice', True])
        n = notes(); save.click(); wait(); expect('then it saves', [notes() - n, form.is_visible()], [1, False])
        # The way in from Home, with the last practice opened already published.
        got = page.evaluate("""async () => { const f = mockDb.planned_sessions.filter(s => s.team_id === state.teamId && s.session_on >= todayIso() && !s.cancelled).sort((a, b) => a.session_on.localeCompare(b.session_on));
          f.forEach((s, i) => Object.assign(s, { published_at: i ? null : '2026-12-28T00:00:00Z', assigned_to: null, review_until: null })); rememberPractice(f[0].id); state.builder = null; TRIES.plan[1](); await new Promise(r => setTimeout(r, 2500));
          const first = state.builder; state.builder = f[0].id; goTo('builder'); await new Promise(r => setTimeout(r, 2500)); return [first === f[1].id, state.builder === f[0].id]; }""")
        expect('plan opens one to plan, and picking another still works', got, [True, True])
        failures += [f'{width} {e}' for e in errors if '42501' not in e and 'nope' not in e]; ctx.close()
    b.close()
print('\n'.join(failures) or 'IDPs: all good'); sys.exit(bool(failures))
