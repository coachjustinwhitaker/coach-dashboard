#!/usr/bin/env python3
"""What's new: welcome first, then one card per update, then the page in the menu. Run: python3 tests/whatsnew.py [folder] [--shots]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness
args = [a for a in sys.argv[1:] if a != '--shots']
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
failures = []
open_app = harness.opener(ROOT, failures)
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (320, 390, 1280):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        ctx, page, errors = open_app(b, width, {'role': 'head'})
        page.wait_for_selector('.home-week')
        expect('first visit: welcome only', [page.locator('.alpha-welcome').count(), page.locator('.news-card').count()], [1, 0])
        page.click('.alpha-welcome >> text=Got it'); page.wait_for_selector('.alpha-welcome', state='detached')
        expect('nothing to catch up on', page.locator('.news-card').count(), 0)
        page.evaluate("() => { localStorage.setItem('whats-new-user-me', '2026-12-23'); render(); }")
        page.wait_for_selector('.news-card')
        if '--shots' in sys.argv: page.screenshot(path=f'/tmp/news-{width}.png')
        expect('three to five lines, one thing to try', page.evaluate('() => WHATS_NEW.every((n, i) => n.lines.length >= 3 && n.lines.length <= 5 && n.tryThis && (!i || n.on < WHATS_NEW[i - 1].on))'))
        expect('fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        page.click('.news-card >> text=Got it'); page.wait_for_selector('.news-card', state='detached')
        page.reload(); page.wait_for_selector('.home-week')
        expect('once per update', page.locator('.news-card').count(), 0)
        page.evaluate('goTo("news")'); page.wait_for_selector('.news-card')
        expect('every update', page.locator('.news-card').count(), page.evaluate('WHATS_NEW.length'))
        expect('page fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        failures += errors; ctx.close()
    b.close()
print(f"What's new checked in {ROOT.name}")
for f in failures: print('FAIL', f)
sys.exit(1 if failures else 0)
