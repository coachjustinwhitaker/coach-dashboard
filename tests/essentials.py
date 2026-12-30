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
    browser.close()

print('\n'.join(failures) or 'Essentials screens OK')
sys.exit(1 if failures else 0)
