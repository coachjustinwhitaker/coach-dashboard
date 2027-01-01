'use strict';
// Fieldwork Essentials: the free rec layer. A team tagged 'essentials' gets these screens in place of the
// coach menu. Same tables as Coach, activities from the shared library, no player data.
const ess = { week: null, day: 0, step: null, date: null, guarded: false, restored: false };

// Where the coach is (week, day, open activity) and any running timers are kept on the phone, so a
// reload or the phone dropping the page doesn't lose them. Storage can be refused, so every use is guarded.
const essStore = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* not kept */ } } };
const essKeep = () => essStore.set('ess-place', { team: state.teamId, season: ess.season, week: ess.week, day: ess.day, step: ess.step, at: Date.now() });
// Once per page load, and only for the same season and practice day: half a day later it starts on this week again.
function essRestore() {
  if (ess.restored) return;
  ess.restored = true;
  const k = essStore.get('ess-place');
  if (k && k.team === state.teamId && k.season === ess.season && k.step !== null && Date.now() - k.at < 12 * 3600e3) Object.assign(ess, { week: k.week, day: k.day, step: k.step });
}
// A swipe back with an activity open stays on this screen with it still open.
function essGuard() {
  if (ess.guarded || !history.state) return;
  try { history.pushState({ ...history.state }, ''); ess.guarded = true; } catch (e) { /* Safari limit */ }
}
window.addEventListener('popstate', () => {
  ess.guarded = false;
  if (!ess.guide || fbox.box || fbox.ignoreBack) return; // Back only closed the feedback box
  ess.guide = ess.guide === 'list' ? null : 'list'; // a page goes back to the list, the list to this week
  if (ess.guide) essGuard();
  render().then(() => window.scrollTo(0, 0)); // history.js has already started drawing the page just left
});
let essContent;
const essLoad = () => essContent ||= fetch('essentials/content.json?v=24').then(r => r.json()).catch(e => { essContent = null; throw e; });
const ESS_SLOTS = [['opening', 'Play', 12], ['practice_a', 'Practice', 15], ['practice_b', 'Practice', 15]];
// Most ages practice twice a week with an opening game and two activities. U6 practices once: free play (a card,
// not an activity), one main game and a backup for when they lose interest. The content file says which.
const essPer = content => content.per_week || 2;
// U8 coaches choose one or two practices a week, so a season already going is read from its own practice days.
const essSeasonPer = (content, rules) => content.pick_per_week ? Math.min(2, Math.max(1, rules.length)) : essPer(content);
const essSlots = content => content.slots || ESS_SLOTS;
const essBackup = (content, step) => !!content.backup && step.slot === 'practice_b';
const essPicks = (w, day) => [w.opening, day?.a, day?.b].filter(Boolean);
// The shelf holds every age's games; a team sees its own.
// U8 goes by its own cards instead: games shared with other ages show only if they've been written for U8.
const essForAge = (all, content) => content.own_games ? all.filter(a => content.cards[a.slug])
  : all.filter(a => !a.ages?.length || a.ages.includes(AGE_BAND[(team().age_group || '').toLowerCase()]));
// A card can give a game a plainer name than the library's.
const essName = (content, a) => content.cards?.[a.slug]?.name || a.name;
// What this week's plan says about a game on this day: its line, and what's a step harder today.
const essPick = (w, day, a) => w.coach_choice || !a ? undefined : essPicks(w, w.days[day]).find(x => x.slug === a.slug);
// The library club's row isn't readable by coaches, so ask for its id.
let essLibId;
const essLib = async () => essLibId ||= await q(db.rpc('shared_library_id'));
const essTime = t => t ? new Date('2000-01-01T' + t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';

async function essentialsScreen(stale) {
  const content = (await essLoad())[(team().age_group || '').toLowerCase()];
  let body;
  if (!content) body = [h('p', { class: 'card' }, 'Essentials is set up for U6, U8 and U10 so far.')];
  else {
    const [season] = await q(db.from('seasons').select('*').eq('team_id', state.teamId).order('starts_on', { ascending: false }).limit(1));
    body = season && ess.guide && content.guide ? essGuide(content) : season ? await essWeek(content, season) : essSetup(content);
  }
  await splashDone;
  if (stale()) return;
  const picker = state.teams.length > 1 && h('select', { 'aria-label': 'Team', onchange: e => {
      state.teamId = e.target.value; state.teamPicked = true; ess.week = ess.step = ess.guide = null; ess.day = 0; render(); } },
    state.teams.map(t => h('option', { value: t.id, selected: t.id === state.teamId }, t.name)));
  root.replaceChildren(h('main', { class: 'ess' },
    h('header', { class: 'ess-top' },
      h('img', { src: 'brand/fieldwork-soccer-horizontal-chalk.svg?v=2', alt: 'Fieldwork Soccer' }),
      h('div', {}, picker || h('strong', {}, team().name), h('span', {}, 'Essentials'),
        h('button', { type: 'button', class: 'link', onclick: () => db.auth.signOut() }, 'Sign out'))),
    offlineBanner(), flash(), body));
  state.flash = null;
}

// The content is written as 8 weeks. A shorter season drops repeat weeks; a longer one goes back over
// weeks before (or after) the coach's choice. The order follows from the number of weeks alone.
const ESS_ORDER = { 6: [1, 3, 4, 6, 7, 8], 7: [1, 3, 4, 5, 6, 7, 8], 8: [1, 2, 3, 4, 5, 6, 7, 8],
  9: [1, 2, 3, 4, 5, 6, 7, 5, 8], 10: [1, 2, 3, 4, 5, 6, 7, 5, 7, 8], 11: [1, 2, 3, 4, 5, 6, 7, 5, 7, 2, 8],
  12: [1, 2, 3, 4, 5, 6, 7, 5, 7, 2, 8, 8] };
// An age can set its own order, so a short season doesn't lose a week it needs.
const essPlan = (content, n) => (content.order?.[n] || ESS_ORDER[n] || ESS_ORDER[8]).map(w => content.weeks[w - 1]);
// Each week is dressed in its block's color; coach's choice has its own.
const essColor = w => 'ess-' + (w.coach_choice ? 'yours' : w.block);

// The drawings (tools/art). An age has them when its content file names them: `art` on a game's card or a welcome
// page, `gang` for the group picture. One that can't load leaves no gap. Redrawn: bump the number.
const ESS_ART = 3;
const essArt = (name, size = 'small', alt = '') => name && h('img', { class: 'ess-art-' + size, src: `essentials/art/${name}-${size}.webp?v=${ESS_ART}`, alt,
  width: size === 'big' ? 900 : 264, height: size === 'big' ? 562 : 198, onerror: e => e.target.remove() });
// A short silent film plays once and stays on its last picture. That picture stands in for it with no signal, on a
// weak one, when the phone won't play it by itself, and for anyone who has asked for less motion.
function essFilm(name, again) {
  const still = h('img', { class: 'ess-art-big', src: `essentials/art/${name}-end.webp?v=${ESS_ART}`, alt: '', width: 900, height: 600, onerror: e => e.target.remove() });
  if (again || matchMedia('(prefers-reduced-motion: reduce)').matches) return still;
  const film = h('video', { class: 'ess-art-big ess-film', width: 900, height: 600, muted: true, playsInline: true, preload: 'auto', 'aria-hidden': 'true', disablePictureInPicture: true });
  film.setAttribute('muted', ''); // Safari looks for it on the tag
  const standIn = () => film.isConnected && film.replaceWith(still);
  film.addEventListener('error', standIn);
  film.src = `essentials/art/${name}.mp4?v=${ESS_ART}`;
  setTimeout(() => { film.play().catch(standIn); setTimeout(() => film.currentTime || standIn(), 4000); }, 300);
  return film;
}
const essGameArt = (content, a) => essArt(content.cards?.[a?.slug]?.art);
// The week's picture is today's main game, so it follows a swap. Coach's choice is the whole gang.
const essWeekArt = (content, w, items) => w.coach_choice ? content.gang : content.cards?.[items.find(i => i.slot === 'practice_a')?.activities.slug]?.art;
// It scrolls away with the top of the week, and a slim bar takes its place. Tapping the bar goes back up.
const essSlim = (art, w) => art && h('button', { type: 'button', class: 'ess-slim ' + essColor(w), 'aria-label': 'Back to the top of the week', onclick: () => window.scrollTo(0, 0) },
  essArt(art), h('span', {}, 'Week ' + (ess.week + 1)), h('strong', {}, w.focus));
function essTuck() {
  const bar = document.querySelector('.ess-slim'), hero = document.querySelector('.ess-hero');
  if (bar && hero) bar.classList.toggle('on', hero.getBoundingClientRect().bottom < bar.offsetHeight);
}
window.addEventListener('scroll', essTuck, { passive: true });

// ---- a new coach's first minute: a few short screens before the season is set up ----
// The words are in the content file, so an age without them goes straight to setup.
function essWelcome(content) {
  const box = h('div', { class: 'ess-welcome' }), pages = content.welcome;
  const again = !!ess.guide; // opened from the Guide, with a season already going
  const setup = () => { if (again) return essOpenGuide('list'); ess.welcomed = state.teamId; window.scrollTo(0, 0); render(); };
  const show = (n, moved = true) => {
    const p = pages[n], last = n === pages.length - 1;
    const title = h('h1', { tabindex: '-1' }, p.title);
    box.className = 'ess-welcome' + (n ? '' : ' ess-hello');
    box.replaceChildren(...[
      !n && (p.film ? essFilm(p.film) : essArt(p.art, 'big')),
      h('div', { class: 'ess-dots', role: 'img', 'aria-label': 'Step ' + (n + 1) + ' of ' + pages.length }, pages.map((_, i) => h('i', { class: i <= n ? 'on' : '' }))), n > 0 && essArt(p.art, 'big'),
      p.kicker && h('p', { class: 'ess-kicker' }, p.kicker), title, p.lead && h('p', { class: 'muted' }, p.lead),
      ...(p.text || []).map(t => h('p', {}, t)),
      p.points && h('div', { class: 'ess-points' }, p.points.map(([a, b]) => h('div', {}, h('h2', {}, a), h('p', { class: 'muted' }, b)))),
      p.steps && h('div', { class: 'ess-steps ess-ball' }, p.steps.map(([no, a, b]) => h('div', { class: 'card ess-stage' + (/[2+]/.test(no) ? ' ess-practice' : '') },
        h('span', { class: 'ess-num' }, no), h('div', {}, h('h2', {}, a), h('p', { class: 'muted' }, b))))),
      p.note && h('p', {}, p.note),
      h('div', { class: 'ess-next' }, n > 0 && h('button', { type: 'button', class: 'secondary', onclick: () => show(n - 1) }, 'Back'),
        h('button', { type: 'button', class: 'primary', onclick: () => last ? setup() : show(n + 1) }, last ? (again ? 'Back to the Guide' : 'Set up my season') : 'Next')),
      n === 0 && h('button', { type: 'button', class: 'link', onclick: setup }, again ? 'Back to the Guide' : 'Skip to setup')].filter(Boolean));
    if (moved) { window.scrollTo(0, 0); title.focus({ preventScroll: true }); }
  };
  show(0, false);
  return box;
}

// ---- the Guide: short pages for a coach who wants to know more. The words are in the content file. ----
function essOpenGuide(page) { ess.guide = page; if (page) essGuard(); window.scrollTo(0, 0); render(); }
function essGuide(content) {
  const page = content.guide.find(p => p.id === ess.guide);
  const back = (to, words) => h('button', { type: 'button', class: 'link ess-back', onclick: () => essOpenGuide(to) }, words);
  if (!page) return [back(null, '‹ This week'), h('h1', {}, 'Coach guide'), h('p', { class: 'muted' }, 'Short pages, whenever you want them.'),
    h('div', { class: 'ess-guide' }, content.guide.map(p => h('button', { type: 'button', class: 'card', onclick: () => essOpenGuide(p.id) }, h('strong', {}, p.title), h('span', { class: 'muted' }, p.line))))];
  if (page.id === 'welcome') return [essWelcome(content)];
  const { intro: _, ...lines } = content.parents, both = Object.keys(lines).length > 1;
  const points = page.id === 'sideways' ? content.sideways : page.points;
  return [back('list', '‹ Coach guide'), h('h1', {}, page.title),
    page.intro && h('p', {}, page.intro),
    page.id === 'parents' && [h('p', {}, content.parents.intro), Object.entries(lines).map(([block, line]) => [both && h('h2', {}, block === 'ball' ? 'When it’s about the ball' : 'When it’s about teammates'), h('div', { class: 'card ess-say' }, h('p', {}, '“' + line + '”'))])].flat(2).filter(Boolean),
    points && h('div', { class: 'ess-points' }, points.map(([a, b, serious]) => h('div', {}, h('h2', { class: serious ? 'ess-serious' : '' }, a), h('p', {}, b)))),
    page.steps && h('ol', { class: 'ess-list' }, page.steps.map(x => h('li', {}, x))),
    page.call && h('div', { class: 'card ess-call' }, h('h2', { class: 'ess-serious' }, 'Call 911 if they:'), h('ul', { class: 'ess-list' }, page.call.map(x => h('li', {}, x))))].flat().filter(Boolean);
}

// Short answers for the hard moments, one tap away on every practice.
const essSideways = (lines, about) => h('details', { class: 'card ess-sideways' },
  h('summary', {}, h('strong', {}, 'When things go sideways'), h('span', {}, about || 'Crying, wandering, total chaos')),
  lines.map(([when, what, serious]) => h('div', {}, h('h3', { class: serious ? 'ess-serious' : '' }, when), h('p', {}, what))));

// ---- season setup: how many weeks, a start date, two practice days and a time. ----
function essSetup(content) {
  if (!isHead()) return [h('p', { class: 'card' }, 'The head coach sets up the season first.')];
  if (content.welcome && ess.welcomed !== state.teamId) return [essWelcome(content)];
  const dayPick = (label, name, value) => pick(label, name, [1, 2, 3, 4, 5, 6, 0].map(i => [i, DAYS[i]]), value);
  const [from, to] = content.season_weeks || [6, 12];
  const second = essPer(content) === 1 ? null : dayPick('Second day', 'day2', 4);
  const often = content.pick_per_week && pick('How many practices a week?', 'per', [[2, '2 practices'], [1, '1 practice']], 2);
  often?.querySelector('select').addEventListener('change', e => { second.hidden = e.target.value === '1'; });
  return [h('h1', {}, 'Show up ready to coach'),
    h('p', {}, often ? 'Every practice, ready to run.' : essPer(content) === 1 ? 'One practice a week, ready to run.' : 'Two practices a week, ready to run.'),
    h('form', { class: 'card add', onsubmit: onSubmit(v => essStart(content, v), 'Your season is ready.') },
      pick('How many weeks?', 'weeks', Object.keys(ESS_ORDER).filter(n => n >= from && n <= to).map(n => [n, n + ' weeks']), String(content.default_weeks || 8)), often,
      field('First practice week', { name: 'from', type: 'date', required: true, value: todayIso() }),
      second ? [dayPick('First day', 'day1', 2), second] : dayPick('Practice day', 'day1', 2),
      field('Start time', { name: 'start', type: 'time', required: true, value: '17:30' }),
      h('button', { class: 'primary' }, 'Start my season'))];
}

// Today plus n days, as YYYY-MM-DD.
function essDay(n) {
  const d = new Date(todayIso() + 'T12:00'); d.setDate(d.getDate() + n);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

// The two chosen weekdays in each week, starting with the first one on or after the start date.
function essDates(from, days, count) {
  const out = [], d = new Date(from + 'T12:00');
  while (out.length < count) {
    if (days.includes(d.getDay())) out.push([d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

async function essStart(content, v) {
  const per = Number(v.per) || essPer(content), slots = essSlots(content);
  const days = [v.day1, v.day2].slice(0, per).map(Number);
  if (per > 1 && days[0] === days[1]) throw new Error('Pick two different days.');
  const plan = essPlan(content, Number(v.weeks));
  const dates = essDates(v.from, days, plan.length * per);
  const slugs = [...new Set(plan.flatMap(w => w.coach_choice ? [] : w.days.slice(0, per).flatMap(d => essPicks(w, d).map(x => x.slug))))];
  const found = await q(db.from('activities').select('id,slug').eq('club_id', await essLib()).is('team_id', null).in('slug', slugs));
  const bySlug = new Map(found.map(a => [a.slug, a]));
  const missing = slugs.filter(s => !bySlug.has(s));
  if (missing.length) throw new Error('Activities missing from the library: ' + missing.join(', '));

  const season = await q(db.from('seasons').insert({ team_id: state.teamId, name: 'Season ' + dates[0].slice(0, 4), starts_on: dates[0], ends_on: dates.at(-1) }).select('*').single());
  try {
    const ids = { season_id: season.id, team_id: state.teamId };
    const end = new Date('2000-01-01T' + v.start); end.setMinutes(end.getMinutes() + (content.length || 75));
    await q(db.from('schedule_rules').insert(days.map(d => ({ ...ids, kind: 'practice', weekday: d, start_time: v.start,
      end_time: end.toTimeString().slice(0, 5), effective_from: dates[0] }))));
    const sessions = await q(db.from('planned_sessions').insert(dates.map((d, i) => ({ ...ids, session_on: d, slot: 'team',
      block: plan[Math.floor(i / per)].block, level: 'intro', skills: plan[Math.floor(i / per)].skills || [], published_at: new Date().toISOString() }))).select('id,session_on'));
    sessions.sort((a, b) => a.session_on.localeCompare(b.session_on));
    const items = sessions.flatMap((s, i) => {
      const w = plan[Math.floor(i / per)];
      if (w.coach_choice) return [];
      return essPicks(w, w.days[i % per]).map((x, n) => ({
        session_id: s.id, team_id: state.teamId, activity_id: bySlug.get(x.slug).id, status: 'approved', position: n + 1, slot: slots[n][0],
        minutes: slots[n][2], note: x.note.slice(0, 300) }));
    });
    await q(db.from('session_activities').insert(items));
  } catch (e) {
    await db.from('seasons').delete().eq('id', season.id); // no half-built season left behind
    throw e;
  }
  ess.week = null;
}

// ---- this week ----
async function essWeek(content, season) {
  const sessions = (await q(db.from('planned_sessions').select('*').eq('season_id', season.id).order('session_on'))).filter(s => !s.cancelled);
  const rules = await q(db.from('schedule_rules').select('weekday,start_time').eq('season_id', season.id));
  const per = essSeasonPer(content, rules);
  const plan = essPlan(content, sessions.length / per);
  const weeks = plan.length;
  const next = sessions.findIndex(s => s.session_on >= todayIso());
  const current = next < 0 ? weeks - 1 : Math.floor(next / per);
  ess.season = season.id;
  essRestore();
  if (ess.week === null || ess.week >= weeks) { ess.week = current; ess.day = next < 0 ? per - 1 : next % per; }
  const w = plan[ess.week];
  const again = plan.indexOf(w) < ess.week;
  const session = sessions[ess.week * per + ess.day];
  if (!session) return [h('p', { class: 'card' }, 'No practice here.')];
  ess.last = sessions[sessions.length - 1].id;
  ess.before = sessions.slice(0, ess.week * per + ess.day).map(s => s.id);
  const items = (await q(db.from('session_activities').select('*,activities(*)').eq('session_id', session.id)))
    .filter(i => i.status === 'approved').sort((a, b) => a.position - b.position);
  const steps = items.length ? [content.opening && { opening: true }, ...items, { closing: true }, { reflect: true }].filter(Boolean) : [];
  if (ess.step >= steps.length) ess.step = null;
  // Already reflected on? The card says so and shows the answers. With no signal it just asks again.
  const byMe = t => t.eq('session_id', session.id).eq('author_id', state.user.id).is('session_activity_id', null);
  const [[said], [noted]] = await Promise.all([q(byMe(db.from('feedback').select('id,objective,difficulty'))).catch(() => []),
    q(byMe(db.from('journal_entries').select('id,body'))).catch(() => [])]);
  ess.said = said || (noted?.body ? {} : null);
  const list = essList(content, session, w, steps, items);
  const needs = essNeeds(content, items, w);
  const move = n => { ess.thanks = null; ess.week += n; ess.day = 0; ess.step = null; essKeep(); render(); };
  const time = essTime(rules.find(r => r.weekday === new Date(session.session_on + 'T12:00').getDay())?.start_time);
  const parent = content.parents[w.block];
  const share = async () => {
    const text = [team().name + ' · Week ' + (ess.week + 1) + ': ' + w.focus, shortDate(session.session_on) + (time ? ', ' + time : ''),
      ...[content.opening?.name, ...items.map(i => essName(content, i.activities) + (essBackup(content, i) ? ' (backup)' : '')), content.closing.name]
        .filter(Boolean).map((name, n) => (n + 1) + '. ' + name)].join('\n');
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); state.flash = { text: 'Copied.' }; render(); }
    } catch (e) { if (e.name !== 'AbortError') { state.flash = { text: 'Could not share.', error: true }; render(); } }
  };
  // A week off moves this week and every later one back 7 days; it can be undone while the gap is there.
  const first = sessions[ess.week * per].session_on;
  const gap = (new Date(first + 'T12:00') - new Date((ess.week ? sessions[(ess.week - 1) * per].session_on : season.starts_on) + 'T12:00')) / 864e5;
  const hadWeekOff = gap >= (ess.week ? 14 : 7);
  const shift = (days, ask, done) => confirm(ask) && act(() =>
    q(db.rpc('essentials_shift', { season: season.id, from_date: first, days })), done);
  const ahead = isHead() && sessions[(ess.week + 1) * per - 1]?.session_on >= todayIso();

  const lastTime = await essLastTime(plan, sessions.slice(0, ess.week * per + ess.day), per, content, items);

  const art = essWeekArt(content, w, items);
  return [
    essSlim(art, w),
    h('div', { class: 'ess-hero ' + essColor(w) }, essArt(art, 'big'),
      h('div', { class: 'ess-weeknav' },
        h('button', { type: 'button', 'aria-label': 'Week before', disabled: ess.week === 0, onclick: () => move(-1) }, '‹'),
        h('span', {}, 'Week ' + (ess.week + 1) + ' of ' + weeks + (again ? ' · again' : '') +
          (ess.week !== current ? '' : sessions[ess.week * per].session_on > essDay(6) ? ' · next up' : ' · this week')),
        h('button', { type: 'button', 'aria-label': 'Week after', disabled: ess.week === weeks - 1, onclick: () => move(1) }, '›')),
      h('h1', {}, w.focus),
      h('p', {}, w.why),
      h('p', { class: 'ess-watch' }, h('strong', {}, 'Watch for: '), 'players ' + w.idea + '.')),
    lastTime,
    h('div', { class: 'ess-days ' + essColor(w) }, Array.from({ length: per }, (_, d) => {
      const s = sessions[ess.week * per + d];
      return s && h('button', { type: 'button', 'aria-pressed': String(ess.day === d), onclick: () => { ess.day = d; ess.step = null; essKeep(); render(); } }, shortDate(s.session_on));
    })),
    time && h('p', { class: 'muted' }, time + ' · about ' + (content.length || 75) + ' minutes'),
    ess.week === 0 && content.first && h('div', { class: 'card ess-first' }, h('h2', {}, 'Before your first practice'), h('ul', {}, content.first.map(x => h('li', {}, x)))),
    ess.week === 1 && content.game && h('div', { class: 'card ess-first' }, h('h2', {}, 'First game coming up?'), h('ul', {}, content.game.map(x => h('li', {}, x))),
      h('button', { type: 'button', class: 'secondary', onclick: () => essOpenGuide('rules') }, 'See the game rules')),
    steps.length > 0 && needs.length > 0 && h('div', { class: 'card ess-needs' }, h('div', { class: 'eyebrow' }, 'What you’ll need'), h('ul', {}, needs.map(x => h('li', {}, x)))),
    list.box,
    !items.length && essChoose(content, session),
    list.start,
    parent && h('details', { class: 'card' }, h('summary', {}, 'A word for parents'), h('p', { class: 'muted' }, content.parents.intro), h('p', {}, '“' + parent + '”')),
    h('div', { class: 'ess-share' }, h('button', { type: 'button', class: 'secondary', onclick: share }, 'Share'),
      h('button', { type: 'button', class: 'secondary', disabled: !items.length, onclick: () => essPrint(content, w, session, items, time) }, 'Print')),
    h('p', { class: 'ess-again' }, content.guide && h('button', { type: 'button', class: 'link', onclick: () => essOpenGuide('list') }, 'Coach guide'),
      h('button', { type: 'button', class: 'link', 'aria-haspopup': 'dialog', onclick: () => openFeedback() }, 'Send feedback')),
    ahead && h('div', { class: 'ess-off' },
      h('button', { type: 'button', class: 'link', onclick: () => shift(7, 'No practice this week? This week and everything after moves back 7 days.', 'Moved back a week.') }, 'No practice this week'),
      hadWeekOff && h('button', { type: 'button', class: 'link', onclick: () => shift(-7, 'Bring this week and everything after 7 days earlier?', 'Moved a week earlier.') }, 'Undo the week off'))];
}

// What to bring. An age with one list for the season uses that; U6 works it out from this practice's own games,
// so a swap changes it. The small field's 4 corners are counted, and the backup reuses the main game's cones.
function essNeeds(content, items, w) {
  if (content.needs) return content.needs;
  if (content.cones) { // Cones get picked up and used again, so what counts is the game that needs the most.
    const gears = items.map(i => ({ ...content.cards[i.activities.slug]?.gear, ...(essPick(w, ess.day, i.activities)?.cones && { cones: essPick(w, ess.day, i.activities).cones }) }));
    return ['A ball for every player, and one for you', 'About ' + Math.max(content.cones, ...gears.map(g => g.cones || 0)) + ' cones for 10 players. You use them again from game to game',
      'Pinnies (colored vests) in 2 colors', 'Pop-up goals, if you have them. Cones work too', ...gears.map(g => g.also)].filter(Boolean);
  }
  const gear = backup => items.filter(i => !!essBackup(content, i) === backup).map(i => content.cards?.[i.activities.slug]?.gear).find(Boolean);
  const main = gear(false), spare = gear(true);
  const cones = (n, more = '') => n + more + (n === 1 ? ' cone' : ' cones');
  const fixed = 4 + (main?.cones || 0);
  const extra = !spare || main?.more ? '' : spare.more ? cones(spare.more, ' more') + ' for ' + spare.per : spare.cones > (main?.cones || 0) ? cones(spare.cones - (main?.cones || 0), ' more') : '';
  return ['A ball for every player, and one for you', cones(fixed) + (main?.more ? ', plus ' + main.more + ' for ' + main.per : ''), 'Pinnies (colored vests) in 2 colors',
    '2 pop-up goals (or 4 more cones)', main?.also, extra && 'Backup only: ' + extra, spare?.also && 'Backup only: ' + spare.also.toLowerCase()].filter(Boolean);
}

// Play, practice, play: each part is headed by how to coach it.
const ESS_PARTS = { play: ['Play', 'Let them play. Notice the good things they try.'],
  practice: ['Practice', 'Help them figure it out. Show it if needed, then let them try again.'],
  game: ['Play', 'Step back and enjoy it. Cheer what they figured out.'],
  after: ['After practice', 'Once the players have gone.'] };
const essPart = step => step.reflect ? 'after' : step.closing ? 'game' : step.opening || step.slot === 'opening' ? 'play' : 'practice';
// Free play before practice and the game after it are words in the content file, not activities.
const essCard = (content, step) => step.closing ? content.closing : step.opening === true ? content.opening : null;

// The practice and the game as a list. Tapping one opens it in place, and only one is open at a time.
// Opening and closing happens on the screen as it is, so it works with a weak signal.
function essList(content, session, w, steps, items) {
  const start = steps.length > 0 && h('button', { type: 'button', class: 'primary ess-go', onclick: () => open(0) }, 'Start practice');
  // The week's own line for an activity wins over the one saved when the season was made.
  const noteFor = step => essPick(w, ess.day, step.activities)?.note || step.note;
  const cardNo = n => steps.slice(0, n + 1).filter(s => !essBackup(content, s)).length;
  // Next goes past the backup: it's only opened on purpose.
  const after = n => { const m = steps.findIndex((s, i) => i > n && !essBackup(content, s)); return m < 0 ? null : m; };
  const cards = steps.map((step, n) => {
    const a = step.activities;
    const words = essCard(content, step), backup = essBackup(content, step);
    const name = step.reflect ? 'Reflect' : words ? words.name : essName(content, a);
    const kicker = step.reflect ? (ess.said ? 'Saved' : '2 questions') : backup ? 'Backup, if they lose interest' : (words || step).minutes + ' min';
    const head = h('button', { type: 'button', class: 'ess-open', 'aria-expanded': 'false', onclick: () => open(ess.step === n ? null : n) },
      h('span', { class: 'ess-num' }, step.reflect ? '✓' : backup ? '+' : cardNo(n)),
      h('span', {}, h('span', { class: 'muted block' }, kicker), h('strong', {}, name), words?.line ? h('span', { class: 'muted block' }, words.line) : a && h('span', { class: 'muted block' }, noteFor(step) || essLine(content, a)),
        h('span', { class: 'ess-tap' }, step.reflect ? (ess.said ? 'Tap to see or change' : 'Tap to answer') : 'Tap for how to run it'), h('span', { class: 'ess-shut' }, 'Tap to close')), a && essGameArt(content, a));
    const body = h('div', { class: 'ess-body', hidden: true });
    const part = essPart(step);
    const card = h('div', { class: 'card ess-card' + (step.reflect ? ' ess-reflect' : part === 'practice' ? ' ess-practice' : '') }, head, body, a && isHead() && essSwap(content, step, items));
    return { step, name, head, body, card };
  });
  function show() {
    cards.forEach((c, n) => {
      const isOpen = ess.step === n;
      if (isOpen && !c.body.firstChild) c.body.append(...essBody(content, session, w, c, n, after(n) !== null && (() => open(after(n)))).flat(Infinity).filter(Boolean));
      c.body.hidden = !isOpen;
      c.card.classList.toggle('is-open', isOpen);
      c.head.setAttribute('aria-expanded', String(isOpen));
    });
    if (start) start.hidden = ess.step !== null;
  }
  function open(n) {
    ess.step = n;
    essKeep();
    show();
    if (n === null) return;
    essGuard();
    cards[n].card.scrollIntoView({ block: 'start' });
  }
  show();
  const rows = cards.flatMap((c, n) => {
    const part = essPart(c.step);
    const heading = part && part !== (n && essPart(cards[n - 1].step)) &&
      h('div', { class: 'ess-part' }, h('h2', {}, ESS_PARTS[part][0]), h('p', {}, ESS_PARTS[part][1]));
    const card = c.step.reflect && ess.thanks === session.id ? essThanks(content, session.id) : c.card;
    const sideways = content.sideways && part === 'practice' && cards[n + 1] && essPart(cards[n + 1].step) !== 'practice' && essSideways(content.sideways, content.sideways_line);
    return [heading, card, sideways].filter(Boolean);
  });
  return { box: h('div', { class: 'ess-steps ' + essColor(w) }, rows), start };
}

// What's inside an open card, always in the same order: set up, how to play, say this, watch for,
// then what to try if it isn't working. Activities written for Essentials come from the content file;
// the rest are shown from the library's own fields. The game has Reflect after it, which is the check-in.
function essBody(content, session, w, { step, name }, n, next) {
  if (step.reflect) return essCheckIn(session, w);
  const words = essCard(content, step);
  const minutes = (words || step).minutes;
  const foot = h('div', { class: 'ess-foot' }, essTimer(session.id + ':' + n, minutes),
    next && h('button', { type: 'button', class: 'primary', onclick: next }, 'Next'));
  const say = text => text && h('div', { class: 'ess-say' }, h('div', { class: 'eyebrow' }, 'Say this'), h('p', {}, '“' + text + '”'));
  const watch = text => text && h('div', { class: 'ess-ask' }, h('div', { class: 'eyebrow' }, 'Watch for'), h('p', {}, text));
  const fold = (title, ...inside) => h('details', { class: 'ess-more' }, h('summary', {}, title), inside);
  const list = (tag, lines) => h(tag, {}, lines.map(x => h('li', {}, x)));
  if (words) return [words.diagram && essDiagram(words, name), words.setup && [h('h2', {}, 'Set it up'), list('ul', words.setup)], h('h2', {}, 'How to play'), words.play ? list('ol', words.play) : h('p', {}, words.text),
    say(words.say), watch(words.watch || 'Players ' + w.idea + '.'),
    words.ask && fold('At the end', h('p', {}, words.ask)), foot];
  return [essHow(content, step.activities, name, essPick(w, ess.day, step.activities)), foot];
}

// The picture opens full screen on a tap.
function essDiagram(a, name) {
  const img = h('img', { class: 'ess-diagram', src: a.diagram.split(';')[0], alt: a.diagram_caption || 'Set up for ' + name });
  enlargeOnTap(img, 0, [img], () => (a.diagram_caption || '').split('\n')[0], name);
  return [img, h('div', { class: 'muted diagram-count' }, 'Tap to enlarge')];
}

// How to run a library activity.
function essHow(content, a, name, pick) {
  const say = text => text && h('div', { class: 'ess-say' }, h('div', { class: 'eyebrow' }, 'Say this'), h('p', {}, '“' + text + '”'));
  const watch = text => text && h('div', { class: 'ess-ask' }, h('div', { class: 'eyebrow' }, 'Watch for'), h('p', {}, text));
  const fold = (title, ...inside) => h('details', { class: 'ess-more' }, h('summary', {}, title), inside);
  const list = (tag, lines) => h(tag, {}, lines.map(x => h('li', {}, x)));
  const own = content.cards?.[a.slug];
  const [first] = (a.coaching_points || '').split('\n');
  const [cue, ask] = first.split(' Ask: ');
  const extra = (own ? [] : [['Rules', a.rules], ['Scoring', a.scoring], ['Too easy or too hard', a.progressions]]).filter(x => x[1]);
  const picture = pick?.diagram || own?.diagram || a.diagram;
  return [
    picture && essDiagram({ ...a, diagram: picture }, name),
    pick?.today && h('div', { class: 'ess-try' }, h('strong', {}, 'Today'), h('p', {}, pick.today)),
    h('h2', {}, 'Set it up'), own ? list('ul', own.setup) : h('p', { class: 'ess-lines' }, a.setup || a.objective),
    own && [h('h2', {}, 'How to play'), list('ol', own.play)],
    say(own ? own.say : ask), watch(own ? own.watch : cue),
    own && fold('Easier or harder', list('ul', own.adjust)),
    extra.length > 0 && fold('Rules and more', extra.map(([k, v]) => [h('h3', {}, k), h('p', { class: 'ess-lines' }, v)])),
    (own?.kit || a.equipment) && fold('Equipment', h('p', {}, own?.kit || a.equipment))].filter(Boolean);
}

// The practice on paper: the same words as the cards, plus the two Reflect questions to answer later.
function essPrint(content, w, session, items, time) {
  const rows = items.map(i => {
    const a = i.activities, own = content.cards?.[a.slug], pick = essPick(w, ess.day, a);
    const [cue, ask] = (a.coaching_points || '').split('\n')[0].split(' Ask: ');
    const say = own ? own.say : ask;
    return { name: essName(content, a), picture: sheetPicture({ ...a, diagram: pick?.diagram || own?.diagram || a.diagram }), time: i.minutes + ' min', tags: [i.slot === 'opening' ? 'Play' : essBackup(content, i) ? 'Backup' : 'Practice'],
      parts: [['', essLine(content, a)], ...(pick?.today ? [['Today:', pick.today]] : []), ['Set it up', own ? own.setup : a.setup || a.objective],
        ['How to play', own ? own.play : [a.rules, a.scoring].filter(Boolean).join(' ')],
        ['Say:', say && '“' + say + '”'], ['Watch for:', own ? own.watch : cue]] };
  });
  const card = c => ({ name: c.name, picture: sheetPicture(c), time: c.minutes + ' min', tags: ['Play'],
    parts: [['Set it up', c.setup], c.play ? ['How to play', c.play] : ['', c.text], ['Say:', '“' + c.say + '”'], ['Watch for:', c.watch || 'Players ' + w.idea + '.']].filter(p => p[1]) });
  if (content.opening) rows.unshift(card(content.opening));
  rows.push(card(content.closing));
  openSheet({ head: { title: 'Week ' + (ess.week + 1) + ': ' + w.focus, sub: [team().name, shortDate(session.session_on), time].filter(Boolean).join(' · '),
    lines: [['', w.why]], bring: essNeeds(content, items, w) }, rows,
    after: [w.ask + '   Yes / Sometimes / Not yet', 'How challenging was it?   Too easy / About right / Too hard'] });
}

// The one line that says what players do.
const essLine = (content, a) => content.weeks.filter(w => !w.coach_choice)
  .flatMap(w => w.days.flatMap(d => essPicks(w, d))).find(x => x.slug === a.slug)?.note || content.cards?.[a.slug]?.line || a.objective;

// Swap one activity for another of the same block that isn't already in this practice. Each choice
// says what players do, and can be read all the way through before it's picked.
function essSwap(content, item, items) {
  const box = h('details', { class: 'ess-swap' }, h('summary', {}, '⇄ Swap'));
  box.addEventListener('toggle', async () => {
    if (!box.open || box.dataset.filled) return;
    box.dataset.filled = '1';
    let all;
    try {
      all = essForAge(await q(db.from('activities').select('*').eq('club_id', await essLib()).is('team_id', null)
        .order('name')), content).filter(a => a.block === item.activities.block || (content.own_games && item.slot === 'opening'));
    } catch (e) {
      delete box.dataset.filled;
      box.open = false;
      state.flash = { text: 'Could not load the other games.', error: true };
      return render();
    }
    const used = new Set(items.map(i => i.activity_id));
    const opening = item.slot === 'opening';
    const choices = all.filter(a => !used.has(a.id) && (a.kind === 'opening SSG') === opening);
    box.append(choices.length ? h('p', { class: 'muted' }, 'Pick a different game. Your week’s idea stays the same.')
      : h('p', { class: 'muted' }, 'No other games for this spot yet.'),
      ...choices.map(a => {
        const how = h('details', { class: 'ess-how' }, h('summary', {}, 'How to run it'));
        how.addEventListener('toggle', () => { if (how.open && how.children.length === 1) how.append(h('div', { class: 'ess-body' }, essHow(content, a, essName(content, a)))); });
        return h('div', { class: 'ess-choice' }, h('div', { class: 'ess-game' }, h('div', {}, h('strong', {}, essName(content, a)), h('p', {}, essLine(content, a))), essGameArt(content, a)), how,
          h('button', { type: 'button', class: 'secondary', onclick: () => act(() => essReplace(item, a.id)) }, 'Use this one'));
      }));
  });
  return box;
}
// The row is removed and added again, so the note that belonged to the old activity goes with it.
async function essReplace(item, activityId) {
  await q(db.from('session_activities').insert({ session_id: item.session_id, team_id: item.team_id, activity_id: activityId,
    status: 'approved', position: item.position, slot: item.slot, minutes: item.minutes }));
  await q(db.from('session_activities').delete().eq('id', item.id));
}

// Coach's choice week: pick three from the library.
function essChoose(content, session) {
  if (!isHead()) return h('p', { class: 'card' }, 'Coach’s choice. The head coach picks the games.');
  const form = h('form', { class: 'card add' }, h('p', {}, h('strong', {}, 'Pick the games your group loves'), content.opening ? ' · one main game and a backup.' : ' · one game to open, two to practice.'));
  const planned = ess.before.length ? q(db.from('session_activities').select('activity_id').in('session_id', ess.before)).catch(() => []) : [];
  Promise.all([essLib().then(lib => q(db.from('activities').select('id,slug,name,kind,ages,objective').eq('club_id', lib).is('team_id', null).order('name'))), planned]).then(([rows, was]) => {
    const all = essForAge(rows, content), slots = essSlots(content);
    // Games from this season's practices come first. They were planned, which doesn't mean they were played.
    const inPlan = new Set(was.map(x => x.activity_id));
    const choose = (label, name, opening, start) => {
      const fits = all.filter(a => (a.kind === 'opening SSG') === opening);
      const groups = [['From your practices', fits.filter(a => inPlan.has(a.id))], ['More games to try', fits.filter(a => !inPlan.has(a.id))]].filter(g => g[1].length);
      const order = groups.flatMap(g => g[1]), first = order[start] || order[0];
      const about = h('p', { class: 'muted ess-about' });
      const tell = id => { const a = order.find(x => x.id === id); about.replaceChildren(...(a ? [h('span', {}, essLine(content, a)), essGameArt(content, a)].filter(Boolean) : [])); };
      const select = h('select', { name, onchange: () => tell(select.value) }, groups.map(([title, list]) => h('optgroup', { label: title }, list.map(a => h('option', { value: a.id, selected: a === first }, essName(content, a))))));
      tell(first?.id);
      return h('div', { class: 'ess-pick' }, h('label', {}, label, select), about);
    };
    form.append(...(content.opening ? [] : [choose('Opening game', 'opening', true, 0)]), choose(content.backup ? 'Main game' : 'Practice 1', 'practice_a', false, 0),
      choose(content.backup ? 'Backup' : 'Practice 2', 'practice_b', false, 1), h('button', { class: 'primary' }, 'Use these'));
    form.onsubmit = onSubmit(v => {
      if (v.practice_a === v.practice_b) throw new Error('Pick two different practice games.');
      return q(db.from('session_activities').insert(slots.map(([slot, , minutes], n) => ({ session_id: session.id, team_id: state.teamId,
        activity_id: v[slot], status: 'approved', position: n + 1, slot, minutes }))));
    });
  });
  return form;
}

// Counts down from the activity's minutes. It runs off the clock, so a locked phone doesn't slow it,
// and the end time is kept on the phone, so a reload doesn't lose it. It makes no sound.
let essTimers;
function essTimer(key, minutes) {
  essTimers ||= new Map(Object.entries(essStore.get('ess-timers') || {}).filter(([, end]) => Date.now() - end < 3600e3));
  const left = () => { const end = essTimers.get(key); return end ? Math.max(0, Math.round((end - Date.now()) / 1000)) : minutes * 60; };
  const show = () => Math.floor(left() / 60) + ':' + String(left() % 60).padStart(2, '0');
  const label = () => essTimers.has(key) ? show() : 'Timer ' + show();
  const button = h('button', { type: 'button', class: 'secondary', 'aria-label': 'Start or reset the timer', onclick: () => {
    if (essTimers.has(key)) essTimers.delete(key); else essTimers.set(key, Date.now() + minutes * 60000);
    essStore.set('ess-timers', Object.fromEntries(essTimers));
    button.textContent = label();
    tick();
  } }, label());
  let ticking = false;
  const tick = () => {
    if (ticking) return;
    ticking = true;
    setTimeout(() => { ticking = false; if (!essTimers.has(key) || !button.isConnected) return; button.textContent = show(); tick(); }, 500);
  };
  tick();
  return button;
}

// Two questions, saved together on the practice, and an optional note only its author can read.
// The note goes in the same private journal Coach uses.
const essDrafts = new Map(); // what's been typed and not saved, so a redraw doesn't lose it
// A small surprise: after the season's last practice is reflected on, a thank you takes the Reflect card's place
// until the coach moves on or reloads. Left out of the guide and What's new on purpose (Justin, Dec 29).
const essThanks = (content, id) => h('div', { class: 'card ess-thanks', role: 'status' }, content.celebration ? essFilm(content.celebration, ess.filmed === (ess.filmed = id)) : essArt(content.gang, 'big'), h('h2', {}, 'That’s a season!'),
  h('p', {}, 'You showed up, and your players got to play. Good job and thanks Coach.'));

function essCheckIn(session, w) {
  const answers = {}, before = ess.said; // before: what's saved. answers: only what's tapped now
  let entry; // the note already saved for this practice; undefined until it has loaded
  const mineNote = () => db.from('journal_entries').select('id,body').eq('session_id', session.id).eq('author_id', state.user.id).is('session_activity_id', null);
  const note = h('textarea', { id: 'ess-note', rows: 2, maxlength: 500, placeholder: 'Jake needs a partner. Bring more cones.' });
  note.value = essDrafts.get(session.id) || '';
  const ready = () => { save.disabled = !Object.keys(answers).length && !essDrafts.has(session.id); };
  note.addEventListener('input', () => { essDrafts.set(session.id, note.value); ready(); });
  q(mineNote()).then(([found]) => {
    entry = found || null;
    if (found && !essDrafts.has(session.id)) note.value = found.body || '';
  }).catch(() => {});
  const save = h('button', { type: 'button', class: 'primary ess-go', disabled: true, onclick: () => act(async () => {
    if (Object.keys(answers).length) {
      // Not an upsert: coaches may only change the answers on a saved row, and an upsert rewrites every column.
      const [mine] = await q(db.from('feedback').select('id').eq('session_id', session.id).eq('author_id', state.user.id).is('session_activity_id', null));
      await q(mine ? db.from('feedback').update(answers).eq('id', mine.id)
        : db.from('feedback').insert({ session_id: session.id, team_id: state.teamId, author_id: state.user.id, ...answers }));
    }
    if (essDrafts.has(session.id)) {
      const body = essDrafts.get(session.id).trim();
      const [found] = await q(mineNote());
      // An emptied note is removed; one that hadn't loaded yet when it was left empty stays.
      if (body) await q(found ? db.from('journal_entries').update({ body }).eq('id', found.id)
        : db.from('journal_entries').insert({ body, team_id: state.teamId, session_id: session.id, written_on: session.session_on }));
      else if (found && entry) await q(db.from('journal_entries').delete().eq('id', found.id));
      essDrafts.delete(session.id);
    }
    ess.step = null;
    if (session.id === ess.last && !before) ess.thanks = session.id;
    essKeep();
  }, before || session.id === ess.last ? 'Saved.' : 'Saved. Nice work today.').then(() => document.querySelector('.ess-thanks')?.scrollIntoView({ block: 'center' })) }, before ? 'Save changes' : 'Save');
  ready();
  const question = (text, field, options) => {
    const buttons = options.map(([value, label]) => h('button', { type: 'button', class: 'secondary', 'aria-pressed': String(before?.[field] === value), onclick: e => {
      answers[field] = value; save.disabled = false;
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    } }, label));
    return [h('h3', {}, text), h('div', { class: 'ess-answers' }, buttons)];
  };
  return [question(w.ask, 'objective', [['yes', 'Yes'], ['partly', 'Sometimes'], ['no', 'Not yet']]),
    question('How challenging was today’s practice?', 'difficulty', [['easy', 'Too easy'], ['moderate', 'About right'], ['hard', 'Too hard']]),
    h('label', { class: 'ess-note-label', for: 'ess-note' }, 'Note to self (optional)'), note,
    h('p', { class: 'muted' }, 'Only you can see this note.'),
    save];
}

// What the coach said after the latest earlier practice, played back. It only repeats their answers
// and suggests what to do; the plan itself doesn't change.
async function essLastTime(plan, earlier, per, content, items) {
  if (!earlier.length) return null;
  const ids = earlier.map(s => s.id);
  const [rows, notes] = await Promise.all([
    q(db.from('feedback').select('session_id,objective,difficulty').eq('team_id', state.teamId).eq('author_id', state.user.id).in('session_id', ids)),
    q(db.from('journal_entries').select('session_id,body').eq('author_id', state.user.id).in('session_id', ids)).catch(() => [])]);
  const at = Math.max(-1, ...[...rows, ...notes.filter(n => n.body)].map(r => ids.indexOf(r.session_id)));
  if (at < 0) return null;
  const last = rows.find(r => r.session_id === ids[at]) || {};
  const note = notes.find(n => n.session_id === ids[at] && n.body)?.body;
  const was = plan[Math.floor(at / per)], idea = was.idea;
  const said = (was.said || { yes: 'your players were ' + idea + '.', partly: 'your players were sometimes ' + idea + '. Keep cheering it when you see it.',
    no: 'your players weren’t yet ' + idea + '. That’s normal. Show it once, then let them play.' })[last.objective]; // a week can have its own replies
  const recent = ids.length - at <= per; // more than a week of practices ago: say which week it was, and leave today's games alone
  const text = said ? (recent ? 'Last time, ' : 'Back in week ' + (Math.floor(at / per) + 1) + ', ') + said : '';
  // Too hard or too easy: today's main game has its own easier or harder way. It's only a suggestion; nothing changes by itself.
  const main = items.find(i => i.slot === 'practice_a')?.activities;
  const how = recent && { hard: ['too hard', 'an easier way', /^(Too hard[^?]*\?|Easier:) /], easy: ['too easy', 'a harder way', /^(Too easy[^?]*\?|Harder:) /] }[last.difficulty];
  const line = how && content.cards?.[main?.slug]?.adjust.find(x => how[2].test(x))?.replace(how[2], '');
  if (!text && !note && !line) return null;
  return h('div', { class: 'card ess-last' }, text && h('p', {}, text),
    line && h('div', { class: 'ess-try' }, h('strong', {}, 'Try this today'), h('p', {}, 'It felt ' + how[0] + ' last time. ' + essName(content, main) + ' has ' + how[1] + ': ' + line)),
    note && h('details', {}, h('summary', {}, 'View my private note'), h('p', { class: 'ess-lines' }, note)));
}
