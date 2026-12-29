'use strict';
// What's new for testers. One list feeds the card on Home (once per update) and the What's new page.
// Newest first. Add an entry with each release to alpha/ and set its date to the day it goes out.
// Three to five plain lines, then one thing to try. Name the tester (first name) when their feedback led to a fix.
const WHATS_NEW = [
  { on: '2026-12-29', title: 'Tell me without losing your place',
    lines: [
      ['New', 'Send feedback opens over the page you’re on. Close it and you’re right where you were.'],
      ['New', 'If something breaks, you’ll see a code like FW-4821 to text me. Error reports never say who you are or what you typed.'],
      ['Fixed', 'IDP notes keep every word you type, even when you move quickly between boxes.'],
      ['Fixed', 'In an IDP, a block you haven’t seen enough of says “Not seen yet”, not “Not yet”.'],
      ['Fixed', 'The player handout is one clean card again, on screen and when you print it.']],
    tryThis: 'Tap Send feedback in the menu and tell me one thing.' },
  { on: '2026-12-28', title: 'Games, and a calmer Reflect',
    lines: [
      ['New', 'Games has a new look. Add a score and it leads you into a quick reflection, with what’s next beside it.'],
      ['New', 'With Game reports on, the head coach shares one game plan and the staff comment on it before kickoff.'],
      ['New', 'Reflect says plainly what your staff can read. “Next time I’ll” is only for you, and stays in your journal.'],
      ['Fixed', 'Reflect answers save without moving the screen, and Run it opens at the top.'],
      ['Fixed', 'In a sit-down, the player picks before seeing the coach’s pick.']],
    tryThis: 'Add a score to a game and reflect on it.' },
  { on: '2026-12-27', title: 'A Home that shows what’s next',
    lines: [
      ['New', 'Home opens with this week’s focus, what to watch for, and one card for what’s next: plan it, run it or reflect on it.'],
      ['New', '“Try these” on Home is a short list that checks itself off. I can see which ones you’ve tried, not what you wrote.'],
      ['New', 'In the Library, see just the activities you’ve added, and say where each one came from.'],
      ['New', 'Session Builder in the menu is now called Plan. Practice, Phase and Season are all inside.'],
      ['Fixed', 'The activity form tells you what’s missing when it can’t save.']],
    tryThis: 'Open Home the day after a practice and reflect from there.' },
  { on: '2026-12-24', title: 'Draw your own activities',
    lines: [
      ['New', 'Draw a diagram right in the app, on your phone, iPad or computer. An Apple Pencil works too.'],
      ['New', 'Tap Sketch to draw an idea. It saves as a draft only you can see, so you can finish it later.'],
      ['New', 'Number a player and say what that position does. At the field, tap the player to see it.'],
      ['New', 'Every activity shows its diagram, one line on what players do, and one question to ask. Tap the diagram to make it bigger.'],
      ['New', 'Print a practice from the bottom of Run it, for sun, rain, dead batteries or a helper without the app.']],
    tryThis: 'Tap Sketch and draw one activity you already run.' },
  { on: '2026-12-23', title: 'Faster, and ready for U12',
    lines: [
      ['New', 'U11 and U12 teams plan with four blocks and their own standards.'],
      ['New', 'Answer In, Maybe or Out for the next four weeks of practices on one screen.'],
      ['New', 'Swiping back goes to the last screen you were on.'],
      ['Fixed', 'The app opens faster and taps respond right away.'],
      ['Fixed', 'Screens fit small phones without sliding sideways.']],
    tryThis: 'Answer the practices waiting for you on Home.' },
  { on: '2026-12-22', title: 'The first alpha',
    lines: [
      ['New', 'Create a demo team and try the whole loop: plan, run, reflect, adapt.'],
      ['New', 'Head coaches can assign a practice for an assistant to build.'],
      ['New', '“Next time I’ll” from your last reflection shows up while you plan.'],
      ['New', 'Send feedback from the menu under your name.']],
    tryThis: 'Plan one practice, then reflect on it.' }];

const newsKey = () => 'whats-new-' + state.user?.id;
const newsSeen = () => { try { return localStorage.getItem(newsKey()) || ''; } catch (e) { return state.newsSeen || ''; } };
function markNews() { state.newsSeen = WHATS_NEW[0].on; try { localStorage.setItem(newsKey(), WHATS_NEW[0].on); } catch (e) { /* storage can be off */ } }
const newsDay = on => new Date(on + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
const newsLines = n => [h('ul', { class: 'news-lines' }, n.lines.map(([kind, text]) => h('li', {}, h('span', { class: 'news-kind ' + kind.toLowerCase() }, kind), h('span', {}, text)))),
  h('p', { class: 'news-try' }, h('strong', {}, 'Try this: '), n.tryThis)];

// Once per update, then it's in the menu. A coach's first time gets the welcome card instead: everything is new to them.
function newsCard() {
  const n = WHATS_NEW[0];
  if (newsSeen() >= n.on) return null;
  const done = go => { markNews(); if (go) goTo('news'); else render(); };
  return h('div', { class: 'card news-card' }, h('div', { class: 'eyebrow' }, 'What’s new · ' + newsDay(n.on)), h('h2', {}, n.title), newsLines(n),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'secondary', onclick: () => done() }, 'Got it'), h('button', { type: 'button', class: 'link', onclick: () => done(true) }, 'Earlier updates')));
}
function newsView() {
  markNews();
  return [h('h1', {}, 'What’s new'), h('p', { class: 'muted' }, 'Every update, newest first. It’s also in the menu under your name.'),
    WHATS_NEW.map(n => h('div', { class: 'card news-card' }, h('div', { class: 'eyebrow' }, newsDay(n.on)), h('h2', {}, n.title), newsLines(n)))];
}
