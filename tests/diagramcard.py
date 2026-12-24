#!/usr/bin/env python3
"""The diagram card: header, Key, heading, action line, question and skills, in the Library, Session Builder and Run it.
Run: python3 tests/diagramcard.py [folder] [--shots]"""
import json, pathlib, re, sys
from playwright.sync_api import sync_playwright
import harness

args = [a for a in sys.argv[1:] if a != '--shots']
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
real = {a['slug']: a for a in json.loads((ROOT / 'starter-activities.json').read_text())}
use = [real[s] for s in ('rondo-6v2', 'low-block-switch', '3v3-beat-your-player-bonus')]
harness.MOCK = harness.MOCK.replace(b'window.mockDb = db;', b'window.mockDb = db; ' + json.dumps(use).encode() + b'''.forEach((a, i) => Object.assign(db.activities[i], a, { id: db.activities[i].id, slug: a.slug }));''')
failures = []
# Every picture in the starter file has a Key.
keys = json.loads((ROOT / 'diagramkeys.js').read_text().split('=', 1)[1].rstrip().rstrip(';'))
failures += [f'no Key for {p}: finish it with tools/diagrams/restyle.py' for a in real.values() for p in (a.get('diagram') or '').split(';')
             if p and re.sub(r'^diagrams/|\.\w+$', '', p) not in keys]
open_app = harness.opener(ROOT, failures)

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (320, 390, 1280):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        ctx, page, errors = open_app(browser, width, {'role': 'head'})
        page.evaluate('goTo("library")')
        page.wait_for_selector('.lib-card')
        def card(name):
            page.evaluate('n => [...document.querySelectorAll(".lib-card")].forEach(c => { c.open = c.textContent.includes(n); })', name)
            page.wait_for_timeout(300)
            return page.locator('.lib-card[open] .dc').first
        text = lambda c, sel: c.locator(sel).first.inner_text()
        c = card('Rondo 6v2')
        expect('block', text(c, '.dc-block'), 'B2 · Me & my Teammates')
        expect('name', text(c, '.dc-name'), 'Rondo 6v2')
        expect('size', text(c, '.dc-size'), '15 × 15 yds')
        expect('heading', text(c, '.dc-heading'), 'Split the defenders')
        expect('question', text(c, '.dc-ask'), 'What could you see before you received?')
        expect('skills', text(c, '.dc-trains').replace(' Drafted', '').replace('Drafted', '').split(), 'Trains Passing & Movement, Perception & Preparation'.split())
        expect('question not repeated', page.locator('.lib-card[open] .coachit').first.evaluate('e => e.textContent.includes("What could you see before you received?")'), False)
        expect('key closed', c.locator('.dc-key').is_visible(), False)
        if '--shots' in sys.argv: c.scroll_into_view_if_needed(); page.locator('.lib-card[open]').first.screenshot(path=f'/tmp/dc-lib-{width}.png')
        c.locator('.dc-keybtn').click()
        expect('key', c.locator('.dc-key li').all_inner_texts(), ['Your team', 'Opponent', 'Ball', 'Pass', 'Run'])
        if '--shots' in sys.argv: c.screenshot(path=f'/tmp/dc-key-{width}.png')
        # Stages: the words follow the picture.
        c = card('Low Block Switch')
        expect('stage', text(c, '.dc-block'), 'B5 · Me & the Moment · 1 of 3 · No defense')
        c.locator('.diagrams').evaluate('e => { e.style.scrollBehavior = "auto"; e.scrollLeft = e.clientWidth * 2.2; }')
        page.wait_for_timeout(600)
        expect('last stage', text(c, '.dc-block'), 'B5 · Me & the Moment · 3 of 3 · Half pressure')
        expect('its line', text(c, '.dc-action'), 'Switch it. Play 2 if the defender steps to 7.')
        # Nothing written yet: picture and question only. A size that changes by age isn't given as one size.
        c = card('Beat Your Player')
        expect('no heading yet', [c.locator('.dc-heading').is_visible(), c.locator('.dc-action').is_visible()], [False, False])
        expect('question anyway', text(c, '.dc-ask'), 'What made you decide to dribble instead of pass?')
        expect('no one size', text(c, '.dc-size'), 'Quarter field')
        expect('no sideways scroll', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        page.evaluate('location.hash = hrefOf("practice", "ses-3")')
        page.wait_for_timeout(900)
        expect('on Run it', page.locator('.runpanel .dc >> visible=true').count() >= 1)
        expect('Run it says the name once', page.locator('.runpanel .headline >> visible=true').count(), 0)
        if '--shots' in sys.argv: page.screenshot(path=f'/tmp/dc-run-{width}.png', full_page=True)
        failures += errors
        ctx.close()
    browser.close()

print(f'Diagram card checked in {ROOT.name}')
for f in failures: print('FAIL', f)
sys.exit(1 if failures else 0)
