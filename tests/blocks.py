#!/usr/bin/env python3
"""The blocks in Methodology: a question under every title, a short card inside, the full explainer folded under Go deeper, and the
same card from a block tag. U13 has five, U12 four. Run: python3 tests/blocks.py [alpha] [--shots]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness
ROOT = pathlib.Path(__file__).resolve().parent.parent
if 'alpha' in sys.argv: ROOT /= 'alpha'
failures = []
open_app = harness.opener(ROOT, failures, at='2026-12-29T09:00:00')
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (320, 390, 1180):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        ctx, page, errors = open_app(b, width, {'role': 'head'})
        page.evaluate("goTo('method')"); page.wait_for_timeout(1200)
        folds = page.locator('.age-fold:has(.bk-explain)')
        expect('five blocks', folds.count(), 5)
        expect('questions show while closed', page.locator('.age-fold summary .bk-q').evaluate_all('els => els.filter(e => e.getClientRects().length).length'), 5)
        if '--shots' in sys.argv: page.screenshot(path=f'/tmp/blocks-{width}.png')
        for i in range(5):
            folds.nth(i).locator('summary').first.click(); page.wait_for_timeout(150)
            expect(f'card {i}', [folds.nth(i).locator('.bk-explain').first.locator(':scope > div li').count(), folds.nth(i).locator('.bk-deep').get_attribute('open')], [5, None])
        if '--shots' in sys.argv: folds.nth(4).screenshot(path=f'/tmp/blocks-open-{width}.png')
        folds.nth(1).locator('.bk-deep summary').click(); page.wait_for_timeout(150)
        expect('go deeper', folds.nth(1).locator('.bk-deep').inner_text().count('scanning and first touch matter'), 1)
        expect('fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        page.evaluate("aboutBlock('moment')"); page.wait_for_timeout(300)
        expect('from a tag', [page.locator('dialog .bk-q').inner_text(), page.locator('dialog .bk-deep').count()], ['How do we create and finish a chance together?', 1])
        if '--shots' in sys.argv: page.screenshot(path=f'/tmp/blocks-pop-{width}.png')
        expect('no old words', page.evaluate("[Object.values(BLOCK_INFO).every(a => Object.keys(a).every(k => BLOCK_CARDS[k] && !a[k].tag)), Object.keys(BLOCK_INFO.u12).length]"), [True, 4])
        failures += [f'{width} {e}' for e in errors]; ctx.close()
    b.close()
print('\n'.join(failures) or 'Blocks: all good'); sys.exit(bool(failures))
