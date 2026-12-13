// The emitter (SPEC 10.6, 7.4): a device with a dish. Switched on (a job of the hands, sim/hook/hand.ts) it pulses at
// once, and again every game hour while it is on: in the hand, lying on the floor, lying on the workbench, or hung on
// the device rack over it, where it is. A pulse is a use at the device's own dial (sim/hook/trial.ts): it draws on the sources, fires the dish
// alone, and lands on everything in the dish's field. An emitter that can't pulse again (its sources feeding no core
// that reaches its dish at its dial, burned out, mounted, opened or filled at the bench, taken apart) is off. Every
// pulse of a dish, a use from the hand's and a trial's too, is listed in `hook.pulses` for an hour, for the screens.

import { FORMS } from '../../content/bench.ts';
import { HOOK } from '../../content/hook.ts';
import type { GameState } from '../state.ts';
import { driven } from './held.ts';
import { handCell } from './ray.ts';
import { firingEnds, useDevice } from './trial.ts';
import type { Device } from './types.ts';

export function hasDish(d: Device): boolean {
  return d.ends.some((e) => e.thing === 'dish');
}

/** The cell a device pulses from: the hand that holds it, where it lies on the floor, the workbench it lies on, the rack it hangs on; null anywhere else. */
function cellOf(s: GameState, d: Device): { x: number; y: number } | null {
  if (d.where === 'hand') return handCell(s);
  if (d.where === 'floor') return d.at;
  const at = d.where === 'bench' ? s.fixtures.find((f) => f.kind === 'workbench') : d.where === 'rack' ? s.fixtures.find((f) => f.kind === 'deviceRack') : undefined;
  return at ? { x: at.x, y: at.y } : null;
}

/** Can the dish pulse at the device's dial: do its sources feed a core whose charge reaches it? */
export function canPulse(s: GameState, d: Device): boolean {
  return firingEnds(s, d, d.dial, 'pulse').length > 0;
}

/** The dish pulses where the device is, if it can; an emitter that can't pulse again goes off. */
function pulse(s: GameState, d: Device): void {
  const cell = cellOf(s, d);
  if (cell && canPulse(s, d)) {
    d.pulsed = s.tick;
    useDevice(s, d, d.dial, { from: 'pulse', cell }, driven(s), { x: cell.x * 1000 + 500, y: cell.y * 1000 + 500 });
  }
  if (!cell || !canPulse(s, d)) d.on = false;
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
