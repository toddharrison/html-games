// The router (sim/hook/router.ts): an arrangement found by search, which the build command takes with its fills. From
// the starting stock (its pieces, and its sources, all empty) it builds each asked-for shape (one core, driven, joined,
// two barrels, a dish, both, chosen feeds, a modifier on a chosen charge), every Build it returns closes once its fills
// are made, feeds exactly what was asked, and carries exactly the charges asked to every end; barrels and dishes go on
// the front wall where they can; it builds in the odd cases when asked, and searches only the three rectangles
// otherwise; it says no to what it can't build.

import { describe, expect, it } from 'vitest';
import { mountsOf, type CaseId, type EnergyId } from '../src/content/bench.ts';
import { isCoreLook } from '../src/content/looks.ts';
import { closeProblems, flowOf } from '../src/sim/hook/flow.ts';
import { applyFills } from '../src/sim/hook/lines.ts';
import { heldPieces, storeKinds } from '../src/sim/hook/pieces.ts';
import { arrange, rayOf, type Arranged, type Want } from '../src/sim/hook/router.ts';
import type { Charge, Piece } from '../src/sim/hook/types.ts';
import type { GameState } from '../src/sim/state.ts';
import { testState } from './helpers.ts';

const SEEDS = Array.from({ length: 60 }, (_, i) => `router-${i}`);
/** The three cases the router searches when none is asked, whose measurements hold as they were. */
const OLD: readonly CaseId[] = ['ray', 'long', 'box'];

/** The energies the held pieces of a kind take, in the order first met. */
function energies(pieces: readonly Piece[], kind: string): EnergyId[] {
  const out: EnergyId[] = [];
  for (const p of pieces) if (p.kind === kind) for (const f of p.fittings) if (f.dir === 'in' && f.type !== 'charge' && !out.includes(f.type)) out.push(f.type);
  return out;
}

/** A charge as kinds: its core, what drove it, and its modifiers. */
const shape = (c: Charge): unknown => ({ kind: c.kind, by: c.by && shape(c.by), mods: c.mods });

/** With its fills made, the Build closes, and its flow feeds and carries what `want` asked. */
function holds(s: GameState, a: Arranged, want: Want, charges: unknown[]): void {
  const { build: b, sources } = applyFills(a.build, s.hook.sources, a.fills);
  expect(closeProblems(b, s.hook.pieces, sources)).toEqual([]);
  const f = flowOf(b, s.hook.pieces, sources);
  const fed = f.fed.flatMap((x) => Array.from({ length: x.n }, () => x.energy)).sort();
  expect(fed).toEqual(want.cores.flatMap((c) => c.feeds).sort());
  const barrels = want.barrels ?? (want.dish ? 0 : 1);
  expect(f.ends.filter((e) => e.thing === 'barrel')).toHaveLength(barrels);
  expect(f.ends.filter((e) => e.thing === 'dish')).toHaveLength(want.dish ? 1 : 0);
  for (const e of f.ends) expect(e.charges.map(shape)).toEqual(charges);
  expect(b.fitted.some((x) => x.thing === 'trigger')).toBe(true);
  expect(b.fitted.some((x) => x.thing === 'grip')).toBe(barrels > 0);
}

/** Each seed's starting stock: the pieces held, two core kinds with a first energy each (the second's not od when the first's is, as when a case took one jar), and a modifier kind. */
function stock(seed: string) {
  const s = testState(seed);
  const pieces = heldPieces(s);
  const kinds = storeKinds(s);
  const [a, b] = kinds.filter(isCoreLook) as [string, string];
  const ea = energies(pieces, a)[0]!;
  const eb = energies(pieces, b).find((e) => e !== 'od' || ea !== 'od')!;
  return { s, pieces, sources: s.hook.sources, a, b, ea, eb, mod: kinds.find((k) => !isCoreLook(k))! };
}
const bare = (kind: string, mods: string[] = [], by: unknown = null) => ({ kind, by, mods });

describe('the router', () => {
  it('a bare ray of each starting core kind, in each case, fed the energy asked: it closes and feeds exactly that', () => {
    let built = 0;
    let tried = 0;
    for (const seed of SEEDS) {
      const s = testState(seed);
      const pieces = heldPieces(s);
      for (const kind of storeKinds(s).filter(isCoreLook)) {
        const energy = energies(pieces, kind)[0]!;
        for (const c of OLD) {
          tried++;
          const want: Want = { cores: [{ kind, feeds: [energy] }], case: c };
          const b = arrange(pieces, want, s.hook.sources);
          if (!b) continue;
          built++;
          expect(b.build.case).toBe(c);
          holds(s, b, want, [bare(kind)]);
        }
      }
    }
    // Measured: every one of 540.
    expect(built).toBe(tried);
  });

  it('a bare ray of each starting core kind in each odd case, asked for (pistol, bulbed, yoke): it closes and feeds what was asked, inside the case', () => {
    let built = 0;
    let tried = 0;
    for (const seed of SEEDS) {
      const s = testState(seed);
      const pieces = heldPieces(s);
      for (const kind of storeKinds(s).filter(isCoreLook)) {
        const energy = energies(pieces, kind)[0]!;
        for (const c of ['pistol', 'bulbed', 'yoke'] as const) {
          tried++;
          const want: Want = { cores: [{ kind, feeds: [energy] }], case: c };
          const b = arrange(pieces, want, s.hook.sources);
          if (!b) continue;
          built++;
          expect(b.build.case).toBe(c);
          holds(s, b, want, [bare(kind)]);
        }
      }
    }
    // Measured: every one of 540 (180 a case). Never tried unasked: the three rectangles are searched as before.
    expect(built).toBe(tried);
    const { pieces, sources, a, ea } = stock('router-0');
    expect(arrange(pieces, { cores: [{ kind: a, feeds: [ea] }] }, sources)!.build.case).toBe('ray');
  });

  // About two seconds here.
  it('a ray with two modifiers in its charge’s way (rayOf): nearly always (measured: 87 of 90)', () => {
    let built = 0;
    let tried = 0;
    for (const seed of SEEDS.slice(0, 30)) {
      const s = testState(seed);
      const kinds = storeKinds(s);
      const mod = kinds.find((k) => !isCoreLook(k))!;
      for (const core of kinds.filter(isCoreLook)) {
        tried++;
        const b = rayOf(heldPieces(s), core, [mod, mod], s.hook.sources);
        if (!b) continue;
        built++;
        const filled = applyFills(b.build, s.hook.sources, b.fills);
        expect(flowOf(filled.build, s.hook.pieces, filled.sources).ends[0]!.charges[0]!.mods).toEqual([mod, mod]);
      }
    }
    expect(built / tried).toBeGreaterThan(0.95);
  }, 30_000);

  it('two feeds asked on one core: both fed', () => {
    let built = 0;
    let tried = 0;
    for (const seed of SEEDS.slice(0, 30)) {
      const { s, pieces, a } = stock(seed);
      const two = energies(pieces, a).filter((e) => e !== 'od').slice(0, 2);
      if (two.length < 2) continue;
      tried++;
      const want: Want = { cores: [{ kind: a, feeds: two }] };
      const b = arrange(pieces, want, s.hook.sources);
      if (!b) continue;
      built++;
      holds(s, b, want, [bare(a)]);
    }
    expect(tried).toBeGreaterThan(10);
    expect(built / tried).toBeGreaterThan(0.9);
  });

  // The shapes on 30 seeds: each built on nearly every seed (measured over 40 seeds with the router's first cut:
  // every one but a join, which failed only where both cores were fed od, one jar a case), and each closing and
  // carrying exactly what it was asked. About a second here.
  it('two barrels, a dish, both, a drive, a drive with a modifier on either charge, a join with a modifier on either charge', () => {
    const built: Record<string, number> = {};
    const seeds = SEEDS.slice(0, 30);
    for (const seed of seeds) {
      const { s, pieces, a, b, ea, eb, mod } = stock(seed);
      const one = { kind: a, feeds: [ea] };
      const cases: [string, Want, unknown[]][] = [
        ['barrels', { cores: [one], barrels: 2 }, [bare(a)]],
        ['dish', { cores: [one], dish: true }, [bare(a)]],
        ['both', { cores: [one], dish: true, barrels: 1 }, [bare(a)]],
        ['mod', { cores: [one], mods: [mod] }, [bare(a, [mod])]],
        ['drive', { cores: [one, { kind: b, feeds: [] }], how: 'drive' }, [bare(b, [], bare(a))]],
        ['self', { cores: [one, { kind: a, feeds: [] }], how: 'drive' }, [bare(a, [], bare(a))]],
        ['driveOn0', { cores: [one, { kind: b, feeds: [] }], how: 'drive', mods: [mod], on: 0 }, [bare(b, [], bare(a, [mod]))]],
        ['driveOn1', { cores: [one, { kind: b, feeds: [] }], how: 'drive', mods: [mod] }, [bare(b, [mod], bare(a))]],
        ['join', { cores: [one, { kind: b, feeds: [eb] }], how: 'join' }, [bare(a), bare(b)]],
        ['joinOn0', { cores: [one, { kind: b, feeds: [eb] }], how: 'join', mods: [mod], on: 0 }, [bare(a, [mod]), bare(b)]],
        ['joinOn1', { cores: [one, { kind: b, feeds: [eb] }], how: 'join', mods: [mod], on: 1 }, [bare(a), bare(b, [mod])]],
      ];
      for (const [name, want, charges] of cases) {
        const build = arrange(pieces, want, s.hook.sources);
        if (!build) continue;
        built[name] = (built[name] ?? 0) + 1;
        holds(s, build, want, charges);
      }
    }
    for (const name of ['barrels', 'dish', 'both', 'mod', 'drive', 'self', 'driveOn0', 'driveOn1']) expect(built[name], name).toBe(seeds.length);
    for (const name of ['join', 'joinOn0', 'joinOn1']) expect(built[name], name).toBeGreaterThanOrEqual(seeds.length - 2);
  }, 20_000);

  it('a barrel and a dish go on the front wall where they can: on most builds', () => {
    let front = 0;
    let ends = 0;
    for (const seed of SEEDS.slice(0, 30)) {
      const { pieces, sources, a, ea } = stock(seed);
      for (const want of [{ cores: [{ kind: a, feeds: [ea] }] }, { cores: [{ kind: a, feeds: [ea] }], dish: true }] as Want[]) {
        const b = arrange(pieces, want, sources)!.build;
        for (const f of b.fitted.filter((x) => x.thing === 'barrel' || x.thing === 'dish')) {
          ends++;
          if (mountsOf(b.case)[f.mount]!.side === 'E') front++;
        }
      }
    }
    expect(front / ends).toBeGreaterThan(0.9);
  });

  it('returns null for what it does not build: three cores, two without how, how with one, four barrels, nothing to end in; and for kinds not held', () => {
    const { pieces, sources, a, b, ea } = stock('router-x');
    const one = { kind: a, feeds: [ea] };
    expect(arrange(pieces, { cores: [one, one, one], how: 'drive' }, sources)).toBeNull();
    expect(arrange(pieces, { cores: [one, { kind: b, feeds: [] }] }, sources)).toBeNull();
    expect(arrange(pieces, { cores: [one], how: 'join' }, sources)).toBeNull();
    expect(arrange(pieces, { cores: [one], barrels: 4 }, sources)).toBeNull();
    expect(arrange(pieces, { cores: [one], barrels: 0 }, sources)).toBeNull();
    expect(arrange(pieces, { cores: [one], on: 1 }, sources)).toBeNull();
    expect(rayOf(pieces, 'noSuchLook', [], sources)).toBeNull();
    expect(rayOf([], a, [], sources)).toBeNull();
  });
});
