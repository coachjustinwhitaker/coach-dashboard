#!/usr/bin/env python3
"""Where an activity came from: the form, what gets saved, the credit on the card, the filter and the print.
Run: python3 tests/source.py [--shots]"""
import json, pathlib, sys
from playwright.sync_api import sync_playwright
import harness
ROOT = pathlib.Path(__file__).resolve().parent.parent
failures = []
open_app = harness.opener(ROOT, failures)
shots = '--shots' in sys.argv
with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (320, 390, 834, 1180):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        ctx, page, errors = open_app(browser, width, {'role': 'head'})
        page.evaluate("Object.assign(state, { editActivity: null, draftId: null, byDetails: true }); goTo('activity')")
        page.wait_for_selector('.src-pick')
        rec = lambda: page.evaluate("(({source_kind:k,source_from:f,source_url:u,source_change:c}) => [k,f,u,c])(readForm(document.querySelector('.activity-page form')))")
        way = lambda t: page.locator('.src-ways label', has_text=t).click()
        expect('starts blank', [rec(), page.locator('.src-more').is_visible()], [[None] * 4, False])
        way('My own'); expect('own asks nothing more', [rec(), page.locator('.src-more').is_visible()], [['own', None, None, None], False])
        way('Adapted'); expect('adapted asks', [page.locator('.src-more').is_visible(), page.locator('[name=source_change]').is_visible()], [True, True])
        page.fill('[name=source_from]', 'A clinic, spring 2026'); page.fill('[name=source_url]', 'example.com/clinic'); page.fill('[name=source_change]', 'Smaller grid.')
        expect('adapted', rec(), ['adapted', 'A clinic, spring 2026', 'https://example.com/clinic', 'Smaller grid.'])
        if shots: page.locator('.src-pick').scroll_into_view_if_needed(); page.screenshot(path=f'/tmp/src-form-{width}.png')
        expect('no sideways scroll', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        way('As I found it'); expect('found', [rec(), page.locator('[name=source_change]').is_visible()], [['found', 'A clinic, spring 2026', 'https://example.com/clinic', None], False])
        # The draft keeps it.
        expect('draft keeps it', page.evaluate('listIdeas()[0]?.fields.source_from'), 'A clinic, spring 2026')
        way('My own'); expect('changed mind leaves nothing', rec(), ['own', None, None, None])
        # Saving: a credit needs a name; then it lands on the activity.
        way('Adapted'); page.fill('[name=source_from]', '')
        page.fill('[name=name]', 'Corner Escape'); page.fill('[name=objective]', 'Get out of the corner.')
        page.evaluate("document.querySelectorAll('.form-stage').forEach(d => { d.open = d.textContent.includes('Coaching points'); })")
        page.locator('.pt-cue').first.fill('Look first.')
        errors.clear()
        page.click('.activity-page button.primary:has-text("Add to the library")'); page.wait_for_timeout(300)
        expect('needs a name', page.evaluate("(window.mockWrites || []).some(w => w[0] === 'activities')"), False)
        expect('says so', page.locator('.form-problem').inner_text(), 'Say who or what it came from, or pick My own.')
        errors.clear()
        page.fill('[name=source_from]', 'A clinic, spring 2026')
        page.click('.activity-page button.primary:has-text("Add to the library")'); page.wait_for_timeout(900)
        sent = [w for w in page.evaluate('mockWrites') if w[0] == 'activities']
        expect('saved', [len(sent), sent[-1][1]] + [sent[-1][2][k] for k in ('source_kind', 'source_from', 'source_url', 'source_change')],
               [1, 'insert', 'adapted', 'A clinic, spring 2026', 'https://example.com/clinic', 'Smaller grid.'])
        # The stand-in database doesn't keep new rows, so put it there and reload the screen.
        chips = lambda: page.locator('button', has_text='My activities').count()
        page.evaluate("mockDb.activities.forEach(a => { a.created_by = state.user.id; a.slug ||= a.id; }); goTo('library'); render()"); page.wait_for_timeout(500)
        expect('library ones are not mine', chips(), 0)
        page.evaluate("r => { mockDb.activities.push({ ...mockDb.activities[0], ...r, id: 'esc', slug: null, status: 'approved', created_by: state.user.id }); goTo('library'); render(); }", sent[-1][2]); page.wait_for_timeout(700)
        page.locator('button', has_text='My activities').click()
        expect('my activities', [page.locator('.lib-card').count(), 'Corner Escape' in page.locator('.lib-card').first.inner_text()], [1, True])
        if shots: page.evaluate('scrollTo(0, 0)'); page.screenshot(path=f'/tmp/src-mine-{width}.png')
        page.locator('button', has_text='All').first.click()
        # Blocks go by their full names: a menu on a phone, buttons on bigger screens. One filter behind both.
        menu, chip = page.locator('.lib-block-pick'), page.locator('.lib-block-chips button')
        expect('menu or buttons', [menu.is_visible(), chip.first.is_visible()], [width <= 700, width > 700])
        expect('full names', all('Me &' in x and len(x) > 6 for x in (menu.locator('option').all_text_contents()[1:] if width <= 700 else chip.all_text_contents())))
        everything = page.locator('.lib-card').count()
        menu.select_option('defending') if width <= 700 else chip.nth(2).click()
        expect('block filter', [page.evaluate('state.blockFilter'), page.locator('.lib-card').count() < everything], ['defending', True])
        expect('block row fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        if shots: page.evaluate('scrollTo(0, 0)'); page.screenshot(path=f'/tmp/src-block-{width}.png')
        menu.select_option('') if width <= 700 else chip.nth(2).click()
        expect('block filter off', page.locator('.lib-card').count(), everything)
        # The card shows it; an activity with no source shows nothing.
        page.evaluate("[...document.querySelectorAll('.lib-card')].forEach(c => { c.open = c.textContent.includes('Corner Escape'); })"); page.wait_for_timeout(300)
        expect('credit', page.locator('.lib-card[open] .credit').inner_text().replace('\n\n', '\n'), 'Adapted from A clinic, spring 2026 ↗\nWhat changed: Smaller grid.')
        expect('link', page.locator('.lib-card[open] .credit a').get_attribute('href'), 'https://example.com/clinic')
        expect('only there', page.locator('.credit').count(), 1)
        if shots: page.locator('.lib-card[open] .credit').scroll_into_view_if_needed(); page.screenshot(path=f'/tmp/src-card-{width}.png')
        # The filter finds it, and the rest are "not filled in yet".
        page.evaluate("document.querySelector('.lib-more').open = true")
        page.select_option('.lib-more [name=source]', 'other'); expect('filter: someone else', page.locator('.lib-card').count(), 1)
        page.select_option('.lib-more [name=source]', 'none'); expect('filter: not filled in', page.locator('.lib-card', has_text='Corner Escape').count(), 0)
        expect('print', page.evaluate("[creditText({source_kind:'found',source_from:'X'}), creditText({source_kind:'own'}), creditText({})]"), ['From X', '', ''])
        # A script address can't become a link.
        expect('only web links', page.evaluate("creditLine({source_kind:'found',source_from:'X',source_url:'javascript:alert(1)'}).querySelector('a')"), None)
        failures += [f'{width} error: {e}' for e in errors]
        ctx.close()
    browser.close()
print('\n'.join(failures) or 'Source: all good'); sys.exit(bool(failures))
