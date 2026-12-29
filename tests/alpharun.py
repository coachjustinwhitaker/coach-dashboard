#!/usr/bin/env python3
"""What Justin found on his own alpha run (Dec 28): Run it starts at the top, Reflect taps don't move the screen, shared and private
notes are told apart, steps done on another device show on Home, the player answers before seeing the coach's pick, and print has a way
through on a phone. Run: python3 tests/alpharun.py [alpha] [--shots]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness
ROOT = pathlib.Path(__file__).resolve().parent.parent
if 'alpha' in sys.argv: ROOT /= 'alpha'
failures, shots = [], '--shots' in sys.argv
open_app = harness.opener(ROOT, failures, at='2026-12-29T09:00:00')
START = """() => { window.mockApplyFeedback = true; localStorage.setItem('alpha-welcome-' + state.user.id, '1'); markNews();
  const past = mockDb.planned_sessions.filter(s => s.session_on < todayIso() && !s.cancelled && mockDb.session_activities.filter(i => i.session_id === s.id && i.status === 'approved').length > 0);
  const s = past.at(-1), one = mockDb.session_activities.find(i => i.session_id === s.id && i.status === 'approved');
  for (let n = 0; n < 3; n++) mockDb.session_activities.push({ ...one, id: 'extra' + n, position: 50 + n });
  mockDb.feedback = mockDb.feedback.filter(f => f.session_id !== s.id); state.practiceMode[s.id] = 'run'; return s.id; }"""
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (390, 1180):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        ctx, page, errors = open_app(b, width, {'role': 'head'})
        sid = page.evaluate(START); y = lambda: page.evaluate('Math.round(scrollY)')
        # Opened from partway down the last screen.
        page.evaluate("document.body.style.minHeight = '4000px'; scrollTo(0, 900)")
        page.evaluate("id => { location.hash = hrefOf('practice', id); }", sid); page.wait_for_timeout(1300)
        expect('run it opens at the top', [page.locator('.detail.running').count(), y()], [1, 0])
        # Opening a section with a tap still brings it into view, when it's low on the screen.
        page.evaluate("document.body.style.minHeight = '4000px'"); how = page.locator('.runpanel.on details.run-stage:not([open]) summary').first
        if how.count(): page.evaluate("scrollTo(0, Math.max(0, document.querySelector('.runpanel.on details.run-stage:not([open])').getBoundingClientRect().top + scrollY - innerHeight * 0.8))"); how.click(); page.wait_for_timeout(500); expect('a tap brings it up', page.locator('.runpanel.on details.run-stage[open] summary').bounding_box()['y'] < 430)
        # Reflect: a tap saves without drawing the screen again.
        page.locator('.mode-switch button', has_text='Reflect').first.click(); page.wait_for_timeout(1000)
        page.evaluate("window.draws = 0; new MutationObserver(l => { if (l.some(m => m.target === root)) draws++; }).observe(root, { childList: true })")
        card = page.locator('.card', has=page.locator('h2', has_text='Session reflection'))
        saves = lambda: page.evaluate("(window.mockWrites || []).filter(w => w[0] === 'feedback').length")
        page.evaluate('scrollTo(0, 120)'); before = saves()
        card.get_by_role('button', name='Partly').click(); page.evaluate('scrollTo(0, 260)'); page.wait_for_timeout(700)
        expect('tap: saved, not redrawn, not moved', [saves() - before, page.evaluate('draws'), y()], [1, 0, 260])
        expect('tap stays picked', card.get_by_role('button', name='Partly').get_attribute('aria-pressed'), 'true')
        card.get_by_role('button', name='Moderate').click(); page.wait_for_timeout(700)
        expect('second tap', [page.evaluate('draws'), page.evaluate("id => { const f = mockDb.feedback.filter(f => f.session_id === id); return [f.length, f[0]?.objective, f[0]?.difficulty]; }", sid)], [0, [1, 'partly', 'moderate']])
        card.get_by_role('button', name='Moderate').click(); page.wait_for_timeout(500)
        expect('untap', page.evaluate("id => mockDb.feedback.find(f => f.session_id === id).difficulty", sid), None)
        # An activity: the second answer opens the next one, and the row just answered stays put.
        panel = page.locator('.reflect-panel'); row = page.locator('.reflect-list .runrow').first
        row.scroll_into_view_if_needed(); page.evaluate("scrollBy(0, document.querySelector('.reflect-list .runrow').getBoundingClientRect().top - 200)")
        panel.get_by_role('button', name='Yes').click(); page.wait_for_timeout(500); top = row.bounding_box()['y']
        panel.get_by_role('button', name='Moderate').click(); page.wait_for_timeout(900)
        expect('moves on', [row.get_attribute('aria-expanded'), page.locator('.reflect-list .runrow').nth(1).get_attribute('aria-expanded')], ['false', 'true'])
        expect('row held', abs(row.bounding_box()['y'] - top) < 2)
        # Shared and private.
        page.evaluate("scrollTo(0, 0)"); card.locator('summary').first.click(); page.wait_for_timeout(300); text = card.inner_text()
        expect('says shared', ['Shared with your staff.' in text, 'Just for me' in page.locator('main').inner_text(), page.locator('.self-card h2').inner_text()], [True, False, 'Only for you'])
        if shots: page.screenshot(path=f'/tmp/alpharun-reflect-{width}.png')
        # A note kept private under the old checkbox never lands in the shared boxes.
        page.evaluate("id => { mockDb.journal_entries.push({ id: 'old1', session_id: id, session_activity_id: null, author_id: state.user.id, team_id: state.teamId, went_well: 'SECRET LINE', written_on: '2026-12-28' }); render(); }", sid); page.wait_for_timeout(900)
        expect('old private note', ['SECRET LINE' in card.inner_text(), 'Only you see this' in card.inner_text(), page.evaluate("[...document.querySelectorAll('textarea')].some(t => t.value.includes('SECRET'))")], [True, True, False])
        area = card.locator('textarea').first; area.fill('Good energy'); area.blur(); page.wait_for_timeout(800)
        expect('shared save leaves it private', page.evaluate("id => [mockDb.feedback.find(f => f.session_id === id && !f.session_activity_id).went_well, mockDb.journal_entries.find(e => e.id === 'old1')?.went_well]", sid), ['Good energy', 'SECRET LINE'])
        expect('fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        # A failed save says so.
        page.evaluate("() => { window.realFrom = db.from; db.from = t => t === 'feedback' ? { select: () => { throw new Error('nope'); } } : realFrom.call(db, t); }")
        card.get_by_role('button', name='Yes').click(); page.wait_for_timeout(300); page.evaluate('db.from = realFrom; render()'); page.wait_for_timeout(900)
        expect('failed save shows', card.locator('.msg.error').count(), 1)
        # Back still returns to where you were.
        page.evaluate("goTo('library')"); page.wait_for_timeout(1000); expect('new tab at the top', y(), 0)
        # Steps done on the phone show on the Mac.
        page.evaluate("""() => { const real = db.rpc.bind(db); window.did = {}; db.rpc = async (fn, a) => fn === 'my_tries' ? { data: { ...did }, error: null } : real(fn, a); triesRead = null; goTo('home'); }"""); page.wait_for_timeout(1200)
        n = page.locator('.tries li.did').count(); page.evaluate("did.run = '2026-12-28'; document.dispatchEvent(new Event('visibilitychange'))"); page.wait_for_timeout(1200)
        expect('coming back shows it', [n, page.locator('.tries li.did').count()], [0, 1])
        page.evaluate("did.reflect = '2026-12-28'; goTo('home')"); page.wait_for_timeout(1200); expect('opening Home shows it', page.locator('.tries li.did').count(), 2)
        failures += [f'{width} {e}' for e in errors if 'nope' not in e]; ctx.close()

        # Sit-down: the coach's pick waits for the player's.
        ctx, page, errors = open_app(b, width, {'role': 'head'})
        ok = page.evaluate("""async () => { const d = await loadIdp(); const pl = d.allPlayers[0]; let cp = openCheckpoint(d.checkpoints);
          if (!cp || !pl) return false;
          const add = (o) => mockDb.idp_ratings.push({ id: 'z' + Math.random(), checkpoint_id: cp.id, player_id: pl.id, team_id: state.teamId, rater_id: state.user.id, note: null, ...o });
          mockDb.idp_ratings = mockDb.idp_ratings.filter(r => r.player_id !== pl.id);
          add({ source: 'coach', kind: 'block', block: '', area: IDP_BLOCKS[0], level: 3 }); add({ source: 'coach', kind: 'character', block: '', area: IDP_CHARACTER[0].key, level: 2 });
          window.addPick = () => add({ source: 'player', kind: 'block', block: '', area: IDP_BLOCKS[0], level: 2 });
          state.idpRate = { cp: cp.id, player: pl.id, step: 0, talk: true, who: 'player' }; goTo('idprate'); return true; }""")
        expect('checkpoint in the made-up data', ok)
        if ok:
            page.wait_for_timeout(1000); tag = page.locator('.talk .tg.c')
            expect('player turn: coach hidden', [page.locator('.talk').count() > 0, tag.count()], [True, 0])
            page.evaluate("addPick(); render()"); page.wait_for_timeout(800)
            expect('after the pick: coach shown', [tag.count(), 'You picked different lines' in page.locator('main').inner_text()], [1, True])
            page.evaluate("state.idpRate = { ...state.idpRate, step: IDP_STEPS.indexOf('character') }; render()"); page.wait_for_timeout(800)
            expect('character: coach hidden', tag.count(), 0)
            page.evaluate("state.idpRate = { ...state.idpRate, who: 'coach' }; render()"); page.wait_for_timeout(800)
            expect('coach turn: own pick shown', tag.count(), 1)
        failures += [f'{width} {e}' for e in errors]; ctx.close()

    # Print: an iPhone is told the other way, and a computer isn't. Each asks to print once.
    IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1'
    for phone in (True, False):
        ctx, page, errors = open_app(b, 390 if phone else 1180, {'role': 'head'})
        if phone: page.evaluate("ua => Object.defineProperty(navigator, 'userAgent', { get: () => ua })", IPHONE)
        page.evaluate("window.asked = []; window.print = () => asked.push('print'); document.execCommand = c => { asked.push(c + ' (older)'); return true; }; openSheet({ head: { title: 'T', lines: [], bring: [] }, rows: [], after: [] })")
        page.get_by_role('button', name='Print or save as PDF').click()
        got = [page.evaluate('asked'), page.locator('.sheet-hint').count()]
        if got != ([['print (older)'], 1] if phone else [['print'], 0]): failures.append(f'print phone={phone}: {got}')
        ctx.close()
    b.close()
print('\n'.join(failures) or 'Alpha run fixes: all good'); sys.exit(bool(failures))
