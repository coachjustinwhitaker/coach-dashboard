#!/usr/bin/env python3
"""Home's order on a busy week: what needs you, the week, the intention, two events, your draft, your last reflection.
Run: python3 tests/home.py [folder] [--shots]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness
args = [a for a in sys.argv[1:] if a != '--shots']
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
failures = []
open_app = harness.opener(ROOT, failures)
BUSY = """() => {
  const s = mockDb.planned_sessions.find(x => x.id === 'ses-3') || mockDb.planned_sessions.at(-1), day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  state.homeNext = true;
  const mon = (8 - (new Date().getDay() || 7));
  mockDb.planned_sessions = mockDb.planned_sessions.filter(x => x.session_on < day(mon));
  for (let i = 0; i < 5; i++) mockDb.planned_sessions.push({ ...s, id: 'busy-' + i, session_on: day(mon + i), title: 'Busy ' + i });
  mockDb.activity_drafts = [{ id: 'dr-1', user_id: 'user-me', activity_id: null, note: null, fields: { name: 'Couch idea' }, edited_at: new Date().toISOString(),
    drawing: { id: 'x', name: 'Couch idea', stages: [{ name: '', d: { view: { kind: 'grid', width: 20, length: 20 }, items: [{ t: 'us', id: 'a', x: 9, y: 9 }], lines: [], zones: [] } }] } }];
  localStorage.setItem('alpha-welcome-' + state.user.id, '1');
  render(); }"""
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (320, 390, 834, 1280):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        ctx, page, errors = open_app(b, width, {'role': 'head'})
        page.wait_for_selector('.home-week'); page.evaluate(BUSY); page.wait_for_selector('.home-draft'); page.wait_for_timeout(400)
        cards = page.locator('.home-next .week-cards > *')
        expect('two events', cards.count(), 2)
        if width < 1100:
            top = lambda s: page.locator(s).first.evaluate('e => e.getBoundingClientRect().top')
            order = ['.needs-card', '.week-card', '.week-story-home', '.home-next', '.home-draft', '.insight', '.glance-mini']
            here = [s for s in order if page.locator(s).count()]
            expect('order', sorted(here, key=top), here)
        expect('needs you: three at most', page.locator('.needs-card .need-group > *:not(.team-tag)').count() <= 3)
        expect('fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        if '--shots' in sys.argv: page.screenshot(path=f'/tmp/hm-{width}.png', full_page=width < 700)
        n = page.locator('.see-all').inner_text(); page.click('.see-all'); page.wait_for_timeout(500)
        expect('see all', [n, cards.count() >= 5], [f'See all {cards.count()} ›', True])
        if width <= 700:
            b0 = lambda: page.locator('.sketch-float').bounding_box()
            def to(y): page.evaluate(f'scrollTo(0, {y})'); page.wait_for_timeout(350); return round(b0()['width']), round(b0()['height'])
            wide = to(0); small = to(400)
            expect('just the pencil going down, still easy to tap', small, (46, 46))
            if '--shots' in sys.argv: page.screenshot(path=f'/tmp/pencil-{width}.png')
            expect('the word returns going up', to(300), wide)
            to(500); page.evaluate('render()'); page.wait_for_timeout(500)
            expect('stays small when the screen refreshes', round(b0()['width']), 46)
            expect('whole again at the top', to(0), wide)
            to(500); page.click('.sketch-float'); page.wait_for_selector('.draw-box[open]'); page.frame_locator('.draw-box[open] iframe').locator('#back').click(); page.wait_for_timeout(700)
            page.evaluate('scrollTo(0, 1e6)'); page.wait_for_timeout(200)
            last = page.evaluate("() => Math.max(...[...document.querySelectorAll('main button, main a')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect().bottom))")
            expect('the button never covers the last thing', last <= page.locator('.sketch-float').bounding_box()['y'])
        failures += [f'{width} {e}' for e in errors]; ctx.close()
    b.close()
print(f'Home checked in {ROOT.name}')
for f in failures: print('FAIL', f)
sys.exit(1 if failures else 0)
