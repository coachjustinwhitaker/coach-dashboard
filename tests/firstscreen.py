#!/usr/bin/env python3
"""A new coach's first screen, and a sign-in the browser drops (Jim, Dec 28). Run: python3 tests/firstscreen.py [alpha] [--shots]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness
ROOT = pathlib.Path(__file__).resolve().parent.parent
if 'alpha' in sys.argv: ROOT /= 'alpha'
failures = []; open_app = harness.opener(ROOT, failures)
RPC = "can => { const real = db.rpc.bind(db); db.rpc = async (fn, a) => fn === 'can_create_demo' ? { data: can, error: null } : real(fn, a); return render(); }"
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (320, 390, 834, 1180):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        for tester in (True, False):
            ctx, page, errors = open_app(b, width, {'role': 'none'}); page.evaluate(RPC, tester); page.wait_for_timeout(500)
            expect(f'tester={tester}: demo button, forms', [page.get_by_role('button', name='Create demo team').count(), page.locator('.signin form').count(), page.get_by_text('Starting a new team?').count()], [1, 0, 0] if tester else [0, 1, 1])
            expect('fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            if '--shots' in sys.argv and tester: page.screenshot(path=f'/tmp/first-{width}.png')
            failures += [f'{width} {e}' for e in errors]; ctx.close()
        # The database refuses a stranger. Still signed in: nothing changes. Sign-in gone: say so, whichever screen they were on.
        for role in ('none', 'head'):
            ctx, page, errors = open_app(b, width, {'role': role}); page.wait_for_timeout(500)
            ctx.route('https://x.supabase.co/**', lambda r: r.fulfill(status=401, body='{}', headers={'access-control-allow-origin': '*'}))
            hit = "() => offlineFetch('https://x.supabase.co/rest/v1/team_requests')"
            page.evaluate(hit); page.wait_for_timeout(500); expect(f'{role}: still in', page.evaluate('!!state.user'))
            page.evaluate("() => { db.auth.getSession = async () => ({ data: { session: null } }); state.user.email = 'coach@example.com'; }")
            page.evaluate("async () => { await act(async () => { await offlineFetch('https://x.supabase.co/rest/v1/team_requests', { method: 'POST' }); throw Object.assign(new Error('permission denied for table team_requests'), { code: '42501' }); }); }")
            page.wait_for_timeout(900); text = page.locator('body').inner_text()
            expect(f'{role}: told plainly', ['been signed out' in text, 'permission denied' in text, page.locator('input[type=email]').input_value()], [True, False, 'coach@example.com'])
            page.evaluate("() => { window.told = []; reportCrash = report = w => told.push(w); state.user = { id: 'user-me' }; reportLostSignIn(); reportLostSignIn(); }")
            expect(f'{role}: owner hears once', page.evaluate('told.length'), 1); ctx.close()
        ctx, page, errors = open_app(b, width, {'signedOut': True}); expect('ordinary sign-in says nothing extra', 'been signed out' in page.locator('body').inner_text(), False); ctx.close()
    b.close()
print('\n'.join(failures) or 'First screen: all good'); sys.exit(bool(failures))
