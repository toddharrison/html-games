// What each pinned seed (tools/pins.ts) must offer, as a rule that can be asked of any seed (SPEC 17.6):
// `npm run repin` keeps a pin whose rule still holds and finds another where it doesn't. A rule says why it
// fails, or null. The scenes' own tests (tests/scenesSuite.ts) ask the same things of the pins.

import { gamingBanned } from '../sim/law.ts';
import { hashValue } from '../sim/hash.ts';
import { newGame, sectorFor } from '../sim/newGame.ts';
import { presetSetup } from '../sim/setup.ts';
import type { GameState } from '../sim/state.ts';
import { replay } from '../sim/step.ts';
import { contactKindOf, meet, peopleHere } from '../sim/trust.ts';
import { contactJobs } from '../sim/work.ts';
import { player } from './play.ts';
import type { Pin } from './pins.ts';
import { playScene, sceneCheck, SCENES } from './scenes.ts';

/** A scene played on a seed: null if it gets where it says and its record replays to the same state, else why. */
export function scenePlays(name: string, seed: string): string | null {
  let r;
  try {
    r = playScene(name, seed);
  } catch (e) {
    return (e as Error).message;
  }
  const wrong = sceneCheck(name, r);
  if (wrong) return wrong;
  return hashValue(replay(r.state.setup, r.recorded, r.state.tick)) === hashValue(r.state) ? null : 'its record replays to another state';
}

/** Every scene on a seed: each plays, or fails as it says it may where the sector lacks its situation. */
export function scenesHold(seed: string): string | null {
  for (const scene of SCENES) {
    const why = scenePlays(scene.name, seed);
    if (why && !scene.mayFail?.test(why)) return `${scene.name}: ${why}`;
  }
  return null;
}

/** Ashore at the start, as the tests' `ashoreAt`. */
function ashoreAt(seed: string): GameState {
  const s = newGame(seed);
  player(s).goAshore();
  return s;
}

export interface PinRule {
  /** The seeds tried, in order: `<from>-1`, `<from>-2`, ... */
  from: string;
  /** Another pin's seed to try first (the raids on the pirates' seed). */
  first?: Pin;
  holds(seed: string): string | null;
}

export const PIN_RULES: Record<Pin, PinRule> = {
  scene: {
    from: 'tour',
    holds: (seed) => {
      const s = newGame(seed);
      if (gamingBanned(s, s.ship.docked!)) return 'gaming is against the law at the start';
      return scenesHold(seed);
    },
  },
  banned: {
    from: 'tour',
    holds: (seed) => {
      const s = newGame(seed);
      if (!gamingBanned(s, s.ship.docked!)) return 'gaming is lawful at the start';
      // The tables let back for the house's share (tests/gamingLaw.test.ts): never by a congregation.
      if (!s.sector.places.some((p) => gamingBanned(s, p.id) && s.sector.polities[p.owner]!.kind !== 'congregation')) return 'only congregations ban gaming';
      return scenePlays('backgame', seed) ?? scenePlays('raid', seed) ?? scenesHold(seed);
    },
  },
  pirates: { from: 'pirate', holds: (seed) => scenePlays('pirates', seed) ?? scenePlays('fight', seed) },
  raids: { from: 'pirate', first: 'pirates', holds: (seed) => scenePlays('raids', seed) },
  sky: { from: 'sky', holds: (seed) => scenePlays('sky', seed) },
  lift: {
    from: 'live',
    holds: (seed) => {
      const s = ashoreAt(seed);
      for (const n of peopleHere(s, s.ship.docked!)) {
        const kind = contactKindOf(s.sector.people[n]!.trade);
        if (kind !== 'fixer' && kind !== 'fence') continue;
        const a = meet(s, n, 'bar')!;
        a.trust = 65;
        if (contactJobs(s, a).some((j) => j.idea?.id === 'lift')) return null;
      }
      return 'no fixer or fence at the start offers the lift';
    },
  },
  living: {
    from: 'tour',
    holds: (seed) => {
      const s = ashoreAt(seed);
      const kinds = peopleHere(s, s.ship.docked!).map((n) => contactKindOf(s.sector.people[n]!.trade));
      const lacks = ['fixer', 'broker', 'lender'].filter((k) => !kinds.includes(k as never));
      return lacks.length ? `no ${lacks.join(' or ')} at the start` : null;
    },
  },
  bothClasses: {
    from: 'tour',
    holds: (seed) => {
      const others = sectorFor(presetSetup(seed)).others;
      return others.whippet && others.bullock ? null : 'no Whippet, or no Bullock, in a lender\'s hands';
    },
  },
  noBullock: {
    from: 'pirate',
    holds: (seed) => (sectorFor(presetSetup(seed)).others.bullock ? 'a lender holds a Bullock' : null),
  },
};
