#!/usr/bin/env python3
"""A demo team can run and reflect on any practice, any day. A real team can't. Run: python3 tests/demorun.py [alpha]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
import harness
ROOT = pathlib.Path(__file__).resolve().parent.parent
if 'alpha' in sys.argv: ROOT /= 'alpha'
failures = []
open_app = harness.opener(ROOT, failures, at='2026-12-29T09:00:00')  # a Tuesday: no practice today
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (390, 1180):
        for demo in (True, False):
            def expect(label, got, want=True):
                if got != want: failures.append(f'{width} demo={demo} {label}: {got!r}, expected {want!r}')
            ctx, page, errors = open_app(b, width, {'role': 'head'})
            sid = page.evaluate("""demo => { localStorage.setItem('alpha-welcome-' + state.user.id, '1'); markNews();
              mockDb.teams[0].demo_for = demo ? state.user.id : null; state.teams.forEach(t => { t.demo_for = mockDb.teams[0].demo_for; });
              const up = mockDb.planned_sessions.filter(s => s.session_on > todayIso()).sort((a, b) => a.session_on.localeCompare(b.session_on));
              const acts = mockDb.session_activities.filter(i => mockDb.planned_sessions.find(s => s.id === i.session_id)?.session_on < todayIso()).slice(0, 2);
              const s = up[0]; s.published_at = '2026-12-28T00:00:00Z'; s.cancelled = false;
              if (!mockDb.session_activities.some(i => i.session_id === s.id)) acts.forEach((a, n) => mockDb.session_activities.push({ ...a, id: 'early' + n, session_id: s.id }));
              mockDb.planned_sessions.filter(x => x.session_on < todayIso()).forEach((x, n) => mockDb.feedback.push({ id: 'done' + n, session_id: x.id, team_id: x.team_id, session_activity_id: null, author_id: state.user.id, difficulty: 'moderate', objective: 'yes' }));
              goTo('home'); return s.id; }""", demo)
            page.wait_for_timeout(1200)
            expect('Home says Run it', page.get_by_role('button', name='Run it', exact=True).count() > 0, demo)
            expect('Home says Open the plan', page.get_by_role('button', name='Open the plan', exact=True).count() > 0, not demo)
            page.evaluate("id => openBuilder(mockDb.planned_sessions.find(s => s.id === id))", sid); page.wait_for_timeout(1500)
            expect('Session Builder link', page.locator('.foot a.open', has_text='Run it').count(), 1 if demo else 0)
            if demo: page.locator('.foot a.open', has_text='Run it').click()
            else: page.evaluate("id => { location.hash = hrefOf('practice', id); }", sid)
            page.wait_for_timeout(1200)
            expect('run screen', page.locator('.detail.running .run').count(), 1)
            expect('switch', page.locator('.mode-switch').count(), 2 if demo else 0)
            expect('fits', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            if demo:
                page.locator('.mode-switch button', has_text='Reflect').first.click(); page.wait_for_timeout(900)
                expect('reflect opens', page.locator('h2', has_text='Session reflection').count(), 1)
                page.locator('.card', has=page.locator('h2', has_text='Session reflection')).locator('button[aria-pressed]').first.click(); page.wait_for_timeout(900)
                expect('saves', page.evaluate("id => (window.mockWrites || []).filter(w => w[0] === 'feedback' && w[1] === 'insert' && w[2].session_id === id).length", sid), 1)
                page.evaluate("id => { mockDb.feedback.push({ id: 'ahead', session_id: id, team_id: state.teamId, session_activity_id: null, author_id: state.user.id, difficulty: 'moderate', objective: 'yes' }); state.reflBlockOpen = mockDb.planned_sessions.find(s => s.id === id).block; state.reflWho = 'team'; goTo('reflections'); }", sid); page.wait_for_timeout(1200)
                expect('Reflect screen', "Dec 30" in page.locator('body').inner_text())
            failures += [f'{width} {e}' for e in errors]; ctx.close()
    b.close()
print('\n'.join(failures) or 'Demo run: all good'); sys.exit(bool(failures))
