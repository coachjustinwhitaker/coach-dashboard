'use strict';
// Home: the week and what it's about, then one card for what matters right now, then what is waiting on you.
// The card follows the day: plan it, run it, reflect on it, game day. Rule for anything new: if it doesn't help a coach
// teach this week, it belongs on another page.

const goTo = tab => { closeDetail(); state.tab = tab; state.flash = null; window.scrollTo(0, 0); render(); };
const linkTo = (text, tab) => h('button', { type: 'button', class: 'link', onclick: () => goTo(tab) }, text);


// The players and arrows close up (tools/diagrams/make_home_thumbs.py). Falls back to the small copy, then the full picture.
function closeUp(a) {
  const box = thumb(a), img = box.querySelector('img'), first = (a.diagram || '').split(';')[0].trim();
  if (img && first.startsWith('diagrams/')) {
    const small = img.src;
    img.onerror = () => { img.onerror = () => { img.onerror = null; img.src = first; }; img.src = small; };
    img.src = first.replace(/^diagrams\/(.+)\.\w+$/, 'diagrams/home/$1.webp');
  }
  return box;
}
const firstLine = text => (text || '').split('\n')[0].trim();
// What to pack, from each activity's equipment: "Balls, Cones, Pinnies, 2 small goals". The most any one activity needs.
function bringList(acts) {
  const kinds = [[/\bballs?\b/i, 'Balls'], [/\bcones?\b/i, 'Cones'], [/pinn|\bbibs?\b/i, 'Pinnies'], [/full-size/i, null]];
  const found = new Set(); let small = 0, other = [];
  for (const part of acts.flatMap(a => (a.equipment || '').split(/[·\n,]/)).map(t => t.trim()).filter(Boolean)) {
    if (/pugg|(small|mini) goals?/i.test(part) && !/optional|progression/i.test(part)) { small = Math.max(small, Number(part.match(/\d+/)?.[0]) || (/goals\b/i.test(part) ? 2 : 1)); continue; }
    const kind = kinds.find(([re]) => re.test(part));
    if (kind) { if (kind[1]) found.add(kind[1]); } else if (/^\d+ (mannequins?|flags?|poles?|hoops?|pool noodles)/i.test(part)) other.push(part.replace(/\s*\(.*$/, ''));
  }
  return [...['Balls', 'Cones', 'Pinnies'].filter(k => found.has(k)), small && small + (small === 1 ? ' small goal' : ' small goals'), ...new Set(other)].filter(Boolean).join(', ');
}
// "Demo Second Team" is DST on the week, where its whole name doesn't fit.
const teamShort = name => { const w = (name || '').split(/\s+/).filter(Boolean); return (w.length > 1 ? w.map(x => x[0]).join('') : w[0] || '').slice(0, 3).toUpperCase(); };

// The team picker on Home: every team with what it has next, so you know where you're needed before you switch.
function teamMenu(nextOf) {
  if (state.teams.length < 2) return null;
  const dot = id => h('span', { class: 'dot ttbg' + teamTone(id), 'aria-hidden': 'true' });
  const shut = () => { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', away); };
  const away = e => { if (!box.contains(e.target)) shut(); };
  const panel = h('div', { class: 'team-panel', hidden: true }, state.teams.map(t => h('button', { type: 'button', 'aria-current': t.id === state.teamId ? 'true' : null,
      onclick: () => { shut(); if (t.id === state.teamId) return; state.teamId = t.id; state.teamPicked = true; state.homeWeek = null; state.flash = null; render(); } },
    dot(t.id), h('span', { class: 'grow' }, h('strong', {}, t.name), nextOf(t) && h('span', { class: 'muted block' }, nextOf(t))),
    t.id === state.teamId && h('span', { 'aria-hidden': 'true' }, '✓'))));
  const btn = h('button', { type: 'button', class: 'team-btn', 'aria-expanded': 'false', 'aria-label': 'Team: ' + team().name,
    onclick: () => { if (!panel.hidden) return shut(); panel.hidden = false; btn.setAttribute('aria-expanded', 'true'); document.addEventListener('click', away); } }, dot(state.teamId), h('span', {}, team().name));
  const box = h('div', { class: 'team-menu', onkeydown: e => { if (e.key === 'Escape' && !panel.hidden) { shut(); btn.focus(); } } }, btn, panel);
  return box;
}

// Nothing set up yet: one clear way in.
async function firstHome(draft) {
  state.head = { title: 'Welcome to Fieldwork' };
  const steps = [['Set up your season', 'Dates, practice days and age group.'], ['See your blocks', 'Fieldwork suggests what to teach and when. Change anything.'],
    ['Plan your first practice', 'Pick from activities that fit the week.']];
  const banner = isHead() && await setupBanner(), start = banner && banner.querySelector('button');
  return h('div', { class: 'home home-week' },
    h('div', { class: 'home-band' }, h('div', { class: 'band-story' }, h('h2', {}, 'Teach with a plan, week by week.'),
      h('p', {}, 'Each week has one focus. You plan it, run it, reflect on it and adjust the next one.'))),
    h('div', { class: 'home-cols' },
      h('div', { class: 'card now-card' }, isHead() ? [h('div', { class: 'now-when' }, 'Start here'), h('h2', {}, 'Three steps to your first practice'),
        h('ol', { class: 'now-steps' }, steps.map(([t, d]) => h('li', {}, h('span', {}, h('strong', {}, t), h('span', { class: 'muted block' }, d))))),
        h('div', { class: 'now-go' }, h('button', { type: 'button', class: 'primary', onclick: () => start ? start.click() : goTo('season') }, 'Set up your season'))]
        : [h('div', { class: 'now-when' }, team().name), h('h2', {}, 'No plan yet'), h('p', {}, 'Your head coach is setting up the season. It shows here as soon as it’s in.')]),
      h('aside', { class: 'home-side' }, h('section', { class: 'side-part' }, h('h2', {}, 'While you’re here'),
        h('button', { type: 'button', class: 'need-chip', onclick: () => goTo('help') }, h('span', {}, 'How it works')),
        h('button', { type: 'button', class: 'need-chip', onclick: () => goTo('library') }, h('span', {}, 'Browse the Library'))), draft)));
}

async function homeView() {
  const mineTeam = onTeam();
  const today = todayIso();
  const of = table => db.from(table).select('*').eq('team_id', state.teamId);
  const draftsRead = early(mineTeam ? loadIdeas() : Promise.resolve([]));
  const bannerRead = early(setupBanner()), homePostsRead = early(loadPosts({ limit: 10 }));
  const seasonRead = early(q(of('seasons').order('starts_on', { ascending: false }))), standardsRead = early(loadStandards());
  const namesRead = early(coachNames());
  const phasesRead = early(q(of('season_phases').order('starts_on')));
  // Your reflections on games, to know what's still waiting and what to bring into the next practice.
  // Of your private lines, only which game they're on: private words never show on Home.
  const gameNotesRead = early(q(db.from('game_notes').select('game_id,author_id,key_ratings,needs_work').eq('team_id', state.teamId).eq('author_id', state.user.id)).catch(() => []));
  const gameLinesRead = early(q(db.from('journal_entries').select('game_id').eq('team_id', state.teamId)).catch(() => []));
  const planNewsRead = early(featureOn('game_reports') && mineTeam ? q(of('games')).then(rows => planNews([state.teamId], rows.filter(g => !g.cancelled && g.played_on >= today && !isKickedOff(g)))).catch(() => []) : Promise.resolve([]));
  const checkinRead = early(loadCheckin().catch(() => null)); // not worth blocking Home
  const asksRead = isHead() ? q(db.rpc('pending_links')).catch(() => []) : []; // not worth blocking Home
  const [allSessions, games, items, focus, rules, fb] = await Promise.all([
    q(of('planned_sessions').order('session_on')), q(of('games').order('played_on')),
    q(db.from('session_activities').select('*,activities(*)').eq('team_id', state.teamId).order('created_at')),
    q(of('week_focus')), q(of('schedule_rules')), q(of('feedback')), loadSeen()]);
  const sessions = allSessions.filter(s => !s.cancelled); // a cancelled practice only stays on the week, marked off
  // Only notes Reflections can show: this season's practices (the season of the latest practice so far).
  const nowSeason = sessions.filter(s => s.session_on <= todayIso()).pop()?.season_id;
  const seasonIds = new Set(sessions.filter(s => s.season_id === nowSeason).map(s => s.id));
  const newNotes = unseenNotes(fb.filter(f => seasonIds.has(f.session_id))).length;
  // One read covers every practice Home asks about: this week's and all that are coming.
  const availRead = early(loadAvailability(sessions.filter(s => s.session_on >= mondayOf(today)).map(s => s.id)));
  const reviewIds = sessions.filter(s => s.review_until && !s.published_at && s.session_on >= today).map(s => s.id);
  const reviewsRead = early(reviewIds.length ? q(db.from('plan_reviews').select('session_id,author_id,kind,handled_at').in('session_id', reviewIds)) : Promise.resolve([]));
  const names = await namesRead;
  const who = id => names.get(id) || 'Coach';


  if (!sessions.length && !games.length) return firstHome(homeDraft(await draftsRead));

  const minsNow = new Date().getHours() * 60 + new Date().getMinutes();
  const ruleOf = s => sessionRule(s, rules);
  const startsAt = s => ruleOf(s)?.start_time;
  // Started: it's under way or done. Over: it has ended, so it's time to look back.
  const started = s => s.session_on < today || (s.session_on === today && (!startsAt(s) || minutesAt(startsAt(s)) <= minsNow));
  const over = s => s.session_on < today || (s.session_on === today && startsAt(s) && (minutesAt(ruleOf(s).end_time) ?? minutesAt(startsAt(s)) + 90) <= minsNow);
  const kickedOff = g => g.played_on < today || (g.played_on === today && g.kickoff && minutesAt(g.kickoff) <= minsNow);
  const gameOver = g => g.played_on < today || (g.played_on === today && g.kickoff && minutesAt(g.kickoff) + 120 <= minsNow);
  const scored = g => g.our_score !== null && g.our_score !== undefined;
  const live = games.filter(g => !g.cancelled);
  const vs = g => (g.opponent ? 'vs ' + g.opponent : 'Game');
  const dayName = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const weekday = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'long' });
  const away = d => dayNum(d) - dayNum(today);
  // "Today", "Tomorrow", "Yesterday", a weekday this close, else the date.
  const near = d => away(d) === 0 ? 'Today' : away(d) === 1 ? 'Tomorrow' : away(d) === -1 ? 'Yesterday' : Math.abs(away(d)) < 7 ? weekday(d) : dayName(d);
  const venue = g => ({ home: 'Home', away: 'Away', neutral: 'Neutral' }[g.venue]);
  const doing = s => inOrder(items.filter(i => i.session_id === s.id && i.status === 'approved' && i.activities));
  const answered = s => fb.some(f => f.session_id === s.id && !f.session_activity_id && f.author_id === state.user.id);
  const open = (kind, id) => () => { location.hash = hrefOf(kind, id); };
  const reflectOn = s => () => { state.practiceMode[s.id] = 'reflect'; open('practice', s.id)(); };
  const runIt = s => () => { state.practiceMode[s.id] = 'run'; open('practice', s.id)(); };
  const canBuild = s => (isHead() && !s.assigned_to) || (assignedToMe(s) && !s.submitted_at);

  // What matters right now: today's practice or game, else what you just finished, else what's next.
  // A score leads only on game day. After that it waits in the list: planning matters more.
  const eventOf = (kind, row) => ({ kind, row, on: kind === 'game' ? row.played_on : row.session_on, at: (kind === 'game' ? row.kickoff : startsAt(row)) || '' });
  const ahead = [...sessions.filter(s => !over(s)).map(s => eventOf('practice', s)), ...live.filter(g => !gameOver(g) && !scored(g)).map(g => eventOf('game', g))]
    .sort((a, b) => (a.on + a.at).localeCompare(b.on + b.at));
  const toReflect = mineTeam ? sessions.filter(s => over(s) && away(s.session_on) >= -3 && !answered(s)).reverse() : [];
  const unscored = isHead() ? live.filter(g => !scored(g) && gameOver(g)) : [];
  const behind = [toReflect[0] && { ...eventOf('practice', toReflect[0]), look: true }, ...unscored.filter(g => g.played_on === today).map(g => ({ ...eventOf('game', g), look: true }))]
    .filter(Boolean).sort((a, b) => (b.on + b.at).localeCompare(a.on + a.at))[0];
  const now = ahead[0]?.on === today ? ahead[0] : behind || ahead[0];
  const upNext = ahead.find(e => e !== now);

  // Needs your attention. One row each, one button each.
  // Each need is one chip: what it is, tap to do it. The detail shows on hover.
  const need = (title, detail, label, go) => h('button', { type: 'button', class: 'need-chip', title: detail, onclick: go }, h('span', {}, title));
  const requests = items.filter(i => i.status === 'requested' && i.requested_by !== state.user.id)
    .map(i => ({ item: i, session: sessions.find(s => s.id === i.session_id) }))
    .filter(r => r.session && r.session.session_on >= today && (isHead() ? !(r.session.assigned_to && !r.session.submitted_at && !r.session.published_at)
      : assignedToMe(r.session) && !r.session.published_at && !r.session.submitted_at))
    .sort((a, b) => a.session.session_on.localeCompare(b.session.session_on));
  // Head coach: a coach said Out but still leads activities in an upcoming practice.
  const soon = isHead() ? sessions.filter(s => s.session_on >= today && dayNum(s.session_on) <= dayNum(today) + AVAIL_DAYS) : [];
  const avail = await availRead;
  const outNeeds = soon.flatMap(s => outLeaders(s, items, avail, names).filter(o => o.id !== state.user.id).map(o => ({ s, o })));
  // Assigned practices: the assistant's to build, or waiting for the head coach.
  const handed = sessions.filter(s => s.assigned_to && !s.published_at && s.session_on >= today);
  const toBuild = isHead() ? [] : handed.filter(s => assignedToMe(s) && !s.submitted_at);
  const toPublish = isHead() ? handed.filter(s => s.submitted_at) : [];
  const scores = unscored.filter(g => g !== now?.row);
  // A game to look back on: over, scored if the score is yours to add, and nothing from you yet. Same three days as a practice.
  const gameNotes = await gameNotesRead, gameLines = (await gameLinesRead).filter(e => e.game_id);
  const gamesToReflect = mineTeam ? live.filter(g => gameOver(g) && away(g.played_on) >= -3 && (scored(g) || !isHead()) && ![...gameNotes, ...gameLines].some(n => n.game_id === g.id)).reverse() : [];
  // The card above already asks for the next practice.
  const drafts = isHead() ? sessions.filter(s => s !== now?.row && !s.published_at && !s.review_until && !s.assigned_to && s.session_on >= today && dayNum(s.session_on) <= dayNum(today) + 7) : [];
  // Practices in the next four weeks you haven't said whether you're coming to.
  const toAnswer = mineTeam ? unanswered(sessions, avail) : [];
  const answerNeed = toAnswer.length === 1
    ? need('Are you coming? ' + dayName(toAnswer[0].session_on), 'Tell the staff: in, maybe or out', 'Answer', () => goTo('rsvp'))
    : toAnswer.length > 1 && need(toAnswer.length + ' practices need your answer', 'In the next 4 weeks, first ' + dayName(toAnswer[0].session_on), 'Answer', () => goTo('rsvp'));
  // Review window: assistants see practices waiting on their feedback; the head coach sees open concerns.
  const inReview = sessions.filter(s => s.review_until && !s.published_at && !s.cancelled && s.session_on >= today);
  const planReviews = await reviewsRead;
  const toReview = !isHead() && mineTeam ? inReview.filter(s => !planReviews.some(r => r.session_id === s.id && r.author_id === state.user.id)) : [];
  const concerns = isHead() ? inReview.filter(s => planReviews.some(r => r.session_id === s.id && r.kind === 'concern' && !r.handled_at)) : [];
  const by = s => new Date(s.review_until).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  // Another team asked to combine a practice with yours.
  const combineAsks = (await asksRead).filter(w => w.guest_team_id === state.teamId);
  const needs = [
    toPublish.map(s => need('Review ' + who(s.assigned_to) + '\'s plan for ' + shortDate(s.session_on), 'Sent to you to publish', 'Review', () => openBuilder(s))),
    toBuild.map(s => need((s.return_note ? 'Sent back: ' : 'Build ') + dayName(s.session_on), s.return_note || BLOCKS[s.block] + ' · yours to build', 'Build', () => openBuilder(s))),
    combineAsks.map(w => need(w.host_team_name + ' asked to combine', dayName(w.session_on) + ' · both teams would run their plan', 'Review', () => {
      const mine = sessions.find(x => x.session_on === w.session_on);
      if (mine) openBuilder(mine); else // combining is decided in Session Builder
      { state.flash = { text: 'Your team has no practice that day.', error: true }; render(); }
    })),
    toReflect.filter(s => s !== now?.row).map(s => need('Reflect on ' + shortDate(s.session_on), BLOCKS[s.block], 'Reflect', reflectOn(s))),
    (await planNewsRead).map(n => need(n.text, 'Game plan', 'Read', () => openGame(n.g.id))),
    gamesToReflect.map(g => need('Reflect on the ' + (g.opponent ? g.opponent + ' game' : 'game on ' + shortDate(g.played_on)), 'Did the keys show up?', 'Reflect', () => openGame(g.id, 'reflect'))),
    requests.map(({ item, session }) => need(who(item.requested_by) + ' asked to add ' + (item.activities?.name || 'an activity'),
      'For ' + shortDate(session.session_on), 'Review', () => openBuilder(session))),
    scores.length ? need(scores.length === 1 ? 'Add the score: ' + vs(scores[0]) : scores.length + ' scores to add', '', 'Add score', open('game', scores[0].id)) : [],
    outNeeds.map(({ s, o }) => need(o.name + ' can\'t make ' + shortDate(s.session_on), 'Leads ' + o.items.join(', '), 'Reassign', () => openBuilder(s))),
    answerNeed || [],
    toReview.map(s => need('Review the plan for ' + shortDate(s.session_on), 'Feedback by ' + by(s), 'Review', () => openBuilder(s))),
    newNotes ? need(newNotes === 1 ? 'Read 1 new note from the staff' : 'Read ' + newNotes + ' new notes from the staff', 'In Reflect', 'Read', () => goTo('reflections')) : [],
    concerns.map(s => need('A concern on ' + shortDate(s.session_on), 'It won\'t publish until it\'s handled', 'Open', () => openBuilder(s))),
    drafts.length ? need(drafts.length + (drafts.length === 1 ? ' practice' : ' practices') + ' not published yet', 'In the next 7 days', 'Open', () => openBuilder(drafts[0])) : []].flat();
  // Until the season, schedule, plan and roster are in, setup stays on top of Home.
  const banner = await bannerRead;
  // For two weeks after a season ends: a short look back. Scores and reflections stay open after the end.
  const seasonRows = await seasonRead;
  const ended = seasonRows.find(x => x.ends_on && x.ends_on < today && dayNum(today) - dayNum(x.ends_on) <= 14);
  const lookBack = ended && (() => {
    const ran = sessions.filter(s => s.season_id === ended.id && s.session_on <= ended.ends_on && !isSpecialty(s));
    const byBlock = Object.keys(BLOCKS).filter(isBlock).map(b => [b, ran.filter(s => s.block === b).length]).filter(([, n]) => n)
      .map(([b, n]) => BLOCKS[b].split(' ')[0] + ' ' + n);
    const played = live.filter(g => g.season_id === ended.id && scored(g));
    const rec = ['W', 'D', 'L'].map(k => played.filter(g => result(g) === k).length).join('-');
    const open = live.filter(g => g.season_id === ended.id && !scored(g) && kickedOff(g)).length;
    return h('div', { class: 'card look-back' },
      h('div', { class: 'label' }, 'Look back · ' + ended.name),
      h('p', {}, [ran.length + (ran.length === 1 ? ' practice' : ' practices'), byBlock.length && byBlock.join(', '),
        played.length && played.length + (played.length === 1 ? ' game' : ' games') + ' (' + rec + ')'].filter(Boolean).join(' · ')),
      open > 0 && h('p', { class: 'muted' }, open + (open === 1 ? ' game still needs a score.' : ' games still need a score.')),
      h('button', { type: 'button', class: 'link', onclick: () => { state.seasonId = ended.id; goTo('season'); } }, 'Open ' + ended.name));
  })();
  // ---------- the week
  const nextDay = [...sessions.map(s => s.session_on), ...live.map(g => g.played_on)].filter(d => d >= today).sort()[0];
  const nowWeek = mondayOf(today), week = mondayOf(nextDay || today);
  const shownWeek = state.homeWeek || week;
  const inWeek = d => mondayOf(d) === shownWeek;
  const weekSessions = sessions.filter(x => inWeek(x.session_on));
  const many = manyTeams();
  const ownEvents = [...weekSessions.map(x => ({ kind: 'practice', row: x, team: state.teamId, on: x.session_on, at: minutesAt(startsAt(x)),
      span: spanOf(minutesAt(startsAt(x)), minutesAt(ruleOf(x)?.end_time), 90) })),
    ...live.filter(g => inWeek(g.played_on)).map(g => ({ kind: 'game', row: g, team: state.teamId, on: g.played_on, at: minutesAt(g.kickoff), span: spanOf(minutesAt(g.kickoff), null, 120) }))];
  const others = many ? await otherTeamsWeek(shownWeek, ownEvents) : { needs: [], flag: () => null, strip: [], next: () => null };
  const weekFirst = weekSessions.find(x => isBlock(x.block)) || weekSessions[0];
  const rowFor = d => { const first = sessions.find(x => mondayOf(x.session_on) === mondayOf(d)); return first && focus.find(f => f.season_id === first.season_id && f.week_of === mondayOf(d)); };
  const weekRow = weekFirst && focus.find(f => f.season_id === weekFirst.season_id && f.week_of === shownWeek);
  const words = weekFirst && themeWords(weekRow, weekSessions, weekFirst);
  const phase = weekFirst && (await phasesRead).filter(p => p.season_id === weekFirst.season_id).find(p => p.starts_on <= shownWeek && (!p.ends_on || p.ends_on >= shownWeek));
  const seasonWeeks = weekFirst ? [...new Set(sessions.filter(x => x.season_id === weekFirst.season_id).map(x => mondayOf(x.session_on)))].sort() : [];
  const weekNo = seasonWeeks.indexOf(shownWeek) + 1;
  const blocks = [...new Set(weekSessions.filter(x => isBlock(x.block)).map(x => x.block))];
  const weekName = shownWeek === nowWeek ? 'This week' : dayNum(shownWeek) - dayNum(nowWeek) === 7 ? 'Next week' : dayNum(nowWeek) - dayNum(shownWeek) === 7 ? 'Last week' : 'Week of ' + shortDay(shownWeek);
  // On a phone the navy says why (the idea, what to watch) and the white card under it says when. Blocks are on the practices.
  const story = h('div', { class: 'band-story' },
    h('div', { class: 'band-eyebrow on-phone' }, [weekNo > 0 && 'Week ' + weekNo + ' of ' + seasonWeeks.length, phase?.name].filter(Boolean).join(' · ')),
    h('div', { class: 'band-eyebrow off-phone' }, h('span', {}, weekName), blocks.length === 1 ? h('span', {}, '· ' + BLOCKS[blocks[0]]) : blocks.map(b => blockTag(b, BLOCKS[b].split(' · ').at(-1)))),
    h('h2', {}, weekRow?.focus || (weekFirst ? BLOCKS[weekFirst.block] : 'Nothing scheduled')),
    words?.developing ? h('p', {}, words.developing) : weekFirst && isHead() && h('p', {}, h('button', { type: 'button', class: 'link', onclick: () => openWeek(shownWeek) }, 'Write what this week develops')),
    weekRow?.watch ? h('p', { class: 'band-watch' }, h('strong', {}, 'Watch in the game'), ' ' + weekRow.watch)
      : words?.watch && h('p', { class: 'band-watch' }, h('strong', {}, 'Watch for'), ' ' + words.watch));

  // Seven days. A practice shows its time in its block's color, a game says so, another team's shows whose it is.
  // A check once you've reflected (or it's scored); an orange dot when it's waiting on you; a red edge on a clash.
  const doneOf = e => e.kind === 'game' ? kickedOff(e.row) : started(e.row);
  const ownStrip = ownEvents.map(e => ({ ...e, done: doneOf(e), ok: e.kind === 'game' ? scored(e.row) : answered(e.row), clash: many && !!others.flag(e)?.classList.contains('hard') }));
  const off = allSessions.filter(s => s.cancelled && inWeek(s.session_on)).map(s => ({ kind: 'practice', row: s, team: state.teamId, on: s.session_on, at: minutesAt(startsAt(s)), off: true }));
  const openEvent = e => () => {
    if (e.team !== state.teamId) { state.teamId = e.team; state.homeWeek = null; }
    if (e.kind === 'practice' && !e.off && !e.done && !e.row.published_at && ((isHead() && !e.row.assigned_to) || assignedToMe(e.row))) return openBuilder(e.row);
    if (e.kind === 'practice') state.practiceMode[e.row.id] = e.done ? 'reflect' : 'run';
    location.hash = hrefOf(e.kind, e.row.id);
  };
  const rank = e => (e.team === state.teamId ? 0 : 2) + (e.off ? 1 : 0);
  const teamName = id => myTeams().find(t => t.id === id)?.name || 'Team';
  // On a phone, a day with more than one thing opens this list under the week, clashes included.
  const dayList = h('div', { class: 'day-list', id: 'day-list', hidden: true });
  const showDay = (d, evs) => e => {
    const again = dayList.dataset.day === d && !dayList.hidden;
    weekStrip.querySelectorAll('[aria-expanded]').forEach(t => t.setAttribute('aria-expanded', 'false'));
    dayList.hidden = again; dayList.dataset.day = d;
    if (again) return;
    e.currentTarget.setAttribute('aria-expanded', 'true');
    dayList.replaceChildren(h('div', { class: 'day-list-head' }, near(d)), ...[...evs].sort((a, b) => (a.at ?? 1440) - (b.at ?? 1440)).map(ev => h('button', { type: 'button', onclick: openEvent(ev) },
      h('span', { class: 'at' }, ev.off ? 'Off' : ev.at == null ? 'TBD' : timeAt(ev.at)),
      h('span', { class: 'grow' }, h('strong', {}, ev.kind === 'game' ? 'Game ' + (ev.row.opponent ? vs(ev.row) : '') : 'Practice'), h('span', { class: 'muted' }, teamName(ev.team)), !ev.off && others.flag(ev)))));
  };
  const weekStrip = h('div', { class: 'week-strip', role: 'list', 'aria-label': weekName }, [...Array(7)].map((_, k) => isoDay(dayNum(shownWeek) + k)).map(d => {
    const evs = [...ownStrip, ...off, ...others.strip].filter(e => e.on === d).sort((a, b) => rank(a) - rank(b) || (a.at ?? 1440) - (b.at ?? 1440));
    const main = evs[0], theirs = main && main.team !== state.teamId, time = main?.at == null ? '' : timeAt(main.at);
    const short = new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short' });
    const what = main && (main.kind === 'game' ? 'Game ' + vs(main.row) : 'Practice, ' + BLOCKS[main.row.block]);
    const also = main && [...new Set(evs.slice(1).filter(e => e.team !== main.team).map(e => e.team))];
    const top = !main ? '' : theirs ? teamShort(teamName(main.team)) : main.kind === 'game' ? 'Game' : '';
    const line = !main ? '' : main.off ? 'Off' : main.done && main.ok ? '✓' : time || (top ? '' : 'TBD');
    return h('div', { class: 'day-col', role: 'listitem' }, h('div', { class: 'day-name' + (d === today ? ' now' : '') }, d === today ? 'Today' : short),
      h(main ? 'button' : 'div', { type: main ? 'button' : null, class: 'day-tile' + (!main ? ' empty' : main.off ? ' off' : theirs ? ' other' : main.kind === 'game' ? ' is-game' : ' bk-' + main.row.block) + (d === today ? ' today' : '') + (evs.some(e => e.clash) ? ' clash' : ''),
        onclick: !main ? null : evs.length > 1 && !bigScreen.matches ? showDay(d, evs) : openEvent(main), 'aria-expanded': evs.length > 1 && !bigScreen.matches ? 'false' : null, 'aria-controls': evs.length > 1 && !bigScreen.matches ? 'day-list' : null, title: evs.map(e => (many ? teamName(e.team) + ': ' : '') + (e.kind === 'game' ? vs(e.row) : BLOCKS[e.row.block])).join('\n') || null,
        'aria-label': main ? [short, theirs && teamName(main.team), what, main.off ? 'cancelled' : time, main.done && (main.ok ? 'done' : 'waiting on you'), evs.length > 1 && !bigScreen.matches && evs.length - 1 + ' more'].filter(Boolean).join(', ') : null },
        top && h('strong', {}, top), line && h('span', {}, main.off ? h('s', {}, time || 'Practice') : line), main?.off && h('span', {}, 'Off'),
        evs.length > 1 && h('small', { class: 'on-phone' }, '+' + (evs.length - 1)),
        also?.length > 0 && h('small', { class: 'off-phone' }, '+' + also.map(t => teamShort(teamName(t))).join(' ')),
        main && main.done && !main.ok && !main.off && h('span', { class: 'wait-dot', 'aria-hidden': 'true' })));
  }));
  const allWeeks = [...sessions.map(s => mondayOf(s.session_on)), ...live.map(g => mondayOf(g.played_on)), week].sort();
  const step = n => { const to = isoDay(dayNum(shownWeek) + 7 * n); return h('button', { type: 'button', class: 'week-step', 'aria-label': n < 0 ? 'Week before' : 'Week after',
    disabled: n < 0 ? to < allWeeks[0] : to > allWeeks.at(-1), onclick: () => { state.homeWeek = to === week ? null : to; keepPlace(async () => {}); } }, n < 0 ? '‹' : '›'); };
  const range = [shownWeek, isoDay(dayNum(shownWeek) + 6)].map(shortDay).join(' to ');
  // The next game the season builds toward: how long, and how many practices left.
  const target = games.find(g => g.milestone && !g.cancelled && g.played_on >= today);
  const countdown = target && (() => {
    const days = away(target.played_on), left = sessions.filter(s => !isSpecialty(s) && s.session_on >= today && s.session_on < target.played_on && !over(s)).length;
    const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'in ' + (days < 14 ? days + ' days' : Math.round(days / 7) + ' weeks');
    return h('a', { class: 'band-count', href: hrefOf('game', target.id) }, h('span', { 'aria-hidden': 'true' }, '★ '), milestoneName(target) + ' ' + when + ', ' + left + (left === 1 ? ' practice' : ' practices') + ' to go');
  })();
  const band = h('section', { class: 'home-band', 'aria-label': weekName }, story,
    h('div', { class: 'band-week' }, h('div', { class: 'band-row' }, h('span', {}, h('strong', { class: 'on-phone' }, /^Week of/.test(weekName) ? '' : weekName), h('span', {}, range)),
      state.homeWeek && h('button', { type: 'button', class: 'link', onclick: () => { state.homeWeek = null; keepPlace(async () => {}); } }, 'Back'), h('span', { class: 'week-steps' }, step(-1), step(1))), weekStrip, dayList, countdown));

  // ---------- right now
  const coachesFor = s => {
    if (names.size < 2) return '';
    const a = availabilityOf(s, avail, names), label = id => id === state.user.id ? 'You' : who(id);
    const list = rows => rows.map(r => label(r.user_id || r)).join(', '), be = (rows, word) => list(rows) + (rows.length === 1 && label(rows[0].user_id || rows[0]) !== 'You' ? ' is ' : ' are ') + word;
    return [a.in.length && list(a.in), a.maybe.length && 'Maybe ' + list(a.maybe), a.out.length && be(a.out, 'out'), a.none.length && 'No answer: ' + list(a.none)].filter(Boolean).join('. ') + '.';
  };
  const fact = (label, value) => value && h('div', {}, h('dt', {}, label), h('dd', {}, value));
  const facts = (...rows) => rows.some(Boolean) && h('dl', { class: 'now-facts' }, rows);
  const tile = (a, sub, go) => h('button', { type: 'button', class: 'now-tile', onclick: go }, closeUp(a),
    h('span', {}, h('strong', {}, a.name), firstLine(a.headline) && h('span', { class: 'block' }, firstLine(a.headline)), sub && h('span', { class: 'muted block' }, sub)));
  // What to bring into this practice, whichever is newer: the last game's keys at Not yet and what needs work, or what
  // you wrote about the last practice. Only answers your staff can read too. Someone may be looking over your shoulder.
  const dateOf = id => sessions.find(s => s.id === id)?.session_on || '';
  const lastWords = before => [...[gameBefore(live, before)].filter(Boolean).map(g => ({ rows: gameCarry(g, gameNotes.find(n => n.game_id === g.id)), id: g.id, on: g.played_on, game: g })).filter(n => n.rows.length),
    ...fb.filter(f => f.author_id === state.user.id && !f.session_activity_id && (f.needs_work || f.comment || f.went_well)).map(f => ({ text: f.needs_work || f.comment || f.went_well, id: f.session_id, on: dateOf(f.session_id) }))]
    .filter(n => n.on && n.on < before).sort((a, b) => b.on.localeCompare(a.on))[0];
  const lastNote = before => { const n = lastWords(before); return n && h('button', { type: 'button', class: 'now-note', onclick: n.game ? () => openGame(n.id) : reflectOn({ id: n.id }) },
    h('span', { class: 'muted block' }, n.game ? 'From the ' + (n.game.opponent ? n.game.opponent + ' ' : 'last ') + 'game' : 'Last time you wrote'), h('span', { class: 'quote' }, n.game ? gameCarryLines(n.rows) : n.text)); };
  const go = (main, second) => h('div', { class: 'now-go' }, h('button', { type: 'button', class: 'primary', onclick: main[1] }, main[0]),
    second && h('button', { type: 'button', class: 'link', onclick: second[1] }, second[0]));

  // Three activities that fit the practice you haven't planned: this block and level, this week's focus skills first,
  // nothing you ran in the last two weeks. Loads after the page, so Home never waits for the library.
  const ideasFor = s => {
    const box = h('div', { class: 'now-ideas' });
    Promise.all([libraryRows(), standardsRead]).then(([library, standards]) => {
      const age = AGE_BAND[(team().age_group || '').toLowerCase()], areas = focusFor(s, sessions, standards).map(r => r.area);
      const recent = new Set(items.filter(i => { const d = dateOf(i.session_id); return d && Math.abs(dayNum(s.session_on) - dayNum(d)) <= 14; }).map(i => i.activity_id));
      const fits = library.filter(a => inBlock(a, s.block) && a.diagram && !a.retired_at && !recent.has(a.id) && (!a.levels?.length || a.levels.includes(s.level)) && (!age || !a.ages?.length || a.ages.includes(age)));
      const hits = a => (a.skills || []).filter(k => areas.includes(k)).length;
      const turn = a => (a.id + s.id).split('').reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7); // a different three each practice, the same three all day
      const three = fits.sort((a, b) => hits(b) - hits(a) || turn(a) - turn(b)).slice(0, 3);
      if (three.length) box.append(h('div', { class: 'muted' }, 'Ideas that fit'), h('div', { class: 'now-tiles' },
        three.map(a => tile(a, a.minutes && a.minutes + ' min', () => { openBuilder(s); state.peek = a.id; }))));
    }).catch(() => {}); // ideas are extra: no library, no ideas
    return isBlock(s.block) && box;
  };
  const pastPlans = s => {
    const past = sessions.filter(x => x.id !== s.id && x.session_on < today && doing(x).length && !isSpecialty(x)).reverse().sort((a, b) => (b.block === s.block) - (a.block === s.block)).slice(0, 12);
    if (!past.length || !isHead()) return null;
    const pick = h('select', { 'aria-label': 'Past practice to start from' }, past.map(x => h('option', { value: x.id }, dayName(x.session_on) + ' · ' + (x.title || BLOCKS[x.block]))));
    return h('details', { class: 'now-past' }, h('summary', {}, 'Start from a past practice'), h('div', { class: 'row' }, pick,
      h('button', { type: 'button', class: 'secondary', onclick: e => { e.target.disabled = true; const from = past.find(x => x.id === pick.value);
        act(async () => { await copyPlanTo(from, s, doing(from)); openBuilder(s); }, 'Copied. Change anything you like.'); } }, 'Use this plan')));
  };

  // The date is said once, here, so the title can say what the practice is about.
  const whenLine = (on, at, place) => [[near(on) === dayName(on) || Math.abs(away(on)) > 1 ? weekday(on) + ', ' + shortDay(on) : near(on), at && clock(at)].filter(Boolean).join(', '), place].filter(Boolean).join(' · ');
  const practiceNow = s => {
    const acts = doing(s), mins = acts.reduce((n, i) => n + minutesFor(i), 0), isToday = s.session_on === today;
    const rule = ruleOf(s), slot = rule?.start_time && rule?.end_time ? minutesAt(rule.end_time) - minutesAt(rule.start_time) : 0;
    const head = title => [h('div', { class: 'now-when' }, whenLine(s.session_on, startsAt(s), rule?.location)),
      h('h2', {}, title || s.title || (BLOCKS[s.block] || 'Practice').split(' · ').at(-1))];
    const state_ = text => h('p', { class: 'now-state' }, text);
    const rsvp = !avail.some(r => r.session_id === s.id && r.user_id === state.user.id) && rsvpPill(s, avail, names);
    const flag = many && others.flag(ownEvents.find(e => e.row === s) || {});
    const planned = acts.length + (acts.length === 1 ? ' activity' : ' activities') + (mins ? ', ' + mins + ' min' : '');
    const count = acts.length + (acts.length === 1 ? ' activity' : ' activities');
    if (s.published_at) {
      // Clock time each activity starts. Stations share theirs.
      const at = new Map(); let t = minutesAt(startsAt(s));
      for (const u of segmentsOf(acts)) { for (const i of u.stations || [u.item]) at.set(i.id, t); if (t !== null) t += segmentMinutes(u); }
      const yours = !isHead() && acts.filter(i => i.owner_id === state.user.id);
      if (yours?.length) {
        const i = yours[0], a = i.activities, ask = firstAsk(a.coaching_points), rest = acts.filter(x => x !== i);
        const named = x => x.activities.name + (at.get(x.id) != null ? ' at ' + timeAt(at.get(x.id)) : '');
        return { cls: 'lead', el: [head('You lead ' + named(i)), flag, h('div', { class: 'now-lead' }, a.diagram && closeUp(a), h('div', {},
          firstLine(a.headline) && h('p', { class: 'big' }, firstLine(a.headline)), h('p', {}, firstLine(a.action_line) || a.objective),
          ask && h('p', {}, h('span', { class: 'muted' }, 'Ask: '), ask), h('p', {}, h('span', { class: 'muted' }, 'Set up: '), [sizeText(a), a.equipment && a.equipment.replace(/\s*·\s*/g, ', ')].filter(Boolean).join('. ') || 'See the activity'))),
          yours.length > 1 && h('p', {}, h('span', { class: 'muted' }, 'You also lead: '), yours.slice(1).map(named).join(', ')),
          rest.length > yours.length - 1 && h('p', { class: 'now-rest' }, h('span', { class: 'muted' }, 'The rest: '), rest.filter(x => !yours.includes(x)).map(named).join(', ')), rsvp], btn: go([isToday || onDemoTeam(s.team_id) ? 'Run it' : 'Open the plan', runIt(s)]) };
      }
      const shown = [...acts.filter(i => flexible(i)), ...acts].filter((i, n, all) => all.indexOf(i) === n).slice(0, 3).sort((a, b) => acts.indexOf(a) - acts.indexOf(b));
      const more = acts.filter(i => !shown.includes(i)).map(i => i.activities.name);
      return { el: [head(), state_(acts.length ? ['Ready', count, mins && mins + ' min'].filter(Boolean).join(' · ') : 'Published, no activities'), flag,
        shown.length > 0 && h('div', { class: 'now-tiles' }, shown.map(i => tile(i.activities, [minutesFor(i) && minutesFor(i) + ' min', i.owner_id ? (i.owner_id === state.user.id ? 'you lead' : who(i.owner_id) + ' leads') : ''].filter(Boolean).join(', '), runIt(s)))),
        facts(fact('Also', more.join(', ')), fact('Bring', bringList(acts.map(i => i.activities))), fact('Coaches', coachesFor(s))), lastNote(s.session_on), rsvp],
        btn: go([isToday || onDemoTeam(s.team_id) ? 'Run it' : 'Open the plan', runIt(s)], isHead() ? ['Change the plan', () => openBuilder(s)] : mineTeam && ['Suggest an activity', () => openBuilder(s)]) };
    }
    if (canBuild(s)) {
      const empty = !acts.length, day = Math.abs(away(s.session_on)) < 7 ? weekday(s.session_on) : shortDay(s.session_on);
      return { el: [head(), state_(empty ? ['Not planned yet', slot && slot + ' min to fill'].filter(Boolean).join(' · ') : ['Draft', count, mins && (slot ? mins + ' of ' + slot : mins) + ' min'].filter(Boolean).join(' · ')), flag, lastNote(s.session_on),
        empty ? ideasFor(s) : h('div', { class: 'now-ideas' }, h('div', { class: 'muted' }, 'In your plan' + (acts.length > 3 ? ', first 3 of ' + acts.length : '')), h('div', { class: 'now-tiles' }, acts.slice(0, 3).map(i => tile(i.activities, minutesFor(i) && minutesFor(i) + ' min', () => openBuilder(s))))), rsvp, empty && pastPlans(s)],
        btn: go([empty ? 'Plan ' + day : 'Finish ' + day + '’s plan', () => openBuilder(s)], isToday && !empty && ['Run it as it is', runIt(s)]) };
    }
    const waiting = assignedToMe(s) ? 'You sent this to your head coach.' : s.assigned_to ? who(s.assigned_to) + (s.submitted_at ? ' built this one.' : ' is building this one.') : s.review_until ? 'In review. Your head coach wants your feedback.' : 'Your head coach is still building it.';
    return { el: [head(), state_(waiting + (acts.length ? ' ' + planned + ' so far.' : '')), flag, lastNote(s.session_on), rsvp],
      btn: isHead() ? go([s.submitted_at ? 'Review the plan' : 'See progress', () => openBuilder(s)]) : assignedToMe(s) ? go(['See what you sent', () => openBuilder(s)])
        : mineTeam ? go([s.review_until ? 'Review the plan' : 'Suggest an activity', () => openBuilder(s)]) : go(['Open the practice', runIt(s)]) };
  };
  const reflectNow = s => {
    const row = rowFor(s.session_on), ran = doing(s).map(i => i.activities.name), next = ahead.find(e => e.kind === 'practice');
    // The question only when the week runs on the guide's words. A coach's own words get a plain one.
    const ask = !row?.developing && isBlock(s.block) && GUIDE[s.block].ask;
    const list = ran.length > 1 ? ran.slice(0, -1).join(', ') + ' and ' + ran.at(-1) : ran[0];
    return { el: [h('div', { class: 'now-when' }, near(s.session_on) + '’s practice'), h('h2', {}, ask || 'How did it go?'), list && h('p', {}, 'You ran ' + list + '.'),
      next && h('p', { class: 'muted' }, 'What you write shows up when you plan ' + (Math.abs(away(next.on)) < 7 ? weekday(next.on) : 'the next one') + '.')],
      btn: go(['Reflect on ' + (away(s.session_on) === 0 ? 'today' : weekday(s.session_on)), reflectOn(s)], next && canBuild(next.row) && !next.row.published_at && ['Plan ' + weekday(next.on) + ' first', () => openBuilder(next.row)]) };
  };
  const gameNow = g => {
    const keys = (g.keys || []).filter(Boolean), isToday = g.played_on === today, row = rowFor(g.played_on);
    return { el: [h('div', { class: 'now-when' }, whenLine(g.played_on, g.kickoff, g.location)),
      h('h2', {}, (g.milestone ? '★ ' : '') + (g.opponent || 'Game') + ({ home: ' at home', away: ' away' }[g.venue] || '')),
      keys.length > 0 ? [h('div', { class: 'muted' }, 'Keys to the game'), h('ol', { class: 'now-keys' }, keys.map(k => h('li', {}, k)))] : h('p', { class: 'now-state' }, isHead() ? 'No keys yet. Pick up to three for the players.' : 'No keys set yet.'),
      row?.watch && facts(fact('Watch for', row.watch))], btn: go([isToday ? 'Open game day' : keys.length || !isHead() ? 'Open the game' : 'Set the keys', open('game', g.id)]) };
  };
  const scoreNow = g => ({ el: [h('div', { class: 'now-when' }, near(g.played_on) + '’s game'), h('h2', {}, 'How did it go ' + (g.opponent ? 'against ' + g.opponent : 'today') + '?')], btn: go(['Add the score', open('game', g.id)]) });
  const card = !now ? { el: [h('div', { class: 'now-when' }, 'Nothing coming up'), h('h2', {}, 'No practices or games ahead')], btn: go(['Open the season', () => goTo('season')]) }
    : now.look ? (now.kind === 'game' ? scoreNow(now.row) : reflectNow(now.row)) : now.kind === 'game' ? gameNow(now.row) : practiceNow(now.row);
  // On a phone at the field the button comes right after the title; planning reads first (see app.css).
  const nowCard = h('section', { class: 'card now-card ' + (card.cls || '') + (now && now.kind === 'practice' && !now.look && canBuild(now.row) && !now.row.published_at ? ' planning' : ''), 'aria-label': 'Right now' }, card.el, card.btn);

  // ---------- beside it: what's waiting on you, your staff, your sketch
  const allNeeds = [...needs.map(el => ({ team: state.teamId, el })), ...others.needs];
  const LIMIT = 3, shownNeeds = state.homeNeedsAll ? allNeeds : allNeeds.slice(0, LIMIT);
  const groups = many ? myTeams().map(t => [t, shownNeeds.filter(n => n.team === t.id)]).filter(([, r]) => r.length) : [[team(), shownNeeds]];
  const waiting = allNeeds.length > 0 && h('section', { class: 'side-part needs-card' }, h('h2', {}, 'Waiting on you'),
    groups.map(([t, rows]) => h('div', { class: 'need-group' }, many && h('span', { class: 'team-tag' }, h('span', { class: 'dot ttbg' + teamTone(t.id), 'aria-hidden': 'true' }), t.name), rows.map(n => n.el))),
    allNeeds.length > LIMIT && !state.homeNeedsAll && h('button', { type: 'button', class: 'link see-all', onclick: () => { state.homeNeedsAll = true; keepPlace(async () => {}); } }, 'See all ' + allNeeds.length));
  // Practices out with an assistant, this week or later, so both coaches can see where they stand.
  const assignedList = handed.filter(s => (isHead() || assignedToMe(s)) && s !== now?.row);
  const assigned = assignedList.length > 0 && h('section', { class: 'side-part assigned-list' }, h('h2', {}, isHead() ? 'Assigned practices' : 'Your assigned practices'),
    assignedList.map(s => h('button', { type: 'button', class: 'assigned-row', onclick: () => openBuilder(s) },
      h('span', {}, h('strong', {}, dayName(s.session_on)), h('span', { class: 'muted block' }, isHead() ? who(s.assigned_to) : BLOCKS[s.block])),
      h('span', { class: 'state-pill ' + stateClass(planState(s, items)) }, s.submitted_at ? (isHead() ? 'Ready for review' : 'With head coach') : 'Building'))));
  // The latest from another coach, only while it's fresh. Writing something new happens in the feed.
  const post = (await homePostsRead).find(p => p.author_id !== state.user.id && dayNum(today) - dayNum(p.created_at.slice(0, 10)) <= 7 && (p.body || p.activities?.name || p.link));
  const staff = post && (() => {
    const by = post.profiles?.display_name || who(post.author_id), key = 'reply-' + post.id, count = (post.post_comments || []).length;
    const box = draftBox(key, 'input', { maxLength: 2000, 'aria-label': 'Reply to ' + by, placeholder: 'Reply' });
    const form = h('form', { class: 'reply', hidden: !state.drafts.get(key), onsubmit: e => { e.preventDefault(); const body = box.value.trim();
      if (body) keepPlace(async () => { await q(db.from('post_comments').insert({ post_id: post.id, team_id: post.team_id, body })); state.drafts.delete(key); }, 'Reply sent.'); } }, box, h('button', { class: 'secondary small' }, 'Send'));
    return h('section', { class: 'side-part staff-post' }, h('h2', {}, post.club ? 'From the club' : 'From your staff'), h('div', { class: 'staff-row' }, avatar(post.author_id, by), h('div', { class: 'grow' }, h('strong', {}, by),
      h('div', { class: 'staff-words' }, post.body || (post.activities?.name ? 'Shared ' + post.activities.name : 'Shared a link')),
      h('div', { class: 'row' }, mineTeam && h('button', { type: 'button', class: 'link', onclick: e => { form.hidden = false; e.target.hidden = true; box.focus(); } }, 'Reply'),
        h('button', { type: 'button', class: 'link', onclick: () => goTo('feed') }, count ? count + (count === 1 ? ' reply' : ' replies') : 'Open the feed')), form)));
  })();
  // After you look back, or on a day with something on: the one after it. And your other team, if it also has something today.
  const lineFor = (label, text, act_) => h('button', { type: 'button', class: 'side-line', onclick: act_ }, h('span', { class: 'muted block' }, label), h('strong', {}, text));
  const nextLine = upNext && (now.look || now.on === today) && (() => { const s = upNext.row, g = upNext.kind === 'game';
    return lineFor(['Next: ' + near(upNext.on), upNext.at && clock(upNext.at)].filter(Boolean).join(', '), g ? 'Game ' + vs(s) : s.published_at ? (s.title || BLOCKS[s.block]) : canBuild(s) ? (doing(s).length ? 'Draft' : 'Not planned yet') : planState(s, items) === 'In review' ? 'In review' : 'Still being built',
      g ? open('game', s.id) : canBuild(s) ? () => openBuilder(s) : runIt(s)); })();
  const otherToday = others.strip.filter(e => e.on === today && !e.done).map(e => lineFor(['Also today', e.at != null && timeAt(e.at)].filter(Boolean).join(', '), teamName(e.team) + (e.kind === 'game' ? ', game' : ''), openEvent(e)));
  // The weekly check-in, only in a week the team is actually training or playing.
  const active = [...sessions.map(s => s.session_on), ...live.map(g => g.played_on)].some(d => mondayOf(d) === nowWeek);
  const checkin = checkinCard(active && await checkinRead);
  const lines = [...otherToday, nextLine].filter(Boolean);

  const nextText = e => e && [near(e.on), e.at && clock(e.at)].filter(Boolean).join(', ') + '. ';
  state.head = { title: new Date(today + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }),
    sub: [weekNo > 0 && 'Week ' + weekNo + ' of ' + seasonWeeks.length, phase?.name].filter(Boolean).join(' · '),
    menu: teamMenu(t => { const e = t.id === state.teamId ? ahead[0] : others.next(t.id); if (!e) return t.role === 'view' ? '' : 'Nothing coming up.';
      const has = e.kind === 'practice' && (t.id === state.teamId ? doing(e.row).length : e.items.some(i => i.status === 'approved'));
      return nextText(e) + (e.kind === 'game' ? 'Game.' : e.row.published_at ? 'Ready.' : has ? 'Draft.' : 'Not planned.'); }) };
  return h('div', { class: 'home home-week' }, band, banner, lookBack,
    h('div', { class: 'home-cols' }, nowCard,
      h('aside', { class: 'home-side' }, waiting, await triesCard(), checkin, assigned, staff, lines.length > 0 && h('section', { class: 'side-part side-lines' }, lines), homeDraft(await draftsRead))));
}
