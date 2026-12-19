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

async function feedView() {
  const title = h('h1', {}, 'Feed');
  // Two feeds: this team's own, and one for every coach in the club. A director who coaches no team here sees the club one.
  const clubId = team().club_id;
  const club = !onTeam() || state.feedScope === 'club';
  const from = onTeam() ? state.teamId : state.teams.find(t => t.role !== 'view' && t.club_id === clubId)?.id;
  const query = db.from('posts').select('*,profiles(display_name),activities(*),progressions(id,name,progression_steps(position,activity_id)),post_comments(*,profiles(display_name)),post_reactions(*)')
    .eq('club', club).order('created_at', { ascending: false }).limit(50);
  const posts = (await q(club ? query.eq('club_id', clubId) : query.eq('team_id', state.teamId))).filter(p => !!p.club === club);
  const names = new Map([...(state.people || [])].map(([id, p]) => [id, p.display_name]));
  for (const [id, name] of await coachNames()) names.set(id, name);
  // Shared progressions: load their steps' activities, and this team's upcoming practices to add one to.
  const stepIds = [...new Set(posts.flatMap(p => (p.progressions?.progression_steps || []).map(x => x.activity_id)))];
  const stepActs = new Map(stepIds.length ? (await q(db.from('activities').select('*').in('id', stepIds))).map(a => [a.id, a]) : []);
  const upcoming = stepIds.length && onTeam() ? await practicesToPlan() : [];
  const scopes = onTeam() && h('div', { class: 'practice-tabs scope' }, [['team', 'This team'], ['club', 'Club']].map(([k, label]) =>
    h('button', { type: 'button', 'aria-pressed': club === (k === 'club'), onclick: () => { state.feedScope = k; state.flash = null; render(); } }, label)));
  const who = row => row.profiles?.display_name || 'Coach';
  const when = row => new Date(row.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const mayRemove = (row, post) => row.author_id === state.user.id || (isHead() && post.team_id === state.teamId)
    || (post.club && state.docClubs.includes(post.club_id));

  const draft = (club ? 'club-' : '') + state.teamId;
  const words = draftBox('post-' + draft, 'textarea', { name: 'body', rows: 1, maxLength: 2000, 'aria-label': 'Your post',
    placeholder: club ? 'Share with the club' : 'Share with the staff' });
  const link = draftBox('link-' + draft, 'input', { name: 'link', maxLength: 500, inputMode: 'url', autocapitalize: 'none',
    placeholder: 'YouTube, Vimeo or article link' });
  // The link box and privacy note appear once you start. They stay put, so a click on Post never moves under you.
  const started = state.drafts.get('post-' + draft) || state.drafts.get('link-' + draft);
  const composer = h('form', { class: started ? 'card compose open' : 'card compose', onfocusin: e => e.currentTarget.classList.add('open'), onsubmit: e => {
      e.preventDefault();
      keepPlace(async () => {
        const rec = { team_id: from, club, body: words.value.trim() || null, link: webLink(link.value) };
        if (!rec.body && !rec.link) throw new Error('Write something or add a link first.');
        await q(db.from('posts').insert(rec));
        state.drafts.delete('post-' + draft); state.drafts.delete('link-' + draft);
      });
    } },
    h('div', { class: 'byline top' }, avatar(state.user.id, state.name), h('div', { class: 'grow' }, words), h('button', { class: 'primary' }, 'Post')),
    h('div', { class: 'more' }, h('label', {}, 'Link (optional)', link),
      h('p', { class: 'muted' }, (club ? CLUB_NOTE : FEED_NOTE) + ' To share an activity, open it in the Library.')));

  const reply = post => {
    const key = 'reply-' + post.id;
    const box = draftBox(key, 'input', { maxLength: 2000, 'aria-label': 'Reply', placeholder: 'Reply' });
    return h('form', { class: 'reply', onsubmit: e => {
        e.preventDefault();
        const body = box.value.trim();
        if (body) keepPlace(async () => {
          await q(db.from('post_comments').insert({ post_id: post.id, team_id: post.team_id, body }));
          state.drafts.delete(key);
        });
      } }, box, h('button', {}, 'Send'));
  };

  // A small line over each post says what it is, so the feed can be scanned.
  const kicker = post => {
    const kind = post.activities ? 'Activity' : post.progressions ? 'Progression' : !post.link ? null : /^https?:/i.test(post.link) && playerFor(post.link) ? 'Video' : 'Link';
    const week = post.week_of && 'Week of ' + new Date(post.week_of + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const text = [post.from_team, kind, week].filter(Boolean).join(' · ');
    return text && h('div', { class: 'label' }, text);
  };

  const card = post => h('article', { class: 'card post' },
    kicker(post),
    byline(post, who(post), when(post), null, null,
      mayRemove(post, post) && removeBtn('this post and its replies', () => q(db.from('posts').delete().eq('id', post.id)))),
    post.body && h('div', { class: 'words' }, post.body),
    linkBlock(post.link),
    post.activities && fold('post-act-' + post.id, { class: 'shared tile bk-' + post.activities.block },
      h('span', {}, h('span', { class: 'headline' }, post.activities.name), h('span', { class: 'kind' }, blockText(post.activities)), h('span', { class: 'peek' })),
      activityBody(post.activities)),
    post.progressions && progressionBlock(post.progressions, stepActs, upcoming, 'post-prog-' + post.id),
    reactionBar(post, names),
    [...(post.post_comments || [])].sort((a, b) => a.created_at.localeCompare(b.created_at)).map(c => h('div', { class: 'note' },
      byline(c, who(c), when(c), 'small', null,
        mayRemove(c, post) && removeBtn('this reply', () => q(db.from('post_comments').delete().eq('id', c.id)))),
      h('div', { class: 'words' }, c.body))),
    reply(post));

  return [title, scopes, from && composer, posts.length ? posts.map(card) : emptyNote('Nothing posted yet. Share a clip, a question or an activity your team liked.')];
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
