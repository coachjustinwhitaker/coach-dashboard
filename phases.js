'use strict';
// A season's phases, with what each week in them is working on.

// Starting words come from the written season plan. A team can change all of them.
const PHASES = [
  ['Preseason', 'Set the baseline', 'Players are comfortable receiving under light pressure, understand basic team mechanics and defensive shape, and show early decision-making rather than hesitation.'],
  ['Early season', 'Apply under real pressure', 'Decisions holding up at game speed, transitions triggering without prompting, and finishing chances beginning to convert more consistently.'],
  ['Peak season', 'Perform at the highest level', 'Composure in finishing moments, informed choices late in games, communication and ownership without prompting.']];
const phaseOf = (phases, week) => phases.find(p => week >= mondayOf(p.starts_on) && week <= p.ends_on);
// Games a season builds toward (migration 040).
const MILESTONE_TYPES = { league: 'League game', friendly: 'Friendly', state_cup: 'State Cup', tournament: 'Tournament', other: 'Big game' };
const milestoneName = g => [MILESTONE_TYPES[g.game_type] || 'Big game', g.opponent && 'vs ' + g.opponent].filter(Boolean).join(' ');
const loadMilestones = () => q(db.from('games').select('id,played_on,game_type,opponent,cancelled,milestone').eq('team_id', state.teamId).eq('milestone', true).eq('cancelled', false).order('played_on'));
const shortDay = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

// Side by side on a wide screen, stacked otherwise.
const boardWide = window.matchMedia('(min-width:1100px)');
boardWide.addEventListener('change', () => { if (state.user && state.tab === 'season') render(); });

function phaseForm(season, p = {}, milestones = [], all = []) {
  // A game the season builds toward can end a phase in one tap.
  const endAt = milestones.filter(g => g.played_on >= season.starts_on && (!season.ends_on || g.played_on <= season.ends_on)).map(g =>
    h('button', { type: 'button', class: 'chip chip-gold', onclick: e => { e.target.closest('form').elements.to.value = g.played_on; } },
      '★ End at ' + milestoneName(g) + ' · ' + shortDay(g.played_on)));
  return h('form', { class: 'add', onsubmit: onSubmit(async v => {
      if (v.to < v.from) throw new Error('Last day needs to be on or after the first day.');
      const rec = { name: v.name.trim(), starts_on: v.from, ends_on: v.to, aim: v.aim.trim() || null, success: v.success.trim() || null };
      // The phase after this one follows: if it started the day after the old end, or now overlaps, it starts the day after the new end.
      const after = all.filter(x => x.id !== p.id && x.starts_on > v.from).sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0];
      const dayAfter = d => isoDay(dayNum(d) + 1);
      const follows = after && (after.starts_on <= v.to || (p.ends_on && after.starts_on === dayAfter(p.ends_on)));
      if (follows && after.ends_on <= v.to) throw new Error(after.name + ' would be swallowed. End this phase before ' + shortDay(after.ends_on) + ', or remove ' + after.name + ' first.');
      await q(p.id ? db.from('season_phases').update(rec).eq('id', p.id) : db.from('season_phases').insert({ season_id: season.id, team_id: state.teamId, ...rec }));
      if (follows && after.starts_on !== dayAfter(v.to)) await q(db.from('season_phases').update({ starts_on: dayAfter(v.to) }).eq('id', after.id));
    }, 'Saved.') },
    field('Phase name', { name: 'name', required: true, maxLength: 60, value: p.name || '' }),
    field('First day', { name: 'from', type: 'date', required: true, value: p.starts_on || '' }),
    field('Last day', { name: 'to', type: 'date', required: true, value: p.ends_on || '' }),
    endAt.length > 0 && h('div', { class: 'wide chips' }, endAt),
    field('Aim (optional)', { name: 'aim', maxLength: 200, value: p.aim || '' }),
    h('label', { class: 'wide' }, 'Success looks like (optional)', h('textarea', { name: 'success', rows: 2, maxLength: 500, value: p.success || '' })),
    h('button', { class: 'primary' }, p.id ? 'Save' : 'Add phase'),
    p.id && removeBtn('this phase', () => q(db.from('season_phases').delete().eq('id', p.id))));
}

// The season to plan from: one phase at a time, a card for each week, and one week open.
function phaseCard({ season, sessions, phases, focus, standards, res, open, own = [], games = [], items = [] }) {
  const ids = { season_id: season.id, team_id: state.teamId };
  const weeks = [...new Set(sessions.map(s => mondayOf(s.session_on)))];
  const thisWeek = mondayOf(todayIso());
  const next = weeks.find(w => w >= thisWeek) || weeks[weeks.length - 1];
  const ordered = [...phases].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const loose = phases.length ? weeks.filter(w => !phaseOf(phases, w)) : [];
  const themeOf = w => focus.find(f => f.week_of === w)?.focus || '';
  const sessionsIn = w => sessions.filter(s => mondayOf(s.session_on) === w);
  // One entry for each block and level the week works on.
  const workOf = w => sessionsIn(w).filter((s, i, all) => all.findIndex(x => sameWork(x, s)) === i);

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

  const tabs = [...ordered.map(p => ({ id: p.id, name: p.name, p, weeks: weeks.filter(w => phaseOf(phases, w) === p) })),
    ...(loose.length ? [{ id: 'loose', name: 'Other weeks', weeks: loose }] : [])];
  const tabNow = () => tabs.find(t => t.id === state.phaseTab[season.id]) || tabs.find(t => t.weeks.includes(next)) || tabs[0];
  // undefined means nobody has chosen yet, so the current week starts open. '' means closed.
  const openNow = shown => {
    const chosen = state.openWeek[season.id];
    if (chosen === '') return null;
    if (shown.includes(chosen)) return chosen;
    return shown.includes(next) ? next : boardWide.matches ? shown[0] : null;
  };

  const root = h('div', { class: 'board' });

  const focusStatus = w => {
    const work = workOf(w).filter(s => isBlock(s.block));
    const done = work.filter(s => focusFor(s, sessions, standards).length).length;
    return !work.length ? '' : !done ? 'No skills yet' : done < work.length ? 'Skills ' + done + ' of ' + work.length : 'Skills picked';
  };
  const resourceCount = w => weekUses(res, w).length;
  // Games in a week: a starred one is what the season builds toward.
  const gamesIn = w => games.filter(g => mondayOf(g.played_on) === w);
  const gameDay = g => new Date(g.played_on + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const gameLine = g => h('span', { class: g.milestone ? 'wkgame milestone' : 'wkgame' },
    (g.milestone ? '★ ' : '') + gameDay(g) + ' · ' + (g.milestone ? milestoneName(g) : [MILESTONE_TYPES[g.game_type] || 'Game', g.opponent && 'vs ' + g.opponent].filter(Boolean).join(' ')));
  // The blocks a week works on, in practice order; a Flex week counts as flex.
  const blocksOf = w => [...new Set(sessionsIn(w).filter(s => !s.cancelled && !isSpecialty(s)).map(s => s.block))];
  // Fill every week without a theme with one that matches its blocks, none used twice. Typed ones stay.
  const suggestAll = () => keepPlace(async () => {
    const used = new Set(focus.map(f => f.focus).filter(Boolean));
    const rows = [];
    for (const w of weeks) {
      if (themeOf(w)) continue;
      const pickT = themesFor(blocksOf(w)).filter(t => THEMES.find(x => x.name === t)?.blocks.some(b => blocksOf(w).includes(b))).find(t => !used.has(t));
      if (!pickT) continue;
      used.add(pickT); rows.push({ ...ids, week_of: w, focus: pickT });
    }
    if (!rows.length) throw new Error('Every week already has a theme.');
    await q(db.from('week_focus').upsert(rows, { onConflict: 'season_id,week_of' }));
  }, 'Themes suggested. Change any of them by typing.');
  const themesHelp = isHead() && h('div', { class: 'themes-help' },
    h('p', {}, h('strong', {}, 'Weekly themes '), h('span', { class: 'muted' }, 'The one idea players hear all week, in the huddle and before drills.')),
    weeks.some(w => !themeOf(w)) && h('button', { type: 'button', class: 'secondary', onclick: suggestAll }, 'Suggest themes for empty weeks'));

  // Change a practice's block without leaving Season. A hand change locks the practice; Rebalance evens out the rest.
  const blockPickers = week => {
    const mine = sessionsIn(week).filter(x => !isSpecialty(x) && !x.cancelled).sort((a, b) => a.session_on.localeCompare(b.session_on));
    if (!mine.length) return null;
    const dayOf = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    return h('div', {}, h('div', { class: 'label' }, mine.length === 1 ? 'Practice' : 'Practices'),
      mine.map(x => {
        const sel = h('select', { 'aria-label': 'Block for ' + dayOf(x.session_on), class: 'bk-pick' },
          PRACTICE_TYPES.map(([k, label]) => h('option', { value: k, selected: k === x.block }, label)));
        sel.addEventListener('change', () => {
          const block = sel.value;
          if ((x.title || x.aim || x.ask) && !confirm('Change the block? This practice\'s title, goal and question are cleared. Its activities stay saved.')) { sel.value = x.block; return; }
          keepPlace(() => q(db.from('planned_sessions').update({ block, pinned: true, title: null, aim: null, ask: null }).eq('id', x.id)),
            dayOf(x.session_on) + ' is now ' + BLOCKS[block] + '. Use Rebalance to even out the season.');
        });
        return h('div', { class: 'pickrow' }, h('span', { class: 'muted' }, dayOf(x.session_on)), sel);
      }));
  };

  const detail = (week, p) => {
    const theme = themeOf(week);
    const work = workOf(week).filter(s => isBlock(s.block));
    const picked = work.flatMap(s => focusFor(s, sessions, standards));
    const forStandards = picked.length ? picked : isHead() ? work.flatMap(s => suggestFocus(s, sessions, standards)) : [];
    const note = h('span', { class: 'muted', role: 'status' });
    const input = h('input', { value: theme, maxLength: 80, list: 'theme-ideas-' + week, placeholder: 'Pick or type your own', 'aria-label': 'Theme for the week of ' + shortDay(week),
      onchange: () => {
        const value = input.value.trim() || null;
        note.textContent = 'Saving…';
        q(db.from('week_focus').upsert({ ...ids, week_of: week, focus: value }, { onConflict: 'season_id,week_of' })).then(() => {
          const row = focus.find(f => f.week_of === week);
          if (row) row.focus = value; else focus.push({ ...ids, week_of: week, focus: value });
          for (const title of root.querySelectorAll('[data-week="' + week + '"] .headline, aside h2.weektitle')) {
            title.textContent = value || 'No theme yet';
            title.classList.toggle('empty', !value);
          }
          note.textContent = 'Saved';
        }, e => { note.textContent = 'Not saved: ' + e.message; });
      } });
    return h('div', { class: 'weekdetail' },
      gamesIn(week).length > 0 && h('div', {}, h('div', { class: 'label' }, gamesIn(week).length === 1 ? 'Game' : 'Games'),
        gamesIn(week).map(g => h('div', {}, h('a', { href: hrefOf('game', g.id), class: g.milestone ? 'wkgame milestone' : 'wkgame' }, gameLine(g).textContent + ' ›')))),
      isHead() && blockPickers(week),
      isHead() && h('div', {}, h('div', { class: 'label' }, 'Theme'), h('div', { class: 'theme' }, input, note),
        h('datalist', { id: 'theme-ideas-' + week }, themesFor(blocksOf(week), own).map(t => h('option', { value: t })))),
      work.length > 0 && h('div', {}, h('div', { class: 'label' }, 'Focus'),
        work.map(s => {
          const names = focusFor(s, sessions, standards).map(r => r.area);
          return h('div', { class: 'focusrow' }, blockTag(s.block), h('span', { class: names.length ? '' : 'muted' }, names.join(', ') || 'Not picked yet'));
        }),
        isHead() && fold('pick-' + season.id + week, {}, picked.length ? 'Change focus skills' : 'Pick focus skills',
          work.map(s => focusCard(s, sessions, standards, true))),
        forStandards.length > 0 && fold('std-' + season.id + week, {}, picked.length ? 'See standards' : 'See standards for the suggested skills',
          standardList(forStandards))),
      h('div', {}, h('div', { class: 'label' }, 'Resources'), weekResources(res, week, p, theme, 'week-' + week)),
      // Each practice with where its plan stands. Tap one to build it.
      h('div', {}, h('div', { class: 'label' }, 'Practices'), h('div', { class: 'practice-tabs phase-practices' },
        sessionsIn(week).filter(x => !x.cancelled).sort((a, b) => a.session_on.localeCompare(b.session_on)).map(x => {
          const st = planState(x, items);
          return h('button', { type: 'button', class: 'st-' + st.toLowerCase().replace(' ', '-'), onclick: () => openBuilder(x) },
            h('span', { class: 'tab-day' }, shortDay(x.session_on)), h('span', { class: 'state-pill' }, (st === 'Published' ? '✓ ' : '') + st), blockTag(x.block, isSpecialty(x) ? x.title || BLOCKS.specialty : undefined));
        }))));
  };

  const weekCard = (week, chosen, p) => {
    const on = week === chosen;
    const n = resourceCount(week);
    const headline = themeOf(week);
    return h('div', { class: on ? 'wk on' : 'wk', 'data-week': week },
      h('button', { type: 'button', class: 'wkhead', 'aria-expanded': String(on), onclick: () => {
        state.openWeek[season.id] = on && !boardWide.matches ? '' : week;
        draw();
        if (!on && !boardWide.matches) root.querySelector('[data-week="' + week + '"]')?.scrollIntoView({ block: 'nearest' });
      } },
        h('span', { class: 'wktop' }, h('span', { class: 'muted' }, weekLabel(weeks, week), week === thisWeek && h('span', { class: 'tag' }, 'This week')),
          h('span', { class: 'muted' }, [focusStatus(week), n && n + (n === 1 ? ' resource' : ' resources')].filter(Boolean).join(' · '))),
        h('span', { class: headline ? 'headline' : 'headline empty' }, headline || 'No theme yet'),
        h('span', { class: 'bks' }, workOf(week).map(s => blockTag(s.block, isBlock(s.block) ? BLOCKS[s.block] + ' · ' + LEVELS[s.level] : BLOCKS[s.block]))),
        gamesIn(week).length > 0 && h('span', { class: 'wkgames' }, gamesIn(week).map(gameLine))),
      on && !boardWide.matches && detail(week, p));
  };

  // A card over the page, for reading. Changing a phase happens in Season setup.
  const aboutPhase = p => {
    const runs = phaseUses(res, p);
    const box = h('dialog', { class: 'popup', 'aria-label': p.name, onclose: () => box.remove(),
      onclick: e => { if (e.target === box) box.close(); } }, // a tap outside
      h('div', { class: 'popbody' },
        h('div', { class: 'pophead' }, h('h2', {}, p.name), h('button', { type: 'button', class: 'icon', 'aria-label': 'Close', onclick: () => box.close() }, '×')),
        h('div', { class: 'muted' }, shortDay(p.starts_on) + ' to ' + shortDay(p.ends_on)),
        p.aim && h('div', {}, h('div', { class: 'label' }, 'Aim'), h('div', {}, p.aim)),
        p.success && h('div', {}, h('div', { class: 'label' }, 'Success looks like'), h('div', {}, p.success)),
        runs.length > 0 && h('div', {}, h('div', { class: 'label' }, 'Resources all phase'), resourceRows(runs, null, true)),
        isHead() && h('button', { type: 'button', class: 'link', onclick: () => {
          box.close(); state.open.add('edit-phase-' + p.id); goTo('setup');
        } }, 'Edit in season setup ›')));
    root.append(box);
    box.showModal();
  };

  function draw() {
    const tab = tabs.length ? tabNow() : { weeks };
    const p = tab.p;
    const chosen = openNow(tab.weeks);
    const now = phaseOf(phases, thisWeek);
    const list = h('div', { class: 'weeks' }, tab.weeks.map(w => weekCard(w, chosen, p)), !tab.weeks.length && h('p', { class: 'muted' }, '0 weeks.'));
    const about = p && h('div', { class: 'about' },
      p && games.filter(g => g.milestone && g.played_on >= p.starts_on && g.played_on <= p.ends_on).map(g =>
        h('span', { class: 'buildsto' }, '★ Builds to ' + milestoneName(g) + ' · ' + shortDay(g.played_on))),
      h('span', { class: 'muted' }, [p.aim, shortDay(p.starts_on) + ' to ' + shortDay(p.ends_on),
        tab.weeks.length === 1 ? '1 week' : tab.weeks.length + ' weeks'].filter(Boolean).join(' · ')),
      h('button', { type: 'button', class: 'link', 'aria-haspopup': 'dialog', onclick: () => aboutPhase(p) }, 'About this phase'));
    root.replaceChildren(...[
      themesHelp,
      tabs.length > 0 && h('div', { class: 'phasetabs' }, tabs.map(t => h('button', { type: 'button', 'aria-pressed': String(t === tab),
        onclick: () => { state.phaseTab[season.id] = t.id; delete state.openWeek[season.id]; draw(); } }, t.name, t.p && t.p === now && h('span', { class: 'nowdot', title: 'Now' })))),
      about,
      !phases.length && isHead() && weeks.length >= 3 && h('div', { class: 'card' }, h('p', {}, 'Split the season into phases.'),
        h('button', { type: 'button', class: 'primary', onclick: addThree }, 'Add preseason, early and peak')),
      boardWide.matches ? h('div', { class: 'split' }, list,
        h('aside', { class: 'card' }, chosen ? [h('div', { class: 'muted' }, weekLabel(weeks, chosen)), h('h2', { class: 'weektitle' }, themeOf(chosen) || 'No theme yet'), detail(chosen, p)] : h('p', { class: 'muted' }, 'Pick a week.')))
        : list,
      linkTo('Resource shelf ›', 'resources')].filter(Boolean));
  }
  draw();
  return root;
}

// Season setup: where phases are changed and added.
// Season phases as one timeline: a segment per phase sized to its days, the starred games on it,
// any overlap shown. Tap a segment to edit it underneath.
function phaseSetup(season, phases, milestones = []) {
  const ordered = [...phases].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const from = [season.starts_on, ...ordered.map(p => p.starts_on)].sort()[0];
  const to = [season.ends_on || isoDay(dayNum(season.starts_on) + 16 * 7 - 1), ...ordered.map(p => p.ends_on)].sort().pop();
  const span = Math.max(1, dayNum(to) - dayNum(from) + 1);
  const at = d => Math.max(0, Math.min(100, (dayNum(d) - dayNum(from)) / span * 100));
  const place = (el, a, b) => { el.style.setProperty('left', at(a) + '%'); el.style.setProperty('width', Math.max(1.5, at(isoDay(dayNum(b) + 1)) - at(a)) + '%'); return el; };
  state.editPhase ||= {};
  const editing = state.editPhase[season.id];
  const pickPhase = id => { state.editPhase[season.id] = editing === id ? null : id; render(); };
  const clashes = ordered.slice(1).map((p, k) => [ordered[k], p]).filter(([a, b]) => b.starts_on <= a.ends_on);
  const bar = h('div', { class: 'ph-bar', role: 'list' },
    ordered.map((p, k) => place(h('button', { type: 'button', role: 'listitem', class: 'ph-seg ph-' + (k % 3) + (editing === p.id ? ' on' : ''),
      title: p.name + ', ' + shortDay(p.starts_on) + ' to ' + shortDay(p.ends_on), 'aria-pressed': String(editing === p.id), onclick: () => pickPhase(p.id) },
      h('strong', {}, p.name), h('span', {}, shortDay(p.starts_on) + ' to ' + shortDay(p.ends_on))), p.starts_on, p.ends_on)),
    clashes.map(([a, b]) => place(h('div', { class: 'ph-clash', 'aria-hidden': 'true' }), b.starts_on, a.ends_on < b.ends_on ? a.ends_on : b.ends_on)),
    milestones.filter(g => g.played_on >= from && g.played_on <= to).map(g => {
      const star = h('div', { class: 'ph-star', title: milestoneName(g) + ', ' + shortDay(g.played_on) }, '★', h('span', {}, milestoneName(g)));
      star.style.setProperty('left', at(g.played_on) + '%');
      return star;
    }));
  const chosen = ordered.find(p => p.id === editing);
  return h('div', { class: 'card phases-card' },
    h('div', { class: 'ph-top' }, h('h2', {}, 'Season phases'),
      h('button', { type: 'button', class: 'link', onclick: () => pickPhase('new') }, editing === 'new' ? 'Close' : '+ Add a phase')),
    hint('The chapters of your season, like preseason, in season and peak. They group the weeks so the plan has a shape. Tap one to change it.'),
    ordered.length ? bar : h('p', { class: 'muted' }, 'No phases yet.'),
    ordered.length > 0 && h('div', { class: 'ph-ends muted' }, h('span', {}, shortDay(from)), h('span', {}, shortDay(to))),
    clashes.map(([a, b]) => h('p', { class: 'warn' }, b.name + ' overlaps ' + a.name + ' from ' + shortDay(b.starts_on) + ' to ' + shortDay(a.ends_on < b.ends_on ? a.ends_on : b.ends_on) + '. Open ' + a.name + ' and save to fix it.')),
    chosen && h('div', { class: 'ph-edit' }, h('h3', {}, chosen.name), phaseForm(season, chosen, milestones, phases)),
    editing === 'new' && h('div', { class: 'ph-edit' }, h('h3', {}, 'New phase'), phaseForm(season, {}, milestones, phases)));
}
