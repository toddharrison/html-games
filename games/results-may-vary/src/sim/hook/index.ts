// The hook (SPEC 10, 11): the stock, the fever at the workbench, Device N, a trial at the console, the thing in
// hand and the ray fired from it, the notebook, and the test gone wrong. The workbench is sim/hook/bench.ts, the
// console and the chamber sim/hook/chamber.ts, the hand sim/hook/hand.ts (what it holds: held.ts), a use and what is
// seen of it sim/hook/trial.ts, how a device works on a body sim/hook/effect.ts and on the base sim/hook/ray.ts,
// the test gone wrong sim/hook/breakout.ts, bodies outgrowing the rack or the pen sim/hook/kept.ts, the notebook sim/hook/notebook.ts. Only sim/hook/ reads the laws.

import { shuffle } from '@html-games/core';
import { HOOK } from '../../content/hook.ts';
import { isCoreLook } from '../../content/looks.ts';
import type { Command } from '../commands.ts';
import { coreOf, modOf } from '../laws.ts';
import type { GameState } from '../state.ts';
import { pickUp, putDown, startBuild, startDismantle, startRecharge, tickBench } from './bench.ts';
import { applyConsole, tickChamber } from './chamber.ts';
import { applyHand, tickHand } from './hand.ts';
import { tickKept } from './kept.ts';
import { pageOf } from './notebook.ts';

/** A kind met (handled): its page opens with its look, role, hum, and smell, from the deal. Idempotent. */
export function meet(s: GameState, kind: string): void {
  if (pageOf(s.known, kind)) return;
  const core = coreOf(s.laws, kind);
  const mod = modOf(s.laws, kind);
  const role = isCoreLook(kind) ? 'core' : 'modifier';
  s.known.kinds.push({ kind, role, hum: core?.hum ?? null, smell: core?.smell ?? mod?.smell ?? '', met: s.tick, tallies: [], ink: null });
}

/**
 * Set up the stock and the notebook at a run's start (after the deal). The cabinet gets two each of three core
 * kinds (a growth core always among them, so the test gone wrong can be reached on any seed) and three modifier
 * kinds, drawn from the deal on the `laws` stream: 12 components, enough to ink two or three kinds. And 40 parts.
 * Every kind stocked is met: its page is open.
 */
export function startHook(s: GameState): void {
  const r = s.rng.laws;
  const growth = s.laws.cores.find((c) => c.principle === 'growth')!;
  const cores = [growth.look, ...shuffle(r, s.laws.cores.filter((c) => c !== growth).map((c) => c.look)).slice(0, 2)];
  const mods = shuffle(r, s.laws.mods.map((m) => m.look)).slice(0, 3);
  const each = HOOK.cabinet / (cores.length + mods.length);
  s.hook.stock = [...cores, ...mods].map((kind) => ({ kind, n: each }));
  s.hook.parts = HOOK.startParts;
  for (const st of s.hook.stock) meet(s, st.kind);
}

/** Apply a workbench, console, or hand command. True if it applied. */
export function applyHook(s: GameState, cmd: Command): boolean {
  switch (cmd.c) {
    case 'build':
      return startBuild(s, cmd);
    case 'pickup':
      return pickUp(s, cmd.device);
    case 'putdown':
      return putDown(s);
    case 'recharge':
      return startRecharge(s);
    case 'dismantle':
      return startDismantle(s, cmd.device);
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
 * A tick: work at the bench, the hands, then the console and the chamber (landings due, effects ending on bodies and
 * the base, the subject's time).
 */
export function tickHook(s: GameState): void {
  tickBench(s);
  tickHand(s);
  tickChamber(s);
  tickKept(s);
}
