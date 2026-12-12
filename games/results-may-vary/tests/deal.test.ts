// The deal (SPEC 10.3, 18.6): the same seed gives the same laws; every deal is this build's deck, fairly dealt, with
// growth standing in for the plot's principles; each core kind's energies and every pairing's principle; the
// starting stock always holds a growth core; and a different deal leaves the island and the base the same.

import { hashValue, makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { ENERGIES, QUALITIES } from '../src/content/bench.ts';
import { CORE_LOOKS, CORE_SMELLS, HUMS, isCoreLook, MOD_LOOKS, MOD_SMELLS } from '../src/content/looks.ts';
import { MODIFIERS } from '../src/content/modifiers.ts';
import { PRINCIPLES } from '../src/content/principles.ts';
import { placeBase } from '../src/sim/base.ts';
import { makeIsland } from '../src/sim/island/index.ts';
import { heldCount, storeKinds } from '../src/sim/hook/pieces.ts';
import { dealLaws, feedOf, pairingOf } from '../src/sim/laws.ts';
import { newGame } from '../src/sim/newGame.ts';
import { streamsFor } from '../src/sim/rng.ts';
import { testState } from './helpers.ts';

const SEEDS = Array.from({ length: 300 }, (_, i) => `deal-${i}`);
const unique = (xs: readonly string[]) => xs.every((x, i) => xs.indexOf(x) === i);

describe('the deal (SPEC 10.3)', () => {
  it('the same seed gives the same laws; another seed, others', () => {
    expect(dealLaws('d1', streamsFor('d1'))).toEqual(dealLaws('d1', streamsFor('d1')));
    expect(dealLaws('d1', streamsFor('d1'))).not.toEqual(dealLaws('d2', streamsFor('d2')));
  });

  it('every deal is 3 body, 3 matter, 2 mind, and 5 modifiers with amplify first, all from what is built; never invert', () => {
    for (const seed of SEEDS) {
      const laws = dealLaws(seed, streamsFor(seed));
      const groups = laws.cores.map((c) => PRINCIPLES[c.principle].group);
      expect(groups, seed).toEqual(['body', 'body', 'body', 'matter', 'matter', 'matter', 'mind', 'mind']);
      expect(laws.cores.every((c) => PRINCIPLES[c.principle].built), seed).toBe(true);
      expect(laws.mods).toHaveLength(5);
      expect(laws.mods.every((m) => MODIFIERS[m.modifier].built), seed).toBe(true);
      expect(laws.mods[0]!.modifier).toBe('amplify');
      expect(laws.mods.map((m) => m.modifier as string)).not.toContain('invert');
      expect(laws.flaws).toEqual([]);
    }
  });

  it('growth is dealt on every seed; no two cores share a principle, a look, or a hum; smells follow the group', () => {
    for (const seed of SEEDS) {
      const laws = dealLaws(seed, streamsFor(seed));
      expect(laws.cores.some((c) => c.principle === 'growth'), seed).toBe(true);
      expect(unique(laws.cores.map((c) => c.principle)), seed).toBe(true);
      expect(unique(laws.cores.map((c) => c.look)), seed).toBe(true);
      expect(unique(laws.cores.map((c) => c.hum)), seed).toBe(true);
      expect(unique(laws.mods.map((m) => m.modifier)), seed).toBe(true);
      expect(unique(laws.mods.map((m) => m.look)), seed).toBe(true);
      for (const c of laws.cores) {
        expect(CORE_LOOKS.some((l) => l.id === c.look)).toBe(true);
        expect(HUMS).toContain(c.hum);
        expect(CORE_SMELLS[PRINCIPLES[c.principle].group]).toContain(c.smell);
      }
      for (const m of laws.mods) {
        expect(MOD_LOOKS.some((l) => l.id === m.look)).toBe(true);
        expect(MOD_SMELLS).toContain(m.smell);
      }
    }
  });

  it('over 1,000 seeds: the deck of 17, dealt fairly, and every principle of each group sometimes left out (the mind group has a spare)', () => {
    const built = Object.values(PRINCIPLES).filter((p) => p.built);
    expect(built.map((p) => p.id)).toEqual(['growth', 'shrink', 'lighten', 'weigh', 'haste', 'slow', 'mend', 'wither', 'heat', 'freeze', 'set', 'spark', 'drain', 'hide', 'enrage', 'pacify', 'swap']);
    const dealt: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) {
      const seed = `fair-${i}`;
      const laws = dealLaws(seed, streamsFor(seed));
      expect(laws.cores.map((c) => PRINCIPLES[c.principle].group), seed).toEqual(['body', 'body', 'body', 'matter', 'matter', 'matter', 'mind', 'mind']);
      expect(laws.cores.some((c) => c.principle === 'growth'), seed).toBe(true);
      expect(unique(laws.cores.map((c) => c.principle)), seed).toBe(true);
      for (const c of laws.cores) dealt[c.principle] = (dealt[c.principle] ?? 0) + 1;
    }
    expect(dealt.growth).toBe(1000);
    // Every other built principle is dealt on some seeds and not on others: none can be found by elimination.
    for (const p of built.filter((x) => x.id !== 'growth')) {
      expect(dealt[p.id] ?? 0, p.id).toBeGreaterThan(0);
      expect(dealt[p.id] ?? 0, p.id).toBeLessThan(1000);
    }
    expect((dealt.enrage ?? 0) + (dealt.pacify ?? 0) + (dealt.swap ?? 0)).toBe(2000);
  });

  it('over 1,000 seeds: each core kind takes 2 or 3 energies, each raising a different quality; every drive and join has a principle that is neither core’s own', () => {
    const takes = { 2: 0, 3: 0 };
    const raised: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) {
      const seed = `bench-${i}`;
      const laws = dealLaws(seed, streamsFor(seed));
      for (const c of laws.cores) {
        const mine = laws.feeds.filter((f) => f.look === c.look);
        expect([2, 3], seed).toContain(mine.length);
        takes[mine.length as 2 | 3]++;
        expect(unique(mine.map((f) => f.energy)), seed).toBe(true);
        expect(unique(mine.map((f) => f.raises)), seed).toBe(true);
        for (const f of mine) {
          expect(ENERGIES).toContain(f.energy);
          expect(QUALITIES).toContain(f.raises);
          expect(feedOf(laws, c.look, f.energy)).toBe(f.raises);
          raised[f.raises] = (raised[f.raises] ?? 0) + 1;
        }
        for (const e of ENERGIES) if (!mine.some((f) => f.energy === e)) expect(feedOf(laws, c.look, e)).toBeNull();
      }
      expect(laws.feeds.every((f) => laws.cores.some((c) => c.look === f.look))).toBe(true);
      expect(laws.pairings.filter((p) => p.how === 'drive')).toHaveLength(64);
      expect(laws.pairings.filter((p) => p.how === 'join')).toHaveLength(36);
      for (const a of laws.cores) {
        for (const b of laws.cores) {
          const drive = pairingOf(laws, 'drive', a.look, b.look);
          const join = pairingOf(laws, 'join', a.look, b.look);
          for (const p of [drive, join]) {
            expect(p, seed).not.toBeNull();
            expect(PRINCIPLES[p!].built).toBe(true);
            expect(p).not.toBe(a.principle);
            expect(p).not.toBe(b.principle);
          }
          expect(pairingOf(laws, 'join', b.look, a.look)).toBe(join);
        }
      }
      expect(pairingOf(laws, 'drive', 'noSuchLook', laws.cores[0]!.look)).toBeNull();
    }
    // Both counts are dealt, and every quality is raised somewhere.
    expect(takes[2]).toBeGreaterThan(0);
    expect(takes[3]).toBeGreaterThan(0);
    for (const q of QUALITIES) expect(raised[q] ?? 0, q).toBeGreaterThan(0);
  });

  it('every look turns up across seeds, so none can be read by its being always there', () => {
    const seen: string[] = [];
    for (const seed of SEEDS) for (const k of [...dealLaws(seed, streamsFor(seed)).cores.map((c) => c.look), ...dealLaws(seed, streamsFor(seed)).mods.map((m) => m.look)]) if (!seen.includes(k)) seen.push(k);
    expect(seen.length).toBe(CORE_LOOKS.length + MOD_LOOKS.length);
  });
});

describe('the starting stock', () => {
  it('holds three pieces each of a growth core, two other cores, and three modifiers, and 40 parts; every kind in it is met', () => {
    for (const seed of SEEDS) {
      const s = testState(seed);
      const growth = s.laws.cores.find((c) => c.principle === 'growth')!.look;
      const kinds = storeKinds(s);
      expect(kinds[0], seed).toBe(growth);
      expect(kinds.filter(isCoreLook)).toHaveLength(3);
      expect(s.hook.pieces).toHaveLength(18);
      expect(s.hook.parts).toBe(40);
      for (const kind of kinds) {
        expect(heldCount(s, kind)).toBe(3);
        expect(s.laws.cores.some((c) => c.look === kind) || s.laws.mods.some((m) => m.look === kind), seed).toBe(true);
        const page = s.known.kinds.find((p) => p.kind === kind)!;
        expect(page).toMatchObject({ role: isCoreLook(kind) ? 'core' : 'modifier', tallies: [], ink: null });
      }
      expect(s.known.kinds).toHaveLength(kinds.length);
    }
  });

  it('a page knows its look, hum, and smell, never its principle', () => {
    const s = testState('page');
    for (const page of s.known.kinds) {
      expect(Object.keys(page).sort()).toEqual(['hum', 'ink', 'kind', 'met', 'role', 'smell', 'tallies']);
      if (page.role === 'core') expect(page.hum).not.toBeNull();
      else expect(page.hum).toBeNull();
    }
  });
});

describe('dealt and known (SPEC 18.6)', () => {
  it('a different deal leaves the island and the base the same', () => {
    const seed = 'core-1'; // the seed tests/core.test.ts runs newGame on
    const a = newGame({ seed, applicant: '' });
    const rng = streamsFor(seed);
    rng.laws = makeRng('another deal entirely', 'laws');
    const world = makeIsland(seed, rng);
    const base = placeBase(world);
    const laws = dealLaws(seed, rng);
    expect(laws).not.toEqual(a.laws);
    expect(hashValue(world)).toBe(hashValue(a.world));
    expect(hashValue(base)).toBe(hashValue({ rooms: a.rooms, fixtures: a.fixtures, bodies: a.bodies }));
  });
});
