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
  const said = fb.filter(f => ranIds.has(f.session_id));
  const ofSession = s => said.filter(f => f.session_id === s.id && !f.session_activity_id);
  const count = (rows, col) => rows.reduce((m, f) => (f[col] ? m.set(f[col], (m.get(f[col]) || 0) + 1) : m), new Map());
  const tally = (rows, col, labels) => [...count(rows, col)].sort((a, b) => b[1] - a[1]).map(([k, n]) => labels[k] + (n > 1 ? ' ' + n : '')).join(' · ');
  const most = (rows, col) => [...count(rows, col)].sort((a, b) => b[1] - a[1])[0]?.[0];

  const picker = seasons.length > 1 && pick('Season', 'season', seasonChoices(seasons), season.id);
  if (picker) picker.addEventListener('change', e => { state.seasonId = e.target.value; render(); });
  const blocks = Object.keys(BLOCKS).filter(b => isBlock(b) && ran.some(s => s.block === b));
  const filter = state.reflectBlock && blocks.includes(state.reflectBlock) ? state.reflectBlock : 'all';
  const chips = blocks.length > 1 && h('div', { class: 'chips lib-filters', role: 'group', 'aria-label': 'Block' },
    [['all', 'All blocks'], ...blocks.map(b => [b, blockShort(b)])].map(([k, label]) => h('button', { type: 'button', class: 'chip',
      'aria-pressed': String(filter === k), onclick: () => { state.reflectBlock = k; render(); } }, label)));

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
  const rework = all.filter(e => n(e, 'objective', 'no') + n(e, 'difficulty', 'hard') >= 2);
  const tooEasy = all.filter(e => !rework.includes(e) && n(e, 'difficulty', 'easy') >= 2);
  const works = all.filter(e => !rework.includes(e) && !tooEasy.includes(e) && n(e, 'objective', 'yes') >= 2 && !n(e, 'difficulty', 'hard'));
  const actLine = (e, why) => h('div', { class: 'refl-act' },
    h('button', { type: 'button', class: 'link', onclick: () => { state.search = e.a.name; state.open.add('act-' + e.a.id); goTo('library'); } }, h('strong', {}, e.a.name)),
    h('span', { class: 'muted' }, ' · ' + why + ' · run ' + e.runs.size + (e.runs.size === 1 ? ' time' : ' times')),
    e.rows.filter(f => f.comment).slice(-2).map(f => h('div', { class: 'refl-note' }, '“' + f.comment + '” ', h('span', { class: 'muted' }, who(f.author_id)))));
  const flags = (rework.length || tooEasy.length || works.length) && h('div', { class: 'card' },
    h('h2', {}, 'Activities'),
    rework.length > 0 && [h('div', { class: 'label' }, 'Not landing'), h('p', { class: 'muted' }, 'Marked No or Too difficult more than once. Rework it, swap it, or try it at a lower level.'),
      rework.map(e => actLine(e, tally(e.rows, 'objective', REACHED) + ' · ' + tally(e.rows, 'difficulty', DIFFICULTY)))],
    tooEasy.length > 0 && [h('div', { class: 'label' }, 'Too easy'), h('p', { class: 'muted' }, 'Try its harder version, or the next step.'),
      tooEasy.map(e => actLine(e, tally(e.rows, 'difficulty', DIFFICULTY)))],
    works.length > 0 && [h('div', { class: 'label' }, 'Working'), h('p', { class: 'muted' }, 'Mostly Yes, never too difficult. Worth using again.'),
      works.map(e => actLine(e, tally(e.rows, 'objective', REACHED) + ' · ' + tally(e.rows, 'difficulty', DIFFICULTY)))]);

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
  const blockCard = b => {
    const list = ran.filter(s => s.block === b).reverse();
    const rows = list.flatMap(ofSession);
    return h('div', { class: 'card refl-block bk-' + b },
      h('h2', {}, BLOCKS[b]),
      h('p', { class: 'muted' }, list.length + (list.length === 1 ? ' practice' : ' practices') + ' so far' + (rows.length ? ' · overall: ' + tally(rows, 'objective', REACHED) : '')),
      list.slice(0, 6).map(practiceRow),
      list.length > 6 && h('p', { class: 'muted' }, 'Showing the last 6.'));
  };

  const shown = filter === 'all' ? blocks : [filter];
  const answered = ran.filter(s => ofSession(s).length).length;
  return [title, h('p', { class: 'muted' }, ran.length ? answered + ' of ' + ran.length + ' practices this season have a reflection.' : 'No practices run yet this season.'),
    h('div', { class: 'toolbar' }, picker), chips,
    shown.map(nudge), flags, shown.map(blockCard)];
}
