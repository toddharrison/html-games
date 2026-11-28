// How the kid feels, in their words (SPEC 7.1, 12.1; 2026-11-28): the words for each vital as it runs
// low, and what helps, for the slip in the corner of the screen and the "How I feel" page, which are the
// same thing small and large. Thresholds are on the vitals' 0–100 scale.

type VitalKey = 'hydration' | 'nutrition' | 'warmth' | 'rest' | 'morale' | 'health';

export interface FeelingDef {
  key: VitalKey;
  /** What the bar is, on the page. */
  name: string;
  /** Below each level, the word for it: lowest first. */
  words: [number, string][];
  /** What helps, in the kid's words. */
  help: string;
}

export const FEELINGS: readonly FeelingDef[] = [
  { key: 'hydration', name: 'water', words: [[25, 'very thirsty'], [50, 'thirsty']], help: 'a drink: the lake, a stream, rain in the rocks' },
  { key: 'nutrition', name: 'food', words: [[20, 'starving'], [45, 'hungry']], help: 'something I know is safe to eat' },
  { key: 'warmth', name: 'warmth', words: [[10, 'freezing'], [30, 'cold'], [50, 'chilly']], help: 'a fire, shelter, dry clothes' },
  { key: 'rest', name: 'rest', words: [[20, 'exhausted'], [40, 'tired']], help: 'sleep, best under cover by a fire' },
  { key: 'morale', name: 'spirits', words: [[20, 'really down'], [40, 'down']], help: 'a fire, a full stomach, working something out' },
  { key: 'health', name: 'health', words: [[35, 'weak'], [70, 'hurting']], help: "rest, and seeing to what's wrong" },
];

/** Wet clothes, by how wet: highest first. */
export const WET_WORDS: [number, string][] = [
  [75, 'soaked'],
  [40, 'wet'],
];
export const WET_HELP = 'dry off by a fire, or in the sun';

/** The slip when nothing needs seeing to. */
export const FEELING_OK = 'feeling okay';
