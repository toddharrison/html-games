// The hook (SPEC 10, 11): the pieces in the stores, the case closed and the fever at the workbench, Device N, a
// trial at the console, the thing in hand and the ray fired from it, the emitter, the notebook, and the test gone
// wrong. The workbench is sim/hook/bench.ts, the console and the chamber sim/hook/chamber.ts, the hand
// sim/hook/hand.ts (what it holds: held.ts), an emitter's pulses sim/hook/emitter.ts, a use and what is seen of it
// sim/hook/trial.ts, how a device works on a body sim/hook/effect.ts and on the base sim/hook/ray.ts, the test gone wrong sim/hook/breakout.ts, bodies outgrowing the rack or the pen
// sim/hook/kept.ts, the notebook sim/hook/notebook.ts. Pieces: what is held sim/hook/pieces.ts, a new one rolled
// sim/hook/stores.ts, what flows in a case sim/hook/flow.ts, its lines and what a use draws on them
// sim/hook/lines.ts, an arrangement found by search sim/hook/router.ts. Only sim/hook/ reads the laws.
import { shuffle } from '@html-games/core';
import { VIAL_SHAPE_IDS } from '../../content/bench.ts';
import { HOOK } from '../../content/hook.ts';
import type { Command } from '../commands.ts';
import type { GameState } from '../state.ts';
import { meet, pickUp, putDown, startBuild, startDismantle, startFill, tickBench } from './bench.ts';
import { applyConsole, tickChamber } from './chamber.ts';
import { tickEmitters } from './emitter.ts';
import { applyHand, tickHand } from './hand.ts';
import { tickKept } from './kept.ts';
import { givePiece, giveSource } from './stores.ts';

export { meet } from './bench.ts';

/**
 * Set up the stores and the notebook at a run's start (after the deal). Three core kinds (a growth core always
 * among them, so the test gone wrong can be reached on any seed) and three modifier kinds are drawn from the deal on
 * the `laws` stream; three pieces of each go into the stores, each rolled on the `pieces` stream: 18. Then the sources,
 * all empty: 6 glass vials (one of each shape, then the rest rolled on the `vials` stream) and 3 battery packs. And
 * 40 parts. Every kind stocked is met: its page is open.
 */
export function startHook(s: GameState): void {
  const r = s.rng.laws;
  const growth = s.laws.cores.find((c) => c.principle === 'growth')!;
  const cores = [growth.look, ...shuffle(r, s.laws.cores.filter((c) => c !== growth).map((c) => c.look)).slice(0, 2)];
  const mods = shuffle(r, s.laws.mods.map((m) => m.look)).slice(0, 3);
  for (const kind of [...cores, ...mods]) {
    for (let i = 0; i < HOOK.piecesEach; i++) givePiece(s, kind);
    meet(s, kind);
  }
  for (let i = 0; i < HOOK.startVials; i++) giveSource(s, 'vial', VIAL_SHAPE_IDS[i]);
  for (let i = 0; i < HOOK.startPacks; i++) giveSource(s, 'pack');
  s.hook.parts = HOOK.startParts;
}

/** Apply a workbench, console, or hand command. True if it applied. */
export function applyHook(s: GameState, cmd: Command): boolean {
  switch (cmd.c) {
    case 'build':
      return startBuild(s, cmd);
    case 'fill':
      return startFill(s, cmd);
    case 'pickup':
      return pickUp(s, cmd.device);
    case 'putdown':
      return putDown(s);
    case 'dismantle':
      return startDismantle(s, cmd.device);
    case 'switch':
    case 'take':
    case 'drop':
    case 'exchange':
    case 'dial':
    case 'fire':
      return applyHand(s, cmd);
    case 'mount':
    case 'unmount':
    case 'load':
    case 'dose':
    case 'trial':
    case 'release':
    case 'letOut':
      return applyConsole(s, cmd);
    default:
      return false;
  }
}

/**
 * A tick: work at the bench, the hands, the emitters that are on, then the console and the chamber (landings due,
 * effects ending on bodies and the base, the subject's time).
 */
export function tickHook(s: GameState): void {
  tickBench(s);
  tickHand(s);
  tickEmitters(s);
  tickChamber(s);
  tickKept(s);
}
