'use strict';
// Weekly check-in: a head coach tells the club's director of coaching (DOC) how the week is going, and can ask for a hand.
// Only for a coach whose club has a DOC who is somebody else. Coaches on their own never see any of this.
// It is separate from Reflect on purpose: reflections and the journal stay with the coach. Database: 074_check_ins.sql.
const GOING = { well: 'Going well', mixed: 'Mixed', hand: 'Could use a hand' };
const HELP = { ideas: 'Ideas', visit: 'A visit', talk: 'A talk' };
const HELP_ASKED = { ideas: 'Asked for ideas.', visit: 'Asked for a visit.', talk: 'Asked for a talk.' };

// The club's DOCs, not counting you. None means no check-in. Asked once per team per visit.
const docsKnown = new Map();
async function clubDocs(teamId = state.teamId) {
  const key = state.user.id + teamId;
  if (!docsKnown.has(key)) docsKnown.set(key, await q(db.rpc('club_docs', { p_team: teamId })) || []);
  return docsKnown.get(key);
}
const docWord = docs => docs.length === 1 && docs[0].display_name ? docs[0].display_name + ', your DOC,' : 'Your DOC';

// "Not this week" stays on this device. The DOC sees the same thing as for a coach who hasn't answered.
const checkinKey = week => ['checkin-skip', state.user?.id, state.teamId, week].join('-');
const isSkipped = week => { try { return !!localStorage.getItem(checkinKey(week)); } catch (e) { return state.checkinSkip === checkinKey(week); } };
function setSkipped(week, on) {
  state.checkinSkip = on ? checkinKey(week) : null;
  try { on ? localStorage.setItem(checkinKey(week), '1') : localStorage.removeItem(checkinKey(week)); } catch (e) { /* storage can be off */ }
}

// What Home needs, or null when there is nobody to check in with. Never worth blocking Home over.
async function loadCheckin() {
  if (!isHead() || team().plan === 'essentials') return null;
  const docs = await clubDocs();
  if (!docs.length) return null;
  const week = mondayOf(todayIso());
  const row = await q(db.from('check_ins').select('*').eq('team_id', state.teamId).eq('author_id', state.user.id).eq('week_of', week).maybeSingle());
  return { docs, week, row };
}

// On My profile, for every coach on a team whose club has a DOC. Stays hidden otherwise.
function docSeesLink() {
  const line = h('p', { hidden: true }, h('button', { type: 'button', class: 'link', onclick: () => goTo('docsees') }, 'What your DOC sees ›'));
  clubDocs().then(docs => { line.hidden = !docs.length; }).catch(() => {});
  return line;
}

// Exactly what the DOC gets: nothing is added to it anywhere else.
const checkinPreview = v => h('div', { class: 'checkin-preview' },
  h('strong', {}, state.name + ', ' + team().name),
  h('div', {}, GOING[v.going] + '.' + (v.going === 'hand' ? ' ' + HELP_ASKED[v.help] : '')),
  v.going === 'hand' && v.words && h('p', {}, '“' + v.words + '”'));

function checkinCard(info) {
  if (!info) return null;
  const { docs, week, row } = info, key = state.teamId + week;
  const see = h('button', { type: 'button', class: 'link', onclick: () => goTo('docsees') }, 'What your DOC sees ›');
  const card = h('div', { class: 'card checkin-card' });
  const edit = start => { state.checkin = { key, ...start }; draw(); };
  const save = () => {
    const v = state.checkin, hand = v.going === 'hand';
    const values = { going: v.going, help: hand ? v.help : null, words: hand ? v.words.trim() || null : null };
    return act(async () => {
      if (row) {
        const kept = await q(db.from('check_ins').update(values).eq('team_id', state.teamId).eq('author_id', state.user.id).eq('week_of', week).select('week_of'));
        if (!kept.length) throw new Error('That week is over, so it can’t be changed.');
      } else await q(db.from('check_ins').insert({ team_id: state.teamId, week_of: week, ...values }));
      state.checkin = null; setSkipped(week, false);
    }, 'Shared with your DOC.');
  };
  function draw() {
    const v = state.checkin?.key === key ? state.checkin : null;
    const choice = (options, name, cls) => h('div', { class: 'checkin-choice ' + cls, role: 'group', 'aria-label': name === 'going' ? 'How the week is going' : 'What would help' },
      Object.entries(options).map(([k, label]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(v?.[name] === k),
        onclick: () => { edit({ going: null, help: null, words: '', ...v, [name]: k }); card.querySelector('.' + cls + ' [aria-pressed=true]')?.focus(); } }, label)));
    // Already shared, or not this week: one quiet line.
    if (!v && row) return card.replaceChildren(h('div', { class: 'label' }, 'This week, for your DOC'), checkinPreview(row),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'link', onclick: () => edit({ going: row.going, help: row.help, words: row.words || '' }) }, 'Change it'),
        h('button', { type: 'button', class: 'link', onclick: () => act(() => q(db.from('check_ins').delete().eq('team_id', state.teamId).eq('author_id', state.user.id).eq('week_of', week)), 'Taken back. Your DOC no longer sees it.') }, 'Take it back'), see));
    if (!v && isSkipped(week)) return card.replaceChildren(h('div', { class: 'row' }, h('span', { class: 'grow muted' }, 'No check-in this week.'),
      h('button', { type: 'button', class: 'link', onclick: () => { setSkipped(week, false); draw(); } }, 'Check in after all')));
    const hand = v?.going === 'hand', ready = v?.going && (!hand || v.help);
    const preview = h('div', {}, ready && checkinPreview(v));
    const words = hand && h('textarea', { rows: 3, maxLength: 500, value: v.words, oninput: e => { v.words = e.target.value; if (ready) preview.replaceChildren(checkinPreview(v)); } });
    card.replaceChildren(...[
      h('h2', {}, 'How’s your week going?'),
      h('p', { class: 'muted' }, 'A quick word to your DOC. Your reflections stay with you.'),
      choice(GOING, 'going', 'going'),
      hand && h('div', { class: 'label' }, 'What would help?'), hand && choice(HELP, 'help', 'help'),
      hand && h('label', {}, 'Say a little more (optional)', words), hand && h('p', { class: 'muted hint' }, 'Leave player names out.'),
      ready && h('div', { class: 'label' }, docWord(docs) + ' will see exactly this'), ready && preview,
      h('div', { class: 'row' }, ready && h('button', { type: 'button', class: 'primary', onclick: e => { e.target.disabled = true; save(); } }, 'Share with my DOC'),
        row ? h('button', { type: 'button', class: 'link', onclick: () => { state.checkin = null; draw(); } }, 'Cancel')
          : h('button', { type: 'button', class: ready ? 'secondary' : 'link', onclick: () => { state.checkin = null; setSkipped(week, true); draw(); } }, 'Not this week'), !ready && see),
      ready && see].filter(Boolean));
  }
  draw();
  return card;
}

// Every line here matches a rule in the database. Change a rule about what a DOC reads, change this page too.
async function docSeesView() {
  state.head = { title: 'What your DOC sees', sub: h('button', { type: 'button', class: 'link crumb', onclick: () => goTo('home') }, '‹ My week') };
  const docs = await clubDocs();
  if (!docs.length) return [h('div', { class: 'card' }, h('p', {}, 'Nobody else is director of coaching for this team’s club, so there is no one to share with.'))];
  const list = items => h('ul', {}, items.map(([b, t]) => h('li', {}, h('strong', {}, b), ' ', t)));
  const names = docs.map(d => d.display_name).filter(Boolean).join(', ');
  return [names && h('p', { class: 'muted' }, 'Director of coaching: ' + names + '.'),
    h('div', { class: 'card help-sec' }, h('h2', {}, 'Only if you share it'), list([
      ['Your weekly check-in.', 'How it’s going, and what would help if you ask. Head coaches only. You see it before you send it, and can take it back.']])),
    h('div', { class: 'card help-sec' }, h('h2', {}, 'Always'), list([
      ['Published practices.', 'The plan and its activities.'],
      ['Your season.', 'Dates, schedule, phases, each week’s theme and focus, your practice and pregame routines, and team resources.'],
      ['Games.', 'Scores, keys and the quick summary.'],
      ['Your roster.', 'Player names, numbers and positions. Not parent emails.'],
      ['Development plans.', 'How many blocks a player has met, once a plan is approved. Nothing else from it.'],
      ['Who’s coming.', 'Coaches’ In, Maybe or Out answers.'],
      ['Comments on activities your team wrote.', 'What coaches say when they reflect on one of those activities. Choose “Just for me” to keep the words private.'],
      ['The club feed.', 'What anyone posts to the whole club.']])),
    h('div', { class: 'card help-sec' }, h('h2', {}, 'Never'), list([
      ['Your reflections and journal.', 'Apart from the activity comments above.'],
      ['Player notes and ratings.', 'And who is limited or out.'],
      ['Game notes and game reports.', ''],
      ['Practices you haven’t published.', ''],
      ['Your team’s own feed.', '']])),
    h('p', { class: 'muted' }, 'A DOC who also coaches your team sees what any coach on the team sees.')];
}
