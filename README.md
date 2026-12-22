# coach-dashboard

Coaching dashboard: logins, teams, roles, roster, season setup.

- Static site (GitHub Pages). Data and logins live in Supabase with row-level security.
- `config.js` points at the **test** project. Made-up players only.
- Never commit the Supabase secret key, a database password or a real roster.
- Colors and fonts: `theme.css`. Database: `supabase/migrations/`.

## Starter activities
`starter-activities.json` and `diagrams/` are a one-time copy from the coach-craft library. The first DOC sign-in loads them into that club's library.

## Tests and the tester site

- `python3 tests/smoke.py` opens every screen (head, assistant, owner; phone and desktop) with a mocked database. Needs Python Playwright.
- `tools/release_alpha.sh` copies the app to `alpha/`, the tester site, only if the tests pass. Database changes must keep working with that older copy.
