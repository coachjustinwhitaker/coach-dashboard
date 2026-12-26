#!/usr/bin/env python3
"""Draw it and drafts: draw first, details first, coming back, finishing, changing a drawing, no signal.
Run: python3 tests/drawings.py [folder] [--shots]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness

args = [a for a in sys.argv[1:] if a != '--shots']
SHOTS = '--shots' in sys.argv
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
failures = []
open_app = harness.opener(ROOT, failures)
DRAFTS = '() => (mockDb.activity_drafts || [])'
WRITES = "name => (window.mockWrites || []).filter(w => w[0] === name && w[1] !== 'upsert')"

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (320, 390, 834, 1280):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        ctx, page, errors = open_app(browser, width, {'role': 'head'})
        fits = lambda label: expect(label + ' fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        shot = lambda name: SHOTS and page.screenshot(path=f'/tmp/dr-{name}-{width}.png')
        frame = page.frame_locator('.draw-box[open] iframe')
        def place(tool, x, y):
            frame.locator('#tool-' + tool).click()
            b = page.locator('.draw-box[open] iframe').bounding_box(); c = frame.locator('#canvas').bounding_box()
            page.mouse.click(c['x'] + c['width'] * x, c['y'] + c['height'] * y)
        def library(view=None):
            page.evaluate('state.libView = %r; goTo("library")' % (view or 'all'))
            page.wait_for_selector('.lib-main')
        def new():
            library()
            page.click('.pagehead >> text=New activity')
            page.wait_for_selector('.start-ways')

        # Home: one tap to a field. Nothing drawn, nothing kept. Something drawn: back on Home with the draft waiting.
        home = lambda: (page.evaluate('goTo("home")'), page.wait_for_selector('.home-week'))
        home(); fits('home'); shot('home')
        expect('no draft card yet', page.locator('.home-draft').count(), 0)
        page.click('.sketch-float' if width <= 700 else '.pagehead .sketch')
        frame.locator('#tool-us').wait_for()
        expect('straight to half a field', frame.locator('#field').inner_text().startswith('11v11 · Half field'))
        frame.locator('#back').click(); page.wait_for_selector('.draw-box[open]', state='detached')
        expect('nothing drawn, nothing kept', page.evaluate(DRAFTS), [])
        page.click('.sketch-float' if width <= 700 else '.pagehead .sketch')
        place('us', .4, .6)
        frame.locator('#back').click()
        page.wait_for_selector('.home-draft')
        expect('says what happened', page.locator('text=Saved as a draft').count(), 1)
        fits('home with a draft'); shot('home2')
        page.click('.home-draft .draft-open'); page.wait_for_selector('.draft-about')
        library('drafts'); page.click('.draft-card >> text=Delete'); page.wait_for_timeout(1000)
        expect('draft deleted', page.evaluate(DRAFTS), [])

        # Never a frame loaded while hidden: Safari can ignore taps in one.
        home(); page.wait_for_timeout(1500); expect('no hidden frame waiting', page.locator('.draw-box').count(), 0)
        page.evaluate("document.querySelector('.sketch-float').offsetParent !== undefined && [...document.querySelectorAll('.sketch-float, .pagehead .sketch')].find(b => b.offsetWidth).click()")
        frame.locator('#tool-us').wait_for(); page.wait_for_timeout(150); expect('on a field right away', frame.locator('#canvas').is_visible()); expect('drawn at full size', frame.locator('#canvas').bounding_box()['height'] > 250)
        c = frame.locator('#canvas').bounding_box(); page.mouse.click(c['x'] + c['width'] * .5, c['y'] + c['height'] * .5); page.wait_for_timeout(200)
        expect('the first tap places a player', page.evaluate('() => [...ideas.all.values()].filter(d => !d.gone && d.drawing?.stages[0].d.items.some(i => i.t === "us")).length'), 1)
        frame.locator('#back').click(); page.wait_for_selector('.draw-box[open]', state='detached'); page.wait_for_timeout(300)
        page.evaluate('() => { [...ideas.all.values()].forEach(d => dropIdea(d)); state.libView = "all"; }'); page.wait_for_timeout(1000)

        # Done closes it by itself, even if no message gets through.
        page.evaluate("() => { [...document.querySelectorAll('.sketch-float, .pagehead .sketch')].find(b => b.offsetWidth).click(); }"); frame.locator('#tool-us').wait_for()
        page.evaluate("() => { window.realPost = window.postMessage; window.postMessage = () => {}; }")
        frame.locator('#back').click(); page.wait_for_selector('.draw-box[open]', state='detached', timeout=3000)
        page.wait_for_timeout(900); page.evaluate('() => { window.postMessage = window.realPost; }')

        # Swiping back in the same instant as a change keeps the change.
        page.evaluate("() => { [...document.querySelectorAll('.sketch-float, .pagehead .sketch')].find(b => b.offsetWidth).click(); }"); frame.locator('#tool-us').wait_for(); page.wait_for_timeout(200)
        page.evaluate('''() => { const w = document.querySelector('.draw-box[open] iframe').contentWindow, n = w.document.getElementById('name');
          n.value = 'Last touch'; n.dispatchEvent(new w.Event('input')); drawTool.box.close(); }''')
        page.wait_for_timeout(700)
        expect('the last touch is kept', page.evaluate('() => [...ideas.all.values()].filter(d => !d.gone).map(d => d.drawing.name)'), ['Last touch'])
        page.evaluate('() => { [...ideas.all.values()].forEach(d => dropIdea(d)); }'); page.wait_for_timeout(1000)

        # The floating button: a phone only, on Home, Feed and Library, and it leaves the screen as it was.
        if width <= 700:
            seen = {}
            for t in ('home', 'feed', 'library', 'builder', 'reflections', 'roster', 'idps'):
                page.evaluate('t => goTo(t)', t); page.wait_for_timeout(500); seen[t] = page.locator('.sketch-float').count()
            expect('where it floats', [t for t, n in seen.items() if n], ['home', 'feed', 'library'])
            library(); page.fill('.lib-main input[type=search]', 'rondo'); expect('out of the way while typing', page.locator('.sketch-float').is_visible(), False)
            page.evaluate('document.activeElement.blur()')
            page.click('.sketch-float'); place('us', .4, .6); frame.locator('#back').click()
            page.wait_for_selector('.sketch-note'); fits('note')
            expect('the search is still there', page.input_value('.lib-main input[type=search]'), 'rondo')
            page.click('.sketch-note >> text=Open it'); page.wait_for_selector('.draft-about')
            page.evaluate('state.search = ""'); library('drafts'); page.click('.draft-card >> text=Delete'); page.wait_for_timeout(900)
        else: home(); expect('no floating button', page.locator('.sketch-float').is_visible(), False)

        # Backing out before starting leaves nothing behind.
        new(); fits('ways in'); shot('ways')
        page.click('text=Draw it first')
        frame.locator('#setup').get_by_text('Cancel').click()
        page.wait_for_selector('.draw-box[open]', state='detached')
        expect('nothing kept', page.evaluate(DRAFTS), [])

        # Draw first: it is a draft from the first tap, and Done is the only button.
        page.click('text=Draw it first')
        frame.locator('#go').click()
        place('us', .4, .4); place('us', .6, .6); place('them', .5, .5); place('ball', .42, .42)
        page.wait_for_timeout(1100)
        expect('saved while drawing', len(page.evaluate(DRAFTS)), 1)
        expect('says saved', 'Saved' in frame.locator('#status').get_attribute('title'))
        shot('draw')
        frame.locator('#name').fill('Find the Gap')
        frame.locator('#back').click()
        page.wait_for_selector('.draft-about')
        page.wait_for_timeout(300)
        expect('name carried over', page.input_value('.activity-page [name=name]'), 'Find the Gap')
        page.fill('.draft-about input', 'From Tuesday, the 6 kept hiding')
        page.click('text=Fill in blanks from the drawing')
        page.wait_for_selector('text=Filled in:')
        F = lambda n: page.evaluate('n => document.querySelector(".activity-page form").elements[n].value', n)
        expect('from the drawing', [F(n) for n in ('equipment', 'players_min', 'width_yd', 'length_yd', 'anchor')], ['4 cones, 1 ball, pinnies in 2 colors', '3', '15', '15', 'anywhere'])
        fits('draft page'); shot('draft')

        # A reload comes back to it. The library lists it, and nobody else's screens can hold it.
        page.wait_for_timeout(900)
        saved = page.evaluate(DRAFTS)
        expect('note and fields in the account', [saved[0]['note'], saved[0]['fields']['name'], saved[0]['fields']['equipment'][:7]], ['From Tuesday, the 6 kept hiding', 'Find the Gap', '4 cones'])
        page.click('.back-link')
        page.wait_for_selector('.draft-card')
        expect('listed', page.locator('.draft-card').inner_text().split('\n')[:2], ['Find the Gap', 'From Tuesday, the 6 kept hiding'])
        expect('never an activity', page.evaluate('() => mockDb.activities.some(a => a.name === "Find the Gap")'), False)
        fits('drafts'); shot('list')
        page.click('.draft-card >> text=Delete'); page.click('.draft-card >> text=Undo')
        page.wait_for_timeout(1000)
        expect('delete undone', len(page.evaluate(DRAFTS)), 1)

        # Pick it up, add a stage and Setup, close with the browser's Back.
        page.click('.draft-open')
        page.click('text=Edit the drawing')
        frame.locator('#addstage').click(); frame.locator('#menulist').get_by_text('Setup', exact=False).first.click()
        frame.locator('#addstage').click(); frame.locator('#menulist').get_by_text('Progression').click()
        page.go_back()
        page.wait_for_selector('.draw-box[open]', state='detached')
        page.wait_for_selector('text=3 pictures')
        expect('still on the draft', page.input_value('.activity-page [name=name]'), 'Find the Gap')

        # Finish it: the pictures and the drawing go on the activity, and the draft is gone.
        page.fill('[name=objective]', 'Get between two defenders.')
        page.evaluate('() => document.querySelectorAll(".form-stage").forEach(d => { if (d.textContent.includes("Coaching point")) d.open = true; })')
        page.fill('.pt-cue', 'Check your shoulder.')
        page.click('text=Add to the library')
        page.wait_for_selector('.lib-main', timeout=30000)
        rec = [w for w in page.evaluate(WRITES, 'activities') if w[1] == 'insert'][-1][2]
        ups = page.evaluate('() => window.mockUploads')
        expect('three pictures', [len(ups), {u[1] for u in ups} == {'image/png'}, max(u[2] for u in ups) < 2097152, rec['diagram'].split(';') == [u[0] for u in ups]], [3, True, True, True])
        expect('picture names', rec['diagram_caption'].split('\n'), ['Setup', '1 · Step 1', '2 · Step 2'])
        expect('drawing kept', len(rec['drawing']['stages']), 2)
        page.wait_for_timeout(900)
        expect('draft gone', page.evaluate(DRAFTS), [])

        # Its card: the Key comes from the drawing, and Setup has no words of its own.
        page.evaluate('rec => { Object.assign(mockDb.activities[1], rec, { id: "act-1", headline: "Split them", ages: [] }); }', rec)
        library()
        page.evaluate('() => [...document.querySelectorAll(".lib-card")].forEach(c => { c.open = c.textContent.includes("Find the Gap"); })')
        page.wait_for_timeout(300)
        c = page.locator('.lib-card[open] .dc')
        expect('card says setup', c.locator('.dc-block').inner_text().endswith('1 of 3 · Setup'))
        expect('setup has no heading', c.locator('.dc-heading').is_visible(), False)
        c.locator('.dc-keybtn').click()
        expect('key', c.locator('.dc-key li').all_inner_texts(), ['Your team', 'Opponent', 'Ball'])

        # What does the 8 do? Asked for each number on our team, skippable, saved without redrawing the pictures.
        page.click('.lib-card[open] >> text=Edit')
        page.click('text=Edit the drawing')
        frame.locator('#stages .st').nth(1).click()
        def tap_player(x, y):
            frame.locator('#tool-select').click()
            c = frame.locator('#canvas').bounding_box(); page.mouse.click(c['x'] + c['width'] * x, c['y'] + c['height'] * y)
        d = page.evaluate('() => mockDb.activities[1].drawing')
        us, them = [next(i for i in d['stages'][0]['d']['items'] if i['t'] == t) for t in ('us', 'them')]
        def spot(i):
            b = frame.locator('#canvas').evaluate('(c, [x, y]) => { const m = c.getScreenCTM(), k = 262 / 15; const p = new DOMPoint(34 + x * k, 34 + y * k).matrixTransform(m), r = c.getBoundingClientRect(); return [(p.x - r.x) / r.width, (p.y - r.y) / r.height]; }', [i['x'], i['y']])
            return b
        tap_player(*spot(us)); expect('no number, no question', frame.locator('#bar .job').count(), 0)
        frame.locator('#bar').get_by_text('8', exact=True).click()
        frame.locator('#bar .job').click()
        frame.locator('#jobtext').fill('Check in.\nThen get out of the way.')
        if SHOTS: shot('job')
        frame.locator('#menu [data-close]').click()
        frame.locator('#tool-erase').click()
        tap_player(*spot(them)); frame.locator('#bar').get_by_text('9', exact=True).click()
        expect('the other team is never asked', frame.locator('#bar .job').count(), 0)
        frame.locator('#back').click(); page.wait_for_selector('.draw-box[open]', state='detached')
        page.evaluate('() => document.querySelectorAll(".form-stage").forEach(d => { if (d.textContent.includes("Coaching points")) d.open = true; })')
        page.wait_for_selector('.jobs textarea')
        expect('asked in the form too', [page.locator('.jobs textarea').count(), page.input_value('.jobs textarea')], [1, 'Check in.\nThen get out of the way.'])
        fits('jobs in the form'); shot('jobs')
        page.click('text=Save changes'); page.wait_for_selector('.lib-main', timeout=30000)
        up = [w for w in page.evaluate(WRITES, 'activities') if w[1] == 'update'][-1][2]
        expect('jobs saved', up['drawing']['points'], {'8': 'Check in.\nThen get out of the way.'})
        page.evaluate('rec => { Object.assign(mockDb.activities[1], rec); }', up)
        n = page.evaluate('() => mockUploads.length')
        page.evaluate('() => { state.editActivity = "act-1"; goTo("activity"); }'); page.wait_for_selector('.activity-page')
        page.evaluate('() => document.querySelectorAll(".form-stage").forEach(d => { if (d.textContent.includes("Coaching points")) d.open = true; })')
        page.fill('.jobs textarea', 'Check in.')
        page.click('text=Save changes'); page.wait_for_selector('.lib-main')
        up2 = [w for w in page.evaluate(WRITES, 'activities') if w[1] == 'update'][-1][2]
        expect('words only: no new pictures', [page.evaluate('() => mockUploads.length'), 'diagram' in up2, up2['drawing']['points']], [n, False, {'8': 'Check in.'}])
        library()
        page.evaluate('() => [...document.querySelectorAll(".lib-card")].forEach(c => { c.open = c.textContent.includes("Find the Gap"); })')
        page.wait_for_selector('.job-layer circle', state='attached')
        c = page.locator('.lib-card[open] .dc').first
        c.locator('.job-layer circle').first.dispatch_event('click')
        expect('tap the player', c.locator('.job-says').inner_text().split('\n')[0], 'The 8')
        expect('his number lights up', c.locator('.job-chip').get_attribute('aria-pressed'), 'true')
        expect('no enlarge', page.locator('.enlarged').count(), 0)
        c.scroll_into_view_if_needed(); fits('job on the card'); shot('jobcard')
        c.locator('.job-chip').click(); expect('tap again to clear', 'Tap a player' in c.locator('.job-says').inner_text())
        expect('in the coaching points too', page.locator('.lib-card[open] .jobs-list .job-n').first.inner_text() if page.locator('.lib-card[open] .jobs-list .job-n').first.is_visible() else page.locator('.lib-card[open] .jobs-list .job-n').first.text_content(), '8')

        # Change the drawing on an activity: it stays a draft until the activity is saved, and can be thrown away.
        page.click('.lib-card[open] >> text=Edit')
        page.click('text=Edit the drawing')
        frame.locator('#stages .st').nth(1).click()
        expect('name is the activity\'s', frame.locator('#name').evaluate('e => e.readOnly'))
        place('cone', .3, .3)
        frame.locator('#back').click()
        page.wait_for_selector('.draw-box[open]', state='detached')
        library()
        library('drafts'); expect('listed apart from ideas', page.locator('.draft-card').inner_text().split('\n')[1].startswith('New drawing, not on the activity yet'))
        home(); expect('not on Home', page.locator('.home-draft').count(), 0)
        page.evaluate('() => { state.editActivity = "act-1"; goTo("activity"); }')
        page.wait_for_selector('text=until you save')
        fits('edit'); shot('edit')
        page.click('text=Throw it away')
        page.wait_for_selector('text=until you save', state='detached')

        # Details first, with no signal: kept on the device, in the account once it is back.
        new()
        page.evaluate('window.mockOffline = true')
        page.click('text=Start with the details')
        page.fill('[name=name]', 'Rainy Night Idea')
        page.wait_for_timeout(1000)
        expect('says where it is', page.inner_text('.draft-status'), '✓ Saved on this device')
        expect('on the device', 'Rainy Night Idea' in page.evaluate('() => localStorage.getItem("fw-drafts-user-me")'))
        page.reload(); page.wait_for_selector('.activity-page')
        expect('a refresh comes back to it', page.input_value('.activity-page [name=name]'), 'Rainy Night Idea')
        page.wait_for_timeout(900)
        expect('then in the account', [d['fields']['name'] for d in page.evaluate(DRAFTS)], ['Rainy Night Idea'])
        # A picture that can't be made: the activity isn't saved, and nothing is lost.
        page.click('text=Draw it'); frame.locator('#go').click(); frame.locator('#back').click()
        page.wait_for_selector('text=Edit the drawing')
        page.evaluate('() => { drawingPictures = async () => { throw new Error("The picture could not be made."); }; }')
        page.fill('[name=objective]', 'Look early.')
        page.evaluate('() => document.querySelectorAll(".form-stage").forEach(d => { if (d.textContent.includes("Coaching point")) d.open = true; })')
        page.fill('.pt-cue', 'Look early.')
        page.click('text=Add to the library')
        page.wait_for_selector('.msg.error')
        expect('a failed save keeps it all', [page.input_value('[name=objective]'), page.locator('text=Edit the drawing').count(), len(page.evaluate(DRAFTS))], ['Look early.', 1, 1])
        page.wait_for_timeout(900)
        page.evaluate('forgetDevice()')
        expect('signing out clears the device', page.evaluate('() => localStorage.getItem("fw-drafts-user-me")'), None)
        failures += [f'{width} {e}' for e in errors]
        ctx.close()
    browser.close()

print(f'Drawing and drafts checked in {ROOT.name}')
for f in failures: print('FAIL', f)
sys.exit(1 if failures else 0)
