// What each pinned seed (tools/pins.ts) must offer, as a rule that can be asked of any seed (SPEC 18.10): `npm run
// repin` keeps a pin whose rule still holds and finds another where it doesn't. A rule reads what a seed offers
// through the laws and the state a new game makes (tools may read the laws; render/ and ui/ may not), or plays the
// scenes pinned to it, and says why it fails, or null. tests/pins.test.ts asks every rule of its pin.

import type { ModifierId } from '../content/modifiers.ts';
import type { PrincipleId } from '../content/principles.ts';
import { coreOf, modOf } from '../sim/laws.ts';
import { newGame } from '../sim/newGame.ts';
import type { GameState } from '../sim/state.ts';
import type { Pin } from './pins.ts';
import { playScene } from './scenes.ts';

interface PinRule {
  /** The seeds tried, in order: `<from>-1`, `<from>-2`, ... */
  from: string;
  holds(seed: string): string | null;
}

/** The kinds met (at a run's start, what the stores hold), read through the deal: the cores' principles and the modifiers, in stock order. */
export function cabinet(s: GameState): { cores: PrincipleId[]; mods: ModifierId[] } {
  const cores: PrincipleId[] = [];
  const mods: ModifierId[] = [];
  for (const k of s.known.kinds) {
    const c = coreOf(s.laws, k.kind);
    const m = modOf(s.laws, k.kind);
    if (c) cores.push(c.principle);
    else if (m) mods.push(m.modifier);
  }
  return { cores, mods };
}

const dealt = (seed: string) => cabinet(newGame({ seed, applicant: '' }));

/** A rule: the cabinet holds a core of one of these principles. */
const core = (from: string, want: PrincipleId[]): PinRule => ({
  from,
  holds: (seed) => (dealt(seed).cores.some((p) => want.includes(p)) ? null : `no core of ${want.join(' or ')} in the cabinet`),
});
/** A rule: the cabinet holds one of these modifiers. */
const mod = (from: string, want: ModifierId[]): PinRule => ({
  from,
  holds: (seed) => (dealt(seed).mods.some((m) => want.includes(m)) ? null : `no ${want.join(' or ')} in the cabinet`),
});

/** A rule: these scenes play on the seed (what each needs of the deal, and of the rolls it makes on the way). */
const plays = (from: string, scenes: string[]): PinRule => ({
  from,
  holds: (seed) => {
    for (const name of scenes) {
      try {
        playScene(name, seed);
      } catch (e) {
        return (e as Error).message;
      }
    }
    return null;
  },
});

/** The scale reads these principles' signs (SPEC 11.3): the chamber's easiest to ink. */
const SCALE_READ: PrincipleId[] = ['growth', 'shrink', 'lighten', 'weigh'];

export const PIN_RULES: Record<Pin, PinRule> = {
  scaleCores: {
    from: 'scale',
    holds: (seed) => (dealt(seed).cores.every((p) => SCALE_READ.includes(p)) ? null : 'a core the scale does not read'),
  },
  eyeCore: core('eye', ['haste', 'slow', 'heat', 'freeze']),
  temperCore: core('temper', ['enrage', 'pacify']),
  swapCore: core('swap', ['swap']),
  harmCore: core('harm', ['wither', 'spark']),
  mendCore: core('mend', ['mend']),
  stillCore: core('still', ['set', 'drain', 'hide']),
  amplify: mod('amplify', ['amplify']),
  damp: mod('damp', ['damp']),
  watchedMod: mod('watched', ['delay', 'fix', 'fade']),
  notebookScene: plays('notebook', ['notebook']),
  cellsScene: plays('cells', ['cells']),
  boarReturns: plays('boar', ['fight', 'down', 'ending']),
  ratScene: plays('rat', ['rat']),
  stoopScene: plays('stoop', ['stoop']),
  emitterScene: plays('emitter', ['emitter']),
  reopenedScene: plays('reopened', ['reopened']),
  copperScene: plays('copper', ['copper']),
};
