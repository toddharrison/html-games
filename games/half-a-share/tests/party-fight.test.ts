// The three in a fight and the way home (M0 item 11, SPEC 10.5): a creature that is a danger seen, the leader calls it,
// the march and any halt stop, and they go on after none has been seen for some turns; Aldith closing without stepping
// into the dark or leaving Ivaine; Bram between Ivaine and the nearest creature; in the dark standing, striking only
// at what struck them, and calling for light; one of theirs down, bound once none is in sight and waited for; the dead
// left with a word; two of three down, the one standing turning for the mouth; who comes back for a hireling who is
// down, by opinion; home first, the wait by opinion, and going up; a replay with creatures and casting. Creatures are
// placed by hand and held still (their own turn is never played), so what is tested is the party's decisions.

import type { LightField } from '@html-games/light';
import { describe, expect, it } from 'vitest';
import { BODY, GRADE } from '../src/content/body.ts';
import { BIND, END } from '../src/content/fight.ts';
import { SEE } from '../src/content/light.ts';
import { FIGHTING, HOME, LINES, MEMBERS, ORDERS } from '../src/content/party.ts';
import { TEXT } from '../src/content/text/index.ts';
import { type Body, hurt, type Item, tickBody } from '../src/sim/body.ts';
import { applyCommand, refusal } from '../src/sim/commands.ts';
import { addCreature, creatureOf, seenCreatures } from '../src/sim/creatures.ts';
import { walkable } from '../src/sim/deep/level.ts';
import { finishBinding, strike } from '../src/sim/fight.ts';
import { finishTask, tickFlames, tickLight } from '../src/sim/flames.ts';
import { hirelingBody } from '../src/sim/hireling.ts';
import { fieldOf, seen, sightOf } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import { giveOrder } from '../src/sim/orders.ts';
import { apart, partyNow, standingMembers, tickParty } from '../src/sim/party.ts';
import type { Event, GameState, Recorded } from '../src/sim/state.ts';
import { hashState, replay, step } from '../src/sim/step.ts';
import { awayFrom, choose } from '../src/tools/bot.ts';

const ALDITH = 1;
const BRAM = 2;
const IVAINE = 3;

function moveTo(b: Body, x: number, y: number, fx = b.fx, fy = b.fy): void {
  b.x = b.px = x;
  b.y = b.py = y;
  b.fx = fx;
  b.fy = fy;
}

/**
 * The gallery on seed `fight` (rows 22 and 23, x 7 to 23, dark but for the hireling's torch; the mouth at (0, 22)), no
 * creatures placed, the three at their callings' attributes: Aldith at (12, 22), Bram (11, 22), Ivaine (10, 22), all
 * facing on into it, and the hireling at (9, 22) with the torch carried. On their way in (`stage`).
 */
function gallery(stage: GameState['party']['stage'] = 'in'): { s: GameState; h: Body; torch: Item; a: Body; b: Body; v: Body } {
  const s = newGame({ seed: 'fight', creatures: false });
  for (const k of Object.keys(s.hireling.skills) as (keyof typeof s.hireling.skills)[]) s.hireling.skills[k] = 0;
  for (const m of s.party.members) s.bodies[m.body]!.attrs = { ...MEMBERS[m.who].attrs };
  const h = hirelingBody(s);
  h.attrs = { strength: 6, endurance: 4, agility: 4, wits: 4, nerve: 5 };
  const [a, b, v] = [s.bodies[ALDITH]!, s.bodies[BRAM]!, s.bodies[IVAINE]!];
  moveTo(a, 12, 22, 1, 0);
  moveTo(b, 11, 22, 1, 0);
  moveTo(v, 10, 22, 1, 0);
  moveTo(h, 9, 22, 1, 0);
  s.party.stage = stage;
  s.party.halt = stage === 'start' ? 100000 : 0;
  return { s, h, torch: s.items[0]!, a, b, v };
}

/** A creature placed by hand, awake (a tapper hunting; a moth making for the torch): a danger. It never moves. */
function foe(s: GameState, x: number, y: number, kind: 'tapper' | 'moth' = 'tapper'): Body {
  const b = addCreature(s, kind, x, y);
  const c = creatureOf(s, b.id)!;
  c.awake = true;
  if (kind === 'moth') c.want = 0;
  return b;
}

/**
 * A turn with the creatures held: everything `step` does but the creatures' own turn; `theirs`, if given, in its place
 * (after the light, before the party's turn).
 */
function heldTurn(s: GameState, theirs?: (field: LightField) => void): void {
  s.events = [];
  tickFlames(s);
  const field = tickLight(s);
  theirs?.(field);
  tickParty(s, field);
  for (const b of s.bodies) {
    tickBody(s, b);
    finishBinding(s, b);
    finishTask(s, b);
  }
  s.turn++;
}

const eventsOf = <K extends Event['kind']>(s: GameState, kind: K) => s.events.filter((e): e is Extract<Event, { kind: K }> => e.kind === kind);
const said = (s: GameState) => eventsOf(s, 'said');
const where = (b: Body) => [b.x, b.y];
/** Ivaine kept from casting, for a test of the others. */
const noCasting = (s: GameState) => (s.cast.ready = 1000000);

describe('seen: the fight begins, and ends', () => {
  it('the leader calls it, the march stops, and they go on (Follow) once none has been seen for some turns', () => {
    const { s, a } = gallery('in');
    heldTurn(s);
    // Marching: Aldith steps on toward the breakthrough.
    expect(a.x).toBe(13);
    noCasting(s);
    const t = foe(s, 17, 23);
    heldTurn(s);
    expect(s.party.fight).not.toBeNull();
    expect(said(s)).toEqual(expect.arrayContaining([expect.objectContaining({ body: ALDITH, why: expect.stringMatching(/^party\.sight\.tapper\./) })]));
    for (let n = 0; n < 4; n++) {
      heldTurn(s);
      // No march: she stays within her leash of Ivaine, and the party's patience isn't counting.
      expect(apart(a, s.bodies[IVAINE]!)).toBeLessThanOrEqual(FIGHTING.leash);
      expect(s.party.stage).toBe('in');
      expect(s.party.waiting).toBe(0);
    }
    t.dead = true;
    t.down = true;
    let over = -1;
    for (let n = 1; n <= FIGHTING.calm + 1 && over < 0; n++) {
      heldTurn(s);
      if (said(s).some((e) => e.why.startsWith('party.say.clear.'))) over = n;
    }
    expect(over).toBe(FIGHTING.calm);
    expect(s.party.fight).toBeNull();
    expect(said(s)).toEqual(expect.arrayContaining([expect.objectContaining({ body: ALDITH, order: 'follow' })]));
    const x = a.x;
    for (let n = 0; n < 6; n++) heldTurn(s);
    expect(a.x).toBeGreaterThan(x);
  });

  it('a halt stops counting, its Wait dropped; after the fight the Wait is given again and the halt runs on', () => {
    const { s, a } = gallery('look');
    s.party.halt = 12;
    giveOrder(s, 'wait', a, 'party.stop.halt');
    noCasting(s);
    const t = foe(s, 16, 23);
    heldTurn(s);
    expect(s.party.fight).not.toBeNull();
    expect(s.party.order).toBeNull();
    for (let n = 0; n < 3; n++) heldTurn(s);
    expect(s.party.halt).toBe(12);
    t.dead = true;
    for (let n = 0; n < FIGHTING.calm; n++) heldTurn(s);
    expect(said(s)).toEqual(expect.arrayContaining([expect.objectContaining({ body: ALDITH, order: 'wait' })]));
    expect(s.party.order?.kind).toBe('wait');
    heldTurn(s);
    expect(s.party.halt).toBeLessThan(12);
  });

  it('a creature that is no danger (a moth asleep on the roof, a tapper gone home) is no fight: the march goes on', () => {
    for (const how of ['asleep', 'home'] as const) {
      const { s, a } = gallery('in');
      const t = addCreature(s, how === 'asleep' ? 'moth' : 'tapper', 16, 23);
      expect(seenCreatures(s, fieldOf(s), ALDITH), how).toEqual([t]);
      if (how === 'home') {
        creatureOf(s, t.id)!.awake = true;
        creatureOf(s, t.id)!.shy = s.turn + 50;
      }
      // Two turns: one awake within `FIGHTING.near` of them would be a danger, gone home or not.
      for (let n = 0; n < 2; n++) heldTurn(s);
      expect(s.party.fight, how).toBeNull();
      expect(a.x, how).toBe(14);
      expect(s.cast.drawing, how).toBeNull();
    }
    // Woken and coming for the flame, it is.
    const { s } = gallery('in');
    foe(s, 16, 23, 'moth');
    heldTurn(s);
    expect(s.party.fight).not.toBeNull();
    expect(said(s)).toEqual(expect.arrayContaining([expect.objectContaining({ why: expect.stringMatching(/^party\.sight\.moth\./) })]));
  });
});

describe('a creature that keeps its distance', () => {
  const watchLines = (s: GameState) => said(s).filter((e) => e.why.startsWith('party.say.watch.'));

  it('stood off a while, they go on, watchful (the leader says so, once); seen again it is no fight, even two steps off; beside one of them it is', () => {
    const { s, a } = gallery('out');
    noCasting(s);
    const t = foe(s, 17, 23);
    heldTurn(s);
    expect(s.party.fight).not.toBeNull();
    let over = -1;
    let watched = 0;
    for (let n = 1; n <= FIGHTING.standoff + 1 && over < 0; n++) {
      heldTurn(s);
      watched += watchLines(s).length;
      if (s.party.fight === null) over = n;
    }
    // No blow has passed: after the standoff they go on, with a word from the leader, and a Follow.
    expect(over).toBe(FIGHTING.standoff);
    expect(watched).toBe(1);
    expect(said(s)).toEqual(expect.arrayContaining([expect.objectContaining({ body: ALDITH, why: expect.stringMatching(/^party\.say\.watch\./) })]));
    expect(said(s)).toEqual(expect.arrayContaining([expect.objectContaining({ body: ALDITH, order: 'follow' })]));
    expect(s.party.watched).toEqual([t.id]);
    // Still in sight as they go: no fight called again, no word again; they walk on.
    expect(seenCreatures(s, fieldOf(s), ALDITH)).toContain(t);
    const x = a.x;
    for (let n = 0; n < 6; n++) {
      heldTurn(s);
      expect(s.party.fight, `turn ${n}`).toBeNull();
      expect(watchLines(s)).toEqual([]);
    }
    expect(a.x).toBeLessThan(x);
    // Two steps off one of them, keeping off: still no fight.
    const last = [hirelingBody(s), ...standingMembers(s)].sort((p, q) => q.x - p.x)[0]!;
    moveTo(t, last.x + FIGHTING.near, last.y);
    expect(Math.min(...[hirelingBody(s), ...standingMembers(s)].map((o) => apart(o, t)))).toBe(FIGHTING.near);
    expect(standingMembers(s).some((o) => seenCreatures(s, fieldOf(s), o.id).includes(t))).toBe(true);
    heldTurn(s);
    expect(s.party.fight).toBeNull();
    // It comes up beside one of them: a fight again.
    moveTo(t, last.x + FIGHTING.beside, last.y);
    heldTurn(s);
    expect(s.party.fight).not.toBeNull();
  });

  it('no standoff while blows pass', () => {
    const { s, a } = gallery('out');
    noCasting(s);
    const t = foe(s, 17, 23);
    for (let n = 0; n < FIGHTING.standoff * 2; n++) {
      // Every few turns a blow passes (Aldith's, by the one rule, at no more than a graze's power): not a standoff.
      heldTurn(s, (field) => {
        if (n % 4 === 0) strike(s, field, a, t, { power: 1 });
      });
      expect(t.down).toBe(false);
      expect(s.party.fight, `turn ${n}`).not.toBeNull();
    }
  });

  it('called clear, the same creature seen again at a distance is no fight; striking one of them, it is', () => {
    const { s, v } = gallery('out');
    noCasting(s);
    const t = foe(s, 17, 23);
    heldTurn(s);
    expect(s.party.fight).not.toBeNull();
    // Out of sight in the dark: the fight is called clear after its calm turns.
    moveTo(t, 23, 23);
    for (let n = 0; n < FIGHTING.calm + 1 && s.party.fight; n++) heldTurn(s);
    expect(s.party.fight).toBeNull();
    expect(s.party.watched).toEqual([t.id]);
    // Back at the edge of the light, keeping off: they walk on.
    moveTo(t, s.bodies[ALDITH]!.x + 4, 23);
    expect(seenCreatures(s, fieldOf(s), ALDITH)).toContain(t);
    for (let n = 0; n < 3; n++) {
      heldTurn(s);
      expect(s.party.fight, `turn ${n}`).toBeNull();
      expect(said(s).filter((e) => e.why.startsWith('party.sight.'))).toEqual([]);
    }
    // It strikes one of them: a fight.
    v.struckBy = t.id;
    v.struckAt = s.turn;
    heldTurn(s);
    expect(s.party.fight).not.toBeNull();
  });
});

describe('how the three fight', () => {
  it('Aldith closes with the nearest creature she sees, never onto a dark tile and never past her leash of Ivaine; within it, beside it, and strikes', () => {
    {
      const { s, a, v } = gallery('start');
      noCasting(s);
      foe(s, 17, 22);
      for (let n = 0; n < 8; n++) {
        heldTurn(s);
        expect(fieldOf(s).total[a.y * s.level.w + a.x]!).toBeGreaterThanOrEqual(SEE);
        expect(apart(a, v)).toBeLessThanOrEqual(FIGHTING.leash);
      }
      expect(a.x).toBe(v.x + FIGHTING.leash);
    }
    {
      const { s, a } = gallery('start');
      noCasting(s);
      const t = foe(s, 14, 23);
      let blows = 0;
      for (let n = 0; n < 6; n++) {
        heldTurn(s);
        blows += s.events.filter((e) => (e.kind === 'struck' || e.kind === 'missed') && e.body === ALDITH && e.target === t.id).length;
      }
      expect(apart(a, t)).toBe(1);
      expect(blows).toBeGreaterThan(0);
    }
  });

  it('Bram keeps beside Ivaine, between her and the creature nearest her', () => {
    const { s, a, b, v } = gallery('start');
    noCasting(s);
    // Aldith out of it: come round already, she only stands.
    a.cameRound = true;
    moveTo(b, 9, 23);
    const t = foe(s, 14, 23);
    for (let n = 0; n < 4; n++) heldTurn(s);
    expect(apart(b, v)).toBe(1);
    // Of the tiles beside her (her own and Aldith's apart), none is nearer the tapper.
    let best = 99;
    for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const) {
      const x = v.x + dx;
      const y = v.y + dy;
      if (!walkable(s.level, y * s.level.w + x) || (x === a.x && y === a.y) || (x === s.bodies[0]!.x && y === s.bodies[0]!.y)) continue;
      best = Math.min(best, apart({ x, y }, t));
    }
    expect(apart(b, t)).toBe(best);
  });

  it('in the dark they stand where they are, strike only at what has just struck them, and call for light', () => {
    const { s, torch, a, b } = gallery('look');
    s.party.halt = 100000;
    torch.lit = false;
    moveTo(b, 12, 23);
    const t = foe(s, 13, 22);
    a.struckBy = t.id;
    a.struckAt = s.turn;
    const before = s.bodies.slice(0, 4).map(where);
    heldTurn(s);
    expect(said(s)).toEqual(expect.arrayContaining([expect.objectContaining({ body: ALDITH, why: 'party.sight.dark.1' })]));
    const blows = s.events.filter((e) => e.kind === 'struck' || e.kind === 'missed');
    expect(blows.map((e) => e.body)).toEqual([ALDITH]);
    let light = -1;
    for (let n = 1; n <= ORDERS.notice.light + 1; n++) {
      if (n > 1) heldTurn(s);
      if (said(s).some((e) => e.order === 'light')) light = n;
      expect(s.bodies.slice(0, 4).map(where)).toEqual(before);
    }
    expect(light).toBeGreaterThan(0);
  });
});

describe('their own down, and the dead', () => {
  it('one down is bound by the nearest once none is in sight, and they wait for them to come round, then go on', { timeout: 20000 }, () => {
    const { s, a, b, v } = gallery('in');
    noCasting(s);
    moveTo(b, 11, 23);
    for (const place of ['leftLeg', 'rightLeg', 'leftLeg'] as const) hurt(s, b, place, GRADE.wound);
    expect(b.down).toBe(true);
    const t = foe(s, 17, 22);
    for (let n = 0; n < 2; n++) {
      heldTurn(s);
      expect(eventsOf(s, 'binding')).toEqual([]);
    }
    t.dead = true;
    t.down = true;
    heldTurn(s);
    // Ivaine is a step from him; Aldith went forward to the tapper, within her leash.
    expect(apart(a, b)).toBeGreaterThan(1);
    expect(eventsOf(s, 'binding')).toEqual([expect.objectContaining({ body: IVAINE, target: BRAM, why: 'fight.binding.them' })]);
    expect(said(s)).toEqual(expect.arrayContaining([expect.objectContaining({ body: IVAINE, why: expect.stringMatching(/^party\.bind\./) })]));
    const ax = a.x;
    const vx = v.x;
    let round = -1;
    for (let n = 0; n < 3 * BIND.turns + BODY.comesRound + 10 && round < 0; n++) {
      heldTurn(s);
      if (eventsOf(s, 'cameRound').length) round = n;
      else {
        expect(s.party.stage).toBe('in');
        expect(v.x).toBe(vx);
      }
    }
    expect(round).toBeGreaterThan(0);
    expect(b.dead).toBe(false);
    for (let n = 0; n < 8; n++) heldTurn(s);
    expect(a.x).toBeGreaterThan(ax);
  });

  it('the dead are left, with a word, once', () => {
    const { s, v } = gallery('start');
    v.down = true;
    v.dead = true;
    heldTurn(s);
    expect(said(s).map((e) => [e.body, e.why])).toEqual([[ALDITH, 'party.dead.ivaine']]);
    heldTurn(s);
    expect(said(s)).toEqual([]);
    expect(eventsOf(s, 'binding')).toEqual([]);
  });

  it('two of three down: the one standing turns for the mouth, waiting only for someone bound to come round', { timeout: 20000 }, () => {
    {
      const { s, a, b, v } = gallery('deep');
      b.down = b.dead = true;
      hurt(s, a, 'body', GRADE.grave);
      for (const w of a.wounds) w.bound = true;
      a.boundAt = s.turn;
      heldTurn(s);
      expect(s.party.stage).toBe('out');
      expect(said(s).map((e) => e.why)).toEqual(expect.arrayContaining(['party.dead.bram', 'party.say.turnHome']));
      expect(said(s).find((e) => e.why === 'party.say.turnHome')!.body).toBe(IVAINE);
      const vx = v.x;
      for (let n = 0; n < BODY.comesRound - 2; n++) {
        heldTurn(s);
        expect(v.x).toBe(vx);
      }
      for (let n = 0; n < 10; n++) heldTurn(s);
      expect(a.cameRound).toBe(true);
      expect(v.x).toBeLessThan(vx);
    }
    {
      // Aldith lies unbound in the dark beyond the light, out of reach: Ivaine goes without her.
      const { s, a, b, v } = gallery('deep');
      b.down = b.dead = true;
      moveTo(a, 22, 23);
      hurt(s, a, 'body', GRADE.grave);
      expect(fieldOf(s).total[a.y * s.level.w + a.x]!).toBeLessThan(SEE);
      const vx = v.x;
      for (let n = 0; n < 6; n++) heldTurn(s);
      expect(s.party.stage).toBe('out');
      expect(eventsOf(s, 'binding')).toEqual([]);
      expect(v.x).toBeLessThan(vx);
    }
  });
});

describe('whether anyone comes back for the hireling (SPEC 10.5)', () => {
  /** The hireling down at (9, 22) with two wounds, the torch fallen beside them burning; the three standing a few steps on. */
  function hirelingDown(opinions: [number, number, number]): { s: GameState; h: Body } {
    const { s, h, a, b, v } = gallery('start');
    moveTo(a, 12, 22);
    moveTo(b, 12, 23);
    moveTo(v, 11, 23);
    for (const [i, m] of s.party.members.entries()) m.opinion = opinions[i]!;
    hurt(s, h, 'leftLeg', GRADE.wound);
    hurt(s, h, 'rightLeg', GRADE.wound);
    expect(h.down).toBe(true);
    expect(s.items[0]!.lit).toBe(true);
    return { s, h };
  }

  /** Who kneels to bind the hireling, and what each says as they do, over a few bindings' turns. */
  function whoComes(s: GameState): { by: number[]; words: string[] } {
    const out = { by: [] as number[], words: [] as string[] };
    for (let n = 0; n < 2 * BIND.turns + 6; n++) {
      heldTurn(s);
      for (const e of eventsOf(s, 'binding')) {
        if (e.target !== 0) continue;
        expect(e.why).toBe('fight.binding.you');
        out.by.push(e.body);
        out.words.push(...said(s).filter((x) => x.body === e.body).map((x) => x.why));
      }
    }
    return out;
  }

  it('one who thinks plainly or well of them comes and binds them (the nearest such); one who has had enough of them does not', () => {
    for (const [tone, opinion] of [['plain', 50], ['well', 70]] as const) {
      const { s, h } = hirelingDown([opinion, opinion, opinion]);
      // Ivaine is the nearest.
      const came = whoComes(s);
      expect(came.by[0], tone).toBe(IVAINE);
      expect(came.words[0], tone).toBe(LINES[`bindYou.${tone}`]![0]);
      expect(h.tendedBy).toContain(IVAINE);
    }
    expect(whoComes(hirelingDown([10, 10, 10]).s).by).toEqual([]);
    // Ivaine sour: the next nearest who isn't (Aldith and Bram are as near; the first in the file).
    expect(whoComes(hirelingDown([50, 50, 10]).s).by[0]).toBe(ALDITH);
  });

  it('not while a creature is in sight', () => {
    const { s } = hirelingDown([70, 70, 70]);
    // Nobody strikes it down meanwhile: all three come round already (they can still bind).
    for (const id of [ALDITH, BRAM, IVAINE]) s.bodies[id]!.cameRound = true;
    const t = foe(s, 14, 22);
    expect(seenCreatures(s, fieldOf(s), ALDITH)).toEqual([t]);
    for (let n = 0; n < 3; n++) {
      heldTurn(s);
      expect(eventsOf(s, 'binding').filter((e) => e.target === 0)).toEqual([]);
    }
  });
});

describe('home first (SPEC 10.5, 4.3)', () => {
  /** The party at the mouth, home, thinking this of the hireling, who is far back in the gallery. */
  function atMouth(opinion: number): { s: GameState; h: Body } {
    const { s, h, a, b, v } = gallery('home');
    moveTo(a, 0, 22);
    moveTo(b, 1, 22);
    moveTo(v, 1, 23);
    moveTo(h, 15, 22);
    for (const m of s.party.members) m.opinion = opinion;
    return { s, h };
  }

  function turnsTillUp(s: GameState, max = 200): number {
    for (let n = 1; n <= max; n++) {
      heldTurn(s);
      if (s.party.members.every((m) => m.up)) return n;
    }
    return -1;
  }

  it('they wait for the hireling a while, longer the better they think of them, then go up: out of the game', () => {
    for (const [tone, opinion] of [['well', 70], ['plain', 50], ['sour', 10]] as const) {
      const { s, h } = atMouth(opinion);
      const n = turnsTillUp(s);
      expect(n, tone).toBe(HOME.wait[tone]);
      expect(said(s)).toEqual([expect.objectContaining({ body: ALDITH, why: LINES[`up.${tone}`]![0] })]);
      // Out of the game: on rock nobody can step on or see, no two on one tile, not standing below, not in the way.
      const tiles = s.party.members.map((m) => s.bodies[m.body]!).map((b) => b.y * s.level.w + b.x);
      expect(new Set(tiles).size).toBe(3);
      const field = fieldOf(s);
      const sight = sightOf(s, h.id);
      for (const i of tiles) {
        expect(walkable(s.level, i)).toBe(false);
        expect(seen(field, sight, i)).toBe(false);
      }
      expect(standingMembers(s)).toEqual([]);
      expect(partyNow(s).map((p) => p.up)).toEqual([true, true, true]);
      // The hireling comes up after them: alone.
      moveTo(h, s.level.mouth.x, s.level.mouth.y);
      expect(refusal(s, { c: 'leave' })).toBeNull();
      applyCommand(s, { c: 'leave' });
      expect(s.end?.kind).toBe('alone');
      expect(s.end?.party.map((p) => p.fate)).toEqual(['up', 'up', 'up']);
    }
  });

  it('with the hireling there at the mouth they do not go up without them: leaving then is up with the party', () => {
    const { s, h } = atMouth(10);
    moveTo(h, 2, 22);
    expect(apart(h, s.level.mouth)).toBeLessThanOrEqual(END.there);
    expect(turnsTillUp(s, HOME.wait.well * 2)).toBe(-1);
    moveTo(h, s.level.mouth.x, s.level.mouth.y + 1);
    if (!walkable(s.level, h.y * s.level.w + h.x)) moveTo(h, s.level.mouth.x + 2, s.level.mouth.y + 1);
    // Leaving is taken only on the mouth's tile: swap with whoever stands there.
    moveTo(s.bodies[ALDITH]!, h.x, h.y);
    moveTo(h, s.level.mouth.x, s.level.mouth.y);
    applyCommand(s, { c: 'leave' });
    expect(s.end?.kind).toBe('withParty');
  });

  it('they wait for one of their own still coming before they go up', () => {
    const { s, h } = atMouth(10);
    const v = s.bodies[IVAINE]!;
    moveTo(v, 9, 23);
    hurt(s, v, 'body', GRADE.grave);
    for (const w of v.wounds) w.bound = true;
    v.boundAt = s.turn;
    expect(turnsTillUp(s, HOME.wait.sour + 5)).toBe(-1);
    expect(s.party.members.some((m) => m.up)).toBe(false);
    expect(h.dead).toBe(false);
  });
});

describe('replay, and the words', () => {
  it('a run with creatures and casting replays to the same hash', { timeout: 60000 }, () => {
    let found = false;
    for (let k = 0; k < 12 && !found; k++) {
      const seed = `cast-${k}`;
      const s = newGame({ seed });
      const away = awayFrom(s);
      const record: Recorded[] = [];
      let casts = 0;
      for (let t = 0; t < 400 && !s.end; t++) {
        const cmd = choose(s, 'obliging', away);
        if (cmd && refusal(s, cmd) === null) {
          applyCommand(s, cmd);
          record.push({ at: s.turn, cmd });
        }
        step(s);
        casts += eventsOf(s, 'cast').length;
      }
      if (casts === 0) continue;
      found = true;
      expect(hashState(replay({ seed }, record, s.turn))).toBe(hashState(s));
    }
    expect(found).toBe(true);
  });

  it('every line they say is in the text table', () => {
    for (const [group, keys] of Object.entries(LINES)) for (const k of keys) expect(TEXT[k], `${group}: ${k}`).toBeDefined();
  });
});
