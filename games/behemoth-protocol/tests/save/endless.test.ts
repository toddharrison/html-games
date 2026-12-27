import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENDLESS_KEY, loadEndlessBest, offerEndlessBest, type EndlessBest } from '../../src/save/endless';
import { loadRun, RUN_SAVE_KEY, saveRun } from '../../src/save/runSave';
import type { StorageLike } from '../../src/save/store';
import { keepSurvivor, loadSurvivors, SURVIVORS_KEY } from '../../src/save/survivors';
import { refitted, sampleSurvivors } from '../../src/sim/survivors';
import { ENDLESS, SCALE } from '../../src/content/tuning';
import { endEndless } from '../../src/scenes/endless';
import { endlessWorldOptions } from '../../src/sim/endless';
import { newRun } from '../../src/sim/run';
import { createWorld, START_X } from '../../src/sim/world';

/** The endless best (SPEC §3.2 "The record") and an endless run's hands off the run save (§3.2 "One sitting"). */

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

const best = (score: number, over: Partial<EndlessBest> = {}): EndlessBest => ({ score, distance: 1840, callsign: 'Belial', hull: 'dreadnought', seed: 9, date: '2026-12-15', ...over });

describe('the endless best', () => {
  it('is kept under its own namespaced key, versioned', () => {
    expect(ENDLESS_KEY).toBe('behemoth-protocol/endless');
    const s = memory();
    offerEndlessBest(best(4000), s);
    expect([...s.data.keys()]).toEqual([ENDLESS_KEY]);
    expect(JSON.parse(s.data.get(ENDLESS_KEY)!)).toEqual({ version: 1, unitsPerMetre: SCALE.unitsPerMetre, best: best(4000) });
  });

  it('keeps the first one ever: beaten, with nothing before it', () => {
    const s = memory();
    expect(loadEndlessBest(s)).toBeNull();
    expect(offerEndlessBest(best(120), s)).toEqual({ beaten: true, previous: null });
    expect(loadEndlessBest(s)).toEqual(best(120));
  });

  it('keeps a run only when it scores strictly more, and says what it beat or fell short of', () => {
    const s = memory();
    offerEndlessBest(best(5000), s);
    s.writes.length = 0;
    // Short of it, and level with it: not kept, and nothing written.
    expect(offerEndlessBest(best(4999, { callsign: 'Asmodeus' }), s)).toEqual({ beaten: false, previous: best(5000) });
    expect(offerEndlessBest(best(5000, { callsign: 'Asmodeus' }), s)).toEqual({ beaten: false, previous: best(5000) });
    expect(s.writes).toEqual([]);
    expect(loadEndlessBest(s)).toEqual(best(5000));
    // Beaten.
    const better = best(5001, { callsign: 'Asmodeus', hull: 'skimmer', distance: 2210, seed: 3, date: '2026-12-16' });
    expect(offerEndlessBest(better, s)).toEqual({ beaten: true, previous: best(5000) });
    expect(loadEndlessBest(s)).toEqual(better);
  });

  it('an old best, scored before salvage counted, loads on today\'s scale; a run beats it only by scoring more', () => {
    const s = memory();
    // A best as the Dec 15 build wrote it (its score the distance, 5 m a kill, and the blast's bonus, at ten units a metre): no scale, the same version.
    const old = JSON.stringify({ version: 1, best: { score: 8168, distance: 5818, callsign: 'Marchosias', hull: 'class2', seed: 7919, date: '2026-12-15' } });
    s.data.set(ENDLESS_KEY, old);
    expect(loadEndlessBest(s)).toEqual({ score: 40840, distance: 29090, callsign: 'Marchosias', hull: 'class2', seed: 7919, date: '2026-12-15' });
    // A run under the new score: level with it is not kept, and the file stays byte for byte.
    const run = (salvage: number) => {
      const w = createWorld(endlessWorldOptions(3, 'class2', 324, 21));
      w.behemoth.x = START_X + 30000 * SCALE.unitsPerMetre;
      w.stats.salvage = salvage;
      w.stats.blastKills = 0;
      return endEndless({ seed: 3, callsign: 'Belial' }, w, true, s, '2026-12-19');
    };
    // The salvage that brings a 30,000 m run level with 40,840, and one point more.
    const worth = (points: number) => Math.floor((points * ENDLESS.salvage) / SCALE.unitsPerMetre);
    let level = 0;
    while (worth(level + 1) <= 10840) level++;
    expect(30000 + worth(level)).toBeLessThanOrEqual(40840);
    const short = run(level);
    expect(short.best).toEqual({ counted: true, beaten: false, previous: loadEndlessBest(s) });
    expect(s.data.get(ENDLESS_KEY)).toBe(old);
    s.writes.length = 0;
    const beat = run(level + 1);
    expect(beat.score.total).toBeGreaterThan(40840);
    expect(beat.best.beaten).toBe(true);
    expect(beat.best.previous?.score).toBe(40840);
    expect(loadEndlessBest(s)).toEqual({ score: beat.score.total, distance: 30000, callsign: 'Belial', hull: 'class2', seed: 3, date: '2026-12-19' });
    expect(JSON.parse(s.data.get(ENDLESS_KEY)!)).toMatchObject({ version: 1, unitsPerMetre: SCALE.unitsPerMetre });
  });

  it('survives a reload: a fresh read of the same storage has it', async () => {
    const s = memory();
    offerEndlessBest(best(777), s);
    vi.resetModules();
    const again = await import('../../src/save/endless');
    expect(again.loadEndlessBest(s)).toEqual(best(777));
  });

  it('a broken or unknown file reads as none, and is replaced by the next run', () => {
    const s = memory();
    for (const text of ['not json', '', 'null', '7', '[]', '{}', JSON.stringify({ version: 2, best: best(10) }), JSON.stringify({ version: 1, best: { ...best(10), hull: 'tank' } }), JSON.stringify({ version: 1, best: { ...best(10), hull: 'toString' } }), JSON.stringify({ version: 1, best: { ...best(10), score: '10' } }), JSON.stringify({ version: 1, best: null }), JSON.stringify({ version: 1, unitsPerMetre: 0, best: best(10) }), JSON.stringify({ version: 1, unitsPerMetre: '2', best: best(10) })]) {
      s.data.set(ENDLESS_KEY, text);
      expect(loadEndlessBest(s), text).toBeNull();
    }
    expect(offerEndlessBest(best(1), s)).toEqual({ beaten: true, previous: null });
    expect(loadEndlessBest(s)).toEqual(best(1));
  });

  it('no storage reads as none and never throws', () => {
    expect(loadEndlessBest(null)).toBeNull();
    expect(offerEndlessBest(best(10), null)).toEqual({ beaten: true, previous: null });
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadEndlessBest(blocked)).toBeNull();
    expect(() => offerEndlessBest(best(10), blocked)).not.toThrow();
  });
});

describe('the endless best on the scale of two units a metre (Dec 26, 2026)', () => {
  /** A file as the build before Dec 26 wrote it: metres at ten units, and no scale. */
  const oldFile = (score: number, distance: number) => JSON.stringify({ version: 1, best: { ...best(score), distance } });

  it('reads a best from before at five times its score and distance, from the scale it was written at', () => {
    const s = memory();
    s.data.set(ENDLESS_KEY, oldFile(4000, 2500));
    expect(loadEndlessBest(s)).toEqual(best(20000, { distance: 12500 }));
    expect(10 / SCALE.unitsPerMetre).toBe(5);
  });

  it('converts it once: read again, the same; nothing written on reading', () => {
    const s = memory();
    s.data.set(ENDLESS_KEY, oldFile(4000, 2500));
    for (let i = 0; i < 3; i++) expect(loadEndlessBest(s)?.score).toBe(20000);
    expect(s.writes).toEqual([]);
  });

  it('is beaten by exactly the runs that would have beaten it: more than five times its old score', () => {
    const s = memory();
    s.data.set(ENDLESS_KEY, oldFile(4000, 2500));
    expect(offerEndlessBest(best(20000, { callsign: 'Asmodeus' }), s)).toEqual({ beaten: false, previous: best(20000, { distance: 12500 }) });
    expect(s.writes).toEqual([]);
    expect(offerEndlessBest(best(20001, { callsign: 'Asmodeus' }), s)).toEqual({ beaten: true, previous: best(20000, { distance: 12500 }) });
    // Saved, it says its scale, and loads as written, however often it is read and offered to.
    expect(JSON.parse(s.data.get(ENDLESS_KEY)!)).toEqual({ version: 1, unitsPerMetre: SCALE.unitsPerMetre, best: best(20001, { callsign: 'Asmodeus' }) });
    expect(loadEndlessBest(s)).toEqual(best(20001, { callsign: 'Asmodeus' }));
    expect(offerEndlessBest(best(20001), s).beaten).toBe(false);
    expect(loadEndlessBest(s)?.score).toBe(20001);
  });

  it('a best loaded and saved again is not converted twice', () => {
    const s = memory();
    s.data.set(ENDLESS_KEY, oldFile(4000, 2500));
    const loaded = loadEndlessBest(s)!;
    offerEndlessBest({ ...loaded, score: loaded.score + 1 }, s);
    expect(loadEndlessBest(s)).toEqual(best(20001, { distance: 12500 }));
  });

  it('a new one loads as written', () => {
    const s = memory();
    offerEndlessBest(best(41252, { distance: 29090 }), s);
    expect(loadEndlessBest(s)).toEqual(best(41252, { distance: 29090 }));
  });

  it('two tabs: an old one written over a new one (a tab still on the old build) reads at five times; a new one over an old one stands as written', () => {
    const s = memory();
    offerEndlessBest(best(30000), s);
    s.data.set(ENDLESS_KEY, oldFile(7000, 2500));
    expect(loadEndlessBest(s)?.score).toBe(35000);
    // The other way: the new tab offers over the old one, comparing on today's scale.
    s.data.set(ENDLESS_KEY, oldFile(7000, 2500));
    expect(offerEndlessBest(best(34999), s).beaten).toBe(false);
    expect(offerEndlessBest(best(35001), s).beaten).toBe(true);
    expect(loadEndlessBest(s)?.score).toBe(35001);
  });
});

describe('starting an endless run from the title (flow.startEndless)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  /** The page over `storage`, with the scene that rolls out watched. */
  async function page(storage: StorageLike) {
    vi.resetModules();
    vi.stubGlobal('localStorage', storage);
    const flow = await import('../../src/scenes/flow');
    const hooks = await import('../../src/scenes/recordHooks');
    const start = vi.fn();
    return { ...flow, ...hooks, scene: { scene: { start } } as unknown as Parameters<typeof flow.startEndless>[0], start };
  }

  it('starts the battle on the hull, its stock loadout, never saved: persist false, real true', async () => {
    const p = await page(memory());
    p.startEndless(p.scene, 'strider', 1234);
    expect(p.start).toHaveBeenCalledTimes(1);
    const [key, ctx] = p.start.mock.calls[0]!;
    expect(key).toBe('battle');
    expect([ctx.persist, ctx.endless]).toEqual([false, { real: true }]);
    expect([ctx.run.seed, ctx.run.behemoth.chassis, ctx.run.next]).toEqual([1234, 'strider', 'battle']);
    expect(ctx.run.behemoth).toEqual(newRun(1234, 'strider').behemoth);
    // It counts as a real run for the record and the best; a practice endless run doesn't, and neither does a Directive practice run.
    expect(p.realFor(ctx)).toBe(true);
    expect(p.realFor({ ...ctx, endless: { real: false } })).toBe(false);
    expect(p.realFor({ run: ctx.run, persist: false })).toBe(false);
    expect(p.realFor({ run: ctx.run, persist: true })).toBe(true);
  });

  it('leaves a saved Directive run exactly as it was, and writes nothing at all', async () => {
    const s = memory();
    const saved = { ...newRun(77, 'class2', [], {}, [], undefined, 'decapitation', 'normal', 3), callsign: 'Glasya-Labolas', salvage: 4321 };
    saveRun(saved, s);
    const before = new Map(s.data);
    const loaded = loadRun(s);
    s.writes.length = 0;
    const p = await page(s);
    p.startEndless(p.scene, 'class2', 5);
    // The run that rolls out is the endless one; nothing it carries is the saved run's.
    expect(p.start.mock.calls[0]![1].run.seed).toBe(5);
    expect(s.writes).toEqual([]);
    expect(s.data).toEqual(before);
    expect(loadRun(s)).toEqual(loaded);
    expect(s.data.has(RUN_SAVE_KEY)).toBe(true);
    // A checkpoint or an end of an endless context touches nothing either (it is never persisted).
    const ctx = p.start.mock.calls[0]![1];
    p.checkpoint(ctx);
    p.endRun(ctx);
    expect(p.recordRun(ctx, { score: 1 } as never)).toBeNull();
    expect(s.writes).toEqual([]);
    expect(loadRun(s)).toEqual(loaded);
  });

  it('as a survivor: that machine repaired and rearmed, under its own callsign, on the fresh seed; real from the title, and the survivor still listed, unchanged, when the run has ended', async () => {
    const s = memory();
    for (const v of [...sampleSurvivors(3)].reverse()) keepSurvivor(v, s);
    const kept = s.data.get(SURVIVORS_KEY);
    const p = await page(s);
    const survivor = loadSurvivors(s)[1]!;
    s.writes.length = 0;
    p.startEndless(p.scene, survivor, 1234);
    const [key, ctx] = p.start.mock.calls[0]!;
    expect(key).toBe('battle');
    expect([ctx.persist, ctx.endless, p.realFor(ctx)]).toEqual([false, { real: true }, true]);
    expect([ctx.run.seed, ctx.run.callsign, ctx.run.behemoth.chassis, ctx.run.next]).toEqual([1234, 'Marchosias', 'strider', 'battle']);
    expect(ctx.run.behemoth).toEqual(refitted(survivor.behemoth));
    expect(ctx.run.behemoth).not.toEqual(survivor.behemoth);
    expect(s.writes).toEqual([]);
    // The run played to its end and counted: the best is its, under its callsign and hull; the survivors are as they were.
    const w = createWorld(endlessWorldOptions(ctx.run.seed, ctx.run.behemoth.chassis, 324, 21, { behemoth: ctx.run.behemoth }));
    w.behemoth.x = START_X + 3 * ENDLESS.lineSpacing;
    const summary = endEndless(ctx.run, w, true, s, '2026-12-22');
    expect(summary.best).toMatchObject({ counted: true, beaten: true });
    expect(loadEndlessBest(s)).toMatchObject({ callsign: 'Marchosias', hull: 'strider', seed: 1234 });
    p.checkpoint(ctx);
    p.endRun(ctx);
    expect(s.data.get(SURVIVORS_KEY)).toBe(kept);
    expect(loadSurvivors(s)).toEqual(sampleSurvivors(3));
    // A dev switch's sample one rolls out in a run that counts for nothing.
    p.startEndless(p.scene, survivor, 5, false);
    expect(p.realFor(p.start.mock.calls[1]![1])).toBe(false);
  });
});
