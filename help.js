'use strict';
// How it works: one short page, linked from your name at the bottom of the menu.
// Written for any coach on any team. Plain words, no jargon, nothing quoted from outside material.

function helpView() {
  const sec = (title, ...lines) => h('div', { class: 'card help-sec' }, h('h2', {}, title), lines.map(l => typeof l === 'string' ? h('p', {}, l) : l));
  const list = items => h('ul', {}, items.map(([b, t]) => h('li', {}, h('strong', {}, b), ' ', t)));
  const go = (label, key) => h('button', { type: 'button', class: 'link', onclick: () => goTo(key) }, label + ' ›');
  return [h('h1', {}, 'How it works'),
    h('p', { class: 'lead' }, 'A coaching plan with a calendar attached. Plan the week, run it on the field, reflect after. The app keeps the rest in order.'),

    sec('The week',
      list([
        ['Plan.', 'Under Plan, open Practice. That’s Session Builder. Pick activities for each practice. Suggested walks you through it: start, main activity, build on it, finish.'],
        ['Run.', 'At the field, open the practice and tap Run it. Each activity shows setup first, then how it runs, coaching points and how to adjust it.'],
        ['Reflect.', 'After, tap Reflect. Two quick answers for the session and each activity, plus words if you want. You see the staff’s answers once yours are done.']]),
      go('Open Session Builder', 'builder')),

    sec('Blocks and levels',
      'Every practice belongs to a block, each a part of the game: me and the ball, me and my teammates, defending, the moment the ball changes hands, and finishing. Younger teams start with fewer of them. The season plan spreads them across your weeks for you.',
      'Each block has a level: Introduction, Development, Application. Every block starts at Introduction and only moves when you move it. A team can use the app well and stay at Introduction all season.',
      'Flex practices are for the team’s favorites or what the team needs that week.'),

    sec('Who does what',
      list([
        ['Head coach:', 'sets up the season, plans and publishes practices, and decides when a block moves up.'],
        ['Assistant coaches:', 'see every plan, run their activities, reflect, add activities to the team library, and suggest changes. A plan sent for review waits for their feedback before it publishes.'],
        ['Director of coaching:', 'looks after the club library and approves new teams.']])),

    sec('Where things are',
      list([
        ['Home:', 'your week. What needs you, the week at a glance, what’s coming up.'],
        ['Plan:', 'Practice, Phase and Season. Plan one practice in Session Builder, a block of weeks, or the whole season.'],
        ['Library:', 'activities, progressions and resources. Add one to a practice from here or drag it onto the tray. Methodology has the blocks, how the levels and the season plan work, and About this age (the players, game rules, standards). Resources is the team\'s shelf of books, videos and links.'],
        ['Reflect:', 'what the staff said, by block and by activity. Mine is your private coaching journal and focus.'],
        ['Team:', 'players, games and staff.'],
        ['Feed:', 'the one place to talk with your staff or the club.']])),

    sec('A few rules',
      'No medical information and no private details about players, anywhere in the app.',
      'Only names, jersey numbers and a parent email are kept for players. Nothing else from a roster is stored.',
      'Your journal, your coaching focus and anything marked Only for you or Just for me are only ever seen by you.'),

    sec('Questions or something broken?', 'Tell your head coach, or post in the Feed. Screenshots help.')];
}
