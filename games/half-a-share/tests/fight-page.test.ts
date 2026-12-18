// Fights and the draw on the page (M0 items 10 and 11's page, SPEC 9.7, 10.5 "seen and told", 4.3): which creatures
// are drawn and what of the wick's work and a moth's ember, only where the hireling sees and the field has the light;
// what the log tells for each event, the slots filled, and which drop running to turns; the fight's keys, listed only
// when the sim would take them; the foot's words for wounds and the party; the ending screen. States are built by
// hand: creatures with `addCreature`, wounds with `hurt`, a moth's glow and the cast's record set directly (the light
// each gives the field is the sim's own: sim/creatures.ts `creatureLights`, sim/cast.ts `castLights`).

import { describe, expect, it } from 'vitest';
import { KINDS } from '../src/content/deep.ts';
import { CAST_LOOK, SEE } from '../src/content/light.ts';
import { say } from '../src/content/text/index.ts';
import { flamesAt, shownBodies } from '../src/render/bodies.ts';
import { castLayerLights, castMarks } from '../src/render/cast.ts';
import { addItem, type Body, hurt, inHand } from '../src/sim/body.ts';
import { castLights } from '../src/sim/cast.ts';
import { applyCommand, hirelingBusy, refusal } from '../src/sim/commands.ts';
import { addCreature, creatureLights, creatureOf } from '../src/sim/creatures.ts';
import { fieldOf, seen, sightOf } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { Event, GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { endingOf, waysOn } from '../src/ui/ending.ts';
import { FIGHT_KEYS, fightKeysNow, keysNow, woundsOf } from '../src/ui/hands.ts';
import { type Told, toldOf } from '../src/ui/messages.ts';
import { footOf } from '../src/ui/party.ts';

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
    expect(mine.drop).toBe(false);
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
    expect(down).toEqual({ lines: [{ key: 'fight.down.them', slots: { name: 'Aldith Corrow' } }], drop: true });
    expect(one(s, { kind: 'down', body: 0, cold: true, why: 'fight.down.cold.you' }).drop).toBe(true);
    // A creature falling is told only when seen, and is no fall to stop for.
    expect(one(s, { kind: 'down', body: tap.id, cold: false, why: 'fight.down.them' }).lines).toEqual([]);
    expect(one(s, { kind: 'down', body: moth.id, cold: false, why: 'fight.down.them' }, all)).toEqual({
      lines: [{ key: 'fight.down.them', slots: { name: 'a snuff-moth' } }],
      drop: false,
    });
    const died = one(s, { kind: 'died', body: 1, by: tap.id, place: 'body', why: 'fight.died.them' });
    expect(died.lines.map(text)).toEqual(['That is the end of Aldith Corrow.']);
    expect(died.drop).toBe(true);
    const round = one(s, { kind: 'cameRound', body: 1, why: 'fight.round.them' });
    expect(round.lines.map(text)).toEqual(['Aldith Corrow comes round, and gets up slowly.']);
    expect(round.drop).toBe(false);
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
    expect(one(s, { kind: 'sighted', body: tap.id, why: 'creatures.x' })).toEqual({ lines: [{ key: 'creatures.x', slots: { name: 'a tapper' } }], drop: true });
    const tapping = one(s, { kind: 'tapping', body: tap.id, why: 'creatures.y' });
    expect(tapping).toEqual({ lines: [{ key: 'creatures.y', slots: { name: 'a tapper' } }], drop: false });
    const torch = torchOf(s);
    expect(one(s, { kind: 'feeding', body: moth.id, item: torch.id, why: 'creatures.z' })).toEqual({
      lines: [{ key: 'creatures.z', slots: { name: 'a snuff-moth', flame: 'torch' } }],
      drop: false,
    });
    const candle = addItem(s, 'candle', { on: 'floor', x: moth.x, y: moth.y }, false, true);
    expect(one(s, { kind: 'feeding', body: moth.id, item: candle.id, why: 'creatures.z' }).lines).toEqual([]);
    expect(one(s, { kind: 'feeding', body: moth.id, item: candle.id, why: 'creatures.z' }, all).lines).toHaveLength(1);
    expect(one(s, { kind: 'fled', body: tap.id, why: 'creatures.w' }).lines).toEqual([]);
    expect(one(s, { kind: 'fled', body: tap.id, why: 'creatures.w' }, all)).toEqual({ lines: [{ key: 'creatures.w', slots: { name: 'a tapper' } }], drop: false });
  });

  it("the draw: who draws on whose flame, the spell by her word, its mark; told when it is the hireling's flame or seen", () => {
    const { s, tap } = scene();
    const torch = torchOf(s);
    const drawing = one(s, { kind: 'drawing', body: 3, spell: 'spill', items: [torch.id], why: 'draw.a' });
    expect(drawing).toEqual({ lines: [{ key: 'draw.a', slots: { name: 'Ivaine Sedge', spell: 'a spill', flame: 'torch' } }], drop: false });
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
      expect(told).toEqual({ lines: [`flames.out.${cause}.torch`], drop: true });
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
    expect(told.drop).toBe(true);
  });
});

describe('the fight keys', () => {
  /** Every key listed would be taken now. */
  const listedAreTaken = (s: GameState) => {
    for (const k of fightKeysNow(s)) if (k.key) expect(refusal(s, FIGHT_KEYS[k.key])).toBeNull();
  };
  const labels = (s: GameState) => fightKeysNow(s).map((k) => k.label);

  /** The knife from the belt or pack into the free right hand. */
  function knife(s: GameState): void {
    const k = s.items.find((it) => it.kind === 'knife' && it.at.on !== 'hand')!;
    expect(applyCommand(s, { c: 'draw', item: k.id })).toBe(true);
    for (let n = 0; n < 20 && hirelingBusy(s); n++) step(s);
  }

  it('J strikes, I binds, U goes up; each label starts with its key', () => {
    expect(FIGHT_KEYS).toEqual({ KeyJ: { c: 'stab' }, KeyI: { c: 'bind' }, KeyU: { c: 'leave' } });
    expect(['hands.do.stab', 'hands.do.bind', 'hands.do.leave'].map((k) => say(k))).toEqual(['J strike', 'I bind', 'U go up']);
  });

  it('at the start none is listed, and each is refused with the sim\'s reason', () => {
    const s = start();
    expect(fightKeysNow(s)).toEqual([]);
    expect(refusal(s, FIGHT_KEYS.KeyJ)).toBe('fight.refuse.noKnife');
    expect(refusal(s, FIGHT_KEYS.KeyI)).toBe('fight.refuse.noWound');
    expect(refusal(s, FIGHT_KEYS.KeyU)).toBe('fight.refuse.notMouth');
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

  it('a wound to bind: I is listed and binds; on the mouth, U is listed and ends it', () => {
    const s = start();
    hurt(s, s.bodies[0]!, 'leftLeg', 2);
    expect(labels(s)).toEqual(['I bind']);
    listedAreTaken(s);
    const me = s.bodies[0]!;
    put(me, s.level.mouth.x, s.level.mouth.y);
    expect(labels(s)).toEqual(['I bind', 'U go up']);
    listedAreTaken(s);
    expect(applyCommand(s, FIGHT_KEYS.KeyU)).toBe(true);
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
    expect(woundsOf(s)).toBe('Hurt: a graze to the left arm; a wound to the right leg, bleeding.');
    me.wounds[1]!.bound = true;
    expect(woundsOf(s)).toBe('Hurt: a graze to the left arm; a wound to the right leg, bound.');
    hurt(s, me, 'body', 3);
    expect(woundsOf(s)).toMatch(/^You are down\. Hurt: .*a grave wound to the body, bleeding\.$/);
    me.wounds[2]!.bound = true;
    me.boundAt = s.turn;
    expect(woundsOf(s)).toMatch(/^You are down, bound, waiting to come round\. /);
    me.cold = true;
    expect(woundsOf(s)).toMatch(/^You are out cold\. /);
    Object.assign(me, { down: false, cold: false, cameRound: true });
    expect(woundsOf(s)).toMatch(/^You have come round, slowly\. /);
    expect(woundsOf(s)).not.toMatch(/\d/);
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

describe('the ending screen', () => {
  const party = (s: GameState) => s.party.members.map((m) => s.bodies[m.body]!);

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
      'You came up with a wound to the left arm from a tapper.',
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
