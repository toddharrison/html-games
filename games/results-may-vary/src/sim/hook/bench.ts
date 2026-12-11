// The workbench (SPEC 10.1, 7.3): the fever and recharging. Work runs on the clock only on ticks the scientist is at
// the bench; walking away breaks it off and coming back picks it up where it stopped. The fever takes the
// components and parts from the stores when it starts and makes Device N on the bench when done, its flaw dealt
// from the `fever` stream into the laws, hidden. The bench holds any number of finished devices: the device in hand
// is set down on it and any lying there taken up (SPEC 7.4), standing at it.
//
// PLACEHOLDER (the early look): one form, the ray; one flaw a device, from misfire, bang, echo, and burnout (no
// extra flaw for a fever broken off).

import { pick } from '@html-games/core';
import { FLAW_IDS, FLAW_ODDS, FLAWS } from '../../content/flaws.ts';
import { HOOK } from '../../content/hook.ts';
import { isCoreLook, isModLook } from '../../content/looks.ts';
import type { Command } from '../commands.ts';
import type { GameState } from '../state.ts';
import { stationAt } from './stations.ts';
import type { Device } from './types.ts';

function held(s: GameState, kind: string): number {
  return s.hook.stock.find((x) => x.kind === kind)?.n ?? 0;
}

function take(s: GameState, kind: string): void {
  const st = s.hook.stock.find((x) => x.kind === kind)!;
  st.n--;
}

/** Put a component back in the cabinet. */
export function giveBack(s: GameState, kind: string): void {
  const st = s.hook.stock.find((x) => x.kind === kind);
  if (st) st.n++;
  else s.hook.stock.push({ kind, n: 1 });
}

export function deviceOf(s: GameState, n: number | null): Device | null {
  return n === null ? null : (s.hook.devices.find((d) => d.n === n) ?? null);
}

/** `build`: at the workbench, nothing under way there, a core and up to two modifiers in stock, parts for a ray. */
export function startBuild(s: GameState, cmd: Extract<Command, { c: 'build' }>): boolean {
  if (!stationAt(s, 'workbench') || s.hook.bench) return false;
  if (typeof cmd.core !== 'string' || !Array.isArray(cmd.mods) || cmd.mods.length > HOOK.maxMods) return false;
  if (!isCoreLook(cmd.core) || held(s, cmd.core) < 1) return false;
  for (const m of cmd.mods) {
    if (typeof m !== 'string' || !isModLook(m)) return false;
    if (cmd.mods.filter((x) => x === m).length > held(s, m)) return false;
  }
  if (s.hook.parts < HOOK.rayParts) return false;
  take(s, cmd.core);
  for (const m of cmd.mods) take(s, m);
  s.hook.parts -= HOOK.rayParts;
  s.hook.bench = { job: 'fever', core: cmd.core, mods: cmd.mods.slice(), done: 0, need: HOOK.feverTicks };
  return true;
}

/** `pickup`: the device lying on the bench into the empty hand, at the workbench. */
export function pickUp(s: GameState, n: number): boolean {
  const d = deviceOf(s, n);
  if (!stationAt(s, 'workbench') || !d || d.where !== 'bench' || s.scientist.hand !== null) return false;
  d.where = 'hand';
  s.scientist.hand = d.n;
  return true;
}

/** `putdown`: the device in hand onto the bench, at the workbench, unless it is being recharged there. */
export function putDown(s: GameState): boolean {
  const d = deviceOf(s, s.scientist.hand);
  if (!stationAt(s, 'workbench') || !d || (s.hook.bench?.job === 'recharge' && s.hook.bench.device === d.n)) return false;
  d.where = 'bench';
  s.scientist.hand = null;
  return true;
}

/** `recharge`: the device in hand, short of charges, at the workbench with nothing else under way there. */
export function startRecharge(s: GameState): boolean {
  const d = deviceOf(s, s.scientist.hand);
  if (!stationAt(s, 'workbench') || s.hook.bench || !d || d.charges >= HOOK.charges) return false;
  s.hook.bench = { job: 'recharge', device: d.n, done: 0, need: HOOK.rechargeTicks };
  return true;
}

/** A tick at the bench: work goes on only while the scientist is there. */
export function tickBench(s: GameState): void {
  const w = s.hook.bench;
  if (!w || !stationAt(s, 'workbench')) return;
  if (w.job === 'recharge') {
    const d = deviceOf(s, w.device);
    // The device left the hand while the recharge was broken off (mounted at the console): it ends.
    if (!d || s.scientist.hand !== d.n) {
      s.hook.bench = null;
      return;
    }
    if (++w.done >= w.need) {
      d.charges = HOOK.charges;
      s.hook.bench = null;
    }
    return;
  }
  if (++w.done < w.need) return;
  const n = s.hook.devices.length + 1;
  s.hook.devices.push({ n, core: w.core, mods: w.mods, charges: HOOK.charges, where: 'bench' });
  const built = FLAW_IDS.filter((f) => FLAWS[f].built);
  s.laws.flaws.push({ device: n, flaw: pick(s.rng.fever, built), odds: pick(s.rng.fever, FLAW_ODDS) });
  s.known.devices.push({ n, parts: [w.core, ...w.mods], trials: [], flaws: [] });
  s.hook.bench = null;
}
