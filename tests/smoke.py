#!/usr/bin/env python3
"""Every screen opens for a head coach, an assistant and the app owner, at phone and desktop widths.
No database or server needed: files are served from disk and Supabase is mocked.
Run: python3 tests/smoke.py [folder] [--shots DIR]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
from harness import opener

args = sys.argv[1:]
shots = pathlib.Path(args.pop(args.index('--shots') + 1)) if '--shots' in args else None
args = [a for a in args if a != '--shots']
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
failures = []
open_app = opener(ROOT, failures)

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

# Lists show a small copy of each diagram.
for pic in (ROOT / 'diagrams').glob('*.*'):
    if not (ROOT / 'diagrams' / 'thumbs' / (pic.stem + '.webp')).exists():
        failures.append(f'no small copy of {pic.name}: run tools/diagrams/make_thumbs.py')

with sync_playwright() as p:
    browser = p.chromium.launch()
    count = 0
    for width in (320, 390, 1280):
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
            # The RSVP list has a way back to My week.
            page.evaluate("goTo('rsvp')")
            page.locator('button.crumb').click()
            page.wait_for_timeout(200)
            if page.evaluate('state.tab') != 'home':
                failures.append(f'{name} {width}: no way back from the RSVP list')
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
