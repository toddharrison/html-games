// The hands readout (M0's stand-in for the hands strip, SPEC 12.2, until item 12) and the flame keys (SPEC 12.6). The
// readout is a quiet line at the foot of the page: each hand and the hook, what is there and how its flame is held,
// how much is left of it (a short bar and words, never a count of turns), the spare light carried, and the keys that
// do something now. A flame key picks what it acts on: R and V the main flame in hand, G and O the lesser (the one
// you would leave behind or put out), H, T, P, and K the lantern in hand or on the hook. The fight's keys (SPEC 10.5):
// J strikes with the knife, I binds, U goes up at the mouth, each a button at the head of the keys when the sim would
// take it; down but awake, the arrows crawl. What a strike or a binding acts on is the sim's pick (sim/fight.ts
// `stabTarget`, `bindTarget`). Over the readout, the hireling's own state and wounds in words, when they have any.

import { GRADE } from '../content/body.ts';
import type { Hood, Wick } from '../content/flames.ts';
import { say } from '../content/text/index.ts';
import { inHand, type Item } from '../sim/body.ts';
import { canStir, type Command, refusal } from '../sim/commands.ts';
import { fuelOf, fullOf, reachable, spent } from '../sim/flames.ts';
import { hirelingBody } from '../sim/hireling.ts';
import { flameOf, gutterOf } from '../sim/light.ts';
import type { GameState } from '../sim/state.ts';
import { button } from './party.ts';

/** The flame keys, in the order the readout lists them. P fills a lantern (pours), K hangs it on the hook or takes it off. */
export const FLAME_KEYS = ['KeyL', 'KeyR', 'KeyV', 'KeyH', 'KeyT', 'KeyG', 'KeyO', 'KeyP', 'KeyK'] as const;
export type FlameKey = (typeof FLAME_KEYS)[number];

/** The fight's keys and what each asks of the sim, in the order the foot lists them. */
export const FIGHT_KEYS = {
  KeyJ: { c: 'stab' },
  KeyI: { c: 'bind' },
  KeyU: { c: 'leave' },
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

/** The flame keys that would do something now, as the readout names them. */
export function keysNow(s: GameState): string[] {
  const out: string[] = [];
  for (const key of FLAME_KEYS) {
    const cmd = commandFor(s, key);
    if (typeof cmd !== 'string' && refusal(s, cmd) === null) out.push(say(labelOf(cmd)));
  }
  return out;
}

/**
 * The fight's keys the sim would take now, each with its label: J, I, U in that order, then (down but awake, with
 * somewhere to crawl to) the arrows, which have no key of their own here.
 */
export function fightKeysNow(s: GameState): { key: FightKey | null; label: string }[] {
  const out: { key: FightKey | null; label: string }[] = [];
  for (const key of Object.keys(FIGHT_KEYS) as FightKey[]) if (refusal(s, FIGHT_KEYS[key]) === null) out.push({ key, label: say(`hands.do.${FIGHT_KEYS[key].c}`) });
  if (canStir(s) && WAYS.some(([dx, dy]) => refusal(s, { c: 'crawl', dx, dy }) === null)) out.push({ key: null, label: say('hands.do.crawl') });
  return out;
}

/**
 * The hireling's own state and wounds, in words, or null with nothing to say: down (out cold, or bound and waiting),
 * come round; then each wound by its place and grade, a wound or worse still bleeding or bound said so. Never a number.
 */
export function woundsOf(s: GameState): string | null {
  const b = hirelingBody(s);
  const parts: string[] = [];
  if (b.down) parts.push(say(b.cold ? 'hands.you.cold' : b.boundAt >= 0 ? 'hands.you.bound' : 'hands.you.down'));
  else if (b.cameRound) parts.push(say('hands.you.round'));
  const list = b.wounds.map((w) => {
    const wound = say(`hands.wound.${w.grade}`, { place: say(`fight.place.${w.place}`) });
    return w.grade < GRADE.wound ? wound : say(w.bound ? 'hands.wound.bound' : 'hands.wound.bleeding', { wound });
  });
  if (list.length) parts.push(say('hands.wounds', { list: list.join('; ') }));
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

/** One place a thing is held: its name, what is there and how, and (a flame) how much is left. */
export interface Slot {
  name: string;
  what: string;
  life: { share: number; words: string; low: boolean } | null;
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

/** The readout's words: the hireling's wounds, the two hands and the hook, the spare light, and the flame keys that do something now. */
export function readout(s: GameState): { wounds: string | null; slots: Slot[]; spare: string; keys: string[] } {
  const b = hirelingBody(s);
  const slot = (name: string, it: Item | null): Slot => {
    if (!it) return { name: say(name), what: say('hands.empty'), life: null };
    const life = flameOf(it) ? lifeOf(it) : null;
    return { name: say(name), what: describe(it), life: life && { share: life.share, words: say(life.words), low: life.words !== 'hands.life.full' && life.share < 0.35 } };
  };
  const hooked = s.items.find((it) => it.at.on === 'hook' && it.at.body === b.id) ?? null;
  const fuel = fuelOf(s, b.id);
  const lanterns = s.items.filter((it) => it.kind === 'lantern' && (it.at.on === 'belt' || it.at.on === 'pack') && it.at.body === b.id).length;
  const counts: [string, number][] = [['torch', fuel.torches], ['candle', fuel.candles], ['lantern', lanterns], ['oil', fuel.flasks]];
  const list = counts.filter(([, n]) => n > 0).map(([k, n]) => say(`hands.count.${k}.${n === 1 ? 'one' : 'many'}`, { n }));
  return {
    wounds: woundsOf(s),
    slots: [slot('hands.left', inHand(s, b.id, 0)), slot('hands.right', inHand(s, b.id, 1)), slot('hands.hook', hooked)],
    spare: list.length ? say('hands.spare', { list: list.join(', ') }) : say('hands.spare.none'),
    keys: keysNow(s),
  };
}

/** Write the readout into its element on the page: the fight's keys as buttons (`press`) at the head of the keys. */
export function showHands(el: HTMLElement, s: GameState, press: (key: FightKey) => void): void {
  const r = readout(s);
  const span = (cls: string, text = '') => {
    const e = document.createElement('span');
    e.className = cls;
    e.textContent = text;
    return e;
  };
  const line = span('held');
  for (const sl of r.slots) {
    const e = span('slot');
    e.append(span('name', `${sl.name}: `), sl.what);
    if (sl.life) {
      const bar = span(sl.life.low ? 'bar low' : 'bar');
      const fill = span('fill');
      fill.style.width = `${Math.round(sl.life.share * 100)}%`;
      bar.append(fill);
      e.append(' ', bar, ` ${sl.life.words}`);
    }
    line.append(e);
  }
  line.append(span('slot', r.spare));
  const keys = span('keys');
  for (const k of fightKeysNow(s)) keys.append(k.key ? button(k.label, false, () => press(k.key!)) : span('crawl', k.label), '   ');
  keys.append(r.keys.join('   '));
  el.replaceChildren(...(r.wounds ? [span('wounds', r.wounds)] : []), line, keys);
}
