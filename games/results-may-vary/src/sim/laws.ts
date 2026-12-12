// The deal (SPEC 10.3, 18.6): which component carries which principle or modifier on this island, and every
// device's hidden flaws. They live here and nowhere else; render/ and ui/ never read them
// (tests/known-guard.test.ts), and outside this file only sim/hook/ does. Dealt from the `laws` stream only;
// generation never reads it. Flaws are added in the fever, from the `fever` stream (sim/hook/bench.ts).
//
// The deck is this build's (content/principles.ts, content/modifiers.ts: `built`): 3 body principles of 8, growth
// always among them (the fair deal, with growth standing in for the plot's principles: PLOT_PRINCIPLES, a
// placeholder); 3 matter of 6; 2 mind of 3, so the mind group has a spare; amplify, invert, and 4 of the 5 other
// built modifiers. A device may carry more than one flaw (sim/hook/bench.ts).

import { nextInt, shuffle } from '@html-games/core';
import type { FlawId } from '../content/flaws.ts';
import { CORE_LOOKS, CORE_SMELLS, HUMS, MOD_LOOKS, MOD_SMELLS, type HumId } from '../content/looks.ts';
import { MODIFIER_IDS, MODIFIERS, MODIFIERS_DEALT, type ModifierId } from '../content/modifiers.ts';
import { DEAL_COUNTS, PLOT_PRINCIPLES, PRINCIPLE_IDS, PRINCIPLES, type PrincipleGroup, type PrincipleId } from '../content/principles.ts';
import type { Streams } from './rng.ts';

/** A core kind: its look carries a principle, a hum, and a smell from its principle's group. */
export interface DealtCore {
  look: string;
  principle: PrincipleId;
  hum: HumId;
  smell: string;
}

export interface DealtModifier {
  look: string;
  modifier: ModifierId;
  smell: string;
}

/** A device's hidden flaw (SPEC 10.8): it shows on 1 use in `odds`. */
export interface DealtFlaw {
  device: number;
  flaw: FlawId;
  odds: number;
}

export interface Laws {
  /** 8 cores: 3 body, 3 matter, 2 mind, in that order. */
  cores: DealtCore[];
  /** 6 modifiers: amplify and invert first. */
  mods: DealtModifier[];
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

  return { cores, mods, flaws: [] };
}

/** The dealt core of a kind, or null if the kind isn't a core this seed. */
export function coreOf(laws: Laws, kind: string): DealtCore | null {
  return laws.cores.find((c) => c.look === kind) ?? null;
}

export function modOf(laws: Laws, kind: string): DealtModifier | null {
  return laws.mods.find((m) => m.look === kind) ?? null;
}
