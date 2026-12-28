#!/usr/bin/env python3
"""Games: next game, add one, a missing score, reflect, the staff's answers, and what carries into Home, Plan and the journal.
Run: python3 tests/games.py [folder] [--shots]   (pictures go to /tmp/gm-<state>-<width>.png)"""
import pathlib, re, sys
from playwright.sync_api import sync_playwright
import harness
args = [a for a in sys.argv[1:] if a != '--shots']
SHOTS = '--shots' in sys.argv
ROOT = pathlib.Path(args[0] if args else pathlib.Path(__file__).resolve().parent.parent).resolve()
HOME_SET = re.search(r'SET = """(.*?)"""', (pathlib.Path(__file__).parent / 'home.py').read_text(), re.S).group(1)
failures = []
MORE = """async o => { window.mockApplyGames = true; const g = mockDb.games;
  g.push(...[['2026-12-19','United',1,1],['2026-12-12','Comets',0,2],['2026-12-05','Harbor',3,1],['2026-11-21','Rovers',2,0],['2026-11-14','Valley Badgers',3,2],['2026-11-07','Owls',1,0]].map(([d,n,a,b],i) => ({ ...g[0], id: 'p'+i, played_on: d, opponent: n, our_score: a, their_score: b })),
    { ...g[1], id: 'g3', played_on: '2027-01-16', opponent: 'Comets', kickoff: '11:30:00', venue: 'away', location: null, keys: [] });
  g.forEach(x => { x.season_id = 'season-1'; });
  mockDb.pregame_items = [['Dynamic warm-up',10,'Captains'],['Rondo',10,null],['Talk through the keys',5,null]].map(([label,minutes,led_by],i) => ({ id:'pg'+i, team_id:'team-1', game_id:null, activity_id:null, activities:null, label, minutes, led_by, position:i+1 }));
  mockDb.game_notes = o.staff ? [{ id:'gn1', game_id:'g1', team_id:'team-1', author_id:'user-other', went_well:'Heads were up early.', needs_work:null, note:null, focus_showed:'some', key_ratings:['usually','sometimes','not_yet'], created_at:'2027-01-09' }] : [];
  mockDb.journal_entries = [];
  await render(); }"""
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (320, 390, 834, 1180):
        def start(at, role, opts=None, staff=False):
            ctx, page, errors = harness.opener(ROOT, failures, at)(b, width, {'role': role})
            page.wait_for_selector('.home'); page.evaluate(HOME_SET, opts or {}); page.evaluate(MORE, {'staff': staff}); page.wait_for_timeout(300)
            return ctx, page, errors
        def look(page, errors, name):
            page.wait_for_timeout(350)
            over = page.evaluate('document.documentElement.scrollWidth - innerWidth')
            if over > 1: failures.append(f'{width} {name}: {over}px sideways')
            if page.locator('text=Could not load').count(): failures.append(f'{width} {name}: ' + page.locator('text=Could not load').first.inner_text())
            for e in errors: failures.append(f'{width} {name}: {e}')
            errors.clear()
            if SHOTS: page.screenshot(path=f'/tmp/gm-{name}-{width}.png', full_page=True)
        def expect(label, got, want=True):
            if got != want: failures.append(f'{width} {label}: {got!r}, expected {want!r}')
        text = lambda page, sel='main': page.locator(sel).first.inner_text()

        # A normal week, head coach.
        ctx, page, errors = start('2027-01-04T16:00:00', 'head')
        page.evaluate("goTo('games')"); page.wait_for_selector('.games'); look(page, errors, 'list')
        expect('next game leads', text(page, '.now-card h2'), 'vs Rovers')
        expect('form', text(page, '.g-form'), 'WWLDW')
        rows = lambda: page.locator('.g-played .g-row:visible').count()
        expect('played', rows(), 5 if width <= 700 else 7); expect('See all', page.locator('text=See all 7').is_visible(), width <= 700)
        if width <= 700: page.click('text=See all 7'); expect('all played', rows(), 7)
        if width >= 1100: expect('long name on one line', page.locator('.g-row strong', has_text='Valley Badgers').evaluate('e => e.getClientRects().length'), 1)
        page.click('text=Add a game'); page.wait_for_selector('.g-add'); look(page, errors, 'add')
        page.fill('.g-add [name=on]', '2027-01-30'); page.fill('.g-add [name=opponent]', 'Falcons'); page.click('.g-add button.primary'); page.wait_for_timeout(500)
        expect('added', page.locator('.g-row', has_text='Falcons').count(), 1); expect('form closed', page.locator('.g-add').count(), 0)
        page.click('.now-card button.primary'); page.wait_for_selector('.g-keys'); look(page, errors, 'game')
        expect('keys', page.locator('.g-keys li').count(), 3)
        expect('start time', 'Start by 9:35' in text(page))
        page.locator('.g-keys button', has_text='Change').click(); expect('key boxes', page.locator('.g-keyform input').count(), 3)
        page.locator('.g-head button', has_text='Edit').first.click(); expect('edit form', page.locator('form.add [name=opponent]').input_value(), 'Rovers')
        look(page, errors, 'edit')
        page.evaluate("openGame('g3')"); page.wait_for_timeout(500); expect('no keys: boxes open', page.locator('.g-keyform input').count(), 3)
        page.evaluate("goTo('pregame')"); page.wait_for_timeout(500); look(page, errors, 'routine'); expect('one title', text(page).count('Pregame routine'), 1)
        ctx.close()

        # Game day, after: score, reflect, save. The staff's answers wait for yours.
        ctx, page, errors = start('2027-01-09T14:00:00', 'head', {'game': True, 'pubWed': True}, staff=True)
        page.evaluate("goTo('games')"); page.wait_for_selector('.g-score'); look(page, errors, 'score')
        at = lambda: page.evaluate('document.activeElement.name || document.activeElement.textContent')
        page.click('[name=us]'); page.keyboard.type('4'); page.keyboard.press('Tab'); expect('tab to Them', at(), 'them')
        page.keyboard.press('Shift+Tab'); expect('and back', at(), 'us'); page.wait_for_timeout(200)
        page.evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', bubbles: true }))"); expect('no second move', at(), 'us')
        page.wait_for_timeout(200); page.evaluate("tabbed = -9999; document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', bubbles: true }))"); expect('key up alone moves', at(), 'them')
        page.keyboard.type('3'); page.keyboard.press('Tab'); expect('then the summary', at(), 'summary'); page.keyboard.press('Tab'); expect('then Save', at(), 'Save score')
        page.fill('[name=us]', '2'); page.fill('[name=them]', '1'); page.click('text=Save score'); page.wait_for_selector('.g-reflect'); look(page, errors, 'reflect')
        y = lambda t: page.locator('.g-reflect h2', has_text=t).bounding_box()['y']
        expect('score above the keys', y('W 2 to 1') < y('Did the keys'))
        expect('score kept', page.evaluate("mockDb.games.find(g => g.id === 'g1').our_score"), 2)
        expect('staff not shown yet', 'Heads were up' in text(page), False)
        expect('save comes last', page.evaluate("(() => { const b = document.querySelector('.g-save').getBoundingClientRect(); return [...document.querySelectorAll('.g-one > *')].every(e => e.contains(document.querySelector('.g-save')) || e.hidden || e.getBoundingClientRect().bottom <= b.top); })()"))
        expect('names the practice', 'plan Monday' in text(page))
        long = page.locator('.g-write textarea').first; long.fill('There were a couple of attempts at building out of the back but the sideline runs were not there. ' * 4)
        expect('long text all shows', long.evaluate('e => e.scrollHeight - e.clientHeight <= 1')); look(page, errors, 'long'); long.fill('')
        page.click('.g-save'); expect('empty is refused', page.locator('.msg.error:visible').count(), 1)
        seg = lambda i, t: page.locator('.g-seg').nth(i).locator('button', has_text=t).click()
        seg(0, 'Sometimes'); page.wait_for_timeout(200)
        row = page.evaluate("mockDb.game_notes.find(n => n.author_id === 'user-me')")
        expect('one tap saves', row and row['key_ratings'], ['sometimes', '', '']); expect('allowed by the table', row and row['note'], '')
        # Lost signal: it says so, keeps the answers, and saves on the next try.
        page.evaluate('mockOffline = true'); seg(1, 'Usually'); page.wait_for_timeout(200)
        expect('says it did not save', page.locator('.msg.error:visible').count(), 1)
        page.evaluate("render()"); page.wait_for_timeout(500); expect('kept', page.locator('.g-seg').nth(1).locator('[aria-pressed=true]').count(), 1)
        page.evaluate('mockOffline = false')
        page.locator('.g-own textarea').fill('Talk less from the sideline.')
        page.click('.g-save'); page.wait_for_selector('text=Your reflection'); page.wait_for_timeout(300); look(page, errors, 'half')
        expect('both ratings', page.evaluate("mockDb.game_notes.find(n => n.author_id === 'user-me').key_ratings"), ['sometimes', 'usually', ''])
        expect('private note', page.evaluate("mockDb.journal_entries.map(e => [e.game_id, e.body])"), [['g1', 'Talk less from the sideline.']])
        expect('one row each', page.evaluate("mockDb.game_notes.filter(n => n.author_id === 'user-me').length"), 1)
        expect('staff still wait', [page.locator('.hidden-answers').count(), 'Heads were up' in text(page)], [1, False])
        page.click('text=Finish it'); page.wait_for_selector('.g-reflect'); seg(2, 'Not yet'); seg(3, 'Yes')
        page.locator('.g-write textarea').first.fill('We looked up.'); page.locator('.g-write textarea').nth(1).fill('Slow to switch.'); page.click('.g-save'); page.wait_for_selector('.g-staff'); look(page, errors, 'done')
        expect('staff shown', 'Heads were up' in text(page)); expect('mine kept', 'We looked up.' in text(page))
        expect('empty note hidden', 'Also' in text(page, '.g-main'), False)
        page.click('text=Change score'); expect('Change score starts in Us', at(), 'us'); page.keyboard.press('Tab'); expect('tab after change', at(), 'them'); page.click('text=Cancel'); page.wait_for_timeout(400)
        page.click('.g-more summary >> nth=0'); page.click('.g-more summary >> nth=1'); look(page, errors, 'more')
        expect('player notes open', page.locator('.pn-chips .chip').count() > 0)
        # It carries: the next plan and the journal.
        page.evaluate("openBuilder(mockDb.planned_sessions.find(s => s.id === 'n'))"); page.wait_for_timeout(900); look(page, errors, 'plan')
        plan = text(page, '.last-time') if page.locator('.last-time').count() else ''
        expect('key at Not yet and needs work in the plan', ['Give the ball two options' in plan, 'Slow to switch.' in plan, 'First touch away' in plan], [True, True, False])
        expect('private line not in the plan', 'Talk less' in text(page), False)
        expect('nor a practice one', 'Start with more looking' in page.content(), False)
        page.evaluate("state.reflWho = 'mine'; goTo('reflections')"); page.wait_for_timeout(700); look(page, errors, 'journal')
        expect('shows in the journal', ["Next time I'll: Talk less" in text(page), "Next time I'll: Start with more looking" in text(page)], [True, True])
        page.evaluate("goTo('home')"); page.wait_for_timeout(700); expect('nothing left to ask', 'Reflect on the Rovers' in text(page), False)
        look(page, errors, 'home'); expect('on Home', ['From the Rovers game' in text(page), 'Not yet: Give the ball two options' in text(page), 'Needs work: Slow to switch.' in text(page)], [True] * 3)
        expect('private line not on Home', 'Talk less' in page.content(), False)
        # Only a private line: Home and the plan say nothing about the game, and it doesn't ask you to reflect again.
        page.evaluate("mockDb.game_notes = []; render()"); page.wait_for_timeout(700)
        expect('private only: quiet', ['From the Rovers game' in text(page), 'Talk less' in page.content(), 'Reflect on the Rovers' in text(page)], [False] * 3)
        ctx.close()

        # Show anyway: you see them, and what you hadn't answered is off.
        ctx, page, errors = start('2027-01-10T09:00:00', 'assistant', {'game': True, 'pubWed': True}, staff=True)
        page.evaluate("mockDb.games.find(g => g.id === 'g1').our_score = 2; mockDb.games.find(g => g.id === 'g1').their_score = 1; state.homeNeedsAll = true; goTo('home')"); page.wait_for_timeout(700)
        page.click('text=Reflect on the Rovers game'); page.wait_for_selector('.g-reflect'); look(page, errors, 'assistant')
        page.locator('.g-write textarea').first.click(); page.keyboard.press('Tab'); expect('tab on Reflect', page.evaluate("document.activeElement === document.querySelectorAll('.g-write textarea')[1]"))
        page.click('text=Later'); page.wait_for_selector('.hidden-answers'); expect('assistant cannot edit the score', page.locator('text=Change score').count(), 0)
        page.click('text=Show anyway'); page.wait_for_selector('.g-staff'); expect('no removing others', page.locator('.g-staff .danger').count(), 0)
        page.click('text=Reflect on the game'); page.wait_for_selector('.g-reflect'); expect('taps off', page.locator('.g-seg button:disabled').count(), 12)
        ctx.close()

        # One game plan: the head coach drafts and shares it, the staff read it on Home and comment.
        BASE = "state.teams[0].features = { game_reports: true }; mockDb.game_reports = []; mockDb.player_availability = []; mockDb.game_plan_comments = mockDb.game_plan_comments || [];"
        ctx, page, errors = start('2027-01-04T16:00:00', 'head')
        page.evaluate(BASE + "mockDb.game_plans = []; openGame('g1')"); page.wait_for_selector('.gp textarea')
        expect('no second plan box', page.locator('.game-report').count(), 0); page.click('text=Share with staff'); expect('needs words', page.locator('.gp .msg.error:visible').inner_text(), 'Write the plan first.')
        plan = lambda: page.evaluate("mockDb.game_plans.map(p => [p.body, !!p.shared_at])")
        page.fill('.gp textarea', 'Press high early.'); page.evaluate('document.activeElement.blur()'); page.wait_for_timeout(300); expect('draft saved', plan(), [['Press high early.', False]]); expect('says saved', text(page, '.gp .gr-saved'), 'Saved'); look(page, errors, 'gp-draft')
        page.fill('.gp textarea', 'Press high early, then settle.'); page.click('text=Share with staff'); page.wait_for_selector('text=Stop sharing'); expect('shared, last words in', plan(), [['Press high early, then settle.', True]])
        page.fill('.gp-form textarea', 'Questions welcome.'); page.click('.gp-form button'); page.wait_for_timeout(300); expect('reply sent', page.locator('.gp-say').count(), 1)
        page.evaluate("mockDb.game_plan_comments.push({ id: 'c9', game_id: 'g1', team_id: 'team-1', author_id: 'user-other', body: 'Who marks the 9?', created_at: '2027-01-05T10:00:00Z' }); goTo('home')"); page.wait_for_timeout(800)
        page.evaluate("state.homeNeedsAll = true; render()"); page.wait_for_timeout(600); expect('Home mentions the comment', page.locator('text=1 new comment on the Rovers game plan').count(), 1)
        page.click('text=1 new comment on the Rovers game plan'); page.wait_for_selector('text=Who marks the 9?'); look(page, errors, 'gp-shared')
        page.fill('.gp > textarea', ''); page.evaluate('document.activeElement.blur()'); page.wait_for_timeout(300); expect('a shared plan keeps its words', plan()[0][0], 'Press high early, then settle.'); ctx.close()
        ctx, page, errors = start('2027-01-04T16:00:00', 'assistant')
        page.evaluate(BASE + "mockDb.game_plans = [{ game_id: 'g1', team_id: 'team-1', body: 'Press high early, then settle.', shared_at: '2027-01-03T10:00:00Z' }]; state.homeNeedsAll = true; goTo('home')"); page.wait_for_timeout(800)
        page.click('text=Read the plan for the Rovers game'); page.wait_for_selector('.gp-body'); expect('assistant only reads', [page.locator('.gp > textarea').count(), page.locator('text=Share with staff').count()], [0, 0])
        page.fill('.gp-form textarea', 'Who marks the 9?'); page.click('.gp-form button'); page.wait_for_timeout(300); expect('comment kept', page.evaluate("mockDb.game_plan_comments.map(c => c.body)"), ['Who marks the 9?']); expect('their own to remove', [page.locator('.gp-say strong').inner_text(), page.locator('.gp-say .link').count()], ['You', 1]); look(page, errors, 'gp-assistant')
        page.evaluate("goTo('home')"); page.wait_for_timeout(700); expect('read', page.locator('text=Read the plan for the Rovers game').count(), 0)
        page.evaluate("mockDb.game_plans = []; openGame('g1')"); page.wait_for_timeout(600); expect('nothing until shared', page.locator('.gp').count(), 0); ctx.close()
        # After the game it's there to look back on, and the report doesn't ask for a plan.
        ctx, page, errors = start('2027-01-09T14:00:00', 'head', {'game': True, 'pubWed': True})
        page.evaluate(BASE + "mockDb.game_plans = [{ game_id: 'g1', team_id: 'team-1', body: 'Press high.', shared_at: '2027-01-03T10:00:00Z' }]; openGame('g1')"); page.wait_for_selector('.game-report .gr-sec'); expect('report has no plan box', page.locator('.game-report textarea[aria-label="Game plan"]').count(), 0)
        page.locator('.g-more summary', has_text='Game plan').click(); expect('plan to look back on', [page.locator('.gp-body').is_visible(), page.locator('.gp-form').count()], [True, 0]); look(page, errors, 'gp-after'); ctx.close()
        # Until the database has the new table, the old box stays. It says plainly who can see it.
        for role, words in (('head', 'can’t see this before the game'), ('assistant', 'Your head coach can see what you write here')):
            ctx, page, errors = start('2027-01-04T16:00:00', role)
            page.evaluate("state.teams[0].features = { game_reports: true }; mockDb.game_reports = []; mockDb.player_availability = []; loadGamePlan = async () => ({ ready: false }); openGame('g1')"); page.wait_for_selector('.game-report .gr-sec'); look(page, errors, 'plan-' + role)
            expect('game plan words ' + role, words in text(page, '.game-report')); ctx.close()
        # Game reports on: the full report is one tap from Reflect, and what you've written stays.
        ctx, page, errors = start('2027-01-09T14:00:00', 'head', {'game': True, 'pubWed': True})
        page.evaluate("state.teams[0].features = { game_reports: true }; mockDb.game_reports = []; mockDb.player_availability = []; mockDb.games.find(g => g.id === 'g1').our_score = 2; mockDb.games.find(g => g.id === 'g1').their_score = 1; openGame('g1', 'reflect')"); page.wait_for_selector('.g-reflect')
        page.locator('.g-write textarea').first.fill('Half a thought'); page.click('.g-more summary >> nth=0'); page.wait_for_selector('.game-report .gr-sec'); look(page, errors, 'report')
        def stays(label, do):
            y = page.evaluate('scrollY'); do(); page.wait_for_timeout(700); now = page.evaluate('scrollY')
            if abs(now - y) > 2: failures.append(f'{width} {label}: jumped from {y} to {now}')
        reports = lambda: page.evaluate("Object.assign({}, ...mockWrites.filter(w => w[0] === 'game_reports').map(w => w[2]))")
        box = page.locator('.game-report textarea[aria-label="Set pieces"]'); box.scroll_into_view_if_needed(); box.fill('Corners short.')
        page.evaluate('scrollBy(0, 150)'); page.wait_for_timeout(100); expect('scrolled down', page.evaluate('scrollY') > 300)
        stays('report note', lambda: page.evaluate('document.activeElement.blur()')); expect('report note saved', reports().get('set_pieces'), 'Corners short.')
        expect('says saved', page.locator('.gr-saved', has_text='Saved').count(), 1)
        tap = page.locator('.game-report .mode-switch button', has_text='Usually').first; tap.scroll_into_view_if_needed(); stays('report tap', lambda: tap.evaluate('e => e.click()'))
        expect('tap saved', [reports().get('work_rate'), page.locator('.game-report .mode-switch [aria-pressed=true]').count()], [3, 1]); expect('note still there', box.input_value(), 'Corners short.')
        page.locator('.gr-moment, .gr-add input[aria-label="What happened"]').first.fill('Won it high'); stays('key moment', lambda: page.locator('.gr-add button').first.evaluate('e => e.click()')); expect('moment listed', page.locator('.gr-moment').count(), 1)
        page.evaluate('scrollTo(0, document.body.scrollHeight)'); page.wait_for_timeout(150); stays('whole page redraw', lambda: page.evaluate('keepPlace(async () => {})'))
        page.evaluate('mockOffline = true'); box.fill('Corners long.'); page.evaluate('document.activeElement.blur()'); page.wait_for_timeout(300)
        expect('says it did not save', page.locator('.game-report .msg.error:visible').count(), 1); page.evaluate('mockOffline = false')
        page.click('text=Try again'); page.wait_for_timeout(300); expect('saved on retry', reports().get('set_pieces'), 'Corners long.'); expect('error gone', page.locator('.game-report .msg.error:visible').count(), 0)
        expect('report stays open', page.locator('.game-report .gr-sec').first.is_visible()); expect('reflection kept', page.locator('.g-write textarea').first.input_value(), 'Half a thought')
        expect('one report', page.locator('.game-report').count(), 1); ctx.close()

        # A score missing for weeks waits in a row; the next game leads. With nothing coming up, it leads again.
        ctx, page, errors = start('2027-01-04T16:00:00', 'head')
        page.evaluate("mockDb.games.find(g => g.id === 'p1').our_score = null; goTo('games')"); page.wait_for_timeout(700); look(page, errors, 'oldscore')
        expect('next leads', text(page, '.now-card h2'), 'vs Rovers'); expect('waits in a row', page.locator('section', has=page.locator('h2', has_text='Needs a score')).locator('.g-row', has_text='Comets').count(), 1)
        page.evaluate("mockDb.games = mockDb.games.filter(g => g.played_on < '2027-01-04'); render()"); page.wait_for_timeout(500); expect('leads when nothing is ahead', page.locator('.g-score').count(), 1); ctx.close()

        # From the game to next week: the right side answers the taps, and it reaches the plan and the next game.
        ctx, page, errors = start('2027-01-09T14:00:00', 'head', {'game': True, 'pubWed': True})
        page.evaluate("mockDb.games.find(g => g.id === 'g1').our_score = 2; mockDb.games.find(g => g.id === 'g1').their_score = 1; mockDb.activities.push({ ...mockDb.activities[0], id: 'opt', slug: 'opt', name: 'Two Options Rondo', block: 'ball', headline: 'Always give two options', levels: ['intro'], ages: null, retired_at: null, minutes: 15 }); openGame('g1', 'reflect')"); page.wait_for_selector('.g-reflect')
        wide = width >= 1100; expect('beside the reflection', page.locator('.nw').is_visible(), wide)
        seg(0, 'Usually'); seg(1, 'Sometimes'); page.wait_for_timeout(200)
        if wide: expect('sometimes, with nothing worse', text(page, '.nw-card .now-when'), 'Showing up sometimes')
        seg(2, 'Not yet'); page.wait_for_timeout(200)
        if wide:
            expect('answers the tap', [text(page, '.nw-card .now-when'), page.locator('.nw-key').all_inner_texts()[0].split('\n')[0]], ['Not showing up yet', 'Give the ball two options'])
            top = page.locator('.g-main').bounding_box()['y'] - page.locator('.nw').bounding_box()['y']; expect('tops line up', abs(top) < 3)
        look(page, errors, 'next-reflect'); page.click('.g-save'); page.wait_for_selector('text=Your reflection'); page.wait_for_timeout(300)
        if width <= 700: expect('folded on a phone', page.locator('.nw').is_visible(), False); page.click('.nw-fold summary')
        look(page, errors, 'next'); expect('matching idea', 'Two Options Rondo' in page.locator('.nw-ideas strong').all_inner_texts())
        page.locator('.nw-ideas .nw-row', has_text='Two Options Rondo').locator('button').click(); page.wait_for_timeout(300)
        expect('added to Monday', page.evaluate("mockWrites.filter(w => w[0] === 'session_activities' && w[1] === 'insert').map(w => [w[2].session_id, w[2].activity_id])"), [['n', 'opt']])
        page.click('text=Keep it as a key'); page.wait_for_timeout(300); expect('kept as a key', page.evaluate("mockDb.games.find(g => g.id === 'g3').keys"), ['Give the ball two options']); expect('says so', page.locator('text=A key vs Comets').count(), 1)
        page.click('text=Work on it Monday'); page.wait_for_timeout(900); expect('on Monday’s plan', 'Give the ball two options' in text(page, '.last-keys')); look(page, errors, 'next-plan')
        page.evaluate("openGame('g0')"); page.wait_for_timeout(600); expect('only the latest game', page.locator('.nw').count(), 0); ctx.close()
        # An assistant suggests, and can't set keys.
        ctx, page, errors = start('2027-01-09T14:00:00', 'assistant', {'game': True, 'pubWed': True})
        page.evaluate("mockDb.games.find(g => g.id === 'g1').our_score = 2; mockDb.games.find(g => g.id === 'g1').their_score = 1; mockDb.activities.push({ ...mockDb.activities[0], id: 'opt', slug: 'opt', name: 'Two Options Rondo', block: 'ball', levels: null, ages: null, retired_at: null }); mockDb.game_notes = [{ id: 'mine', game_id: 'g1', team_id: 'team-1', author_id: 'user-me', focus_showed: 'yes', key_ratings: ['usually', 'usually', 'not_yet'], created_at: '2027-01-09' }]; openGame('g1')"); page.wait_for_selector('.g-two')
        if width <= 700: page.click('.nw-fold summary')
        expect('assistant', [page.locator('text=Keep it as a key').count(), page.locator('text=Suggest for Monday').count() > 0, page.locator('text=Set the keys').count()], [0, True, 0]); look(page, errors, 'next-assistant'); ctx.close()

        # An old game: no promise about a practice that has already gone.
        ctx, page, errors = start('2027-01-04T16:00:00', 'head')
        page.evaluate("openGame('p0', 'reflect')"); page.wait_for_selector('.g-reflect'); look(page, errors, 'old'); expect('old game', ['It stays in your coaching journal' in text(page), 'shows up when you plan' in text(page)], [True, False]); ctx.close()

        # No season, no games.
        ctx, page, errors = start('2027-01-03T19:00:00', 'head', {'fresh': True})
        page.evaluate("mockDb.games = []; mockDb.seasons = []; goTo('games')"); page.wait_for_selector('.games'); look(page, errors, 'empty'); ctx.close()
    b.close()
for f in dict.fromkeys(failures): print('FAIL', f)
print('games: ' + ('FAILED' if failures else 'ok'))
sys.exit(1 if failures else 0)
