'use strict';
// Combined sessions: one team plans, another team in the club runs the same plan that day.
// The host's head coach asks; the other team's head coach accepts. Same head coach on both: linked at once.

// Everything a practice page needs to know about combining. Never blocks the page.
async function loadLink(s) {
  const none = { info: null, asked: [], waiting: [], teams: [] };
  try {
    const [info, asked, waiting, teams] = await Promise.all([
      q(db.rpc('linked_practice', { p_session: s.id })),
      q(db.from('session_links').select('*').eq('host_session_id', s.id).is('accepted_at', null)),
      isHead() ? q(db.rpc('pending_links')) : [],
      isHead() ? q(db.rpc('combine_teams')) : []]);
    return { info, asked, teams, waiting: waiting.filter(w => w.guest_team_id === s.team_id && w.session_on === s.session_on) };
  } catch (e) { return none; }
}

// The guest runs the host's plan: those are the activities for this practice.
const linkedItems = link => link?.info?.role === 'guest' ? (link.info.items || []) : null;

// Coaches from both staffs, for names on the run screen.
function withLinkedNames(names, link) {
  const all = new Map(names);
  (link?.info?.coaches || []).forEach(c => { if (!all.has(c.user_id)) all.set(c.user_id, c.name || 'Coach'); });
  return all;
}

// The other staff's answers, for the Coaches panel.
function linkedStaff(link) {
  if (!link?.info) return null;
  return { team: link.info.other_team, sessionId: link.info.other_session_id, rows: link.info.availability || [],
    names: new Map((link.info.coaches || []).map(c => [c.user_id, c.name || 'Coach'])) };
}

function combineCard(s, link) {
  if (!link || s.cancelled) return null;
  const { info, asked, waiting, teams } = link;
  const nameOf = id => teams.find(t => t.id === id)?.name || 'the other team';
  const end = (id, done) => act(() => q(db.from('session_links').delete().eq('id', id)), done);
  const day = shortDate(s.session_on);

  if (info) {
    const guest = info.role === 'guest';
    return h('div', { class: 'card combined' },
      h('h3', {}, 'Combined with ' + info.other_team),
      h('p', {}, guest ? info.other_team + ' plans this practice. Their plan shows here, read only. Ask their head coach for changes.'
        : info.other_team + ' runs your plan with you. Their coaches see it, read only.'),
      info.other?.cancelled && h('p', { class: 'warn' }, info.other_team + ' cancelled their side of this practice.'),
      isHead() && h('button', { type: 'button', class: 'link danger', onclick: () => {
        if (confirm('Separate the two practices? Each team goes back to its own plan.')) end(info.link_id, 'Separated.');
      } }, 'Separate the practices'));
  }

  if (waiting.length) {
    const w = waiting[0];
    return h('div', { class: 'card combined' },
      h('h3', {}, w.host_team_name + ' asked to combine'),
      h('p', {}, 'On ' + day + ' both teams would run ' + w.host_team_name + '’s plan. Your own activities stay saved and come back if you separate.'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'primary', onclick: () => act(() => q(db.rpc('accept_link', { p_link: w.id })), 'Combined with ' + w.host_team_name + '.') }, 'Accept'),
        h('button', { type: 'button', class: 'link', onclick: () => end(w.id, 'Declined.') }, 'Decline')));
  }

  if (!isHead() || s.team_id !== state.teamId) return null;
  if (asked.length) return h('div', { class: 'card combined' },
    asked.map(a => h('div', { class: 'row' },
      h('span', { class: 'grow' }, 'Waiting for ' + nameOf(a.guest_team_id) + ' to accept combining.'),
      h('button', { type: 'button', class: 'link', onclick: () => end(a.id, 'Request withdrawn.') }, 'Withdraw'))));

  const others = teams.filter(t => t.id !== s.team_id);
  if (!others.length) return null;
  const pickTeam = pick('Team', 'team', others.map(t => [t.id, t.name]), others[0].id);
  const ask = () => act(async () => {
    const guest = pickTeam.querySelector('select').value;
    const [row] = await q(db.from('session_links').insert({ host_session_id: s.id, host_team_id: s.team_id, guest_team_id: guest,
      session_on: s.session_on, requested_by: state.user.id }).select());
    // Head coach of both teams: no one else to ask.
    if (state.teams.some(t => t.id === guest && t.role === 'head')) await q(db.rpc('accept_link', { p_link: row.id }));
  }, state.teams.some(t => t.id === pickTeam.querySelector('select').value && t.role === 'head') ? 'Combined.' : 'Asked. Their head coach needs to accept.');
  return h('details', { class: 'card combined' }, h('summary', {}, 'Combine with another team'),
    h('p', { class: 'muted' }, 'You plan it, they run your plan that day. Their head coach accepts first.'),
    h('div', { class: 'row' }, pickTeam, h('button', { type: 'button', class: 'secondary', onclick: ask }, 'Ask to combine')));
}

// Read-only list of the host's activities, for the guest's Session Builder.
function linkedPlanCard(link) {
  const items = linkedItems(link);
  if (!items) return null;
  return h('div', { class: 'card' }, h('h2', {}, link.info.other_team + '’s plan'),
    items.length ? items.map((i, n) => fold('lp-' + i.id, {}, h('span', {},
        h('strong', {}, (n + 1) + '. ' + (i.activities?.name || 'Activity')),
        minutesFor(i) && h('span', { class: 'muted' }, ' · ' + minutesFor(i) + ' min')),
      i.activities && activityBody(i.activities)))
      : h('p', { class: 'muted' }, 'No activities picked yet.'));
}
