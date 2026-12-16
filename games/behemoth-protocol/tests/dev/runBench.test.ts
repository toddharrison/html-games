import { describe, expect, it, vi } from 'vitest';
import type { DepotAction } from '../../src/sim/depot';
import type { RunState } from '../../src/sim/run';
import { BOT_STYLES } from '../../src/content/botStyles';
import { CHASSIS } from '../../src/content/chassis';
import { RUN } from '../../src/content/tuning';
import { battleLayout, RESOLUTION } from '../../src/config';
import { TILE } from '../../src/render/tileFrames';
import { DOCTRINE_IDS, DOCTRINES } from '../../src/content/doctrines';
import { benchReport, newTally, PURSUIT_BENCH, runBench, tallyReport, tallyStep, withBenchPatch, type BenchPatch } from '../../src/dev/bench';
import { benchRun, INCOMES, RUN_FIELD, runBenchReport, runTallyReport, SPEND_OF, SPENDS, type RunResult } from '../../src/dev/runBench';
import { demoRun } from '../../src/scenes/demo';
import { currentBattle } from '../../src/sim/run';
import { createWorld } from '../../src/sim/world';
import { WEAPONS, type ShellSpec } from '../../src/content/weapons';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { damageEnemy } from '../../src/sim/projectiles';
import { POINT_DEFENSE_SHOT, spawnProjectile } from '../../src/sim/weapons';

/**
 * The books test spends whatever the run policy does: with `spender.on`, the depot step is this
 * file's own, which buys what it can (repairs, rearming, a gun) and hands an action back, so every
 * kind of entry is exercised. The other tests play the real policy.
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

  it('books add up: each class of spending is the quoted prices of the actions applied, and salvage never goes below zero', { timeout: 60_000 }, () => {
    spender.on = true;
    const runs: RunResult[] = (['class2', 'carrier'] as const).map((hull) => benchRun({ seed: 5, hull, style: 'standard', sectors: 1, cap: 300 }));
    spender.on = false;
    // The spender reached a depot and spent.
    expect(runs.some((r) => r.actions.some((a) => a.salvage > 0))).toBe(true);
    expect(runs.some((r) => r.income.traded > 0)).toBe(true);
    const report = runBenchReport(runs);
    for (const r of runs) {
      // What the table says went on each class (its salvage line, one run: the means are the run's).
      const line = report.split('\n').filter((l) => l.startsWith(CHASSIS[r.hull].name.padEnd(13)))[1]!;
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

  it('with the sappers patched out no team is fielded: a run plays the same twice, and differently from one with them', { timeout: 60_000 }, () => {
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
    a.ai.track = true;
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

  it('every battle of both benches carries its tally; the tables say nothing of it unless asked', { timeout: 30_000 }, () => {
    const rows = runBench({ count: 2, seconds: 3 });
    for (const r of rows) expect(Object.keys(r.tally)).toEqual(Object.keys(newTally()));
    expect(benchReport(rows)).not.toContain('Sappers');
    const run = benchRun({ seed: 3, hull: 'class2', style: 'standard', ...SHORT });
    expect(run.tallies.length).toBeGreaterThanOrEqual(Math.max(1, run.summary.battles));
    expect(runBenchReport([run])).not.toContain('Sappers');
    const lines = runTallyReport([run]).split('\n');
    // The sappers' and guards' table, the jump troops', and the mobile radars'.
    expect(lines).toHaveLength(11);
    const name = `${CHASSIS.class2.name.padEnd(13)}${BOT_STYLES.standard.name}`;
    for (const line of [lines[2]!, lines[6]!, lines[10]!]) {
      expect(line.startsWith(name)).toBe(true);
      expect(line.slice(name.length).trim().split(/\s+/)[0]).toBe(String(run.tallies.length));
    }
  });
});
