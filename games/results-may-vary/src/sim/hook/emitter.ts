// The emitter (SPEC 10.6, 7.4): a device with a dish. Switched on (a job of the hands, sim/hook/hand.ts) it pulses at
// once, and again every game hour while it is on: in the hand, lying on the floor, or lying on the workbench, where
// it is. A pulse is a use at the device's own dial (sim/hook/trial.ts): it spends the dose in charges, fires the dish
// alone, and lands on everything in the dish's field. An emitter that can't pulse again (its charges short of its
// dial, burned out, mounted, taken apart) is off. Every pulse of a dish, a use from the hand's and a trial's too, is
// listed in `hook.pulses` for an hour, for the screens.

import { FORMS } from '../../content/bench.ts';
import { HOOK } from '../../content/hook.ts';
import type { GameState } from '../state.ts';
import { driven } from './held.ts';
import { handCell } from './ray.ts';
import { useDevice } from './trial.ts';
import type { Device } from './types.ts';

export function hasDish(d: Device): boolean {
  return d.ends.some((e) => e.thing === 'dish');
}

export function hasBarrel(d: Device): boolean {
  return d.ends.some((e) => e.thing === 'barrel');
}

/** The cell a device pulses from: the hand that holds it, where it lies on the floor, the workbench it lies on; null anywhere else. */
function cellOf(s: GameState, d: Device): { x: number; y: number } | null {
  if (d.where === 'hand') return handCell(s);
  if (d.where === 'floor') return d.at;
  const bench = d.where === 'bench' ? s.fixtures.find((f) => f.kind === 'workbench') : undefined;
  return bench ? { x: bench.x, y: bench.y } : null;
}

/** The dish pulses where the device is, if it can; an emitter that can't pulse again goes off. */
function pulse(s: GameState, d: Device): void {
  const cell = cellOf(s, d);
  if (cell && d.charges >= d.dial) {
    d.pulsed = s.tick;
    useDevice(s, d, d.dial, { from: 'pulse', cell }, driven(s), { x: cell.x * 1000 + 500, y: cell.y * 1000 + 500 });
  }
  if (!cell || d.charges < d.dial) d.on = false;
}

/** The switch thrown: off, or on with a pulse at once. */
export function throwSwitch(s: GameState, d: Device): void {
  d.on = !d.on;
  if (d.on) pulse(s, d);
}

/** A tick: every emitter that is on pulses when its hour is up; pulses over an hour old are forgotten. */
export function tickEmitters(s: GameState): void {
  for (const d of s.hook.devices) if (d.on && d.pulsed !== undefined && s.tick - d.pulsed >= FORMS.emitter.pulseTicks) pulse(s, d);
  s.hook.pulses = s.hook.pulses.filter((p) => s.tick - p.tick < HOOK.changedTicks);
}
