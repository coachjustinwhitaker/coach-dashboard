'use strict';
// Reflections: what the staff said about the season's practices, added up by block. Flags activities that keep
// coming back No or Too difficult, activities that work, and blocks that look ready to move up a level.
// Levels only move when the head coach taps to move them.

const LEVEL_ORDER = ['intro', 'dev', 'app'];

async function reflectionsView() {
  const title = h('h1', {}, 'Reflections');
  const seasons = await q(db.from('seasons').select('id,name,starts_on,ends_on').eq('team_id', state.teamId).order('starts_on', { ascending: false }));
  if (!seasons.length) return [title, h('p', { class: 'muted' }, 'Set up a season first.')];
  const season = defaultSeason(seasons);
  const today = todayIso();
  const [sessions, fb, items] = await Promise.all([
    q(db.from('planned_sessions').select('*').eq('season_id', season.id).order('session_on')),
    q(db.from('feedback').select('*').eq('team_id', state.teamId)),
    q(db.from('session_activities').select('id,session_id,activity_id,status,activities(id,name,block,block2)').eq('team_id', state.teamId).eq('status', 'approved'))]);
  const names = await coachNames();
  const who = id => id === state.user.id ? 'You' : names.get(id) || 'Coach';
  const ran = sessions.filter(s => !s.cancelled && s.session_on <= today && isBlock(s.block)).sort((a, b) => a.session_on.localeCompare(b.session_on));
  const ranIds = new Set(ran.map(s => s.id));
  const mineOnly = state.reflWho === 'mine';
  const said = fb.filter(f => ranIds.has(f.session_id) && (!mineOnly || f.author_id === state.user.id));
  const ofSession = s => said.filter(f => f.session_id === s.id && !f.session_activity_id);
  const count = (rows, col) => rows.reduce((m, f) => (f[col] ? m.set(f[col], (m.get(f[col]) || 0) + 1) : m), new Map());
  const tally = (rows, col, labels) => [...count(rows, col)].sort((a, b) => b[1] - a[1]).map(([k, n]) => labels[k] + (n > 1 ? ' ' + n : '')).join(' · ');
  const most = (rows, col) => [...count(rows, col)].sort((a, b) => b[1] - a[1])[0]?.[0];

  const picker = seasons.length > 1 && pick('Season', 'season', seasonChoices(seasons), season.id);
  if (picker) picker.addEventListener('change', e => { state.seasonId = e.target.value; render(); });
  const blocks = Object.keys(BLOCKS).filter(b => isBlock(b) && ran.some(s => s.block === b));
  const filter = 'all';

  // Ready to move up: the last three practices of the block at its current level came back mostly Yes,
  // and nobody called them Too difficult. A suggestion only; the head coach decides.
  const nudge = b => {
    const upcoming = sessions.filter(s => !s.cancelled && s.block === b && s.session_on > today);
    const level = upcoming[0]?.level || ran.filter(s => s.block === b).pop()?.level;
    const next = LEVEL_ORDER[LEVEL_ORDER.indexOf(level) + 1];
    if (!next || !upcoming.length) return null;
    const last = ran.filter(s => s.block === b && s.level === level).slice(-3);
    if (last.length < 3) return null;
    const rows = last.flatMap(ofSession);
    const ok = last.every(s => { const r = ofSession(s); return r.length && most(r, 'objective') === 'yes' && !r.some(f => f.difficulty === 'hard'); });
    if (!ok || !rows.length) return null;
    return h('div', { class: 'card callout level-nudge' },
      h('p', {}, h('strong', {}, blockShort(b) + ' looks ready for ' + LEVELS[next] + '. '),
        'The last three ' + blockShort(b) + ' practices at ' + LEVELS[level] + ' came back mostly Yes, and no one called them too difficult.'),
      isHead() ? h('div', { class: 'row' },
        h('button', { type: 'button', class: 'primary', onclick: () => {
          if (!confirm('Move ' + BLOCKS[b] + ' to ' + LEVELS[next] + '? It changes this block\'s ' + upcoming.length + ' upcoming practices.')) return;
          keepPlace(() => q(db.from('planned_sessions').update({ level: next }).eq('season_id', season.id).eq('block', b).gt('session_on', today)),
            BLOCKS[b] + ' moved to ' + LEVELS[next] + '.');
        } }, 'Move ' + blockShort(b) + ' to ' + LEVELS[next]),
        h('span', { class: 'muted' }, 'Or keep it where it is. Nothing changes until you tap.'))
        : h('p', { class: 'muted' }, 'The head coach decides when a block moves up.'));
  };

  // Pictures of the answers: two thin stacked bars (achieved, how hard) and a dot per practice.
  const COLORS = { yes: 'ok', partly: 'mid', no: 'bad', easy: 'easy', moderate: 'mod', hard: 'bad' };
  const bar = (rows, col, labels) => {
    const m = count(rows, col), total = [...m.values()].reduce((a, b) => a + b, 0);
    if (!total) return null;
    // Widths set through the style object: the page's security rules block inline style attributes.
    return h('div', { class: 'refl-bar', title: tally(rows, col, labels) }, Object.keys(labels).filter(k => m.get(k)).map(k => {
      const sp = h('span', { class: 'seg-' + COLORS[k] }, m.get(k) / total >= 0.2 ? labels[k] + ' ' + m.get(k) : '');
      sp.style.flex = String(m.get(k));
      return sp;
    }));
  };
  const bars = rows => h('div', { class: 'refl-bars' }, bar(rows, 'objective', REACHED), bar(rows, 'difficulty', DIFFICULTY));
  const dot = s => { const r = ofSession(s), m = most(r, 'objective'), hard = r.some(f => f.difficulty === 'hard');
    return h('span', { class: 'refl-dot ' + (m ? 'd-' + COLORS[m] : 'd-none') + (hard ? ' d-hard' : ''),
      title: shortDate(s.session_on) + ' · ' + (r.length ? tally(r, 'objective', REACHED) + ' · ' + tally(r, 'difficulty', DIFFICULTY) : 'no reflections') }); };

  // Activities across the season: what keeps not working, and what works.
  const actRows = new Map();
  for (const f of said.filter(f => f.session_activity_id)) {
    const it = items.find(i => i.id === f.session_activity_id);
    if (!it?.activities) continue;
    if (filter !== 'all' && it.activities.block !== filter && it.activities.block2 !== filter) continue;
    const e = actRows.get(it.activity_id) || { a: it.activities, rows: [], runs: new Set() };
    e.rows.push(f); e.runs.add(it.session_id); actRows.set(it.activity_id, e);
  }
  const all = [...actRows.values()];
  const n = (e, col, v) => e.rows.filter(f => f[col] === v).length;
  // Two separate reflections, not one coach's No plus Too difficult.
  const rework = all.filter(e => e.rows.filter(f => f.objective === 'no' || f.difficulty === 'hard').length >= 2);
  const tooEasy = all.filter(e => !rework.includes(e) && n(e, 'difficulty', 'easy') >= 2);
  const works = all.filter(e => !rework.includes(e) && !tooEasy.includes(e) && n(e, 'objective', 'yes') >= 2 && !n(e, 'difficulty', 'hard'));
  const actLine = e => {
    const notes = e.rows.filter(f => f.comment);
    return h('div', { class: 'refl-act' },
      h('div', { class: 'refl-act-head' },
        h('button', { type: 'button', class: 'link', onclick: () => { state.search = e.a.name; state.open.add('act-' + e.a.id); goTo('library'); } }, h('strong', {}, e.a.name)),
        h('span', { class: 'muted' }, 'run ' + e.runs.size + (e.runs.size === 1 ? ' time' : ' times'))),
      bars(e.rows),
      notes.length > 0 && fold('refl-act-' + e.a.id, { class: 'plus' }, 'See more (' + notes.length + (notes.length === 1 ? ' comment)' : ' comments)'),
        notes.map(f => h('div', { class: 'refl-note' }, '“' + f.comment + '” ', h('span', { class: 'muted' }, who(f.author_id))))));
  };
  const actTab = state.reflActTab || (rework.length ? 'rework' : tooEasy.length ? 'easy' : 'works');
  const ACT = { rework: ['Not landing', rework, 'Marked No or Too difficult more than once. Rework it, swap it, or try it at a lower level.'],
    easy: ['Too easy', tooEasy, 'Try its harder version, or the next step.'], works: ['Working', works, 'Mostly Yes, never too difficult. Worth using again.'] };
  const flags = (rework.length || tooEasy.length || works.length) && h('div', { class: 'card' },
    h('h2', {}, 'Activities'),
    h('div', { class: 'refl-counts' }, Object.entries(ACT).map(([k, [label, list]]) => h('button', { type: 'button', class: 'refl-count c-' + k,
      'aria-pressed': String(actTab === k), onclick: () => { state.reflActTab = k; render(); } }, h('strong', {}, String(list.length)), h('span', {}, label)))),
    h('p', { class: 'muted' }, ACT[actTab][2]),
    ACT[actTab][1].length ? ACT[actTab][1].map(actLine) : h('p', { class: 'muted' }, 'None right now.'));

  // Each block: its practices, newest first, with the staff's answers side by side and their notes.
  const practiceRow = s => {
    const rows = ofSession(s);
    const notes = rows.flatMap(f => [['Went well', f.went_well], ['Needs work', f.needs_work], ['', f.comment]].filter(([, v]) => v).map(([k, v]) => [f.author_id, k, v]));
    const line = rows.length ? [tally(rows, 'objective', REACHED), tally(rows, 'difficulty', DIFFICULTY)].filter(Boolean).join(' | ') : 'No reflections yet';
    return fold('refl-' + s.id, { class: 'plus refl-practice' },
      h('span', { class: 'refl-head' }, h('strong', {}, shortDate(s.session_on) + (s.title ? ' · ' + s.title : '')),
        h('span', { class: 'muted block' }, LEVELS[s.level] + ' · ' + line)),
      rows.map(f => h('div', { class: 'muted' }, who(f.author_id) + ': ' + [f.objective && REACHED[f.objective], f.difficulty && DIFFICULTY[f.difficulty]].filter(Boolean).join(' · '))),
      notes.map(([a, k, v]) => h('div', { class: 'refl-note' }, k && h('span', { class: 'muted' }, k + ': '), v, h('span', { class: 'muted' }, ' · ' + who(a)))),
      h('button', { type: 'button', class: 'link', onclick: () => { state.practiceMode[s.id] = 'reflect'; location.hash = hrefOf('practice', s.id); } }, 'Open this practice'));
  };
  const blockRow = b => {
    const list = ran.filter(s => s.block === b);
    const rows = list.flatMap(ofSession);
    const open = state.reflBlockOpen === b;
    const level = (sessions.find(s => !s.cancelled && s.block === b && s.session_on > today) || list[list.length - 1])?.level;
    return h('div', { class: 'refl-block bk-' + b + (open ? ' open' : '') },
      h('button', { type: 'button', class: 'refl-row', 'aria-expanded': String(open), onclick: () => { state.reflBlockOpen = open ? null : b; render(); } },
        h('span', { class: 'refl-name' }, h('strong', {}, BLOCKS[b]), h('span', { class: 'muted' }, LEVELS[level] || '')),
        h('span', { class: 'refl-dots', 'aria-label': 'Practices, oldest to newest' }, list.slice(-8).map(dot)),
        h('span', { class: 'refl-more' }, open ? 'Less' : 'See more')),
      bars(rows),
      open && h('div', { class: 'refl-detail' }, [...list].reverse().slice(0, 8).map(practiceRow),
        list.length > 8 && h('p', { class: 'muted' }, 'Showing the last 8.')));
  };

  const shown = filter === 'all' ? blocks : [filter];
  const answered = ran.filter(s => ofSession(s).length).length;
  const legend = h('div', { class: 'refl-legend muted' }, h('span', { class: 'refl-dot d-ok' }), 'Yes ', h('span', { class: 'refl-dot d-mid' }), 'Partly ',
    h('span', { class: 'refl-dot d-bad' }), 'No ', h('span', { class: 'refl-dot d-none' }), 'No reflection · a ring means ' + (mineOnly ? 'you' : 'someone') + ' said too difficult');
  const whoSwitch = h('div', { class: 'mode-switch', role: 'group', 'aria-label': 'Whose reflections' }, [['team', 'Team'], ['mine', 'Mine']].map(([k, label]) =>
    h('button', { type: 'button', 'aria-pressed': String((state.reflWho || 'team') === k), onclick: () => { state.reflWho = k; render(); } }, label)));
  // Mine: a coaching journal. Your written reflections, newest first, with the practice and block on each.
  const journal = mineOnly && (() => {
    const entries = said.filter(f => f.went_well || f.needs_work || f.comment)
      .map(f => ({ f, s: ran.find(x => x.id === f.session_id), i: items.find(i => i.id === f.session_activity_id) }))
      .sort((a, b) => b.s.session_on.localeCompare(a.s.session_on));
    return h('div', { class: 'card journal' }, h('h2', {}, 'My coaching journal'),
      entries.length ? entries.slice(0, state.journalAll ? 999 : 10).map(({ f, s, i }) => h('div', { class: 'journal-entry bk-' + s.block },
        h('div', { class: 'journal-head' }, h('strong', {}, shortDate(s.session_on)), h('span', { class: 'muted' }, ' · ' + BLOCKS[s.block] + (i?.activities ? ' · ' + i.activities.name : ' · whole practice'))),
        f.went_well && h('p', {}, h('span', { class: 'muted' }, 'Went well: '), f.went_well),
        f.needs_work && h('p', {}, h('span', { class: 'muted' }, 'Needs work: '), f.needs_work),
        f.comment && h('p', {}, f.comment)))
        : h('p', { class: 'muted' }, 'Nothing written yet. Use Write more on a practice\'s Reflect page; it all collects here.'),
      entries.length > 10 && !state.journalAll && h('button', { type: 'button', class: 'link', onclick: () => { state.journalAll = true; render(); } }, 'See all ' + entries.length));
  })();
  const myCount = ran.filter(s => said.some(f => f.session_id === s.id && !f.session_activity_id)).length;
  return [title, whoSwitch,
    h('p', { class: 'muted' }, !ran.length ? 'No practices run yet this season.' : mineOnly ? 'You reflected on ' + myCount + ' of ' + ran.length + ' practices this season.'
      : answered + ' of ' + ran.length + ' practices this season have a reflection.'),
    picker && h('div', { class: 'toolbar' }, picker),
    !mineOnly && shown.map(nudge),
    journal,
    blocks.length > 0 && h('div', { class: 'card' }, h('h2', {}, mineOnly ? 'My answers by block' : 'By block'), legend, blocks.map(blockRow)),
    flags];
}
