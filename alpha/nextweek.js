'use strict';
// From the game to next week (Dec 28): what the last game showed, beside what's coming. iPad and Mac show the two side by
// side, while you reflect and after. A phone has it folded on the game's page. Only the latest game played has it.

// Words worth matching between a key and an activity: not the small ones, nor the ones every activity uses.
const COMMON_WORDS = new Set('about after again always away back ball before cant comes dont each every from game games give have into just keep make more next play player players team than that their them then they this when where will with your ours what need needs'.split(' '));
const keyWords = text => [...new Set((text || '').toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter(w => w.length > 3 && !COMMON_WORDS.has(w)).map(w => w.slice(0, 5)))];
const wordHits = (words, text) => { const t = (text || '').toLowerCase(); return words.filter(w => t.includes(w)).length; };
const dayWord = d => { const n = dayNum(d) - dayNum(todayIso()); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : gameDay(d, n < 7 ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' }); };

// The keys that didn't show up. "Not yet" first; with none of those, the ones that showed up sometimes.
function keysToWorkOn(g, ratings) {
  const rated = gameKeys(g).map((k, i) => [k, ratings?.[i]]).filter(([, r]) => r);
  const of = r => rated.filter(x => x[1] === r).map(x => x[0]);
  return { rated: rated.length, all: gameKeys(g).length, notYet: of('not_yet'), sometimes: of('sometimes') };
}

// Reads what the panel needs. Null when a later game has been played, or nothing is coming up.
async function loadNextWeek(g) {
  if (!onTeam() || g.cancelled || !(isScored(g) || isOver(g))) return null;
  const today = todayIso(), from = g.played_on >= today ? isoDay(dayNum(g.played_on) + 1) : today;
  const games = (await q(db.from('games').select('*').eq('team_id', g.team_id).order('played_on'))).filter(x => !x.cancelled && x.id !== g.id);
  if (games.some(x => (x.played_on > g.played_on || (x.played_on === g.played_on && (x.kickoff || '') > (g.kickoff || ''))) && (isScored(x) || isOver(x)))) return null;
  const next = games.filter(x => x.played_on > g.played_on && x.played_on >= today && !isScored(x))[0];
  const until = isoDay(Math.min(dayNum(from) + 13, next ? dayNum(next.played_on) : Infinity));
  const sessions = (await q(db.from('planned_sessions').select('*').eq('team_id', g.team_id).gte('session_on', from).lte('session_on', until).order('session_on')))
    .filter(s => !s.cancelled && s.session_on >= from && s.session_on <= until).slice(0, 5);
  if (!sessions.length && !next) return null;
  const ids = sessions.map(s => s.id);
  const [items, library] = await Promise.all([ids.length ? q(db.from('session_activities').select('session_id,activity_id,status').in('session_id', ids)) : [], libraryRows().catch(() => [])]);
  return { next, sessions, items: items.filter(i => ids.includes(i.session_id)), library };
}

function nextWeekPanel(g, data, ratings) {
  const { next, sessions, items, library } = data;
  const has = s => items.filter(i => i.session_id === s.id && i.status === 'approved');
  const mineToBuild = s => (isHead() && !s.assigned_to) || (assignedToMe(s) && !s.submitted_at);
  const target = sessions.find(s => isBlock(s.block)) || sessions[0];
  const top = h('div', {}), ideas = h('div', {}), rows = h('div', {});

  const drawRows = () => rows.replaceChildren(...[
    ...sessions.map(s => { const n = has(s).length, mine = mineToBuild(s);
      const how = s.published_at ? 'Ready' : s.assigned_to && !assignedToMe(s) ? 'With an assistant' : n ? 'Draft, ' + n + (n === 1 ? ' activity' : ' activities') : 'Not planned yet';
      return { on: s.session_on, el: h('div', { class: 'nw-row' }, h('div', { class: 'grow' }, h('strong', {}, gameDay(s.session_on, { weekday: 'short', month: 'short', day: 'numeric' })),
        h('span', { class: 'muted block' }, (noteBlockName(s.block) || 'Practice') + ' · ' + how)),
        h('button', { type: 'button', class: 'link', 'aria-label': (mine && !s.published_at ? 'Plan ' : 'Open ') + dayWord(s.session_on), onclick: () => openBuilder(s) }, mine && !s.published_at ? (n ? 'Finish it' : 'Plan it') : 'Open')) }; }),
    next && { on: next.played_on, el: h('div', { class: 'nw-row' }, h('div', { class: 'grow' }, h('strong', {}, gameDay(next.played_on, { weekday: 'short', month: 'short', day: 'numeric' })),
      h('span', { class: 'muted block' }, gameName(next) + ' · ' + (gameKeys(next).length ? gameKeys(next).length + (gameKeys(next).length === 1 ? ' key' : ' keys') : 'no keys yet'))),
      h('button', { type: 'button', class: 'link', onclick: () => openGame(next.id) }, isHead() && !gameKeys(next).length ? 'Set the keys' : 'Open')) }]
    .filter(Boolean).sort((a, b) => a.on.localeCompare(b.on)).map(x => x.el));

  // Carry a key into the next game. It fills an empty spot; it never pushes one of yours out.
  const carry = key => {
    if (!next || !isHead()) return null;
    const there = gameKeys(next);
    if (there.some(k => k.trim().toLowerCase() === key.trim().toLowerCase())) return h('span', { class: 'muted' }, 'A key ' + gameName(next));
    if (there.length >= 3) return h('span', { class: 'muted' }, 'Next game has three keys');
    const said = h('span', { class: 'msg error', role: 'alert', hidden: true });
    return [h('button', { type: 'button', class: 'link', onclick: async e => {
      e.currentTarget.disabled = true; const btn = e.currentTarget;
      try {
        const fresh = (await q(db.from('games').select('*').eq('id', next.id)))[0] || next, now = gameKeys(fresh); // another coach may have set some since
        if (now.length < 3 && !now.includes(key)) { now.push(key); await q(db.from('games').update({ keys: now }).eq('id', next.id)); }
        next.keys = now; draw(ratings);
      } catch (err) { btn.disabled = false; said.textContent = 'That didn’t save. Try again.' + (sayProblem(err).code ? ' Code ' + sayProblem(err).code + '.' : ''); said.hidden = false; }
    } }, 'Keep it as a key'), said];
  };

  const drawTop = () => {
    const w = keysToWorkOn(g, ratings), list = w.notYet.length ? w.notYet : w.sometimes;
    const day = target && dayWord(target.session_on), open = target && h('div', { class: 'now-go' }, h('button', { type: 'button', class: 'primary', onclick: () => openBuilder(target) },
      !mineToBuild(target) || target.published_at ? 'Open ' + day + '’s plan' : list.length ? 'Work on it ' + day : 'Plan ' + day));
    const card = (label, ...inside) => h('section', { class: 'card nw-card' }, h('div', { class: 'now-when' }, label), inside);
    top.replaceChildren(!w.all ? card('No keys were set for this game', next && isHead() && h('p', {}, 'Set up to three for the next one, and what didn’t show up will land here.'), open)
      : !w.rated ? card('What to work on next', h('p', { class: 'muted' }, 'Tap how the keys went, and the ones that didn’t show up land here.'))
      : !list.length ? card('Every key you rated showed up', h('p', {}, next && isHead() ? 'Time for a new one ' + gameName(next) + '?' : 'Nice work.'), open)
      : card(w.notYet.length ? 'Not showing up yet' : 'Showing up sometimes', list.map(k => h('div', { class: 'nw-key' }, h('strong', {}, k), carry(k))), open));
    return list;
  };

  // Up to three activities whose words match the key, this practice's block first. Head coach adds; an assistant suggests.
  const drawIdeas = list => {
    const s = target && !target.published_at && !(isHead() && target.assigned_to) && target, words = keyWords(list.join(' '));
    if (!s || !words.length) return ideas.replaceChildren();
    const age = AGE_BAND[(team().age_group || '').toLowerCase()], there = new Set(items.filter(i => i.session_id === s.id).map(i => i.activity_id));
    const score = a => wordHits(words, [a.name, a.headline, a.action_line].join(' ')) * 2 + wordHits(words, [a.objective, a.coaching_points].join(' '));
    const fits = library.filter(a => !a.retired_at && !['break', 'talk', 'huddle'].includes(a.kind) && ['ball', 'teammates', 'defending', 'game', 'moment'].includes(a.block) && (!age || !a.ages?.length || a.ages.includes(age)) && (!a.levels?.length || a.levels.includes(s.level)))
      .map(a => [a, score(a)]).filter(x => x[1] > 0).sort((x, y) => inBlock(y[0], s.block) - inBlock(x[0], s.block) || y[1] - x[1] || x[0].name.localeCompare(y[0].name)).slice(0, 3);
    const day = dayWord(s.session_on);
    ideas.replaceChildren(h('div', { class: 'nw-ideas' }, h('h2', {}, 'Ideas for ' + day),
      fits.length ? h('p', { class: 'muted' }, 'From the Library, matched on the words in the key.') : h('p', { class: 'muted' }, 'Nothing in the Library uses those words. ', h('button', { type: 'button', class: 'link', onclick: () => goTo('library') }, 'Look through it')),
      fits.map(([a]) => {
        const btn = h('button', { type: 'button', class: 'link', 'aria-label': (isHead() ? 'Add ' : 'Suggest ') + a.name + ' for ' + day, disabled: there.has(a.id), onclick: async () => {
          btn.disabled = true;
          try { await addToSession(s.id, a); items.push({ session_id: s.id, activity_id: a.id, status: isHead() ? 'approved' : 'requested' }); there.add(a.id); btn.textContent = isHead() ? 'Added' : 'Suggested'; drawRows(); }
          catch (err) { btn.disabled = false; said.textContent = sayProblem(err).text; said.hidden = false; }
        } }, there.has(a.id) ? 'In the plan' : isHead() ? 'Add to ' + day : 'Suggest for ' + day), said = h('span', { class: 'msg error', role: 'alert', hidden: true });
        return h('div', { class: 'nw-row' }, h('div', { class: 'grow' }, h('strong', {}, a.name), h('span', { class: 'muted block' }, [noteBlockName(a.block), a.minutes && a.minutes + ' min'].filter(Boolean).join(' · ')), said), btn);
      })));
  };
  // Called again with every tap while you reflect, so the right side answers the left.
  const draw = now => { ratings = now; const list = drawTop(); drawIdeas(list); drawRows(); };
  draw(ratings);
  const el = h('div', { class: 'nw' }, h('h2', { class: 'nw-title' }, 'What’s next'), top, rows, ideas);
  return { el, draw };
}
