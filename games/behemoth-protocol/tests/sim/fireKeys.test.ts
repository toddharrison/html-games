import { describe, expect, it } from 'vitest';
import { CHASSIS } from '../../src/content/chassis';
import type { Upgrades } from '../../src/content/upgrades';
import type { Binding, FireKey } from '../../src/content/weapons';
import { loadoutOf } from '../../src/dev/scenario';
import { FIRE_KEY_DIRS } from '../../src/input/gamepad';
import { demoCommand } from '../../src/input/demoBot';
import { parseRun, serializeRun } from '../../src/save/runSave';
import { fireKeysOf, firingBinding, IDLE_COMMAND, type PlayerCommand } from '../../src/sim/behemoth';
import { applyAction, bindingOf, openDepot, quote } from '../../src/sim/depot';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { SIM_DT } from '../../src/sim/loop';
import { practiceBehemoth } from '../../src/sim/practice';
import { newRun, restoreBehemoth, type RunState } from '../../src/sim/run';
import { fitChassis } from '../../src/sim/upgrades';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/** The fire keys 1 to 3 (the user, Dec 29, 2026; SPEC §4.3, §5.6): offered by the fire control's grade and the Auto link. */

const grade = (gen: 1 | 2 | 3, link: boolean): Upgrades => ({
  grades: gen > 1 ? { fireControl: gen as 2 | 3 } : {},
  mods: link ? { fireControl: { channel: 1 } } : {},
});

/** The six fire-control fits, as the depot can make them, and the keys each must offer. */
const FITS: [gen: 1 | 2 | 3, link: boolean, keys: FireKey[]][] = [
  [1, false, []],
  [1, true, ['key1']],
  [2, false, ['key1']],
  [2, true, ['key1', 'key2']],
  [3, false, ['key1', 'key2']],
  [3, true, ['key1', 'key2', 'key3']],
];

/** A quiet battle on a Class II with this fire control. */
function battle(gen: 1 | 2 | 3 = 2, link = false): World {
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 16, behemoth: newRun(1, 'class2', [], {}, [], grade(gen, link)).behemoth });
  w.encounter.off = true;
  hush(w);
  return w;
}

/** Player shots per slot over a few seconds. */
function shots(w: World, seconds: number, cmd: Partial<PlayerCommand> = {}): Record<string, number> {
  const out: Record<string, number> = {};
  const b = w.behemoth;
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 150, aimY: b.y, ...cmd });
    for (const ev of w.events) if (ev.type === 'fire' && ev.owner === 'player' && ev.slot) out[ev.slot] = (out[ev.slot] ?? 0) + 1;
    w.events.length = 0;
  }
  return out;
}

/** A target that holds still and never shoots back. */
function dummy(w: World, x: number, y: number): Enemy {
  const e = spawnEnemy(w, 'lightTank', x, y);
  e.def = { ...e.def, maxSpeed: 0, accel: 0, fireRange: 0, hp: 1e6 };
  e.hp = 1e6;
  e.vx = 0;
  return e;
}

const hp = (w: World, id: string) => w.behemoth.hardpoints.find((h) => h.slot.id === id)!;

/** A run at a depot with money and actions to spare, its fire control at this grade. */
function atDepot(gen: 1 | 2 | 3, link: boolean): RunState {
  const run = newRun(3, 'class2', [], {}, [], grade(gen, link));
  return { ...run, battle: 1, next: 'depot', salvage: 5000, depot: openDepot({ seed: run.seed, battle: 1 }, run.behemoth) };
}

describe('the keys a fire control offers', () => {
  it('none at Gen 1, one at Gen 2, two at Gen 3, and the Auto link one more, in order', () => {
    for (const [gen, link, keys] of FITS) {
      expect(fireKeysOf(fitChassis(CHASSIS.class2, grade(gen, link))), `Gen ${gen}${link ? ' + Auto link' : ''}`).toEqual(keys);
      // The same on the hull a battle is fought with.
      expect(fireKeysOf(battle(gen, link).behemoth.chassis)).toEqual(keys);
    }
  });

  it('leave what the grades and the Auto link gave before as they were', () => {
    for (const [gen, link] of FITS) {
      const c = fitChassis(CHASSIS.class2, grade(gen, link)).fireControl;
      expect(c.channels).toBe(CHASSIS.class2.fireControl.channels + (gen - 1) + (link ? 1 : 0));
    }
  });
});

describe('a weapon on a fire key', () => {
  it('fires while its key is held, and not otherwise', () => {
    const w = battle(2);
    const b = w.behemoth;
    hp(w, 'prow').binding = 'key1';
    dummy(w, b.x + 120, b.y);
    const aim = { aimX: b.x + 120, aimY: b.y };
    expect(shots(w, 1, aim).prow).toBeUndefined();
    expect(shots(w, 1, { ...aim, fireSecondary: true, fireMain: true, fireMissile: true, fireKey2: true, fireKey3: true }).prow).toBeUndefined();
    expect(shots(w, 2, { ...aim, fireKey1: true }).prow).toBeGreaterThan(3);
  });

  it('two L guns on one key ripple, as on any trigger', () => {
    const run = newRun(1, 'class2', ['dorsalRing'], { dorsalRing: 'heavyCannon' }, [], grade(3, false));
    const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 16, behemoth: run.behemoth });
    w.encounter.off = true;
    hush(w);
    hp(w, 'turret').binding = 'key2';
    hp(w, 'dorsalRing').binding = 'key2';
    const first = shots(w, SIM_DT, { fireKey2: true });
    expect((first.turret ?? 0) + (first.dorsalRing ?? 0)).toBe(1);
    const later = shots(w, 6, { fireKey2: true });
    expect(later.turret).toBeGreaterThan(0);
    expect(later.dorsalRing).toBeGreaterThan(0);
  });

  it('falls back to its default trigger with the fire control destroyed, and comes back once it is repaired', () => {
    const w = battle(2);
    const b = w.behemoth;
    const prow = hp(w, 'prow');
    prow.binding = 'key1';
    const e = dummy(w, b.x + 200, b.y);
    const aim = { aimX: e.x, aimY: e.y };
    b.fireControl.hp = 0;
    expect(firingBinding(b, prow)).toBe('rmb');
    expect(shots(w, 0.5, { ...aim, fireKey1: true }).prow).toBeUndefined();
    expect(shots(w, 0.5, { ...aim, fireSecondary: true }).prow).toBeGreaterThan(0);
    b.fireControl.hp = b.fireControl.max;
    expect(firingBinding(b, prow)).toBe('key1');
    expect(shots(w, 0.5, { ...aim, fireSecondary: true }).prow).toBeUndefined();
    expect(shots(w, 0.5, { ...aim, fireKey1: true }).prow).toBeGreaterThan(0);
  });

  it('on a key the fire control does not offer, fires on its default trigger instead', () => {
    // A stock fire control offers none; a Gen 2 offers key 1 only.
    for (const [gen, key] of [[1, 'key1'], [2, 'key2'], [3, 'key3']] as const) {
      const w = battle(gen);
      const b = w.behemoth;
      const prow = hp(w, 'prow');
      prow.binding = key;
      expect(firingBinding(b, prow), `Gen ${gen} ${key}`).toBe('rmb');
      dummy(w, b.x + 120, b.y);
      const aim = { aimX: b.x + 120, aimY: b.y };
      expect(shots(w, 1, { ...aim, fireKey1: true, fireKey2: true, fireKey3: true }).prow).toBeUndefined();
      expect(shots(w, 1, { ...aim, fireSecondary: true }).prow).toBeGreaterThan(0);
    }
    // With the Auto link the Gen 3's key 3 is there.
    const linked = battle(3, true);
    hp(linked, 'prow').binding = 'key3';
    expect(firingBinding(linked.behemoth, hp(linked, 'prow'))).toBe('key3');
  });
});

describe('fire keys at the depot', () => {
  it('only the keys the fitted fire control offers, free, and stored as a key', () => {
    const bind = (binding: Binding) => ({ kind: 'bind' as const, slot: 'prow', binding });
    expect(quote(atDepot(1, false), bind('key1'))).toEqual({ ok: false, reason: 'No fire key' });
    expect(quote(atDepot(2, false), bind('key1'))).toEqual({ ok: true, salvage: 0, actions: 0 });
    expect(quote(atDepot(2, false), bind('key2'))).toEqual({ ok: false, reason: 'No fire key' });
    expect(quote(atDepot(3, true), bind('key3'))).toEqual({ ok: true, salvage: 0, actions: 0 });
    // Point defense still goes on Auto alone.
    expect(quote(atDepot(3, true), { kind: 'bind', slot: 'pd', binding: 'key1' })).toEqual({ ok: false, reason: 'Not allowed' });
    const run = applyAction(atDepot(2, false), bind('key1'));
    expect(bindingOf(run.behemoth, 'prow')).toBe('key1');
    expect(run.salvage).toBe(5000);
  });
});

describe('no auto group switches', () => {
  it('the fire keys held change nothing on a hull with none bound: every auto weapon fires as it would', () => {
    for (const seed of [1, 2, 3]) {
      const play = (keys: boolean) => {
        const w = createWorld({ seed, frameWidth: 480, fieldRows: 16, behemoth: newRun(seed, 'class2', [], {}, [], grade(3, true)).behemoth });
        w.encounter.off = true;
        const b = w.behemoth;
        dummy(w, b.x + 30, b.y - 50);
        dummy(w, b.x + 30, b.y + 50);
        return shots(w, 3, keys ? { fireKey1: true, fireKey2: true, fireKey3: true } : {});
      };
      const held = play(true);
      expect(held, `seed ${seed}`).toEqual(play(false));
      expect(held.flankL).toBeGreaterThan(0);
      expect(held.flankR).toBeGreaterThan(0);
    }
  });

  it("the pad's D-pad up, right, and down are the keys 1, 2, and 3; left is none of them", () => {
    expect(FIRE_KEY_DIRS).toEqual(['up', 'right', 'down']);
  });
});

describe('the autopilot', () => {
  it('fires a weapon on a key as on the trigger it defaults to: the battle plays as with it on that trigger', { timeout: 20000 }, () => {
    for (const seed of [2, 5, 9]) {
      const play = (key: boolean) => {
        const w = createWorld({ seed, frameWidth: 324, fieldRows: 36, behemoth: newRun(seed, 'class2', [], {}, [], grade(2, false)).behemoth });
        if (key) hp(w, 'prow').binding = 'key1';
        const seen: { key: boolean; rmb: boolean }[] = [];
        let prow = 0;
        for (let i = 0; i < 60 * 20 && !w.behemoth.destroyed; i++) {
          const cmd = demoCommand(w);
          seen.push({ key: cmd.fireKey1, rmb: cmd.fireSecondary });
          stepWorld(w, cmd);
          prow += w.events.filter((e) => e.type === 'fire' && e.owner === 'player' && e.slot === 'prow').length;
          w.events.length = 0;
        }
        return { seen, prow, x: w.behemoth.x, y: w.behemoth.y, kills: w.stats.kills };
      };
      const keyed = play(true);
      const plain = play(false);
      expect(keyed.prow, `seed ${seed}`).toBeGreaterThan(0);
      expect(keyed.prow).toBe(plain.prow);
      expect([keyed.x, keyed.y, keyed.kills]).toEqual([plain.x, plain.y, plain.kills]);
      // Key 1 held exactly when the plain hull's RMB was; the plain hull never holds a key.
      expect(keyed.seen.map((s) => s.key)).toEqual(plain.seen.map((s) => s.rmb));
      expect(plain.seen.some((s) => s.key)).toBe(false);
    }
  });
});

describe('fire keys in the practice URL and the run save', () => {
  it('?bindings= takes a key, kept whether or not the fire control offers it', () => {
    const at = (q: string) => practiceBehemoth(loadoutOf(new URLSearchParams(q)));
    const offered = at('grades=fireControl:3&mods=fireControl.channel:1&bindings=prow:key1,spine:key3');
    expect(bindingOf(offered, 'prow')).toBe('key1');
    expect(bindingOf(offered, 'spine')).toBe('key3');
    // A stock fire control: kept, and in battle it falls back.
    const stock = at('bindings=prow:key2');
    expect(bindingOf(stock, 'prow')).toBe('key2');
    const b = restoreBehemoth(stock, 0, 0);
    expect(firingBinding(b, b.hardpoints.find((h) => h.slot.id === 'prow')!)).toBe('rmb');
  });

  it('a key binding saves and loads; a save with only the bindings from before loads as it was', () => {
    const keyed = applyAction(atDepot(2, false), { kind: 'bind', slot: 'prow', binding: 'key1' });
    expect(parseRun(serializeRun(keyed))).toEqual(keyed);
    expect(restoreBehemoth(keyed.behemoth, 0, 0).hardpoints.find((h) => h.slot.id === 'prow')!.binding).toBe('key1');
    // 0.38's bindings, every kind of them: the same save version, read as it was written.
    let old = atDepot(1, true);
    for (const [slot, binding] of [['prow', 'lmb'], ['spine', 'rmb'], ['turret', 'space']] as const) old = applyAction(old, { kind: 'bind', slot, binding });
    old = applyAction(old, { kind: 'bind', slot: 'flankL', binding: 'rmb' });
    const text = serializeRun(old);
    expect(text).not.toMatch(/"key[123]"/);
    expect(parseRun(text)).toEqual(old);
  });
});
