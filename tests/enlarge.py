#!/usr/bin/env python3
"""Tapping a diagram opens it full screen; zoom, swipe, and closing leave the screen under it alone.
Run: python3 tests/enlarge.py [folder] [--shots]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness

args = [a for a in sys.argv[1:] if a != '--shots']
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
# The first activity gets three stages, the rest one picture.
harness.MOCK = harness.MOCK.replace(b'window.mockDb = db;', b'''window.mockDb = db; db.activities.forEach((a, i) => {
  a.diagram = i ? "diagrams/rondo-6v2.png" : [1, 2, 3].map(n => "diagrams/low-block-switch-v4-" + n + ".png").join(";");
  a.diagram_caption = i ? "Only one" : "1 one\\n2 two\\n3 three"; });''')
failures = []
open_app = harness.opener(ROOT, failures)

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (320, 390, 1280):
        def expect(label, got, want=True):
            if got != want:
                failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        ctx, page, errors = open_app(browser, width, {'role': 'head'})
        page.evaluate('location.hash = hrefOf("practice", "ses-3")')
        page.wait_for_timeout(700)
        page.evaluate('window.keptScreen = document.querySelector("main")')
        shown = lambda: page.locator('dialog.enlarged').count()
        scale = lambda: page.evaluate('new DOMMatrix(document.querySelector(".enlarged-stage img").style.transform).a')
        count = lambda: page.locator('.enlarged-steps span').inner_text()
        same = lambda: page.evaluate('document.querySelector("main") === window.keptScreen && location.hash === "#practice=ses-3"')
        pic = page.locator('.diagrams img.diagram >> visible=true').first
        pic.scroll_into_view_if_needed(timeout=3000)
        page.wait_for_timeout(200)
        y = page.evaluate('scrollY')
        entries = page.evaluate('history.length')
        if '--shots' in sys.argv: page.screenshot(path=f'/tmp/card-{width}.png')
        pic.click()
        expect('a tap opens it', shown(), 1)
        expect('count', count(), '1 of 3')
        page.wait_for_timeout(300)
        if '--shots' in sys.argv: page.screenshot(path=f'/tmp/open-{width}.png')
        expect('no sideways scroll', page.evaluate('document.querySelector(".enlarged").scrollWidth <= innerWidth'))
        r = page.locator('.enlarged-stage').bounding_box()
        cx, cy = r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
        # Swipe to the next stage, and not past the ends.
        def drag(dx, dy=0):
            page.mouse.move(cx, cy); page.mouse.down(); page.mouse.move(cx + dx / 2, cy + dy / 2); page.mouse.move(cx + dx, cy + dy); page.mouse.up()
        drag(90); expect('no stage before the first', count(), '1 of 3')
        drag(-90); expect('swipe', count(), '2 of 3')
        expect('caption follows', page.locator('.enlarged-foot p').inner_text(), '2 two')
        page.keyboard.press('ArrowRight'); page.keyboard.press('ArrowRight'); expect('arrow keys', count(), '3 of 3')
        # Double tap, move, double tap back.
        page.mouse.dblclick(cx, cy); expect('double tap zooms', scale(), 2.5)
        drag(-90); expect('dragging a zoomed one moves it', count(), '3 of 3')
        drag(-9000, -9000)
        expect('it stays on screen', page.evaluate('''() => { const s = document.querySelector('.enlarged-stage').getBoundingClientRect(), i = document.querySelector('.enlarged-stage img').getBoundingClientRect();
          return i.right > s.left + s.width / 2 && i.bottom > s.top + s.height / 2; }'''))
        if '--shots' in sys.argv: page.screenshot(path=f'/tmp/zoomed-{width}.png')
        page.mouse.dblclick(cx, cy); expect('double tap again fits', scale(), 1)
        # Two fingers.
        cdp = ctx.new_cdp_session(page)
        cdp.send('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 2})
        touch = lambda kind, d: cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if d is None else [{'x': cx - d, 'y': cy, 'id': 1}, {'x': cx + d, 'y': cy, 'id': 2}]})
        touch('touchStart', 30); touch('touchMove', 45); touch('touchMove', 60); touch('touchEnd', None)
        page.wait_for_timeout(100)
        expect('pinch zooms', 1.7 < scale() < 2.3)
        cdp.send('Emulation.setTouchEmulationEnabled', {'enabled': False})
        # Each way of closing leaves the practice as it was.
        for label, close in (('X', lambda: page.locator('.enlarged-close').click()), ('Escape', lambda: page.keyboard.press('Escape')), ('Back', lambda: page.evaluate('history.back()'))):
            if not shown():
                pic.click()
                page.wait_for_timeout(100)
            expect(f'open before {label}', shown(), 1)
            close()
            page.wait_for_timeout(250)
            expect(f'{label} closes it', shown(), 0)
            expect(f'{label} leaves the screen alone', same())
            expect(f'{label} keeps your place', page.evaluate('scrollY'), y)
        expect('no pile of history entries', page.evaluate('history.length') <= entries + 1)
        # Back still leaves the practice afterwards.
        page.evaluate('history.back()')
        page.wait_for_timeout(500)
        expect('Back still works', page.evaluate('location.hash'), '')
        # One picture: opens from the keyboard, no arrows. In the library.
        page.evaluate('goTo("library")')
        page.wait_for_selector('.lib-card')
        page.evaluate('[...document.querySelectorAll(".lib-card")].forEach(c => { c.open = true; })')
        page.wait_for_timeout(400)
        page.locator('img.diagram[alt="Only one"]').first.focus()
        page.keyboard.press('Enter')
        page.wait_for_timeout(100)
        expect('one picture opens', shown(), 1)
        expect('one picture has no arrows', page.locator('.enlarged [aria-label="Next diagram"]').count(), 0)
        page.keyboard.press('Escape')
        page.wait_for_timeout(200)
        expect('and closes in the library', [shown(), page.evaluate('state.tab')], [0, 'library'])
        failures += errors
        ctx.close()
    browser.close()

print(f'Enlarging diagrams checked in {ROOT.name}')
for f in failures:
    print('FAIL', f)
sys.exit(1 if failures else 0)
