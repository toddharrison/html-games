// The bearer's words and the flame keys (SPEC 12.6, 12.7). Under each hand of the bearer's picture, a caption of
// what is there, how its flame is held, and how much is left of it (words, never a count of turns); under the figure,
// the hireling's own state and wounds, when they have any (ui/screen.ts lays them out). A flame key picks what it acts
// on: R and V the main flame in hand, G and O the lesser (the one you would leave behind or put out), H, T, P, and K
// the lantern in hand or on the hook. The fight's keys (SPEC 10.5): J strikes with the knife, I binds; down but awake,
// the arrows crawl. No key goes up (the user's call): on either tile of the mouth a step out of the level does, the
// first push telling the player so and a second, fresh one going (`createWayUp`). Which keys show a button, and
// where, is ui/keys.ts. What a strike or a binding acts on is the sim's pick (sim/fight.ts `stabTarget`, `bindTarget`).

import { GRADE } from '../content/body.ts';
import type { Hood, Wick } from '../content/flames.ts';
import { say } from '../content/text/index.ts';
import { inHand, type Item, type Wound } from '../sim/body.ts';
import { canStir, type Command, refusal } from '../sim/commands.ts';
import { atMouth, leaving } from '../sim/end.ts';
import { fullOf, reachable, spent } from '../sim/flames.ts';
import { hirelingBody } from '../sim/hireling.ts';
import { flameOf, gutterOf } from '../sim/light.ts';
import type { GameState } from '../sim/state.ts';
import type { Told } from './messages.ts';
import { nameOf } from './party.ts';

/** The flame keys, in the order their buttons are listed. P fills a lantern (pours), K hangs it on the hook or takes it off. */
export const FLAME_KEYS = ['KeyL', 'KeyR', 'KeyV', 'KeyH', 'KeyT', 'KeyG', 'KeyO', 'KeyP', 'KeyK'] as const;
export type FlameKey = (typeof FLAME_KEYS)[number];

/** The fight's keys and what each asks of the sim, in the order their buttons are listed. */
export const FIGHT_KEYS = {
  KeyJ: { c: 'stab' },
  KeyI: { c: 'bind' },
} as const satisfies Record<string, Command>;
export type FightKey = keyof typeof FIGHT_KEYS;

/** The eight ways a crawl can go. */
const WAYS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]] as const;

const HOODS: readonly Hood[] = ['open', 'slit', 'dark'];
const WICKS: readonly Wick[] = ['down', 'ordinary', 'up'];
const SIZE = { torch: 0, lantern: 1, candle: 2 } as const;

/** Burning before not, then the bigger flame: the first is the main one, the last the lesser. */
function byWorth(a: Item, b: Item): number {
  return Number(b.lit) - Number(a.lit) || SIZE[flameOf(a)!] - SIZE[flameOf(b)!];
}

/**
 * What a flame key asks of the hireling now: the command (the sim may still refuse it, and says why), or, when there
 * is nothing for it to act on, the text key that says so.
 */
export function commandFor(s: GameState, key: FlameKey): Command | string {
  const b = hirelingBody(s);
  const held = [inHand(s, b.id, 0), inHand(s, b.id, 1)].filter((it): it is Item => it !== null && flameOf(it) !== null).sort(byWorth);
  const hooked = s.items.find((it) => it.at.on === 'hook' && it.at.body === b.id) ?? null;
  const lantern = held.find((it) => it.kind === 'lantern') ?? hooked;
  const main = held[0];
  switch (key) {
    case 'KeyL':
      return { c: 'light' };
    case 'KeyR':
    case 'KeyV':
      return main ? { c: key === 'KeyR' ? 'raise' : 'lower', item: main.id } : 'hands.none.flame';
    case 'KeyH':
      return lantern ? { c: 'hood', item: lantern.id, hood: HOODS[(HOODS.indexOf(lantern.trim!.hood) + 1) % 3]! } : 'hands.none.lantern';
    case 'KeyT':
      return lantern ? { c: 'wick', item: lantern.id, wick: WICKS[(WICKS.indexOf(lantern.trim!.wick) + 1) % 3]! } : 'hands.none.lantern';
    case 'KeyP':
      return lantern ? { c: 'fill', item: lantern.id } : 'hands.none.lantern';
    case 'KeyK':
      if (hooked) return { c: 'unhang' };
      return lantern ? { c: 'hang', item: lantern.id } : 'hands.none.lantern';
    case 'KeyG': {
      const lesser = held[held.length - 1];
      if (lesser) return { c: 'drop', hand: (lesser.at as { hand: 0 | 1 }).hand };
      // Nothing in hand: take up what lies in reach, a burning one first, then the one underfoot.
      const near = (it: Item) => (it.at.on === 'floor' && it.at.x === b.x && it.at.y === b.y ? 0 : 1);
      const lying = s.items.filter((it) => it.at.on === 'floor' && flameOf(it) && !spent(it) && reachable(b, it));
      lying.sort((x, y) => Number(y.lit) - Number(x.lit) || near(x) - near(y));
      return lying[0] ? { c: 'take', item: lying[0].id } : 'hands.none.floor';
    }
    case 'KeyO': {
      const lit = held.filter((it) => it.lit);
      const floor = s.items.find((it) => it.at.on === 'floor' && it.lit && reachable(b, it));
      const it = lit[lit.length - 1] ?? (hooked?.lit ? hooked : floor);
      return it ? { c: 'putOut', item: it.id } : 'hands.none.lit';
    }
  }
}

/** The text key naming what a flame key's command does. */
export function labelOf(cmd: Command): string {
  if (cmd.c === 'hood') return `hands.do.hood.${cmd.hood}`;
  if (cmd.c === 'wick') return `hands.do.wick.${cmd.wick}`;
  return `hands.do.${cmd.c}`;
}

/**
 * Is (dx, dy) the step out of the Deep from where the hireling is: on a tile of the mouth (either), straight off the
 * level, the way the adit opens onto the hillside?
 */
export function wayOut(s: GameState, dx: number, dy: number): boolean {
  const b = hirelingBody(s);
  const l = s.level;
  const x = b.x + dx;
  const y = b.y + dy;
  return atMouth(s, b.x, b.y) && (dx === 0) !== (dy === 0) && (x < 0 || y < 0 || x >= l.w || y >= l.h);
}

/** What the first push out at the mouth tells: the way out, that one more step goes up, and whom of the party it leaves below. */
export function outLine(s: GameState): Told {
  const { kind, party } = leaving(s);
  if (kind !== 'ran') return `fight.out.${kind}`;
  const left = party.filter((p) => p.fate === 'below' || p.fate === 'down').map((p) => nameOf(s, p.body));
  return { key: left.length === 1 ? 'fight.out.ran.one' : 'fight.out.ran.many', slots: { names: listed(left) } };
}

/**
 * The two pushes at the mouth (SPEC 10.5). `press` is a fresh press of a direction (the page's key down, never a key
 * held from before): not the way out (`wayOut`), or the sim wouldn't take the leaving, null, and it is a step as ever.
 * The first push out only tells (`outLine`); a second, with the hireling not moved since and nothing else pressed
 * between (`forget`), is the sim's `leave`. A held key, a click, a follow, or a wait never comes here.
 */
export function createWayUp(): { press(s: GameState, dx: number, dy: number): { tell: Told } | { send: Command } | null; forget(): void } {
  /** When the first push was told: the turn the hireling had last moved on; null, none told. */
  let told: number | null = null;
  return {
    press(s, dx, dy) {
      const why = refusal(s, { c: 'leave' });
      if (!wayOut(s, dx, dy) || (why !== null && why !== 'flames.refuse.busy')) {
        told = null;
        return null;
      }
      const moved = hirelingBody(s).moved;
      if (told === moved) return { send: { c: 'leave' } };
      told = moved;
      return { tell: outLine(s) };
    },
    forget() {
      told = null;
    },
  };
}

/** The order wounds' places are said in: the head, the body, the arms, the legs. */
const SAID = ['head', 'body', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'] as const;
/** The left of a pair, and its right: alike in number, said as "each arm", "each leg". */
const PAIRS = { leftArm: ['rightArm', 'arm'], leftLeg: ['rightLeg', 'leg'] } as const;

/** Phrases as a list: "a", "a and b", "a, b and c". */
function listed(parts: readonly string[]): string {
  return parts.length < 2 ? (parts[0] ?? '') : say('hands.and', { list: parts.slice(0, -1).join(', '), last: parts[parts.length - 1]! });
}

/**
 * Wounds in words, worst first and like with like: each grade, the bleeding before the bound, said once, by place
 * (head, body, arms, legs), several in one place counted ("two grazes to the left arm"), both of a pair alike as "each
 * arm", and one in each of several places as one ("wounds to the body and each leg"). Never a number. Empty for none.
 */
export function woundList(wounds: readonly Wound[]): string {
  const groups: string[] = [];
  for (const grade of [GRADE.grave, GRADE.wound, GRADE.graze]) {
    for (const bound of [false, true]) {
      const alike = wounds.filter((w) => w.grade === grade && (grade < GRADE.wound || w.bound === bound));
      if (!alike.length || (grade < GRADE.wound && bound)) continue;
      const count = (p: string) => alike.filter((w) => w.place === p).length;
      const where: { n: number; place: string }[] = [];
      for (const p of SAID) {
        const n = count(p);
        if (!n || ((p === 'rightArm' || p === 'rightLeg') && count(p === 'rightArm' ? 'leftArm' : 'leftLeg') === n)) continue;
        const pair = p in PAIRS ? PAIRS[p as keyof typeof PAIRS] : null;
        where.push({ n, place: pair && count(pair[0]) === n ? say(`hands.place.each.${pair[1]}`) : say(`fight.place.${p}`) });
      }
      const words = where.every((w) => w.n === 1) && where.length > 1
        ? say(`hands.wounds.some.${grade}`, { place: listed(where.map((w) => w.place)) })
        : listed(where.map((w) => (w.n === 1 ? say(`hands.wound.${grade}`, { place: w.place }) : say(`hands.wounds.${grade}`, { n: say(w.n <= 5 ? `hands.n.${w.n}` : 'hands.n.many'), place: w.place }))));
      groups.push(grade < GRADE.wound ? words : say(bound ? 'hands.wound.bound' : 'hands.wound.bleeding', { wound: words }));
    }
  }
  return groups.join('; ');
}

/**
 * The hireling's own state and wounds, in words, or null with nothing to say: dead; down (out cold, or bound and
 * waiting); come round; then the wounds (`woundList`).
 */
export function woundsOf(s: GameState): string | null {
  const b = hirelingBody(s);
  const parts: string[] = [];
  if (b.dead) parts.push(say('hands.you.dead'));
  else if (b.down) parts.push(say(b.cold ? 'hands.you.cold' : b.boundAt >= 0 ? 'hands.you.bound' : 'hands.you.down'));
  else if (b.cameRound) parts.push(say('hands.you.round'));
  const list = woundList(b.wounds);
  if (list) parts.push(say('hands.wounds', { list }));
  return parts.length ? `${parts.join('. ')}.` : null;
}

/** How much is left of a flame (a lantern's oil): its share of a full life, and the text key of the words for it. */
export function lifeOf(it: Item): { share: number; words: string } {
  const kind = flameOf(it)!;
  const life = Math.max(0, it.life ?? 0);
  const share = Math.min(1, life / (fullOf(it) ?? 1));
  if (life <= 0) return { share: 0, words: kind === 'lantern' ? 'hands.life.empty' : 'hands.life.spent' };
  if (gutterOf(kind, life) > 0) return { share, words: it.lit ? 'hands.life.guttering' : 'hands.life.end' };
  if (share >= 0.85) return { share, words: 'hands.life.full' };
  if (share >= 0.6) return { share, words: 'hands.life.most' };
  return { share, words: share >= 0.35 ? 'hands.life.half' : 'hands.life.low' };
}

/** What is there, and how a flame is held: "torch, held high", "lantern, shut to a slit, wick down", "candle, unlit". */
function describe(it: Item): string {
  const parts = [say(`hands.item.${it.kind}`)];
  const t = it.trim;
  if (t) {
    if (!it.lit && (it.life ?? 0) > 0) parts.push(say('hands.unlit'));
    if (it.at.on === 'hand' && t.height !== 'carried') parts.push(say(`hands.height.${t.height}`));
    if (it.kind === 'lantern' && t.hood !== 'open') parts.push(say(`hands.hood.${t.hood}`));
    if (it.kind === 'lantern' && t.wick !== 'ordinary') parts.push(say(`hands.wick.${t.wick}`));
  }
  return parts.join(', ');
}

/** The bearer's captions (SPEC 12.7), each a few lines of the old readout's words, never a number. */
export interface Captions {
  /** Under each hand: what is there and how it is held, then (a flame) what is left of it; or "empty". */
  left: string[];
  right: string[];
  /** Under the right hand, what hangs on the hook and what is left of it; none, nothing there. */
  hook: string[];
  /** Under the figure, how the hireling is and their wounds (`woundsOf`), only when there is something to say. */
  figure: string | null;
  /** Down but awake with somewhere to go: the arrows crawl (no button: a click beside them crawls too). */
  crawl: string | null;
}

/** What the bearer's captions say now. */
export function captionsOf(s: GameState): Captions {
  const b = hirelingBody(s);
  const words = (it: Item | null): string[] => {
    if (!it) return [say('hands.empty')];
    return flameOf(it) ? [describe(it), say(lifeOf(it).words)] : [describe(it)];
  };
  const hooked = s.items.find((it) => it.at.on === 'hook' && it.at.body === b.id) ?? null;
  const hook = words(hooked);
  return {
    left: words(inHand(s, b.id, 0)),
    right: words(inHand(s, b.id, 1)),
    hook: hooked ? [say('screen.hook', { what: hook[0]! }), ...hook.slice(1)] : [],
    figure: woundsOf(s),
    crawl: canStir(s) && WAYS.some(([dx, dy]) => refusal(s, { c: 'crawl', dx, dy }) === null) ? say('hands.do.crawl') : null,
  };
}
