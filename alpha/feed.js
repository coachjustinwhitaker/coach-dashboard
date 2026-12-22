'use strict';
// Team feed. Nothing here is required: coaches post when there is something worth sharing.

const FEED_NOTE = 'Coaches on this team can read this. No medical info or private details about a player.';
const CLUB_NOTE = 'Every coach in the club can read this. Keep players out of it: no names, nothing private.';

// A web address typed without http:// still works. Anything else is refused.
function webLink(text) {
  const raw = (text || '').trim();
  if (!raw) return null;
  let url;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw); } catch (e) { url = null; }
  if (!url || !/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) throw new Error('That does not look like a web link.');
  return url.href;
}

// YouTube and Vimeo play inside the feed. Returns the player address, or null for any other link.
function playerFor(link) {
  const url = new URL(link);
  const host = url.hostname.replace(/^(www|m)\./, '');
  let id;
  if (host === 'youtu.be') id = url.pathname.slice(1);
  else if (host === 'youtube.com') id = url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
  if (id) return /^[\w-]{11}$/.test(id) ? 'https://www.youtube-nocookie.com/embed/' + id : null;
  const vimeo = host === 'vimeo.com' && url.pathname.match(/^\/(\d+)(?:\/([0-9a-f]+))?\/?$/);
  return vimeo ? 'https://player.vimeo.com/video/' + vimeo[1] + (vimeo[2] ? '?h=' + vimeo[2] : '') : null;
}

function linkBlock(link) {
  if (!link || !/^https?:\/\//i.test(link)) return null;
  const player = playerFor(link);
  return h('div', { class: 'shared' },
    player && h('iframe', { class: 'clip', src: player, title: 'Video clip', loading: 'lazy', allowFullscreen: true,
      referrerPolicy: 'strict-origin-when-cross-origin' }),
    h('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, player ? 'Open the video' : new URL(link).hostname.replace(/^www\./, '') + ' ↗'));
}

// A box that keeps what you typed when the screen redraws.
function draftBox(key, tag, props) {
  const box = h(tag, { ...props, value: state.drafts.get(key) || '', oninput: () => state.drafts.set(key, box.value) });
  return box;
}

// ---- One feed, used on the Feed tab, on Home and in a week's Talk ----
// Every post says who can read it (Team only or Club) and, when it's about a week, which week.

const weekTagText = w => 'Week of ' + new Date(w + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

// The week coaches are talking about: the week of the team's next practice or game, else this week.
async function talkWeek() {
  const today = todayIso();
  const [s] = await q(db.from('planned_sessions').select('session_on').eq('team_id', state.teamId).eq('cancelled', false).gte('session_on', today).order('session_on').limit(1));
  return mondayOf(s?.session_on || today);
}

// Team posts for this team plus club posts, newest first. `week` keeps only that week's team posts.
async function loadPosts({ week, limit = 50 } = {}) {
  const sel = '*,profiles(display_name),activities(*),progressions(id,name,progression_steps(position,activity_id)),post_comments(*,profiles(display_name)),post_reactions(*)';
  const clubId = team().club_id;
  const teamQ = onTeam() ? db.from('posts').select(sel).eq('team_id', state.teamId).eq('club', false) : null;
  const [mine, club] = await Promise.all([
    teamQ ? q((week ? teamQ.eq('week_of', week) : teamQ).order('created_at', { ascending: false }).limit(limit)) : [],
    week ? [] : q(db.from('posts').select(sel).eq('club', true).eq('club_id', clubId).order('created_at', { ascending: false }).limit(limit))]);
  return [...mine, ...club].sort((x, y) => y.created_at.localeCompare(x.created_at)).slice(0, limit);
}

// A video shows as a thumbnail; tap it to play here. Other links show their site.
function videoThumb(link) {
  if (!link || !/^https?:\/\//i.test(link)) return null;
  const player = playerFor(link);
  if (!player) return h('a', { class: 'post-link', href: link, target: '_blank', rel: 'noopener noreferrer' }, new URL(link).hostname.replace(/^www\./, '') + ' ↗');
  const yt = player.match(/embed\/([\w-]{11})/)?.[1];
  const box = h('button', { type: 'button', class: 'thumb-video', 'aria-label': 'Play the video', onclick: () => {
    box.replaceWith(h('iframe', { class: 'clip', src: player + (player.includes('?') ? '&' : '?') + 'autoplay=1', title: 'Video clip', allow: 'autoplay; fullscreen', allowFullscreen: true, referrerPolicy: 'strict-origin-when-cross-origin' }));
  } }, yt && h('img', { src: 'https://i.ytimg.com/vi/' + yt + '/mqdefault.jpg', alt: '', loading: 'lazy' }), h('span', { class: 'play' }, '▶'));
  return box;
}

// The composer: one line until you start, then who sees it, the week tag and a link.
function postComposer({ key, week, lockWeek = false, teamOnly = false, placeholder }) {
  const canClub = !teamOnly, canTeam = onTeam();
  const st = (state.composer ||= {})[key] ||= { club: !canTeam, tagged: !!week };
  const words = draftBox('post-' + key, 'textarea', { name: 'body', rows: 1, maxLength: 2000, 'aria-label': 'Your post',
    placeholder: placeholder || (lockWeek ? 'Say something about this week…' : 'Share something with your staff…') });
  const link = draftBox('link-' + key, 'input', { name: 'link', maxLength: 500, inputMode: 'url', autocapitalize: 'none', placeholder: 'YouTube, Vimeo or article link (optional)' });
  const started = state.drafts.get('post-' + key) || state.drafts.get('link-' + key);
  const chip = (label, on, go, cls = '') => h('button', { type: 'button', class: 'chip small-chip ' + cls, 'aria-pressed': String(on), onclick: go }, label);
  const redraw = () => form.replaceWith(postComposer({ key, week, lockWeek, teamOnly, placeholder }));
  const form = h('form', { class: 'composer' + (started || st.open ? ' open' : ''), onfocusin: e => { st.open = true; e.currentTarget.classList.add('open'); }, onsubmit: e => {
      e.preventDefault();
      keepPlace(async () => {
        const club = canTeam ? st.club : true;
        const rec = { team_id: onTeam() ? state.teamId : state.teams.find(t => t.role !== 'view' && t.club_id === team().club_id)?.id, club,
          body: words.value.trim() || null, link: webLink(link.value), week_of: !club && week && (lockWeek || st.tagged) ? week : null };
        if (!rec.body && !rec.link) throw new Error('Write something or add a link first.');
        await q(db.from('posts').insert(rec));
        state.drafts.delete('post-' + key); state.drafts.delete('link-' + key);
        st.open = false;
      });
    } },
    h('div', { class: 'compose-row' }, avatar(state.user.id, state.name, 'small'), words),
    h('div', { class: 'compose-more' }, link,
      h('div', { class: 'compose-opts' },
        canTeam && canClub && !lockWeek && [h('span', { class: 'muted' }, 'Who sees this'),
          chip(team().name + ' only', !st.club, () => { st.club = false; redraw(); }),
          chip('Whole club', st.club, () => { st.club = true; st.tagged = false; redraw(); })],
        week && !lockWeek && !st.club && chip((st.tagged ? '✓ ' : '+ ') + weekTagText(week), st.tagged, () => { st.tagged = !st.tagged; redraw(); }, 'week-chip'),
        h('button', { class: 'primary small post-btn' }, 'Post')),
      h('p', { class: 'muted compose-note' }, 'No medical info or private details about a player.' + (lockWeek ? ' Shows in the Feed and on Home too, tagged to this week.' : ''))));
  return form;
}

// One post: who, when, who can read it, its week; the words, a video or link, a shared activity; reactions; replies folded.
function postCard(post, { names, stepActs = new Map(), upcoming = [], compact = false, weekTitles = new Map(), inWeek = false }) {
  const who = row => row.profiles?.display_name || names.get(row.author_id) || 'Coach';
  const when = row => { const d = dayNum(todayIso()) - dayNum(row.created_at.slice(0, 10));
    return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : new Date(row.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
  const mayRemove = row => row.author_id === state.user.id || (isHead() && post.team_id === state.teamId) || (post.club && state.docClubs.includes(post.club_id));
  const fromTeam = post.club && state.teams.find(t => t.id === post.team_id);
  const fromName = fromTeam ? (fromTeam.id !== state.teamId ? fromTeam.name : '') : post.from_team || '';
  const scope = post.club ? 'Club' + (fromName ? ' · from ' + fromName : '') : 'Team only';
  const weekTag = post.week_of && !post.club && !inWeek && h('button', { type: 'button', class: 'week-tag', onclick: () => openWeek(post.week_of) },
    weekTagText(post.week_of) + (weekTitles.get(post.week_of) ? ' · ' + weekTitles.get(post.week_of) : '') + ' ›');
  const replies = [...(post.post_comments || [])].sort((x, y) => x.created_at.localeCompare(y.created_at));
  const replyBox = () => {
    const key = 'reply-' + post.id;
    const box = draftBox(key, 'input', { maxLength: 2000, 'aria-label': 'Reply', placeholder: 'Reply' });
    return h('form', { class: 'reply', onsubmit: e => {
        e.preventDefault();
        const body = box.value.trim();
        if (body) keepPlace(async () => { await q(db.from('post_comments').insert({ post_id: post.id, team_id: post.team_id, body })); state.drafts.delete(key); state.open.add('replies-' + post.id); });
      } }, box, h('button', { class: 'secondary small' }, 'Send'));
  };
  return h('article', { class: 'card post-card' + (compact ? ' compact' : '') },
    h('div', { class: 'post-head' }, avatar(post.author_id, who(post), 'small'), h('strong', {}, who(post)),
      h('span', { class: 'muted post-meta' }, when(post) + ' · ' + scope), weekTag,
      mayRemove(post) && !compact && removeBtn('this post and its replies', () => q(db.from('posts').delete().eq('id', post.id)))),
    h('div', { class: 'post-body' + (post.link && playerFor(post.link) ? ' with-thumb' : '') },
      post.body && h('div', { class: 'words' }, post.body),
      videoThumb(post.link)),
    !compact && post.activities && fold('post-act-' + post.id, { class: 'shared tile bk-' + post.activities.block },
      h('span', {}, h('span', { class: 'headline' }, post.activities.name), h('span', { class: 'kind' }, blockText(post.activities)), h('span', { class: 'peek' })),
      activityBody(post.activities)),
    compact && post.activities && h('div', { class: 'muted' }, 'Shared ' + post.activities.name),
    !compact && post.progressions && progressionBlock(post.progressions, stepActs, upcoming, 'post-prog-' + post.id),
    h('div', { class: 'post-foot' }, reactionBar(post, names),
      compact ? (replies.length > 0 && h('span', { class: 'muted' }, replies.length + (replies.length === 1 ? ' reply' : ' replies')))
        : fold('replies-' + post.id, { class: 'replies' }, replies.length ? replies.length + (replies.length === 1 ? ' reply' : ' replies') : 'Reply',
          replies.map(c => h('div', { class: 'reply-line' },
            h('div', {}, h('strong', {}, who(c)), h('span', { class: 'muted' }, ' · ' + when(c)),
              mayRemove(c) && removeBtn('this reply', () => q(db.from('post_comments').delete().eq('id', c.id)))),
            h('div', { class: 'words' }, c.body))),
          onTeam() && replyBox())));
}

// Week titles for the week tags: the team's theme for each week.
async function weekTitlesFor(posts) {
  const weeks = [...new Set(posts.map(p => p.week_of).filter(Boolean))];
  if (!weeks.length || !onTeam()) return new Map();
  const rows = await q(db.from('week_focus').select('week_of,focus').eq('team_id', state.teamId).in('week_of', weeks)).catch(() => []);
  return new Map(rows.filter(r => r.focus).map(r => [r.week_of, r.focus]));
}

async function feedView() {
  const week = onTeam() ? await talkWeek() : null;
  const all = await loadPosts();
  const filter = state.feedFilter || 'all';
  const posts = all.filter(p => filter === 'team' ? !p.club : filter === 'club' ? p.club : filter === 'week' ? p.week_of === week && !p.club : true);
  const names = new Map([...(state.people || [])].map(([id, p]) => [id, p.display_name]));
  for (const [id, name] of await coachNames()) names.set(id, name);
  const stepIds = [...new Set(posts.flatMap(p => (p.progressions?.progression_steps || []).map(x => x.activity_id)))];
  const stepActs = new Map(stepIds.length ? (await q(db.from('activities').select('*').in('id', stepIds))).map(a => [a.id, a]) : []);
  const upcoming = stepIds.length && onTeam() ? await practicesToPlan() : [];
  const weekTitles = await weekTitlesFor(posts);
  // Filters only change what you see. Who can read a post is set when it's posted.
  const chips = h('div', { class: 'chips feed-filters' }, [['all', 'All'], ...(onTeam() ? [['team', 'Team']] : []), ['club', 'Club'], ...(week ? [['week', 'This week']] : [])].map(([k, label]) =>
    h('button', { type: 'button', class: 'chip', 'aria-pressed': String(filter === k), onclick: () => { state.feedFilter = k; render(); } }, label)));
  return [h('h1', {}, 'Feed'), postComposer({ key: 'feed-' + state.teamId, week }), chips,
    posts.length ? posts.map(p => postCard(p, { names, stepActs, upcoming, weekTitles }))
      : emptyNote(filter === 'week' ? 'Nothing about this week yet. Ask your staff what they think of the plan.' : 'Nothing posted yet. Share a clip, a question or an activity your team liked.')];
}

// A shared progression: each step opens like an activity; a coach can add the whole sequence to a practice.
function progressionBlock(p, acts, upcoming, key) {
  const steps = [...(p.progression_steps || [])].sort((a, b) => a.position - b.position).map(x => acts.get(x.activity_id)).filter(Boolean);
  const mins = steps.reduce((t, a) => t + (a.minutes || 0), 0);
  return fold(key, { class: 'shared tile prog-share' },
    h('span', {}, h('span', { class: 'headline' }, p.name),
      h('span', { class: 'kind' }, steps.length + ' steps' + (mins ? ' · about ' + mins + ' min' : '')), h('span', { class: 'peek' })),
    ...steps.map((a, n) => fold(key + '-' + n, { class: 'shared tile bk-' + a.block },
      h('span', {}, h('span', { class: 'headline' }, 'Step ' + (n + 1) + ' · ' + a.name), h('span', { class: 'kind' }, blockText(a)), h('span', { class: 'peek' })),
      activityBody(a))),
    onTeam() && addProgressionToPractice(p, steps, upcoming));
}

// Offered on a progression in the Library: put it on the team or club feed.
function shareProgression(p) {
  const key = 'share-prog-' + p.id;
  const box = draftBox(key, 'textarea', { rows: 2, maxLength: 2000, 'aria-label': 'Say something', placeholder: 'What is it for? What did you see when you ran it? (optional)' });
  const send = (club, text, cls, done) => h('button', { type: 'button', class: cls, onclick: () => keepPlace(async () => {
    await q(db.from('posts').insert({ team_id: state.teamId, club, progression_id: p.id, body: box.value.trim() || null }));
    state.drafts.delete(key); state.open.delete(key);
  }, done) }, text);
  return fold(key, {}, 'Share to the feed', box,
    h('div', { class: 'row' }, send(true, 'Share with the club', 'primary', 'Shared to the club.'),
      send(false, 'Share with my team', 'secondary', 'Shared to your team.')));
}

// Offered on a library activity: put it in front of the staff and ask what they think.
function shareToFeed(a) {
  const key = 'share-' + a.id;
  const box = draftBox(key, 'textarea', { rows: 2, maxLength: 2000, 'aria-label': 'Say something', placeholder: 'What does everybody think? (optional)' });
  const send = (club, text, cls, done) => h('button', { type: 'button', class: cls, onclick: () => keepPlace(async () => {
    await q(db.from('posts').insert({ team_id: state.teamId, club, activity_id: a.id, body: box.value.trim() || null }));
    state.drafts.delete(key); state.open.delete(key);
  }, done) }, text);
  return fold(key, {}, 'Share to the feed', box,
    h('div', { class: 'row' }, send(false, 'Share with my team', 'primary', 'Shared to your team.'),
      send(true, 'Share with the club', 'secondary', 'Shared to the club.')));
}
