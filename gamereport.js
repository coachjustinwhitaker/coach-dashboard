'use strict';
// Depth features (Dec 19): off by default, turned on per team by the head coach, invisible until then.
// Game reports: a game plan before kickoff, a full report after. The head coach's report is the report;
// each assistant writes their own, shown beside it, never replacing it. An assistant sees the others
// only after finishing their own, so nobody anchors on the first answer.
// Player availability: Fine, Limited or Out, with an optional end date. Never a reason or a diagnosis.

const featureOn = key => !!team()?.features?.[key];
const DEPTH_FEATURES = [
  { key: 'game_reports', name: 'Game reports', about: 'A game plan before kickoff and a full report after: formation, key moments, set pieces, work rate, communication, counts, takeaways and themes for next week. Assistants add their own view.' },
];

function featuresCard() {
  if (!isHead()) return null;
  const t = team();
  return h('div', { class: 'card' }, h('h2', {}, 'Depth features'),
    h('p', { class: 'muted' }, 'Off by default. Turn on what your staff will use; the rest stays out of sight.'),
    DEPTH_FEATURES.map(f => h('label', { class: 'check feature-row' },
      h('input', { type: 'checkbox', checked: !!t.features?.[f.key], onchange: e => act(async () => {
        await q(db.from('teams').update({ features: { ...(t.features || {}), [f.key]: e.target.checked } }).eq('id', t.id));
        await loadTeams();
      }, e.target.checked ? f.name + ' on.' : f.name + ' off.') }),
      h('span', {}, h('strong', {}, f.name), h('span', { class: 'muted block' }, f.about)))));
}

// ---- Player availability ----
const AVAIL_WORDS = { fine: 'Fine', limited: 'Limited', out: 'Out' };
async function loadAvailabilityMap() {
  const rows = await q(db.from('player_availability').select('*').eq('team_id', state.teamId)).catch(() => []);
  const today = todayIso();
  return new Map(rows.filter(r => !r.until || r.until >= today).map(r => [r.player_id, r]));
}
const availPill = a => a && h('span', { class: 'avail-pill ' + a.status, title: a.until ? 'Until ' + shortDate(a.until) : '' },
  AVAIL_WORDS[a.status] + (a.until ? ' · until ' + new Date(a.until + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''));
function availControl(p, a) {
  const until = h('input', { type: 'date', value: a?.until || '', 'aria-label': 'Until', min: todayIso() });
  const set = status => keepPlace(() => status === 'fine'
    ? q(db.from('player_availability').delete().eq('player_id', p.id))
    : q(db.from('player_availability').upsert({ player_id: p.id, team_id: state.teamId, status, until: until.value || null, updated_at: new Date().toISOString() }, { onConflict: 'player_id' })),
    status === 'fine' ? p.first_name + ' is fine.' : p.first_name + ' marked ' + AVAIL_WORDS[status].toLowerCase() + '.');
  return h('div', { class: 'avail-control' },
    h('div', { class: 'mode-switch small', role: 'group', 'aria-label': 'Availability' }, Object.entries(AVAIL_WORDS).map(([k, l]) =>
      h('button', { type: 'button', 'aria-pressed': String((a?.status || 'fine') === k), onclick: () => set(k) }, l))),
    h('label', { class: 'until' }, 'Until (optional)', until, a && h('button', { type: 'button', class: 'link', onclick: () => set(a.status) }, 'Save date')),
    h('p', { class: 'muted' }, 'Who can play, not why. No injury or medical details here; talk to the head coach.'));
}

// ---- Game report ----
const TAP3 = ['Not yet', 'Sometimes', 'Usually'];
// planApart: the game plan has its own card (gameplan.js), so the report doesn't ask for one.
function gameReportCard(g, planApart) {
  if (!featureOn('game_reports')) return null;
  const box = h('div', { class: 'card game-report' }, h('h2', {}, 'Game report'), h('p', { class: 'muted' }, 'Loading…'));
  const release = holdHeight(box, 'report-' + g.id);
  const problem = h('div', { class: 'msg error', role: 'alert', hidden: true });
  const fill = async () => {
    const [reports, names, avail, players] = await Promise.all([
      q(db.from('game_reports').select('*').eq('game_id', g.id)), coachNames(), loadAvailabilityMap(),
      q(db.from('players').select('id,first_name,last_name').eq('home_team_id', state.teamId).eq('active', true))]);
    const mine = reports.find(r => r.author_id === state.user.id) || { moments: [], themes: [], counts: {} };
    const draw = () => {
    const others = reports.filter(r => r.author_id !== state.user.id).sort((a, b) => (headIds.has(b.author_id) ? 1 : 0) - (headIds.has(a.author_id) ? 1 : 0));
    const seeOthers = isHead() || mine.done;
    const played = g.played_on <= todayIso();
    // Saves in place: the page is never redrawn, so you stay where you're writing. Taps and lists redraw this card alone.
    // What didn't save is kept and goes with the next try.
    const send = said => queueSave('report-' + g.id, async () => {
      const change = unsaved; unsaved = {};
      if (!Object.keys(change).length) return;
      try {
        await q(db.from('game_reports').upsert({ game_id: g.id, team_id: g.team_id, ...change, updated_at: new Date().toISOString() }, { onConflict: 'game_id,author_id' }));
        tried('game'); problem.hidden = true; if (said) said.textContent = ' · Saved';
      } catch (e) {
        unsaved = { ...change, ...unsaved };
        problem.replaceChildren('That didn’t save. ' + e.message + ' What you wrote is still here. ', h('button', { type: 'button', class: 'link', onclick: () => send() }, 'Try again'));
        problem.hidden = false; problem.scrollIntoView({ block: 'nearest' });
      }
    });
    const save = change => { Object.assign(mine, change); Object.assign(unsaved, change); draw(); const sent = send(); if (change.done) sent.then(() => problem.hidden && fill()); };
    const write = (key, el, said) => { const v = el.value.trim() || null; if (v === (mine[key] || null)) return; mine[key] = v; unsaved[key] = v; if (said) said.textContent = ''; send(said); };
    const labelled = label => { const said = h('span', { class: 'gr-saved', role: 'status' }); return [h('div', { class: 'sec-label' }, label, said), said]; };
    const who = r => (names.get(r.author_id) || 'Coach') + (headIds.has(r.author_id) ? ' (head coach)' : '');
    const theirs = (key, show = v => v) => seeOthers && others.filter(r => r[key] != null && r[key] !== '' && !(Array.isArray(r[key]) && !r[key].length))
      .map(r => [r, show(r[key], r)]).filter(([, v]) => v != null && v !== '')
      .map(([r, v]) => h('div', { class: 'gr-other' }, h('span', { class: 'gr-who' }, who(r) + ': '), v));
    const area = (key, label, kind = 'area', ph = '') => { const [head, said] = labelled(label); return h('div', { class: 'gr-sec' }, head,
      kind === 'input' ? h('input', { value: mine[key] || '', maxLength: 40, placeholder: ph, 'aria-label': label, onchange: e => write(key, e.target, said) })
        : h('textarea', { rows: 2, maxLength: 2000, value: mine[key] || '', placeholder: ph, 'aria-label': label, onchange: e => write(key, e.target, said) }),
      theirs(key)); };
    const taps = (key, label) => { const [head, said] = labelled(label); return h('div', { class: 'gr-sec' }, head,
      h('div', { class: 'mode-switch small', role: 'group', 'aria-label': label }, TAP3.map((t, i) =>
        h('button', { type: 'button', 'aria-pressed': String(mine[key] === i + 1), onclick: () => save({ [key]: mine[key] === i + 1 ? null : i + 1 }) }, t))),
      h('textarea', { rows: 1, maxLength: 1000, value: mine[key + '_note'] || '', placeholder: 'A line (optional)', onchange: e => write(key + '_note', e.target, said) }),
      theirs(key, (v, r) => [TAP3[v - 1], r[key + '_note'] ? ' · ' + r[key + '_note'] : ''])); };
    // Key moments: minute, what happened, optional clip.
    const moments = h('div', { class: 'gr-sec' }, h('div', { class: 'sec-label' }, 'Key moments'),
      (mine.moments || []).map((m, i) => h('div', { class: 'gr-moment' }, h('strong', {}, m.minute ? m.minute + '\'' : '–'), h('span', {}, m.text),
        m.link && h('a', { class: 'clip-link', href: m.link, target: '_blank', rel: 'noopener noreferrer' }, '▶ Clip'),
        h('button', { type: 'button', class: 'link pnote-x', onclick: () => save({ moments: mine.moments.filter((_, k) => k !== i) }) }, 'Remove'))),
      (() => { const min = h('input', { type: 'number', min: 0, max: 130, placeholder: 'Min', 'aria-label': 'Minute', class: 'gr-min' });
        const text = h('input', { maxLength: 300, placeholder: 'What happened', 'aria-label': 'What happened' });
        const link = h('input', { maxLength: 500, inputMode: 'url', placeholder: 'Clip link (optional)', 'aria-label': 'Clip link' });
        return h('div', { class: 'gr-add' }, min, text, link, h('button', { type: 'button', class: 'secondary', onclick: () => {
          if (!text.value.trim()) return;
          let url = null; try { url = webLink(link.value); } catch (e) { problem.textContent = e.message; problem.hidden = false; return; }
          save({ moments: [...(mine.moments || []), { minute: min.value ? Number(min.value) : null, text: text.value.trim(), link: url }] });
        } }, 'Add')); })(),
      theirs('moments', v => v.map(m => (m.minute ? m.minute + '\' ' : '') + m.text).join(' · ')));
    // Counts: copy from Veo or a stat sheet. Zero is a count, not a blank.
    const count = (side, k) => h('input', { type: 'number', min: 0, max: 99, value: mine.counts?.[side]?.[k] ?? '', 'aria-label': side + ' ' + k,
      onchange: e => { mine.counts = unsaved.counts = { ...(mine.counts || {}), [side]: { ...(mine.counts?.[side] || {}), [k]: e.target.value === '' ? null : Number(e.target.value) } }; send(); } });
    const COUNTS = [['shots', 'Shots'], ['on_target', 'On target'], ['corners', 'Corners']];
    const counts = h('div', { class: 'gr-sec' }, h('div', { class: 'sec-label' }, 'Counts (from Veo or a stat sheet)'),
      h('table', { class: 'gr-counts' }, h('tr', {}, h('th', {}), COUNTS.map(([, l]) => h('th', {}, l))),
        [['us', 'Us'], ['them', 'Them']].map(([side, l]) => h('tr', {}, h('th', {}, l), COUNTS.map(([k]) => h('td', {}, count(side, k)))))),
      theirs('counts', v => Object.keys(v).length ? ['us', 'them'].map(s => (s === 'us' ? 'Us ' : 'Them ') + COUNTS.map(([k, l]) => l.toLowerCase() + ' ' + (v[s]?.[k] ?? '–')).join(', ')).join(' · ') : null));
    // Team themes to emphasize, each with the block it belongs to (or any block).
    const themes = h('div', { class: 'gr-sec' }, h('div', { class: 'sec-label' }, 'Team themes to emphasize'),
      h('p', { class: 'muted' }, 'What the next practices should work on. Each gets a home block so it fits the season plan.'),
      (mine.themes || []).map((t, i) => h('div', { class: 'gr-theme' }, t.block && t.block !== 'any' ? shortTag(t.block) : h('span', { class: 'bk bk-flex' }, 'Any'), h('span', {}, t.text),
        h('button', { type: 'button', class: 'link pnote-x', onclick: () => save({ themes: mine.themes.filter((_, k) => k !== i) }) }, 'Remove'))),
      (() => { const text = h('input', { maxLength: 120, placeholder: 'e.g. Throw-ins', 'aria-label': 'Theme' });
        const block = h('select', { 'aria-label': 'Block' }, [['any', 'Any block'], ...['ball', 'teammates', 'defending', 'game', 'moment'].map(b => [b, BLOCKS[b]])].map(([v, l]) => h('option', { value: v }, l)));
        return h('div', { class: 'gr-add' }, text, block, h('button', { type: 'button', class: 'secondary', onclick: () => {
          if (text.value.trim()) save({ themes: [...(mine.themes || []), { text: text.value.trim(), block: block.value }] }); } }, 'Add')); })(),
      theirs('themes', v => v.map(t => t.text + (t.block && t.block !== 'any' ? ' (' + blockShort(t.block) + ')' : '')).join(' · ')));
    const out = players.filter(p => avail.get(p.id)?.status === 'out'), lim = players.filter(p => avail.get(p.id)?.status === 'limited');
    const availLine = h('div', { class: 'gr-sec' }, h('div', { class: 'sec-label' }, 'Availability'),
      h('p', { class: 'muted' }, out.length || lim.length ? [out.length && 'Out: ' + out.map(playerName).join(', '), lim.length && 'Limited: ' + lim.map(playerName).join(', ')].filter(Boolean).join(' · ')
        : 'Everyone fine.', ' Set it on a player\'s page.'));

    const plan = area('plan', played ? 'Game plan' : 'What we’re trying to do', 'area', 'Press high early, then settle and play through the middle.');
    const finish = h('div', { class: 'gr-finish' },
      mine.done ? h('p', { class: 'ok' }, isHead() ? 'Report finished. You can still change it.' : 'Your view is in. You can still change it.')
        : h('button', { type: 'button', class: 'primary', onclick: () => save({ done: true }) }, isHead() ? 'Finish report' : 'Finish my view'),
      !isHead() && !mine.done && h('p', { class: 'muted' }, 'You\'ll see the head coach\'s and other coaches\' reports once you finish yours.'));
    box.replaceChildren(...[h('h2', {}, played ? 'Game report' : 'Game plan'),
      h('p', { class: 'muted' }, !played ? (isHead() ? 'Your assistants can’t see this before the game. It opens to them once they finish their own report.' : 'Your head coach can see what you write here.')
        : isHead() ? 'This is the team’s report. Assistants can write their own, and it shows under yours.' : 'Write what you saw. Your head coach reads it alongside their own report.'),
      !planApart && plan,
      played && [area('formation', 'Formation used', 'input', '2-3-1'), area('adjustments', 'Substitutions and adjustments'), moments, area('set_pieces', 'Set pieces'),
        taps('work_rate', 'Fitness and work rate'), taps('communication', 'Communication and teamwork'), counts,
        area('takeaways', 'Key takeaways'), area('next_match', 'Adjustments for the next match'), themes, availLine, area('admin_notes', 'Ref, parents, schedule'), problem, finish], !played && problem].flat().filter(Boolean));
    release();
    };
    draw();

  };
  let headIds = new Set(), unsaved = {};
  q(db.from('team_members').select('user_id').eq('team_id', state.teamId).eq('role', 'head')).then(rows => { headIds = new Set(rows.map(r => r.user_id)); return fill(); })
    .catch(e => box.replaceChildren(h('h2', {}, 'Game report'), h('p', { class: 'msg error' }, e.message)));
  return box;
}
