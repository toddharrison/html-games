import { describe, expect, it } from 'vitest';
import { DIRECTIVES, DIRECTIVE_IDS } from '../../src/content/directives';
import { ENEMIES } from '../../src/content/enemies';
import { RECOGNITION } from '../../src/content/recognition';
import { DIRECTIVE, OBJECTIVE, RAM } from '../../src/content/tuning';
import { BOT, botCommand } from '../../src/input/demoBot';
import { IDLE_COMMAND, ramRating } from '../../src/sim/behemoth';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { devMobilePost } from '../../src/sim/dev';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import type { ObjectiveSpec } from '../../src/sim/objective';
import { battleObjective, completeBattle, directiveAsk, mobileCommand, newRun, objectiveTakenBy, type RunState } from '../../src/sim/run';
import { generateMap, objectiveNode } from '../../src/sim/sectorMap';
import { createWorld, stepWorld, type World, type WorldOptions } from '../../src/sim/world';
import { parseRun, RUN_SAVE_VERSION, serializeRun } from '../../src/save/runSave';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const MOBILE: ObjectiveSpec = { mode: 'breach', strength: 'objective', command: true, mobile: true };
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** A quiet field (no posts, no waves) and a Behemoth that can't break. */
function world(opts: Partial<WorldOptions> = {}): World {
  const w = createWorld({ ...OPTS, objective: MOBILE, ...opts });
  w.encounter.posts = [];
  w.encounter.alert.next = 1e9;
  const b = w.behemoth;
  b.reactor.hp = b.reactor.max = 1e9;
  b.treads.hp = b.treads.max = 1e9;
  for (const z of Object.values(b.armor)) z.hp = z.max = 1e9;
  b.autoEnabled.fill(false);
  return w;
}

function step(w: World, n: number, throttle: -1 | 0 | 1 = 0): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, throttle, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    out.push(...w.events.splice(0));
  }
  return out;
}

/** Drives on until the fortress is placed: the mobile post parked on its pad. */
function placed(w: World): Enemy {
  for (let i = 0; i < 60 * 300 && w.objective.fortress; i++) step(w, 1, 1);
  return w.enemies.find((e) => e.def.id === 'mobilePost')!;
}

/** The run, standing at sector `s`'s objective battle. */
function atObjective(run: RunState, s: number): RunState {
  const at = { sector: s, node: objectiveNode(run.map, s)!.id };
  return { ...run, at, path: [at], next: 'battle' };
}

describe('the mobile command post: the draw', () => {
  it('about half of Decapitation’s objective Breaches; never another battle, another Directive’s, or a Pursuit', () => {
    let breaches = 0;
    let mobile = 0;
    for (let seed = 1; seed <= 200; seed++) {
      for (const directive of DIRECTIVE_IDS) {
        const map = generateMap(seed, directive, 3);
        for (const sector of map.sectors) {
          for (const n of sector.nodes) {
            const intel = n.battle;
            if (!intel) continue;
            const drawn = mobileCommand(directive, intel);
            if (directive !== 'decapitation' || intel.strength !== 'objective' || intel.mode !== 'breach') {
              expect(drawn).toBe(false);
              continue;
            }
            breaches++;
            if (drawn) mobile++;
          }
        }
      }
    }
    expect(breaches).toBe(400);
    expect(mobile / breaches).toBeGreaterThan(0.42);
    expect(mobile / breaches).toBeLessThan(0.58);
    // On Easy the last objective is a Breach too, and may draw it; the Monolith's Pursuit never does.
    expect(mobileCommand('decapitation', { ...objectiveNode(generateMap(1, 'decapitation', 1), 0)!.battle!, mode: 'pursuit' })).toBe(false);
  });

  it('the map’s intel and the battle agree, for every seed tried, and a saved run draws as it did', { timeout: 20_000 }, () => {
    let seen = { mobile: 0, plain: 0 };
    for (const seed of SEEDS) {
      const run = newRun(seed, 'class2', [], {}, [], undefined, 'decapitation', 'normal', 3);
      for (const s of [0, 1]) {
        const at = atObjective(run, s);
        const intel = objectiveNode(at.map, s)!.battle!;
        const drawn = mobileCommand('decapitation', intel);
        const spec = battleObjective(at);
        expect(spec.mobile ?? false).toBe(drawn);
        const w = createWorld(battleWorldOptions(at, OPTS.frameWidth, OPTS.fieldRows));
        expect(!!w.objective.command?.mobile).toBe(drawn);
        // Saved and loaded (the run save is unchanged: nothing new is kept), it draws the same.
        const back = parseRun(serializeRun(at))!;
        expect(battleObjective(back).mobile ?? false).toBe(drawn);
        seen = drawn ? { ...seen, mobile: seen.mobile + 1 } : { ...seen, plain: seen.plain + 1 };
      }
    }
    expect(seen.mobile).toBeGreaterThan(0);
    expect(seen.plain).toBeGreaterThan(0);
    expect(RUN_SAVE_VERSION).toBe(18);
  });

  it('a practice post forces it either way, only where a command post stands', () => {
    const run = atObjective(newRun(4, 'class2', [], {}, [], undefined, 'decapitation'), 0);
    expect(battleObjective(run, undefined, undefined, 'mobile').mobile).toBe(true);
    expect(battleObjective(run, undefined, undefined, 'static').mobile).toBeUndefined();
    const other = atObjective(newRun(4, 'class2', [], {}, [], undefined, 'interdiction'), 0);
    expect(battleObjective(other, 'breach', undefined, 'mobile').mobile).toBeUndefined();
  });

  it('the ask names it', () => {
    expect(directiveAsk('decapitation', 'class2', null, 'breach', true)).toBe('Destroy the mobile command post');
    expect(directiveAsk('decapitation', 'class2', null, 'breach')).toBe('Destroy the command post');
  });
});

describe('the mobile command post in battle', () => {
  it('waits parked on the pad, then pulls out when the hull comes, and runs up the field slower than its cruise', { timeout: 30_000 }, () => {
    for (const seed of SEEDS) {
      const w = world({ seed });
      const c = w.objective.command!;
      expect(c.mobile).toEqual({ wall: expect.any(Number), state: 'parked' });
      const e = placed(w);
      expect(e).toBeDefined();
      expect(e.objective).toBe(true);
      expect(c.state).toBe('standing');
      const b = w.behemoth;
      // Parked: it doesn't move until the hull comes.
      const x0 = e.x;
      let events: SimEvent[] = [];
      let at = 0;
      for (let i = 0; i < 60 * 120 && !e.ai.running; i++) {
        events = step(w, 1);
        at = i;
        if (!e.ai.running) expect(e.x, `seed ${seed}`).toBeCloseTo(x0, 0);
      }
      expect(e.ai.running, `seed ${seed}`).toBe(true);
      expect(at).toBeGreaterThan(0);
      expect(c.mobile!.state).toBe('running');
      expect(events).toContainEqual(expect.objectContaining({ type: 'postRunning', id: e.id, objective: true }));
      // It pulled out because the hull came: through the wall, or in its sight.
      const through = b.x + b.chassis.length / 2 >= c.mobile!.wall;
      const near = Math.hypot(b.x - e.x, b.y - e.y) <= (e.def.behavior.kind === 'getaway' ? e.def.behavior.sight : 0);
      expect(through || near, `seed ${seed}`).toBe(true);
      // Up the field, never faster than four fifths of the hull's rated cruise.
      let top = 0;
      const from = e.x;
      for (let i = 0; i < 60 * 15 && e.alive; i++) {
        step(w, 1, -1);
        top = Math.max(top, Math.hypot(e.vx, e.vy));
      }
      expect(e.x - from, `seed ${seed}`).toBeGreaterThan(100);
      expect(e.x - from, `seed ${seed}`).toBeLessThanOrEqual(0.8 * b.chassis.speed.cruise * 15);
      expect(top).toBeLessThan(b.chassis.speed.cruise);
      // Running, it shows its rear to the hull behind it.
      expect(Math.cos(e.heading)).toBeGreaterThan(0.7);
    }
  });

  it('pulls out when it is hit, wherever the hull is', () => {
    const w = world();
    const e = placed(w);
    expect(e.ai.running).toBeFalsy();
    e.hp -= 1;
    step(w, 1);
    expect(e.ai.running).toBe(true);
  });

  it('killed, the objective is taken and the alert clock cut, as the static post’s', { timeout: 20_000 }, () => {
    for (const seed of SEEDS.slice(0, 8)) {
      const w = world({ seed });
      const e = placed(w);
      e.ai.running = true;
      step(w, 60);
      w.encounter.alert.next = 0.5;
      w.encounter.alert.queue = 5;
      destroyEnemy(w, e, 'shot');
      const events = [...w.events.splice(0), ...step(w, 60 * 3)];
      expect(events).toContainEqual(expect.objectContaining({ type: 'objective', what: 'destroyed', enemy: 'mobilePost' }));
      expect(events.some((ev) => ev.type === 'alert')).toBe(false);
      expect(w.encounter.alert).toMatchObject({ cut: true, queue: 0 });
      expect(w.objective.command!.state).toBe('destroyed');
      // Tallied apart from the wall's guns, as the static post is.
      expect(w.objective.destroyed).toBe(0);
      expect(objectiveTakenBy(DIRECTIVES.decapitation, w.objective, 100, null)).toBe(true);
    }
  });

  it('over the extraction line it has escaped: the objective missed, as a post left behind', { timeout: 20_000 }, () => {
    for (const seed of SEEDS.slice(0, 8)) {
      const w = world({ seed });
      const e = placed(w);
      e.ai.running = true;
      e.x = w.exitX + OBJECTIVE.escapeBeyond + 1;
      const events = step(w, 1);
      expect(e.alive).toBe(false);
      expect(events).toContainEqual(expect.objectContaining({ type: 'objective', what: 'lost', enemy: 'mobilePost' }));
      expect(w.objective.command).toMatchObject({ state: 'lost', mobile: { state: 'escaped' } });
      expect(w.encounter.alert.cut).toBe(false);
      expect(objectiveTakenBy(DIRECTIVES.decapitation, w.objective, 100, null)).toBe(false);
    }
  });

  it('a missed mobile post pays what a missed objective pays', () => {
    const run = atObjective(newRun(4, 'class2', [], {}, [], undefined, 'decapitation', 'normal', 3), 0);
    const w = createWorld({ ...battleWorldOptions(run, OPTS.frameWidth, OPTS.fieldRows, { post: 'mobile' }) });
    w.objective.command!.state = 'lost';
    w.extractedAt = 100;
    const next = completeBattle(run, w);
    expect(next.lastBattle?.taken).toBe(false);
    expect(next.lastBattle?.forfeit).toBeGreaterThan(0);
  });

  it('left behind the frame it is lost, not escaped', () => {
    const w = world();
    const e = placed(w);
    e.x = w.frame.left - OBJECTIVE.lostBehind - 1;
    step(w, 1);
    expect(w.objective.command).toMatchObject({ state: 'lost', mobile: { state: 'parked' } });
  });

  it('is too big to crush: a ram hurts it and shoves it aside', () => {
    const w = world();
    const b = w.behemoth;
    w.objective.fortress = null;
    const e = spawnEnemy(w, 'mobilePost', b.x + b.chassis.length / 2 + 8, b.y + 6);
    e.vx = 0;
    const speed = b.vx;
    let rams = 0;
    for (let i = 0; i < 90 && e.alive; i++) rams += step(w, 1).filter((ev) => ev.type === 'collision' && ev.obstacle === 'heavy').length;
    expect(e.alive).toBe(true);
    expect(rams).toBe(1);
    const expected = ENEMIES.mobilePost.ramDamage! * (speed / b.chassis.speed.cruise) * (1 + RAM.gearDamage * ramRating(b));
    expect(ENEMIES.mobilePost.hp - e.hp).toBeCloseTo(expected, 0);
    expect(e.y).toBeGreaterThan(b.y + b.chassis.width / 2);
  });

  it('a static post where it is drawn is the static one', () => {
    const w = world({ objective: { mode: 'breach', strength: 'objective', command: true } });
    expect(w.objective.command?.mobile).toBeUndefined();
    for (let i = 0; i < 60 * 300 && w.objective.fortress; i++) step(w, 1, 1);
    expect(w.enemies.some((e) => e.def.id === 'commandPost')).toBe(true);
    expect(w.enemies.some((e) => e.def.id === 'mobilePost')).toBe(false);
  });

  it('the dev lever puts one in view and sets it running', () => {
    const w = world();
    expect(devMobilePost(w, 'run')).toMatch(/^No/);
    expect(devMobilePost(w, 'here')).toMatch(/Mobile command post/);
    const e = w.enemies.find((u) => u.def.id === 'mobilePost')!;
    // The battle's own post, brought up: its objective, parked until the hull comes.
    expect(e.objective).toBe(true);
    expect(w.objective.command?.state).toBe('standing');
    expect(devMobilePost(w, 'run')).toMatch(/pulling out/);
    step(w, 1);
    expect(e.ai.running).toBe(true);
    expect(w.objective.command?.mobile?.state).toBe('running');
  });
});

describe('the mobile command post, around the battle', () => {
  it('the autopilot chases it: it surges after one far ahead, sits on its tail, and brakes rather than overrun it; it brakes for one parked', { timeout: 20_000 }, () => {
    let surged = 0;
    for (const seed of SEEDS.slice(0, 8)) {
      const w = world({ seed });
      const e = placed(w);
      const b = w.behemoth;
      for (const g of w.enemies) if (g !== e && g.alive) g.alive = false;
      const nose = b.x + b.chassis.length / 2;
      const at = (ahead: number, running: boolean) => {
        e.x = nose + ahead;
        e.y = b.y;
        e.ai.running = running;
        return botCommand(w, 'standard').throttle;
      };
      // Far ahead: after it (unless something it can't crush or would pay for is on its line).
      const far = at(BOT.chase.far + 60, true);
      if (far === 1) surged++;
      expect(far, `seed ${seed}`).toBeGreaterThanOrEqual(at(BOT.chase.far + 60, false));
      // On its tail: cruise, closing slowly; right behind it or level, brake to let it out ahead.
      expect(at((BOT.chase.near + BOT.chase.far) / 2, true), `seed ${seed}`).toBeLessThanOrEqual(0);
      expect(at(BOT.chase.near / 2, true), `seed ${seed}`).toBe(-1);
      expect(at(-20, true), `seed ${seed}`).toBe(-1);
      // Parked behind its wall, it is a fortress target: braked for, to shoot.
      expect(at(BOT.chase.near + 30, false), `seed ${seed}`).toBe(-1);
    }
    expect(surged).toBeGreaterThanOrEqual(4);
  });

  it('is a field unit in the service record, its own kind', () => {
    const field = RECOGNITION.find((g) => g.id === 'field')!;
    expect(field.kinds).toContain('mobilePost');
    expect(RECOGNITION.find((g) => g.id === 'fixed')!.kinds).toContain('commandPost');
  });

  it('is unarmed, slower than any hull’s cruise, and called out the first time it is met', () => {
    const def = ENEMIES.mobilePost;
    expect(def.weapon).toBeNull();
    expect(def.turrets).toBeUndefined();
    expect(def.callout).toEqual({ text: 'Mobile command post\nCatch it before it gets away', per: 'first' });
    expect(def.behavior).toMatchObject({ kind: 'getaway' });
    expect(DIRECTIVE.mobile).toBe(0.5);
  });
});
