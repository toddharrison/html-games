import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DEPOT_WEAPONS } from '../../src/content/depot';
import { OPEN_WEAPONS, TRIAL_IDS, TRIALS } from '../../src/content/trials';
import { WEAPONS, type RoundSpec, type WeaponId } from '../../src/content/weapons';
import { parseRecord } from '../../src/save/record';
import { parseRun, serializeRun } from '../../src/save/runSave';
import { applyAction, fits, openDepot, quote, type DepotAction } from '../../src/sim/depot';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { firePulse } from '../../src/sim/emp';
import { fireBurst } from '../../src/sim/fire';
import { practiceTrial } from '../../src/sim/practice';
import { damageEnemy } from '../../src/sim/projectiles';
import { shootRail } from '../../src/sim/rail';
import { arsenalOf, emptyRecord, mergeRecords, withCommendation, withWeapon } from '../../src/sim/record';
import { completeBattle, leaveDepot, newRun, type RunState } from '../../src/sim/run';
import { battleTrial } from '../../src/sim/trials';
import { createWorld, type World } from '../../src/sim/world';
import type { EnemyId } from '../../src/content/enemies';

/** Field trials (SPEC §9.2): what is open, what a depot lends, what counts, and what becomes of the loan. */

const START = arsenalOf(emptyRecord());

const fresh = (chassis: ChassisId = 'class2'): RunState => ({ ...newRun(5, chassis), arsenal: structuredClone(START) });
const atDepot = (run: RunState, key = 1, sector = 0): RunState => ({ ...run, battle: 1, next: 'depot', salvage: 1000, depot: openDepot(run, run.behemoth, key, sector) });
const act = (run: RunState, a: DepotAction): RunState => {
  expect(quote(run, a)).toMatchObject({ ok: true });
  return applyAction(run, a);
};
const gun = (run: RunState, slot: string) => run.behemoth.hardpoints.find((h) => h.slot === slot)!;

/** A world with this weapon on trial and nothing else in it. */
const trialWorld = (weapon: WeaponId, have = 0): World => {
  const w = createWorld({ seed: 3, frameWidth: 324, fieldRows: 21, trial: { weapon, have } });
  w.enemies.length = 0;
  w.events.length = 0;
  return w;
};
const put = (w: World, id: EnemyId, dx = 100, dy = 0) => {
  const e = spawnEnemy(w, id, w.behemoth.x + dx, w.behemoth.y + dy);
  e.hidden = false;
  return e;
};
const round = (id: WeaponId) => WEAPONS[id].projectile as RoundSpec;

describe('the table', () => {
  it('places every weapon a depot sells: open from the start, or on trial, never both', () => {
    expect([...OPEN_WEAPONS, ...TRIAL_IDS].sort()).toEqual(Object.keys(DEPOT_WEAPONS).sort());
    expect(new Set([...OPEN_WEAPONS, ...TRIAL_IDS]).size).toBe(OPEN_WEAPONS.length + TRIAL_IDS.length);
  });

  it("opens all the Class II carries, and each ask names its goal's number", () => {
    for (const id of Object.values(CHASSIS.class2.loadout)) expect(OPEN_WEAPONS).toContain(id);
    for (const id of TRIAL_IDS) expect(TRIALS[id]!.ask, id).toMatch(new RegExp(`\\b${TRIALS[id]!.need}\\b`));
  });

  it("a hull the record has open brings its own guns", () => {
    expect(START.open).not.toContain('arcProjector');
    expect(arsenalOf(withCommendation(emptyRecord(), 'objectiveTaken', true)).open).toContain('arcProjector');
    for (const c of Object.values(CHASSIS)) {
      const all = arsenalOf({ ...emptyRecord(), earned: ['objectiveTaken', 'trainspotter', 'skirtChaser', 'directiveComplete', 'hardLine'].map((id) => ({ id: id as never, run: null })) });
      for (const id of Object.values(c.loadout)) expect(all.open, c.id).toContain(id);
    }
  });

  it('opening the Skimmer still authorizes the ballistic missile launcher it started with until Dec 26, 2026, on a new record and on one saved before, and its depots sell it', () => {
    expect(Object.values(CHASSIS.skimmer.loadout)).not.toContain('ballisticMissile');
    expect(START.open).not.toContain('ballisticMissile');
    // The siege howitzer it starts with now was open from the start, and still is.
    expect(OPEN_WEAPONS).toContain('siegeHowitzer');
    expect(START.open).toContain('siegeHowitzer');
    const opened = arsenalOf(withCommendation(emptyRecord(), 'skirtChaser', true));
    expect(opened.open).toContain('ballisticMissile');
    // A record as the game saved it before the change: the Skimmer opened by its commendation, nothing else.
    const saved = parseRecord(JSON.stringify({ version: 1, kills: { hovercraft: 10 }, earned: [{ id: 'skirtChaser', run: 4 }] }))!;
    expect(arsenalOf(saved).open).toContain('ballisticMissile');
    expect(arsenalOf(saved).open).toEqual(opened.open);
    // A run on that arsenal, in any hull, is sold it at its depots, as before.
    const run = { ...newRun(5, 'class2'), arsenal: arsenalOf(saved) };
    let sold = 0;
    for (let key = 1; key <= 60; key++) if (openDepot(run, run.behemoth, key, key % 5).stock.some((i) => i.weapon === 'ballisticMissile')) sold++;
    expect(sold).toBeGreaterThan(0);
    const closed = { ...newRun(5, 'class2'), arsenal: structuredClone(START) };
    for (let key = 1; key <= 60; key++) expect(openDepot(closed, closed.behemoth, key, key % 5).stock.map((i) => i.weapon)).not.toContain('ballisticMissile');
  });
});

describe('what a depot sells and lends', () => {
  it('sells only open weapons, of every size, in every sector', () => {
    const run = fresh();
    for (let key = 1; key <= 60; key++) {
      const d = openDepot(run, run.behemoth, key, key % 5);
      for (const i of d.stock) expect(START.open).toContain(i.weapon);
      expect(new Set(d.stock.map((i) => WEAPONS[i.weapon].size)).size).toBe(3);
      expect(new Set(d.stock.map((i) => i.weapon)).size).toBe(d.stock.length);
    }
  });

  it('without an arsenal everything is for sale and nothing is lent, as before trials', () => {
    const run = newRun(5);
    const d = openDepot(run, run.behemoth, 1);
    expect(d).not.toHaveProperty('trial');
    const seen = new Set(Array.from({ length: 200 }, (_, k) => openDepot(run, run.behemoth, k, 3).stock.map((i) => i.weapon)).flat());
    expect(seen.size).toBe(Object.keys(DEPOT_WEAPONS).length);
  });

  it('lends the simplest first, one that fits the hull, and one already begun before another', () => {
    for (const hull of Object.keys(CHASSIS) as ChassisId[]) {
      const run = fresh(hull);
      for (let key = 1; key <= 20; key++) {
        const t = openDepot(run, run.behemoth, key).trial!;
        expect(run.behemoth.hardpoints.some((h) => fits(run.behemoth, h.slot, t.weapon)), `${hull} ${t.weapon}`).toBe(true);
        expect(TRIALS[t.weapon]!.tier).toBe(1);
      }
    }
    const begun: RunState = { ...fresh(), arsenal: { ...START, progress: { swarmPod: 4 } } };
    for (let key = 1; key <= 10; key++) expect(openDepot(begun, begun.behemoth, key).trial!.weapon).toBe('swarmPod');
  });

  it('lends nothing with every weapon open, or one already on loan', () => {
    const all: RunState = { ...newRun(5), arsenal: { open: [...OPEN_WEAPONS, ...TRIAL_IDS], progress: {} } };
    expect(openDepot(all, all.behemoth, 1).trial).toBeUndefined();
    const lent = practiceTrial(newRun(5), 'railgun', 0);
    expect(openDepot(lent, lent.behemoth, 1).trial).toBeUndefined();
  });
});

describe('the loan', () => {
  const offered = () => atDepot(practiceTrial(newRun(5), 'railgun', null));

  it('is free, takes no action, arrives whole and full, and the depot holds the old gun as it was', () => {
    const run = offered();
    gun(run, 'turret').hp = 7;
    const lent = act(run, { kind: 'borrow', slot: 'turret' });
    expect([lent.salvage, lent.depot!.actions]).toEqual([run.salvage, run.depot!.actions]);
    expect(gun(lent, 'turret').weapon).toBe('railgun');
    expect(gun(lent, 'turret').hp).toBeGreaterThan(7);
    expect(lent.loan).toMatchObject({ weapon: 'railgun', slot: 'turret', held: { weapon: 'heavyCannon', hp: 7 } });
    const back = act(lent, { kind: 'returnLoan' });
    expect(back.behemoth).toEqual(run.behemoth);
    expect(back.loan).toBeNull();
    // Still on offer here.
    expect(quote(back, { kind: 'borrow', slot: 'turret' })).toMatchObject({ ok: true });
  });

  it("can't be sold, covered, or kept before its trial is passed", () => {
    const lent = act(offered(), { kind: 'borrow', slot: 'turret' });
    expect(quote(lent, { kind: 'remove', slot: 'turret' })).toEqual({ ok: false, reason: 'On loan' });
    const stock = lent.depot!.stock.findIndex((i) => WEAPONS[i.weapon].size === 'L');
    expect(quote(lent, { kind: 'install', slot: 'turret', stock })).toEqual({ ok: false, reason: 'On loan' });
    expect(quote(lent, { kind: 'keepLoan' })).toEqual({ ok: false, reason: 'Trial not passed' });
    expect(quote(offered(), { kind: 'borrow', slot: 'prow' })).toEqual({ ok: false, reason: 'Wrong size' });
  });

  it("can't be sold with the mount it is on", () => {
    const run = atDepot(practiceTrial(newRun(5, 'class2', ['sponsonL']), 'flakCannon', null));
    const lent = act(run, { kind: 'borrow', slot: 'sponsonL' });
    expect(quote(lent, { kind: 'removeAddon', addon: 'sponsonL' })).toEqual({ ok: false, reason: 'On loan' });
    expect(act(lent, { kind: 'returnLoan' }).behemoth).toEqual(run.behemoth);
  });

  it('stays on past a depot until its trial is passed; then it goes back on rolling out', () => {
    const lent = act(offered(), { kind: 'borrow', slot: 'turret' });
    const on = leaveDepot(lent);
    expect(on.loan?.weapon).toBe('railgun');
    const passed = atDepot(practiceTrial(newRun(5), 'railgun', 3));
    const gone = leaveDepot(passed);
    expect(gone.loan).toBeNull();
    expect(gun(gone, 'turret').weapon).toBe('heavyCannon');
  });

  it('once passed, the depot offers the next trial, to be taken when the loan is settled', () => {
    const run: RunState = { ...fresh(), arsenal: { ...START, progress: { flakCannon: 5 } } };
    const first = act(atDepot(run), { kind: 'borrow', slot: 'prow' });
    const w = trialWorld('flakCannon', 5);
    damageEnemy(w, put(w, 'infantry'), round('flakCannon'), 9999, 'splash');
    const back = atDepot(completeBattle({ ...leaveDepot(first), next: 'battle' }, w), 2);
    const next = back.depot!.trial!.weapon;
    expect(next).not.toBe('flakCannon');
    const slot = back.behemoth.hardpoints.find((h) => fits(back.behemoth, h.slot, next))!.slot;
    expect(quote(back, { kind: 'borrow', slot })).toEqual({ ok: false, reason: 'One on loan' });
    expect(act(act(back, { kind: 'returnLoan' }), { kind: 'borrow', slot }).loan!.weapon).toBe(next);
  });

  it('once passed, is kept for half its price less what the held gun sells for, and no action', () => {
    const passed = atDepot(practiceTrial(newRun(5), 'railgun', 3));
    const q = quote(passed, { kind: 'keepLoan' });
    const sold = quote(atDepot(newRun(5)), { kind: 'remove', slot: 'turret' });
    expect(q.ok && sold.ok && q.salvage).toBe(Math.ceil(DEPOT_WEAPONS.railgun!.price / 2) + (sold.ok ? sold.salvage : 0));
    expect(quote({ ...passed, salvage: 0 }, { kind: 'keepLoan' })).toEqual({ ok: false, reason: 'Not enough salvage' });
    const kept = act(passed, { kind: 'keepLoan' });
    expect(kept.depot!.actions).toBe(passed.depot!.actions);
    expect(gun(leaveDepot(kept), 'turret').weapon).toBe('railgun');
    expect(kept.loan).toBeNull();
  });

  it('is saved with the run; a save from before trials still loads, and a broken loan does not', () => {
    const lent = act(offered(), { kind: 'borrow', slot: 'turret' });
    const at = { ...lent, next: 'map' as const };
    expect(parseRun(serializeRun(at))).toEqual(at);
    expect(parseRun(serializeRun(newRun(5)))).toEqual(newRun(5));
    expect(parseRun(serializeRun({ ...at, loan: { ...at.loan!, weapon: 'swarmPod' } }))).toBeNull();
    expect(parseRun(serializeRun({ ...at, arsenal: { open: ['raygun' as WeaponId], progress: {} } }))).toBeNull();
  });
});

describe('what counts', () => {
  it("only the trial weapon's own kills, of what its goal names", () => {
    const w = trialWorld('flakCannon');
    const kill = (id: EnemyId, by: WeaponId) => damageEnemy(w, put(w, id), round(by), 9999, 'splash');
    kill('infantry', 'flakCannon');
    kill('hovercraft', 'flakCannon');
    expect(w.trial!.have).toBe(2);
    kill('infantry', 'apGuns');
    kill('heavyTank', 'flakCannon');
    destroyEnemy(w, put(w, 'infantry'), 'blast');
    expect(w.trial!.have).toBe(2);
  });

  it('a slug through two enemies, not one through one', () => {
    const w = trialWorld('railgun');
    // Over open ground, whatever the seed put there.
    w.terrain.blocksShotAt = () => false;
    const b = w.behemoth;
    put(w, 'siegeTank', 60);
    shootRail(w, WEAPONS.railgun, b.x, b.y, 0, { slot: 'turret', spreadMul: 0 });
    expect(w.trial!.have).toBe(0);
    put(w, 'siegeTank', 120);
    shootRail(w, WEAPONS.railgun, b.x, b.y, 0, { slot: 'turret', spreadMul: 0 });
    expect(w.trial!.have).toBe(1);
  });

  it('enemies set burning that were not, and vehicles caught by a pulse', () => {
    const w = trialWorld('thermobaric');
    put(w, 'infantry', 100);
    put(w, 'infantry', 104);
    const spec = round('thermobaric');
    const burn = { dps: 1, duration: 3 };
    fireBurst(w, w.behemoth.x + 100, w.behemoth.y, 30, burn, undefined, spec);
    fireBurst(w, w.behemoth.x + 100, w.behemoth.y, 30, burn, undefined, spec);
    expect(w.trial!.have).toBe(2);
    const p = trialWorld('empEmitter');
    put(p, 'lightTank', 40);
    put(p, 'heavyTank', -40);
    put(p, 'infantry', 30);
    firePulse(p, WEAPONS.empEmitter, p.behemoth.x, p.behemoth.y, 'prow');
    expect(p.trial!.have).toBe(2);
  });

  it('stops at the goal, says so once, and the run and its record take what the battle counted', () => {
    const w = trialWorld('beamLaser', 6);
    for (let i = 0; i < 4; i++) damageEnemy(w, put(w, 'infantry'), round('beamLaser'), 9999, 'splash');
    expect(w.trial).toMatchObject({ from: 6, have: 8, need: 8 });
    expect(w.events.filter((e) => e.type === 'trialPassed')).toEqual([{ type: 'trialPassed', weapon: 'beamLaser' }]);
    const run = practiceTrial(newRun(5), 'beamLaser', 6);
    const after = completeBattle(run, w);
    expect(after.arsenal!.open).toContain('beamLaser');
    expect(after.arsenal!.progress.beamLaser).toBe(8);
    expect(battleTrial(run)).toEqual({ weapon: 'beamLaser', have: 6 });
    expect(battleTrial(after)).toBeNull();
  });
});

describe('the record', () => {
  it('two copies keep the larger count and every weapon either authorized', () => {
    const a = { ...withWeapon(emptyRecord(), 'railgun', true), trials: { swarmPod: 3 } };
    const b = { ...withWeapon(emptyRecord(), 'coilgun', true), trials: { swarmPod: 5, teslaCoil: 1 } };
    const m = mergeRecords(a, b);
    expect(m.trials).toEqual({ swarmPod: 5, teslaCoil: 1 });
    expect(m.authorized.map((x) => x.id)).toEqual(['railgun', 'coilgun']);
  });
});
