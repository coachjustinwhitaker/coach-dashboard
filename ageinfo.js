'use strict';
// "About this age" (Dec 19): what a coach should know about the players in front of them, the game rules
// for the age, and the standards by block and level. Keyed by age band, so other ages load as data.
// The player text is Justin's (the-player-content.md). Rules come from league documents and say where
// and when they were checked; anything not confirmed says so.

const AGE_INFO = {
  u14: {
    label: 'U13-U14',
    player: {
      intro: 'Before we talk about what to teach, we need to talk about who we are teaching. U13-U14 is an inflection point, socially, emotionally, cognitively, and physically. Understanding what is happening to your players off the pitch is just as important as understanding what you want them to do on it.',
      parts: [
        { name: 'Social',
          text: 'These players are transitioning into an entirely new social environment, the kind of shift that comes with moving toward high school. They are actively asserting their individuality and forming their own identity, which can create real friction with authority, including you. They are heavily dependent on a peer group or a best friend, and they feel the pull between standing out as an individual and fitting in with the group. Pop culture, sports culture, and social media now shape them as much as their parents do.',
          coach: 'This is the age where players start pushing back, not because they have stopped caring, but because pushing back is part of how they are building an identity. A coach who treats this as defiance will lose them. A coach who treats it as a normal step in growing up, and gives players some ownership of decisions, will keep them engaged through the friction.' },
        { name: 'Emotional',
          text: 'Players are newly sensitive about their appearance and physical changes, often comparing themselves to teammates who are maturing faster or slower. Mood swings are sharper than at U12, impulse control and emotional maturity are still catching up to the intensity of what they feel. They are still impulsive, often reacting before they have thought through consequences, and they can feel embarrassed if parents are too visible in the social setting. Anxiety about uncertain outcomes is more present at this age than before.',
          coach: 'The blowup after a bad touch or a tough loss is not an attitude problem. It is a player who has not yet built the regulation skills to match the intensity of the emotion. More is now genuinely at stake for them socially than it was at U12, which means losses and mistakes carry more weight than they used to.' },
        { name: 'Cognitive',
          text: 'This is the inflection point. These players can now form abstractions and generalizations that apply across different situations, things like justice, fairness, and team identity. They can use their own reasoning to move beyond what they are told and form their own conclusions. They are beginning to take responsibility for their own commitment level and can plan ahead with little to no adult guidance. They can start pursuing expert knowledge in a specific domain and develop an identity around it. Not just "a soccer player" but "the center back" or "the wing back."',
          coach: 'As cognitive ability deepens, so does a player\'s capacity to handle complexity and own responsibility. This is what makes deeper positional work possible at U13. A player isn\'t just being told where to stand anymore. They can understand why that responsibility exists, what it demands of them, and start to own it for themselves.' },
        { name: 'Physical',
          text: 'Rapid growth is now visible, increases in height, weight, and muscle mass that show up differently across the roster. Players will have different rates of neuromuscular strength, height, and weight changes depending on where they are in puberty. This can create real physical awkwardness as bodies change quickly, and injury rates tend to rise during this stage, ankle sprains, tendonitis, patellofemoral pain, and growth-related issues like Osgood-Schlatters and Sever\'s Disease.',
          coach: 'The gap between your earliest and latest maturing players is wider this year than it was last year, and it will keep widening through U14. A player who looks physically dominant right now may not be the most technically or tactically advanced player, and a smaller player who looks behind physically may be ahead of the group cognitively and technically. Don\'t let physical maturity stand in for development. Physical effort expectations can\'t be universal: a running standard, a recovery expectation, a fitness benchmark, all of it needs to flex to where each player actually is. Watch training load; this is the age where overuse injuries start to show up.' },
      ],
    },
    rules: {
      league: 'NorCal Premier (SGSC comp)',
      rows: [
        ['Format', '11v11'], ['Ball', 'Size 5'], ['Game length', '2 x 35 minutes'], ['Halftime', '10 minutes'], ['Game-day roster', '18'],
        ['Field', 'At least 100 x 55 yards (the handbooks\' maximums differ)'],
      ],
      source: 'From NorCal Premier team handbooks (2014 to 2016), the latest copies Claude could open, Dec 19, 2026. Not yet confirmed against NorCal\'s 2025-26 Match Rules.',
      check: 'Substitutions, heading, offside, minimum players and anything new this season: check NorCal\'s current Match Rules table.',
      confirmed: false,
    },
  },
};

const ageInfo = () => AGE_INFO[ageBand()] || null;

// Library > Resources, at the top: three folds, closed until opened.
function aboutAgeSection(standards) {
  const band = ageBand();
  const info = ageInfo();
  if (!band) return h('div', { class: 'card about-age' }, h('h2', {}, 'About this age'),
    emptyNote('Set your team\'s age group to see what this age looks like.', isHead() ? 'Team' : null, isHead() ? () => goTo('coaches') : null));
  const label = info?.label || band.toUpperCase();
  const player = info?.player && fold('age-player', { class: 'age-fold' }, 'The player in front of you',
    h('p', {}, info.player.intro),
    info.player.parts.map(p => h('div', { class: 'age-part' }, h('h3', {}, p.name), h('p', {}, p.text),
      h('p', { class: 'age-coach' }, h('strong', {}, 'What this means for coaching: '), p.coach))));
  const rules = info?.rules && fold('age-rules', { class: 'age-fold' }, 'Game rules · ' + info.rules.league,
    h('table', { class: 'age-rules' }, info.rules.rows.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v)))),
    h('p', { class: 'muted' }, info.rules.source),
    info.rules.check && h('p', { class: info.rules.confirmed ? 'muted' : 'age-warn' }, info.rules.check));
  const blocks = [...new Set(standards.map(s => s.block))].filter(isBlock);
  const std = blocks.length > 0 && fold('age-std', { class: 'age-fold' }, 'Standards by block and level',
    h('p', { class: 'muted' }, 'The skill areas behind each block. Focus skills and IDP skills come from these.'),
    blocks.map(b => fold('age-std-' + b, { class: 'age-block bk-' + b }, BLOCKS[b],
      Object.keys(LEVELS).map(l => { const rows = standards.filter(s => s.block === b && s.level === l);
        return rows.length > 0 && h('div', { class: 'age-level' }, h('h4', {}, LEVELS[l]),
          rows.map(s => h('div', { class: 'age-area' }, h('strong', {}, s.area), h('ul', {}, (s.bullets || []).map(x => h('li', {}, x)))))); }))));
  return h('div', { class: 'card about-age' }, h('h2', {}, 'About this age · ' + label),
    !info && h('p', { class: 'muted' }, 'The player page and game rules for ' + label + ' aren\'t in the app yet.'),
    player, rules, std || h('p', { class: 'muted' }, 'Standards for ' + label + ' aren\'t in the app yet.'));
}
