'use strict';
// IDP wording. DRAFT by Claude (Dec 14 and Dec 19) for Justin to edit into his own words.
// Coach lines describe what you see the player do. Player lines say the same thing as "I…" for a sit-down.
// Written for U13; other ages need their own set. Nothing here quotes US Soccer material.

const IDP_LEVELS = ['Emerging', 'Developing', 'Proficient', 'Advanced'];
const IDP_BENCHMARK = 3; // Proficient is the U13 benchmark

// Whole-block lines (simple mode). From claude/idp-simple-descriptors.md.
const IDP_BLOCK_LINES = {
  ball: {
    coach: ['Watches the ball more than the field. First touch often stops the ball dead or runs it into pressure.',
      'Checks over the shoulder before some touches. With time, the first touch sets up the next play; under pressure it gets rushed or heavy.',
      'Scans before most touches and opens up to the field. First touch moves the ball into space and forward, even with a defender closing.',
      'Sees pressure coming early, even from a blind side, and adjusts. A clean first touch at full speed buys time for the next play.'],
    player: ['I mostly watch the ball. My first touch often stops it or runs it into a defender.',
      'I check over my shoulder sometimes. When I have time my touch is good, but under pressure it gets rushed.',
      'I look around before most touches. My first touch goes into space and forward, even with a defender coming.',
      'I see pressure coming early and my first touch at full speed gives me time for the next play.'] },
  teammates: {
    coach: ['Plays mostly alone and passes only when in trouble. Stands still after a pass.',
      'Gives an option when the ball is close and plays simple give-and-goes. Support often arrives late or flat.',
      'Gets to a good angle before the ball carrier needs help, passes and moves, helps make 2v1s to go forward.',
      'Reads two passes ahead. Makes runs that open space for others and picks the pass that breaks a line.'],
    player: ['I mostly play alone and pass when I\'m in trouble.',
      'I give an option when the ball is close. Sometimes I get there late.',
      'I get to a good angle before my teammate needs help, then pass and move.',
      'I see two passes ahead and make runs that open space for others.'] },
  defending: {
    coach: ['Chases the ball or watches it. Dives in and is easy to beat.',
      'Pressures the nearest attacker and slows them down. Covers some of the time, but loses track of teammates and space.',
      'Steps in, delays or covers at the right distance. Recovers goal side when beaten and shifts with the team.',
      'Reads the next pass and wins the ball early. Organizes the teammates around them.'],
    player: ['I chase the ball and dive in, so I get beaten a lot.',
      'I pressure the closest attacker and slow them down, but I lose track of my teammates.',
      'I step in or cover at the right distance, and I get back goal side when I\'m beaten.',
      'I read the next pass, win it early and tell my teammates where to go.'] },
  game: {
    coach: ['Slow to react when the ball changes hands. Stops to watch.',
      'Reacts when reminded. Sometimes presses right after losing it, or looks forward right after winning it.',
      'First reaction is immediate either way: press or recover after a loss, look forward after a win.',
      'Sees the turnover coming and is already moving. Picks counter, keep it or reset at game speed.'],
    player: ['When we lose or win the ball, I usually stop and watch for a second.',
      'I react when a coach reminds me. Sometimes I press right away or look forward right away.',
      'I react right away: press or get back when we lose it, look forward when we win it.',
      'I see the turnover coming and I\'m already moving before it happens.'] },
  moment: {
    coach: ['Rushes the shot or passes up the chance. Strikes with little set-up.',
      'Spots simple chances and sets the body before shooting when there\'s time. Falls apart under pressure.',
      'Sets up quickly and finishes in one or two touches under some pressure. Chooses shot, pass or keep, follows in.',
      'Finishes in tight windows and off balance. Reads the keeper and creates chances for others.'],
    player: ['I rush my shot or I pass when I could shoot.',
      'I see easy chances and get set when I have time. Under pressure I miss a lot.',
      'I get set fast and finish in one or two touches. I follow my shot in.',
      'I can finish in tight spaces and off balance, and I set up teammates in the box.'] },
};

// Character: rated trait by trait, never counted in the blocks.
const IDP_CHARACTER = [
  { key: 'coachability', name: 'Coachability',
    coach: ['Shuts down or argues with feedback.', 'Listens, then goes back to old habits.', 'Takes feedback and tries it right away.', 'Asks for feedback and helps teammates use it.'],
    player: ['I don\'t like being corrected.', 'I listen, but I forget to change it.', 'When a coach tells me something, I try it right away.', 'I ask coaches what to work on and help teammates too.'] },
  { key: 'effort', name: 'Effort and competing',
    coach: ['Effort comes and goes; stops when tired or behind.', 'Works hard in games, less in training.', 'Competes every rep in training and games.', 'Sets the standard; lifts the group when it is tired.'],
    player: ['I stop trying when I\'m tired or losing.', 'I work hard in games but not always in practice.', 'I compete every rep, practice and games.', 'I push the team when everyone is tired.'] },
  { key: 'communication', name: 'Communication',
    coach: ['Quiet on the field.', 'Talks when asked, mostly calling for the ball.', 'Gives useful information: man on, time, switch.', 'Organizes others and keeps it positive under pressure.'],
    player: ['I\'m quiet on the field.', 'I talk sometimes, mostly to ask for the ball.', 'I tell teammates useful things like "man on" or "time".', 'I organize my teammates and stay positive when it\'s hard.'] },
  { key: 'team_first', name: 'Team-first',
    coach: ['Plays for self; frustrated by others\' mistakes.', 'Supports teammates when things go well.', 'Puts the team first, including roles and minutes.', 'Builds teammates up and makes others better.'],
    player: ['I play for myself and get upset at teammates\' mistakes.', 'I support teammates when things are going well.', 'I put the team first, even when I don\'t get my position or minutes.', 'I build my teammates up and help them get better.'] },
  { key: 'emotional', name: 'Emotional control',
    coach: ['A mistake or a call sends them off track for a while.', 'Recovers, but it takes a few minutes.', 'Resets quickly after mistakes and bad calls.', 'Stays calm and helps others reset.'],
    player: ['When I make a mistake or get a bad call, it ruins the next few minutes.', 'I get over it, but it takes a while.', 'I reset quickly after mistakes and bad calls.', 'I stay calm and help teammates calm down too.'] },
];

// Skill by skill (Go deep), the same skill areas the app uses for focus skills.
// Keyed block -> skill -> four lines, Emerging to Advanced.
const IDP_SKILL_LINES = {
  ball: {
    'Perception & Preparation': ['Looks only at the ball before it arrives.', 'Checks shoulders when there is time.', 'Scans before most receptions and opens the body to the field.', 'Scans early and often, and already knows the next play.'],
    'Controlling': ['First touch bounces away or stops dead.', 'Clean touch with time; heavy under pressure.', 'First touch goes into space, away from pressure.', 'Clean directional touch at full speed, either foot.'],
    'Protecting': ['Loses the ball when a defender arrives.', 'Shields with time, turns into pressure when rushed.', 'Uses body and arms to keep the ball and waits for help.', 'Keeps it under heavy pressure and turns out of it.'],
    'Driving': ['Stops or slows when there is space ahead.', 'Runs with it in open space, head down.', 'Drives into space with the head up and big touches.', 'Drives at speed and changes pace to commit defenders.'],
    'Dribbling': ['Avoids 1v1s or loses the ball in them.', 'Beats a defender with time and space.', 'Uses a move and a change of pace to beat a defender.', 'Beats defenders in tight spaces with several moves.'],
    'Passing': ['Passes are off target or the wrong weight.', 'Accurate over short distance, unsure over longer.', 'Right weight and the right foot, short and long.', 'Passes that break lines, at the right moment.'],
    'Shooting': ['Rarely shoots or shoots without set-up.', 'Hits the target with time.', 'Shoots on target under some pressure, either foot.', 'Varied finishes: power, placement, first time.'],
    'Decision-Making': ['Keeps the ball when a pass is on, or the reverse.', 'Makes the right choice when the game is slow.', 'Chooses dribble, pass or shot well most of the time.', 'Makes the right choice quickly at game speed.'],
  },
  teammates: {
    'Supporting': ['Stands still or hides behind a defender when a teammate has the ball.', 'Moves to help when the ball is close, often late or flat.', 'Gets to an open angle before the teammate needs help, at a passing distance that works.', 'Supports before the pass is on and picks the angle that lets the next pass go forward.'],
    'Technique for Combination Play': ['Wall passes and lay-offs break down.', 'Plays simple one-twos with time.', 'Combines in one or two touches under pressure.', 'Third-man runs and lay-offs at speed.'],
    'Decision-Making': ['Plays into crowds or the same way every time.', 'Finds the open player when it is obvious.', 'Picks when to keep it simple and when to play forward.', 'Sees and plays the option others miss.'],
    'Perception & Preparation': ['Receives without knowing where teammates are.', 'Knows where the nearest teammate is.', 'Knows two options before the ball arrives.', 'Knows options and space before the ball is played.'],
    'Passing & Movement': ['Stops after passing.', 'Moves after passing when reminded.', 'Passes and moves into a new angle every time.', 'Pass and move creates space for others too.'],
  },
  defending: {
    'Perception & Preparation': ['Watches the ball only.', 'Sees the nearest attacker.', 'Sees ball, opponent and space behind before acting.', 'Reads the play two passes ahead.'],
    'Covering': ['Leaves the pressing teammate alone.', 'Covers when close, at the wrong distance.', 'Covers at a good distance and angle.', 'Covers and talks the presser through it.'],
    'Shape & Line Management': ['Drifts out of shape.', 'Holds shape when the ball is far away.', 'Shifts and drops with the team.', 'Moves the line and organizes others.'],
    'Defensive Decision-Making': ['Dives in or backs off at the wrong time.', 'Picks the right moment when there is time.', 'Chooses press, delay or cover correctly most of the time.', 'Makes the right call fast, and wins the ball early.'],
    'Denying the Finish': ['Lets attackers shoot freely.', 'Blocks shots when right in front.', 'Gets between ball and goal and blocks.', 'Forces bad angles before the shot comes.'],
  },
  game: {
    'Perception & Awareness': ['Unaware the ball has changed hands.', 'Notices the turnover a moment late.', 'Sees the turnover as it happens.', 'Sees it coming before it happens.'],
    'Reaction & Speed': ['Stops after a turnover.', 'Reacts when reminded.', 'First step is immediate either way.', 'Reacts at full speed and pulls others with them.'],
    'Decision-Making': ['Same choice every time after a turnover.', 'Right choice when it is obvious.', 'Chooses counter, keep or reset well.', 'Right choice at game speed, every time.'],
  },
  moment: {
    'Recognizing the Moment': ['Misses the chance to shoot or create.', 'Sees obvious chances.', 'Sees the chance early and acts.', 'Creates the moment for self or others.'],
    'Executing Final Actions': ['Shots and final passes miss.', 'Finishes with time.', 'Finishes in one or two touches under pressure.', 'Finishes in tight windows, off balance.'],
    'Composure & Ownership': ['Rushes or hides in front of goal.', 'Calm with time, rushed under pressure.', 'Calm and wants the ball in the box.', 'Takes ownership in the big moments.'],
    'Preparation & Body Shape': ['Body is wrong for the shot.', 'Sets the body when there is time.', 'Sets up quickly before the ball arrives.', 'Adjusts body shape on the move.'],
  },
};

// For the player handout: what each block is, in plain words for players and families,
// and one question to ask at home. DRAFT by Claude (Dec 19) from Justin's methodology wording, for Justin to edit.
const IDP_BLOCK_ABOUT = {
  ball: { tag: 'See first. Prepare the body. Play forward.',
    about: 'Everything starts here. This block is about seeing the field before the ball arrives, getting the body ready to receive, and using the first touch to make space and play forward, even with a defender close. Every player works on it, keeper to forward, because every other part of the game depends on it.',
    ask: 'What did you see before the ball got to you?' },
  teammates: { tag: 'Create advantage. Solve pressure together.',
    about: 'How players use each other to beat pressure: getting to a good angle before a teammate needs help, passing and moving, making 2v1s, and moving the ball forward together. It builds on Me & the Ball: a player has to control the ball under pressure before they can combine at game speed.',
    ask: 'Who helped you get out of pressure today, and how?' },
  defending: { tag: 'Compact. Coordinated. Aggressive.',
    about: 'Defending is not just for defenders. The whole team works to win the ball back: one player pressures the ball, the next one covers, and everyone stays close together so the other team can\'t play through us. It starts the moment we lose the ball.',
    ask: 'When we lost the ball, what was your first job?' },
  game: { tag: 'Recognize the moment and act fast.',
    about: 'The seconds right after the ball changes hands decide a lot of games. This block teaches players to react right away: press or get back when we lose it, look forward and support when we win it. It pulls together everything from the first three blocks.',
    ask: 'What did you do the second we won the ball back?' },
  moment: { tag: 'Turn advantage into goals.',
    about: 'Turning good play into goals: seeing the chance early, getting set before the ball arrives, finishing with composure, and choosing between a shot and a pass. Most goals come from the team working together, not one player alone.',
    ask: 'When did you have a chance to score, and what did you choose?' },
};
const IDP_CHARACTER_ABOUT = 'How a player learns, competes and treats teammates. Rated separately from the soccer blocks, and just as important.';
