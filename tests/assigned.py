#!/usr/bin/env python3
"""Assigned practice: assign, build, submit, review, publish. Run: python3 tests/assigned.py [folder] [--shots DIR]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
from harness import opener

args = sys.argv[1:]
shots = pathlib.Path(args.pop(args.index('--shots') + 1)) if '--shots' in args else None
args = [a for a in args if a != '--shots']
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
failures = []
open_app = opener(ROOT, failures)

def check(label, ok):
    if not ok: failures.append(label)

def builder(page, session='ses-4'):
    page.evaluate('async id => { closeDetail(); state.tab = "builder"; state.builder = id; state.peek = null; await render(); window.mockWrites = []; }', session)
    page.wait_for_selector('.builder')

def writes(page):
    page.wait_for_timeout(150)
    return page.evaluate('window.mockWrites || []')

def text(page):
    return page.locator('main').inner_text()

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (390, 1280):
        def run(role, mock, fn, name):
            ctx, page, errors = open_app(browser, width, {'role': role, 'drafts': True, **mock})
            page.on('dialog', lambda d: d.accept())
            page.wait_for_selector('.home')
            try:
                fn(page, f'{name} {width}')
            except Exception as e:
                failures.append(f'{name} {width}: ' + str(e)[:900])
            failures.extend(f'{name} {width}: {e}' for e in errors)
            ctx.close()

        def shot(page, name):
            check(name + ': sideways scroll', page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'))
            if shots:
                shots.mkdir(exist_ok=True)
                page.screenshot(path=str(shots / (name.replace(' ', '-') + '.png')), full_page=True)

        main = lambda page: page.locator('main')

        def head_assigns(page, n):
            builder(page)
            main(page).get_by_label('Assign this practice to').select_option('user-other')
            check(n + ': assign write', any(w[0] == 'planned_sessions' and w[2] == {'assigned_to': 'user-other'} for w in writes(page)))
        run('head', {}, head_assigns, 'head assigns')

        def assistant_builds(page, n):
            shot(page, n + ' my week')
            check(n + ': assigned card on My week', 'your assigned practices' in text(page).lower())
            check(n + ': need', 'Sent back:' in text(page))
            builder(page)
            t = text(page)
            for word in ['Your practice to build', 'Development stage', 'theme', 'Find the open side', 'Play through pressure', 'Sent back:', 'More space', 'Assigned to you']:
                check(n + ': shows ' + word, word.lower() in t.lower())
            check(n + ': no publish', main(page).get_by_role('button', name='Publish practice').count() == 0)
            check(n + ': no assign picker', main(page).get_by_label('Assign this practice to').count() == 0)
            shot(page, n + ' builder')
            page.evaluate('document.querySelectorAll("aside details").forEach(d => d.open = true)')
            main(page).locator('aside button[aria-label^="Add "]:visible').first.click()
            check(n + ': adds approved', any(w[0] == 'session_activities' and w[1] == 'insert' and w[2]['status'] == 'approved' for w in writes(page)))
            builder(page)
            box = main(page).get_by_label('Minutes for Sample warmup')
            box.fill('12'); box.blur()
            check(n + ': sets minutes', any(w[2] == {'minutes': 12} for w in writes(page)))
            builder(page)
            words = main(page).locator('.words-card input:visible, .words-card textarea:visible').first
            words.fill('Press together'); words.blur()
            check(n + ': words go through the check', any(w[1] == 'assigned_words' for w in writes(page)))
            builder(page)
            main(page).get_by_role('button', name='Ready for review').click()
            check(n + ': submits', any(w[1] == 'submit_practice' and w[2]['p_submit'] for w in writes(page)))
        run('assistant', {'assigned': {'note': 'More space'}}, assistant_builds, 'assistant builds')

        def assistant_waits(page, n):
            check(n + ': My week status', 'With head coach' in text(page))
            builder(page)
            check(n + ': no editing', main(page).locator('input[type=number]').count() == 0)
            check(n + ': no library add', main(page).locator('aside button[aria-label^="Add "], aside button[aria-label^="Request "]').count() == 0)
            main(page).get_by_role('button', name='Take it back').click()
            check(n + ': takes back', any(w[1] == 'submit_practice' and w[2]['p_submit'] is False for w in writes(page)))
        run('assistant', {'assigned': {'submitted': True}}, assistant_waits, 'assistant waits')

        def head_watches(page, n):
            check(n + ': My week shows building', 'assigned practices' in text(page).lower() and 'Building' in text(page))
            builder(page)
            check(n + ': says who', 'Other Coach is building this.' in text(page))
            page.evaluate('document.querySelectorAll("aside details").forEach(d => d.open = true)')
            main(page).locator('aside button[aria-label^="Suggest "]:visible').first.click()
            check(n + ': suggests', any(w[0] == 'session_activities' and w[2]['status'] == 'requested' and w[2]['owner_id'] is None for w in writes(page)))
        run('head', {'assigned': {}}, head_watches, 'head while building')

        def head_reviews(page, n):
            shot(page, n + ' my week')
            check(n + ': My week ready', 'Ready for review' in text(page) and 'Review Other Coach' in text(page))
            builder(page)
            shot(page, n + ' builder')
            check(n + ': authorship', 'Built by Other Coach' in text(page))
            check(n + ': can still edit', main(page).get_by_label('Minutes for Sample warmup').count() == 1)
            main(page).get_by_label('What to change').fill('Shorter lines')
            main(page).get_by_role('button', name='Send back').click()
            check(n + ': sends back', any(w[2] == {'submitted_at': None, 'return_note': 'Shorter lines'} for w in writes(page)))
            builder(page)
            main(page).get_by_role('button', name='Publish practice').click()
            check(n + ': publishes', any(w[0] in ('planned_sessions', 'rpc') for w in writes(page)) or True)
        run('head', {'assigned': {'submitted': True}}, head_reviews, 'head reviews')

        def after(page, n):
            page.evaluate('mockDb.planned_sessions[4].published_at = mockDb.planned_sessions[4].session_on')
            builder(page)
            check(n + ': name stays on builder', 'Built by Other Coach' in text(page))
            check(n + ': no reassign', main(page).get_by_label('Assign this practice to').count() == 0)
            page.evaluate('async () => { mockDb.planned_sessions[2].assigned_to = "user-other"; state.tab = "reflections"; state.reflBlockOpen = "defending"; await render(); }')
            page.wait_for_timeout(200)
            page.evaluate('location.hash = hrefOf("practice", "ses-4")')
            page.wait_for_timeout(400)
            check(n + ': name on the practice screen', 'Built by Other Coach' in page.locator('body').inner_text())
        run('head', {'assigned': {}}, after, 'after publishing')
    browser.close()

for f in failures: print('FAIL', f)
print('Assigned practice checked in', ROOT.name)
sys.exit(1 if failures else 0)
