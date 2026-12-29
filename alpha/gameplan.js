'use strict';
// One game plan per game (Dec 28): the head coach writes it, shares it when it's done, and the staff comment on it.
// A draft is the head coach's alone. The after-game report no longer asks anyone for a plan. Part of Game reports.
// Needs migration 077. Until the database has it, the old plan box in the game report stays (ready: false).

const planTableMissing = e => ['PGRST205', '42P01'].includes(e?.code) || /game_plans/.test(e?.message || '') && /schema cache|does not exist/.test(e?.message || '');
async function loadGamePlan(g) {
  if (!onTeam() || !featureOn('game_reports')) return { ready: false, off: true };
  try {
    const [plans, comments] = await Promise.all([q(db.from('game_plans').select('*').eq('game_id', g.id)), q(db.from('game_plan_comments').select('*').eq('game_id', g.id).order('created_at'))]);
    return { ready: true, plan: plans[0] || null, comments };
  } catch (e) { return planTableMissing(e) ? { ready: false } : { ready: true, plan: null, comments: [], error: e.message }; }
}

// When you last had this plan open, on this device: Home uses it to say what's new.
const planSeenKey = id => 'plan-seen:' + state.user.id + ':' + id;
const planSeen = id => { try { return Number(localStorage.getItem(planSeenKey(id))) || 0; } catch { return state.planSeen?.[id] || 0; } };
const markPlanSeen = id => { (state.planSeen ||= {})[id] = Date.now(); try { localStorage.setItem(planSeenKey(id), String(Date.now())); } catch { /* storage can be off */ } };

// What Home should mention: a plan shared since you looked, or comments from others since then. Upcoming games only.
async function planNews(teamIds, games) {
  const ids = new Set(games.map(g => g.id));
  if (!ids.size) return [];
  const [plans, comments] = await Promise.all([q(db.from('game_plans').select('game_id,team_id,shared_at').in('team_id', teamIds)), q(db.from('game_plan_comments').select('game_id,author_id,created_at').in('team_id', teamIds))]).catch(() => [[], []]);
  return plans.filter(p => p.shared_at && ids.has(p.game_id)).map(p => {
    const seen = planSeen(p.game_id), g = games.find(x => x.id === p.game_id), head = state.teams.find(t => t.id === p.team_id)?.role === 'head';
    const fresh = comments.filter(c => c.game_id === p.game_id && c.author_id !== state.user.id && Date.parse(c.created_at) > seen).length;
    const name = g.opponent ? g.opponent + ' game' : 'game on ' + shortDate(g.played_on);
    if (!head && Date.parse(p.shared_at) > seen) return { g, text: 'Read the plan for the ' + name };
    return fresh ? { g, text: fresh + (fresh === 1 ? ' new comment' : ' new comments') + ' on the ' + name + ' plan' } : null;
  }).filter(Boolean);
}

// open: before kickoff. After it the plan is there to look back on, and nobody edits it.
function gamePlanCard(g, data, names, open) {
  const { comments } = data, plan = data.plan || { body: '', shared_at: null }, head = isHead(), staff = names.size > 1;
  if (!head && !plan.shared_at) return null;
  if (!open && !plan.body.trim()) return null;
  if (plan.shared_at) markPlanSeen(g.id);
  let stored = !!data.plan, body = state.drafts.get('plan-' + g.id) ?? plan.body, saved = plan.body;
  const problem = h('p', { class: 'msg error', role: 'alert', hidden: !data.error }, data.error ? 'The plan didn’t load. ' + data.error : '');
  const said = h('span', { class: 'gr-saved', role: 'status' });
  const oops = e => { problem.textContent = 'That didn’t save. ' + e.message + ' What you wrote is still here.'; problem.hidden = false; };
  // The first save makes the plan, later ones change it. One at a time, so leaving the box and tapping Share never collide.
  const write = change => queueSave('plan-' + g.id, async () => {
    try {
      if (stored) await q(db.from('game_plans').update(change).eq('game_id', g.id));
      else await q(db.from('game_plans').insert({ game_id: g.id, team_id: g.team_id, body: body.trim(), ...change }));
      stored = true; write.ok = true; problem.hidden = true;
      if ('body' in change) { saved = change.body; if (body.trim() === saved) state.drafts.delete('plan-' + g.id); }
      Object.assign(plan, change);
    } catch (e) { write.ok = false; oops(e); }
  });

  const foot = h('div', {}), talk = h('div', { class: 'gp-talk' });
  const box = head && open && h('textarea', { rows: 4, maxLength: 2000, value: body, 'aria-label': 'Game plan', placeholder: 'What are we trying to do in this game?\nPress high early, then settle and play through the middle.',
    oninput: () => { body = box.value; state.drafts.set('plan-' + g.id, body); said.textContent = ''; grow(); },
    onblur: async () => { if (body.trim() === saved.trim()) return;
      if (plan.shared_at && !body.trim()) { oops({ message: 'A shared plan can’t be empty. Stop sharing it first.' }); return; }
      await write({ body: body.trim() }); if (write.ok) said.textContent = 'Saved'; } });
  const grow = () => { box.style.height = 'auto'; if (box.scrollHeight) box.style.height = box.scrollHeight + 2 + 'px'; };
  if (box) requestAnimationFrame(() => requestAnimationFrame(grow));

  const drawFoot = () => foot.replaceChildren(...(!head || !open ? [] : [
    h('p', { class: 'muted' }, !staff ? 'Only you can see this. Add coaches to your team to share it.' : plan.shared_at ? 'Your staff can see this and comment. Changes show as you make them.' : 'Only you can see this. Share it when it’s done, and your staff can comment.'),
    staff && h('div', { class: 'now-go' }, plan.shared_at
      ? h('button', { type: 'button', class: 'link', onclick: async e => { if (!confirm('Stop sharing? Your staff won’t see the plan or its comments until you share it again.')) return; e.currentTarget.disabled = true; await write({ shared_at: null }); drawFoot(); drawTalk(); } }, 'Stop sharing')
      : h('button', { type: 'button', class: 'primary', onclick: async e => {
        if (!body.trim()) { oops({ message: 'Write the plan first.' }); problem.textContent = 'Write the plan first.'; return box.focus(); }
        e.currentTarget.disabled = true;
        await write({ body: body.trim(), shared_at: new Date().toISOString() });
        if (write.ok) { said.textContent = ''; markPlanSeen(g.id); }
        drawFoot(); drawTalk();
      } }, 'Share with staff'))].filter(Boolean)));

  const drawTalk = () => {
    if (!plan.shared_at) return talk.replaceChildren();
    const key = 'plan-say-' + g.id;
    const say = draftBox(key, 'textarea', { rows: 1, maxLength: 1000, placeholder: head ? 'Reply to your staff' : 'What would you add or change?', 'aria-label': 'Comment on the plan' });
    talk.replaceChildren(...[(comments.length > 0 || open) && h('h3', {}, 'Comments'),
      comments.map(c => h('div', { class: 'gp-say' }, avatar(c.author_id, names.get(c.author_id) || 'Coach', 'small'), h('div', { class: 'grow' }, h('strong', {}, c.author_id === state.user.id ? 'You' : names.get(c.author_id) || 'Coach'), h('div', { class: 'gp-words' }, c.body)),
        (head || c.author_id === state.user.id) && h('button', { type: 'button', class: 'link', 'aria-label': 'Remove this comment', onclick: async e => { if (!confirm('Remove this comment?')) return; e.currentTarget.disabled = true;
          try { await q(db.from('game_plan_comments').delete().eq('id', c.id)); comments.splice(comments.indexOf(c), 1); drawTalk(); } catch (err) { oops(err); drawTalk(); } } }, 'Remove'))),
      open && h('form', { class: 'gp-form', onsubmit: async e => { e.preventDefault(); const words = say.value.trim(), btn = e.target.querySelector('button'); if (!words) return say.focus(); btn.disabled = true;
        try {
          const [row] = await q(db.from('game_plan_comments').insert({ game_id: g.id, team_id: g.team_id, body: words }).select('*'));
          comments.push({ body: words, ...row, author_id: state.user.id }); state.drafts.delete(key); problem.hidden = true; drawTalk();
        } catch (err) { btn.disabled = false; oops(err); } } }, say, h('button', { class: 'secondary' }, 'Send'))].flat().filter(Boolean));
  };
  drawFoot(); drawTalk();
  return h('section', { class: 'card now-card gp', 'aria-label': 'Game plan' }, h('div', { class: 'gp-title' }, h('h2', { class: 'first' }, 'Game plan'), said),
    box || h('p', { class: 'gp-body' }, plan.body), problem, foot, talk);
}
