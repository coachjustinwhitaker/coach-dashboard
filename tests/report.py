#!/usr/bin/env python3
"""Error reports and the feedback box: what's sent, what never is, and that the page keeps its place. Run: python3 tests/report.py [--shots]"""
import json, pathlib, re, subprocess, sys
from playwright.sync_api import sync_playwright
import harness
ROOT = pathlib.Path(__file__).resolve().parent.parent
failures, shots = [], '--shots' in sys.argv
open_app = harness.opener(ROOT, failures)
if subprocess.run([sys.executable, str(ROOT / 'tools/make_stepwords.py'), '--check']).returncode: failures.append('stepwords.js is out of date: run python3 tools/make_stepwords.py')
SENT = """() => { const real = db.rpc.bind(db); window.sent = []; window.down = false;
  db.rpc = async (fn, a) => fn === 'report_error' ? (down ? { error: { message: 'Failed to fetch' } } : (sent.push(a.r), { data: null, error: null })) : real(fn, a);
  localStorage.setItem('alpha-welcome-' + state.user.id, '1'); markNews(); return goTo('home'); }"""
FIELDS = {'kind', 'error', 'what', 'spot', 'screen', 'version', 'role', 'device', 'steps', 'at', 'code'}
SECRET = 'Zephyrine'
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (320, 390, 834, 1180):
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        def start(role='head', owner=False):
            ctx, page, errors = open_app(b, width, {'role': role, 'owner': owner}); page.evaluate(SENT); page.wait_for_timeout(700); return ctx, page, errors

        # Try to leak a name every way we can think of.
        ctx, page, errors = start()
        page.evaluate("n => { mockDb.players[0].first_name = n; mockDb.teams[0].name = n + ' FC'; }", SECRET)
        page.evaluate("goTo('roster')"); page.wait_for_timeout(500)
        page.locator('.player-link').first.click(); page.wait_for_timeout(500)
        def refuse(code, message): page.evaluate("([code, message]) => act(async () => { throw Object.assign(new Error(message), { code, details: 'Key (name)=(' + message + ')' }); })", [code, message]); page.wait_for_timeout(300)
        refuse('23505', f'duplicate key value violates unique constraint "players_name_key" {SECRET}')
        expect('coach sees a code, not the database', bool(re.search(r'That didn’t save\. .*Code FW-\d{4}\.', page.locator('.msg.error').inner_text())))
        refuse('22P02', f'invalid input syntax for type integer: "{SECRET}"')
        refuse('42501', f'permission denied for table {SECRET}')
        refuse('42501', 'permission denied for table feedback')
        page.evaluate("n => { const e = new TypeError(n + ' went wrong'); reportCrash(e); reportCrash(new Error(n)); reportCrash(n); reportCrash({ message: n, code: n + ' x' }); reportCrash({ message: n, code: 'FW', name: n }); }", SECRET)
        page.evaluate("async () => { try { null.x; } catch (e) { reportCrash(e); } await new Promise(r => setTimeout(r, 200)); }")
        sent = page.evaluate('sent'); flat = json.dumps(sent)
        expect('no names anywhere', [SECRET.lower() in flat.lower(), 'coach@example.com' in flat, 'user-me' in flat], [False, False, False])
        expect('only the listed fields', set().union(*[set(r) for r in sent]) <= FIELDS)
        expect('constraint kept, value dropped', sent[0]['what'], 'violates unique constraint "players_name_key"')
        expect('message left out', [r['what'] for r in sent[1:3]], [None, None])
        expect('table named', sent[3]['what'], 'permission denied for table feedback')
        expect('browser message kept', sent[-1]['what'], "Cannot read properties of null (reading 'x')")
        expect('player button is just a button', any(re.match(r'roster: button \(link\)', s) for s in sent[0]['steps']))
        n = len(sent); refuse('42501', 'permission denied for table feedback'); expect('once each', page.evaluate('sent.length'), n)
        # The app's own messages, and no signal, aren't errors.
        for bad in ("new Error('End time needs to be after start time.')", "new TypeError('No signal. That did not save.')", "Object.assign(new Error('Ask your DOC.'), { code: 'P0001' })"):
            page.evaluate("act(async () => { throw %s; })" % bad); page.wait_for_timeout(250)
            expect('own message shown as is', [page.evaluate('sent.length'), 'Code FW' in page.locator('.msg.error').inner_text()], [n, False])
        ctx.close()

        # A practice's screen name has no ID in it. An answer is just an answer.
        ctx, page, errors = start()
        page.evaluate("state.practiceMode['ses-2'] = 'reflect'; location.hash = hrefOf('practice', 'ses-2')"); page.wait_for_timeout(700)
        page.locator('.feedback [aria-pressed]').first.click(); page.wait_for_timeout(300)
        page.evaluate("reportCrash(new RangeError('x'))"); page.wait_for_timeout(200)
        r = page.evaluate('sent')[-1]
        expect('no record ID, no answer', [r['screen'], r['steps'][-1].split(' (')[0], 'ses-' in json.dumps(r)], ['practice', 'practice: an answer', False])
        # No signal: kept, then sent. Survives a reload.
        page.evaluate("down = true; reportCrash(new EvalError('x'))"); page.wait_for_timeout(200)
        expect('kept on the device', page.evaluate("JSON.parse(localStorage.getItem('fw-reports')).length"), 1)
        page.evaluate("down = false; sendReports()"); page.wait_for_timeout(200)
        expect('sent later', [page.evaluate('sent.at(-1).error'), page.evaluate("localStorage.getItem('fw-reports')")], ['EvalError', None])
        # A screen that won't open gives a code.
        page.evaluate("VIEWS.help[1] = () => { throw new TypeError('x'); }; goTo('help')"); page.wait_for_timeout(500)
        expect('screen says so', 'Could not load this screen' in page.locator('.msg.error').inner_text())
        ctx.close()

        # The feedback box: over the page, half-typed work underneath stays.
        ctx, page, errors = start()
        page.evaluate("goTo('roster')"); page.wait_for_timeout(600)
        page.locator('main input[name=first_name]').first.fill('Half typed')
        page.evaluate('scrollTo(0, 150)'); y = page.evaluate('scrollY')
        if width <= 700: page.locator('nav .more').click()
        page.get_by_role('button', name='Send feedback').click(); page.wait_for_timeout(200)
        expect('opens over the page', [page.locator('.fb-box[open]').count(), page.evaluate('state.tab'), page.locator('nav.open').count()], [1, 'roster', 0])
        expect('asks for no names', 'No player names, please.' in page.locator('.fb-box').inner_text())
        box = page.locator('.fb-box').bounding_box(); expect('fits', [box['x'] >= 0, box['x'] + box['width'] <= width, box['y'] + box['height'] <= 844], [True] * 3)
        if shots: page.screenshot(path=f'/tmp/fb-{width}.png')
        page.fill('.fb-box textarea', 'This is confusing')
        page.go_back(); page.wait_for_timeout(300)
        expect('Back only closes it', [page.locator('.fb-box').count(), page.evaluate('state.tab'), page.locator('main input[name=first_name]').first.input_value(), page.evaluate('scrollY')], [0, 'roster', 'Half typed', y])
        page.evaluate('openFeedback()'); expect('what you wrote is still there', page.locator('.fb-box textarea').input_value(), 'This is confusing')
        page.locator('.fb-box .primary').click(); page.wait_for_timeout(300)
        expect('thanks', 'Sent. Thank you.' in page.locator('.fb-box').inner_text())
        row = next(w[2] for w in page.evaluate('mockWrites') if w[0] == 'app_feedback')
        expect('what went', [row['body'], row['screen'], row['code'], len(row['steps']) > 0], ['This is confusing', 'roster', None, True])
        page.wait_for_timeout(1700); expect('closes itself', [page.locator('.fb-box').count(), page.locator('main input[name=first_name]').first.input_value(), page.evaluate('fbox.ignoreBack')], [0, 'Half typed', False])
        page.evaluate('openFeedback()'); expect('fresh next time', page.locator('.fb-box textarea').input_value(), ''); page.keyboard.press('Escape'); page.wait_for_timeout(300)
        # It didn't send: say so and keep the words.
        page.evaluate("() => { const real = db.from; db.from = t => t === 'app_feedback' ? { insert: async () => ({ error: { message: 'Failed to fetch' } }) } : real(t); openFeedback(); }")
        page.fill('.fb-box textarea', 'Keep me'); page.locator('.fb-box .primary').click(); page.wait_for_timeout(300)
        expect('kept when it fails', ['No signal' in page.locator('.fb-box').inner_text(), page.locator('.fb-box textarea').input_value()], [True, 'Keep me'])
        page.locator('.fb-close').click(); page.wait_for_timeout(300)
        # From an error, the code comes along.
        page.evaluate("fbox.draft = ''; act(async () => { throw Object.assign(new Error('x'), { code: '42501' }); })"); page.wait_for_timeout(400)
        if shots: page.screenshot(path=f'/tmp/err-{width}.png')
        page.locator('.msg.error button').click(); page.wait_for_timeout(200)
        expect('carries the code', bool(re.search(r'About FW-\d{4}', page.locator('.fb-box').inner_text())))
        expect('no sideways scroll', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        failures += [f'{width} {e}' for e in errors]; ctx.close()

        # The owner's inbox: same problem on one card.
        ctx, page, errors = start(owner=True)
        page.evaluate("""() => { const r = { kind: 'save', error: '42501', what: 'permission denied for table feedback', spot: 'app.js:60', screen: 'practice', version: '374', role: 'head', device: '390x844', steps: ['practice: Run it (4s before)'], happened_at: new Date().toISOString(), created_at: new Date().toISOString() };
          mockDb.app_errors = [{ ...r, id: 'e1', code: 'FW-1111' }, { ...r, id: 'e2', code: 'FW-2222' }, { ...r, id: 'e3', code: 'FW-3333', screen: 'home' }]; return goTo('inbox'); }"""); page.wait_for_timeout(700)
        expect('grouped', [page.locator('.err-card').count(), sorted('2 times' in t for t in page.locator('.err-card').all_inner_texts())], [2, [False, True]])
        expect('inbox fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        if shots: page.locator('.err-card').first.scroll_into_view_if_needed(); page.screenshot(path=f'/tmp/inbox-{width}.png')
        failures += [f'{width} {e}' for e in errors]; ctx.close()
    b.close()
print('\n'.join(failures) or 'Reports and feedback: all good'); sys.exit(bool(failures))
