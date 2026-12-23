#!/usr/bin/env python3
"""Session Builder: every action a coach can take asks the database for the right change.
Run: python3 tests/builder.py [folder] [--shots DIR]
     python3 tests/builder.py --record   (save the list of controls; only before a layout change)"""
import json, pathlib, sys
from playwright.sync_api import sync_playwright
from harness import opener

args = sys.argv[1:]
record = '--record' in args
shots = pathlib.Path(args.pop(args.index('--shots') + 1)) if '--shots' in args else None
args = [a for a in args if a not in ('--shots', '--record')]
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
CONTROLS = pathlib.Path(__file__).resolve().parent / 'builder-controls.json'
failures = []
open_app = opener(ROOT, failures)

# Everything a person can press or fill in on the screen, by the name a screen reader would give it.
INVENTORY = '''[...document.querySelectorAll("main :is(button, a, input, select, textarea, summary)")].map(e => {
  const name = e.getAttribute("aria-label") || (e.labels && e.labels[0] && e.labels[0].childNodes[0].textContent)
    || (["SELECT", "INPUT", "TEXTAREA"].includes(e.tagName) ? e.placeholder || e.type : e.textContent);
  return e.tagName.toLowerCase() + ": " + name.replace(/\\s+/g, " ").trim().replace(/[A-Z][a-z]{2}, [A-Z][a-z]{2} \\d+|[A-Z][a-z]{2} \\d+/g, "DATE").slice(0, 60);
})'''

def builder(page, session='ses-5', prep=''):
    page.evaluate('async ([id, prep]) => { closeDetail(); if (prep) eval(prep); state.tab = "builder"; state.builder = id; state.peek = null;'
                  ' window.mockWrites = []; await render(); window.mockWrites = []; }', [session, prep])
    page.wait_for_selector('.builder')

def writes(page, table, op):
    page.wait_for_timeout(120)
    return [w for w in page.evaluate('window.mockWrites || []') if w[0] == table and w[1] == op]

def expect(label, got, ok=lambda w: True):
    if not any(ok(w) for w in got):
        failures.append(f'{label}: expected database change did not happen ({json.dumps(got)[:200]})')

STATIONS = 'mockDb.session_activities.filter(i => i.session_id === "ses-5" && i.position < 3).forEach(i => i.station_set = 1)'
UNSTATION = 'mockDb.session_activities.forEach(i => i.station_set = null)'

with sync_playwright() as p:
    browser = p.chromium.launch()
    inventory = {}
    for width in (390, 1280):
        ctx, page, errors = open_app(browser, width, {'role': 'head', 'drafts': True})
        page.on('dialog', lambda d: d.accept())
        main = page.locator('main')
        press = lambda name, exact=True: main.get_by_role('button', name=name, exact=exact).first.click()
        W = f'head {width} '

        def case(label, fn, session='ses-5', prep=''):
            try:
                builder(page, session, prep)
                fn()
            except Exception as e:
                failures.append(W + label + ': ' + str(e).split('\n')[0])

        def add():
            main.locator('aside button[aria-label^="Add "]').first.click()
            expect(W + 'add', writes(page, 'session_activities', 'insert'), lambda w: w[2]['status'] == 'approved' and w[2]['session_id'] == 'ses-5')
        case('add', add)
        def move():
            press('Move down Sample warmup')
            expect(W + 'move down', writes(page, 'session_activities', 'update'), lambda w: w[2].get('position') == 2)
        case('move down', move)
        def move_up():
            press('Move up Sample ball')
            expect(W + 'move up', writes(page, 'session_activities', 'update'), lambda w: w[2].get('position') == 1)
        case('move up', move_up)
        def remove():
            press('Remove Sample ball')
            expect(W + 'remove', writes(page, 'session_activities', 'delete'), lambda w: w[3].get('id') == 'ses-5-1')
        case('remove', remove)
        def mins():
            box = main.get_by_label('Minutes for Sample ball')
            box.fill('25'); box.blur()
            expect(W + 'minutes', writes(page, 'session_activities', 'update'), lambda w: w[2].get('minutes') == 25)
        case('minutes', mins)
        def who():
            main.get_by_label('Who runs Sample ball').select_option('c:user-other')
            expect(W + 'who runs', writes(page, 'session_activities', 'update'), lambda w: w[2].get('owner_id') == 'user-other')
        case('who runs', who)
        def note():
            press('Add a note to Sample ball')
            box = main.get_by_label('Note on Sample ball')
            box.fill('Links to the game'); box.blur()
            expect(W + 'note', writes(page, 'session_activities', 'update'), lambda w: w[2].get('note') == 'Links to the game')
        case('note', note)
        def station():
            press('Run Sample ball as a station with the one above')
            expect(W + 'station', writes(page, 'session_activities', 'update'), lambda w: w[2].get('station_set') == 1)
        case('station', station)
        def unstation():
            press('Take out of stations')
            expect(W + 'take out of stations', writes(page, 'session_activities', 'update'), lambda w: 'station_set' in w[2] and w[2]['station_set'] is None)
        case('take out of stations', unstation, prep=STATIONS)
        page.evaluate(UNSTATION)
        def approve():
            press('Approve')
            expect(W + 'approve', writes(page, 'session_activities', 'update'), lambda w: w[2].get('status') == 'approved')
        case('approve', approve)
        def words():
            for label, column in (('Title', 'title'), ('Session goal', 'aim'), ('Question to ask the players', 'ask')):
                box = main.locator('.words-card').get_by_label(label, exact=True)
                box.fill('Words ' + column); box.blur()
                expect(W + label, writes(page, 'planned_sessions', 'update'), lambda w: w[2].get(column) == 'Words ' + column)
        case('words', words)
        def publish():
            press('Publish practice')
            if main.get_by_role('button', name='Publish as is').count():
                press('Publish as is')
            expect(W + 'publish', writes(page, 'planned_sessions', 'update'), lambda w: w[2].get('published_at') and w[3].get('id') == ['ses-5'])
        case('publish', publish)
        def spread():
            press('Publish practice')
            press('Spread it out')
            expect(W + 'fix times', writes(page, 'session_activities', 'update'), lambda w: w[2].get('minutes'))
            expect(W + 'fix then publish', writes(page, 'planned_sessions', 'update'), lambda w: w[2].get('published_at'))
        # The practice needs a set length, so give its weekday a rule whatever day the test runs.
        case('fix times', spread, prep="mockDb.schedule_rules[0].weekday = new Date(mockDb.planned_sessions[5].session_on + 'T12:00').getDay()")
        def week():
            press('Publish week')
            if main.get_by_role('button', name='Publish as is').count():
                press('Publish as is')
            expect(W + 'publish week', writes(page, 'planned_sessions', 'update'), lambda w: w[2].get('published_at') and len(w[3].get('id')) > 1)
        # Two unpublished practices in one week, whatever day the test runs.
        case('publish week', week, prep='const x = mockDb.planned_sessions; x[4].session_on = x[5].session_on; x[4].published_at = null')
        def back():
            press('Back to draft')
            expect(W + 'back to draft', writes(page, 'planned_sessions', 'update'), lambda w: 'published_at' in w[2] and w[2]['published_at'] is None)
        case('back to draft', back, session='ses-0')
        def review():
            press('Send for review')
            main.locator('.review-ask button.primary').click()
            expect(W + 'send for review', writes(page, 'planned_sessions', 'update'), lambda w: w[2].get('review_until'))
        case('send for review', review, prep='mockDb.planned_sessions[5].published_at = null')
        def progression():
            press('Save activities as a progression')
            boxes = main.locator('input.prog-pick')
            boxes.nth(0).check(); boxes.nth(1).check()
            main.get_by_label('Progression name').fill('My progression')
            press('Save progression')
            expect(W + 'progression', writes(page, 'progressions', 'insert'), lambda w: w[2]['name'] == 'My progression')
            expect(W + 'progression steps', writes(page, 'progression_steps', 'insert'), lambda w: len(w[2]) == 2)
        case('progression', progression)
        page.evaluate('state.progPick = null')
        def copy():
            main.get_by_text('Copy this plan to another practice').click()
            press('Copy')
            expect(W + 'copy', writes(page, 'session_activities', 'insert'), lambda w: len(w[2]) >= 3 and w[2][0]['session_id'] != 'ses-5')
        case('copy plan', copy)
        def drag():
            grips = main.locator('.plan .grip')
            a, b = grips.nth(0).bounding_box(), main.locator('.plan > [data-unit]').nth(1).bounding_box()
            page.mouse.move(a['x'] + 5, a['y'] + 5); page.mouse.down()
            page.mouse.move(a['x'] + 5, b['y'] + b['height'] * 0.8, steps=12); page.mouse.up()
            expect(W + 'drag', writes(page, 'session_activities', 'update'), lambda w: w[2].get('position') == 1)
        page.set_viewport_size({'width': width, 'height': 2600})
        case('drag', drag)
        page.set_viewport_size({'width': width, 'height': 844})
        def library():
            box = main.locator('aside input[type=search]')
            box.fill('defending')
            page.wait_for_timeout(150)
            if not main.locator('aside .lib-row', has_text='Sample defending').count():
                failures.append(W + 'search shows nothing')
            box.fill('')
        case('library search', library)
        for label, session, prep in (('draft', 'ses-5', ''), ('published', 'ses-0', ''), ('stations', 'ses-5', STATIONS)):
            builder(page, session, prep)
            inventory[f'head {width} {label}'] = sorted(set(page.evaluate(INVENTORY)))
            if shots:
                shots.mkdir(parents=True, exist_ok=True)
                page.screenshot(path=str(shots / f'builder-{width}-{label}.png'), full_page=True)
            over = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
            if over > 1:
                failures.append(f'{W}{label}: {over}px sideways scroll')
        page.evaluate(UNSTATION)
        failures.extend(W + e for e in errors)
        ctx.close()

        ctx, page, errors = open_app(browser, width, {'role': 'assistant', 'drafts': True})
        page.on('dialog', lambda d: d.accept())
        main = page.locator('main')
        A = f'assistant {width} '
        try:
            builder(page)
            main.locator('aside button[aria-label^="Request "]').first.click()
            expect(A + 'request', writes(page, 'session_activities', 'insert'), lambda w: w[2]['status'] == 'requested')
            builder(page, prep='mockDb.session_activities.find(i => i.id === "ses-5-2").requested_by = "user-me"')
            main.get_by_role('button', name='Remove Sample teammates').click()
            expect(A + 'withdraw request', writes(page, 'session_activities', 'delete'))
            builder(page, prep='mockDb.planned_sessions[5].review_until = new Date(Date.now() + 864e5).toISOString()')
            main.get_by_role('button', name='Looks good').click()
            expect(A + 'looks good', writes(page, 'plan_reviews', 'insert'), lambda w: w[2]['kind'] == 'good')
            inventory[f'assistant {width} review'] = sorted(set(page.evaluate(INVENTORY)))
            bad = [c for c in inventory[f'assistant {width} review'] if c.startswith(('button: Approve', 'button: Publish'))]
            if bad:
                failures.append(A + f'can see {bad}')
            if shots:
                page.screenshot(path=str(shots / f'builder-{width}-assistant.png'), full_page=True)
        except Exception as e:
            failures.append(A + str(e).split('\n')[0])
        failures.extend(A + e for e in errors)
        ctx.close()
    browser.close()

if record:
    CONTROLS.write_text(json.dumps(inventory, indent=1))
elif CONTROLS.exists():
    for key, was in json.loads(CONTROLS.read_text()).items():
        gone = sorted(set(was) - set(inventory.get(key, [])))
        if gone:
            failures.append(f'{key}: controls missing: {gone}')

print(f'Session Builder checked in {ROOT.name}')
for f in sorted(set(failures)):
    print('FAIL', f)
sys.exit(1 if failures else 0)
