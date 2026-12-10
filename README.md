# coach-dashboard

Coaching dashboard: logins, teams, roles, roster, season setup.

- Static site (GitHub Pages). Data and logins live in Supabase with row-level security.
- `config.js` points at the **test** project. Made-up players only.
- Never commit the Supabase secret key, a database password or a real roster.
- Colors and fonts: `theme.css`. Database: `supabase/migrations/`.
