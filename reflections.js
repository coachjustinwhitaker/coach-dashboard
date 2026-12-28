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
  const main = early(Promise.all([
    q(db.from('planned_sessions').select('*').eq('season_id', season.id).order('session_on')),
    q(db.from('feedback').select('*').eq('team_id', state.teamId)),
    q(db.from('session_activities').select('id,session_id,activity_id,status,activities(id,name,block,block2)').eq('team_id', state.teamId).eq('status', 'approved'))]));
  // The journal's other sources: your private entries (only ever returned to you) and your game notes.
  const journalReads = early(Promise.all([
    q(db.from('journal_entries').select('*').order('written_on', { ascending: false })).catch(() => []),
    q(db.from('game_notes').select('*').eq('team_id', state.teamId).eq('author_id', state.user.id)),
    q(db.from('games').select('id,played_on,opponent,season_id').eq('team_id', state.teamId))]));
  // Self-reflection: your coaching focus (now and before) and your private notes on each practice.
  const selfReads = early(Promise.all([
    q(db.from('coach_focuses').select('*').order('started_on', { ascending: false })).catch(() => []),
    q(db.from('coach_session_notes').select('*,planned_sessions(session_on,block)')).catch(() => [])]));
  const [[sessions, fb, items], [entries, gameNotes, games], [focuses, selfNotes], names] = await Promise.all([main, journalReads, selfReads, coachNames(), loadSeen()]);
  const who = id => id === state.user.id ? 'You' : names.get(id) || 'Coach';
  // A demo practice run ahead of its date counts once someone reflects on it.
  const ran = sessions.filter(s => !s.cancelled && (s.session_on <= today || (onDemoTeam() && fb.some(f => f.session_id === s.id))) && isBlock(s.block)).sort((a, b) => a.session_on.localeCompare(b.session_on));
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
  const flags = rework.length + tooEasy.length + works.length > 0 && h('div', { class: 'card' },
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
        h('span', { class: 'muted block' }, [LEVELS[s.level], s.assigned_to && 'Built by ' + who(s.assigned_to), line].filter(Boolean).join(' · '))),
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
  // Mine: a coaching journal. Everything you wrote, newest first: practice reflections (shared or just for you),
  // game notes, and entries of your own.
  const journal = mineOnly && (() => {
    const inSeason = d => d >= season.starts_on && (!season.ends_on || d <= season.ends_on);
    const list = [
      ...said.filter(f => f.went_well || f.needs_work || f.comment).map(f => {
        const s = ran.find(x => x.id === f.session_id), i = items.find(i => i.id === f.session_activity_id);
        return { on: s.session_on, block: s.block, where: BLOCKS[s.block] + (i?.activities ? ' · ' + i.activities.name : ' · whole practice'), went: f.went_well, needs: f.needs_work, text: f.comment, shared: true, fid: f.id, src: 'session' };
      }),
      ...entries.filter(e => e.session_id && ranIds.has(e.session_id)).map(e => {
        const s = ran.find(x => x.id === e.session_id), i = items.find(i => i.id === e.session_activity_id);
        return { on: s.session_on, block: s.block, where: BLOCKS[s.block] + (i?.activities ? ' · ' + i.activities.name : ' · whole practice'), went: e.went_well, needs: e.needs_work, text: e.body, id: e.id, src: 'me' };
      }),
      ...gameNotes.filter(n => n.went_well || n.needs_work || n.note).map(n => {
        const g = games.find(g => g.id === n.game_id);
        return g && g.season_id === season.id && { on: g.played_on, block: 'game-note', where: 'Game' + (g.opponent ? ' vs ' + g.opponent : ''), went: n.went_well, needs: n.needs_work, text: n.note, game: true, src: 'session' };
      }).filter(Boolean),
      ...selfNotes.filter(n => n.next_time && ranIds.has(n.session_id)).map(n => ({ on: n.planned_sessions.session_on, block: n.planned_sessions.block,
        where: BLOCKS[n.planned_sessions.block] + ' · next time', text: 'Next time I\'ll: ' + n.next_time, src: 'me' })),
      ...entries.filter(e => e.game_id).map(e => { const g = games.find(g => g.id === e.game_id);
        return g && g.season_id === season.id && { on: g.played_on, block: 'game-note', where: 'Game' + (g.opponent ? ' vs ' + g.opponent : '') + ' · next time', text: 'Next time I\'ll: ' + e.body, src: 'me' }; }).filter(Boolean),
      ...entries.filter(e => !e.session_id && !e.game_id && inSeason(e.written_on)).map(e => ({ on: e.written_on, block: 'note', where: 'Journal entry', text: e.body, id: e.id, own: true, src: 'me' }))]
      .sort((a, b) => b.on.localeCompare(a.on));
    const area = h('textarea', { rows: 3, maxLength: 4000, placeholder: 'What\'s on your mind about your coaching, the team or a player? Only you will see this.', 'aria-label': 'New journal entry',
      value: state.drafts.get('journal-new') || '', oninput: () => state.drafts.set('journal-new', area.value) });
    const add = h('div', { class: 'journal-new' }, area, h('div', { class: 'row' },
      h('button', { type: 'button', class: 'secondary', onclick: () => {
        if (!area.value.trim()) return;
        keepPlace(async () => { await q(db.from('journal_entries').insert({ body: area.value.trim(), team_id: state.teamId })); state.drafts.delete('journal-new'); }, 'Saved. Only you can see it.');
      } }, 'Save entry'),
      h('span', { class: 'muted' }, 'Want to share it? Post it to the Feed instead.')));
    const entry = e => h('div', { class: 'journal-entry ' + (e.game ? 'j-game' : e.own ? 'j-own' : 'bk-' + e.block) },
        h('div', { class: 'journal-head' }, h('strong', {}, shortDate(e.on)), h('span', { class: 'muted' }, ' · ' + e.where),
          h('span', { class: 'j-who' }, e.shared ? ((state.seen?.get(e.fid) || []).length ? '✓ Seen' : 'Staff can read') : e.game ? 'Game notes' : 'Only you see this')),
        e.went && h('p', {}, h('span', { class: 'muted' }, 'Went well: '), e.went),
        e.needs && h('p', {}, h('span', { class: 'muted' }, 'Needs work: '), e.needs),
        e.text && h('p', {}, e.text),
        e.own && h('button', { type: 'button', class: 'link', onclick: () => { if (confirm('Delete this entry?')) keepPlace(() => q(db.from('journal_entries').delete().eq('id', e.id)), 'Deleted.'); } }, 'Delete'));
    // First: what you wrote for yourself. Second: what you said at sessions and games.
    const mine = list.filter(e => e.src === 'me'), fromSessions = list.filter(e => e.src === 'session');
    const more = (key, rows, n) => rows.length > n && !state[key] && h('button', { type: 'button', class: 'link', onclick: () => { state[key] = true; render(); } }, 'See all ' + rows.length);
    return {
      main: h('div', { class: 'card journal' }, h('h2', {}, 'My coaching journal'), add,
        mine.length ? mine.slice(0, state.journalAll ? 999 : 10).map(entry)
          : h('p', { class: 'muted' }, 'Nothing here yet. Write an entry above, or use "Just for me" and "Next time I\'ll" on a practice\'s Reflect page. Only you see this.'),
        more('journalAll', mine, 10)),
      sessions: h('div', { class: 'card' }, h('h2', {}, 'From your sessions'),
        h('p', { class: 'muted' }, 'What you shared with the staff after practices, and your game notes.'),
        fromSessions.length ? fromSessions.slice(0, state.sessionsAll ? 999 : 6).map(entry) : h('p', { class: 'muted' }, 'Nothing shared yet this season.'),
        more('sessionsAll', fromSessions, 6)),
      focus: h('div', { class: 'card focus-card' }, focusBox(focuses, selfNotes)) };
  })();
  // Team: the latest written notes from the staff (shared ones only).
  const latest = !mineOnly && (() => {
    const notes = said.filter(f => f.went_well || f.needs_work || f.comment).map(f => ({ f, s: ran.find(x => x.id === f.session_id), i: items.find(i => i.id === f.session_activity_id) }))
      .sort((a, b) => b.s.session_on.localeCompare(a.s.session_on) || (b.f.created_at || '').localeCompare(a.f.created_at || ''))
      .filter((n, k, all) => k < 6 || unseenNotes([n.f]).length);
    return notes.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Latest from the staff'),
      notes.map(({ f, s, i }) => h('div', { class: 'journal-entry bk-' + s.block },
        h('div', { class: 'journal-head' }, h('strong', {}, who(f.author_id)), h('span', { class: 'muted' }, ' · ' + shortDate(s.session_on) + ' · ' + (i?.activities ? i.activities.name : blockShort(s.block)))),
        f.went_well && h('p', {}, h('span', { class: 'muted' }, 'Went well: '), f.went_well),
        f.needs_work && h('p', {}, h('span', { class: 'muted' }, 'Needs work: '), f.needs_work),
        f.comment && h('p', {}, f.comment), seenBit(f, names))));
  })();
  const myCount = ran.filter(s => said.some(f => f.session_id === s.id && !f.session_activity_id)).length;
  return [title, whoSwitch,
    h('p', { class: 'muted' }, !ran.length ? 'No practices run yet this season.' : mineOnly ? 'You reflected on ' + myCount + ' of ' + ran.length + ' practices this season.'
      : answered + ' of ' + ran.length + ' practices this season have a reflection.'),
    picker && h('div', { class: 'toolbar' }, picker),
    !mineOnly && shown.map(nudge),
    // Wide screens: blocks on the left; activities and the writing on the right.
    mineOnly ? h('div', { class: 'refl-layout' },
      h('div', { class: 'refl-main' }, journal.main, journal.sessions),
      h('div', { class: 'refl-side' }, journal.focus, blocks.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'My answers by block'), legend, blocks.map(blockRow)), flags))
    : h('div', { class: 'refl-layout' },
      h('div', { class: 'refl-main' }, blocks.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'By block'), legend, blocks.map(blockRow))),
      h('div', { class: 'refl-side' }, flags, latest))];
}

// One thing you're working on as a coach. Each practice's Reflect page asks if you worked on it; the dots show the trend.
// Changing it keeps the old one, with its dates and answers.
const FOCUS_ANSWER = { yes: 'Yes', partly: 'Partly', no: 'No' };
function focusBox(focuses, notes) {
  const active = focuses.find(f => !f.ended_on);
  const answers = f => notes.filter(n => n.focus_id === f.id && n.focus_answer && n.planned_sessions)
    .sort((a, b) => a.planned_sessions.session_on.localeCompare(b.planned_sessions.session_on));
  const tally = f => { const a = answers(f); return a.length ? Object.entries(FOCUS_ANSWER).map(([k, t]) => [t, a.filter(n => n.focus_answer === k).length]).filter(([, n]) => n).map(([t, n]) => t + ' ' + n).join(' · ') : 'No answers'; };
  const input = h('input', { type: 'text', maxLength: 200, 'aria-label': 'Coaching focus', value: state.drafts.get('focus-new') || '',
    placeholder: 'Talk less, ask more', oninput: () => state.drafts.set('focus-new', input.value) });
  const setIt = () => {
    const v = input.value.trim(); if (!v) return;
    keepPlace(async () => {
      if (active) await q(db.from('coach_focuses').update({ ended_on: todayIso() }).eq('id', active.id));
      await q(db.from('coach_focuses').insert({ focus: v }));
      state.drafts.delete('focus-new');
    }, 'Focus set. Each Reflect page will ask about it.');
  };
  const form = h('div', { class: 'row focus-form' }, input, h('button', { type: 'button', class: 'secondary', onclick: setIt }, active ? 'Change' : 'Set focus'));
  const past = focuses.filter(f => f.ended_on);
  const dots = active && answers(active).slice(-8);
  return h('div', { class: 'focus-box' },
    active ? [
      h('div', { class: 'label' }, 'My coaching focus'),
      h('div', { class: 'focus-now' }, active.focus),
      h('div', { class: 'focus-trend' },
        dots.length ? dots.map(n => h('span', { class: 'refl-dot ' + { yes: 'd-ok', partly: 'd-mid', no: 'd-bad' }[n.focus_answer], title: shortDate(n.planned_sessions.session_on) + ': ' + FOCUS_ANSWER[n.focus_answer] })) : null,
        h('span', { class: 'muted' }, (dots.length ? ' ' + tally(active) + ' · ' : '') + 'since ' + shortDate(active.started_on))),
      fold('focus-change', { class: 'plus' }, 'Change my focus', form, h('p', { class: 'muted' }, 'Your current one moves to your past focuses with its answers.'))]
    : [h('div', { class: 'label' }, 'My coaching focus'),
      h('p', { class: 'muted' }, 'Pick one thing you\'re working on as a coach. Each practice\'s Reflect page will ask if you worked on it.'), form],
    past.length > 0 && fold('focus-past', { class: 'plus' }, 'Past focuses (' + past.length + ')',
      past.map(f => h('div', { class: 'journal-entry j-own' }, h('strong', {}, f.focus),
        h('div', { class: 'muted' }, shortDate(f.started_on) + ' to ' + shortDate(f.ended_on) + ' · ' + tally(f))))));
}
