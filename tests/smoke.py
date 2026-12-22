#!/usr/bin/env python3
"""Every screen opens for a head coach, an assistant and the app owner, at phone and desktop widths.
No database or server needed: files are served from disk and Supabase is mocked.
Run: python3 tests/smoke.py [folder] [--shots DIR]"""
import json, mimetypes, pathlib, sys
from playwright.sync_api import sync_playwright

args = sys.argv[1:]
shots = pathlib.Path(args.pop(args.index('--shots') + 1)) if '--shots' in args else None
args = [a for a in args if a != '--shots']
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
MOCK = (pathlib.Path(__file__).resolve().parent / 'mock-supabase.js').read_bytes()
BASE = 'https://app.test/'
failures = []

def serve(route):
    path = route.request.url.split('//', 1)[1].split('/', 1)[1].split('?')[0].split('#')[0] or 'index.html'
    if path.startswith('vendor/supabase'):
        return route.fulfill(body=MOCK, content_type='text/javascript')
    file = (ROOT / path).resolve()
    if not str(file).startswith(str(ROOT)) or not file.is_file():
        failures.append('missing file: ' + path)
        return route.fulfill(status=404, body='')
    kind = 'application/manifest+json' if file.suffix == '.webmanifest' else mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
    route.fulfill(body=file.read_bytes(), content_type=kind)

def open_app(browser, width, mock):
    ctx = browser.new_context(viewport={'width': width, 'height': 844}, service_workers='block')
    ctx.add_init_script('localStorage.setItem("mock", %s)' % json.dumps(json.dumps(mock)))
    ctx.route(BASE + '**', serve)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.goto(BASE)
    page.wait_for_selector('.shell, .signin h2, .signin form')
    return ctx, page, errors

def check(page, errors, label):
    page.wait_for_timeout(150)
    if page.locator('text=Could not load').count():
        failures.append(label + ': ' + page.locator('text=Could not load').first.inner_text())
    if '[object ' in page.inner_text('body'):
        failures.append(label + ': shows [object ...] on the page')
    over = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
    if over > 1:
        failures.append(f'{label}: {over}px sideways scroll')
    for e in errors:
        failures.append(f'{label}: {e}')
    errors.clear()

with sync_playwright() as p:
    browser = p.chromium.launch()
    count = 0
    for width in (390, 1280):
        for name, mock in (('head', {'role': 'head'}), ('assistant', {'role': 'assistant'}), ('owner', {'role': 'head', 'owner': True})):
            ctx, page, errors = open_app(browser, width, mock)
            screens = page.evaluate('Object.keys(VIEWS)')
            for key in screens + ['practice']:
                label = f'{name} {width} {key}'
                if key == 'practice':
                    page.evaluate('location.hash = hrefOf("practice", "ses-3")')
                else:
                    page.evaluate('k => { closeDetail(); state.playerId = "p0"; state.tab = k; return render(); }', key)
                check(page, errors, label)
                count += 1
                if name == 'assistant':
                    bad = page.evaluate('''[...document.querySelectorAll("main button")].map(b => b.textContent.trim())
                        .filter(t => /^(Approve$|Publish)/.test(t))''')
                    if bad:
                        failures.append(f'{label}: assistant can see {bad}')
                if shots and name != 'assistant' and key in ('home', 'feedback', 'inbox', 'coaches'):
                    shots.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=str(shots / f'{name}-{width}-{key}.png'))
            ctx.close()
        for name, mock in (('no team', {'role': 'none'}), ('signed out', {'signedOut': True})):
            ctx, page, errors = open_app(browser, width, mock)
            check(page, errors, f'{name} {width}')
            count += 1
            if name == 'no team' and not page.locator('text=Create demo team').count():
                failures.append(f'{name} {width}: no demo team button')
            if shots:
                page.screenshot(path=str(shots / f'{name.replace(" ", "-")}-{width}.png'))
            ctx.close()
    browser.close()

print(f'{count} screens checked in {ROOT.name}')
for f in sorted(set(failures)):
    print('FAIL', f)
sys.exit(1 if failures else 0)
