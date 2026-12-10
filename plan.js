'use strict';
const todayIso = () => { const now = new Date(); return new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const shortDate = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

async function planView() {
  const seasons = await q(db.from('seasons').select('id,name,starts_on,ends_on,plan_mix').eq('team_id', state.teamId).order('starts_on', { ascending: false }));
  const title = h('h1', {}, 'Plan');
  if (!seasons.length) return [title, h('p', { class: 'muted' }, 'Set up a season first.')];
  const season = seasons.find(s => s.id === state.seasonId) || seasons[0];
  const ids = { season_id: season.id, team_id: state.teamId };
  const rules = await q(db.from('schedule_rules').select('*').eq('season_id', season.id));
  const breaks = await q(db.from('season_breaks').select('*').eq('season_id', season.id));
  const sessions = await q(db.from('planned_sessions').select('*').eq('season_id', season.id).order('session_on'));
  const focus = await q(db.from('week_focus').select('*').eq('season_id', season.id));
  const mix = season.plan_mix || DEFAULT_MIX;
  const today = todayIso();
  const picker = seasons.length > 1 && pick('Season', 'season', seasons.map(s => [s.id, s.name]), season.id);
  if (picker) picker.addEventListener('change', e => { state.seasonId = e.target.value; render(); });

  const build = async v => {
    const newMix = Object.fromEntries(Object.keys(DEFAULT_MIX).map(k => [k, Number(v[k]) || 0]));
    if (!Object.values(newMix).some(Boolean)) throw new Error('Give at least one block a number.');
    const end = season.ends_on || isoDay(dayNum(mondayOf(season.starts_on)) + Number(v.weeks) * 7 - 1);
    const dates = practiceDates(season.starts_on, end, rules, breaks);
    if (!dates.length) throw new Error('No practice days found. Add them under Season first.');
    const blocks = spiral(dates, newMix, v.ballFirst === 'on');
    // Past sessions stay as they were. Each block keeps the level you moved it to.
    const levelOf = b => sessions.find(s => s.block === b && s.session_on >= today)?.level || 'intro';
    const rows = dates.map((d, i) => ({ ...ids, session_on: d, block: blocks[i], level: levelOf(blocks[i]) })).filter(r => r.session_on >= today);
    await q(db.from('seasons').update({ plan_mix: newMix }).eq('id', season.id));
    if (rows.length) await q(db.from('planned_sessions').upsert(rows, { onConflict: 'season_id,session_on' }));
    const keep = new Set(rows.map(r => r.session_on));
    const stale = sessions.filter(s => s.session_on >= today && !keep.has(s.session_on)).map(s => s.id);
    if (stale.length) await q(db.from('planned_sessions').delete().in('id', stale));
  };

  const buildForm = () => h('form', { onsubmit: e => {
      if (sessions.length && !confirm('Rebuild? This replaces upcoming sessions, including your edits to them.')) { e.preventDefault(); return; }
      onSubmit(build, 'Plan built.')(e);
    } },
    h('p', { class: 'muted' }, 'Share of sessions per block. These are proportions, scaled to however many practices you have.'),
    h('div', { class: 'grid' }, Object.keys(DEFAULT_MIX).map(k => field(BLOCKS[k], { name: k, type: 'number', min: 0, max: 99, value: mix[k] ?? 0 }))),
    !season.ends_on && h('div', { class: 'grid' }, field('Weeks to plan (no last day set)', { name: 'weeks', type: 'number', min: 1, max: 52, value: 16, required: true })),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'ballFirst', checked: true }), 'Open the first 2 weeks with Me & the Ball'),
    h('button', { class: 'primary' }, sessions.length ? 'Rebuild plan' : 'Build plan'));

  const upcoming = sessions.filter(s => s.session_on >= today);
  const levelCard = upcoming.length > 0 && h('details', { class: 'card', open: state.levelsOpen, ontoggle: e => { state.levelsOpen = e.target.open; } }, h('summary', {}, 'Block levels: Introduction, Development, Application'),
    h('p', { class: 'muted' }, 'Move a block up when the team is ready. It changes that block’s upcoming sessions.'),
    h('div', { class: 'grid' }, Object.keys(BLOCKS).filter(k => k !== 'flex' && upcoming.some(s => s.block === k)).map(k => {
      const box = pick(BLOCKS[k], k, Object.entries(LEVELS), upcoming.find(s => s.block === k).level);
      if (!isHead()) box.querySelector('select').disabled = true;
      box.addEventListener('change', e => act(() => q(db.from('planned_sessions').update({ level: e.target.value })
        .eq('season_id', season.id).eq('block', k).gte('session_on', today))));
      return box;
    })));

  const sessionRow = s => h('div', { class: 'row' },
    h('div', { class: 'grow' }, h('strong', {}, shortDate(s.session_on)), ' ' + BLOCKS[s.block],
      s.block !== 'flex' && h('div', { class: 'muted' }, LEVELS[s.level])),
    isHead() && h('button', { class: 'link', onclick: e => e.target.closest('.row').replaceWith(
      h('form', { class: 'add row', onsubmit: onSubmit(v => q(db.from('planned_sessions').update({ block: v.block, level: v.level }).eq('id', s.id)), 'Saved.') },
        h('strong', {}, shortDate(s.session_on)),
        pick('Block', 'block', Object.entries(BLOCKS), s.block),
        pick('Level', 'level', Object.entries(LEVELS), s.level),
        h('button', { class: 'primary' }, 'Save'),
        h('button', { type: 'button', class: 'link', onclick: () => act(async () => {}) }, 'Cancel'))) }, 'Edit'));

  const weeks = [...new Set(sessions.map(s => mondayOf(s.session_on)))];
  const weekCard = (week, i) => {
    const text = focus.find(f => f.week_of === week)?.focus || '';
    const editFocus = () => h('form', { class: 'add', onsubmit: onSubmit(async v => {
        const span = weeks.slice(i, i + (Number(v.span) || 1));
        const value = v.focus.trim();
        if (value) await q(db.from('week_focus').upsert(span.map(w => ({ ...ids, week_of: w, focus: value })), { onConflict: 'season_id,week_of' }));
        else await q(db.from('week_focus').delete().eq('season_id', season.id).in('week_of', span));
      }, 'Saved.') },
      field('Key focus', { name: 'focus', value: text }),
      field('For how many weeks', { name: 'span', type: 'number', min: 1, max: 12, value: 1 }),
      h('button', { class: 'primary' }, 'Save'),
      h('button', { type: 'button', class: 'link', onclick: () => act(async () => {}) }, 'Cancel'));
    return h('div', { class: 'card' },
      h('h2', {}, 'Week ' + (i + 1) + ', ' + fmt(week)),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('span', { class: 'muted' }, 'Focus: '), text || 'not set'),
        isHead() && h('button', { class: 'link', onclick: e => e.target.closest('.row').replaceWith(editFocus()) }, text ? 'Change' : 'Add focus')),
      sessions.filter(s => mondayOf(s.session_on) === week).map(sessionRow));
  };

  const past = weeks.filter(w => dayNum(w) + 7 <= dayNum(today));
  return [title, picker,
    sessions.length === 0 && h('div', { class: 'card' }, h('h2', {}, 'Build the season'),
      isHead() ? buildForm() : h('p', { class: 'muted' }, 'No plan yet.')),
    levelCard,
    weeks.map((w, i) => past.includes(w) ? null : weekCard(w, i)),
    past.length > 0 && h('details', { class: 'card' }, h('summary', {}, 'Past weeks'), past.map(w => weekCard(w, weeks.indexOf(w)))),
    sessions.length > 0 && isHead() && h('details', { class: 'card' }, h('summary', {}, 'Change the mix or rebuild'), buildForm())];
}
