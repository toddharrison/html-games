// The survivor's own thoughts (SPEC 12.2): the tutorial, told as what a kid alone out here would think
// next, with a quiet line under it saying how to do it. First person, present tense, plain; the log keeps
// them in quotes. Which one comes when is in sim/thoughts.ts.

export interface ThoughtText {
  /** What the kid thinks. */
  text: string;
  /** How to do it, shown smaller under the thought (never in the log). */
  hint?: string;
}

/**
 * The first day, in order: each comes once, when the one before is done or passed. What the kid notices
 * first comes from how the crash left them and the day it is (NOTICING); these are what comes after, or
 * first on a day with nothing pressing (the wreck). The cold comes in the afternoon, with the night
 * ahead (2026-11-27: it was always first).
 */
export const FIRST_THOUGHTS = {
  wreck: {
    text: "The plane. There might still be something in there I can use.",
    hint: 'Right-click the wreck to search it. (A left click walks; a right click does things.)',
  },
  cold: {
    text: "There's snow up on those peaks. It's going to be cold tonight. Really cold. I need a fire before dark.",
    hint: 'C opens Make: what you know how to make, and what each thing needs. A fire is first.',
  },
  gather: {
    text: "A fire needs a ring of stones round it, something dry that'll catch, little sticks, then bigger wood. There's stuff all over the ground.",
    hint: 'Hover over things to see what they are; right-click to pick them up. Loose stones lie by the water and on rocky ground. Make (C) shows what the fire still needs.',
  },
  fire: {
    text: 'How do I light it without matches? Some rocks spark if you hit them with steel. I could try the rocks around here.',
    hint: 'Right-click a rock outcrop to strike it with your tool.',
  },
  lay: {
    text: "I've got enough to start one. I should pick a good spot, out in the open, and lay it.",
    hint: 'Make (C), then A fire: choose where it goes.',
  },
  shelter: {
    text: "The sun's getting low. I need somewhere out of the wind for the night. Under rock, or something I build.",
    hint: 'R to rest or sleep. Shelter, a bed of boughs, and a fire all make a night warmer. Right-click a lean-to to sleep in it.',
  },
  dark: {
    text: "It's getting dark. I shouldn't wander far now.",
  },
} satisfies Record<string, ThoughtText>;

/**
 * What the kid notices when it's true: the body and the weather speaking up (2026-11-27). Whichever is
 * truest is thought first, so the first thing noticed differs from run to run; each comes back when true
 * again, a while later, in its next wording. The first wording says how to deal with it.
 */
export const NOTICING = {
  wetCold: [
    { text: "My clothes are soaked through and I can't stop shaking. I have to dry out, by a fire.", hint: 'Wet clothes steal warmth fast. Standing by a fire dries them.' },
    { text: "I'm wet to the skin and freezing. A fire. I need a fire." },
  ],
  rain: [
    { text: "I'm getting soaked. If I'm still wet when it gets dark, I'll freeze. I need to get under something.", hint: 'Rock overhead or a lean-to keeps the rain off. A fire dries you out.' },
    { text: 'The rain is getting in everywhere. I need cover.' },
  ],
  wind: [
    { text: "The wind blows right through my jacket. I'm so cold. I need to get out of it, behind rock or something I build.", hint: 'Wind chills you fast in the open. An overhang, a lean-to, or a wall breaks it; a fire warms.' },
    { text: "This wind goes straight through me. I've got to get out of it." },
  ],
  thirsty: [
    { text: 'My mouth is like sand. I need a drink before anything else.', hint: "Right-click water to drink, or face it and press E. Can't see any? L to stand still and listen for it." },
    { text: "I'm so thirsty. I need water." },
    { text: 'My lips are cracking. Water, now.' },
  ],
  hot: [
    { text: "The sun's beating down. I'm sweating it all out. I'll need more water than I think.", hint: 'Hot sun dries you out faster. Drink often; shade and shelter help.' },
    { text: "It's so hot out here in the open. I'm drying up." },
  ],
  hungry: [
    { text: "My stomach's growling. I haven't eaten since before the plane.", hint: 'Anything in your pockets (I) can be eaten. Berries need care: taste a little and wait, or watch whether the birds eat them. J keeps your notes.' },
    { text: "My stomach's cramping. I have to eat something." },
    { text: "I'm so hungry I'm getting dizzy. I need food." },
  ],
  chilled: [
    { text: "I'm so cold. My hands won't work properly. I need a fire, or shelter, or both.", hint: 'A fire warms you; shelter and a bed of boughs keep the warmth in.' },
    { text: "I can't get warm. I need a fire." },
  ],
  tired: [
    { text: 'I can barely keep my eyes open. I have to sleep.', hint: 'R to rest or sleep. Somewhere sheltered, by a fire, sleeps best.' },
    { text: 'Everything feels heavy. I need to lie down somewhere safe.' },
  ],
} satisfies Record<string, ThoughtText[]>;

/**
 * When something doesn't work: the kid thinks through why, and what to try (2026-11-27). Each cause is
 * one the game really has; its lines come in turn, the later ones surer, each once. `{tinder}` and
 * `{other}` are filled in with what the kid calls them.
 */
export const CLUES = {
  noTinder: [
    { text: "The sticks just go black. They're too thick to catch from a spark. I need something fine and dry first, that catches from nothing.", hint: 'Gather tinder (a dry tuft of grass, bark, fluff) and put it in the laid fire under the sticks.' },
  ],
  flaredOut: [
    { text: "It went up and out in a second. Nothing caught from it. I need little sticks right on top, so the flame has something to climb.", hint: 'Put two sticks in the laid fire with the tinder, then light it.' },
  ],
  dudTinder: [
    { text: "Nothing. Not even smoke. Maybe the {tinder} just doesn't burn, however dry it is.", hint: 'A failed try burns the tinder: lay in more. Different tinders catch differently here.' },
    { text: "The {tinder} is no good. I need a different kind of tinder{other}.", hint: 'J keeps what you learn about each tinder.' },
  ],
  nest: [
    { text: 'The spark lands on it and just dies. Maybe I packed it down too flat.', hint: 'Try again: each try is practice.' },
    { text: "A nest! Fluff it up loose, like a bird's nest, so a spark falls right into it, and then blow on it gently." },
  ],
  weakSparks: [
    { text: "The multi-tool only throws tiny sparks. They have to land right in the tinder. A bigger blade would throw more.", hint: 'Sparks off a knife or a hatchet are bigger. Matches or embers catch more easily still.' },
  ],
  slow: [
    { text: 'It smoulders, then dies. This {tinder} is slow to take. Keep at it, or find something that catches quicker.', hint: 'Each try is practice, and practice helps.' },
  ],
  unlucky: [
    { text: 'So close. It glowed for a second. Again: steadier, and blow gently when it glows.', hint: 'Each try is practice, and practice helps.' },
    { text: "Almost. I know I can do this. Again." },
  ],
  drillWood: [
    { text: "All that work and only smoke. Maybe it's the wood. A different kind for the drill?", hint: 'Make a bow drill from another wood. J keeps what you learn about each.' },
    { text: 'This wood will never make a coal. It has to be another kind.' },
  ],
  craftFail: [
    { text: 'It came apart in my hands. I rushed it. Slower, and keep the edge sharp.', hint: 'Making things gets surer with practice; a steel tool helps.' },
    { text: 'Again it fell apart. Slower this time. Careful.' },
  ],
} satisfies Record<string, ThoughtText[]>;

/**
 * What the kid makes of something that just happened while making fire: each comes once, soon after,
 * ahead of the first day's chain (an insight is the moment to say what it means).
 */
export const FIRE_THOUGHTS = {
  sparked: {
    text: "Sparks! If I take a piece of this rock with me, and get the sparks into something dry... that's a fire.",
    hint: 'Right-click the rock again to pry a piece loose. Then Make (C), A fire.',
  },
  carrying: {
    text: 'Got a piece of the sparking rock. Now somewhere to light it.',
    hint: 'Make (C), then A fire: click where to lay it.',
  },
  laid: {
    text: 'Okay. Tinder, sticks. Now the sparks, right down into the dry stuff, and blow gently.',
    hint: 'Right-click the laid fire to light it.',
  },
  lit: {
    text: "I did it. I actually did it. Fire. I'm not going to freeze tonight.",
    hint: 'Keep it fed: put sticks and wood on it before it burns down.',
  },
} satisfies Record<string, ThoughtText>;

/** On a bear's trail, with its prints in sight: a warning, as soon as it's true. */
export const BEAR_TRAIL_THOUGHT: ThoughtText = {
  text: "Those are bear prints, and they keep going along here. This is a bear's trail. I shouldn't be following it.",
  hint: "Hover over prints to see what made them; look closer to learn more. A bear's den is somewhere along its trail.",
};

/** Once, the first time the lake's outlet is seen close to, pouring over the rim (2026-11-28). */
export const OUTLET_THOUGHT: ThoughtText = {
  text: "All the lake's water goes out this way, and then it just drops off the edge, straight down the cliff. I can't follow the river out. There's no way down from here. I'm stuck in this valley.",
  hint: 'The only way home is to be found. Search planes look for smoke, so keep a signal fire ready.',
};

/** Once, three days after the last of the early search flights, unseen (sim/thoughts.ts, 2026-11-28). */
export const SEARCH_OVER_THOUGHT: ThoughtText = {
  text: "It's been days since I heard a plane. They were looking in the wrong place, and now maybe they've stopped. Maybe they think nobody lived. If anyone finds me now, it'll be because I made them.",
  hint: 'A plane may still come over, now and then, later in the season: keep green boughs by a fire to make smoke. And there may be more of the plane out there somewhere.',
};

/** Once, the first time the survivor stands at the foot of the rim by day (sim/thoughts.ts). */
export const RIM_THOUGHT: ThoughtText = {
  text: "It just goes straight up. Bare rock, wet and crumbling, higher than I can see the top of. Nobody could climb that without ropes, and I'd fall before I got halfway. This is the edge of my world now.",
  hint: "The valley's walls can't be climbed: there's no walking out. Live here until you're found.",
};

/** Once, the first time a tree burns within ten tiles (lightning, sim/wildfire.ts). */
export const TREE_FIRE_THOUGHT: ThoughtText = {
  text: "That tree is on fire! The lightning did it. Fire I didn't have to make. I just can't get too close, or let it get between me and camp.",
  hint: 'With some bark to carry them, you can take embers from a burning tree: right-click it. In a dry spell a fire spreads to the trees beside it; rain slows it down.',
};

/** Once, the first time the pockets overflow. */
export const FULL_THOUGHT: ThoughtText = {
  text: "My hands are full. If I had something to carry things in...",
  hint: 'What does not fit is set down at your feet. Put things down from your pockets (I) to make room.',
};

/**
 * The cold getting into the body (2026-11-28): said at once, the first time each stage comes on, and
 * again after a while if it comes back (sim/cold.ts).
 */
export const COLD_THOUGHTS = {
  hypothermia: {
    text: "My hands won't do what I tell them. Everything's slow and clumsy. I have to get warm now, while I still can.",
    hint: 'Hypothermia. A fire, shelter out of the wind, dry clothes. It gets harder to light a fire the colder you are.',
  },
  'hypothermia-severe': {
    text: "I've stopped shivering. I feel... almost warm. I just want to lie down for a minute.",
    hint: "That's the cold winning. Don't sleep out here: get to a fire or shelter.",
  },
  'numb-hands': {
    text: "My fingers have gone white and I can't feel them.",
    hint: "Frostnip. Warm them slowly: by a fire, or under your arms. Don't rub them.",
  },
  'numb-feet': {
    text: "I can't feel my toes. My feet are like blocks of wood.",
    hint: 'Frostnip. Dry socks and boots, and warm them slowly by a fire. Stay out of the water.',
  },
  'frostbite-hands': {
    text: 'There are blisters on my fingers, and they hurt now they are warming up. Frostbite.',
    hint: 'Keep them warm and dry, and never let them freeze again: that does the most harm.',
  },
  'frostbite-feet': {
    text: 'My toes have gone hard and grey-white, with blisters. Frostbite.',
    hint: 'Keep them warm and dry, and never let them freeze again. Walking will be slower for a while.',
  },
  'lasting-hands': {
    text: "My fingers never quite came back. They're stiff and clumsy, and they ache in the cold.",
  },
  'lasting-feet': {
    text: "My toes never quite came back. I can't walk the way I used to.",
  },
  numb: {
    text: "My hands are shaking too much to hold anything steady. I can't make the sparks go where I want.",
    hint: 'Warm up a little first if you can: out of the wind, hands under your arms.',
  },
} satisfies Record<string, ThoughtText>;
