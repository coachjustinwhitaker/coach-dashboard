#!/usr/bin/env python3
"""Fieldwork Essentials: season setup, This week, the open activity and the check-in, with Supabase mocked.
Run: python3 tests/essentials.py [--shots DIR]"""
import datetime, json, pathlib, sys
from playwright.sync_api import sync_playwright
from harness import opener

ROOT = pathlib.Path(__file__).resolve().parent.parent
shots = pathlib.Path(sys.argv[sys.argv.index('--shots') + 1]) if '--shots' in sys.argv else None
failures = []
open_app = opener(ROOT, failures)
content = json.loads((ROOT / 'essentials/content.json').read_text())['u10']
week = content['weeks'][0]

def seed(page):
    """A U10 Essentials team on the first week of its season, reading from a made-up shared library."""
    day = lambda n: (datetime.date.today() + datetime.timedelta(n)).isoformat()
    slugs = sorted({s for w in content['weeks'] if not w.get('coach_choice') for s in
                    [w['opening']['slug']] + [d[k]['slug'] for d in w['days'] for k in 'ab']})
    acts = [{'id': s, 'slug': s, 'club_id': 'club-1', 'team_id': None, 'name': s.replace('-', ' ').title(), 'block': 'ball', 'kind': 'opening SSG' if 'bonus' in s or 'four' in s else 'game',
             'objective': 'Keep the ball and look up.', 'coaching_points': 'Head up before the ball arrives. Ask: Where is the space?',
             'setup': 'A 20 by 25 yard grid with two small goals.', 'rules': 'Play for three minutes, then switch.', 'scoring': 'One point a goal.',
             'progressions': None, 'equipment': 'Cones, balls', 'diagram': 'diagrams/gates-passing.png', 'diagram_caption': None} for s in slugs]
    return acts, day

def run(page, width, started):
    acts, day = seed(page)
    page.evaluate('''([acts, dates, started, week]) => {
      const db = mockDb;
      Object.assign(db.teams[0], { plan: 'essentials', age_group: 'U10', name: 'Test U10' });
      db.activities = acts;
      db.seasons = started ? [{ id: 's', team_id: 'team-1', name: 'Season', starts_on: dates[0] }] : [];
      db.planned_sessions = started ? dates.map((d, i) => ({ id: 'e' + i, season_id: 's', team_id: 'team-1', session_on: d, block: 'ball' })) : [];
      db.session_activities = started ? [week.opening, week.days[0].a, week.days[0].b].map((x, n) => ({ id: 'i' + n, session_id: 'e0', team_id: 'team-1',
        activity_id: x.slug, status: 'approved', position: n + 1, slot: ['opening', 'practice_a', 'practice_b'][n], minutes: n ? 15 : 12, note: x.note })) : [];
      db.schedule_rules = [0,1,2,3,4,5,6].map(w => ({ season_id: 's', weekday: w, start_time: '17:30:00' }));
      return loadTeams().then(render);
    }''', [acts, [day((i // 2) * 7 + (i % 2) * 2) for i in range(16)], started, week])
    page.wait_for_selector('.ess')

def check(page, errors, label):
    page.wait_for_timeout(150)
    text = page.inner_text('body')
    if 'Could not load' in text or '[object ' in text or 'undefined' in text:
        failures.append(label + ': ' + text[:300])
    if page.evaluate('document.documentElement.scrollWidth - window.innerWidth') > 1:
        failures.append(label + ': sideways scroll')
    failures.extend(label + ': ' + e for e in errors)
    errors.clear()

def shot(page, name):
    if shots and page.viewport_size['width'] == 390:
        shots.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(shots / (name + '.png')), full_page=True)

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (320, 390, 1280):
        ctx, page, errors = open_app(browser, width, {'role': 'head'})
        run(page, width, False)
        check(page, errors, f'{width} setup')
        shot(page, 'setup')
        page.click('text=Start my season')
        page.wait_for_timeout(300)
        writes = page.evaluate('window.mockWrites || []')
        rows = {name: len(body if isinstance(body, list) else [body]) for name, kind, body, _ in writes if kind == 'insert'}
        if rows != {'seasons': 1, 'schedule_rules': 2, 'planned_sessions': 16, 'session_activities': 42}:
            failures.append(f'{width} setup wrote {rows}')
        errors.clear()
        ctx.close()

        # Shorter and longer seasons write two practices for every week.
        for n, filled in ((6, 5), (12, 9)):
            ctx, page, errors = open_app(browser, width, {'role': 'head'})
            run(page, width, False)
            page.select_option('select[name=weeks]', str(n))
            page.click('text=Start my season')
            page.wait_for_timeout(300)
            rows = {name: len(body) for name, kind, body, _ in page.evaluate('window.mockWrites') if kind == 'insert' and name.endswith('sessions') or name == 'session_activities'}
            choice = 2 if n == 12 else 1
            want = {'planned_sessions': n * 2, 'session_activities': (n - choice) * 2 * 3}
            if rows != want:
                failures.append(f'{width}: {n} weeks wrote {rows}, expected {want}')
            ctx.close()

        ctx, page, errors = open_app(browser, width, {'role': 'head'})
        run(page, width, True)
        check(page, errors, f'{width} this week')
        if page.locator('.ess-card').count() != 5:
            failures.append(f'{width}: expected 4 steps and Reflect')
        if page.locator('.ess-first, .ess-sideways').count():
            failures.append(f'{width}: U6 cards on U10')
        shot(page, 'week')
        # Swap shows what each game is, and how to run it, before it's picked.
        page.click('.ess-card >> nth=1 >> .ess-swap > summary')
        page.wait_for_selector('.ess-choice')
        page.click('.ess-choice >> nth=0 >> .ess-how > summary')
        page.wait_for_selector('.ess-choice .ess-body h2')
        check(page, errors, f'{width} swap')
        shot(page, 'swap')
        page.click('.ess-card >> nth=1 >> .ess-swap > summary')
        page.click('text=Start practice')
        page.wait_for_selector('.ess-card.is-open .ess-foot')
        check(page, errors, f'{width} open')
        shot(page, 'open')
        # A swipe back keeps the activity open, and so does a reload.
        page.go_back()
        page.wait_for_timeout(400)
        if page.locator('.ess-card.is-open').count() != 1:
            failures.append(f'{width}: swipe back closed the activity')
        page.click('.ess-card.is-open .ess-foot >> text=Timer')
        page.evaluate('ess.restored = false; ess.week = ess.step = null; ess.day = 0; essTimers = null; render()')
        page.wait_for_selector('.ess-card.is-open')
        if 'Timer' in page.inner_text('.ess-card.is-open .ess-foot'):
            failures.append(f'{width}: running timer lost')
        # A new season on the same phone starts on its own week, not where the last season stopped.
        kept = page.evaluate("localStorage.getItem('ess-place')")
        here = page.evaluate('ess.week')
        page.evaluate("""() => { const k = JSON.parse(localStorage.getItem('ess-place'));
            localStorage.setItem('ess-place', JSON.stringify({ ...k, season: 'last-season', week: 3 }));
            ess.restored = false; ess.week = ess.step = null; ess.day = 0; render(); }""")
        page.wait_for_function('ess.week !== null')
        page.wait_for_timeout(200)
        if page.evaluate('ess.week') != here or page.locator('.ess-card.is-open').count():
            failures.append(f'{width}: new season opened where the last one stopped')
        page.evaluate("k => { localStorage.setItem('ess-place', k); ess.restored = false; ess.week = ess.step = null; ess.day = 0; render(); }", kept)
        page.wait_for_selector('.ess-card.is-open')
        for _ in range(4):
            page.click('.ess-card.is-open .ess-foot >> text=Next')
        if page.locator('.ess-card.is-open').count() != 1 or not page.locator('.ess-card').nth(4).locator('.ess-answers').first.is_visible():
            failures.append(f'{width}: Reflect card missing')
        check(page, errors, f'{width} reflect')
        shot(page, 'reflect')
        page.click('button:has-text("Sometimes")')
        page.click('button:has-text("Too hard")')
        page.fill('#ess-note', 'Bring more cones')
        page.click('button:has-text("Save")')
        page.wait_for_timeout(200)
        if not page.evaluate('(window.mockWrites || []).some(w => w[0] === "journal_entries" && w[1] === "insert" && [].concat(w[2])[0].body === "Bring more cones")'):
            failures.append(f'{width}: note to self not saved')
        if not page.evaluate('(window.mockWrites || []).some(w => w[0] === "feedback" && w[2].objective === "partly" && w[2].difficulty === "hard")'):
            failures.append(f'{width}: check-in not saved')
        if page.locator('.ess-thanks').count():
            failures.append(f'{width}: season thank you shown too early')
        # The answers are played back before the next practice.
        page.evaluate('mockDb.feedback = [{ session_id: "e0", team_id: "team-1", author_id: "user-me", objective: "partly", difficulty: "hard" }]')
        page.evaluate('mockDb.journal_entries = [{ id: "j1", session_id: "e0", team_id: "team-1", author_id: "user-me", body: "Bring more cones" }]')
        page.evaluate("mockDb.session_activities.push(...mockDb.session_activities.filter(x => x.session_id === 'e0').map(x => ({ ...x, id: x.id + 'w2', session_id: 'e2' })))")
        page.click('[aria-label="Week after"]')
        page.wait_for_selector('.ess-last')
        if 'sometimes' not in page.inner_text('.ess-last') or 'too hard' not in page.inner_text('.ess-last') or 'Try this today' not in page.inner_text('.ess-last') or page.locator('.ess-last .ess-lines').is_visible():
            failures.append(f'{width}: last time note wrong: ' + page.inner_text('.ess-last'))
        page.click('text=View my private note')
        if 'Bring more cones' not in page.inner_text('.ess-last'):
            failures.append(f'{width}: private note does not open')
        # Coming back to a practice shows what was saved.
        page.click('[aria-label="Week before"]')
        page.wait_for_selector('.ess-reflect:has-text("Saved")')
        page.click('.ess-reflect .ess-open')
        picked = page.locator('.ess-answers [aria-pressed=true]').all_inner_texts()
        if picked != ['Sometimes', 'Too hard'] or not page.locator('button:has-text("Save changes")').is_disabled():
            failures.append(f'{width}: saved answers not shown: {picked}')
        page.click('[aria-label="Week after"]')
        page.wait_for_selector('.ess-last')
        check(page, errors, f'{width} week 2')
        page.on('dialog', lambda d: d.accept())
        page.click('text=No practice this week')
        page.wait_for_timeout(200)
        if not page.evaluate('(window.mockWrites || []).some(w => w[1] === "essentials_shift" && w[2].days === 7)'):
            failures.append(f'{width}: week off not sent')
        ctx.close()

    # U6: one practice a week. Free play, a main game, a backup and a small game.
    u6 = json.loads((ROOT / 'essentials/content.json').read_text())['u6']
    shelf = {a['slug']: a for a in json.loads((ROOT / 'starter-activities.json').read_text())}
    areas = {r['id'] for r in json.loads((ROOT / 'standards.json').read_text()) if r['age'] == 'u6'}
    games = [d[k]['slug'] for w in u6['weeks'] if not w.get('coach_choice') for d in w['days'] for k in 'ab']
    for g in {*games, *u6['cards']}:
        if 'cones' not in u6['cards'].get(g, {}).get('gear', {}):
            failures.append(f'U6 {g} has no equipment count')
        if g not in shelf or 'u6' not in shelf[g]['ages'] or g not in u6['cards'] or not (ROOT / f'diagrams/u6-{g}.png').is_file():
            failures.append(f'U6 {g}: missing from the library, the cards or the pictures')
    both = json.loads((ROOT / 'essentials/content.json').read_text())
    for name in [both[a]['celebration'] for a in ('u6', 'u8')] + [p['film'] for a in ('u6', 'u8') for p in both[a]['welcome'] if 'film' in p]:
        if not (ROOT / f'essentials/art/{name}.mp4').is_file() or not (ROOT / f'essentials/art/{name}-end.webp').is_file():
            failures.append(f'film {name} or its last picture is missing')
    for name in [c.get('art') for a in ('u6', 'u8') for c in both[a]['cards'].values()] + [both[a].get('gang') for a in ('u6', 'u8')] + [p['art'] for a in ('u6', 'u8') for p in both[a]['welcome'] if 'film' not in p]:
        if not all((ROOT / f'essentials/art/{name}-{size}.webp').is_file() for size in ('big', 'small')):
            failures.append(f'U6 drawing missing: {name}')
    trained = {x for w in u6['weeks'] for x in w['skills']}
    if trained != areas:
        failures.append(f'U6 weeks and standards differ: {trained ^ areas}')
    acts = [{**shelf[g], 'id': g, 'club_id': 'club-1', 'team_id': None, 'diagram': f'diagrams/u6-{g}.png'} for g in u6['cards']]
    acts.append({**acts[0], 'id': 'older', 'slug': 'older', 'name': 'Older game', 'ages': ['u10']})
    day = lambda n: (datetime.date.today() + datetime.timedelta(n)).isoformat()
    SETUP = """([acts, dates, week]) => { const db = mockDb;
      Object.assign(db.teams[0], { plan: 'essentials', age_group: 'U6', name: 'Test U6' });
      db.activities = acts;
      db.seasons = dates ? [{ id: 's', team_id: 'team-1', name: 'Season', starts_on: dates[0] }] : [];
      db.planned_sessions = (dates || []).map((d, i) => ({ id: 'e' + i, season_id: 's', team_id: 'team-1', session_on: d, block: 'ball' }));
      db.session_activities = dates ? [week.days[0].a, week.days[0].b].map((x, n) => ({ id: 'i' + n, session_id: 'e0', team_id: 'team-1',
        activity_id: x.slug, status: 'approved', position: n + 1, slot: ['practice_a', 'practice_b'][n], minutes: [15, 10][n], note: x.note })) : [];
      db.schedule_rules = [0,1,2,3,4,5,6].map(w => ({ season_id: 's', weekday: w, start_time: '17:30:00' }));
      return loadTeams().then(render); }"""
    for width in (320, 390, 1280):
        for n, filled in ((8, 7), (6, 5), (12, 10)):
            ctx, page, errors = open_app(browser, width, {'role': 'head'})
            page.evaluate(SETUP, [acts, None, u6['weeks'][0]])
            page.wait_for_selector('.ess-welcome')
            if n == 8:
                for k in range(3):
                    check(page, errors, f'{width} U6 welcome {k + 1}')
                    shot(page, f'u6-welcome-{k + 1}')
                    page.click('.ess-next .primary')
            else:
                page.click('text=Skip to setup')
            page.wait_for_selector('select[name=weeks]')
            if page.locator('select[name=day2]').count():
                failures.append('U6 setup asks for a second day')
            page.select_option('select[name=weeks]', str(n))
            check(page, errors, f'{width} U6 setup')
            if n == 8: shot(page, 'u6-setup')
            page.click('text=Start my season')
            page.wait_for_timeout(300)
            writes = {name: body if isinstance(body, list) else [body] for name, kind, body, _ in page.evaluate('window.mockWrites || []') if kind == 'insert'}
            rows = {k: len(v) for k, v in writes.items()}
            want = {'seasons': 1, 'schedule_rules': 1, 'planned_sessions': n, 'session_activities': filled * 2}
            if rows != want:
                failures.append(f'{width} U6 {n} weeks wrote {rows}, expected {want}')
            if n == 6 and not any('u6-b1-shooting-intro' in s['skills'] for s in writes['planned_sessions']):
                failures.append('U6: a six week season has no shooting')
            ctx.close()
        ctx, page, errors = open_app(browser, width, {'role': 'head'})
        page.evaluate(SETUP, [acts, [day(i * 7) for i in range(8)], u6['weeks'][0]])
        page.wait_for_selector('.ess-card')
        names = page.locator('.ess-open strong').all_inner_texts()
        if names != ['Free play', 'Red Light Green Light', 'Copycats', 'Small game', 'Reflect']:
            failures.append(f'{width} U6 cards: {names}')
        numbers = page.locator('.ess-num').all_inner_texts()
        if numbers != ['1', '2', '+', '3', '✓']:
            failures.append(f'{width} U6 numbers: {numbers}')
        check(page, errors, f'{width} U6 week')
        shot(page, 'u6-week')
        # The week's drawing is the main game's. It tucks into a slim bar on the way down and comes back at the top.
        drawn = page.evaluate('''() => [...document.querySelectorAll('.ess-hero img, .ess-card img[class^=ess-art]')].map(i => [i.src.split('/').pop().split('?')[0], i.naturalWidth > 0])''')
        if drawn != [['red-light-green-light-big.webp', True], ['red-light-green-light-small.webp', True], ['copycats-small.webp', True]]:
            failures.append(f'{width} U6 drawings: {drawn}')
        bar = page.locator('.ess-slim')
        if bar.is_visible(): failures.append(f'{width}: slim bar shows at the top')
        page.click('.ess-card >> nth=1 >> .ess-open')
        page.wait_for_selector('.ess-slim.on')
        page.wait_for_timeout(300)
        under = page.evaluate("() => document.querySelector('.ess-card.is-open').getBoundingClientRect().top - document.querySelector('.ess-slim').getBoundingClientRect().bottom")
        if not -1 < under < 40: failures.append(f'{width}: open card is {under}px below the slim bar')
        if shots and width == 390: page.screenshot(path=str(shots / 'u6-tucked.png'))
        bar.click()
        page.wait_for_timeout(300)
        if bar.is_visible() or page.evaluate('scrollY'): failures.append(f'{width}: slim bar does not go back up')
        page.click('.ess-card >> nth=1 >> .ess-open')
        page.evaluate('scrollTo(0, 0)')
        needs = page.locator('.ess-needs li').all_inner_texts()
        if needs[1] != '8 cones' or needs[-1] != '2 pop-up goals (or 4 more cones)' or len(needs) != 4:
            failures.append(f'{width} U6 what you need: {needs}')
        page.click('.ess-card >> nth=1 >> .ess-swap > summary')
        page.wait_for_selector('.ess-choice')
        if 'Older game' in page.inner_text('.ess-swap[open]') or 'Snake' not in page.inner_text('.ess-swap[open]'):
            failures.append(f'{width}: U6 swap shows the wrong games')
        page.click('.ess-card >> nth=1 >> .ess-swap > summary')
        if page.locator('.ess-first').count() != 1 or page.locator('.ess-sideways').count() != 1 or page.locator('.ess-practice ~ .ess-sideways ~ .ess-card').count() != 2:
            failures.append(f'{width} U6: first practice or sideways card missing or out of place')
        page.click('.ess-sideways > summary')
        if not page.locator('.ess-sideways .ess-serious').is_visible():
            failures.append(f'{width} U6: sideways card did not open')
        check(page, errors, f'{width} U6 sideways')
        shot(page, 'u6-sideways')
        page.click('.ess-sideways > summary')
        page.click('text=Coach guide')
        page.wait_for_selector('.ess-guide')
        shot(page, 'u6-guide')
        for n in range(page.locator('.ess-guide .card').count()):
            page.click(f'.ess-guide .card >> nth={n}')
            page.wait_for_selector('.ess-welcome' if n == 6 else '.ess-back:has-text("Coach guide")')
            check(page, errors, f'{width} U6 guide {n + 1}')
            shot(page, f'u6-guide-{n + 1}')
            page.click('text=Back to the Guide' if n == 6 else '.ess-back')
            page.wait_for_selector('.ess-guide')
        page.click('.ess-guide .card >> nth=2')
        page.wait_for_selector('.ess-points')
        page.go_back()
        page.wait_for_selector('.ess-guide')
        page.go_back()
        page.wait_for_selector('.ess-card')
        page.click('text=Send feedback')
        page.wait_for_selector('.fb-box')
        page.fill('.fb-box textarea', 'Test note')
        page.click('.fb-box button:has-text("Send")')
        page.wait_for_timeout(150)
        if not page.evaluate('(window.mockWrites || []).some(w => w[0] === "app_feedback" && [].concat(w[2])[0].screen === "essentials")'):
            failures.append(f'{width} U6: feedback not sent')
        page.wait_for_selector('.fb-box', state='detached')
        page.wait_for_selector('.ess-card')
        swapped = page.evaluate('''c => essNeeds(c, [
          { slot: 'practice_a', activities: { slug: 'sharks-and-minnows' } }, { slot: 'practice_b', activities: { slug: 'wreck-it-ralph' } }])''', u6)
        if swapped[-1] != 'Backup only: 4 more cones':
            failures.append(f'U6 what you need after a swap: {swapped}')
        page.click('text=Start practice')
        shot(page, 'u6-free-play')
        opened = []
        for _ in range(3):
            page.click('.ess-card.is-open .ess-foot >> text=Next')
            opened.append(page.inner_text('.ess-card.is-open .ess-open strong'))
            check(page, errors, f'{width} U6 {opened[-1]}')
            if len(opened) == 1: shot(page, 'u6-main')
        if opened != ['Red Light Green Light', 'Small game', 'Reflect']:
            failures.append(f'{width} U6 Next went {opened}')
        page.click('text=Print')
        page.wait_for_timeout(200)
        check(page, errors, f'{width} U6 print')
        shot(page, 'u6-print')
        page.evaluate('closeSheet()')
        page.click('[aria-label="Week after"]')
        page.wait_for_timeout(150)
        if 'First game coming up?' not in page.inner_text('.ess-first') or page.locator('.ess-first').count() != 1 or page.locator('.ess-sideways').count() > 1:
            failures.append(f'{width} U6: first practice card past week 1')
        if 'Week 2 of 8' not in page.inner_text('.ess-hero') or 'Dodging' not in page.inner_text('.ess-hero'):
            failures.append(f'{width} U6 week 2: ' + page.inner_text('.ess-hero'))
        page.evaluate('ess.week = 7; ess.step = null; render()')
        page.wait_for_selector('text=one main game and a backup')
        if page.locator('select[name=opening]').count():
            failures.append('U6 coach choice asks for an opening game')
        page.wait_for_selector('.ess-pick')
        groups = page.locator('.ess-pick >> nth=0 >> optgroup').evaluate_all('g => g.map(x => [x.label, x.children.length])')
        if groups != [['From your practices', 2], ['More games to try', len(u6['cards']) - 2]] or not page.locator('.ess-about').first.inner_text():
            failures.append(f'{width} U6 choice groups: {groups}')
        shot(page, 'u6-choice')
        check(page, errors, f'{width} U6 choice')
        # The last practice's reflection ends with a thank you, once.
        page.evaluate('''() => { mockDb.session_activities.push(...mockDb.session_activities.map(x => ({ ...x, id: x.id + 'z', session_id: 'e7' }))); render(); }''')
        page.click('.ess-reflect .ess-open')
        page.click('button:has-text("About right")')
        page.click('button:has-text("Save")')
        page.wait_for_selector('.ess-thanks')
        if not page.locator('.ess-thanks').is_visible() or page.locator('.ess-reflect').count():
            failures.append(f'{width}: season thank you missing')
        check(page, errors, f'{width} U6 thank you')
        shot(page, 'u6-thanks')
        page.click('[aria-label="Week before"]')
        page.click('[aria-label="Week after"]')
        page.wait_for_selector('.ess-reflect')
        if page.locator('.ess-thanks').count():
            failures.append(f'{width}: season thank you stayed')
        ctx.close()

    # U8: one or two practices a week, a season of 8 to 12 weeks, its own cards and names.
    u8 = json.loads((ROOT / 'essentials/content.json').read_text())['u8']
    SHELF_ONLY = {'just-play'}  # lives on the Essentials shelf, not in every club's library
    areas = {r['id'] for r in json.loads((ROOT / 'standards.json').read_text()) if r['age'] == 'u8'}
    if {x for w in u8['weeks'][:10] for x in w['skills']} != areas:
        failures.append('U8: ten weeks and the standards differ')
    picks = [x for w in u8['weeks'] if not w.get('coach_choice') for x in [w['opening']] + [d[k] for d in w['days'] for k in 'ab']]
    for g in {x['slug'] for x in picks} | set(u8['cards']):
        c = u8['cards'].get(g, {})
        if 'cones' not in c.get('gear', {}) or not (ROOT / c.get('diagram', 'none')).is_file() or (g not in shelf and g not in SHELF_ONLY):
            failures.append(f'U8 {g}: missing from the library, the cards, the pictures or the equipment count')
    for x in picks:
        if 'diagram' in x and not (ROOT / x['diagram']).is_file():
            failures.append(f"U8 picture missing: {x['diagram']}")
    u8acts = [{**(shelf.get(g) or {**shelf['two-for-teamwork'], 'block': 'ball', 'slug': g, 'name': 'Just Play'}), 'id': g, 'club_id': 'club-1', 'team_id': None} for g in u8['cards']]
    u8acts += [{**shelf[g], 'id': g, 'club_id': 'club-1', 'team_id': None} for g in ('3v3-give-and-go-bonus', '5v4-with-a-floater', 'bear-hunt')]
    U8 = """([acts, dates, weeks, rules]) => { const db = mockDb;
      Object.assign(db.teams[0], { plan: 'essentials', age_group: 'U8', name: 'Test U8' });
      db.activities = acts;
      db.seasons = dates ? [{ id: 's', team_id: 'team-1', name: 'Season', starts_on: dates[0] }] : [];
      db.planned_sessions = (dates || []).map((d, i) => ({ id: 'e' + i, season_id: 's', team_id: 'team-1', session_on: d, block: 'ball' }));
      db.session_activities = (dates || []).flatMap((_, i) => { const w = weeks[Math.floor(i / rules.length)], d = w.days?.[i % rules.length];
        return d ? [w.opening, d.a, d.b].map((x, n) => ({ id: 'i' + i + n, session_id: 'e' + i, team_id: 'team-1', activity_id: x.slug, status: 'approved', position: n + 1, slot: ['opening', 'practice_a', 'practice_b'][n], minutes: [10, 12, 12][n], note: x.note })) : []; });
      db.schedule_rules = rules.map(w => ({ season_id: 's', weekday: w, start_time: '17:30:00' }));
      return loadTeams().then(render); }"""
    for width in (320, 390, 1280):
        for weeks_n, per in ((10, 2), (10, 1), (8, 2), (12, 2)):
            ctx, page, errors = open_app(browser, width, {'role': 'head'})
            page.evaluate(U8, [u8acts, None, u8['weeks'], []])
            page.wait_for_selector('.ess-welcome')
            if weeks_n == 10 and per == 2:
                for k in range(3):
                    check(page, errors, f'{width} U8 welcome {k + 1}')
                    shot(page, f'u8-welcome-{k + 1}')
                    page.click('.ess-next .primary')
            else:
                page.click('text=Skip to setup')
            page.wait_for_selector('select[name=weeks]')
            offered = page.locator('select[name=weeks] option').evaluate_all('o => o.map(x => x.value)')
            if offered != ['8', '9', '10', '11', '12'] or page.input_value('select[name=weeks]') != '10' or page.input_value('select[name=per]') != '2':
                failures.append(f'{width} U8 setup offers {offered}')
            page.select_option('select[name=weeks]', str(weeks_n))
            page.select_option('select[name=per]', str(per))
            if page.locator('select[name=day2]').is_visible() != (per == 2):
                failures.append(f'{width} U8 setup: second day shown for {per} a week')
            check(page, errors, f'{width} U8 setup')
            if per == 2 and weeks_n == 10: shot(page, 'u8-setup')
            page.click('text=Start my season')
            page.wait_for_timeout(300)
            rows = {name: len(body) if isinstance(body, list) else 1 for name, kind, body, _ in page.evaluate('window.mockWrites || []') if kind == 'insert'}
            choice = 2 if weeks_n == 12 else 1
            want = {'seasons': 1, 'schedule_rules': per, 'planned_sessions': weeks_n * per, 'session_activities': (weeks_n - choice) * per * 3}
            if rows != want:
                failures.append(f'{width} U8 {weeks_n} weeks, {per} a week wrote {rows}, expected {want}')
            ctx.close()
        for per in (2, 1):
            ctx, page, errors = open_app(browser, width, {'role': 'head'})
            page.evaluate(U8, [u8acts, [day((i // per) * 7 + (i % per) * 2) for i in range(10 * per)], u8['weeks'], [2, 4][:per]])
            page.wait_for_selector('.ess-card')
            names = page.locator('.ess-open strong').all_inner_texts()
            if names != ['Just Play', 'Sharks and Minnows', 'Shadow Dribbling', 'The big game', 'Reflect'] or page.locator('.ess-days button').count() != per or 'Week 1 of 10' not in page.inner_text('.ess-hero'):
                failures.append(f'{width} U8 week 1, {per} a week: {names} ' + page.inner_text('.ess-hero'))
            check(page, errors, f'{width} U8 week')
            if per == 1:
                ctx.close()
                continue
            shot(page, 'u8-week')
            page.wait_for_timeout(200)
            drawn = page.evaluate('''() => [...document.querySelectorAll('.ess-hero img, .ess-card img[class^=ess-art]')].map(i => [i.src.split('/').pop().split('?')[0], i.naturalWidth > 0])''')
            if drawn != [['sharks-and-minnows-big.webp', True], ['just-play-small.webp', True], ['sharks-and-minnows-small.webp', True], ['shadow-dribbling-small.webp', True]]:
                failures.append(f'{width} U8 week 1 drawings: {drawn}')
            page.click('.ess-card >> nth=0 >> .ess-swap > summary')
            page.wait_for_selector('.ess-choice')
            offered = page.locator('.ess-swap[open] .ess-choice .ess-game strong').all_inner_texts()
            if sorted(offered) != ['Beat Your Player', 'Find the Open Goal', 'Protect It', 'Two for Teamwork']:
                failures.append(f'{width} U8 opening swaps: {offered}')
            page.click('.ess-card >> nth=0 >> .ess-swap > summary')
            page.click('text=Coach guide')
            page.wait_for_selector('.ess-guide')
            for n in (0, 1, 2, 3, 5):
                page.click(f'.ess-guide .card >> nth={n}')
                page.wait_for_selector('.ess-back:has-text("Coach guide")')
                check(page, errors, f'{width} U8 guide {n + 1}')
                shot(page, f'u8-guide-{n + 1}')
                if n == 5 and page.locator('.ess-say').count() != 2:
                    failures.append(f'{width} U8: parents page needs both lines')
                page.click('.ess-back')
                page.wait_for_selector('.ess-guide')
            page.click('.ess-back')
            page.wait_for_selector('.ess-card')
            # Every week, both days: names, pictures and today's harder step.
            for i, w in enumerate(u8['weeks'][:9]):
                for d in (0, 1):
                    page.evaluate(f'ess.week = {i}; ess.day = {d}; ess.step = null; render()')
                    page.wait_for_function(f'document.querySelector(".ess-hero h1")?.textContent === {json.dumps(w["focus"])} && document.querySelectorAll(".ess-days button")[{d}].getAttribute("aria-pressed") === "true"')
                    want = [u8['cards'][x['slug']]['name'] for x in (w['opening'], w['days'][d]['a'], w['days'][d]['b'])]
                    got = page.locator('.ess-open strong').all_inner_texts()[:3]
                    if got != want:
                        failures.append(f'{width} U8 week {i + 1} day {d + 1}: {got}')
                    for n in range(4):
                        page.locator('.ess-open').nth(n).click()
                    page.wait_for_timeout(60)
                    today = [x['today'] for x in (w['days'][d]['a'], w['days'][d]['b']) if 'today' in x]
                    if page.locator('.ess-body .ess-try p').all_text_contents() != today:
                        failures.append(f"{width} U8 week {i + 1} day {d + 1}: today's step missing")
                    check(page, errors, f'{width} U8 week {i + 1} day {d + 1}')
            shot(page, 'u8-big-game')
            page.evaluate('ess.week = 3; ess.day = 1; ess.step = 2; render()')
            page.wait_for_selector('.ess-card.is-open:has-text("Get to the Line (1v1)")')
            if 'get-to-the-line-goals' not in page.get_attribute('.ess-card.is-open .ess-diagram', 'src') or 'About 32 cones' not in page.inner_text('.ess-needs'):
                failures.append(f'{width} U8: goals day shows the wrong picture or cones: ' + page.inner_text('.ess-needs'))
            shot(page, 'u8-goals-day')
            page.click('text=Print')
            page.wait_for_timeout(200)
            check(page, errors, f'{width} U8 print')
            shot(page, 'u8-print')
            page.evaluate('closeSheet()')
            page.evaluate('ess.week = 9; ess.day = 0; ess.step = null; render()')
            page.wait_for_selector('text=one game to open, two to practice')
            page.wait_for_selector('.ess-pick')
            text = page.inner_text('.ess form')
            if 'Give and Go' in text or 'Bear Hunt' in text or 'Get to the Line (1v1)' not in text:
                failures.append(f'{width} U8 choice shows the wrong games')
            shot(page, 'u8-choice')
            check(page, errors, f'{width} U8 choice')
            # "Did your players have fun?" gets a reply about fun, not about confidence.
            first = page.evaluate("[...mockDb.planned_sessions].sort((x, y) => x.session_on.localeCompare(y.session_on))[18]")
            for answer, want in (('yes', 'had fun'), ('partly', 'some of the time'), ('no', 'much fun')):
                page.evaluate("([s, o]) => { mockDb.feedback = [{ session_id: s.id, team_id: s.team_id, author_id: state.user.id, objective: o, difficulty: 'moderate' }]; ess.week = 9; ess.day = 1; ess.step = null; render(); }", [first, answer])
                page.wait_for_timeout(300)
                last = page.inner_text('.ess-last') if page.locator('.ess-last').count() else ''
                if want not in last or 'confidence' in last:
                    failures.append(f'{width} U8 fun reply, {answer}: {last}')
            ctx.close()
    browser.close()

print('\n'.join(failures) or 'Essentials screens OK')
sys.exit(1 if failures else 0)
