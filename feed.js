'use strict';
// Team feed. Nothing here is required: coaches post when there is something worth sharing.

const FEED_NOTE = 'Coaches on this team can read this. No medical info or private details about a player.';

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
  if (!onTeam()) return [title, h('p', { class: 'muted' }, 'The feed is for this team’s coaches.')];
  const posts = await q(db.from('posts').select('*,profiles(display_name),activities(*),post_comments(*,profiles(display_name)),post_reactions(*)')
    .eq('team_id', state.teamId).order('created_at', { ascending: false }).limit(50));
  const names = await coachNames();
  const who = row => row.profiles?.display_name || 'Coach';
  const when = row => new Date(row.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const mayRemove = row => row.author_id === state.user.id || isHead();

  const words = draftBox('post-' + state.teamId, 'textarea', { name: 'body', rows: 3, maxLength: 2000, 'aria-label': 'Your post',
    placeholder: 'Something worth sharing with the staff?' });
  const link = draftBox('link-' + state.teamId, 'input', { name: 'link', maxLength: 500, inputMode: 'url', autocapitalize: 'none',
    placeholder: 'YouTube, Vimeo or article link' });
  const composer = h('form', { class: 'card compose', onsubmit: e => {
      e.preventDefault();
      keepPlace(async () => {
        const rec = { team_id: state.teamId, body: words.value.trim() || null, link: webLink(link.value) };
        if (!rec.body && !rec.link) throw new Error('Write something or add a link first.');
        await q(db.from('posts').insert(rec));
        state.drafts.delete('post-' + state.teamId); state.drafts.delete('link-' + state.teamId);
      });
    } },
    h('div', { class: 'byline top' }, avatar(state.user.id, state.name), h('div', { class: 'grow' }, words)), h('label', {}, 'Link (optional)', link),
    h('p', { class: 'muted' }, FEED_NOTE + ' To share an activity, open it in the Library.'),
    h('button', { class: 'primary' }, 'Post'));

  const reply = post => {
    const key = 'reply-' + post.id;
    const box = draftBox(key, 'input', { maxLength: 2000, 'aria-label': 'Reply', placeholder: 'Reply' });
    return h('form', { class: 'reply', onsubmit: e => {
        e.preventDefault();
        const body = box.value.trim();
        if (body) keepPlace(async () => {
          await q(db.from('post_comments').insert({ post_id: post.id, team_id: state.teamId, body }));
          state.drafts.delete(key);
        });
      } }, box, h('button', {}, 'Send'));
  };

  const card = post => h('article', { class: 'card post' },
    byline(post, who(post), when(post), null,
      post.week_of && h('span', { class: 'badge week-tag' }, 'Week of ' + new Date(post.week_of + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })),
      mayRemove(post) && removeBtn('this post and its replies', () => q(db.from('posts').delete().eq('id', post.id)))),
    post.body && h('div', { class: 'words' }, post.body),
    linkBlock(post.link),
    post.activities && fold('post-act-' + post.id, { class: 'shared' },
      h('span', {}, h('strong', {}, post.activities.name), ' ', h('span', { class: 'muted' }, blockText(post.activities))),
      activityBody(post.activities)),
    reactionBar(post, names),
    [...(post.post_comments || [])].sort((a, b) => a.created_at.localeCompare(b.created_at)).map(c => h('div', { class: 'note' },
      byline(c, who(c), when(c), 'small', null,
        mayRemove(c) && removeBtn('this reply', () => q(db.from('post_comments').delete().eq('id', c.id)))),
      h('div', { class: 'words' }, c.body))),
    reply(post));

  return [title, composer, posts.length ? posts.map(card) : h('p', { class: 'muted' }, '0 posts.')];
}

// Offered on a library activity: put it in front of the staff and ask what they think.
function shareToFeed(a) {
  const key = 'share-' + a.id;
  const box = draftBox(key, 'textarea', { rows: 2, maxLength: 2000, 'aria-label': 'Say something', placeholder: 'What does everybody think? (optional)' });
  return fold(key, {}, 'Share to the team feed', box,
    h('button', { type: 'button', class: 'primary', onclick: () => keepPlace(async () => {
      await q(db.from('posts').insert({ team_id: state.teamId, activity_id: a.id, body: box.value.trim() || null }));
      state.drafts.delete(key); state.open.delete(key);
    }, 'Shared to the feed.') }, 'Share'));
}
