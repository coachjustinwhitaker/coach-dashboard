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

// One fold per block, each with its skill areas at every level.
const standardFolds = (standards, key) => [...new Set(standards.map(s => s.block))].filter(isBlock)
  .sort((a, b) => Object.keys(BLOCKS).indexOf(a) - Object.keys(BLOCKS).indexOf(b))
  .map(b => fold(key + b, { class: 'age-block bk-' + b }, BLOCKS[b],
    Object.keys(LEVELS).map(l => { const rows = standards.filter(s => s.block === b && s.level === l).sort((x, y) => x.position - y.position);
      return rows.length > 0 && h('div', { class: 'age-level' }, h('h4', {}, LEVELS[l]),
        rows.map(s => h('div', { class: 'age-area' }, h('strong', {}, s.area), h('ul', {}, (s.bullets || []).map(x => h('li', {}, x)))))); })));

// Admin > Standards: the app owner reads every age's standards, whatever their own team's age is. Read only.
async function standardsView() {
  if (!state.editor) return [h('h1', {}, 'Standards'), h('p', { class: 'muted' }, 'Only the app owner sees this.')];
  const all = await q(db.from('standards').select('*').order('position'));
  const ages = [...new Set(all.map(s => s.age))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  state.head = { title: 'Standards', sub: 'Every age in the app' };
  if (!ages.length) return [h('p', { class: 'muted' }, 'No standards are loaded yet.')];
  const age = ages.includes(state.standardsAge) ? state.standardsAge : ages[0];
  // The team ages that read this set, such as U11 and U12.
  const teamsOf = band => Object.keys(AGE_BAND).filter(k => AGE_BAND[k] === band).map(k => k.toUpperCase()).join(' and ');
  return [h('div', { class: 'chips', role: 'group', 'aria-label': 'Age' }, ages.map(a => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(a === age),
      onclick: () => { state.standardsAge = a; render(); } }, teamsOf(a)))),
    h('div', { class: 'card about-age' }, h('h2', {}, teamsOf(age) + ' standards'),
      h('p', { class: 'muted' }, 'Teams of this age pick their focus skills from these.'),
      standardFolds(all.filter(s => s.age === age), 'std-' + age + '-'))];
}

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
  const blocks = standards.some(s => isBlock(s.block));
  const std = blocks && fold('age-std', { class: 'age-fold' }, 'Standards by block and level',
    h('p', { class: 'muted' }, 'The skill areas behind each block. Focus skills and IDP skills come from these.'),
    standardFolds(standards, 'age-std-'));
  return h('div', { class: 'card about-age' }, h('h2', {}, 'About this age · ' + label),
    !info && h('p', { class: 'muted' }, 'The player page and game rules for ' + label + ' aren\'t in the app yet.'),
    player, rules, std || h('p', { class: 'muted' }, 'Standards for ' + label + ' aren\'t in the app yet.'));
}

// "How the methodology works" (Dec 20): Justin's coach education pages from the old methodology site
// (Why We Periodize, How to Use This Site, Rec to Comp), lightly edited for the app: site navigation removed,
// club and team names taken out, "he" made "they", and the fall plan's phases shown as an example.
const METHOD_PAGES = [
  { key: 'levels', title: 'Introduction, Development, Application',
    parts: [
      { p: 'Players develop best when coaches understand where they are, plan where they are going, and sequence the work deliberately to get them there.' },
      { h: 'Introduction', p: 'Players are becoming aware of a concept and trying it. Decisions are slow and execution is inconsistent. Every player at every position works through this level the same way; it is universal.' },
      { h: 'Development', p: 'Players are making repeatable, intentional choices. They understand the concept and are beginning to apply it under pressure, but it is not yet automatic. Still universal, no position differentiation yet.' },
      { h: 'Application', p: 'Decisions are fast and reliable under real game pressure. This is where position-specific depth begins to show up, grouped by who actually executes the action together, not by fixed labels.' },
      { p: 'Your goal is not to push every player to Application by the end of the season. Your goal is to recognize where each player is and create the right conditions for them to move forward from there. Some players will arrive at Introduction and leave at Development. That is progress. Some will arrive at Development and reach Application under pressure by the final weeks. That is a great season.' },
      { p: 'Introduction and Development stay universal in every block: every player needs the same foundational habits regardless of position. Application is where specialization begins, grouped by function rather than assigned upfront. A player\'s technique and decision-making at Application are still revealing what kind of player they are becoming. Locking a player into a position too early risks missing who they actually turn out to be.' },
      { h: 'The blocks', p: 'Each block addresses a specific game problem. They are not drills or exercises. They are the environments and challenges players need to develop the skills that show up in matches. Me & the Ball is the foundation: scanning, first touch, body shape, playing forward under pressure. Everything else builds from it, and it stays position-blind at every level. If a player is struggling in defending or in transition, look back at Me & the Ball first.' },
      { p: 'The blocks are sequenced across the season as a spiral, revisited at deeper levels as players grow. Each week also carries a theme you can build session content and study topics around.' },
    ] },
  { key: 'periodize', title: 'Why we periodize',
    parts: [
      { p: 'Periodization ties every week of training to a developmental standard, what players actually need to be building at this point in their growth, sequenced in the order that lets those habits compound. It\'s not a guess about what to work on. It\'s a plan built against a framework, and it holds regardless of how last Saturday went.' },
      { p: 'Compare that to the alternative: after a tough loss, it\'s tempting to chase the scoreline. Conceded on transitions, so Tuesday becomes a transition drill. Missed a few chances, so Wednesday is finishing. It feels responsive, but it treats symptoms instead of building players, and nothing compounds.' },
      { p: 'A periodized plan stays with the standard instead. Trust the sequence, and problems like transitions and finishing tend to solve themselves, because the foundation underneath them is solid.' },
      { h: 'How it works', p: 'The blocks do not run once and finish. The season is designed as a spiral: a concept is introduced, the team moves to other work, then returns to that concept at a deeper level, with real spacing between reps so each return visit is a genuine retention check, not just a continuation. Each time a block reappears, players bring more experience to it. Introduction becomes Development. Development becomes Application. The work compounds.' },
      { h: 'An example season', p: 'An 18-week fall season in three phases. Preseason (weeks 1 to 6): no Application-level work yet, there is no real pressure to apply anything against until games start; players install and repeat the universal habits and technique every later block depends on. In-Season (weeks 7 to 12): games provide the pressure that Application requires; transitions and finishing come online. Peak Performance (weeks 13 to 18): not mastery, the point where players are the fittest and best trained they will be before the break; every block cycles at Application through repeated performance, not new content.' },
      { h: 'Weekly themes', p: 'Alongside the block sequencing, every week carries a theme, a mental-and-technical thread separate from the underlying block logic. Where the block sequence tells you which skill area is being installed or reinforced, the theme gives you something a player can actually hold onto: a focus word or idea you can build a session around or discuss before or after training. The themes aren\'t a second curriculum. They\'re a lens on the same week\'s work, connecting it to something bigger: tempo, composure, decision-making, ownership.' },
      { h: 'Why this protects your players', p: 'A coach who reacts to every result is unintentionally sending a message: what we are working on depends on whether we won last week. Players feel that instability. They start playing not to make mistakes rather than playing to get better. A periodized plan sends a different message. We know where we are going. We know what we are building. This week\'s session connects to last week\'s and next week\'s. Players develop confidence not just in their skills but in the process itself.' },
      { h: 'What it asks of you', p: 'It asks you to hold the line when the instinct to fix things is strong. You will have sessions after difficult games where you want to throw the plan out and run transition drills for 90 minutes. Sometimes that is the right call. But the default should always be the plan, because the plan was built when you were thinking clearly, not in the 24 hours after a difficult loss.' },
    ] },
  { key: 'reccomp', title: 'Rec to comp: what changes',
    parts: [
      { p: 'Competitive soccer is not harder rec soccer. It is the next environment for players who are ready to be challenged at a higher level, and you are the coach helping them get there. You love this game and you love what it does for kids. That does not change. It just gets more room to work.' },
      { h: 'The players', p: 'The players in front of you chose to be here. They tried out, earned a spot, and showed up ready to work. That changes what you can ask of them in training. They want to be pushed. They want to get better. When you build a training environment where they feel challenged and supported at the same time, they will run through a wall for you.' },
      { h: 'The game', p: 'The game moves faster and the technical demands grow with it. Players are learning to know where they are going before the ball arrives, to make decisions in tighter windows, and to read the game rather than just react to it. These are teachable skills, taught deliberately, over a full season, in the right order. You do not need to have all the answers on day one. You need a plan and a willingness to learn alongside your players.' },
      { h: 'Your preparation', p: 'Sessions have a specific purpose. You will think about individual players during the week, not just on game day. That investment is what separates a developmental environment from just showing up and playing. Watching a player do something in a game on Saturday that you worked on together on Wednesday is a feeling that does not get old.' },
      { h: 'The measure of success', p: 'Wins matter. These are competitors and you should not pretend otherwise. But the scoreline on Saturday is not the measure of whether you are doing the job well. Development is slow and the work is cumulative. The habits built in the first four weeks of a season show up in the last four. And somewhere in there, if you are paying attention, you will see a kid fall a little deeper in love with this game. That is what we are actually here for.' },
      { quote: '"We\'re not coaching to just create better athletes. We\'re coaching to develop better humans."' },
    ] },
];

function methodSection() {
  return h('div', { class: 'card about-age' }, h('h2', {}, 'How the methodology works'),
    h('p', { class: 'muted' }, 'The why behind the blocks, the levels and the season plan.'),
    METHOD_PAGES.map(pg => fold('method-' + pg.key, { class: 'age-fold' }, pg.title,
      pg.parts.map(x => x.quote ? h('p', { class: 'age-quote' }, x.quote)
        : [x.h && h('h3', {}, x.h), h('p', {}, x.p)]))));
}

// Library > Methodology: the reading, kept apart from the team's resource shelf.
async function methodView() {
  const standards = await loadStandards().catch(() => []);
  state.head = { title: 'Methodology', sub: 'How it works, and what this age looks like' };
  return [blocksSection(), methodSection(), aboutAgeSection(standards)];
}
