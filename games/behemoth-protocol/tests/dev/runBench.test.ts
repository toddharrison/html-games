import { describe, expect, it, vi } from 'vitest';
import type { DepotAction } from '../../src/sim/depot';
import type { RunState } from '../../src/sim/run';
import { BOT_STYLES } from '../../src/content/botStyles';
import { CHASSIS } from '../../src/content/chassis';
import { RUN } from '../../src/content/tuning';
import { battleLayout, RESOLUTION } from '../../src/config';
import { TILE } from '../../src/render/views/tileFrames';
import { DOCTRINE_IDS, DOCTRINES } from '../../src/content/doctrines';
import { apcTallyReport, benchReport, fixedTallyReport, jeepTallyReport, newTally, PURSUIT_BENCH, regimentTallyReport, runBench, tallyReport, tallyStep, withBenchPatch, type BenchPatch } from '../../src/dev/bench';
import { benchPost, benchRun, INCOMES, postReport, RUN_FIELD, runBenchReport, runTallyReport, SPEND_OF, SPENDS, type RunResult } from '../../src/dev/runBench';
import { DEMO, demoRun } from '../../src/scenes/demo';
import { currentBattle } from '../../src/sim/run';
import { createWorld, stepWorld } from '../../src/sim/world';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { WEAPONS, type MissileSpec, type RoundSpec, type ShellSpec } from '../../src/content/weapons';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { devApc, devJeep, devRegiment } from '../../src/sim/dev';
import { damageEnemy } from '../../src/sim/projectiles';
import { POINT_DEFENSE_SHOT, spawnProjectile } from '../../src/sim/weapons';

/**
 * The books test spends whatever the run policy does: with `spender.on`, the depot step is this
 * file's own, which buys what it can (repairs, rearming, a gun), hands an action back, and out of
 * actions buys one more (once a depot), so every kind of entry is exercised. The other tests play the real policy.
 */
const spender = vi.hoisted(() => ({ on: false }));
vi.mock('../../src/input/botRun', async (original) => {
  const real = await original<typeof import('../../src/input/botRun')>();
  const { quote } = await import('../../src/sim/depot');
  const step = (run: RunState): { action: DepotAction; why: string } | null => {
    const d = run.depot!;
    const wants: DepotAction[] = [
      { kind: 'repair', component: 'treads' },
      { kind: 'repairArmor' },
      { kind: 'rearmAll' },
      ...(d.actions > 2 ? [{ kind: 'trade' } as const] : []),
      ...d.stock.flatMap((_, stock) => run.behemoth.hardpoints.map((h): DepotAction => ({ kind: 'install', slot: h.slot, stock }))),
      ...(d.actions === 0 && !d.bought ? [{ kind: 'buyAction' } as const] : []),
    ];
    const action = wants.find((a) => quote(run, a).ok);
    return action ? { action, why: 'test' } : null;
  };
  return { ...real, botDepotStep: (run: RunState, style: Parameters<typeof real.botDepotStep>[1]) => (spender.on ? step(run) : real.botDepotStep(run, style)) };
});

/** A short run: one sector, battles cut off at 40 s, so it ends fast whatever the bot does. */
const SHORT = { sectors: 1, cap: 40 } as const;

const sum = (rec: Record<string, number>) => Object.values(rec).reduce((t, v) => t + v, 0);

describe('the run bench', () => {
  it('fights on the real battle field: the default resolution, 21 rows across', () => {
    const layout = battleLayout(RESOLUTION, TILE);
    expect(RUN_FIELD).toEqual({ frameWidth: RESOLUTION.height, fieldRows: layout.fieldTiles });
    expect(RUN_FIELD.fieldRows).toBe(21);
  });

  it('plays a short run to an end with a cause, and the table has a line a hull and style', { timeout: 30_000 }, () => {
    const a = benchRun({ seed: 3, hull: 'class2', style: 'standard', ...SHORT });
    const b = benchRun({ seed: 3, hull: 'lance', style: 'aggressive', ...SHORT });
    for (const r of [a, b]) {
      expect(['won', 'failed', 'drive', 'reactor', 'cutoff']).toContain(r.end);
      expect(r.summary.sectors).toBe(1);
    }
    const report = runBenchReport([a, b]);
    for (const r of [a, b]) {
      const lines = report.split('\n').filter((l) => l.startsWith(CHASSIS[r.hull].name.padEnd(13) + BOT_STYLES[r.style].name));
      // One in the ends table, one in the salvage table.
      expect(lines).toHaveLength(2);
      expect(lines[0]).toMatch(/^\S.*?\s1\s+[01]\s+\|/);
    }
  });

  it('is deterministic: the same seed, hull, style, difficulty, and length give the same run', { timeout: 30_000 }, () => {
    const opts = { seed: 11, hull: 'strider', style: 'cautious', difficulty: 'easy', ...SHORT } as const;
    const first = benchRun(opts);
    expect(benchRun(opts)).toEqual(first);
    expect(runBenchReport([benchRun(opts)])).toBe(runBenchReport([first]));
  });

  it('books add up: each class of spending is the quoted prices of the actions applied, and salvage never goes below zero', { timeout: 180_000 }, () => {
    // Seeds are played, both hulls a seed, until the spender has been seen to spend salvage at a depot, trade,
    // and buy an action (which run first does all three hangs on how its battles go, and so on the ground
    // and the machine's arithmetic); every run played is checked.
    spender.on = true;
    const runs: RunResult[] = [];
    const did = (rs: RunResult[]) => rs.some((r) => r.actions.some((a) => a.salvage > 0)) && rs.some((r) => r.income.traded > 0) && rs.some((r) => r.spent.actions > 0);
    for (let seed = 1; seed <= 12 && !did(runs); seed++) for (const hull of ['class2', 'carrier'] as const) runs.push(benchRun({ seed, hull, style: 'standard', sectors: 1, cap: 300 }));
    spender.on = false;
    // The spender reached a depot and spent.
    expect(runs.some((r) => r.actions.some((a) => a.salvage > 0))).toBe(true);
    expect(runs.some((r) => r.income.traded > 0)).toBe(true);
    expect(runs.some((r) => r.spent.actions > 0)).toBe(true);
    for (const r of runs) {
      // What the table says went on each class (its salvage line, one run: the means are the run's).
      const line = runBenchReport([r]).split('\n').filter((l) => l.startsWith(CHASSIS[r.hull].name.padEnd(13)))[1]!;
      expect(line.split('|')[1]!.trim().split(/\s+/).map(Number)).toEqual([sum(r.spent), ...SPENDS.map((k) => r.spent[k])]);
      expect(r.lowest).toBeGreaterThanOrEqual(0);
      expect(r.left).toBeGreaterThanOrEqual(0);
      // Every salvage change is counted once: what came in less what went out is what's left.
      expect(RUN.startSalvage + sum(r.income) - sum(r.spent)).toBeCloseTo(r.left, 6);
      // The depot's share of each class is the quotes of the actions that cost something.
      for (const k of SPENDS.filter((s) => s !== 'events')) {
        const quoted = r.actions.filter((a) => a.kind !== 'trade' && a.salvage > 0 && SPEND_OF[a.kind] === k).reduce((t, a) => t + a.salvage, 0);
        expect(r.spent[k]).toBe(quoted);
      }
      const paidOut = r.actions.filter((a) => a.kind !== 'trade' && a.salvage < 0).reduce((t, a) => t - a.salvage, 0);
      expect(r.income.sold).toBe(paidOut);
      for (const k of INCOMES) expect(r.income[k]).toBeGreaterThanOrEqual(0);
    }
  });

  it('the battle bench with no style is the standard style', { timeout: 30_000 }, () => {
    expect(runBench({ count: 1, seconds: 3 })).toEqual(runBench({ count: 1, seconds: 3, style: 'standard' }));
  });
});

/** Sappers out of every doctrine's mix: the bench's "before". */
const NO_SAPPERS: BenchPatch = { doctrines: Object.fromEntries(DOCTRINE_IDS.map((d) => [d, { mix: { sappers: 0 } }])) };

describe('the benches\u2019 patch, mode, doctrine, and tally', () => {
  it('a patch is deep-merged into the tables while the bench plays, and put back after, even if it throws', () => {
    const before = JSON.stringify(DOCTRINES);
    const inside = withBenchPatch({ ...NO_SAPPERS, tuning: { RUN: { startSalvage: 7 } } }, () => ({ sappers: DOCTRINE_IDS.map((d) => DOCTRINES[d].mix.sappers), infantry: DOCTRINES.combined.mix.infantry, salvage: RUN.startSalvage }));
    expect(inside.sappers).toEqual(DOCTRINE_IDS.map(() => 0));
    expect(inside.infantry).toBeGreaterThan(0);
    expect(inside.salvage).toBe(7);
    expect(JSON.stringify(DOCTRINES)).toBe(before);
    expect(RUN.startSalvage).not.toBe(7);
    // A key the table didn't have is taken out again.
    expect(DOCTRINES.raiders.mix.artillery).toBeUndefined();
    withBenchPatch({ doctrines: { raiders: { mix: { artillery: 1 } } } }, () => expect(DOCTRINES.raiders.mix.artillery).toBe(1));
    expect('artillery' in DOCTRINES.raiders.mix).toBe(false);
    expect(() => withBenchPatch(NO_SAPPERS, () => { throw new Error('boom'); })).toThrow('boom');
    expect(JSON.stringify(DOCTRINES)).toBe(before);
    expect(() => withBenchPatch({ units: {} } as BenchPatch, () => 0)).toThrow('no table "units"');
    expect(withBenchPatch(undefined, () => 3)).toBe(3);
  });

  it('with the sappers patched out no team is fielded: a run plays the same twice, and differently from one with them', { timeout: 120_000 }, () => {
    const opts = { seed: 4, hull: 'class2', style: 'standard', sectors: 1, cap: 120 } as const;
    const out = withBenchPatch(NO_SAPPERS, () => benchRun(opts));
    expect(withBenchPatch(NO_SAPPERS, () => benchRun(opts))).toEqual(out);
    expect(out.tallies.every((t) => t.aboard + t.hullCharges + t.groundCharges === 0)).toBe(true);
    const battles = withBenchPatch(NO_SAPPERS, () => runBench({ count: 3, seconds: 40, doctrine: 'entrenched' }));
    expect(battles.every((r) => r.tally.groundCharges === 0)).toBe(true);
    // The tables are back: the same battles with sappers in them are other battles.
    expect(runBench({ count: 3, seconds: 40, doctrine: 'entrenched' })).not.toEqual(battles);
  });

  it('a mode asked for is every battle\u2019s, at its ordinary length on the real field; none is the clips\u2019 own as before', { timeout: 30_000 }, () => {
    const rows = runBench({ count: 3, seconds: 3, mode: 'breach' });
    expect(rows.map((r) => r.clip.mode)).toEqual(['breach', 'breach', 'breach']);
    expect(rows.every((r) => r.clip.battleLength === undefined && r.pursuit === null)).toBe(true);
    expect(benchReport(rows).split('\n').slice(1, 4).every((l) => l.includes('breach'))).toBe(true);
    expect(PURSUIT_BENCH.field).toEqual(RUN_FIELD);
    const plain = runBench({ count: 3, seconds: 3 });
    expect(plain.map((r) => r.clip.mode)).toEqual(['assault', 'chase', 'breach']);
    expect(runBench({ count: 3, seconds: 3, mode: null, doctrine: null })).toEqual(plain);
  });

  it('a doctrine asked for replaces each clip\u2019s own and nothing else', { timeout: 30_000 }, () => {
    const [plain] = runBench({ count: 1, seconds: 20 });
    // The clip's own doctrine by name is the clip's battle as it was.
    const own = currentBattle(demoRun(plain!.clip)).doctrine;
    expect(runBench({ count: 1, seconds: 20, doctrine: own })).toEqual([plain]);
    const other = DOCTRINE_IDS.find((d) => d !== own)!;
    const [row] = runBench({ count: 1, seconds: 20, doctrine: other });
    expect(row!.clip).toEqual(plain!.clip);
    expect(row).not.toEqual(plain);
  });

  it('a threat asked for is every battle\u2019s, and changes nothing else', { timeout: 30_000 }, () => {
    const plain = runBench({ count: 2, seconds: 10 });
    expect(plain.every((r) => r.clip.threat === DEMO.threat)).toBe(true);
    expect(runBench({ count: 2, seconds: 10, threat: DEMO.threat })).toEqual(plain);
    const rows = runBench({ count: 2, seconds: 10, threat: 7 });
    expect(rows.map((r) => r.clip)).toEqual(plain.map((r) => ({ ...r.clip, threat: 7 })));
    expect(rows).not.toEqual(plain);
    // A doctrine's battle too.
    expect(runBench({ count: 1, seconds: 1, doctrine: 'armoredFist', threat: 7 })[0]!.clip.threat).toBe(7);
  });

  it('the tally counts teams aboard, charges gone off, wall guns, batteries, and rounds the enemy shot down', () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
    const own = w.behemoth.hardpoints.find((h) => h.weapon?.projectile.kind === 'intercept')!.weapon!.id;
    const at = { x: 0, y: 0 };
    const gone = (enemy: 'gunEmplacement' | 'howitzerPit' | 'artillery' | 'infantry') => ({ type: 'enemyDestroyed', id: 1, enemy, ...at, cause: 'shot' }) as const;
    const stopped = (weapon: typeof own, hit: boolean) => ({ type: 'intercept', weapon, x0: 0, y0: 0, ...at, hit }) as const;
    w.events.push(
      { type: 'boarded', id: 1, component: 'turret', ...at },
      { type: 'chargeBlast', component: 'turret', ...at, destroyed: false },
      { type: 'chargeFired', charge: 2, ...at, radius: 24, by: 'hand' },
      { type: 'chargeFired', charge: 3, ...at, radius: 24, by: 'shot' },
      gone('gunEmplacement'),
      gone('howitzerPit'),
      gone('artillery'),
      gone('infantry'),
      // The hull's own point defense is not the enemy's; a miss stops nothing.
      stopped(own, true),
      stopped('convoyPd', true),
      stopped('convoyPd', false),
    );
    const t = newTally();
    tallyStep(w, t);
    expect(t).toEqual({ ...newTally(), aboard: 1, hullCharges: 1, groundCharges: 2, wallGuns: 2, batteries: 1, shotDown: 1 });
    const report = tallyReport([{ name: 'Class II', tallies: [t, newTally()] }]).split('\n');
    expect(report[0]).toBe('Sappers and guards, means a battle:');
    expect(report[1]!.trim().split(/\s{2,}/)).toEqual(['battles', 'aboard', 'on hull', 'on ground', 'wall guns', 'batteries', 'shot down']);
    expect(report[2]!.split(/\s{2,}/)).toEqual(['Class II', '2', '0.50', '0.50', '1.00', '1.00', '0.50', '0.50']);
  });

  it('the tally counts jump troops fielded and killed, what killed them, how long they lived, and what their rockets did', () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
    w.enemies.length = 0;
    const t = newTally();
    const step = () => {
      tallyStep(w, t);
      w.events.length = 0;
    };
    spawnEnemy(w, 'jumpTroops', w.behemoth.x + 60, w.behemoth.y + 60);
    const [a, b] = w.enemies;
    step();
    // One to point defense 2 s in, the other crushed a second later.
    w.time += 2;
    damageEnemy(w, a!, POINT_DEFENSE_SHOT, 1e3, 'top', 'shot', 'pointDefense');
    step();
    w.time += 1;
    destroyEnemy(w, b!, 'crushed');
    step();
    // A rocket that struck the hull, and a hit on it from something else.
    const p = spawnProjectile(w, 'enemy', WEAPONS.jumpRocket, w.behemoth.x + 60, w.behemoth.y, Math.PI);
    step();
    p.alive = false;
    w.events.push({ type: 'behemothHit', arc: 'right', damage: 8, x: p.x, y: p.y }, { type: 'behemothHit', arc: 'right', damage: 5, x: p.x + 9, y: p.y });
    step();
    expect(t).toMatchObject({ jumpPairs: 1, jumpSoldiers: 2, jumpKilled: 2, jumpLife: 2 + 3, jumpPairsDead: 1, jumpPairLife: 3, jumpPd: 1, jumpHunter: 0, jumpGround: 0, jumpCrushed: 1, jumpBlast: 0, jumpDamage: 8 });
    const report = tallyReport([{ name: 'Class II', tallies: [t] }]).split('\n');
    expect(report[4]).toBe('Jump troops, means a battle; lives in seconds, a soldier killed and a pair wiped out:');
    expect(report[5]!.trim().split(/\s{2,}/)).toEqual(['battles', 'pairs', 'soldiers', 'killed', 'by PD', 'hunters', 'ground fire', 'crushed', 'blast', 'rocket dmg', 'life', 'pair life']);
    expect(report[6]!.split(/\s{2,}/)).toEqual(['Class II', '1', '1.00', '2.00', '2.00', '1.00', '0.00', '0.00', '1.00', '0.00', '8.00', '2.5', '3.0']);
  });

  it('the tally counts radars fielded, their track, what killed them and when, and the lobbed shells and missiles that hit the hull', () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
    w.enemies.length = 0;
    const b = w.behemoth;
    const t = newTally();
    const step = () => {
      tallyStep(w, t);
      w.events.length = 0;
    };
    const a = spawnEnemy(w, 'mobileRadar', b.x + 120, b.y - 100);
    const c = spawnEnemy(w, 'mobileRadar', b.x + 140, b.y + 100);
    (a.ai.radar ??= {}).track = true;
    step();
    // One to a shell 4 s in, the other rammed a second later.
    w.time += 4;
    damageEnemy(w, a, WEAPONS.heavyCannon.projectile as ShellSpec, 1e3, 'top', 'shot');
    step();
    w.time += 1;
    destroyEnemy(w, c, 'crushed');
    step();
    // A battery's shell bursting beside the hull, a missile striking it, and a hit from something else.
    const shell = spawnProjectile(w, 'enemy', WEAPONS.batteryShells, b.x + 30, b.y, Math.PI);
    const missile = spawnProjectile(w, 'enemy', WEAPONS.launcherMissiles, b.x + 20, b.y, Math.PI);
    step();
    shell.alive = missile.alive = false;
    w.events.push(
      { type: 'explosion', x: shell.x, y: shell.y, radius: 14 },
      { type: 'behemothHit', arc: 'right', damage: 10, x: shell.x - 6, y: shell.y },
      { type: 'behemothHit', arc: 'right', damage: 9, x: missile.x, y: missile.y },
      { type: 'behemothHit', arc: 'right', damage: 5, x: b.x, y: b.y + 40 },
    );
    step();
    expect(t).toMatchObject({ radars: 2, radarKilled: 2, radarLife: 4 + 5, radarShell: 1, radarCrushed: 1, radarMissile: 0, radarGun: 0, lobbedHits: 1, lobbedDamage: 10, missileHits: 1, missileDamage: 9 });
    expect(t.radarTrack).toBeCloseTo(1 / 60);
    const report = tallyReport([{ name: 'Class II', tallies: [t] }]).split('\n');
    expect(report[8]).toBe('Mobile radars and the hits they aim, means a battle; life in seconds, a radar killed:');
    expect(report[9]!.trim().split(/\s{2,}/)).toEqual(['battles', 'radars', 'track s', 'killed', 'crushed', 'missiles', 'shells', 'guns', 'beams', 'other', 'lobbed hits', 'lobbed dmg', 'missile hits', 'missile dmg', 'life']);
    expect(report[10]!.split(/\s{2,}/)).toEqual(['Class II', '1', '2.00', '0.02', '2.00', '1.00', '0.00', '1.00', '0.00', '0.00', '0.00', '1.00', '10.00', '1.00', '9.00', '4.5']);
  });

  it('the tally counts each siege tank fielded, seen, and killed, what killed it, its life from first sight, and what each gun of it did to the hull', () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
    w.enemies.length = 0;
    const b = w.behemoth;
    const t = newTally();
    const step = () => {
      tallyStep(w, t);
      w.events.length = 0;
    };
    const siege = spawnEnemy(w, 'siegeTank', b.x + 150, b.y - 60);
    const twin = spawnEnemy(w, 'twinSiegeTank', b.x + 150, b.y + 60);
    const barrage = spawnEnemy(w, 'barrageTank', b.x + 250, b.y);
    siege.ai.sighted = twin.ai.sighted = true;
    step();
    // The twin's pair, the siege tank's cannon, and the barrage tank's pod and its rear gun (the siege tank's gun, the barrage tank's round).
    const from = (e: typeof siege, weapon: 'twinSiegeCannon' | 'siegeCannon' | 'barragePod' | 'siegeAutocannon', dy = 0) => spawnProjectile(w, 'enemy', WEAPONS[weapon], e.x - 15, e.y + dy, Math.PI);
    const pair = [from(twin, 'twinSiegeCannon', -3), from(twin, 'twinSiegeCannon', 3)];
    from(siege, 'siegeCannon');
    const missile = from(barrage, 'barragePod');
    const rear = from(barrage, 'siegeAutocannon', 4);
    step();
    // The barrage tank comes into view a second in; the pair strikes the hull and the trailer, the missile and the rear gun's round the hull, and something else the hull.
    w.time += 1;
    barrage.ai.sighted = true;
    for (const p of [...pair, missile, rear]) p.alive = false;
    w.events.push(
      { type: 'behemothHit', arc: 'right', damage: 26, x: pair[0]!.x, y: pair[0]!.y },
      { type: 'trailerHit', damage: 26, x: pair[1]!.x, y: pair[1]!.y },
      { type: 'behemothHit', arc: 'right', damage: 9, x: missile.x, y: missile.y },
      { type: 'behemothHit', arc: 'right', damage: 3, x: rear.x, y: rear.y },
      { type: 'behemothHit', arc: 'right', damage: 5, x: b.x, y: b.y + 40 },
    );
    step();
    // The twin to a missile 4 s after it was seen, the siege tank rammed 2 s later; the barrage tank lives.
    w.time += 3;
    damageEnemy(w, twin, WEAPONS.launcherMissiles.projectile as MissileSpec, 1e4, 'top', 'shot');
    step();
    w.time += 2;
    destroyEnemy(w, siege, 'crushed');
    step();
    const none = { crushed: 0, missile: 0, shell: 0, gun: 0, beam: 0, other: 0 };
    expect(t.tanks.siegeTank).toMatchObject({ ...none, fielded: 1, seen: 1, killed: 1, lives: [6], shots: 1, hits: 0, mainDamage: 0, rearDamage: 0, crushed: 1 });
    expect(t.tanks.twinSiegeTank).toMatchObject({ ...none, fielded: 1, seen: 1, killed: 1, lives: [4], shots: 2, hits: 2, mainDamage: 52, rearDamage: 0, missile: 1 });
    expect(t.tanks.barrageTank).toMatchObject({ ...none, fielded: 1, seen: 1, killed: 0, lives: [], shots: 2, hits: 2, mainDamage: 9, rearDamage: 3 });
    // A step's time in sight for each step it was alive and seen.
    expect(t.tanks.twinSiegeTank.inSight).toBeCloseTo(3 / 60);
    const report = tallyReport([{ name: 'Class II', tallies: [t, newTally()] }]).split('\n');
    expect(report.slice(12, 14).join(' ')).toBe(
      'Siege tanks, totals: battles with one; fielded, seen, killed, and by what; rounds fired and on the hull or the trailer; their damage a tank seen, by the main gun, the other turrets, and both, and a minute in sight; life in seconds from first sight, a tank killed:',
    );
    expect(report[14]!.trim().split(/\s{2,}/)).toEqual(['battles', 'with', 'fielded', 'seen', 'killed', 'crushed', 'missiles', 'shells', 'guns', 'beams', 'other', 'shots', 'hits', 'main dmg', 'rear dmg', 'dmg', 'dmg/min', 'life', 'range']);
    expect(report.slice(15).map((l) => l.split(/\s{2,}/)[1])).toEqual(['Siege tank', 'Twin siege tank', 'Barrage tank']);
    expect(report[16]!.split(/\s{2,}/)).toEqual(['Class II', 'Twin siege tank', '2', '1', '1', '1', '1', '0', '1', '0', '0', '0', '0', '2', '2', '52.0', '0.0', '52.0', '62400.0', '4.0', '4-4']);
  });

  it("the tally counts a heavy laser tower's lanes, beams, and beams on the hull, and its damage beside the other fixed guns'", () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
    w.encounter.off = true;
    w.behemoth.invulnerable = true;
    const b = w.behemoth;
    const e = spawnEnemy(w, 'laserTower', b.x + 320, b.y);
    e.cooldown = 0;
    e.turret = Math.PI;
    e.ai.sighted = true;
    const t = newTally();
    for (let i = 0; i < 60 * 4; i++) {
      stepWorld(w, IDLE_COMMAND);
      tallyStep(w, t);
      w.events.length = 0;
    }
    expect([t.lanes, t.beams, t.beamHits]).toEqual([1, 1, 1]);
    expect(t.fixed.laserTower).toMatchObject({ fielded: 1, onWall: 0, seen: 1, killed: 0, hits: 1, damage: (WEAPONS.towerLaser.projectile as { damage: number }).damage });
    expect(t.fixed.artillery.fielded).toBe(0);
    const report = fixedTallyReport([{ name: 'Class II', tallies: [t] }]).split('\n');
    expect(report[2]!.trim().split(/\s{2,}/)).toEqual(['battles', 'with', 'fielded', 'on wall', 'seen', 'killed', 'hits', 'dmg', 'dmg/min']);
    expect(report.slice(3, 7).map((l) => l.split(/\s{2,}/)[1])).toEqual(['Heavy laser tower', 'Field battery', 'Howitzer pit', 'Weapon tower']);
    expect(report[3]!.split(/\s{2,}/).slice(2, 8)).toEqual(['1', '1', '1', '0', '1', '0']);
    expect(report[7]).toContain('lanes 1, beams 1, on the hull 1');
  });

  it("the tally counts APCs fielded, seen, and killed, their loads, drops, and troops, and their own and their troops' damage beside the tanks' and the gun truck's", () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
    w.encounter.off = true;
    w.exitX = Infinity;
    w.enemies.length = 0;
    w.behemoth.invulnerable = true;
    devApc(w, 'run', { inside: ['infantry', 'sappers'], riders: 'jumpTroops' });
    const t = newTally();
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        stepWorld(w, IDLE_COMMAND);
        tallyStep(w, t);
        w.events.length = 0;
      }
    };
    run(60 * 20);
    expect(t.apc).toMatchObject({ fielded: 1, seen: 1, killed: 0, early: 0, drops: 1, teamsOut: 2, ridersDown: 2, thrown: 0, riderKills: 0, lostInside: 0 });
    expect(t.apc.inside).toEqual({ infantry: 1, weaponsTeam: 0, sappers: 1 });
    expect(t.apc.deck).toEqual({ infantry: 0, jumpTroops: 1 });
    expect(t.compared.apc).toMatchObject({ fielded: 1, seen: 1 });
    expect(t.compared.apc.hits).toBeGreaterThan(0);
    expect(t.compared.apc.damage).toBeGreaterThan(0);
    expect(t.apc.troopHits).toBeGreaterThan(0);
    expect(t.compared.heavyTank.fielded).toBe(0);
    // One killed loaded, before its drop: its teams lost inside, its riders thrown off.
    devApc(w, 'run', { inside: ['weaponsTeam'], riders: 'infantry' });
    run(1);
    destroyEnemy(w, w.enemies.find((e) => e.def.apc && e.alive && e.ai.apc!.phase === 'run')!, 'shot');
    run(1);
    expect(t.apc).toMatchObject({ fielded: 2, killed: 1, early: 1, discharged: 1, lostInside: 0, thrown: 1, drops: 1 });
    const report = apcTallyReport([{ name: 'Class II', tallies: [t] }]).split('\n');
    expect(report[2]!.trim().split(/\s{2,}/)).toEqual(['battles', 'with', 'fielded', 'seen', 'killed', 'early', 'drops', 'teams out', 'riders down', 'thrown', 'rider kills', 'discharged', 'lost inside', 'loads']);
    expect(report[3]!.split(/\s{2,}/).slice(1, 14)).toEqual(['1', '1', '2', '2', '1', '1', '1', '2', '2', '1', '0', '1', '0']);
    expect(report[3]).toContain('Infantry squad 1, Heavy weapons team 1, Sappers 1 / Infantry squad 1, Jump troops 1');
    expect(report.slice(8, 13).map((l) => l.split(/\s{2,}/)[1])).toEqual(['APC', 'Heavy tank', 'Light tank', 'Gun truck', 'APC troops']);
  });

  it("the tally counts infantry regiments fielded, seen, and wiped out, their riflemen and what killed them, their rifles' rounds and damage beside the squad's and the weapons team's", () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
    w.encounter.off = true;
    w.exitX = Infinity;
    w.enemies.length = 0;
    w.behemoth.invulnerable = true;
    w.behemoth.autoEnabled.fill(false);
    devRegiment(w, 'near');
    const t = newTally();
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        stepWorld(w, IDLE_COMMAND);
        tallyStep(w, t);
        w.events.length = 0;
      }
    };
    // Past the fan-out from its pack (about 7 s), firing from its line.
    run(60 * 9);
    const r = t.regiment;
    expect(r).toMatchObject({ fielded: 1, seen: 1, wiped: 0, men: 16, killed: 0 });
    expect(r.shots).toBeGreaterThan(0);
    expect(r.beside.infantryRegiment).toMatchObject({ fielded: 1, seen: 1 });
    expect(r.beside.infantryRegiment.hits).toBeGreaterThan(0);
    expect(r.beside.infantryRegiment.damage).toBeCloseTo(r.beside.infantryRegiment.hits * (WEAPONS.rifle.projectile as { damage: number }).damage, 6);
    // All but one shot by AP bullets, the last one crushed: one regiment wiped out, a life from its first sight.
    const men = w.enemies.filter((e) => e.alive && e.def.regiment);
    for (const e of men.slice(1)) damageEnemy(w, e, WEAPONS.apGuns.projectile as RoundSpec, 2, 'splash');
    destroyEnemy(w, men[0]!, 'crushed');
    run(1);
    expect(r).toMatchObject({ wiped: 1, killed: 16, by: { [WEAPONS.apGuns.name]: 15, crushed: 1 } });
    expect(r.lives).toHaveLength(1);
    expect(r.lives[0]!).toBeGreaterThan(0);
    const report = regimentTallyReport([{ name: 'Class II', tallies: [t, newTally()] }]).split('\n');
    expect(report[2]!.trim().split(/\s{2,}/)).toEqual(['battles', 'with', 'fielded', 'seen', 'wiped', 'men', 'killed', 'alive', 'shots', 'hits', 'on drones', 'dmg/seen', 'life', 'range']);
    expect(report[3]!.split(/\s{2,}/).slice(1, 9)).toEqual(['2', '1', '1', '1', '1', '16', '16', '0']);
    expect(report[6]).toContain(`${WEAPONS.apGuns.name} 15, crushed 1`);
    expect(report.slice(11, 14).map((l) => l.split(/\s{2,}/)[1])).toEqual(['Infantry regiment', 'Infantry squad', 'Heavy weapons team']);
  });

  it('the tally counts command jeeps fielded, seen, and killed and by what, the rounds of the units in their reach and out of it a unit-minute, and the hull damage of battles with one and without', () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
    w.encounter.off = true;
    w.exitX = Infinity;
    w.enemies.length = 0;
    w.behemoth.invulnerable = true;
    w.behemoth.autoEnabled.fill(false);
    devJeep(w, 'guns');
    const t = newTally();
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        stepWorld(w, IDLE_COMMAND);
        tallyStep(w, t);
        w.events.length = 0;
      }
    };
    run(60 * 8);
    const j = t.jeep;
    expect(j).toMatchObject({ fielded: 1, seen: 1, killed: 0 });
    expect(j.inTime).toBeGreaterThan(0);
    expect(j.inShots).toBeGreaterThan(0);
    expect(j.damage).toBeGreaterThan(0);
    const jeep = w.enemies.find((e) => e.def.command)!;
    damageEnemy(w, jeep, WEAPONS.apGuns.projectile as RoundSpec, 999, 'splash');
    run(1);
    expect(j).toMatchObject({ killed: 1, by: { [WEAPONS.apGuns.name]: 1 } });
    expect(j.lives).toHaveLength(1);
    expect(j.lives[0]!).toBeGreaterThan(0);
    // Without a live jeep every unit's time is out of reach.
    const inTime = j.inTime;
    run(60);
    expect(j.inTime).toBe(inTime);
    const report = jeepTallyReport([{ name: 'Class II', tallies: [t, newTally()] }]).split('\n');
    expect(report[2]!.trim().split(/\s{2,}/)).toEqual(['battles', 'with', 'fielded', 'seen', 'killed', 'rpm in', 'rpm out', 'dmg with', 'dmg w/o', 'life', 'range']);
    expect(report[3]!.split(/\s{2,}/).slice(1, 6)).toEqual(['2', '1', '1', '1', '1']);
    expect(report[3]!.split(/\s{2,}/)[9]).toBe('0.0');
    expect(report[6]).toContain(`${WEAPONS.apGuns.name} 1`);
  });

  it('every battle of both benches carries its tally; the tables say nothing of it unless asked', { timeout: 30_000 }, () => {
    const rows = runBench({ count: 2, seconds: 3 });
    for (const r of rows) {
      expect(Object.keys(r.tally)).toEqual(Object.keys(newTally()));
      expect(Object.keys(r.tally.tanks)).toEqual(Object.keys(newTally().tanks));
    }
    expect(benchReport(rows)).not.toContain('Sappers');
    const run = benchRun({ seed: 3, hull: 'class2', style: 'standard', ...SHORT });
    expect(run.tallies.length).toBeGreaterThanOrEqual(Math.max(1, run.summary.battles));
    expect(runBenchReport([run])).not.toContain('Sappers');
    const lines = runTallyReport([run]).split('\n');
    // The sappers' and guards' table, the jump troops', the mobile radars', and the siege tanks' (a line a kind).
    expect(lines).toHaveLength(18);
    const name = `${CHASSIS.class2.name.padEnd(13)}${BOT_STYLES.standard.name}`;
    for (const line of [lines[2]!, lines[6]!, lines[10]!]) {
      expect(line.startsWith(name)).toBe(true);
      expect(line.slice(name.length).trim().split(/\s+/)[0]).toBe(String(run.tallies.length));
    }
    for (const line of lines.slice(15)) {
      expect(line.startsWith(name)).toBe(true);
      expect(line.slice(name.length).trim().split(/\s{2,}/)[1]).toBe(String(run.tallies.length));
    }
  });
});

describe('the command post bench', () => {
  it('fights a seed’s first Decapitation objective twice, the post mobile then static, and reports the mobile one’s fate beside the static one’s', { timeout: 60_000 }, () => {
    const results = (['mobile', 'static'] as const).map((post) => benchPost({ seed: 1, hull: 'class2', style: 'standard', post, cap: 900 }));
    for (const r of results) {
      expect(['killed', 'escaped', 'bypassed', 'standing']).toContain(r.fate);
      expect(['extracted', 'destroyed', 'cutoff']).toContain(r.end);
      // Killed, it died after it pulled out; a static post never pulls out.
      if (r.fate === 'killed') expect(r.killed).not.toBeNull();
    }
    expect(results[1]!.pulled).toBeNull();
    if (results[0]!.killed !== null) expect(results[0]!.pulled).not.toBeNull();
    // The same twice.
    expect(benchPost({ seed: 1, hull: 'class2', style: 'standard', post: 'mobile', cap: 900 })).toEqual(results[0]);
    const lines = postReport(results).split('\n');
    expect(lines.filter((l) => l.startsWith(CHASSIS.class2.name))).toHaveLength(1);
    expect(lines.some((l) => l.startsWith(CHASSIS.lance.name))).toBe(false);
  });
});
