#!/usr/bin/env python3
"""Home follows the day: plan it, run it, reflect, game day, an assistant, two teams, a cancelled practice, a new coach.
Run: python3 tests/home.py [folder] [--shots]   (pictures go to /tmp/hm-<state>-<width>.png)"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness
args = [a for a in sys.argv[1:] if a != '--shots']
SHOTS = '--shots' in sys.argv
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
failures = []
# Two weeks of a made-up team. Monday and Wednesday 5:30, a game Saturday. Real library activities, made-up everything else.
SET = """async opts => {
  localStorage.setItem('alpha-welcome-' + state.user.id, '1'); markNews();
  const starter = await (await fetch('starter-activities.json')).json();
  const words = { 'back-to-you': ['Get free, play it back', 'Lose your defender, then play it back in one touch.'], 'first-touch-creates-the-chance': ['First touch into space', 'Take your first touch into space, then go at the goals.'],
    'open-up-and-finish': ['Open up, finish first time', ''], fiesta: ['Two balls, keep looking', ''], rondo: ['Always give two options', ''] };
  const blank = Object.fromEntries(starter.flatMap(a => Object.keys(a)).map(k => [k, null]));
  const base = { ...blank, ...mockDb.activities[0] };
  mockDb.activities = starter.map(a => ({ ...base, objective: '', coaching_points: '', diagram: null, equipment: null, ...a, id: a.slug, headline: words[a.slug]?.[0] || null, action_line: words[a.slug]?.[1] || null, status: 'approved' }));
  const s0 = mockDb.planned_sessions[0], T = 'team-1', plan = ['first-touch-creates-the-chance', 'back-to-you', 'open-up-and-finish', 'act-4'];
  mockDb.activities.push({ ...base, id: 'act-4', slug: 'act-4', name: 'Closing game', block: 'scrimmage', diagram: null, equipment: 'Balls' });
  const ses = (id, on, pub, more) => ({ ...s0, id, session_on: on, published_at: pub ? '2027-01-01' : null, block: 'ball', level: 'intro', title: null, aim: null, ...more });
  mockDb.planned_sessions = [ses('w', '2026-12-30', true), ses('m', '2027-01-04', !opts.empty), ses('x', '2027-01-06', opts.pubWed, opts.cancel ? { cancelled: true } : {}), ses('n', '2027-01-11', false)];
  mockDb.session_activities = [...(opts.empty ? ['w'] : ['w', 'm']), ...(opts.pubWed ? ['x'] : [])].flatMap(id => plan.map((a, n) => ({ id: id + n, session_id: id, team_id: T, activity_id: a, status: 'approved', requested_by: null,
    owner_id: n === 1 ? (opts.lead ? 'user-me' : 'user-other') : null, led_by: null, position: n + 1, minutes: [15, 20, 25, 30][n], created_at: '2026-12-20' })));
  mockDb.seasons[0].starts_on = '2026-11-02'; mockDb.seasons[0].ends_on = '2027-03-01';
  mockDb.season_phases[0].starts_on = '2026-11-02'; mockDb.season_phases[0].ends_on = '2027-03-01';
  mockDb.schedule_rules.forEach(r => { r.effective_from = '2026-11-02'; });
  mockDb.week_focus = [{ season_id: 'season-1', team_id: T, week_of: '2027-01-04', focus: opts.theme || 'First Touch & Awareness', developing: null, why: null, watch: null }];
  mockDb.games = [{ ...mockDb.games[0], id: 'g0', played_on: '2027-01-02', opponent: 'Rovers', our_score: opts.scored === false ? null : 2, their_score: opts.scored === false ? null : 1 },
    { ...mockDb.games[1], id: 'g1', played_on: '2027-01-09', kickoff: '10:00:00', opponent: 'Rovers', location: 'Demo Park, field 2', keys: ['Look before it comes', 'First touch away from pressure', 'Give the ball two options'] },
    { ...mockDb.games[1], id: 'g2', played_on: '2027-02-13', opponent: null, milestone: true, game_type: 'state_cup' }];
  const did = (id, more) => ({ id: 'f' + id, session_id: id, team_id: T, session_activity_id: null, author_id: 'user-me', difficulty: 'moderate', objective: 'yes', comment: '', needs_work: '', went_well: '', activity_id: null, created_at: '2026-12-31', ...more });
  mockDb.feedback = [did('w', { needs_work: 'Too much talking from me.' })];
  mockDb.coach_session_notes = opts.lead ? [] : [{ session_id: 'w', team_id: T, author_id: 'user-me', next_time: 'Start with more looking, less talking.' }];
  mockDb.coach_availability = ['m', 'x', 'n'].flatMap(id => ['user-me', 'user-other'].map(u => ({ session_id: id, team_id: T, user_id: u, status: 'in' }))).filter(r => !(opts.ask && r.session_id === opts.ask && r.user_id === 'user-me'));
  mockDb.posts = [{ id: 'post1', team_id: T, author_id: 'user-other', body: 'Bringing the extra pinnies tonight.', link: null, week_of: null, club: false, club_id: null, created_at: '2027-01-03T20:00:00' }];
  mockDb.activity_drafts = [{ id: 'dr-1', user_id: 'user-me', activity_id: null, note: null, fields: { name: 'Couch idea' }, edited_at: '2027-01-03T20:00:00',
    drawing: { id: 'x', name: 'Couch idea', stages: [{ name: '', d: { view: { kind: 'grid', width: 20, length: 20 }, items: [{ t: 'us', id: 'a', x: 6, y: 6 }, { t: 'them', id: 'b', x: 13, y: 12 }], lines: [], zones: [] } }] } }];
  if (opts.two) {
    state.teams.push({ ...state.teams[0], id: 'team-2', name: 'Demo Second Team', role: 'head', color: null });
    mockDb.planned_sessions.push(ses('o', opts.two, false, { team_id: 'team-2', season_id: 'season-2', block: 'game' }));
    mockDb.schedule_rules.push(...[1, 4].map(w => ({ ...mockDb.schedule_rules[0], id: 'q' + w, season_id: 'season-2', team_id: 'team-2', weekday: w, start_time: '17:00:00', end_time: '18:30:00' })));
  }
  if (opts.draft) mockDb.planned_sessions.find(s => s.id === 'm').published_at = null;
  if (opts.mixed) mockDb.planned_sessions.find(s => s.id === 'x').block = 'game';
  if (opts.game) mockDb.planned_sessions.filter(s => s.session_on < '2027-01-09').forEach(s => mockDb.feedback.push(did(s.id)));
  if (opts.done) mockDb.feedback.push(did('m'));
  if (opts.fresh) { mockDb.planned_sessions = []; mockDb.games = []; mockDb.activity_drafts = []; mockDb.seasons = []; mockDb.schedule_rules = []; mockDb.session_activities = []; }
  await render(); }"""
STATES = {
    'plan': ('2027-01-03T19:00:00', 'head', {'empty': True, 'scored': False, 'ask': 'x'}),
    'run': ('2027-01-04T16:00:00', 'head', {}),
    'during': ('2027-01-04T18:00:00', 'head', {}),
    'reflect': ('2027-01-05T08:00:00', 'head', {}),
    'assist': ('2027-01-04T16:00:00', 'assistant', {'lead': True, 'ask': 'x'}),
    'waits': ('2027-01-05T08:00:00', 'assistant', {'done': True}),
    'game': ('2027-01-09T08:00:00', 'head', {'game': True, 'pubWed': True}),
    'score': ('2027-01-09T14:00:00', 'head', {'game': True, 'pubWed': True}),
    'cancel': ('2027-01-05T08:00:00', 'head', {'cancel': True, 'done': True}),
    'two': ('2027-01-03T19:00:00', 'head', {'two': '2027-01-07'}),
    'clash': ('2027-01-04T10:00:00', 'head', {'two': '2027-01-04'}),
    'draft': ('2027-01-03T19:00:00', 'head', {'draft': True}),
    'mixed': ('2027-01-04T10:00:00', 'head', {'mixed': True}),
    'new': ('2027-01-03T19:00:00', 'head', {'fresh': True}),
    'newassist': ('2027-01-03T19:00:00', 'assistant', {'fresh': True}),
}
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (320, 390, 834, 1180, 1366):
        for name, (at, role, opts) in STATES.items():
            def expect(label, got, want=True):
                if got != want: failures.append(f'{width} {name} {label}: {got!r}, expected {want!r}')
            ctx, page, errors = harness.opener(ROOT, failures, at)(b, width, {'role': role})
            page.wait_for_selector('.home'); page.evaluate(SET, opts); page.wait_for_selector('.now-card'); page.wait_for_timeout(700)
            card = page.locator('.now-card'); words = card.inner_text(); main = card.locator('.now-go .primary').inner_text() if card.locator('.now-go .primary').count() else ''
            band = page.locator('.home-band').inner_text(); side = page.locator('.home-side').inner_text()
            if SHOTS: page.screenshot(path=f'/tmp/hm-{name}-{width}.png', full_page=True)
            expect('fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            expect('three at most', page.locator('.needs-card .need-chip').count() <= 3)
            if name not in ('new', 'newassist'):
                expect('the words match the theme', 'Look before the ball arrives.' in band)
                expect('big game', 'to go' in band)
            want = {'plan': 'Plan Monday', 'run': 'Run it', 'during': 'Run it', 'reflect': 'Reflect on Monday', 'assist': 'Run it', 'waits': 'Suggest an activity', 'game': 'Open game day', 'score': 'Add the score',
                    'cancel': 'Open the game', 'two': 'Open the plan', 'clash': 'Run it', 'mixed': 'Run it', 'draft': 'Finish Monday’s plan', 'new': 'Set up your season', 'newassist': ''}[name]
            expect('button', main, want)
            if name in ('plan', 'run'): expect('last time', 'Too much talking from me.' in words); expect('private line stays off Home', 'Start with more looking' in page.content(), False)
            if name == 'plan':
                expect('ideas', card.locator('.now-ideas .now-tile').count(), 3)
                expect('waiting', ['Add the score: vs Rovers' in side, 'Are you coming? Wed, Jan 6' in side], [True, True])
                expect('not asked twice', '1 practice not published yet' in side)
            if name == 'run':
                expect('bring', 'Balls, Cones, Pinnies, 2 small goals' in words); expect('coaches', 'You, Other Coach.' in words)
                expect('who leads', 'Other Coach leads' in words); expect('coaching line', 'Get free, play it back' in words)
                expect('sketch picture', page.locator('.home-draft .draft-open img').count(), 1)
                expect('staff', 'Bringing the extra pinnies tonight.' in side)
                if width <= 700: expect('button before the scroll', (lambda x: x['y'] + x['height'])(card.locator('.primary').bounding_box()) <= (614 if width == 390 else 660)) # 614: an iPhone's screen less Safari's bars and ours
                # A week on, a week back, and home again.
                page.click('[aria-label="Week after"]'); page.wait_for_timeout(500)
                expect('next week', 'Next week' in page.locator('.home-band').inner_text()); expect('right now stays', 'Run it' in card.inner_text())
                page.click('.band-row >> text=Back'); page.wait_for_timeout(500); expect('back', 'This week' in page.locator('.home-band').inner_text())
                page.click('.staff-post >> text=Reply'); page.fill('.staff-post input', 'Thanks'); page.click('.staff-post >> text=Send'); page.wait_for_timeout(300)
                expect('reply', page.evaluate("mockWrites.find(w => w[0] === 'post_comments')?.[2]"), {'post_id': 'post1', 'team_id': 'team-1', 'body': 'Thanks'})
                # A theme that isn't about the week's first block doesn't borrow that block's words.
                for theme, said in (('First touch and scanning', 'Look before the ball arrives.'), ('Find the open side', None)):
                    page.evaluate("t => { mockDb.week_focus[0].focus = t; mockDb.planned_sessions.find(s => s.id === 'm').block = 'game'; return render(); }", theme); page.wait_for_timeout(400)
                    now = page.locator('.home-band').inner_text()
                    expect('no borrowed words: ' + theme, ['changed hands' in now, (said or 'Write what this week develops') in now], [False, True])
            if name == 'reflect': expect('asks', 'Did they look before the ball arrived?' in words); expect('no pictures', card.locator('img').count(), 0); expect('next', 'Not planned yet' in side)
            if name == 'assist': expect('their activity', 'You lead Back to You at 5:45' in words); expect('question', 'Where was the defender before the ball came?' in words); expect('their answer', 'Are you coming? Wed, Jan 6' in side)
            if name == 'waits': expect('says so', 'Your head coach is still building it.' in words); expect('nothing to publish', 'Plan ' in words, False)
            if name == 'game': expect('keys', card.locator('.now-keys li').count(), 3)
            if name == 'cancel': expect('still on the week', page.locator('.day-tile.off').count(), 1)
            if name == 'clash' and width <= 700:
                day = page.locator('.day-tile.today'); day.click(); rows = page.locator('.day-list button')
                expect('list shows', page.locator('.day-list').is_visible()); expect('the day opens', [rows.count(), 'Demo Second Team' in rows.nth(0).inner_text(), 'Clash: overlaps' in page.locator('.day-list').inner_text(), day.get_attribute('aria-expanded')], [2, True, True, 'true'])
                if SHOTS: page.screenshot(path=f'/tmp/hm-clashday-{width}.png')
                day.click(); expect('and closes', page.locator('.day-list').is_visible(), False)
            if name in ('run', 'two') and width == 390: # an iPhone in Safari, bars showing
                page.evaluate('scrollTo(0, 0)'); page.set_viewport_size({'width': 390, 'height': 664}); page.evaluate('render()'); page.wait_for_timeout(700)
                go = card.locator('.now-go .primary').bounding_box(); f = page.locator('.sketch-float').bounding_box(); nav = page.locator('nav').bounding_box()
                expect('main button clear of the bar', go['y'] + go['height'] <= nav['y']); expect('Sketch gives it room', f['width'] < 60 or f['y'] >= go['y'] + go['height'])
                if SHOTS: page.screenshot(path=f'/tmp/hm-{name}-short.png')
                page.set_viewport_size({'width': 390, 'height': 844}); page.evaluate('render()'); page.wait_for_timeout(500); expect('the word is back with room', page.locator('.sketch-float').bounding_box()['width'] > 90)
            if name in ('two', 'clash'):
                expect('whose it is', ('DST' if width > 700 or name == 'two' else '+1') in band)
                page.click('.team-btn'); expect('teams', page.locator('.team-panel button').count(), 2); panel = page.locator('.team-panel').inner_text()
                expect('what each has next', ['Ready.' in panel, 'Not planned.' in panel], [True, True])
                expect('readable on white', page.locator('.team-panel .muted').first.evaluate('e => getComputedStyle(e).color'), 'rgb(80, 92, 108)')
                if SHOTS: page.screenshot(path=f'/tmp/hm-{name}menu-{width}.png')
                page.keyboard.press('Escape'); expect('closes', page.locator('.team-panel').is_visible(), False)
                page.click('.team-btn'); page.click('.team-panel >> text=Demo Second Team'); page.wait_for_timeout(600)
                expect('switches', page.evaluate('state.teamId'), 'team-2')
            if width <= 700 and name not in ('new', 'newassist', 'two', 'clash'): expect('no blocks in the navy', ['Me & the' in page.locator('.band-story').inner_text(), 'Week 2 of 3 · ' in band], [False, True])
            if name == 'mixed': expect('the practice says its block', 'Me & the Ball' in words)
            if name == 'draft': expect('progress and why the picture is there', ['Draft · 4 activities · 90 of 90 min' in words, 'In your plan, first 3 of 4' in words, words.count('Jan 4')], [True, True, 0])
            if width <= 700 and name not in ('new', 'newassist'):
                expect('no date in the header', page.locator('.pagehead h1').bounding_box()['width'] <= 1)
                expect('week card is white', page.locator('.band-week').evaluate('e => getComputedStyle(e).backgroundColor'), 'rgb(255, 255, 255)')
                expect('nothing spills out of a day', page.evaluate("[...document.querySelectorAll('.day-tile > *')].every(e => e.getBoundingClientRect().width <= e.parentElement.getBoundingClientRect().width)"))
            else: expect('no phone parts', page.evaluate("[...document.querySelectorAll('.on-phone, .day-list')].every(e => !e.offsetParent)"))
            if name == 'clash': expect('clash', 'overlaps Demo Second Team' in words)
            if name == 'plan':
                page.click('text=Start from a past practice'); page.click('text=Use this plan'); page.wait_for_selector('.builder')
                expect('copied', page.evaluate("mockWrites.filter(w => w[0] === 'session_activities' && w[1] === 'insert').map(w => [w[2].length, w[2][0].session_id])"), [[4, 'm']])
            if name == 'run' and width in (390, 1180):
                b0 = lambda: page.locator('.sketch-float').bounding_box()
                def to(y): page.evaluate(f'scrollTo(0, {y})'); page.wait_for_timeout(350); return round(b0()['width']), round(b0()['height'])
                page.set_viewport_size({'width': width, 'height': 500}); wide = to(0)
                expect('just the pencil going down', to(300), (46, 46)); expect('the word returns going up', to(200), wide)
                page.evaluate('scrollTo(0, 1e6)'); page.wait_for_timeout(200)
                last = page.evaluate("() => Math.max(...[...document.querySelectorAll('main button, main a')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect().bottom))")
                expect('never covers the last thing', last <= b0()['y'])
            failures += [f'{width} {name} {e}' for e in errors]; ctx.close()
    b.close()
print(f'Home checked in {ROOT.name}')
for f in failures: print('FAIL', f)
sys.exit(1 if failures else 0)
