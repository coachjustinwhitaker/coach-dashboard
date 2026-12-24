#!/usr/bin/env python3
"""The library must not download every full diagram: small copies in the list, the full one when a card is opened.
Practices still fetch theirs up front, for the field. Run: python3 tests/pictures.py [folder]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness

ROOT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent).resolve()
harness.MOCK = harness.MOCK.replace(b'window.mockDb = db;', b'window.mockDb = db; ["3v3-four-goals", "low-block-switch"].forEach((n, i) => { db.activities[i].diagram = "diagrams/" + n + ".png"; });')
failures = []
open_app = harness.opener(ROOT, failures)

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (390, 1280):
        ctx, page, errors = open_app(browser, width, {'role': 'head'})
        page.wait_for_timeout(1500)  # keeping the next practices for offline finishes first
        got = []
        page.on('request', lambda r: '/diagrams/' in r.url and got.append(r.url.rsplit('/', 1)[1]))
        page.evaluate('goTo("library")')
        page.wait_for_selector('.lib-card')
        page.wait_for_timeout(500)
        full = [g for g in got if g.endswith('.png')]
        if full:
            failures.append(f'{width}: the library downloaded full diagrams: {full}')
        page.evaluate('[...document.querySelectorAll(".lib-card")].find(c => c.querySelector("img.diagram")).open = true')
        page.locator('.lib-card[open] img.diagram').scroll_into_view_if_needed()
        page.wait_for_timeout(500)
        if not any(g.endswith('.png') for g in got):
            failures.append(f'{width}: an opened card did not load its diagram')
        got.clear()
        page.evaluate('location.hash = hrefOf("practice", "ses-3")')
        page.wait_for_timeout(800)
        if not any(g.endswith('.png') for g in got):
            failures.append(f'{width}: a practice did not fetch its diagrams')
        failures += errors
        ctx.close()
    browser.close()

print(f'Library pictures checked in {ROOT.name}')
for f in failures:
    print('FAIL', f)
sys.exit(1 if failures else 0)
