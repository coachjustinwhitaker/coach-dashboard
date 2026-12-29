// A stand-in for supabase-js used by tests/smoke.py. Made-up data only.
(() => {
  const opts = JSON.parse(localStorage.getItem('mock') || '{}'); // { role: 'head'|'assistant'|'none', owner: bool }
  const role = opts.role || 'head';
  const pad = n => String(n).padStart(2, '0');
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const ME = 'user-me', OTHER = 'user-other', T = 'team-1', C = 'club-1', S = 'season-1';
  const blocks = ['warmup', 'ball', 'teammates', 'defending', 'scrimmage'];
  const activities = blocks.map((b, i) => ({ id: 'act-' + i, club_id: C, team_id: null, slug: 'act-' + i, name: 'Sample ' + b, block: b, block2: null,
    kind: 'game', status: 'approved', levels: ['intro', 'dev'], minutes: 15, objective: 'Keep it and look up.', coaching_points: 'Scan early.',
    setup: '20 by 20 grid.', diagram: null, ages: [], players: '8+', equipment: 'Cones', progressions: null, retired_at: null, created_by: ME, created_at: day(-30) }));
  const sessions = [-9, -7, -2, 1, 3, 8].map((d, i) => ({ id: 'ses-' + i, season_id: S, team_id: T, session_on: day(d), block: blocks[1 + i % 3], level: 'intro',
    published_at: d < (opts.drafts ? 1 : 4) ? day(d - 3) : null, title: null, aim: null, ask: null, skills: [], cancelled: false, rule_id: null, slot: 'team', pinned: false, routine_added: false, review_until: null }));
  const items = sessions.flatMap(s => [0, 1, 2, 4].map((a, n) => ({ id: s.id + '-' + n, session_id: s.id, team_id: T, activity_id: 'act-' + a,
    status: n === 2 && s.published_at === null ? 'requested' : 'approved', owner_id: null, requested_by: OTHER, led_by: null, position: n + 1, minutes: 20, created_at: day(-10) })));
  const players = ['Avery', 'Blake', 'Casey', 'Devon', 'Emery', 'Finley', 'Harper', 'Jordan'].map((n, i) => ({ id: 'p' + i, club_id: C, home_team_id: T, first_name: n, last_name: 'Demo', jersey: i + 1, active: true }));
  const db = {
    profiles: [{ id: ME, display_name: 'Test Coach', default_team_id: null }, { id: OTHER, display_name: 'Other Coach' }],
    teams: role === 'none' ? [] : [{ id: T, club_id: C, name: 'Demo U13', age_group: 'U13', logo_path: null, motto: null, color: null, features: {} }],
    clubs: [{ id: C, name: 'Demo club' }],
    team_members: role === 'none' ? [] : [{ team_id: T, user_id: ME, role }, { team_id: T, user_id: OTHER, role: role === 'head' ? 'assistant' : 'head' }],
    club_members: [], standard_editors: opts.owner ? [{ user_id: ME }] : [],
    activities, planned_sessions: sessions, session_activities: items, players,
    seasons: [{ id: S, team_id: T, name: 'Demo season', starts_on: day(-56), ends_on: day(70), plan_mix: null }],
    schedule_rules: [1, 3].map(w => ({ id: 'r' + w, season_id: S, team_id: T, kind: 'practice', weekday: w, effective_from: day(-56), start_time: '17:30:00', end_time: '19:00:00', location: 'Demo Park', title: null })),
    season_phases: [{ id: 'ph1', season_id: S, team_id: T, name: 'Early season', starts_on: day(-28), ends_on: day(28), aim: 'Play through pressure', success: null }],
    // This week, and the week of the practice three days out (ses-4), so tests don't depend on the day they run.
    week_focus: [...new Set([0, 3].map(n => day(n - (new Date(Date.now() + n * 864e5).getDay() + 6) % 7)))].map(week_of => ({ season_id: S, team_id: T, week_of, focus: 'Find the open side', developing: null, why: 'Look up early', watch: 'Where do they look?' })),
    games: [-8, 5].map((d, i) => ({ id: 'g' + i, season_id: S, team_id: T, played_on: day(d), kickoff: '10:00:00', venue: 'home', location: null, opponent: 'Demo Rovers',
      game_type: 'league', our_score: d < 0 ? 2 : null, their_score: d < 0 ? 1 : null, cancelled: false, summary: null, keys: [], milestone: false })),
    feedback: [{ id: 'f1', session_id: 'ses-0', team_id: T, session_activity_id: null, activity_id: null, author_id: ME, difficulty: 'moderate', objective: 'yes', comment: 'Good energy.', created_at: day(-9) }],
    player_notes: [{ id: 'n1', player_id: 'p0', team_id: T, author_id: ME, session_id: null, game_id: null, kind: 'well', block: 'ball', body: 'Scanned early.', shareable: true, noted_on: day(-3) }],
    idp_checkpoints: [{ id: 'cp1', team_id: T, season_id: S, name: 'Midseason', opened_on: day(-14), due_on: day(21), closed_at: null, created_at: day(-14) }],
    idp_ratings: ['ball', 'teammates'].map((b, i) => ({ checkpoint_id: 'cp1', player_id: 'p0', team_id: T, rater_id: ME, source: 'coach', kind: 'block', block: '', area: b, level: 2 + i, note: null })),
    idp_plans: [{ checkpoint_id: 'cp1', player_id: 'p0', author_id: ME, team_id: T, going_well: 'First touch', working_on: 'Moving after the pass', status: 'approved', approved_by: ME, met: {} }],
    posts: [{ id: 'post1', team_id: T, author_id: ME, body: 'Welcome.', link: null, week_of: null, club: false, club_id: null, from_team: null, created_at: day(-1) }],
    app_feedback: [{ id: 'af1', kind: 'error', body: 'Sample crash', who: 'tester@example.com', screen: 'home', role: 'head', version: '1', device: 'phone', created_at: new Date().toISOString() }],
    app_visits: [{ user_id: OTHER, who: 'tester@example.com', day: day(-2) }, { user_id: OTHER, who: 'tester@example.com', day: day(-1) }],
    alpha_testers: [{ email: 'tester@example.com', added_at: day(-1) }],
  };
  // opts.assigned: { submitted, note } gives ses-4 to the assistant in the team.
  if (opts.assigned) Object.assign(sessions[4], { published_at: null, assigned_to: role === 'head' ? OTHER : ME,
    submitted_at: opts.assigned.submitted ? new Date().toISOString() : null, return_note: opts.assigned.note || null });
  if (opts.assigned) items.filter(i => i.session_id === 'ses-4').forEach((i, n) => { i.status = n === 2 ? 'requested' : 'approved'; i.requested_by = n === 2 ? OTHER : null; });
  window.mockDb = db;
  const table = name => db[name] ||= [];
  const one = (name, key, val) => table(name).find(r => r[key] === val) || null;
  const embed = (name, row, cols) => {
    const out = { ...row };
    for (const [, rel] of String(cols || '').matchAll(/(\w+)\(/g)) {
      if (rel === 'activities') out[rel] = one('activities', 'id', row.activity_id);
      else if (rel === 'profiles') out[rel] = one('profiles', 'id', row.user_id || row.author_id);
      else if (rel === 'planned_sessions') out[rel] = one('planned_sessions', 'id', row.session_id);
      else if (rel === 'teams') out[rel] = one('teams', 'id', row.team_id);
      else if (rel === 'post_comments' || rel === 'post_reactions') out[rel] = table(rel).filter(r => r.post_id === row.id);
      else if (rel === 'progression_steps') out[rel] = table(rel).filter(r => r.progression_id === row.id);
      else if (rel === 'player_contacts') out[rel] = table(rel).filter(r => r.player_id === row.id);
    }
    return out;
  };
  const query = name => {
    const filters = [], orders = [];
    let cols = '*', single = false, limit = 0, write = null;
    const filtered = {};
    const api = new Proxy({}, { get: (_, k) => {
      if (k === 'then') return (ok, bad) => {
        if (write) { // Writes are recorded, not applied: the tests check what the app asked the database to do.
          (window.mockWrites ||= []).push([name, write[0], write[1], filtered]);
          if (name === 'activity_drafts') { // applied for real, so the tests can come back to a draft
            if (window.mockOffline) return Promise.resolve({ data: null, error: { message: 'offline' } }).then(ok, bad);
            if (write[0] === 'delete') db[name] = table(name).filter(r => !filters.every(f => f(r)));
            if (write[0] === 'upsert') { const row = { ...write[1], user_id: ME }; db[name] = [...table(name).filter(r => r.id !== row.id), row]; }
          }
          if (name === 'check_ins') { // applied for real, so the tests can share, change and take back
            const hit = r => filters.every(f => f(r));
            if (write[0] === 'insert') table(name).push({ author_id: ME, ...write[1] });
            if (write[0] === 'delete') db[name] = table(name).filter(r => !hit(r));
            if (write[0] === 'update') { const rows = table(name).filter(hit); rows.forEach(r => Object.assign(r, write[1])); return Promise.resolve({ data: rows, error: null }).then(ok, bad); }
          }
          if (/^(games|game_notes|journal_entries|game_reports|game_plans|game_plan_comments)$/.test(name) && window.mockApplyGames || name === 'feedback' && window.mockApplyFeedback) { // a game's score and reflection, applied for real
            if (window.mockOffline) return Promise.resolve({ data: null, error: { message: 'offline' } }).then(ok, bad);
            const hit = r => filters.every(f => f(r));
            if (write[0] === 'upsert') { const row = table(name).find(r => r.game_id === write[1].game_id && r.author_id === ME); if (row) Object.assign(row, write[1]); else table(name).push({ author_id: ME, moments: [], themes: [], counts: {}, ...write[1] }); }
            if (write[0] === 'insert') table(name).push({ id: name + '-' + table(name).length, author_id: ME, created_at: '2027-01-09', ...write[1] });
            if (write[0] === 'delete') db[name] = table(name).filter(r => !hit(r));
            if (write[0] === 'update') table(name).filter(hit).forEach(r => Object.assign(r, write[1]));
          }
          const made = write[0] === 'insert' ? [].concat(write[1]).map((r, n) => ({ id: 'new-' + n, ...r })) : [];
          return Promise.resolve({ data: single ? made[0] || null : made, error: null }).then(ok, bad);
        }
        let rows = table(name).filter(r => filters.every(f => f(r)));
        for (const [c, asc] of orders.slice().reverse()) rows = rows.slice().sort((a, b) => String(a[c] ?? '').localeCompare(String(b[c] ?? '')) * (asc ? 1 : -1));
        if (limit) rows = rows.slice(0, limit);
        rows = rows.map(r => embed(name, r, cols));
        return Promise.resolve({ data: single ? rows[0] || null : rows, error: null }).then(ok, bad);
      };
      return (...a) => {
        if (k === 'eq' || k === 'in') filtered[a[0]] = a[1];
        if (k === 'select') cols = a[0] || '*';
        else if (k === 'eq') filters.push(r => r[a[0]] === undefined || r[a[0]] === a[1]);
        else if (k === 'neq') filters.push(r => r[a[0]] !== a[1]);
        else if (k === 'in') filters.push(r => a[1].includes(r[a[0]]));
        else if (k === 'is') filters.push(r => (r[a[0]] ?? null) === a[1]);
        else if (k === 'gt') filters.push(r => r[a[0]] > a[1]);
        else if (k === 'gte') filters.push(r => r[a[0]] >= a[1]);
        else if (k === 'lte') filters.push(r => r[a[0]] <= a[1]);
        else if (k === 'order') orders.push([a[0], a[1]?.ascending !== false]);
        else if (k === 'limit') limit = a[0];
        else if (k === 'single' || k === 'maybeSingle') single = true;
        else if (['insert', 'update', 'upsert', 'delete'].includes(k)) write = [k, a[0]];
        return api;
      };
    } });
    return api;
  };
  const session = opts.signedOut ? null : { user: { id: ME, email: 'coach@example.com' } };
  window.supabase = { createClient: () => ({
    from: query,
    rpc: async (fn, args) => ({ ...(/^(assigned_words|submit_practice|essentials_shift)$/.test(fn) && void (window.mockWrites ||= []).push(['rpc', fn, args, {}])), data: fn === 'club_docs' ? opts.doc ? [{ id: OTHER, display_name: 'Pat Demo' }] : [] : fn === 'shared_library_id' ? C : fn === 'linked_practice' ? null : fn === 'can_create_demo' ? role === 'none' : fn === 'all_clubs' ? db.clubs : fn.startsWith('publish') ? null : [], error: null }),
    auth: { onAuthStateChange: cb => { setTimeout(() => cb('INITIAL_SESSION', session), 0); return { data: {} }; },
      signInWithOtp: async () => ({ error: null }), signOut: async () => ({ error: null }), getSession: async () => ({ data: { session } }) },
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }), createSignedUrls: async () => ({ data: [] }),
      upload: async (path, blob) => { (window.mockUploads ||= []).push([path, blob.type, blob.size]); return { error: null }; }, remove: async () => ({ error: null }), list: async () => ({ data: [] }) }) },
  }) };
})();
