// A new run from its setup (SPEC 4.5): the streams, the island, the base, the deal, then the hook's start. The
// island and the base read no deal stream, so changing the deal leaves the island alone (SPEC 18.6).

import { placeBase } from './base.ts';
import { newClock } from './clock.ts';
import { makeIsland } from './island/index.ts';
import { dealLaws } from './laws.ts';
import { applicantName } from './names.ts';
import { startHook } from './hook/index.ts';
import { emptyHook, emptyKnown } from './hook/types.ts';
import { streamsFor } from './rng.ts';
import { newScientist } from './scientist.ts';
import type { GameState, Setup } from './state.ts';

export function newGame(setup: Setup): GameState {
  const rng = streamsFor(setup.seed);
  const world = makeIsland(setup.seed, rng);
  const base = placeBase(world);
  const laws = dealLaws(setup.seed, rng);
  const s: GameState = {
    setup: { seed: setup.seed, applicant: setup.applicant },
    applicant: setup.applicant.trim() || applicantName(setup.seed),
    tick: 0,
    clock: newClock(),
    rng,
    world,
    rooms: base.rooms,
    fixtures: base.fixtures,
    bodies: base.bodies,
    scientist: newScientist(0),
    hook: emptyHook(),
    laws,
    known: emptyKnown(),
    incidentAt: 0,
    noises: [],
    ending: null,
  };
  startHook(s);
  return s;
}
