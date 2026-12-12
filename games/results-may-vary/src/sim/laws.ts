// The deal (SPEC 10.3, 18.6): which component carries which principle or modifier on this island, which energies
// each core kind takes and what each raises, every pairing's principle, and every device's hidden flaws. They live here and nowhere else; render/ and ui/ never read them
// (tests/known-guard.test.ts), and outside this file only sim/hook/ does. Dealt from the `laws` stream only;
// generation never reads it. Flaws are added in the fever, from the `fever` stream (sim/hook/bench.ts).
//
// The deck is this build's (content/principles.ts, content/modifiers.ts: `built`): 3 body principles of 8, growth
// always among them (the fair deal, with growth standing in for the plot's principles: PLOT_PRINCIPLES, a
// placeholder); 3 matter of 6; 2 mind of 3, so the mind group has a spare; amplify and 4 of the 5 other built
// modifiers. Then, after those: for each core kind, 2 or 3 of the four energies, each raising a different one of the
// four qualities; and for every pairing of core kinds (each driving each, its own kind too; each two joined, its own
// kind too) a principle drawn from the built deck less its two cores' own. A device may carry more than one flaw
// (sim/hook/bench.ts).

import { chance, nextInt, pick, shuffle } from '@html-games/core';
import { BENCH, ENERGIES, QUALITIES, type EnergyId, type QualityId } from '../content/bench.ts';
import type { FlawId } from '../content/flaws.ts';
import { CORE_LOOKS, CORE_SMELLS, HUMS, MOD_LOOKS, MOD_SMELLS, type HumId } from '../content/looks.ts';
import { MODIFIER_IDS, MODIFIERS, MODIFIERS_DEALT, type ModifierId } from '../content/modifiers.ts';
import { DEAL_COUNTS, PLOT_PRINCIPLES, PRINCIPLE_IDS, PRINCIPLES, type PrincipleGroup, type PrincipleId } from '../content/principles.ts';
import type { Streams } from './rng.ts';

/** A core kind: its look carries a principle, a hum, and a smell from its principle's group. */
interface DealtCore {
  look: string;
  principle: PrincipleId;
  hum: HumId;
  smell: string;
}

interface DealtModifier {
  look: string;
  modifier: ModifierId;
  smell: string;
}

/** A core kind takes an energy, and each inlet of it fed raises one quality (SPEC 10.7). */
interface DealtFeed {
  look: string;
  energy: EnergyId;
  raises: QualityId;
}

/** A pairing's principle (SPEC 10.1): `a` driving `b`, or the two joined (a join's kinds in a fixed order). */
export interface DealtPairing {
  how: 'drive' | 'join';
  a: string;
  b: string;
  principle: PrincipleId;
}

/** A device's hidden flaw (SPEC 10.8): it shows on 1 use in `odds`. */
interface DealtFlaw {
  device: number;
  flaw: FlawId;
  odds: number;
}

export interface Laws {
  /** 8 cores: 3 body, 3 matter, 2 mind, in that order. */
  cores: DealtCore[];
  /** 5 modifiers: amplify first. */
  mods: DealtModifier[];
  /** Each core kind's 2 or 3 energies, in core order and the energies' order. */
  feeds: DealtFeed[];
  /** Every drive (64) and every join (36) of the core kinds. */
  pairings: DealtPairing[];
  /** Each device's, in device order: one, or more for a fever broken off or worked hurt or unrested. */
  flaws: DealtFlaw[];
}

function builtOf(group: PrincipleGroup): PrincipleId[] {
  return PRINCIPLE_IDS.filter((p) => PRINCIPLES[p].group === group && PRINCIPLES[p].built);
}

export function dealLaws(_seed: string, rng: Streams): Laws {
  const r = rng.laws;
  const principles: PrincipleId[] = [];
  for (const group of ['body', 'matter', 'mind'] as const) {
    const drawn = shuffle(r, builtOf(group)).slice(0, DEAL_COUNTS[group]);
    principles.push(...drawn);
  }
  // The fair deal: if no plot principle was drawn, the first of them takes the place of a drawn one of its group.
  if (!PLOT_PRINCIPLES.some((p) => principles.includes(p))) {
    const plot = PLOT_PRINCIPLES[0]!;
    const ofGroup = principles.flatMap((p, i) => (PRINCIPLES[p].group === PRINCIPLES[plot].group ? [i] : []));
    principles[ofGroup[nextInt(r, ofGroup.length)]!] = plot;
  }
  const looks = shuffle(r, CORE_LOOKS).slice(0, principles.length);
  const hums = shuffle(r, HUMS).slice(0, principles.length);
  const cores: DealtCore[] = principles.map((principle, i) => {
    const smells = CORE_SMELLS[PRINCIPLES[principle].group];
    return { look: looks[i]!.id, principle, hum: hums[i]!, smell: smells[nextInt(r, smells.length)]! };
  });

  const always = MODIFIER_IDS.filter((m) => MODIFIERS[m].always);
  const others = shuffle(
    r,
    MODIFIER_IDS.filter((m) => MODIFIERS[m].built && !MODIFIERS[m].always),
  ).slice(0, MODIFIERS_DEALT - always.length);
  const modIds = [...always, ...others];
  const modLooks = shuffle(r, MOD_LOOKS).slice(0, modIds.length);
  const modSmells = shuffle(r, MOD_SMELLS).slice(0, modIds.length);
  const mods: DealtModifier[] = modIds.map((modifier, i) => ({ look: modLooks[i]!.id, modifier, smell: modSmells[i]! }));

  const feeds: DealtFeed[] = [];
  for (const c of cores) {
    const n = chance(r, BENCH.threeEnergies.num, BENCH.threeEnergies.den) ? 3 : 2;
    const takes = shuffle(r, ENERGIES).slice(0, n);
    const raises = shuffle(r, QUALITIES);
    for (const energy of ENERGIES) {
      const i = takes.indexOf(energy);
      if (i >= 0) feeds.push({ look: c.look, energy, raises: raises[i]! });
    }
  }

  const built = PRINCIPLE_IDS.filter((p) => PRINCIPLES[p].built);
  const pairings: DealtPairing[] = [];
  const pair = (how: 'drive' | 'join', a: DealtCore, b: DealtCore) => {
    pairings.push({ how, a: a.look, b: b.look, principle: pick(r, built.filter((p) => p !== a.principle && p !== b.principle)) });
  };
  for (const a of cores) for (const b of cores) pair('drive', a, b);
  for (const a of cores) for (const b of cores) if (a.look <= b.look) pair('join', a, b);

  return { cores, mods, feeds, pairings, flaws: [] };
}

/** The dealt core of a kind, or null if the kind isn't a core this seed. */
export function coreOf(laws: Laws, kind: string): DealtCore | null {
  return laws.cores.find((c) => c.look === kind) ?? null;
}

export function modOf(laws: Laws, kind: string): DealtModifier | null {
  return laws.mods.find((m) => m.look === kind) ?? null;
}

/** What an inlet of this energy fed on a core of this kind raises, or null if the kind doesn't take it. */
export function feedOf(laws: Laws, kind: string, energy: EnergyId): QualityId | null {
  return laws.feeds.find((f) => f.look === kind && f.energy === energy)?.raises ?? null;
}

/** A pairing's principle: `a` driving `b`, or the two joined (either order); null if either isn't a core kind. */
export function pairingOf(laws: Laws, how: 'drive' | 'join', a: string, b: string): PrincipleId | null {
  const [x, y] = how === 'join' && b < a ? [b, a] : [a, b];
  return laws.pairings.find((p) => p.how === how && p.a === x && p.b === y)?.principle ?? null;
}
