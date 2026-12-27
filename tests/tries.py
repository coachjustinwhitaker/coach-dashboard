#!/usr/bin/env python3
"""The alpha checklist: who sees it, what checks itself off, what the owner sees. Run: python3 tests/tries.py [--shots]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness
ROOT = pathlib.Path(__file__).resolve().parent.parent
failures, shots = [], '--shots' in sys.argv
open_app = harness.opener(ROOT, failures)
FAKE = """tries => { const real = db.rpc.bind(db); window.sent = [];
  db.rpc = async (fn, a) => fn === 'my_tries' ? { data: tries, error: null } : fn === 'record_try' ? (sent.push(a.p_step), { data: null, error: null })
    : fn === 'alpha_report' ? { error: null, data: [{ email: 'pat@example.com', signed_in: true, assistant: false, tries: { plan: '2026-12-28', reflect: '2026-12-29' }, days: ['2026-12-29', '2026-12-28'], errors: 1 },
      { email: 'sam@example.com', signed_in: false, assistant: false, tries: {}, days: [], errors: 0 }] } : real(fn, a);
  triesRead = null; localStorage.setItem('alpha-welcome-' + state.user.id, '1'); markNews(); goTo('home'); }"""
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (320, 390, 1180):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        def start(role, tries):
            ctx, page, errors = open_app(b, width, {'role': role}); page.evaluate(FAKE, tries); page.wait_for_timeout(900); return ctx, page, errors
        ctx, page, errors = start('head', None)
        expect('not a tester: no card', page.locator('.tries').count(), 0)
        page.evaluate("tried('note')"); page.wait_for_timeout(100); expect('not a tester: nothing sent', page.evaluate('sent'), [])
        ctx.close()
        ctx, page, errors = start('head', {'plan': '2026-12-28'})
        expect('six steps, one done', [page.locator('.tries li').count(), page.locator('.tries li.did').count()], [6, 1])
        expect('says who sees it', 'Justin can see which of these' in page.locator('.tries').inner_text())
        expect('fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        if shots: page.locator('.tries').scroll_into_view_if_needed(); page.screenshot(path=f'/tmp/tries-{width}.png')
        # Real saves check things off, once each.
        page.evaluate("openPractice()"); page.wait_for_timeout(1200)
        expect('run it counts on a phone only', page.evaluate("sent.includes('run')"), width <= 700)
        page.evaluate("goTo('builder')"); page.wait_for_timeout(1000)
        page.evaluate("tried('note').then(() => tried('note'))"); page.wait_for_timeout(200)
        expect('once', page.evaluate("sent.filter(x => x === 'note').length"), 1)
        page.evaluate("goTo('home')"); page.wait_for_timeout(900)
        expect('checked on Home', page.locator('.tries li.did').count(), 3 if width <= 700 else 2)
        page.locator('.tries .link', has_text='Hide').click(); page.wait_for_timeout(700)
        expect('hides', page.locator('.tries').count(), 0)
        failures += [f'{width} {e}' for e in errors]; ctx.close()
        ctx, page, errors = start('assistant', {}); expect('assistant list', page.locator('.tries li').count(), 4); ctx.close()
        ctx, page, errors = start('owner', None)
        page.evaluate("state.editor = true; goTo('inbox')"); page.wait_for_timeout(900)
        rows = page.locator('.tester-row')
        expect('owner sees', [rows.count(), 'Tried: Plan a practice (Dec 28), Reflect on a practice (Dec 29)' in rows.first.inner_text(), '1 error' in rows.first.inner_text(), 'Hasn’t signed in' in rows.nth(1).inner_text()], [2, True, True, True])
        if shots: page.screenshot(path=f'/tmp/tries-owner-{width}.png')
        # A refused save is reported; the app's own message to the coach isn't.
        page.evaluate("mockDb.app_feedback = []; act(async () => { throw Object.assign(new Error('permission denied'), { code: '42501' }); })"); page.wait_for_timeout(300)
        page.evaluate("act(async () => { throw new Error('Write a line first.'); })"); page.wait_for_timeout(300)
        got = page.evaluate("[...crashesSent]"); expect('refused saves', [len(got), 'permission denied' in ''.join(got)], [1, True])
        ctx.close()
    b.close()
print('\n'.join(failures) or 'Checklist: all good'); sys.exit(bool(failures))
