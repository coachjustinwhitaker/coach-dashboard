#!/usr/bin/env python3
"""Back goes to the last screen, not out of the app. Run: python3 tests/back.py [folder]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
from harness import opener

ROOT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent).resolve()
failures = []
open_app = opener(ROOT, failures)

def expect(label, got, want):
    if got != want:
        failures.append(f'{label}: {got!r}, expected {want!r}')

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (390, 1280):
        ctx, page, errors = open_app(browser, width, {'role': 'head', 'owner': True})
        def settle():
            page.wait_for_timeout(120)
            page.wait_for_function('!document.body.classList.contains("loading")')
            page.wait_for_timeout(60)
        def go(js):
            page.evaluate(js)
            settle()
        def back():
            page.evaluate('history.back()')
            settle()
        where = lambda: page.evaluate('location.hash || state.tab')
        title = lambda: page.locator('main h1').first.inner_text()
        settle()
        # Out through several screens, then all the way back.
        titles = [title()]
        for js in ('goTo("library")', 'goTo("roster")', 'state.playerId = "p0"; goTo("player")', 'state.playerId = "p1"; goTo("player")', 'goTo("season")'):
            go(js)
            titles.append(title())
        expect(f'{width} two players are two screens', titles[3] != titles[4], True)
        for want in reversed(titles[:-1]):
            back()
            expect(f'{width} back to', title(), want)
        page.evaluate('history.forward()')
        settle()
        expect(f'{width} forward', where(), 'library')
        # The same tab twice is one screen.
        go('goTo("feed")'); go('goTo("feed")'); go('render()')
        back()
        expect(f'{width} same tab twice', where(), 'library')
        # A practice: Back leaves it, and comes back to it after going on somewhere else.
        go('location.hash = hrefOf("practice", "ses-3")')
        expect(f'{width} practice opens', where(), '#practice=ses-3')
        go('goTo("reflections")')
        expect(f'{width} leaves the practice', where(), 'reflections')
        back()
        expect(f'{width} back to the practice', where(), '#practice=ses-3')
        page.locator('.backlink').click()
        settle()
        expect(f'{width} the practice\'s own Back', where(), 'library')
        # A new screen starts at the top; going back returns to where you were on the last one.
        page.set_viewport_size({'width': width, 'height': 500}) # Home fits a big screen, so make it short enough to scroll
        go('goTo("home")')
        page.evaluate('window.scrollTo(0, 250)')
        page.wait_for_timeout(100)
        was = page.evaluate('window.scrollY')
        expect(f'{width} Home is long enough to scroll', was > 50, True)
        go('goTo("help")')
        expect(f'{width} a new screen starts at the top', page.evaluate('window.scrollY'), 0)
        back()
        expect(f'{width} scroll position after Back', page.evaluate('window.scrollY'), was)
        go('goTo("help")'); go('goTo("feed")')
        # A refresh keeps the screen, and Back still works after it.
        page.reload()
        page.wait_for_selector('.shell')
        settle()
        expect(f'{width} refresh', where(), 'feed')
        back()
        expect(f'{width} back after a refresh', where(), 'help')
        failures += errors
        ctx.close()
        # Opened from a link: the practice's Back goes Home, since nothing came before it.
        ctx, page, errors = open_app(browser, width, {'role': 'head'})
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto('https://app.test/#practice=ses-3')
        page.wait_for_selector('.backlink')
        settle()
        page.locator('.backlink').click()
        settle()
        expect(f'{width} Back on a shared link', where(), 'home')
        failures += errors
        ctx.close()
    browser.close()

print(f'Back button checked in {ROOT.name}')
for f in failures:
    print('FAIL', f)
sys.exit(1 if failures else 0)
