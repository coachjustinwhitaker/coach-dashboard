'use strict';
// Block explainers (Dec 20): tap any block tag for a card, and Library > Methodology > The blocks.
// Text is Justin's, from his block pages (comp/u13u14 and comp/u11u12 in the old methodology repo),
// lightly edited: club names out, block numbers written with the block's name, the US Soccer anchor
// sections left out. Keyed by age band like AGE_INFO, so other ages load as data.

// The short card for each block, the same at every age (Justin's markup, Dec 29). Everything in BLOCK_INFO sits under Go deeper.
const BLOCK_CARDS = {
  ball: { q: 'How do I use the ball to solve this?', short: 'See first. Prepare the body. Use the ball with purpose.',
    watch: ['Who looks before the ball arrives?', 'Does the first touch set up what’s next?', 'Does the action fit the picture: dribble, drive, protect, pass or shoot?'],
    ask: ['What did you see before the ball came?', 'What made you choose that?'] },
  teammates: { q: 'How do we create an advantage together?', short: 'Create advantage. Move the ball forward. Solve pressure together.',
    watch: ['Who moves after they pass?', 'Does the player on the ball have two options at different angles?', 'Does anyone move to open space for someone else?'],
    ask: ['Where could you go to make that pass easier?', 'What did your run open up?'] },
  defending: { q: 'How do we protect our goal and win the ball back together?', short: 'Protect space. Work together. Win it back.',
    watch: ['Who steps to the ball, and who covers behind?', 'Does everyone else shift and stay close?', 'Who’s ready to win it when the chance comes?'],
    ask: ['Your teammate stepped. Where do you need to be?', 'When was our chance to win it?'] },
  game: { q: 'What do we do the second the ball changes hands?', short: 'Possession changes. Responsibilities change.',
    watch: ['Who reacts first?', 'When we win it, does anyone look forward?', 'When we lose it, does the nearest player press while the others get goal side?'],
    ask: ['What changed when we won it?', 'Could you get to the ball, or was it time to get back?'] },
  moment: { q: 'How do we create and finish a chance together?', short: 'Create the chance. Arrive together. Finish it.',
    watch: ['Who gets free in the box?', 'Do the runs and the ball arrive together?', 'Does the player on the ball find the best option, shot or pass?'],
    ask: ['What made that chance?', 'Who else was in a good spot?'] },
};
const COMBINE = 'As players learn to combine, they find out why their own scanning and first touch matter. When combining breaks down, check Me & the Ball first.';

const BLOCK_INFO = {
  u14: {
    ball: {
      about: ['Every player’s relationship with the ball comes before everything else. This block builds the perceptual and technical habits that make all combination play, defending, and finishing possible: scanning before the ball arrives, shaping the body to play forward, and using first touch to create a decision rather than just react to pressure.',
        'It runs through every phase of the season because the habits live here. When a player stalls in defending or in transition, look back at Me & the Ball first.'],
      problem: 'Players must scan, position, and execute first-touch decisions under high pressure in tight spaces. At U13, the skill itself does not change position to position, the environment around it does. First touch is now a decision made under maximum defensive intensity, not just a technical act.',
      focus: ['Scanning before, during, and after receiving', 'Body shape and movement to play forward', 'Using first touch to create a decision, not just control', 'Technique executed at full U13 game speed and pressure'],
      moments: ['Attacking: primary', 'Defending to attacking transition: secondary'],
      app: 'Universal at every level. Every position, every player.',
    },
    teammates: {
      about: [COMBINE,
        'This block asks players to solve pressure together: recognizing a teammate’s run, providing the right angle of support, and timing the next action so the advantage compounds rather than stalls.'],
      problem: 'Players use teammates to create time, space, and numerical advantages, progressing the ball forward under pressure through deliberate combination play.',
      focus: ['Supporting angle, distance, and timing', 'Combination play to break defensive lines', 'Recognizing and exploiting overloads', 'Movement after the pass, not just the pass itself'],
      moments: ['Attacking: primary', 'Attacking to defending transition: counter-press in pairs', 'Defending to attacking transition: secondary'],
      groupsBy: 'Who combines together',
      groups: [['Center backs + defensive mid', 'Playing out of pressure, recycling, center back penetration into midfield'],
        ['Center backs + fullbacks/wing backs + defensive mid', 'Defensive combinations, covering relationships, playing out wide'],
        ['Fullbacks/wing backs + attacking mids + wingers', 'Overlaps, underlaps, wide combinations connecting defense to attack'],
        ['Attacking mids + wingers + strikers', 'Breaking lines, overloads, getting in behind']],
    },
    defending: {
      about: ['This block is where every player learns that winning the ball back is a collective action: the nearest player pressures, teammates cover behind, and the team stays connected and compact to protect dangerous space.',
        'At U13, the standard is no longer just reacting to losing the ball. Teams are expected to defend proactively.',
        'One way to do that is to press high. Strikers set the tone, since they are often the first line and the players who trigger the whole team’s coordinated press. Behind them, a compact, high defensive block regains possession as high up the field as possible.'],
      problem: 'Players create and maintain a compact, high defensive block, applying coordinated pressure-cover-balance to prevent forward play and regain the ball as high as possible.',
      focus: ['Coordinated pressure-cover-balance', 'Compact shape, vertically and horizontally', 'High defensive line and line management', 'Immediate reaction after losing the ball'],
      moments: ['Defending: primary', 'Attacking to defending transition: critical'],
      groupsBy: 'Who defends together',
      groups: [['Strikers + attacking mids', 'First line of the press, triggering the pressing structure, cutting central lanes'],
        ['Wingers + fullbacks/wing backs', 'Wide press, showing opponents inside, denying the switch of play'],
        ['Attacking mids + defensive mid', 'Screening the central lane, covering space vacated by the press'],
        ['Center backs + defensive mid', 'Last line, line management, covering behind a stepping teammate']],
    },
    game: {
      about: ['Transitions are the moments that decide games. This block links attacking and defending: the instant possession changes, players must recognize the moment and respond, either with maximum intensity to win the ball back, or with immediate speed to attack before the opponent can organize.',
        'It draws directly on the first three blocks. A player who reacts fast in transition is applying all three at once, technique, combination, and defensive shape, compressed into a few seconds of chaos.'],
      problem: 'Players recognize the moment possession changes and respond immediately, either pressing with maximum intensity to regain the ball or recovering into defensive shape, and on regain, either playing forward at speed or securing possession to build.',
      focus: ['Immediate recognition of the transition moment', 'Reaction speed and acceleration', 'Press vs. recover, play forward vs. secure', 'Communication and organization under chaos'],
      moments: ['Attacking to defending transition: primary', 'Defending to attacking transition: primary'],
      groupsBy: 'Which transition moment',
      groups: [['Counter-press trigger', 'Players nearest the ball at the moment of loss'],
        ['Recovery', 'Players further from the ball who must reset defensive shape'],
        ['First action forward', 'The player who wins the ball and the first decision that follows'],
        ['Support the counter', 'Players making runs to receive and extend the attack']],
    },
    moment: {
      about: ['All of the work in the first four blocks is preparation for this one. Players who scan early, combine well, defend collectively, and transition fast create finishing opportunities. This block is about having the composure and technique to take them.',
        'When players struggle to finish, the answer is rarely more finishing drills. Check the quality of preparation touches, the timing of runs, and the decisions made before the shot. The problem usually lives earlier in the chain.',
        'Is a combination Me & my Teammates or Me & the Moment? Ask what it’s for. If it keeps the ball or moves it up the field, it’s Me & my Teammates. If it gets us into the box to finish, it’s Me & the Moment. The same overlap can be either one.'],
      problem: 'Players convert advantage into goals under high defensive pressure, separating to receive, combining for the final pass, and finishing with composure and limited touches, while managing tempo and stakes as the game state demands.',
      focus: ['Converting advantage into goals through quality final actions', 'Separating and unmarking to receive in the box', 'Finishing with composure and limited touches under pressure', 'Managing tempo and stakes as the game state demands'],
      moments: ['Attacking: primary', 'Defending to attacking transition: secondary'],
      groupsBy: 'Role in the finishing sequence',
      groups: [['Strikers + wingers + attacking mids: the finish', 'The shot or first-time finish under closing pressure'],
        ['Attacking mids + wingers: the final pass', 'The through ball or combination that creates the chance'],
        ['Fullbacks/wing backs + attacking mids: delivery from wide', 'Crosses and cutbacks delivered from deep areas'],
        ['All positions: numbers in the box, game state', 'Arriving to finish, composure, and managing the moment']],
    },
  },
  // U11-U12 is the first four blocks only (Justin, Dec 20). Its block pages also have a fifth; not loaded.
  u12: {
    ball: {
      about: ['Every player’s relationship with the ball comes before everything else. This block builds the perceptual and technical habits that make all combination play, defending, and finishing possible: scanning before the ball arrives, shaping the body to play forward, and using first touch or feint to create space rather than react to pressure.',
        'It runs through every phase of the season because the habits live here. When a player stalls in defending or in transition, look back at Me & the Ball first.'],
      problem: 'Players develop the ability to scan, position themselves, and use body shape, first action, and movement to create space and play forward under pressure.',
      focus: ['Scanning before, during, and after receiving', 'Body shape and movement to play forward', 'Using first action (touch or feint) to create space', 'Decision-making on first and second touch'],
      moments: ['Attacking: primary', 'Defending to attacking transition: secondary'],
    },
    teammates: {
      about: ['Individual ability only goes so far. This block is where players learn that a teammate is a solution, not just a presence. Wall passes, overlaps, third-man runs, and 2v1 recognition all start here.',
        COMBINE],
      problem: 'Players recognize and use teammates to create advantages, move the ball forward, and solve pressure through cooperation.',
      focus: ['Cooperative play to break pressure and advance the attack', 'Timing, movement, and simple combinations', 'Supporting angles, distances, and decisions'],
      moments: ['Attacking: create shape, provide forward options, break lines', 'Attacking to defending transition: immediate counter-press in pairs', 'Defending to attacking transition: quick support to exploit unbalanced defenses'],
    },
    defending: {
      about: ['Defending is not just for defenders. This block is where players learn that winning the ball back is a collective action: the nearest player pressures, teammates recover into shape, and the team works together to protect dangerous spaces.',
        'The transition from attacking to defending is the most critical moment in this block. The team that reacts fastest in that moment controls the game.'],
      problem: 'Players work together to disrupt the opponent’s attack by applying intelligent pressure, supporting each other defensively, and protecting dangerous spaces.',
      focus: ['Immediate pressure on the ball after losing possession', 'Intelligent support behind the press', 'Collective team shape to deny penetration and shots'],
      moments: ['Attacking to defending transition: immediate reaction after losing the ball', 'Defending: collective organization, pressure, cover, and balance'],
    },
    game: {
      about: ['The moments between defending and attacking are where games are decided. This block is about reacting before the other team can reorganize: playing forward immediately after regaining possession, recovering shape immediately after losing it.',
        'It only works if the first three blocks are in place. Players who cannot receive cleanly or combine quickly will not be able to attack at transition speed. The spiral matters here.'],
      problem: 'Players recognize transition moments earlier and respond with speed, intent, and coordination to create advantage or reduce danger.',
      focus: ['Reacting immediately after winning or losing the ball', 'Making fast decisions in transition moments', 'Coordinating movement to attack with speed or recover shape'],
      moments: ['Attacking to defending transition: primary', 'Defending to attacking transition: primary'],
    },
  },
};

const blockInfo = b => BLOCK_INFO[ageBand()]?.[b] || null;

// The body of one block's explainer, shared by the card and the Methodology section.
function blockBody(b) {
  const x = blockInfo(b);
  if (!x) return [h('p', { class: 'muted' }, 'The explainer for this block isn\'t written for your team\'s age yet.')];
  const c = BLOCK_CARDS[b];
  return [
    h('p', { class: 'bk-tagline' }, c.short),
    h('div', {}, h('div', { class: 'label' }, 'Watch for'), h('ul', {}, c.watch.map(w => h('li', {}, w)))),
    h('div', {}, h('div', { class: 'label' }, 'Ask your players'), h('ul', {}, c.ask.map(a => h('li', {}, '“' + a + '”')))),
    fold('deep-' + b, { class: 'bk-deep' }, 'Go deeper', h('div', { class: 'bk-explain' }, blockDeeper(x))),
  ];
}

// The full explainer, folded under the card.
function blockDeeper(x) {
  return [
    x.about.map(p => h('p', {}, p)),
    h('div', {}, h('div', { class: 'label' }, 'The game problem'), h('p', {}, x.problem)),
    h('div', {}, h('div', { class: 'label' }, 'Core focus'), h('ul', {}, x.focus.map(f => h('li', {}, f)))),
    h('div', {}, h('div', { class: 'label' }, 'Game moments'), h('ul', {}, x.moments.map(f => h('li', {}, f)))),
    h('div', {}, h('div', { class: 'label' }, 'The levels'),
      h('p', {}, 'Introduction and Development are the same for every player.' + (x.groups ? ' Application splits by ' + x.groupsBy.toLowerCase() + ':' : ' Application stays universal too.')),
      x.groups && h('ul', { class: 'bk-groups' }, x.groups.map(([n, d]) => h('li', {}, h('strong', {}, n), ' ', h('span', { class: 'muted' }, d))))),
  ];
}

// A card over the page. Opened from any block tag that isn't already a link or button.
function aboutBlock(b) {
  const box = h('dialog', { class: 'popup', 'aria-label': BLOCKS[b], onclose: () => box.remove(),
    onclick: e => { if (e.target === box) box.close(); } },
    h('div', { class: 'popbody bk-' + b },
      h('div', { class: 'pophead' }, h('h2', {}, blockTag(b)), h('button', { type: 'button', class: 'icon', 'aria-label': 'Close', onclick: () => box.close() }, '×')),
      h('p', { class: 'bk-q' }, BLOCK_CARDS[b].q),
      blockBody(b),
      h('button', { type: 'button', class: 'link', onclick: () => { box.close(); state.open.add('blocks-' + b); goTo('method'); } }, 'All the blocks in Methodology ›')));
  document.body.append(box);
  box.showModal();
}

// Library > Methodology: one fold per block for this age.
function blocksSection() {
  const band = BLOCK_INFO[ageBand()];
  const keys = band ? Object.keys(band) : [];
  return h('div', { class: 'card about-age' }, h('h2', {}, 'The blocks'),
    h('p', { class: 'muted' }, band ? 'Each block asks one question of the game. Open one for what to watch for and what to ask.'
      : 'The block explainers aren\'t written for your team\'s age yet.'),
    keys.map(b => fold('blocks-' + b, { class: 'age-fold' }, [BLOCKS[b], h('span', { class: 'bk-q' }, BLOCK_CARDS[b].q)], h('div', { class: 'bk-explain bk-' + b }, blockBody(b)))));
}

// Any plain block tag opens its card. Tags inside links, buttons and labels keep doing what those do.
document.addEventListener('click', e => {
  const t = e.target.closest?.('span.bk');
  if (!t || t.closest('a, button, label, summary, select, dialog, [role="button"]')) return;
  const b = [...t.classList].map(c => c.slice(3)).find(c => isBlock(c));
  if (b && blockInfo(b)) aboutBlock(b);
});
