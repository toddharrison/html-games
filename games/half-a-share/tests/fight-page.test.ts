// Fights and the draw on the page (M0 items 10 and 11's page, SPEC 9.7, 10.5 "seen and told", 4.3): which creatures
// are drawn and what of the wick's work and a moth's ember, only where the hireling sees and the field has the light;
// what the log tells for each event, the slots filled, and which drop running to turns; the fight's keys' buttons,
// shown only when the sim would take them; the old foot's words for wounds and the party, now captions (item 12); the
// ending screen. States are built by
// hand: creatures with `addCreature`, wounds with `hurt`, a moth's glow and the cast's record set directly (the light
// each gives the field is the sim's own: sim/creatures.ts `creatureLights`, sim/cast.ts `castLights`).

import { describe, expect, it } from 'vitest';
import { KINDS } from '../src/content/deep.ts';
import { CAST_LOOK, SEE } from '../src/content/light.ts';
import { say, TEXT } from '../src/content/text/index.ts';
import { flamesAt, inDrawOrder, shownBodies } from '../src/render/bodies.ts';
import { castLayerLights, castMarks } from '../src/render/cast.ts';
import { addItem, type Body, hurt, inHand } from '../src/sim/body.ts';
import { castLights } from '../src/sim/cast.ts';
import { applyCommand, canStir, type Command, hirelingBusy, refusal } from '../src/sim/commands.ts';
import { addCreature, creatureLights, creatureOf } from '../src/sim/creatures.ts';
import { walkable } from '../src/sim/deep/level.ts';
import { fieldOf, seen, sightOf } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { Event, GameState, Recorded } from '../src/sim/state.ts';
import { hashState, run, step } from '../src/sim/step.ts';
import { endingOf, waysOn } from '../src/ui/ending.ts';
import { captionsOf, createWayUp, FIGHT_KEYS, FLAME_KEYS, outLine, wayOut, woundsOf } from '../src/ui/hands.ts';
import { type ClockNow, keysShown } from '../src/ui/keys.ts';
import { endsAWait, type Told, toldOf } from '../src/ui/messages.ts';
import { bubblesOf, faceWordsOf } from '../src/ui/party.ts';

/** Each face's caption as the old foot line said it: the name, then the words. */
const footOf = (s: GameState) => faceWordsOf(s).map((w) => `${w.name} ${w.words}`);

const all = () => true;
const none = () => false;

/** Seed 42 with no creatures but those put in by hand, the party held where it stands and giving no order of its own. */
function start(seed = '42'): GameState {
  const s = newGame({ seed, creatures: false });
  s.party.stage = 'start';
  s.party.halt = 100000;
  return s;
}

/** Put a body on a tile, standing there since before this turn. */
function put(b: Body, x: number, y: number): void {
  Object.assign(b, { x, y, px: x, py: y, moved: -1, stride: 1 });
}

/** The walkable tiles, by a test of the field and the hireling's sight. */
function tiles(s: GameState, want: (i: number, field: ReturnType<typeof fieldOf>, sight: Uint8Array) => boolean): { x: number; y: number }[] {
  const l = s.level;
  const field = fieldOf(s);
  const sight = sightOf(s, s.hireling.body);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < l.kind.length; i++) if (KINDS[l.kind[i]!]!.walk && want(i, field, sight)) out.push({ x: i % l.w, y: Math.floor(i / l.w) });
  return out;
}

/** A tile next to the hireling that they see. */
function beside(s: GameState): { x: number; y: number } {
  const me = s.bodies[0]!;
  return tiles(s, (i, f, v) => seen(f, v, i) && Math.max(Math.abs((i % s.level.w) - me.x), Math.abs(Math.floor(i / s.level.w) - me.y)) === 1)[0]!;
}

const ids = (s: GameState) => shownBodies(s, fieldOf(s), sightOf(s, 0), 1).map((b) => b.id);
const text = (l: Told) => (typeof l === 'string' ? say(l) : say(l.key, l.slots));
const torchOf = (s: GameState) => inHand(s, 0, 0)!;

const TURNS: ClockNow = { mode: 'turns', held: false, pace: 1 };
/** The fight's buttons by the figure (J, I, the way up) by label, and, down but awake, the crawl's words under it. */
const fightKeysNow = (s: GameState) => [
  ...keysShown(s, TURNS).filter((k) => k.at === 'figure' && k.code !== 'Period' && k.code !== 'Escape').map((k) => k.label),
  ...(captionsOf(s).crawl ? [captionsOf(s).crawl!] : []),
];
/** The flame keys' buttons by label. */
const keysNow = (s: GameState) => keysShown(s, TURNS).filter((k) => (FLAME_KEYS as readonly string[]).includes(k.code)).map((k) => k.label);
/** The buttons that let a turn pass, by the clock: the wait by the figure, Space's hold and go on by the clock. */
const waitKeysNow = (s: GameState, clock: 'turns' | 'running' | 'held') =>
  keysShown(s, { mode: clock === 'turns' ? 'turns' : 'running', held: clock === 'held', pace: 1 }).filter((k) => k.code === 'Period' || k.code === 'Space').map((k) => k.label);

describe('which creatures are drawn', () => {
  it('a creature lit and in sight is drawn; one in the dark, or lit behind rock, is not', () => {
    const s = start();
    const near = beside(s);
    const dark = tiles(s, (i, f) => f.total[i]! === 0);
    const seenTapper = addCreature(s, 'tapper', near.x, near.y);
    const darkTapper = addCreature(s, 'tapper', dark[0]!.x, dark[0]!.y);
    // Hurt as well: its wounds go with it.
    hurt(s, darkTapper, 'legs', 2);
    expect(ids(s)).toContain(seenTapper.id);
    expect(ids(s)).not.toContain(darkTapper.id);
    // A torch set down far off lights a tile the hireling has no line to.
    const far = tiles(s, () => true).reduce((a, b) => (b.x > a.x ? b : a));
    const before = fieldOf(s);
    addItem(s, 'torch', { on: 'floor', x: far.x, y: far.y }, false, true);
    const hidden = tiles(s, (i, f, v) => f.total[i]! >= SEE && before.total[i]! < SEE && v[i] === 0);
    expect(hidden.length).toBeGreaterThan(0);
    const moth = addCreature(s, 'moth', hidden[0]!.x, hidden[0]!.y);
    expect(ids(s)).not.toContain(moth.id);
  });

  it('one of the party gone up is not drawn, even beside the hireling in the light', () => {
    const s = start();
    const near = beside(s);
    put(s.bodies[1]!, near.x, near.y);
    expect(ids(s)).toContain(1);
    s.party.members[0]!.up = true;
    expect(ids(s)).not.toContain(1);
  });

  it('whatever lies on the floor is drawn under everyone on their feet and every moth on the wing, whatever the ids', () => {
    const s = start();
    const near = beside(s);
    const tap = addCreature(s, 'tapper', near.x, near.y);
    const moth = addCreature(s, 'moth', near.x, near.y);
    const fallen = addCreature(s, 'moth', near.x, near.y);
    Object.assign(tap, { dead: true, down: true });
    fallen.down = true;
    s.bodies[2]!.down = true;
    const order = inDrawOrder([s.bodies[0]!, s.bodies[1]!, s.bodies[2]!, tap, moth, fallen]).map((b) => b.id);
    // The fallen first, in the order given (Bram, the tapper, the moth down); then the standing, in theirs.
    expect(order).toEqual([2, tap.id, fallen.id, 0, 1, moth.id]);
  });

  it("a fed moth's ember is drawn only where the field has its light: in the dark, its own light shows it", () => {
    const s = start();
    const near = beside(s);
    const lit = addCreature(s, 'moth', near.x, near.y);
    const marks = () => castMarks(s, shownBodies(s, fieldOf(s), sightOf(s, 0), 1), flamesAt(s, 1, 0, true), [], 1, 0, true);
    // Seen, and fed too little to give the field any light: no ember.
    creatureOf(s, lit.id)!.glow = 1;
    expect(creatureLights(s)).toEqual([]);
    expect(ids(s)).toContain(lit.id);
    expect(marks().embers).toEqual([]);
    creatureOf(s, lit.id)!.glow = 60;
    expect(marks().embers.map((e) => [e.body, e.k])).toEqual([[lit.id, 0.6]]);
    // In the dark, in the hireling's line of sight: with no light of its own, neither it nor an ember; with it, both.
    const dark = tiles(s, (i, f, v) => v[i] === 1 && f.total[i]! === 0);
    expect(dark.length).toBeGreaterThan(0);
    const away = addCreature(s, 'moth', dark[0]!.x, dark[0]!.y);
    creatureOf(s, away.id)!.glow = 1;
    expect(ids(s)).not.toContain(away.id);
    expect(marks().embers.map((e) => e.body)).toEqual([lit.id]);
    creatureOf(s, away.id)!.glow = 60;
    expect(fieldOf(s).total[away.y * s.level.w + away.x]).toBeGreaterThanOrEqual(SEE);
    expect(ids(s)).toContain(away.id);
    expect(marks().embers.map((e) => e.body)).toEqual([lit.id, away.id]);
    // The layer is given the same lights, as soft glows.
    expect(castLayerLights(s).map((l) => [l.x, l.y, l.power, l.radius, l.soft])).toEqual(creatureLights(s).map((l) => [l.x + 0.5, l.y + 0.5, l.power, l.radius, true]));
  });

  it('the thread while she draws and is seen; the streak in the turn after the spill, the ring while the pale stands', () => {
    const s = start();
    const near = beside(s);
    const ivaine = s.bodies[3]!;
    put(ivaine, near.x, near.y);
    const far = tiles(s, (i, f, v) => seen(f, v, i)).reduce((a, b) => (Math.abs(b.x - near.x) > Math.abs(a.x - near.x) ? b : a));
    const tap = addCreature(s, 'tapper', far.x, far.y);
    const torch = torchOf(s);
    const marks = () => castMarks(s, shownBodies(s, fieldOf(s), sightOf(s, 0), 1), flamesAt(s, 1, 0, true), [], 1, 0, true);
    expect(marks()).toEqual({ threads: [], streak: null, ring: null, embers: [] });
    s.cast.drawing = { by: ivaine.id, spell: 'spill', items: [torch.id], target: tap.id, at: s.turn, power: 6 };
    expect(marks().threads).toHaveLength(1);
    // Out of sight, no thread.
    const dark = tiles(s, (i, f) => f.total[i]! === 0)[0]!;
    put(ivaine, dark.x, dark.y);
    expect(marks().threads).toEqual([]);
    put(ivaine, near.x, near.y);
    s.cast.drawing = null;
    // A spill thrown in the turn just played: its light is in the field, and the streak is drawn; a turn on, neither.
    s.cast.spill = { by: ivaine.id, target: tap.id, x0: near.x, y0: near.y, x1: tap.x, y1: tap.y, turn: s.turn - 1 };
    expect(castLights(s).length).toBeGreaterThan(0);
    expect(marks().streak).toMatchObject({ to: { x: tap.x + 0.5, y: tap.y + 0.5 } });
    s.turn += 1;
    expect(castLights(s)).toEqual([]);
    expect(marks().streak).toBeNull();
    // A pale standing: its light, and the ring; gone when it ends.
    s.cast.pale = { by: ivaine.id, x: near.x, y: near.y, until: s.turn + 3, power: 4 };
    expect(marks().ring).toMatchObject({ x: near.x + 0.5, y: near.y + 0.5 });
    expect(castLayerLights(s)).toEqual([expect.objectContaining({ x: near.x + 0.5, y: near.y + 0.5, halo: 0, color: CAST_LOOK.pale.color })]);
    s.turn += 3;
    expect(castLights(s)).toEqual([]);
    expect(marks().ring).toBeNull();
  });
});

describe('what the log tells', () => {
  /** A state with a tapper and a moth; Aldith and the tapper somewhere the hireling can't see. */
  function scene() {
    const s = start();
    const dark = tiles(s, (i, f) => f.total[i]! === 0)[0]!;
    const tap = addCreature(s, 'tapper', dark.x, dark.y);
    const moth = addCreature(s, 'moth', dark.x, dark.y);
    put(s.bodies[1]!, dark.x, dark.y);
    return { s, tap, moth };
  }
  const one = (s: GameState, e: Event, seen = none) => toldOf(s, [e], seen);

  it('a blow: who struck whom and where; told when the hireling is in it or sees it, never dropping running by itself', () => {
    const { s, tap } = scene();
    const mine = one(s, { kind: 'struck', body: tap.id, target: 0, place: 'leftArm', grade: 2, why: 'fight.struck.2.you' });
    expect(mine.lines.map(text)).toEqual(['You are wounded in the left arm by a tapper. It bleeds.']);
    expect(mine.drop).toEqual([]);
    const theirs: Event = { kind: 'struck', body: tap.id, target: 1, place: 'leftLeg', grade: 2, why: 'fight.struck.2.them' };
    expect(one(s, theirs).lines).toEqual([]);
    expect(one(s, theirs, all).lines.map(text)).toEqual(['A blow from a tapper lands on Aldith Corrow: the left leg, a wound.']);
    expect(one(s, { kind: 'missed', body: 0, target: tap.id, why: 'fight.missed.yours' }).lines.map(text)).toEqual(['Your knife misses a tapper.']);
    expect(one(s, { kind: 'missed', body: tap.id, target: 2, turned: 'shield', why: 'fight.shield.them' }, all).lines.map(text)).toEqual([
      'A blow from a tapper meant for Bram Tolley lands on a shield.',
    ]);
    const dropped = one(s, { kind: 'dropped', body: 0, item: torchOf(s).id, why: 'fight.dropped.you' });
    expect(dropped.lines.map(text)).toEqual(['Your hand lets go of what it held: torch.']);
  });

  it('anyone falling drops running to turns; one of the party is heard going down, coming round, or dying wherever they are', () => {
    const { s, tap, moth } = scene();
    const down = one(s, { kind: 'down', body: 1, cold: false, why: 'fight.down.them' });
    expect(down).toEqual({ lines: [{ key: 'fight.down.them', slots: { name: 'Aldith Corrow' } }], drop: ['fall'] });
    expect(one(s, { kind: 'down', body: 0, cold: true, why: 'fight.down.cold.you' }).drop).toEqual(['fall']);
    // A creature falling is told only when seen, and is no fall to stop for.
    expect(one(s, { kind: 'down', body: tap.id, cold: false, why: 'fight.down.them' }).lines).toEqual([]);
    expect(one(s, { kind: 'down', body: moth.id, cold: false, why: 'fight.down.them' }, all)).toEqual({
      lines: [{ key: 'fight.down.them', slots: { name: 'a snuff-moth' } }],
      drop: [],
    });
    const died = one(s, { kind: 'died', body: 1, by: tap.id, place: 'body', why: 'fight.died.them' });
    expect(died.lines.map(text)).toEqual(['That is the end of Aldith Corrow.']);
    expect(died.drop).toEqual(['fall']);
    const round = one(s, { kind: 'cameRound', body: 1, why: 'fight.round.them' });
    expect(round.lines.map(text)).toEqual(['Aldith Corrow comes round, and gets up slowly.']);
    expect(round.drop).toEqual([]);
    expect(one(s, { kind: 'died', body: tap.id, by: 0, place: 'body', why: 'fight.died.them' }).lines).toEqual([]);
  });

  it('binding and bound, by whom and where', () => {
    const { s } = scene();
    const binding: Event = { kind: 'binding', body: 2, target: 1, place: 'body', why: 'fight.binding.them' };
    expect(one(s, binding).lines).toEqual([]);
    expect(one(s, binding, all).lines.map(text)).toEqual(['Bram Tolley kneels to bind Aldith Corrow.']);
    expect(one(s, { kind: 'bound', body: 0, target: 0, place: 'leftLeg', why: 'fight.bound.self' }).lines.map(text)).toEqual(['Bound. No more blood from the left leg.']);
    expect(one(s, { kind: 'binding', body: 2, target: 0, place: 'body', why: 'fight.binding.you' }).lines.map(text)).toEqual([
      'Bram Tolley kneels by you and sets to binding the body.',
    ]);
  });

  it('a creature first seen drops running to turns; tapping is told with its name and nothing of where; feeding and fleeing when seen or on your flame', () => {
    const { s, tap, moth } = scene();
    expect(one(s, { kind: 'sighted', body: tap.id, why: 'creatures.x' })).toEqual({ lines: [{ key: 'creatures.x', slots: { name: 'a tapper' } }], drop: ['seen'] });
    const tapping = one(s, { kind: 'tapping', body: tap.id, why: 'creatures.y' });
    expect(tapping).toEqual({ lines: [{ key: 'creatures.y', slots: { name: 'a tapper' } }], drop: [] });
    const torch = torchOf(s);
    expect(one(s, { kind: 'feeding', body: moth.id, item: torch.id, why: 'creatures.z' })).toEqual({
      lines: [{ key: 'creatures.z', slots: { name: 'a snuff-moth', flame: 'torch' } }],
      drop: [],
    });
    const candle = addItem(s, 'candle', { on: 'floor', x: moth.x, y: moth.y }, false, true);
    expect(one(s, { kind: 'feeding', body: moth.id, item: candle.id, why: 'creatures.z' }).lines).toEqual([]);
    expect(one(s, { kind: 'feeding', body: moth.id, item: candle.id, why: 'creatures.z' }, all).lines).toHaveLength(1);
    expect(one(s, { kind: 'fled', body: tap.id, why: 'creatures.w' }).lines).toEqual([]);
    expect(one(s, { kind: 'fled', body: tap.id, why: 'creatures.w' }, all)).toEqual({ lines: [{ key: 'creatures.w', slots: { name: 'a tapper' } }], drop: [] });
  });

  it("the draw: who draws on whose flame, the spell by her word, its mark; told when it is the hireling's flame or seen", () => {
    const { s, tap } = scene();
    const torch = torchOf(s);
    const drawing = one(s, { kind: 'drawing', body: 3, spell: 'spill', items: [torch.id], why: 'draw.a' });
    expect(drawing).toEqual({ lines: [{ key: 'draw.a', slots: { name: 'Ivaine Sedge', spell: 'a spill', flame: 'torch' } }], drop: [] });
    const cast = one(s, { kind: 'cast', body: 3, spell: 'pale', items: [torch.id], target: tap.id, why: 'draw.b' });
    expect(cast.lines).toEqual([{ key: 'draw.b', slots: { name: 'Ivaine Sedge', target: 'a tapper', spell: 'a pale', flame: 'torch' } }]);
    const candle = addItem(s, 'candle', { on: 'floor', x: tap.x, y: tap.y }, false, true);
    expect(one(s, { kind: 'drawing', body: 3, spell: 'spill', items: [candle.id], why: 'draw.a' }).lines).toEqual([]);
    expect(one(s, { kind: 'nothing', body: 3, why: 'draw.c' }).lines).toEqual([]);
    expect(one(s, { kind: 'nothing', body: 3, why: 'draw.c' }, all).lines).toEqual([{ key: 'draw.c', slots: { name: 'Ivaine Sedge' } }]);
  });

  it('the flame drawn out or eaten is told and drops running to turns', () => {
    const { s, moth } = scene();
    const torch = torchOf(s);
    for (const cause of ['drawn', 'eaten'] as const) {
      const told = one(s, { kind: 'out', item: torch.id, body: 0, cause, why: `flames.out.${cause}.torch` });
      expect(told).toEqual({ lines: [`flames.out.${cause}.torch`], drop: ['out'] });
      expect(say(`flames.out.${cause}.torch`)).toBeTruthy();
    }
    void moth;
  });

  it('the events a real blow and a real fall make are all told, with every slot filled', () => {
    const s = start();
    const near = beside(s);
    const tap = addCreature(s, 'tapper', near.x, near.y);
    s.events = [];
    hurt(s, s.bodies[0]!, 'leftArm', 2, tap.id);
    hurt(s, s.bodies[0]!, 'body', 3, tap.id);
    const told = toldOf(s, s.events, all);
    for (const l of told.lines.map(text)) expect(l).not.toMatch(/\{/);
    expect(told.lines.map(text)).toEqual(['Your hand lets go of what it held: torch.', 'You are down. The floor is nearer than it was, and less use.']);
    expect(told.drop).toEqual(['fall']);
  });
});

describe('the fight keys', () => {
  /** Every key listed would be taken now. */
  const listedAreTaken = (s: GameState) => {
    for (const k of keysShown(s, TURNS)) if (k.code in FIGHT_KEYS) expect(refusal(s, FIGHT_KEYS[k.code as keyof typeof FIGHT_KEYS])).toBeNull();
  };
  const labels = fightKeysNow;

  /** The knife from the belt or pack into the free right hand. */
  function knife(s: GameState): void {
    const k = s.items.find((it) => it.kind === 'knife' && it.at.on !== 'hand')!;
    expect(applyCommand(s, { c: 'draw', item: k.id })).toBe(true);
    for (let n = 0; n < 20 && hirelingBusy(s); n++) step(s);
  }

  it('J strikes, I binds, and no key goes up; each label starts with its key', () => {
    expect(FIGHT_KEYS).toEqual({ KeyJ: { c: 'stab' }, KeyI: { c: 'bind' } });
    expect(['hands.do.stab', 'hands.do.bind'].map((k) => say(k))).toEqual(['J strike', 'I bind']);
    // Nothing on the page names a U key or offers one: no line of the text says it.
    for (const [key, line] of Object.entries(TEXT)) expect(/(^|[^\p{L}])U\b/u.test(line), key).toBe(false);
  });

  it('at the start none is listed, and each is refused with the sim\'s reason', () => {
    const s = start();
    expect(fightKeysNow(s)).toEqual([]);
    expect(refusal(s, FIGHT_KEYS.KeyJ)).toBe('fight.refuse.noKnife');
    expect(refusal(s, FIGHT_KEYS.KeyI)).toBe('fight.refuse.noWound');
    expect(refusal(s, { c: 'leave' })).toBe('fight.refuse.notMouth');
    for (const k of ['fight.refuse.noKnife', 'fight.refuse.noWound', 'fight.refuse.notMouth']) expect(say(k)).toBeTruthy();
  });

  it('a knife in hand and a creature in reach: J is listed and strikes; with nothing in reach it says so', () => {
    const s = start();
    knife(s);
    expect(refusal(s, FIGHT_KEYS.KeyJ)).toBe('fight.refuse.noOne');
    expect(labels(s)).toEqual([]);
    const near = beside(s);
    const tap = addCreature(s, 'tapper', near.x, near.y);
    expect(labels(s)).toEqual(['J strike']);
    listedAreTaken(s);
    s.events = [];
    expect(applyCommand(s, FIGHT_KEYS.KeyJ)).toBe(true);
    expect(s.events.find((e) => e.kind === 'struck' || e.kind === 'missed')).toMatchObject({ body: 0, target: tap.id });
  });

  it('a wound to bind: I is listed and binds; on the mouth, the way up is said after it, and gone once ended', () => {
    const s = start();
    hurt(s, s.bodies[0]!, 'leftLeg', 2);
    expect(labels(s)).toEqual(['I bind']);
    listedAreTaken(s);
    const me = s.bodies[0]!;
    put(me, s.level.mouth.x, s.level.mouth.y);
    expect(labels(s)).toEqual(['I bind', '← or A go up']);
    listedAreTaken(s);
    expect(applyCommand(s, { c: 'leave' })).toBe(true);
    expect(s.end).not.toBeNull();
    expect(fightKeysNow(s)).toEqual([]);
  });

  it('down but awake: bind and crawl, and no flame key; out cold, nothing', () => {
    const s = start();
    hurt(s, s.bodies[0]!, 'body', 3);
    expect(s.bodies[0]!.down).toBe(true);
    expect(labels(s)).toEqual(['I bind', 'arrows crawl']);
    listedAreTaken(s);
    expect(keysNow(s)).toEqual([]);
    expect(refusal(s, { c: 'step', dx: 1, dy: 0 })).toBe('flames.refuse.down');
    const t = start();
    hurt(t, t.bodies[0]!, 'head', 3);
    expect(t.bodies[0]!.cold).toBe(true);
    expect(fightKeysNow(t)).toEqual([]);
  });
});

describe('the foot', () => {
  it("the hireling's wounds in words, a wound bleeding or bound said so; down, out cold, come round; never a number", () => {
    const s = start();
    const me = s.bodies[0]!;
    expect(woundsOf(s)).toBeNull();
    hurt(s, me, 'leftArm', 1);
    expect(woundsOf(s)).toBe('Hurt: a graze to the left arm.');
    hurt(s, me, 'rightLeg', 2);
    expect(woundsOf(s)).toBe('Hurt: a wound to the right leg, bleeding; a graze to the left arm.');
    me.wounds[1]!.bound = true;
    expect(woundsOf(s)).toBe('Hurt: a wound to the right leg, bound; a graze to the left arm.');
    hurt(s, me, 'body', 3);
    expect(woundsOf(s)).toBe('You are down. Hurt: a grave wound to the body, bleeding; a wound to the right leg, bound; a graze to the left arm.');
    me.wounds[2]!.bound = true;
    me.boundAt = s.turn;
    expect(woundsOf(s)).toMatch(/^You are down, bound, waiting to come round\. /);
    me.cold = true;
    expect(woundsOf(s)).toMatch(/^You are out cold\. /);
    Object.assign(me, { down: false, cold: false, cameRound: true });
    expect(woundsOf(s)).toMatch(/^You have come round, slowly\. /);
    // Dead, said so, and nothing of being down.
    Object.assign(me, { down: true, dead: true });
    expect(woundsOf(s)).toMatch(/^You are dead\. Hurt: /);
    expect(woundsOf(s)).not.toMatch(/\d/);
  });

  it('two wounds alike in one place are said once, counted; a long list worst first, like with like', () => {
    const s = start();
    const me = s.bodies[0]!;
    hurt(s, me, 'leftArm', 1);
    hurt(s, me, 'leftArm', 1);
    expect(woundsOf(s)).toBe('Hurt: two grazes to the left arm.');
    // The 51-end-dead foot, as it was: nine wounds, said in the order given.
    const t = start();
    const b = t.bodies[0]!;
    for (const [place, grade] of [['body', 2], ['rightLeg', 2], ['leftLeg', 2], ['leftArm', 2], ['rightLeg', 1], ['leftLeg', 1], ['leftLeg', 1], ['body', 3], ['body', 1]] as const) hurt(t, b, place, grade);
    expect(woundsOf(t)).toBe(
      'You are down. Hurt: a grave wound to the body, bleeding; wounds to the body, the left arm and each leg, bleeding; a graze to the body, two grazes to the left leg and a graze to the right leg.',
    );
    // Bound and bleeding are told apart; both arms alike are "each arm".
    const u = start();
    const c = u.bodies[0]!;
    hurt(u, c, 'leftArm', 2);
    hurt(u, c, 'rightArm', 2);
    hurt(u, c, 'head', 2);
    c.wounds[2]!.bound = true;
    hurt(u, c, 'rightArm', 1);
    hurt(u, c, 'leftArm', 1);
    expect(woundsOf(u)).toBe('You are down. Hurt: a wound to each arm, bleeding; a wound to the head, bound; a graze to each arm.');
    expect(woundsOf(t)).not.toMatch(/\d/);
  });

  it('the wait key is listed whenever a wait would be taken: Space or . in turns, . running, with Space to hold', () => {
    const s = start();
    expect(waitKeysNow(s, 'turns')).toEqual(['Space or . wait']);
    expect(waitKeysNow(s, 'running')).toEqual(['. wait', 'Space hold']);
    expect(waitKeysNow(s, 'held')).toEqual(['. wait', 'Space go on']);
    expect(refusal(s, { c: 'wait' })).toBeNull();
    // Busy with an action: no wait now.
    expect(applyCommand(s, { c: 'putOut', item: torchOf(s).id })).toBe(true);
    expect(hirelingBusy(s)).toBe(true);
    expect(waitKeysNow(s, 'turns')).toEqual([]);
    expect(waitKeysNow(s, 'running')).toEqual(['Space hold']);
    // Down but awake, a turn can be let pass; out cold, the turns pass by themselves.
    const t = start();
    hurt(t, t.bodies[0]!, 'body', 3);
    expect(waitKeysNow(t, 'turns')).toEqual(['Space or . wait']);
    t.bodies[0]!.cold = true;
    expect(waitKeysNow(t, 'turns')).toEqual([]);
    // Ended: nothing.
    const u = start();
    put(u.bodies[0]!, u.level.mouth.x, u.level.mouth.y);
    expect(applyCommand(u, { c: 'leave' })).toBe(true);
    expect(waitKeysNow(u, 'turns')).toEqual([]);
    expect(waitKeysNow(u, 'running')).toEqual([]);
  });

  it('a held wait key stops by itself where a walk would: an order given or settled, a creature seen, a wound, a flame of theirs guttering or going out', () => {
    const s = start();
    const me = s.hireling.body;
    const stops: Event[] = [
      { kind: 'said', body: 1, why: 'party.say.crystal', order: 'wait' },
      { kind: 'said', body: 1, why: 'party.reply.slow.1', reply: 'slow' },
      { kind: 'sighted', body: 9, why: 'creatures.sighted.moth' },
      { kind: 'hurt', body: me },
      { kind: 'gutter', item: torchOf(s).id, body: me, why: 'flames.gutter.torch' },
      { kind: 'out', item: torchOf(s).id, body: me, cause: 'spent', why: 'flames.out.spent.torch' },
    ];
    for (const e of stops) expect(endsAWait(s, e)).toBe(true);
    const goOn: Event[] = [
      { kind: 'said', body: 1, why: 'party.say.crystal' },
      { kind: 'hurt', body: 2 },
      { kind: 'gutter', item: torchOf(s).id, body: 2, why: 'flames.gutter.torch' },
      { kind: 'stopped', body: 2 },
    ];
    for (const e of goOn) expect(endsAWait(s, e)).toBe(false);
  });

  it("each of the party's state when it is the news: down, out cold, bound, up again, dead, gone up", () => {
    const s = start();
    const [a, b, v] = [s.bodies[1]!, s.bodies[2]!, s.bodies[3]!];
    for (const m of s.party.members) m.opinion = 90;
    Object.assign(a, { down: true, cold: true });
    Object.assign(b, { down: true, boundAt: 3 });
    v.cameRound = true;
    expect(footOf(s)).toEqual(['Aldith Corrow is down, out cold', 'Bram Tolley is down, bound', 'Ivaine Sedge is up again, slowly, and thinks well of you']);
    b.boundAt = -1;
    expect(footOf(s)[1]).toBe('Bram Tolley is down');
    a.dead = true;
    s.party.members[2]!.up = true;
    expect(footOf(s)).toEqual(['Aldith Corrow is dead', 'Bram Tolley is down', 'Ivaine Sedge has gone up']);
    for (const l of footOf(s)) expect(l).not.toMatch(/\d/);
  });
});

describe('the way up: walking out through the mouth', () => {
  /** The mouth's tiles on a seed, read from the level: the open tiles of the hillside's edge column (one or two). */
  function mouthTiles(s: GameState): { x: number; y: number }[] {
    const l = s.level;
    const out: { x: number; y: number }[] = [];
    for (let y = 0; y < l.h; y++) if (walkable(l, y * l.w + l.mouth.x)) out.push({ x: l.mouth.x, y });
    return out;
  }
  const SEEDS = ['42', '1', '7', '21', '51', '76'];
  /** The way out: the straight step off the level from the mouth (west: the foot's ← names it). */
  const OUT = { dx: -1, dy: 0 };
  /** Push the way out once, freshly; what the page would do with it. */
  const push = (s: GameState, up: ReturnType<typeof createWayUp>) => up.press(s, OUT.dx, OUT.dy);
  const labels = fightKeysNow;

  it("every seed's mouth is one tile or two, the named point among them, and the way out of each is west", () => {
    for (const seed of SEEDS) {
      const s = start(seed);
      const at = mouthTiles(s);
      expect(at.length, seed).toBeGreaterThanOrEqual(1);
      expect(at.length, seed).toBeLessThanOrEqual(2);
      expect(at, seed).toContainEqual(s.level.mouth);
      for (const m of at) {
        put(s.bodies[0]!, m.x, m.y);
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1]] as const) expect(wayOut(s, dx, dy), `${seed} ${m.y} ${dx},${dy}`).toBe(dx === -1 && dy === 0);
      }
    }
  });

  it('from either tile of the mouth, on every seed: the first push only tells, changing nothing; the second goes up', () => {
    for (const seed of SEEDS) {
      for (const m of mouthTiles(start(seed))) {
        const s = start(seed);
        put(s.bodies[0]!, m.x, m.y);
        expect(labels(s), `${seed} ${m.y}`).toEqual(['← or A go up']);
        const up = createWayUp();
        const before = hashState(s);
        const events = s.events.length;
        const first = push(s, up);
        expect(first, `${seed} ${m.y}`).toEqual({ tell: outLine(s) });
        expect(hashState(s)).toBe(before);
        expect(s.events.length).toBe(events);
        expect(s.end).toBeNull();
        const second = push(s, up);
        expect(second).toEqual({ send: { c: 'leave' } });
        expect(applyCommand(s, (second as { send: Command }).send)).toBe(true);
        expect(s.end?.kind, `${seed} ${m.y}`).toBe('ran');
      }
    }
  });

  it('each of the three endings is judged at the step out as before, and the first push says which', () => {
    const l = start().level;
    const party = (s: GameState) => s.party.members.map((m) => s.bodies[m.body]!);
    const leave = (s: GameState) => {
      const up = createWayUp();
      const told = push(s, up) as { tell: Told };
      const sent = push(s, up) as { send: Command };
      expect(applyCommand(s, sent.send)).toBe(true);
      return { told: text(told.tell), kind: s.end!.kind };
    };
    for (const m of mouthTiles(start())) {
      // Home, all three within a few steps of the mouth: with the party.
      const home = start();
      home.party.stage = 'home';
      party(home).forEach((b, i) => put(b, l.mouth.x + 1 + i, l.mouth.y));
      put(home.bodies[0]!, m.x, m.y);
      expect(leave(home)).toEqual({ told: 'The mouth, and the party with you. One more step out and you are all up in the daylight.', kind: 'withParty' });
      // None of them alive below: alone.
      const alone = start();
      for (const b of party(alone)) b.dead = true;
      alone.party.members[1]!.up = true;
      put(alone.bodies[0]!, m.x, m.y);
      expect(leave(alone)).toEqual({ told: 'The mouth. One more step out and you are up in the daylight.', kind: 'alone' });
      // Any of them alive below: ran, and the first push names whom it leaves.
      const ran = start();
      for (const b of party(ran)) put(b, l.chamber.x, l.chamber.y);
      put(ran.bodies[0]!, m.x, m.y);
      expect(leave(ran)).toEqual({ told: 'The mouth. One more step out and you are up in the daylight, and Aldith Corrow, Bram Tolley and Ivaine Sedge are left below.', kind: 'ran' });
      const one = start();
      one.party.stage = 'home';
      party(one).forEach((b, i) => put(b, l.mouth.x + 1 + i, l.mouth.y));
      put(one.bodies[3]!, l.chamber.x, l.chamber.y);
      one.bodies[3]!.down = true;
      one.bodies[1]!.dead = true;
      put(one.bodies[0]!, m.x, m.y);
      expect(leave(one)).toEqual({ told: 'The mouth. One more step out and you are up in the daylight, and Ivaine Sedge is left below.', kind: 'ran' });
    }
  });

  it('nowhere but the mouth: no push out, no way up listed, and the sim refuses the leaving, changing nothing', () => {
    const s = start();
    const l = s.level;
    const up = createWayUp();
    const at = mouthTiles(s);
    for (let i = 0; i < l.kind.length; i++) {
      const x = i % l.w;
      const y = (i - x) / l.w;
      if (!walkable(l, i) || at.some((m) => m.x === x && m.y === y)) continue;
      put(s.bodies[0]!, x, y);
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) expect(up.press(s, dx, dy)).toBeNull();
      const before = hashState(s);
      expect(applyCommand(s, { c: 'leave' })).toBe(false);
      expect(refusal(s, { c: 'leave' })).toBe('fight.refuse.notMouth');
      expect(hashState(s)).toBe(before);
      expect(labels(s)).not.toContain('← or A go up');
    }
  });

  it('a key held on from before, a click, a follow, and a held wait never leave', () => {
    for (const m of mouthTiles(start())) {
      const s = start();
      const me = s.bodies[0]!;
      put(me, m.x + 3, m.y);
      // A walk by click to the mouth and beyond it: it gets there, and a click off the level is no order.
      expect(applyCommand(s, { c: 'goto', x: m.x, y: m.y })).toBe(true);
      for (let n = 0; n < 40; n++) step(s);
      expect([me.x, me.y]).toEqual([m.x, m.y]);
      expect(applyCommand(s, { c: 'goto', x: m.x - 1, y: m.y })).toBe(false);
      // The held key's steps (the page gives them as steps; only a fresh press comes to `createWayUp`): off the level, refused.
      for (let n = 0; n < 5; n++) expect(applyCommand(s, { c: 'step', ...OUT })).toBe(false);
      // A follow of one of them, and a held wait, a long while at the mouth.
      expect(applyCommand(s, { c: 'follow', body: 1 })).toBe(true);
      for (let n = 0; n < 30; n++) step(s);
      expect(applyCommand(s, { c: 'stop' })).toBe(true);
      put(me, m.x, m.y);
      for (let n = 0; n < 30; n++) {
        if (refusal(s, { c: 'wait' }) === null) applyCommand(s, { c: 'wait' });
        step(s);
      }
      expect(s.end).toBeNull();
    }
  });

  it('moving away, or anything else pressed, forgets the first push', () => {
    const m = start().level.mouth;
    const s = start();
    const me = s.bodies[0]!;
    put(me, m.x, m.y);
    const up = createWayUp();
    expect(push(s, up)).toHaveProperty('tell');
    // A step in and back: told again, not gone.
    expect(up.press(s, 1, 0)).toBeNull();
    expect(applyCommand(s, { c: 'step', dx: 1, dy: 0 })).toBe(true);
    for (let n = 0; n < 10 && hirelingBusy(s); n++) step(s);
    expect(applyCommand(s, { c: 'step', dx: -1, dy: 0 })).toBe(true);
    for (let n = 0; n < 10 && hirelingBusy(s); n++) step(s);
    expect([me.x, me.y]).toEqual([m.x, m.y]);
    expect(push(s, up)).toHaveProperty('tell');
    expect(push(s, up)).toHaveProperty('send');
    // Moved without a key between (pushed aside, or a walk): told again.
    const t = start();
    put(t.bodies[0]!, m.x, m.y);
    const up2 = createWayUp();
    expect(push(t, up2)).toHaveProperty('tell');
    t.bodies[0]!.moved = 5;
    expect(push(t, up2)).toHaveProperty('tell');
    // Another key pressed (the page's `forget`): told again.
    up2.forget();
    expect(push(t, up2)).toHaveProperty('tell');
    expect(push(t, up2)).toHaveProperty('send');
    // Turns passing alone (running, with the player reading the line) don't forget it.
    const r = start();
    put(r.bodies[0]!, m.x, m.y);
    const up3 = createWayUp();
    expect(push(r, up3)).toHaveProperty('tell');
    for (let n = 0; n < 5; n++) step(r);
    expect(push(r, up3)).toHaveProperty('send');
  });

  it('down but awake, the same two pushes crawl out, from either tile; out cold, nothing', () => {
    for (const seed of SEEDS.slice(0, 3)) {
      for (const m of mouthTiles(start(seed))) {
        const s = start(seed);
        put(s.bodies[0]!, m.x, m.y);
        hurt(s, s.bodies[0]!, 'body', 3);
        expect(canStir(s)).toBe(true);
        expect(labels(s)).toContain('← or A crawl up');
        const up = createWayUp();
        const before = hashState(s);
        expect(push(s, up)).toHaveProperty('tell');
        expect(hashState(s)).toBe(before);
        const sent = push(s, up) as { send: Command };
        expect(applyCommand(s, sent.send)).toBe(true);
        expect(s.end?.kind).toBe('ran');
        const c = start(seed);
        put(c.bodies[0]!, m.x, m.y);
        hurt(c, c.bodies[0]!, 'head', 3);
        expect(c.bodies[0]!.cold).toBe(true);
        expect(createWayUp().press(c, OUT.dx, OUT.dy)).toBeNull();
        expect(labels(c)).toEqual([]);
      }
    }
  });

  it('a replay of the same commands, the leaving the second push gave among them, gives the same hash', () => {
    const play = (): Recorded[] => {
      const s = start();
      const m = s.level.mouth;
      put(s.bodies[0]!, m.x + 2, m.y);
      const out: Recorded[] = [];
      const give = (cmd: Command) => {
        expect(applyCommand(s, cmd)).toBe(true);
        out.push({ at: s.turn, cmd });
      };
      give({ c: 'step', dx: -1, dy: 0 });
      for (let n = 0; n < 10 && hirelingBusy(s); n++) step(s);
      give({ c: 'step', dx: -1, dy: 0 });
      for (let n = 0; n < 10 && hirelingBusy(s); n++) step(s);
      const up = createWayUp();
      push(s, up);
      give((push(s, up) as { send: Command }).send);
      expect(s.end?.kind).toBe('ran');
      return out;
    };
    const cmds = play();
    const fresh = () => {
      const s = start();
      put(s.bodies[0]!, s.level.mouth.x + 2, s.level.mouth.y);
      return s;
    };
    const a = run(fresh(), cmds, 40);
    const b = run(fresh(), cmds, 40);
    expect(a.end?.kind).toBe('ran');
    expect(hashState(a)).toBe(hashState(b));
  });
});

describe('the ending screen', () => {
  const party = (s: GameState) => s.party.members.map((m) => s.bodies[m.body]!);

  it("once it has ended, nothing of the party's speech or answers shows, and no key", () => {
    const s = start();
    const a = s.bodies[1]!;
    s.party.order = { kind: 'closer', by: a.id, line: 'party.order.closer.0', given: s.turn, x: 0, y: 0, ready: -1, call: false, late: 0, lapsed: 0 };
    const heard = [{ body: a.id, why: 'party.order.closer.0', turn: s.turn, at: 0 }, { body: 2, why: 'party.say.lost', turn: s.turn, at: 0 }];
    expect(bubblesOf(s, heard, 0).length).toBeGreaterThan(0);
    put(s.bodies[0]!, s.level.mouth.x, s.level.mouth.y);
    expect(applyCommand(s, { c: 'leave' })).toBe(true);
    expect(s.end).not.toBeNull();
    expect(bubblesOf(s, heard, 0)).toEqual([]);
    expect(keysNow(s)).toEqual([]);
    expect(fightKeysNow(s)).toEqual([]);
  });

  it('up with the party: who came up, the hireling unhurt, how long; the two ways on', () => {
    const s = start();
    s.turn = 900;
    s.party.stage = 'home';
    const l = s.level;
    party(s).forEach((b, i) => put(b, l.mouth.x + 1 + i, l.mouth.y));
    put(s.bodies[0]!, l.mouth.x, l.mouth.y);
    expect(applyCommand(s, { c: 'leave' })).toBe(true);
    const e = endingOf(s);
    expect(e.title).toBe('Up with the party');
    expect(e.line).toBe(say('fight.end.withParty'));
    expect(e.lines).toEqual([
      'You came up without a mark on you.',
      'Aldith Corrow came up with you.',
      'Bram Tolley came up with you.',
      'Ivaine Sedge came up with you.',
      'About 30 minutes in the Deep.',
    ]);
    const ways = waysOn(s);
    expect(ways.map((w) => w.label)).toEqual(['Another hireling', 'The same again']);
    expect(ways[0]!.seed).toMatch(/^\d{6}$/);
    expect(ways[1]!.seed).toBe('42');
  });

  it('up alone: the hireling hurt, and each of the party dead, where and of what', () => {
    const s = start();
    const tap = addCreature(s, 'tapper', s.level.chamber.x, s.level.chamber.y);
    hurt(s, s.bodies[0]!, 'leftArm', 2, tap.id);
    s.bodies[0]!.wounds[0]!.bound = true;
    hurt(s, s.bodies[0]!, 'rightLeg', 1, tap.id);
    hurt(s, s.bodies[0]!, 'rightLeg', 1, tap.id);
    for (const b of party(s)) {
      b.dead = true;
      b.death = { turn: 10, x: s.level.chamber.x, y: s.level.chamber.y, by: tap.id, place: 'body', grade: 3, near: [] };
    }
    s.party.members[1]!.up = true;
    s.bodies[2]!.dead = false;
    put(s.bodies[0]!, s.level.mouth.x, s.level.mouth.y);
    expect(applyCommand(s, { c: 'leave' })).toBe(true);
    const e = endingOf(s);
    expect(e.title).toBe('Up alone');
    expect(e.lines.slice(0, 4)).toEqual([
      // As the foot says them: like with like, counted in words.
      'You came up with a wound to the left arm, bound; two grazes to the right leg.',
      'Aldith Corrow died below, in the chamber: a grave wound to the body from a tapper.',
      'Bram Tolley had already gone up.',
      'Ivaine Sedge died below, in the chamber: a grave wound to the body from a tapper.',
    ]);
  });

  it('ran: those still below, on their feet or down', () => {
    const s = start();
    s.bodies[2]!.down = true;
    put(s.bodies[0]!, s.level.mouth.x, s.level.mouth.y);
    for (const b of party(s)) put(b, s.level.chamber.x, s.level.chamber.y);
    expect(applyCommand(s, { c: 'leave' })).toBe(true);
    const e = endingOf(s);
    expect(e.title).toBe('Ran');
    expect(e.lines.slice(1, 4)).toEqual(['Aldith Corrow was still below, on their feet.', 'Bram Tolley was still below, down.', 'Ivaine Sedge was still below, on their feet.']);
  });

  it('dead: what did it and where on the body, where in the Deep, who was near, who came back; play stops', () => {
    const s = start();
    const me = s.bodies[0]!;
    const near = beside(s);
    const tap = addCreature(s, 'tapper', near.x, near.y);
    hurt(s, me, 'leftLeg', 2, tap.id);
    hurt(s, me, 'body', 3, tap.id);
    me.tendedBy = [2];
    me.blood = 1;
    for (let n = 0; n < 5 && !s.end; n++) step(s);
    expect(s.end?.kind).toBe('dead');
    const e = endingOf(s);
    expect(e.title).toBe('Dead');
    expect(e.lines[0]).toBe('What did it was a grave wound to the body from a tapper, near the mouth. It bled until there was nothing left to bleed.');
    expect(e.lines[1]).toMatch(/^Near you at the end: .*a tapper\.$/);
    expect(e.lines[2]).toBe('Bram Tolley came back for you. It was not enough.');
    expect(e.lines.slice(3, 6).every((l) => /^(Aldith Corrow|Bram Tolley|Ivaine Sedge) was still below/.test(l))).toBe(true);
    expect(e.lines[6]).toBe('About a minute in the Deep.');
    // Nothing more is taken.
    expect(refusal(s, FIGHT_KEYS.KeyI)).toBe('fight.refuse.ended');
    expect(fightKeysNow(s)).toEqual([]);
  });
});
