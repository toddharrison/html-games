import { describe, expect, it, vi } from 'vitest';
import { ENDLESS } from '../../src/content/tuning';
import { loadoutOf } from '../../src/dev/scenario';
import { ENDLESS_KEY, offerEndlessBest } from '../../src/save/endless';
import { loadRun, RUN_SAVE_KEY, saveRun } from '../../src/save/runSave';
import { SCORES_KEY } from '../../src/save/scores';
import type { StorageLike } from '../../src/save/store';
import { endEndless, endlessRunLine, supplyLineCall } from '../../src/scenes/endless';
import { NO_EXTRACTION_ENTRY, SETUP_ENTRIES, setupHint } from '../../src/scenes/TitleScene';
import { hitched } from '../../src/sim/behemoth';
import { endlessWorldOptions, stepSupplyLine } from '../../src/sim/endless';
import { practiceBehemoth } from '../../src/sim/practice';
import { newRun } from '../../src/sim/run';
import { createWorld, START_X, type World } from '../../src/sim/world';

/** An endless run's end and words (No extraction, SPEC §3.2 "The record", "One sitting"): `scenes/endless.ts`. */

vi.mock('phaser', () => ({ default: { Scene: class {}, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

function memory(): StorageLike & { data: Map<string, string>; writes: string[] } {
  const data = new Map<string, string>();
  const writes: string[] = [];
  return {
    data,
    writes,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      writes.push(k);
      data.set(k, v);
    },
    removeItem: (k) => {
      writes.push(k);
      data.delete(k);
    },
  };
}

/** An endless world as the reactor goes: `metres` out, with these kills, the blast's among them, and this salvage banked. */
function ended(metres: number, kills: number, blastKills: number, startLine = 0, salvage = kills * 10): World {
  const w = createWorld(endlessWorldOptions(11, 'strider', 324, 21, { startLine }));
  w.behemoth.x = START_X + metres * ENDLESS.unitsPerMetre;
  w.endless!.line = startLine + 3;
  w.stats.kills = kills;
  w.stats.blastKills = blastKills;
  w.stats.salvage = salvage;
  w.stats.blastBest = 'heavyTank';
  w.time = 412.5;
  return w;
}

const RUN = { seed: 11, callsign: 'Glasya-Labolas' };
const DATE = '2026-12-15';

describe("an endless run's end (endEndless)", () => {
  it('sums up the run: the distance, the lines crossed, the kills, the salvage, the blast, and the score in three parts', () => {
    const e = endEndless(RUN, ended(1840, 40, 6, 4, 515), false, memory(), DATE);
    expect([e.callsign, e.hull, e.seed]).toEqual(['Glasya-Labolas', 'strider', 11]);
    // A run started at line 4 counts its distance from the run's start, and the lines it crossed itself.
    expect([e.distance, e.startLine, e.lines, e.kills, e.salvage, e.time]).toEqual([1840, 4, 3, 40, 515, 412.5]);
    expect(e.blast).toEqual({ kills: 6, best: 'heavyTank', stand: null });
    const salvage = Math.floor(515 * ENDLESS.salvage);
    expect(e.score).toEqual({ distance: 1840, salvage, blast: 6 * ENDLESS.blastKill, total: 1840 + salvage + 6 * ENDLESS.blastKill });
  });

  it('scores the salvage, not the kills: more kills for the same salvage score the same', () => {
    const few = endEndless(RUN, ended(1840, 40, 6, 0, 515), false, memory(), DATE);
    const many = endEndless(RUN, ended(1840, 4000, 6, 0, 515), false, memory(), DATE);
    expect(many.score).toEqual(few.score);
    expect(endEndless(RUN, ended(1840, 4000, 6, 0, 0), false, memory(), DATE).score.total).toBe(1840 + 6 * ENDLESS.blastKill);
    // Salvage does score.
    expect(endEndless(RUN, ended(1840, 40, 6, 0, 1515), false, memory(), DATE).score.total).toBeGreaterThan(few.score.total);
  });

  it('a real run offers its score to the endless best and writes nothing else: no run save, no top runs', () => {
    const s = memory();
    const e = endEndless(RUN, ended(1840, 40, 6), true, s, DATE);
    expect(e.best).toEqual({ counted: true, beaten: true, previous: null });
    expect(s.writes).toEqual([ENDLESS_KEY]);
    expect(s.data.has(SCORES_KEY)).toBe(false);
    expect(s.data.has(RUN_SAVE_KEY)).toBe(false);
    expect(JSON.parse(s.data.get(ENDLESS_KEY)!).best).toEqual({ score: e.score.total, distance: 1840, callsign: 'Glasya-Labolas', hull: 'strider', seed: 11, date: DATE });
  });

  it('says what it beat, or what it fell short of; a shorter run leaves the best alone', () => {
    const s = memory();
    const first = endEndless(RUN, ended(3000, 100, 10), true, s, DATE);
    s.writes.length = 0;
    const short = endEndless({ seed: 12, callsign: 'Belial' }, ended(900, 5, 1), true, s, DATE);
    expect(short.best.beaten).toBe(false);
    expect(short.best.previous?.score).toBe(first.score.total);
    expect(s.writes).toEqual([]);
  });

  it('a practice run (or one a bot or a dev switch touched) offers nothing: the best is read, never written', () => {
    const s = memory();
    offerEndlessBest({ score: 6215, distance: 3870, callsign: 'Marchosias', hull: 'dreadnought', seed: 11, date: DATE }, s);
    s.writes.length = 0;
    const e = endEndless(RUN, ended(9999, 900, 40), false, s, DATE);
    expect(e.best).toEqual({ counted: false, beaten: false, previous: expect.objectContaining({ score: 6215 }) });
    expect(s.writes).toEqual([]);
  });

  it('leaves a saved Directive run byte for byte as it was, so the title still offers it', () => {
    const s = memory();
    const saved = { ...newRun(77, 'class2', [], {}, [], undefined, 'decapitation', 'normal', 3), callsign: 'Vassago', salvage: 4321 };
    saveRun(saved, s);
    const before = s.data.get(RUN_SAVE_KEY);
    const offered = loadRun(s);
    endEndless(RUN, ended(2500, 60, 4), true, s, DATE);
    endEndless(RUN, ended(2500, 60, 4), false, s, DATE);
    expect(s.data.get(RUN_SAVE_KEY)).toBe(before);
    expect(loadRun(s)).toEqual(offered);
    expect(offered).not.toBeNull();
  });
});

describe("an endless run's words", () => {
  const line = (rearmed: number, repaired: number) => supplyLineCall({ type: 'supplyLine', line: 4, x: 20070, rearmed, repaired, threat: 7.95, doctrine: 'armoredFist' });

  it('calls a supply line by its number, over what it gave and the doctrine ahead', () => {
    expect(line(3, 7)).toBe('Supply line 4\nRearmed, 7 parts repaired\nAhead: armored fist');
    expect(line(2, 1)).toBe('Supply line 4\nRearmed, 1 part repaired\nAhead: armored fist');
    expect(line(3, 0)).toBe('Supply line 4\nRearmed, nothing to repair\nAhead: armored fist');
    expect(line(0, 5)).toBe('Supply line 4\n5 parts repaired, racks already full\nAhead: armored fist');
    expect(line(0, 0)).toBe('Supply line 4\nNothing needed\nAhead: armored fist');
  });

  it("the death message's last line: how far, and the lines crossed this run", () => {
    expect(endlessRunLine(ended(12345, 0, 0))).toBe('Run over at 12,345 m, 3 supply lines crossed');
    const w = ended(420, 0, 0);
    w.endless!.line = 1;
    expect(endlessRunLine(w)).toBe('Run over at 420 m, 1 supply line crossed');
  });

  it("the run setup's key line on the Hull row with No extraction chosen offers only what works there", () => {
    expect(setupHint(SETUP_ENTRIES, true)).toBe('Enter - roll out    Left/Right - change    Up - Directives    Esc - back');
    // On the list, and with a Directive chosen, as before.
    expect(setupHint(NO_EXTRACTION_ENTRY, true)).toBe(setupHint(0));
    expect(setupHint(SETUP_ENTRIES)).toContain('Up/Down - setting');
  });
});

describe("a supply line and a repair drone bay's patching pool", () => {
  it('fills the pool again, as the next battle would, and counts it among what it gave', () => {
    const behemoth = practiceBehemoth(loadoutOf(new URLSearchParams('trailer=droneBay')));
    const w = createWorld(endlessWorldOptions(3, 'class2', 324, 21, { behemoth }));
    const bay = hitched(w.behemoth)!.bays.find((b) => b?.def.kind === 'drones')!;
    if (bay.def.kind !== 'drones') throw new Error('no drone bay');
    bay.pool = 0;
    w.behemoth.x = w.endless!.nextX;
    stepSupplyLine(w);
    expect(bay.pool).toBe(bay.def.pool);
    const ev = w.events.find((e) => e.type === 'supplyLine');
    expect(ev?.type === 'supplyLine' && ev.rearmed).toBeGreaterThanOrEqual(1);
  });
});
