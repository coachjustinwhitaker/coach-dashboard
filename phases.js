'use strict';
// A season's phases, with what each week in them is working on.

// Starting words come from the written season plan. A team can change all of them.
const PHASES = [
  ['Preseason', 'Set the baseline', 'Players are comfortable receiving under light pressure, understand basic team mechanics and defensive shape, and show early decision-making rather than hesitation.'],
  ['Early season', 'Apply under real pressure', 'Decisions holding up at game speed, transitions triggering without prompting, and finishing chances beginning to convert more consistently.'],
  ['Peak season', 'Perform at the highest level', 'Composure in finishing moments, informed choices late in games, communication and ownership without prompting.']];
const phaseOf = (phases, week) => phases.find(p => week >= mondayOf(p.starts_on) && week <= p.ends_on);
const shortDay = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

function phaseCard({ season, sessions, phases, focus, standards, res, open }) {
  const ids = { season_id: season.id, team_id: state.teamId };
  const weeks = [...new Set(sessions.map(s => mondayOf(s.session_on)))];

  // Split the weeks into thirds. Every date can be changed afterwards.
  const addThree = () => keepPlace(() => {
    const size = Math.floor(weeks.length / 3);
    const extra = weeks.length % 3;
    let at = 0;
    return q(db.from('season_phases').insert(PHASES.map(([name, aim, success], i) => {
      const mine = weeks.slice(at, at += size + (i < extra ? 1 : 0));
      return { ...ids, name, aim, success, starts_on: mine[0], ends_on: isoDay(dayNum(mine[mine.length - 1]) + 6) };
    })));
  }, 'Phases added.');

  const form = (p = {}) => h('form', { class: 'add', onsubmit: onSubmit(async v => {
      if (v.to < v.from) throw new Error('Last day needs to be on or after the first day.');
      const rec = { name: v.name.trim(), starts_on: v.from, ends_on: v.to, aim: v.aim.trim() || null, success: v.success.trim() || null };
      await q(p.id ? db.from('season_phases').update(rec).eq('id', p.id) : db.from('season_phases').insert({ ...ids, ...rec }));
    }, 'Saved.') },
    field('Phase name', { name: 'name', required: true, maxLength: 60, value: p.name || '' }),
    field('First day', { name: 'from', type: 'date', required: true, value: p.starts_on || '' }),
    field('Last day', { name: 'to', type: 'date', required: true, value: p.ends_on || '' }),
    field('Aim (optional)', { name: 'aim', maxLength: 200, value: p.aim || '' }),
    h('label', { class: 'wide' }, 'Success looks like (optional)', h('textarea', { name: 'success', rows: 2, maxLength: 500, value: p.success || '' })),
    h('button', { class: 'primary' }, p.id ? 'Save' : 'Add phase'),
    p.id && removeBtn('this phase', () => q(db.from('season_phases').delete().eq('id', p.id))));

  const weekRow = week => {
    const mine = sessions.filter(s => mondayOf(s.session_on) === week);
    const work = [...new Set(mine.map(s => s.block === 'flex' ? 'Flex' : BLOCKS[s.block].split(' ')[0] + ' ' + LEVELS[s.level]))];
    const skills = [...new Set(mine.flatMap(s => focusFor(s, sessions, standards).map(r => r.area)))];
    const theme = focus.find(f => f.week_of === week)?.focus || '';
    const count = weekUses(res, week).length;
    const note = h('span', { class: 'muted', role: 'status' });
    const input = h('input', { value: theme, maxLength: 80, list: 'theme-ideas', placeholder: 'Weekly theme', 'aria-label': 'Theme for the week of ' + shortDay(week),
      onchange: () => {
        note.textContent = 'Saving…';
        q(db.from('week_focus').upsert({ ...ids, week_of: week, focus: input.value.trim() || null }, { onConflict: 'season_id,week_of' }))
          .then(() => { note.textContent = 'Saved'; }, e => { note.textContent = 'Not saved: ' + e.message; });
      } });
    return h('div', { class: week === mondayOf(todayIso()) ? 'weekline now' : 'weekline' },
      h('button', { type: 'button', class: 'name', onclick: () => open(week) }, h('strong', {}, weekLabel(weeks, week)), week === mondayOf(todayIso()) && h('span', { class: 'tag' }, 'This week'),
        h('span', { class: 'block' }, work.join(', ') + ' ›')),
      isHead() ? h('div', { class: 'theme' }, input, note) : h('div', {}, theme || 'No theme'),
      h('div', { class: 'muted' }, skills.length ? 'Focus: ' + skills.join(', ') : 'No focus picked'),
      fold('res-' + season.id + week, {}, 'Resources (' + count + ')', weekResources(res, week, phaseOf(phases, week), theme, 'phase-week-' + week)));
  };

  const phase = p => {
    const mine = weeks.filter(w => phaseOf(phases, w) === p);
    const now = phaseOf(phases, mondayOf(todayIso())) === p;
    return fold('phase-' + p.id, { class: 'phase' },
      h('span', {}, h('strong', {}, p.name), now && h('span', { class: 'tag' }, 'Now'),
        h('span', { class: 'muted block' }, [!mine.length ? '0 weeks' : mine.length === 1 ? 'Week ' + (weeks.indexOf(mine[0]) + 1) : 'Weeks ' + (weeks.indexOf(mine[0]) + 1) + ' to ' + (weeks.indexOf(mine[mine.length - 1]) + 1),
          shortDay(p.starts_on) + ' to ' + shortDay(p.ends_on), p.aim].filter(Boolean).join(' · '))),
      p.success && h('p', {}, h('strong', {}, 'Success looks like: '), p.success),
      resourceRows(phaseUses(res, p), 'All phase'),
      addResource(res, { phase_id: p.id }, 'add-phase-res-' + p.id),
      mine.map(weekRow),
      isHead() && fold('edit-phase-' + p.id, {}, 'Edit phase', form(p)));
  };

  const ordered = [...phases].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const loose = weeks.filter(w => !phaseOf(phases, w));
  return h('div', { class: 'card phases' }, h('h2', {}, 'Season phases'),
    h('datalist', { id: 'theme-ideas' }, THEME_IDEAS.map(t => h('option', { value: t }))),
    ordered.map(phase),
    !phases.length && h('p', { class: 'muted' }, '0 phases.'),
    !phases.length && isHead() && weeks.length >= 3 && h('button', { type: 'button', class: 'primary', onclick: addThree }, 'Add preseason, early and peak'),
    phases.length > 0 && loose.length > 0 && fold('loose-' + season.id, {}, 'Weeks outside a phase (' + loose.length + ')', loose.map(weekRow)),
    isHead() && fold('new-phase-' + season.id, {}, 'Add a phase', form()),
    linkTo('Resource shelf ›', 'resources'));
}
