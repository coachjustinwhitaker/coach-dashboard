#!/usr/bin/env python3
"""A U12 team plans with four blocks a U10 team with three and a U8 team with two and a U6 team with one: no finishing (B5) in the planner, the pickers or a built season.
Run: python3 tests/u12.py [folder]"""
import pathlib, sys
from playwright.sync_api import sync_playwright
from harness import opener

ROOT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent).resolve()
failures = []
open_app = opener(ROOT, failures)

def expect(label, got, want):
    if got != want:
        failures.append(f'{label}: {got!r}, expected {want!r}')

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx, page, errors = open_app(browser, 390, {'role': 'head'})
    for age, five in (('U12', False), ('U11', False), ('U10', False), ('U9', False), ('U8', False), ('U7', False), ('U6', False), ('U13', True)):
        r = page.evaluate('''age => {
            const dates = Array.from({ length: 32 }, (_, i) => isoDay(dayNum('2027-01-04') + i * 3));
            const plan = spiral(dates, ageMix(age, DEFAULT_MIX), true);
            return { moment: plan.includes('moment'), empty: plan.filter(b => !b).length, types: practiceTypes(age).map(t => t[0]),
              kept: practiceTypes(age, 'moment').map(t => t[0]).includes('moment') };
        }''', age)
        expect(age + ' built season has B5', r['moment'], five)
        expect(age + ' practices left without a block', r['empty'], 0)
        expect(age + ' picker offers B5', 'moment' in r['types'], five)
        expect(age + ' a practice already on B5 keeps it listed', r['kept'], True)
        # The planner form itself.
        rows = page.evaluate('''async age => { state.teams[0].age_group = age; mockDb.teams[0].age_group = age;
            const p = await planTools(mockDb.seasons[0], mockDb.schedule_rules, [], false, true);
            const box = document.createElement('div'); box.append(...[p.tools].flat().filter(Boolean));
            return [...box.querySelectorAll('.em-row')].map(r => r.getAttribute('aria-label')); }''', age)
        expect(age + ' planner rows', len(rows), 5 if five else 3 if age in ('U9', 'U10') else 2 if age in ('U7', 'U8') else 1 if age == 'U6' else 4)
    failures += errors
    browser.close()

print(f'U12 planning checked in {ROOT.name}')
for f in failures:
    print('FAIL', f)
sys.exit(1 if failures else 0)
