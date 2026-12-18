// The hands readout (M0's stand-in for the hands strip, SPEC 12.2, until item 12) and the flame keys (SPEC 12.6). The
// readout is a quiet line at the foot of the page: each hand and the hook, what is there and how its flame is held,
// how much is left of it (a short bar and words, never a count of turns), the spare light carried, and the keys that
// do something now. A flame key picks what it acts on: R and V the main flame in hand, G and O the lesser (the one
// you would leave behind or put out), H, T, P, and K the lantern in hand or on the hook. The fight's keys (SPEC 10.5):
// J strikes with the knife, I binds, each a button at the head of the keys when the sim would take it; down but awake,
// the arrows crawl. No key goes up (the user's call): on either tile of the mouth a step out of the level does, the
// first push telling the player so and a second, fresh one going (`createWayUp`), and the keys line says which way.
// The keys that let a turn pass are listed by the clock. What a strike or a binding acts on is the sim's pick (sim/fight.ts
// `stabTarget`, `bindTarget`). Over the readout, the hireling's own state and wounds in words, when they have any.

import { GRADE } from '../content/body.ts';
import type { Hood, Wick } from '../content/flames.ts';
import { say } from '../content/text/index.ts';
import { inHand, type Item, type Wound } from '../sim/body.ts';
import { canStir, type Command, refusal } from '../sim/commands.ts';
import { atMouth, leaving } from '../sim/end.ts';
import { fuelOf, fullOf, reachable, spent } from '../sim/flames.ts';
import { hirelingBody } from '../sim/hireling.ts';
import { flameOf, gutterOf } from '../sim/light.ts';
import type { GameState } from '../sim/state.ts';
import type { Told } from './messages.ts';
import { button, nameOf } from './party.ts';

/** The flame keys, in the order the readout lists them. P fills a lantern (pours), K hangs it on the hook or takes it off. */
export const FLAME_KEYS = ['KeyL', 'KeyR', 'KeyV', 'KeyH', 'KeyT', 'KeyG', 'KeyO', 'KeyP', 'KeyK'] as const;
export type FlameKey = (typeof FLAME_KEYS)[number];

/** The fight's keys and what each asks of the sim, in the order the foot lists them. */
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
 * The fight's keys the sim would take now, each with its label: J, I in that order; then, on a tile of the mouth, the
 * way up, walking or crawling; then (down but awake, with somewhere to crawl to) the arrows. Those have no key of their
 * own.
 */
export function fightKeysNow(s: GameState): { key: FightKey | null; label: string }[] {
  const out: { key: FightKey | null; label: string }[] = [];
  for (const key of Object.keys(FIGHT_KEYS) as FightKey[]) if (refusal(s, FIGHT_KEYS[key]) === null) out.push({ key, label: say(`hands.do.${FIGHT_KEYS[key].c}`) });
  if (refusal(s, { c: 'leave' }) === null) out.push({ key: null, label: say(canStir(s) ? 'hands.do.out.crawl' : 'hands.do.out') });
  if (canStir(s) && WAYS.some(([dx, dy]) => refusal(s, { c: 'crawl', dx, dy }) === null)) out.push({ key: null, label: say('hands.do.crawl') });
  return out;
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

/**
 * The keys that let a turn pass, as the foot lists them, by the clock: in turns, Space or `.`; running or held, `.`,
 * and Space to hold the clock or let it go on. The wait only when it would be taken (down but awake, it lets the turn
 * pass); nothing once the expedition has ended.
 */
export function waitKeysNow(s: GameState, clock: 'turns' | 'running' | 'held'): string[] {
  if (s.end) return [];
  const out: string[] = [];
  if (refusal(s, { c: 'wait' }) === null || canStir(s)) out.push(say(clock === 'turns' ? 'hands.do.wait.turns' : 'hands.do.wait'));
  if (clock !== 'turns') out.push(say(clock === 'running' ? 'hands.do.hold' : 'hands.do.go'));
  return out;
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

/** Write the readout into its element on the page: the fight's keys as buttons (`press`) at the head of the keys, then the wait's by the clock. */
export function showHands(el: HTMLElement, s: GameState, press: (key: FightKey) => void, clock: 'turns' | 'running' | 'held'): void {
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
  for (const k of fightKeysNow(s)) keys.append(k.key ? button(k.label, () => press(k.key!)) : span('crawl', k.label), '   ');
  keys.append([...waitKeysNow(s, clock), ...r.keys].join('   '));
  el.replaceChildren(...(r.wounds ? [span('wounds', r.wounds)] : []), line, keys);
}
