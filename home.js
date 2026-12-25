'use strict';
// Home: today, the season at a glance, what needs you, what is coming up, and the coaches' feed.

const goTo = tab => { closeDetail(); state.tab = tab; state.flash = null; window.scrollTo(0, 0); render(); };
const linkTo = (text, tab) => h('button', { type: 'button', class: 'link', onclick: () => goTo(tab) }, text);

async function homeView() {
  const mineTeam = onTeam();
  const today = todayIso();
  const of = table => db.from(table).select('*').eq('team_id', state.teamId);
  const draftsRead = early(mineTeam ? loadIdeas() : Promise.resolve([]));
  const bannerRead = early(setupBanner()), homePostsRead = early(loadPosts({ limit: 4 }));
  const seasonRead = early(q(of('seasons').order('starts_on', { ascending: false }))), standardsRead = early(loadStandards());
  const postsRead = early(mineTeam ? q(db.from('posts').select('*,profiles(display_name),activities(name),post_comments(*),post_reactions(*)')
    .eq('team_id', state.teamId).eq('club', false).order('created_at', { ascending: false }).limit(5)) : Promise.resolve([]));
  const namesRead = early(coachNames());
  const phasesRead = early(q(of('season_phases').order('starts_on')));
  const checkinRead = early(loadCheckin().catch(() => null)); // not worth blocking Home
  const asksRead = isHead() ? q(db.rpc('pending_links')).catch(() => []) : []; // not worth blocking Home
  const [allSessions, games, items, focus, rules, fb] = await Promise.all([
    q(of('planned_sessions').order('session_on')), q(of('games').order('played_on')),
    q(db.from('session_activities').select('*,activities(*)').eq('team_id', state.teamId).order('created_at')),
    q(of('week_focus')), q(of('schedule_rules')), q(of('feedback')), loadSeen()]);
  const sessions = allSessions.filter(s => !s.cancelled); // a cancelled practice is off Home
  // Only notes Reflections can show: this season's practices (the season of the latest practice so far).
  const nowSeason = sessions.filter(s => s.session_on <= todayIso()).pop()?.season_id;
  const seasonIds = new Set(sessions.filter(s => s.season_id === nowSeason).map(s => s.id));
  const newNotes = unseenNotes(fb.filter(f => seasonIds.has(f.session_id))).length;
  // One read covers every practice Home asks about: this week's and all that are coming.
  const availRead = early(loadAvailability(sessions.filter(s => s.session_on >= mondayOf(today)).map(s => s.id)));
  const reviewIds = sessions.filter(s => s.review_until && !s.published_at && s.session_on >= today).map(s => s.id);
  const reviewsRead = early(reviewIds.length ? q(db.from('plan_reviews').select('session_id,author_id,kind,handled_at').in('session_id', reviewIds)) : Promise.resolve([]));
  const weekTitlesRead = early(homePostsRead.then(weekTitlesFor));
  const posts = await postsRead;
  const names = await namesRead;
  const who = id => names.get(id) || 'Coach';

  const sub = new Date(today + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  state.head = { title: 'Home', sub, action: sketchButton() };
  if (!sessions.length && !games.length) {
    return [await bannerRead || h('div', { class: 'card' }, h('p', {}, isHead() ? 'Your season has no practices yet.' : 'No plan yet.'),
      isHead() && linkTo('Set up the season', 'season')), homeDraft(await draftsRead)];
  }

  const now = new Date().toTimeString().slice(0, 5);
  // A practice or game today only counts as done once it has started.
  const startsAt = s => sessionRule(s, rules)?.start_time;
  const started = s => s.session_on < today || (s.session_on === today && (!startsAt(s) || startsAt(s).slice(0, 5) <= now));
  const kickedOff = g => g.played_on < today || (g.played_on === today && g.kickoff && g.kickoff.slice(0, 5) <= now);
  const scored = g => g.our_score !== null && g.our_score !== undefined;
  const live = games.filter(g => !g.cancelled);
  const vs = g => (g.opponent ? 'vs ' + g.opponent : 'Game');
  const dayName = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const venue = g => ({ home: 'Home', away: 'Away', neutral: 'Neutral' }[g.venue]);
  const doing = s => inOrder(items.filter(i => i.session_id === s.id && i.status === 'approved'));
  const wordsFor = s => weekWords(focus.find(f => f.season_id === s.season_id && f.week_of === mondayOf(s.session_on)), s);

  // Practice or game day: it sits on top.
  const todayCards = [
    ...sessions.filter(s => s.session_on === today).map(s => h('div', { class: 'card today-card tap', onclick: openOnTap('practice', s.id) },
      h('div', { class: 'grow' },
        h('div', { class: 'label' }, ['Today', startsAt(s) && clock(startsAt(s)), isSpecialty(s) ? 'Specialty' : 'Practice', !s.published_at && planState(s, items)].filter(Boolean).join(' · ')),
        h('h3', {}, s.title || BLOCKS[s.block]),
        h('div', {}, s.aim || wordsFor(s).developing),
        h('div', { class: 'muted' }, doing(s).map(i => i.activities?.name).filter(Boolean).join(' · ') || 'No activities picked yet.'),
        doing(s).some(i => i.owner_id === state.user.id) && h('div', { class: 'yours' }, 'Yours: ' + doing(s).filter(i => i.owner_id === state.user.id).map(i => i.activities?.name).join(', '))),
      h('a', { class: 'go', href: hrefOf('practice', s.id) }, 'Open practice'))),
    ...live.filter(g => g.played_on === today).map(g => h('div', { class: 'card today-card tap', onclick: openOnTap('game', g.id) },
      h('div', { class: 'grow' },
        h('div', { class: 'label' }, ['Today', g.kickoff && clock(g.kickoff), 'Game'].filter(Boolean).join(' · ')),
        h('h3', {}, vs(g)),
        scored(g) && h('div', { class: 'big' }, result(g) + ' ' + g.our_score + ' to ' + g.their_score),
        h('div', { class: 'muted' }, [venue(g), g.location].filter(Boolean).join(' · '))),
      h('a', { class: 'go', href: hrefOf('game', g.id) }, 'Open game')))];

  // At a glance.
  function result(g) { return g.our_score > g.their_score ? 'W' : g.our_score < g.their_score ? 'L' : 'D'; }
  const lastFive = live.filter(scored).slice(-5);
  const nextGame = live.find(g => !scored(g) && !kickedOff(g));
  const nextDay = [...sessions.map(s => s.session_on), ...live.map(g => g.played_on)].filter(d => d >= today).sort()[0];
  const week = mondayOf(nextDay || today);
  // The week: This week, or Next to look ahead.
  const shownWeek = state.homeNext ? new Date(new Date(week + 'T12:00').getTime() + 7 * 864e5).toISOString().slice(0, 10) : week;
  const inWeek = d => mondayOf(d) === shownWeek;
  const weekSessions = sessions.filter(x => inWeek(x.session_on));
  const weekGames = live.filter(g => inWeek(g.played_on));
  // With more than one team: the other teams' week joins in, with clash flags across all of them.
  const many = manyTeams();
  const ownEvents = [...weekSessions.map(x => ({ kind: 'practice', row: x, team: state.teamId, on: x.session_on, at: minutesAt(startsAt(x)),
      span: spanOf(minutesAt(startsAt(x)), minutesAt(sessionRule(x, rules)?.end_time), 90) })),
    ...weekGames.map(g => ({ kind: 'game', row: g, team: state.teamId, on: g.played_on, at: minutesAt(g.kickoff), span: spanOf(minutesAt(g.kickoff), null, 120) }))];
  const othersRead = early(many ? otherTeamsWeek(shownWeek, ownEvents) : Promise.resolve({ cards: [], needs: [], flag: () => null, strip: [] }));
  const first = sessions.find(s => mondayOf(s.session_on) === week && isBlock(s.block)) || sessions.find(s => mondayOf(s.session_on) === week);
  const theme = focus.find(f => f.week_of === week)?.focus || (first && BLOCKS[first.block]);
  const glance = h('div', { class: 'card glance' },
    h('div', {}, h('div', { class: 'label' }, 'Last ' + lastFive.length),
      lastFive.length ? h('div', { class: 'pair' }, lastFive.map(g => h('a', { class: 'result ' + result(g), href: hrefOf('game', g.id),
        title: vs(g) + ' · ' + shortDate(g.played_on), 'aria-label': result(g) + ' ' + vs(g) + ' ' + shortDate(g.played_on) }, result(g))))
        : h('div', { class: 'muted' }, '0 games scored.')),
    h('div', {}, h('div', { class: 'label' }, 'Next game'),
      nextGame ? [h('a', { class: 'open', href: hrefOf('game', nextGame.id) }, h('strong', {}, dayName(nextGame.played_on) + ' ›')),
        h('div', { class: 'muted' }, [vs(nextGame), nextGame.kickoff && clock(nextGame.kickoff), venue(nextGame)].filter(Boolean).join(' · '))]
        : h('div', { class: 'muted' }, 'None scheduled.')),
    h('div', {}, h('div', { class: 'label' }, 'This week’s focus'),
      theme ? h('button', { type: 'button', class: 'name big', onclick: () => openWeek(week) }, theme)
        : h('div', { class: 'muted' }, 'Nothing planned.')));

  // Needs your attention. One row each, one button each.
  // Each need is one chip: what it is, tap to do it. The detail shows on hover.
  const need = (title, detail, label, go) => h('button', { type: 'button', class: 'need-chip', title: detail, onclick: go }, title + ' ›');
  const open = (kind, id) => () => { location.hash = hrefOf(kind, id); };
  const shownWeekFor = () => state.homeNext ? null : mondayOf(nextDay || today);
  const answered = s => fb.some(f => f.session_id === s.id && !f.session_activity_id && f.author_id === state.user.id);
  const toReflect = mineTeam ? sessions.filter(s => started(s) && dayNum(s.session_on) >= dayNum(today) - 3 && !answered(s)).reverse() : [];
  const requests = items.filter(i => i.status === 'requested' && i.requested_by !== state.user.id)
    .map(i => ({ item: i, session: sessions.find(s => s.id === i.session_id) }))
    .filter(r => r.session && r.session.session_on >= today && (isHead() ? !(r.session.assigned_to && !r.session.submitted_at && !r.session.published_at)
      : assignedToMe(r.session) && !r.session.published_at && !r.session.submitted_at))
    .sort((a, b) => a.session.session_on.localeCompare(b.session.session_on));
  const unscored = isHead() ? live.filter(g => !scored(g) && kickedOff(g)) : [];
  // Head coach: a coach said Out but still leads activities in an upcoming practice.
  const soon = isHead() ? sessions.filter(s => s.session_on >= today && dayNum(s.session_on) <= dayNum(today) + AVAIL_DAYS) : [];
  const avail = await availRead;
  const outNeeds = soon.flatMap(s => outLeaders(s, items, avail, names).filter(o => o.id !== state.user.id).map(o => ({ s, o })));
  // Assigned practices: the assistant's to build, or waiting for the head coach.
  const handed = sessions.filter(s => s.assigned_to && !s.published_at && s.session_on >= today);
  const toBuild = isHead() ? [] : handed.filter(s => assignedToMe(s) && !s.submitted_at);
  const toPublish = isHead() ? handed.filter(s => s.submitted_at) : [];
  const drafts = isHead() ? sessions.filter(s => !s.published_at && !s.review_until && !s.assigned_to && s.session_on >= today && dayNum(s.session_on) <= dayNum(today) + 7) : [];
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
    // This week's practices to reflect on show in Earlier this week instead.
    toReflect.filter(s => mondayOf(s.session_on) !== shownWeekFor()).map(s => need('Reflect on ' + shortDate(s.session_on), BLOCKS[s.block], 'Reflect', () => { state.practiceMode[s.id] = 'reflect'; open('practice', s.id)(); })),
    requests.map(({ item, session }) => need(who(item.requested_by) + ' asked to add ' + (item.activities?.name || 'an activity'),
      'For ' + shortDate(session.session_on), 'Review', () => openBuilder(session))),
    unscored.length ? need(unscored.length === 1 ? 'Add the score: ' + vs(unscored[0]) : unscored.length + ' scores to add', '', 'Add score', open('game', unscored[0].id)) : [],
    outNeeds.map(({ s, o }) => need(o.name + ' can\'t make ' + shortDate(s.session_on), 'Leads ' + o.items.join(', '), 'Reassign', () => openBuilder(s))),
    answerNeed || [],
    toReview.map(s => need('Review the plan for ' + shortDate(s.session_on), 'Feedback by ' + by(s), 'Review', () => openBuilder(s))),
    concerns.map(s => need('A concern on ' + shortDate(s.session_on), 'It won\'t publish until it\'s handled', 'Open', () => openBuilder(s))),
    drafts.length ? need(drafts.length + (drafts.length === 1 ? ' practice' : ' practices') + ' still in draft', 'In the next 7 days', 'Open', () => openBuilder(drafts[0])) : []].flat();
  // Nothing waiting: no strip at all.
  // Four at most until you ask for the rest, so the week stays near the top on a phone.
  const attention = false && needs.length > 0 && h('div', { class: 'needs-strip', role: 'list', 'aria-label': 'Needs you' },
    state.homeNeedsAll ? needs : needs.slice(0, 4),
    needs.length > 4 && !state.homeNeedsAll && h('button', { type: 'button', class: 'need-chip more', onclick: () => { state.homeNeedsAll = true; render(); } }, '+ ' + (needs.length - 4) + ' more'));

  // Coming up: the next few after today.
  const coming = [
    ...sessions.filter(s => s.session_on > today).map(s => [s.session_on, h('div', { class: 'card day tap', onclick: openOnTap('practice', s.id) },
      h('div', { class: 'label' }, [dayName(s.session_on), startsAt(s) && clock(startsAt(s)), isSpecialty(s) ? 'Specialty' : 'Practice'].filter(Boolean).join(' · ')),
      h('h3', {}, h('a', { class: 'open', href: hrefOf('practice', s.id) }, (s.title || BLOCKS[s.block]) + ' ›')),
      h('div', { class: 'muted' }, [s.title && BLOCKS[s.block], isBlock(s.block) && LEVELS[s.level], !s.published_at && planState(s, items)].filter(Boolean).join(' · ')))]),
    ...live.filter(g => g.played_on > today).map(g => [g.played_on, h('div', { class: 'card day tap', onclick: openOnTap('game', g.id) },
      h('div', { class: 'label' }, [dayName(g.played_on), g.kickoff && clock(g.kickoff), 'Game'].filter(Boolean).join(' · ')),
      h('h3', {}, h('a', { class: 'open', href: hrefOf('game', g.id) }, vs(g) + ' ›')),
      h('div', { class: 'muted' }, [venue(g), g.location].filter(Boolean).join(' · ')))])]
    .sort((a, b) => a[0].localeCompare(b[0])).slice(0, 4).map(([, card]) => card);

  // The coaches' feed. A phone shows the latest line only; bigger screens can post and react here.
  const said = p => p.body || p.activities?.name || p.link || '';
  const ago = at => { const days = dayNum(today) - dayNum(at.slice(0, 10));
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : shortDate(at.slice(0, 10)); };
  const box = draftBox('home-post-' + state.teamId, 'textarea', { rows: 2, maxLength: 2000, 'aria-label': 'Say something' });
  const say = h('form', { class: 'say', onsubmit: e => {
      e.preventDefault();
      const body = box.value.trim();
      if (body) keepPlace(async () => {
        await q(db.from('posts').insert({ team_id: state.teamId, body }));
        state.drafts.delete('home-post-' + state.teamId);
      });
    } },
    h('label', {}, 'Say something', box),
    h('button', { class: 'primary' }, 'Post'));
  const fresh = posts.filter(p => dayNum(p.created_at.slice(0, 10)) >= dayNum(today) - 10);
  // A quiet staff, or a coach on their own, gets one line in place of an empty column.
  const quiet = !fresh.length;
  // The feed on Home: post from here, and see the latest from your staff and the club, labeled.
  const homePosts = await homePostsRead;
  const homeWeekTitles = await weekTitlesRead;
  const feed = h('aside', { class: 'home-feed' },
    h('div', { class: 'label' }, 'Feed'),
    postComposer({ key: 'home-' + state.teamId, week: mondayOf(nextDay || today), placeholder: 'Say something…' }),
    homePosts.length ? homePosts.map(p => postCard(p, { names, compact: true, weekTitles: homeWeekTitles }))
      : h('p', { class: 'muted' }, names.size > 1 ? 'Quiet lately. Say something to your coaches.' : 'Nothing posted yet.'),
    linkTo('Open the feed ›', 'feed'));
  const latest = mineTeam && posts[0];
  const latestLine = latest && h('button', { type: 'button', class: 'latest', onclick: () => goTo('feed') },
    h('strong', {}, (latest.profiles?.display_name || 'Coach') + ': '), said(latest) + ' ›');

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
  // The next game the season builds toward: how long, and how many practices left.
  const target = games.find(g => g.milestone && !g.cancelled && g.played_on >= today);
  const countdown = target && (() => {
    const days = dayNum(target.played_on) - dayNum(today);
    const left = sessions.filter(s => !isSpecialty(s) && s.session_on >= today && s.session_on < target.played_on).length;
    const when = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days < 14 ? days + ' days' : Math.round(days / 7) + ' weeks';
    return h('div', { class: 'card callout gold countdown tap', onclick: openOnTap('game', target.id) },
      h('div', { class: 'label' }, '★ Building toward'),
      h('h3', {}, h('a', { class: 'open', href: hrefOf('game', target.id) }, milestoneName(target) + ' ›')),
      h('div', { class: 'muted' }, [when, shortDay(target.played_on), left === 1 ? '1 practice to go' : left + ' practices to go'].join(' · ')));
  })();
  const standardsAll = await standardsRead;
  const weekFirst = weekSessions.find(x => isBlock(x.block)) || weekSessions[0];
  const weekRow = weekFirst && focus.find(f => f.season_id === weekFirst.season_id && f.week_of === shownWeek);
  const words = weekFirst && weekWords(weekRow, weekFirst);
  const phases = weekFirst ? (await phasesRead).filter(p => p.season_id === weekFirst.season_id) : [];
  const phase = phases.find(p => p.starts_on <= shownWeek && (!p.ends_on || p.ends_on >= shownWeek));
  const seasonWeeks = weekFirst ? [...new Set(sessions.filter(x => x.season_id === weekFirst.season_id).map(x => mondayOf(x.session_on)))].sort() : [];
  const weekNo = seasonWeeks.indexOf(shownWeek) + 1;
  const title = weekRow?.focus || (weekFirst ? BLOCKS[weekFirst.block] : 'This week');
  // The theme lives in the story band; the page title is just the week.
  state.head = { title: 'My week', sub: [weekNo > 0 && 'Week ' + weekNo + ' of ' + seasonWeeks.length, phase?.name, weekFirst && isBlock(weekFirst.block) && BLOCKS[weekFirst.block]].filter(Boolean).join(' · ') || sub, action: sketchButton() };
  // Home jumps to the week of the team's next practice or game. Say so when that isn't this week.
  const nowWeek = mondayOf(today), jumped = week !== nowWeek;
  const weekOfLabel = w => 'Week of ' + new Date(w + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const shownLabel = !jumped ? (state.homeNext ? 'Next week' : 'This week') : weekOfLabel(shownWeek) + (state.homeNext ? '' : ' · next up');
  const weekSwitch = h('div', { class: 'week-switch' }, [[false, jumped ? 'Next up' : 'This week'], [true, jumped ? 'Week after' : 'Next']].map(([next, label]) =>
    h('button', { type: 'button', class: 'chip', 'aria-pressed': String(!!state.homeNext === next), onclick: () => { state.homeNext = next; render(); } }, label)));

  // The week's story: what we develop and why, the focus skills. Changing it happens in Session Builder.
  const blocksThisWeek = [...new Set(weekSessions.filter(x => isBlock(x.block)).map(x => x.block))];
  const skillsOf = b => { const x = weekSessions.find(y => y.block === b); return x ? focusFor(x, sessions, standardsAll).map(r => r.area) : []; };
  const story = weekFirst && h('div', { class: 'card week-story-home' },
    h('div', { class: 'eyebrow caps' }, state.homeNext || jumped ? 'That week’s intention' : 'This week’s intention'),
    h('h2', {}, title),
    // One theme for the week; every block its practices work on is named under it.
    blocksThisWeek.length > 0 && h('div', { class: 'week-blocks' }, blocksThisWeek.map(b => h('span', { class: 'bk bk-' + b },
      BLOCKS[b] + ' · ' + LEVELS[weekSessions.find(x => x.block === b).level]))),
    h('p', { class: 'big-line' }, words.developing || (isHead() ? h('button', { type: 'button', class: 'link', onclick: () => openWeek(shownWeek) }, 'Write what this week develops ›') : '–')),
    h('div', { class: 'part-why' }, h('div', { class: 'label' }, 'Why it matters'), h('p', {}, words.why || '–')),
    // Picked skills fold away so the intention leads. A block still waiting for its skills keeps its link in sight.
    blocksThisWeek.some(b => skillsOf(b).length) && h('details', { class: 'focus-fold' }, h('summary', {}, 'Focus skills'),
      blocksThisWeek.filter(b => skillsOf(b).length).map(b => h('div', {}, blockShort(b) + ': ' + skillsOf(b).join(', ')))),
    (!blocksThisWeek.length || isHead() && blocksThisWeek.some(b => !skillsOf(b).length)) && h('div', {}, h('div', { class: 'label' }, 'Focus skills'), blocksThisWeek.length ? blocksThisWeek.map(b => {
      const k = skillsOf(b);
      return k.length ? null
        : isHead() ? h('div', { class: 'muted' }, blockShort(b) + ': ', h('button', { type: 'button', class: 'link', onclick: () => openWeek(shownWeek) }, 'pick focus skills ›')) : null;
    }) : h('div', { class: 'muted' }, 'No block practices this week.')),
    weekRow?.watch && h('div', {}, h('div', { class: 'label' }, 'Watch in the game'), h('p', {}, weekRow.watch)));

  // The week's practices and game as cards. The button follows the day: Reflect, Run it, Plan it, Game day.
  const nextUp = sessions.find(x => !started(x));
  const practiceCard = x => {
    const acts = doing(x);
    const ran = started(x);
    const empty = !acts.length && !x.published_at;
    // The button says what the practice needs: Reflect after, Run it once published, Build it while it's being planned.
    const go = ran ? ['Reflect', () => { state.practiceMode[x.id] = 'reflect'; open('practice', x.id)(); }]
      : !x.published_at && x.assigned_to && isHead() ? [x.submitted_at ? 'Review it' : 'See progress', () => openBuilder(x)]
      : !x.published_at && assignedToMe(x) ? [x.submitted_at ? 'See what you sent' : 'Build it', () => openBuilder(x)]
      : !x.published_at && isHead() ? ['Build it', () => openBuilder(x)]
      : !x.published_at ? ['See the plan', () => { state.practiceMode[x.id] = 'run'; open('practice', x.id)(); }]
      : ['Run it', () => { state.practiceMode[x.id] = 'run'; open('practice', x.id)(); }];
    const mins = acts.reduce((t, i) => t + (minutesFor(i) || 0), 0);
    const yours = acts.filter(i => i.owner_id === state.user.id).length;
    const reflected = new Set(fb.filter(f => f.session_id === x.id && !f.session_activity_id).map(f => f.author_id)).size;
    return h('div', { class: 'card day-card' + (x === nextUp ? ' next' : '') + (x.session_on === today ? ' today' : '') },
      h('div', { class: 'day-top' }, h('span', { class: 'label' }, [x.session_on === today ? 'Today' : dayName(x.session_on), startsAt(x) && clock(startsAt(x))].filter(Boolean).join(' · ')),
        h('span', { class: 'day-state state-pill st-' + (ran && x.published_at ? 'ran' : planState(x, items).toLowerCase().replace(/ /g, '-')) }, ran && x.published_at ? 'Ran' : planState(x, items))),
      h('h3', {}, h('a', { class: 'open', href: hrefOf('practice', x.id) }, (x.title || (isSpecialty(x) ? x.title || BLOCKS.specialty : BLOCKS[x.block])) + ' ›')),
      h('div', { class: 'day-tags' }, blockTag(x.block, isSpecialty(x) ? x.title || BLOCKS.specialty : blockShort(x.block))),
      builtLine(x, names) && h('div', { class: 'built-by' }, builtLine(x, names)),
      // One line: how much is planned and how much is yours. The full list is on the practice.
      h('div', { class: 'muted' }, ran ? reflected + (reflected === 1 ? ' coach reflected' : ' coaches reflected')
        : acts.length ? [isBlock(x.block) && LEVELS[x.level], acts.length + (acts.length === 1 ? ' activity' : ' activities'), mins && mins + ' min', yours && (yours === acts.length ? 'you lead all' : 'you lead ' + yours)].filter(Boolean).join(' · ')
        : [isBlock(x.block) && LEVELS[x.level], isHead() || x.assigned_to ? 'Nothing planned yet.' : 'Your head coach is still building it.'].filter(Boolean).join(' · ')),
      // Ask In / Maybe / Out until you've answered; after that a quiet line says what you said.
      !ran && (() => { const me = avail.find(r => r.session_id === x.id && r.user_id === state.user.id);
        return me ? h('div', { class: 'muted small-line' }, 'You: ' + AVAIL[me.status]) : rsvpPill(x, avail, names); })(),
      h('button', { type: 'button', class: go[0] === 'Run it' && x === nextUp ? 'primary' : 'secondary', onclick: go[1] }, go[0]));
  };
  const gameCard = g => h('div', { class: 'card day-card is-game' + (g.played_on === today ? ' today' : '') },
    h('div', { class: 'day-top' }, h('span', { class: 'label' }, [g.played_on === today ? 'Today' : dayName(g.played_on), g.kickoff && clock(g.kickoff)].filter(Boolean).join(' · ')),
      h('span', { class: 'day-state' }, g.milestone ? '★ Game' : 'Game')),
    h('h3', {}, h('a', { class: 'open', href: hrefOf('game', g.id) }, vs(g) + ' ›')),
    scored(g) ? h('div', { class: 'big' }, result(g) + ' ' + g.our_score + ' to ' + g.their_score)
      : h('div', { class: 'muted' }, [venue(g), g.location].filter(Boolean).join(' · ')),
    (g.keys || []).filter(Boolean).length > 0 && h('div', { class: 'muted' }, 'Keys: ' + g.keys.filter(Boolean).join(', ')),
    h('button', { type: 'button', class: 'secondary', onclick: open('game', g.id) }, scored(g) || kickedOff(g) ? 'Game notes' : 'Game day'));
  const others = await othersRead;
  const mark = (el, e) => { if (!many) return el;
    el.prepend(h('div', { class: 'team-tag' }, h('span', { class: 'dot ttbg' + teamTone(state.teamId), 'aria-hidden': 'true' }), team().name));
    const f = others.flag(e); if (f) el.querySelector('.day-tags, .muted')?.after(f);
    return el; };
  const keyOf = e => e.on + (e.at ?? 1440).toString().padStart(4, '0');
  // Earlier this week as slim rows; coming up as cards. Only the next thing gets a solid button.
  const doneOf = e => e.kind === 'game' ? kickedOff(e.row) : started(e.row);
  const ownRow = e => { const x = e.row, isGame = e.kind === 'game';
    const ok = isGame ? scored(x) : answered(x);
    const clashed = many && others.flag(e)?.classList.contains('hard');
    return h('div', { class: 'past-row' }, h('span', { class: 'muted' }, dayName(e.on)),
      h('span', { class: 'dot ttbg' + (many ? teamTone(state.teamId) : 'x'), title: team().name }),
      h('a', { href: hrefOf(e.kind, x.id) }, isGame ? vs(x) + (ok ? ' · ' + x.our_score + '–' + x.their_score : '') : x.title || BLOCKS[x.block]),
      clashed ? h('span', { class: 'clash-word' }, 'clashed') : null,
      isGame ? (ok ? h('span', { class: 'ok' }, 'Scored') : h('button', { type: 'button', class: 'link', onclick: open('game', x.id) }, 'Add score ›'))
        : ok ? h('span', { class: 'ok' }, '✓ Reflected') : h('button', { type: 'button', class: 'link', onclick: () => { state.practiceMode[x.id] = 'reflect'; open('practice', x.id)(); } }, 'Reflect ›')); };
  const merged = [...ownEvents.map(e => doneOf(e) ? [keyOf(e), ownRow(e), true] : [keyOf(e), mark(e.kind === 'game' ? gameCard(e.row) : practiceCard(e.row), e), false]), ...others.cards]
    .sort((a, b) => a[0].localeCompare(b[0]));
  // The week strip: seven days, each practice in its block color, games dark, today outlined.
  // A check once you've reflected (or it's scored); an orange dot when it's waiting on you; red edge on a clash.
  const ownStrip = ownEvents.map(e => { const isGame = e.kind === 'game', done = doneOf(e);
    return { ...e, done, ok: isGame ? scored(e.row) : answered(e.row), clash: many && !!others.flag(e)?.classList.contains('hard') }; });
  const dayEvents = [...ownStrip, ...others.strip];
  const days = [...Array(7)].map((_, k) => isoDay(dayNum(shownWeek) + k));
  const openEvent = e => () => { if (e.kind === 'practice') state.practiceMode[e.row.id] = e.done ? 'reflect' : 'run'; if (e.team !== state.teamId) state.teamId = e.team; location.hash = hrefOf(e.kind, e.row.id); };
  const weekStrip = h('div', { class: 'week-strip', role: 'list', 'aria-label': 'This week' }, days.map(d => {
    const evs = dayEvents.filter(e => e.on === d).sort((a, b) => (a.team === state.teamId ? -1 : 0) - (b.team === state.teamId ? -1 : 0) || (a.at ?? 1440) - (b.at ?? 1440));
    const main = evs[0];
    const label = new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short' });
    const what = !main ? '' : main.kind === 'game' ? '⚽ ' + (main.at !== null ? clock(String(Math.floor(main.at / 60)).padStart(2, '0') + ':' + String(main.at % 60).padStart(2, '0')).replace(/ ?[AP]M/i, '') : '')
      : isBlock(main.row.block) ? blockShort(main.row.block) : (BLOCKS[main.row.block] || '').split(' ')[0];
    const mark = main && main.done ? (main.ok ? ' ✓' : '') : '';
    const tile = h(main ? 'button' : 'div', { type: main ? 'button' : null, class: 'day-tile' + (main ? (main.kind === 'game' ? ' is-game' : ' bk-' + main.row.block) : ' empty')
        + (d === today ? ' today' : '') + (evs.some(e => e.clash) ? ' clash' : '') + (main && main.team !== state.teamId ? ' other' : ''),
      onclick: main ? openEvent(main) : null, title: evs.map(e => (many ? myTeams().find(t => t.id === e.team)?.name + ': ' : '') + (e.kind === 'game' ? vs(e.row) : BLOCKS[e.row.block])).join('\n') || null },
      h('span', {}, what + mark),
      main && main.done && !main.ok && h('span', { class: 'wait-dot', 'aria-label': main.kind === 'game' ? 'Add the score' : 'Reflect' }),
      many && evs.length > 0 && h('span', { class: 'team-dots' }, [...new Set(evs.map(e => e.team))].map(t => h('span', { class: 'dot ttbg' + teamTone(t) }))));
    return h('div', { class: 'day-col', role: 'listitem' }, h('div', { class: 'day-name' + (d === today ? ' now' : '') }, d === today ? 'Today' : label), tile);
  }));
  const pastRows = [];
  const cards = merged.filter(m => !m[2]).map(m => m[1]);
  cards.forEach((c, i) => { const b = c.querySelector(':scope > button, :scope > .go-link');
    if (!b) return;
    if (i === 0) { b.className = 'primary'; b.textContent = b.textContent.replace(' ›', ''); c.classList.add('next'); }
    else { b.className = 'link go-link'; if (!b.textContent.endsWith('›')) b.textContent += ' ›'; c.classList.remove('next'); } });

  // Off week: the next few things coming up, so Home is never empty.
  const offWeek = !cards.length && coming.length > 0 && [h('div', { class: 'label' }, 'Nothing this week. Coming up'), h('div', { class: 'week-cards' }, coming)];

  // Your own last practice reflection, in your own words. Other coaches' answers stay in Reflect.
  const mineLast = fb.filter(f => f.author_id === state.user.id && !f.session_activity_id && (f.needs_work || f.comment || f.went_well))
    .map(f => ({ f, x: sessions.find(s => s.id === f.session_id) })).filter(r => r.x && r.x.session_on <= today)
    .sort((a, b) => b.x.session_on.localeCompare(a.x.session_on))[0];
  const lastReflection = mineLast && h('div', { class: 'card insight' },
    h('div', { class: 'eyebrow caps' }, 'From your last reflection'),
    h('div', { class: 'muted' }, [dayName(mineLast.x.session_on), mineLast.x.title || BLOCKS[mineLast.x.block]].join(' · ')),
    h('p', { class: 'quote' }, mineLast.f.needs_work || mineLast.f.comment || mineLast.f.went_well),
    h('button', { type: 'button', class: 'link', onclick: () => { state.practiceMode[mineLast.x.id] = 'reflect'; open('practice', mineLast.x.id)(); } }, 'Open that reflection ›'));

  // Side column: form, the next big game, reflections, and the feed.
  const side = h('aside', { class: 'home-side' },
    h('div', { class: 'card glance-mini' },
      h('div', { class: 'label' }, 'Form'),
      lastFive.length ? h('div', { class: 'pair' }, lastFive.map(g => h('a', { class: 'result ' + result(g), href: hrefOf('game', g.id),
        title: vs(g) + ' · ' + shortDate(g.played_on), 'aria-label': result(g) + ' ' + vs(g) + ' ' + shortDate(g.played_on) }, result(g))))
        : h('div', { class: 'muted' }, 'Results show here after your first game.'),
      nextGame && !weekGames.includes(nextGame) && h('div', { class: 'muted' }, 'Next game: ', h('a', { href: hrefOf('game', nextGame.id) }, dayName(nextGame.played_on) + ' ' + vs(nextGame)))),
    countdown,
    fb.length > 0 && h('button', { type: 'button', class: 'link', onclick: () => goTo('reflections') }, newNotes ? 'Reflections: ' + newNotes + (newNotes === 1 ? ' new note' : ' new notes') + ' from the staff ›' : 'Reflections: what the staff said ›', newNotes ? h('span', { class: 'new-dot', 'aria-hidden': 'true' }) : null),
    feed);

  // Needs from every team you coach, in one card. With more than one team they're grouped, the team named once.
  const allNeeds = [...needs.map(el => ({ team: state.teamId, el })), ...others.needs];
  const LIMIT = 3, shownNeeds = state.homeNeedsAll ? allNeeds : allNeeds.slice(0, LIMIT);
  const groupsOf = many ? myTeams().map(t => [t, shownNeeds.filter(n => n.team === t.id)]).filter(([, r]) => r.length) : [[team(), shownNeeds]];
  const strip = allNeeds.length > 0 && h('div', { class: 'card needs-card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Needs you'), h('span', { class: 'count-badge' }, allNeeds.length + (allNeeds.length === 1 ? ' item' : ' items'))),
    groupsOf.map(([t, rows]) => h('div', { class: 'need-group' },
      many && h('span', { class: 'team-tag' }, h('span', { class: 'dot ttbg' + teamTone(t.id), 'aria-hidden': 'true' }), t.name),
      rows.map(n => n.el))),
    allNeeds.length > LIMIT && !state.homeNeedsAll && h('button', { type: 'button', class: 'link', onclick: () => { state.homeNeedsAll = true; render(); } }, 'See all ' + allNeeds.length + ' ›'));
  const teamTabs = null; // the team menu decides whose story and form show
  const weekCard = h('div', { class: 'card week-card' },
    h('div', { class: 'week-row' }, h('h2', {}, shownLabel), weekSwitch),
    jumped && !state.homeNext && h('p', { class: 'muted jump-note' }, 'Nothing on ' + team().name + '’s schedule this week.'),
    weekStrip,
    pastRows.length > 0 && [h('div', { class: 'label section-label' }, state.homeNext ? 'Earlier' : 'Earlier this week'), h('div', { class: 'past-rows' }, pastRows)]);
  const comingUp = cards.length > 0 && h('div', { class: 'home-next' },
    h('div', { class: 'section-head' }, h('div', { class: 'label section-label' }, 'Coming up'),
      isHead() && weekFirst && h('button', { type: 'button', class: 'secondary small', onclick: () => openWeek(shownWeek) }, jumped || state.homeNext ? 'Plan that week' : 'Plan this week')),
    // Two at a time. The strip above still shows the whole week.
    h('div', { class: 'week-cards' }, state.homeAllCards ? cards : cards.slice(0, 2)),
    cards.length > 2 && !state.homeAllCards && h('button', { type: 'button', class: 'link see-all', onclick: () => { state.homeAllCards = true; render(); } }, 'See all ' + cards.length + ' ›'));
  // A wide screen has two columns; a phone stacks them with what needs you first (see app.css).
  // Every practice out with an assistant, this week or later, so both coaches can see where it stands.
  const assignedList = handed.filter(s => isHead() || assignedToMe(s));
  const assignedCard = assignedList.length > 0 && h('div', { class: 'card assigned-list' },
    h('div', { class: 'label' }, isHead() ? 'Assigned practices' : 'Your assigned practices'),
    assignedList.map(s => h('button', { type: 'button', class: 'assigned-row', onclick: () => openBuilder(s) },
      h('span', {}, h('strong', {}, dayName(s.session_on)), h('span', { class: 'muted block' }, isHead() ? who(s.assigned_to) : BLOCKS[s.block])),
      h('span', { class: 'state-pill ' + stateClass(planState(s, items)) }, s.submitted_at ? (isHead() ? 'Ready for review' : 'With head coach') : 'Building'))));
  // The weekly check-in, only in a week the team is actually training or playing.
  const active = [...sessions.map(s => s.session_on), ...live.map(g => g.played_on)].some(d => mondayOf(d) === nowWeek);
  const checkin = checkinCard(active && await checkinRead);
  side.prepend(...[strip, checkin, assignedCard, homeDraft(await draftsRead), lastReflection].filter(Boolean));
  return h('div', { class: 'home home-week' },
    h('div', { class: 'col' }, banner, lookBack, weekCard, story, comingUp, offWeek && h('div', { class: 'home-next' }, offWeek), latestLine),
    side);
}
