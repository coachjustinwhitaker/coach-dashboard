#!/usr/bin/env python3
"""The diagram builder: placing, drawing, Pencil and fingers, field changes, Setup, Next phase, Progression, and saving.
Run: python3 tests/draw.py [folder]"""
import functools, http.server, json, pathlib, sys, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent).resolve()


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{server.server_port}/draw/'
failures = []


def expect(label, got, want=True):
    if got != want:
        failures.append(f'{label}: {got!r}, expected {want!r}')


# A stand-in for the account storage the page gets on claude.ai. It survives a reload in window.name.
ACCOUNT = '''(() => { const S = JSON.parse(window.name || '{}'), subs = []; window.S = S; window.fail = false;
const snap = () => ({ metadata: { fromCache: false }, docs: Object.keys(S).filter(k => k.startsWith('diagrams/')).map(k => ({ data: () => S[k] })) });
const db = { doc: p => ({ set: async v => { await new Promise(r => setTimeout(r, 30)); if (window.fail) throw Error('offline'); S[p] = v; window.name = JSON.stringify(S); subs.forEach(f => f(snap())); },
  get: async () => ({ exists: !!S[p], data: () => S[p] }) }), collection: () => ({ onSnapshot: f => { subs.push(f); setTimeout(() => f(snap()), 30); return () => {}; } }) };
window.claude = { use: async n => n === 'db' ? db : n === 'downloads' ? { save: async o => { window.saved = [o.filename, o.data.size]; } } : null }; })()'''
POINTER = '''([type, x, y, id, kind]) => document.getElementById('canvas').dispatchEvent(
  new PointerEvent(type, { clientX: x, clientY: y, pointerId: id, pointerType: kind, bubbles: true, cancelable: true }))'''

with sync_playwright() as p:
    browser = p.chromium.launch()

    def open_page(width=1194, height=834, account=False):
        ctx = browser.new_context(viewport={'width': width, 'height': height}, has_touch=width < 900)
        ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(('http://127.0.0.1', 'data:')) else r.abort())
        if account:
            ctx.add_init_script(ACCOUNT)
        page = ctx.new_page()
        page.on('pageerror', lambda e: failures.append(f'page error: {e}'))
        page.goto(URL)
        page.wait_for_timeout(200)
        return page

    def doc(page):
        return page.evaluate("Object.values(JSON.parse(localStorage['fw-diagrams'])).sort((a, b) => b.updated - a.updated)[0]")

    def stage(page, i=0):
        return doc(page)['stages'][i]['d']

    def at(page, x, y):
        b = page.locator('#stage').bounding_box()
        return b['x'] + b['width'] * x, b['y'] + b['height'] * y

    def stroke(page, *points):
        page.mouse.move(*at(page, *points[0]))
        page.mouse.down()
        for q in points[1:]:
            page.mouse.move(*at(page, *q), steps=6)
        page.mouse.up()

    def new(page, *picks):
        page.click('#new')
        for t in picks:
            page.click(f'#setup >> text="{t}"')
        page.click('#go')
        page.wait_for_timeout(100)

    def field(page, *picks):
        page.click('#field')
        for t in picks:
            page.click(f'#setup >> text="{t}"')
        page.click('#go')
        page.wait_for_timeout(100)

    def add(page, kind):
        page.click('#addstage')
        page.click(f'#menulist >> text="{kind}"')
        page.wait_for_timeout(100)

    # drawing
    page = open_page()
    new(page, 'Field with lines', '9v9', 'Half field', 'We attack it')
    page.mouse.click(*at(page, .3, .7))
    page.mouse.click(*at(page, .6, .5))
    page.click('#tool-keeper')
    page.mouse.click(*at(page, .5, .13))
    page.click('#tool-ball')
    page.mouse.click(*at(page, .305, .7))
    page.click('#tool-pass')
    stroke(page, (.3, .7), (.45, .6), (.6, .5))
    page.click('#tool-run')
    stroke(page, (.3, .7), (.2, .5), (.25, .3))
    d = stage(page)
    a, b = [i for i in d['items'] if i['t'] == 'us']
    expect('keeper is theirs near their goal', [i.get('label') for i in d['items'] if i['t'] == 'them'], ['GK'])
    expect('pass joins the players', (d['lines'][0]['from'], d['lines'][0]['to']), (a['id'], b['id']))
    expect('straight pass has no bend', 'bend' in d['lines'][0], False)
    expect('curved run bends', 'bend' in d['lines'][1])
    page.click('#tool-select')
    stroke(page, (.3, .7), (.35, .8))
    moved = stage(page)
    ball, before = [next(i for i in x['items'] if i['t'] == 'ball') for x in (moved, d)]
    expect('player moves', moved['items'][1]['y'] > a['y'])
    expect('his ball goes with him', round(ball['y'] - before['y'], 1), round(moved['items'][1]['y'] - a['y'], 1))
    page.click('#undo')
    expect('undo', stage(page), d)

    # field changes keep the distance to the goal
    for end in ('We attack it', 'We defend it'):
        page.click('#back')
        new(page, 'Field with lines', '9v9', 'Goal end', end)
        page.mouse.click(*at(page, .4, .5))
        def gap():
            s = stage(page)
            who = next(i for i in s['items'] if i['t'] == 'us')
            g = [i for i in s['items'] if i['t'] == 'goal']
            return round(abs(who['y'] - (g[0] if end == 'We attack it' else g[-1])['y']), 1)
        start = gap()
        for picks in (('Half field',), ('11v11',), ('Full field',), ('Half field',)):
            field(page, *picks)
            expect(f'{end}, {picks[0]}: distance to goal', gap(), start)

    # stages
    page.click('#back')
    page.click('#examples .card >> nth=2')
    add(page, 'Setup')
    expect('setup has no arrows', page.locator('#art polyline').count(), 0)
    expect('setup counts', page.inner_text('#note'), '11v11 · Half field · 8 blue · 7 red · 1 goal · 1 ball')
    kept = doc(page)['stages']
    page.mouse.click(*at(page, .5, .6))
    expect('setup cannot be drawn on', doc(page)['stages'], kept)
    page.click('.st >> nth=1')
    add(page, 'Next phase')
    spots = {i.get('id'): (i['x'], i['y']) for i in stage(page, 1)['items']}
    expect('8 finishes both runs', spots['p8'], (27.6, 32.3))
    expect('2 ends at the edge of the box', spots['p2'], (59.5, 12.8))
    expect('next phase starts clean', stage(page, 1)['lines'], [])
    add(page, 'Progression')
    expect('progression copies the whole rep', [s.get('kind') for s in doc(page)['stages']], [None, 'phase', 'step', 'phase'])
    page.click('#back')
    page.click('#examples .card >> nth=0')
    add(page, 'Next phase')
    expect('a slide stays on the grid line', next(i['x'] for i in stage(page, 1)['items'] if i.get('id') == 'eleven'), 0)

    # Pencil draws, a palm is ignored, fingers move the field
    page.click('#back')
    page.click('#examples .card >> nth=2')
    page.click('#tool-run')
    send = lambda *e: page.evaluate(POINTER, list(e))
    lines = lambda: len(stage(page)['lines'])
    n = lines()
    x, y = at(page, .13, .53)
    send('pointerdown', x, y, 7, 'pen')
    send('pointerdown', x + 200, y + 200, 9, 'touch')
    for i in range(1, 12):
        send('pointermove', x, y - 20 * i, 7, 'pen')
    send('pointerup', x, y - 220, 7, 'pen')
    send('pointerup', x + 200, y + 200, 9, 'touch')
    expect('pencil draws one line', lines(), n + 1)
    send('pointerdown', 500, 500, 3, 'touch')
    send('pointermove', 600, 600, 3, 'touch')
    send('pointerup', 600, 600, 3, 'touch')
    expect('a finger draws nothing after the pencil', lines(), n + 1)
    send('pointerdown', 500, 400, 3, 'touch')
    send('pointerdown', 600, 500, 4, 'touch')
    send('pointermove', 700, 600, 4, 'touch')
    send('pointerup', 700, 600, 4, 'touch')
    send('pointerup', 500, 400, 3, 'touch')
    page.wait_for_timeout(100)
    expect('pinch zooms', page.inner_text('#pct'), '200%')

    # saving
    page = open_page(account=True)
    page.click('#examples .card >> nth=0')
    page.wait_for_timeout(1000)
    expect('saved to the account', page.get_attribute('#status', 'title'), 'Saved')
    page.evaluate('fail = true')
    page.mouse.click(*at(page, .4, .3))
    page.wait_for_timeout(1000)
    expect('offline', page.get_attribute('#status', 'title'), 'Saved on this device')
    page.evaluate("fail = false; dispatchEvent(new Event('online'))")
    page.wait_for_timeout(300)
    expect('catches up', page.get_attribute('#status', 'title'), 'Saved')
    size = len(stage(page)['items'])
    page.evaluate('localStorage.clear()')
    page.reload()
    page.wait_for_timeout(300)
    page.click('#mine .card')
    expect('comes back on a wiped device', len(stage(page)['items']), size)
    page.click('#more')
    page.click('text=Save as a picture')
    page.wait_for_timeout(1200)
    expect('picture', page.evaluate('window.saved && window.saved[0]'), 'rondo-6v2.png')

    for width, height in ((320, 640), (390, 760), (834, 1194)):
        page = open_page(width, height)
        page.click('#examples .card >> nth=2')
        page.wait_for_timeout(150)
        expect(f'{width}: no sideways scroll', page.evaluate('document.documentElement.scrollWidth'), width)
        expect(f'{width}: every tool on screen', page.evaluate("[...document.querySelectorAll('#tools button')].filter(b => b.offsetParent).every(b => { const r = b.getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth + 1; })"))

server.shutdown()
print('\n'.join(failures) or 'All good')
sys.exit(bool(failures))
