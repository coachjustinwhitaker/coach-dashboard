'use strict';
// New teams wait for approval (Justin's rule: nobody gets in just by having the link).
// A coach with no team can be invited, or ask to start a team. The app owner approves.

// Signed in, on no team yet.
async function noTeamScreen() {
  const mine = await q(db.from('team_requests').select('*').eq('user_id', state.user.id).order('created_at', { ascending: false })).catch(() => []);
  const pending = mine.find(r => r.status === 'pending');
  const declined = !pending && mine[0]?.status === 'declined';
  const canDemo = await q(db.rpc('can_create_demo')).catch(() => false);
  if (!state.user) return; // the sign-in was lost while this loaded
  const ask = h('form', { class: 'add', onsubmit: onSubmit(v => q(db.from('team_requests').insert({
      email: state.user.email, coach_name: v.coach_name.trim(), club_name: v.club_name.trim(), team_name: v.team_name.trim(),
      age_group: v.age_group || null, note: v.note.trim() || null })).then(() => noTeamScreen()),
    'Request sent. You will get in once it is approved.') },
    field('Your name', { name: 'coach_name', required: true, maxLength: 80, value: state.name || '' }),
    field('Club', { name: 'club_name', required: true, maxLength: 120, placeholder: 'Your club’s name' }),
    field('Team name', { name: 'team_name', required: true, maxLength: 80, placeholder: 'U13 Girls Blue' }),
    pick('Age group', 'age_group', [['', 'Pick one'], ...['U9', 'U10', 'U11', 'U12', 'U13', 'U14', 'U15', 'U16', 'U17', 'U19'].map(a => [a, a])], ''),
    h('label', { class: 'wide' }, 'Anything we should know (optional)', h('textarea', { name: 'note', rows: 2, maxLength: 500 })),
    h('p', { class: 'muted wide' }, 'By asking you agree to the ', h('a', { href: 'privacy.html', target: '_blank' }, 'privacy notice'), '.'),
    h('button', { class: 'primary' }, 'Ask to start a team'));
  root.replaceChildren(h('div', { class: 'signin' }, flash(),
    !canDemo && h('div', { class: 'card' }, h('h2', {}, 'No team yet'),
      h('p', {}, 'Joining a team that is already here? Ask its head coach to invite ' + state.user.email + ', then reload.')),
    canDemo && h('div', { class: 'card callout' }, h('h2', {}, 'Welcome to the alpha'),
      h('p', {}, 'Start here. Make a demo U13 team with made-up players, a season underway and a few reflections. It is yours to change.'),
      h('button', { type: 'button', class: 'primary', onclick: e => { e.target.disabled = true; e.target.textContent = 'Building your team…'; act(makeDemoTeam, 'Your demo team is ready.'); } }, 'Create demo team')),
    pending
      ? h('div', { class: 'card' }, h('h2', {}, 'Request waiting'),
          h('p', {}, 'You asked to start ' + pending.team_name + ' at ' + pending.club_name + ' on ' + shortDate(pending.created_at.slice(0, 10)) + '. You get in once it is approved.'),
          h('button', { type: 'button', class: 'link', onclick: () => act(() => q(db.from('team_requests').delete().eq('id', pending.id)).then(() => noTeamScreen()), 'Request taken back.') }, 'Take back the request'))
      // A listed tester has one thing to do here. The form only sent them the wrong way (Jim, Dec 28).
      : !canDemo && h('div', { class: 'card' }, h('h2', {}, 'Starting a new team?'),
          declined && h('p', { class: 'warn' }, 'Your last request was not approved. You can ask again.'),
          h('p', { class: 'muted' }, 'New teams are approved before they can use the app.'), ask),
    canDemo && h('p', { class: 'muted' }, 'Here to join a coach’s team? Ask them to invite ' + state.user.email + ', then reload.'),
    h('p', {}, h('a', { href: 'privacy.html', target: '_blank' }, 'Privacy notice'), ' · ',
      h('button', { class: 'link', onclick: () => db.auth.signOut() }, 'Sign out'))));
}

// The app owner's approval screen.
async function requestsView() {
  if (!state.editor) return [h('h1', {}, 'Team requests'), h('p', { class: 'muted' }, 'Only the app owner approves new teams.')];
  const rows = await q(db.from('team_requests').select('*').order('created_at', { ascending: false }).limit(60));
  const clubs = await q(db.rpc('all_clubs'));
  const pending = rows.filter(r => r.status === 'pending');
  const card = r => {
    const match = clubs.find(c => c.name.trim().toLowerCase() === r.club_name.trim().toLowerCase());
    const where = pick('Club', 'club', [['', 'New club: ' + r.club_name], ...clubs.map(c => [c.id, c.name])], match?.id || '');
    const decide = approve => act(async () => {
      await q(db.rpc('decide_team_request', { p_request: r.id, p_approve: approve, p_club: approve ? where.querySelector('select').value || null : null }));
    }, approve ? 'Approved. ' + r.coach_name + ' is head coach of ' + r.team_name + '.' : 'Declined.');
    return h('div', { class: 'card' },
      h('h3', {}, r.team_name + ' · ' + r.club_name),
      h('p', {}, r.coach_name + ' (' + r.email + ')' + (r.age_group ? ' · ' + r.age_group : '') + ' · asked ' + shortDate(r.created_at.slice(0, 10))),
      r.note && h('p', { class: 'muted' }, r.note),
      h('div', { class: 'row' }, where,
        h('button', { type: 'button', class: 'primary', onclick: () => decide(true) }, 'Approve'),
        h('button', { type: 'button', class: 'link danger', onclick: () => { if (confirm('Decline ' + r.team_name + '?')) decide(false); } }, 'Decline')),
      h('p', { class: 'muted' }, match ? 'Matches an existing club. Approving adds the team to it.' : 'A new club makes ' + r.coach_name + ' its director of coaching for now.'));
  };
  const done = rows.filter(r => r.status !== 'pending').slice(0, 15);
  return [h('h1', {}, 'Team requests'),
    pending.length ? pending.map(card) : h('p', { class: 'muted' }, 'No requests waiting.'),
    done.length > 0 && fold('decided', { class: 'card' }, 'Decided lately', done.map(r => h('div', { class: 'row' },
      h('div', { class: 'grow' }, r.team_name + ' · ' + r.club_name, h('div', { class: 'muted' }, r.coach_name + ' · ' + (r.status === 'approved' ? 'Approved' : 'Declined') + ' ' + shortDate((r.decided_at || r.created_at).slice(0, 10)))))))];
}
