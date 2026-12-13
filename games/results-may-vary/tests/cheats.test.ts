// The dev panel's cheats and Copy replay (tools/cheats.ts, SPEC 18.10): each cheat does what it says on a fresh run
// and marks it dev-touched; a refused one changes nothing and leaves no mark; a cheated run's replay file plays to
// the same hash, cheats where they were made, and the mark travels through the save. A run with no cheat is clean.

import { describe, expect, it } from 'vitest';
import { meet } from '../src/sim/hook/index.ts';
import { keyOf, pairingKey } from '../src/sim/hook/notebook.ts';
import { feedOf, pairingOf } from '../src/sim/laws.ts';
import { newGame } from '../src/sim/newGame.ts';
import { readSave, writeSave } from '../src/sim/save.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState, step } from '../src/sim/step.ts';
import { cheat, devTouched, lawLines, readReplay, replayFile, runReplay, type Cheat } from '../src/tools/cheats.ts';
import { player } from '../src/tools/play.ts';
import { playScene } from '../src/tools/scenes.ts';
import { heldCount } from '../src/sim/hook/pieces.ts';
import { say } from '../src/content/text/index.ts';

const SEED = 'cheats-1';
const fresh = (): GameState => newGame({ seed: SEED, applicant: '' });
/** A cheat made on a fresh run with no commands: true if it was taken. */
const made = (s: GameState, c: Cheat) => cheat(s, c, 0);

describe('each cheat on a fresh run', () => {
  it('a run with no cheat is clean, and its replay file says so', () => {
    const s = fresh();
    for (let i = 0; i < 50; i++) step(s);
    expect(devTouched(s)).toBe(false);
    expect(s.cheats).toBeUndefined();
    const f = replayFile(s, [], 'test');
    expect(f.devTouched).toBe(false);
    expect(f.cheats).toEqual([]);
    expect(hashState(runReplay(f))).toBe(f.hash);
  });

  it('components of a kind not in the cabinet: pieces given, its page met, the run marked', () => {
    const s = fresh();
    const kind = s.laws.cores.find((c) => heldCount(s, c.look) === 0)!.look;
    expect(made(s, { k: 'components', kind, n: 2 })).toBe(true);
    expect(heldCount(s, kind)).toBe(2);
    expect(s.known.kinds.some((p) => p.kind === kind && p.met === 0)).toBe(true);
    expect(devTouched(s)).toBe(true);
    expect(s.cheats).toEqual([{ at: 0, after: 0, cheat: { k: 'components', kind, n: 2 } }]);
    // More of a kind already stocked adds to it.
    const had = s.hook.pieces[0]!.kind;
    const n = heldCount(s, had);
    expect(made(s, { k: 'components', kind: had, n: 3 })).toBe(true);
    expect(heldCount(s, had)).toBe(n + 3);
  });

  it('a modifier kind too; a kind not dealt here, or no number, is refused and leaves no mark', () => {
    const s = fresh();
    const before = hashState(s);
    expect(made(s, { k: 'components', kind: 'noSuchLook', n: 2 })).toBe(false);
    expect(made(s, { k: 'components', kind: s.laws.mods[0]!.look, n: 0 })).toBe(false);
    expect(hashState(s)).toBe(before);
    expect(devTouched(s)).toBe(false);
    expect(made(s, { k: 'components', kind: s.laws.mods[4]!.look, n: 1 })).toBe(true);
  });

  it('glass vials and battery packs too: each its own, empty, a vial its shape rolled; nothing comes with anything in it', () => {
    const s = fresh();
    const had = s.hook.sources.length;
    expect(made(s, { k: 'components', kind: 'vial', n: 3 })).toBe(true);
    expect(made(s, { k: 'components', kind: 'pack', n: 2 })).toBe(true);
    const got = s.hook.sources.slice(had);
    expect(got.map((x) => x.thing)).toEqual(['vial', 'vial', 'vial', 'pack', 'pack']);
    expect(got.map((x) => x.id)).toEqual([1, 2, 3, 4, 5].map((i) => had + i));
    for (const x of got) {
      expect(x).toMatchObject({ level: 0, device: null, energy: x.thing === 'pack' ? 'galvanic' : null });
      expect(x.shape === null).toBe(x.thing === 'pack');
    }
    expect(s.hook.sources.every((x) => x.level === 0)).toBe(true);
    expect(devTouched(s)).toBe(true);
    // No page is met for a source: it is not a component of the deal.
    expect(s.known.kinds.some((p) => p.kind === 'vial' || p.kind === 'pack')).toBe(false);
  });

  it('reveal the laws changes nothing but the mark', () => {
    const s = fresh();
    const { cheats: _, ...was } = structuredClone(s);
    expect(made(s, { k: 'reveal' })).toBe(true);
    const { cheats, ...now } = s;
    expect(now).toEqual(was);
    expect(cheats).toHaveLength(1);
    expect(devTouched(s)).toBe(true);
  });

  it('ink a page: a kind met is inked as what it is dealt; once only', () => {
    const s = fresh();
    const core = s.laws.cores.find((c) => heldCount(s, c.look) > 0)!;
    expect(made(s, { k: 'ink', kind: core.look })).toBe(true);
    const page = s.known.kinds.find((p) => p.kind === core.look)!;
    expect(page.ink).toMatchObject({ as: core.principle, tick: 0 });
    expect(made(s, { k: 'ink', kind: core.look })).toBe(false);
    const mod = s.laws.mods.find((m) => heldCount(s, m.look) > 0)!;
    expect(made(s, { k: 'ink', kind: mod.look })).toBe(true);
    expect(s.known.kinds.find((p) => p.kind === mod.look)!.ink?.as).toBe(mod.modifier);
    // A kind dealt but never met has no page to ink.
    const unmet = s.laws.cores.find((c) => !s.known.kinds.some((p) => p.kind === c.look))!;
    expect(made(s, { k: 'ink', kind: unmet.look })).toBe(false);
    expect(s.cheats).toHaveLength(2);
  });

  it('ink a page reaches a feed’s page and a pairing’s, each inked as it is dealt, and marks the run', () => {
    const r = playScene('ready');
    const s = r.state;
    expect(devTouched(s)).toBe(false);
    // The scene's device was fed: closing its case opened its feed's page.
    const feed = s.known.kinds.find((p) => p.role === 'feed' && !p.ink)!;
    const k = keyOf(feed.kind);
    if (k.is !== 'feed') throw new Error(feed.kind);
    expect(cheat(s, { k: 'ink', kind: feed.kind }, r.recorded.length)).toBe(true);
    expect(feed.ink).toMatchObject({ as: feedOf(s.laws, k.kind, k.energy), tick: s.tick });
    expect(devTouched(s)).toBe(true);
    // A pairing's page, opened as closing a case of two cores opens it.
    const [a, b] = s.known.kinds.filter((p) => p.role === 'core').map((p) => p.kind);
    const drive = pairingKey('drive', b!, a!);
    meet(s, drive);
    expect(cheat(s, { k: 'ink', kind: drive }, r.recorded.length)).toBe(true);
    expect(s.known.kinds.find((p) => p.kind === drive)!.ink?.as).toBe(pairingOf(s.laws, 'drive', b!, a!));
    expect(cheat(s, { k: 'ink', kind: drive }, r.recorded.length)).toBe(false);
    // A pairing never met has no page to ink.
    expect(cheat(s, { k: 'ink', kind: pairingKey('join', a!, b!) }, r.recorded.length)).toBe(false);
    expect(s.cheats).toHaveLength(2);
  });

  it('the laws revealed list each core kind’s energies with what each raises, and the pairings of the cores met', () => {
    const s = fresh();
    const parts = lawLines(s);
    const feeds = parts.find((p) => p.head === say('dev.laws.feeds'))!;
    expect(feeds.lines).toHaveLength(s.laws.cores.length);
    const first = s.laws.cores[0]!;
    for (const f of s.laws.feeds.filter((x) => x.look === first.look)) {
      expect(feeds.lines[0]).toContain(say('dev.laws.raises', { energy: say(`bench.energy.${f.energy}`), quality: say(`hook.quality.${f.raises}`) }));
    }
    const pairings = parts.find((p) => p.head === say('dev.laws.pairings'))!;
    const met = s.known.kinds.filter((p) => p.role === 'core').map((p) => p.kind);
    // Every ordered drive among them, and every join, their own kind's included.
    expect(pairings.lines).toHaveLength(met.length * met.length + (met.length * (met.length + 1)) / 2);
    const p = s.laws.pairings.find((x) => x.how === 'join' && x.a !== x.b && met.includes(x.a) && met.includes(x.b))!;
    expect(pairings.lines).toContain(say('dev.laws.pairing', { pair: say('bench.pairing.join', { a: say(`hook.look.${p.a}`), b: say(`hook.look.${p.b}`) }), principle: say(`hook.principle.${p.principle}`) }));
  });

  it('set a body’s stats: a number within its range, refused outside it or unchanged', () => {
    const s = fresh();
    const rat = s.bodies.find((b) => b.species === 'rat')!;
    expect(made(s, { k: 'stat', body: rat.id, stat: 'speed', value: 9 })).toBe(true);
    expect(rat.speed).toBe(9);
    expect(made(s, { k: 'stat', body: rat.id, stat: 'speed', value: 9 })).toBe(false);
    expect(made(s, { k: 'stat', body: rat.id, stat: 'wits', value: 11 })).toBe(false);
    expect(made(s, { k: 'stat', body: 999, stat: 'speed', value: 3 })).toBe(false);
    const m = rat.mass;
    expect(made(s, { k: 'stat', body: rat.id, stat: 'mass', value: m * 3 })).toBe(true);
    expect([rat.mass, rat.scaleMass]).toEqual([m * 3, m * 3]);
    expect(made(s, { k: 'stat', body: rat.id, stat: 'mass', value: 0 })).toBe(false);
    expect(s.cheats).toHaveLength(2);
  });

  it('harm goes through hurt and heal: hurt, mended, and the scientist killed, which ends the run', () => {
    const s = fresh();
    const me = s.bodies[0]!;
    expect(made(s, { k: 'stat', body: 0, stat: 'harm', value: 40 })).toBe(true);
    expect([me.harm, me.hurtAt]).toEqual([40, 0]);
    expect(made(s, { k: 'stat', body: 0, stat: 'harm', value: 10 })).toBe(true);
    expect(me.harm).toBe(10);
    expect(made(s, { k: 'stat', body: 0, stat: 'harm', value: 100 })).toBe(true);
    expect(me.harm).toBe(100);
    expect(s.ending).toEqual({ kind: 'killed', tick: 0 });
    expect(s.known.lines.at(-1)!.phrases[0]!.key).toBe('body.dead.fall');
    // The dead mend no more: refused.
    expect(made(s, { k: 'stat', body: 0, stat: 'harm', value: 0 })).toBe(false);
    expect(s.cheats).toHaveLength(3);
  });
});

describe('Copy replay', () => {
  it('a cheated run replays to the same hash, cheats between commands at one tick in their order', () => {
    const r = playScene('ready');
    const s = r.state;
    const p = player(s, r.recorded);
    const kind = s.laws.cores.find((c) => heldCount(s, c.look) === 0)!.look;
    expect(cheat(s, { k: 'components', kind, n: 2 }, p.recorded.length)).toBe(true);
    expect(cheat(s, { k: 'reveal' }, p.recorded.length)).toBe(true);
    p.must({ c: 'dose', n: 3 });
    expect(cheat(s, { k: 'stat', body: s.hook.chamber.subject!, stat: 'speed', value: 1 }, p.recorded.length)).toBe(true);
    p.must({ c: 'trial' });
    for (let i = 0; i < 400; i++) step(s);
    expect(cheat(s, { k: 'ink', kind }, p.recorded.length)).toBe(true);
    for (let i = 0; i < 30; i++) step(s);

    const f = replayFile(s, p.recorded, 'test');
    expect(f.devTouched).toBe(true);
    expect(f.cheats).toHaveLength(4);
    const back = readReplay(JSON.stringify(f));
    if (typeof back === 'string') throw new Error(back);
    expect(hashState(runReplay(back))).toBe(f.hash);
    // Moved after the next command, a cheat replays to another state.
    const moved = { ...f, cheats: f.cheats.map((c, i) => (i === 2 ? { ...c, after: c.after + 1 } : c)) };
    expect(hashState(runReplay(moved))).not.toBe(f.hash);
  });

  it('the mark and the cheats travel with the save, and a loaded run replays from them', () => {
    const s = fresh();
    expect(cheat(s, { k: 'stat', body: 0, stat: 'speed', value: 7 }, 0)).toBe(true);
    for (let i = 0; i < 20; i++) step(s);
    const loaded = readSave(writeSave(s, [], {}, 'test'));
    if (!loaded.ok) throw new Error(loaded.key);
    expect(devTouched(loaded.state)).toBe(true);
    const f = replayFile(loaded.state, loaded.record, 'test');
    expect(f.cheats).toEqual(s.cheats);
    expect(hashState(runReplay(f))).toBe(hashState(s));
  });

  it('refuses what isn’t a replay', () => {
    expect(readReplay('{')).toBe('not JSON');
    expect(readReplay('{"game":"results-may-vary"}')).toBe('not a Results May Vary replay');
    const f = replayFile(fresh(), [], 'test');
    expect(readReplay(JSON.stringify({ ...f, schema: f.schema + 1 }))).toMatch(/^schema /);
  });
});
