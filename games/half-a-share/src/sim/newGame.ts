// A new run from its setup: everything the seed alone gives.

import { newCast } from './cast.ts';
import { placeCreatures } from './creatures.ts';
import { makeLevel } from './deep/level.ts';
import { makeDraught } from './draught.ts';
import { placeHireling } from './hireling.ts';
import { type Party, placeParty } from './party.ts';
import { streamsFor } from './rng.ts';
import type { GameState, Setup } from './state.ts';

export function newGame(setup: Setup): GameState {
  const rng = streamsFor(setup.seed);
  const level = makeLevel(rng.deep);
  const s: GameState = {
    setup: { ...setup },
    turn: 0,
    rng,
    level,
    bodies: [],
    items: [],
    hireling: { body: 0, background: 0, skills: { flame: 0, rope: 0, packing: 0, stealth: 0, binding: 0, mapping: 0 } },
    draught: makeDraught(level),
    crystal: 0,
    // Made by `placeParty` below, once the hireling's body is in.
    party: undefined as unknown as Party,
    creatures: [],
    cast: newCast(),
    end: null,
    events: [],
  };
  placeHireling(s, level);
  placeParty(s, level);
  if (setup.creatures !== false) placeCreatures(s);
  return s;
}
