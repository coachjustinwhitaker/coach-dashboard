#!/usr/bin/env python3
"""Weekly check-in: only with a DOC who is somebody else; preview, share, change, take back, skip. Run: python3 tests/checkin.py [folder] [--shots]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness
args = [a for a in sys.argv[1:] if a != '--shots']
SHOTS = '--shots' in sys.argv
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
failures = []
open_app = harness.opener(ROOT, failures)
# The made-up season always has a practice this week, whatever day the test runs.
THIS_WEEK = "() => { mockDb.planned_sessions[2].session_on = todayIso(); localStorage.setItem('alpha-welcome-user-me', '1'); markNews(); return render(); }"
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (320, 390, 1280):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        def shot(name):
            if SHOTS: page.locator('.checkin-card').screenshot(path=f'/tmp/checkin-{name}-{width}.png')
        def writes(): return page.evaluate("() => (window.mockWrites || []).filter(w => w[0] === 'check_ins').map(w => [w[1], w[2]])")
        # Nobody to check in with: a coach on their own, an assistant, an Essentials team.
        for label, mock in (('no DOC', {'role': 'head'}), ('assistant', {'role': 'assistant', 'doc': True})):
            ctx, page, errors = open_app(b, width, mock)
            page.evaluate(THIS_WEEK); page.wait_for_selector('.home-week')
            expect(label + ': no card', page.locator('.checkin-card').count(), 0)
            page.evaluate('goTo("me")'); page.wait_for_selector('text=Your profile'); page.wait_for_timeout(100)
            expect(label + ': link on My profile', page.locator('text=What your DOC sees').is_visible(), mock.get('doc', False))
            failures += errors; ctx.close()

        ctx, page, errors = open_app(b, width, {'role': 'head', 'doc': True})
        page.evaluate(THIS_WEEK); page.wait_for_selector('.checkin-card'); shot('ask')
        card = page.locator('.checkin-card')
        expect('nothing to share yet', card.locator('text=Share with my DOC').count(), 0)
        card.get_by_role('button', name='Could use a hand').click()
        expect('needs a kind of help first', card.locator('text=Share with my DOC').count(), 0)
        card.get_by_role('button', name='Ideas').click()
        card.locator('textarea').fill('We press one at a time.')
        expect('names the DOC', card.locator('text=Pat Demo, your DOC, will see exactly this').count(), 1)
        shown = card.locator('.checkin-preview').inner_text(); shot('hand')
        expect('nothing sent before Share', writes(), [])
        expect('fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        card.locator('text=Share with my DOC').click(); page.wait_for_selector('.checkin-card >> text=Take it back'); shot('shared')
        got = writes(); expect('one new row', [w[0] for w in got], ['insert'])
        expect('what is sent', {k: v for k, v in got[0][1].items() if k != 'week_of'}, {'team_id': 'team-1', 'going': 'hand', 'help': 'ideas', 'words': 'We press one at a time.'})
        expect('starts on a Monday', page.evaluate('d => new Date(d + "T12:00").getDay()', got[0][1]['week_of']), 1)
        expect('same as the preview', card.locator('.checkin-preview').inner_text(), shown)
        # Changing to Going well drops the ask and the words.
        card.locator('text=Change it').click(); card.get_by_role('button', name='Going well').click()
        expect('no words in the preview', 'press' in card.locator('.checkin-preview').inner_text(), False)
        card.locator('text=Share with my DOC').click(); page.wait_for_selector('.checkin-card >> text=Take it back')
        expect('change clears the ask', writes()[-1], ['update', {'going': 'well', 'help': None, 'words': None}])
        card.locator('text=Take it back').click(); page.wait_for_selector('.checkin-card >> text=Not this week')
        expect('taken back', [writes()[-1][0], page.evaluate('mockDb.check_ins.length')], ['delete', 0])
        # Not this week writes nothing, and stays put after a redraw.
        n = len(writes()); card.locator('text=Not this week').click(); page.evaluate('render()'); page.wait_for_selector('.checkin-card >> text=No check-in this week'); shot('skip')
        expect('skip sends nothing', len(writes()), n)
        card.locator('text=Check in after all').click(); page.wait_for_selector('.checkin-card >> text=Going well')
        # The page that says what a DOC sees.
        card.locator('text=What your DOC sees').click(); page.wait_for_selector('.help-sec')
        expect('three parts', page.locator('.help-sec').count(), 3)
        expect('page fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        if SHOTS: page.screenshot(path=f'/tmp/docsees-{width}.png', full_page=True)
        page.locator('button.crumb').click(); page.wait_for_selector('.home-week')
        if SHOTS: page.screenshot(path=f'/tmp/home-{width}.png', full_page=True)
        # A week with no practice or game: no card.
        page.evaluate("() => { mockDb.planned_sessions.forEach(s => { if (mondayOf(s.session_on) === mondayOf(todayIso())) s.cancelled = true; }); mockDb.games.forEach(g => { g.played_on = isoDay(dayNum(todayIso()) + 21); }); return render(); }")
        expect('off week: no card', page.locator('.checkin-card').count(), 0)
        # The database change isn't in yet, or the read fails: Home still opens.
        page.evaluate("() => { docsKnown.clear(); const old = db.rpc; db.rpc = async (f, a) => f === 'club_docs' ? { data: null, error: { message: 'no such function' } } : old(f, a); mockDb.planned_sessions[2].cancelled = false; return render(); }")
        expect('Home opens without it', [page.locator('.home-week').count(), page.locator('.checkin-card').count(), page.locator('text=Could not load').count()], [1, 0, 0])
        failures += errors; ctx.close()
    b.close()
print(f'Check-in checked in {ROOT.name}')
for f in failures: print('FAIL', f)
sys.exit(1 if failures else 0)
