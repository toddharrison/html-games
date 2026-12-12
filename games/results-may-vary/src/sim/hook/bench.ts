// The workbench (SPEC 10.1, 7.3): closing a case, the fever, recharging, and taking a device apart. `build` carries
// the whole arrangement (sim/hook/types.ts `Build`) and is checked here: every piece held in the stores, once; the
// case's own rules (sim/hook/flow.ts `closeProblems`); the parts there. Closing takes the pieces and the parts from
// the stores and opens the pages of the pairings its ends carry and the feeds it is fed. The fever is 10 game minutes
// for each piece, length of conduit, and thing screwed on; work runs on the clock only on ticks the scientist is at
// the bench (slower hurt or unrested, not at all badly hurt: sim/hook/stations.ts); walking away breaks it off and
// coming back picks it up where it stopped. Done, it makes Device N on the bench, its flaws dealt from the `fever`
// stream into the laws, hidden: one, one more if the fever was broken off, one more if the scientist worked it hurt
// or unrested (SPEC 10.8), each a different kind. The bench holds any number of finished devices: the device in hand
// is set down on it and any lying there taken up (SPEC 7.4), standing at it, at once. Taking one lying there apart
// (an hour) gives back its pieces, the same pieces; its parts and flaws are gone (SPEC 10.1).

import { pick } from '@html-games/core';
import { BENCH, CASES, CONDUIT, OUTSIDE } from '../../content/bench.ts';
import { FLAW_IDS, FLAW_ODDS, FLAWS } from '../../content/flaws.ts';
import { HOOK } from '../../content/hook.ts';
import { isCoreLook } from '../../content/looks.ts';
import type { Command } from '../commands.ts';
import { harmState } from '../harm.ts';
import { coreOf, modOf } from '../laws.ts';
import { deviceInHand } from '../scientist.ts';
import type { GameState } from '../state.ts';
import { closeProblems, flowOf, partsFor } from './flow.ts';
import { canAct } from './held.ts';
import { feedKey, keyOf, pageOf, pairingKey } from './notebook.ts';
import { buildKinds } from './pieces.ts';
import { stationAt, worksThisTick } from './stations.ts';
import type { Build, Charge, Device, End, Piece } from './types.ts';

/**
 * A page opened (idempotent): a kind met (handled), with its look, role, hum, and smell from the deal; or a pairing's
 * or a feed's, opened as a case carrying it is closed.
 */
export function meet(s: GameState, key: string): void {
  if (pageOf(s.known, key)) return;
  const k = keyOf(key);
  const core = coreOf(s.laws, key);
  const mod = modOf(s.laws, key);
  const role = k.is === 'pairing' ? 'pairing' : k.is === 'feed' ? 'feed' : isCoreLook(key) ? 'core' : 'modifier';
  s.known.kinds.push({ kind: key, role, hum: core?.hum ?? null, smell: core?.smell ?? mod?.smell ?? '', met: s.tick, tallies: [], ink: null });
}

const isInt = (v: unknown): v is number => Number.isInteger(v);
const isTurn = (v: unknown) => v === 0 || v === 1 || v === 2 || v === 3;
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Is this the shape of a `Build` (a command is plain data from outside: nothing about it is trusted)? */
function wellFormed(b: unknown): b is Build {
  if (!isObj(b) || typeof b.case !== 'string' || !Object.hasOwn(CASES, b.case)) return false;
  if (!Array.isArray(b.placed) || !Array.isArray(b.laid) || !Array.isArray(b.fitted)) return false;
  return (
    b.placed.every((p) => isObj(p) && isInt(p.piece) && isInt(p.x) && isInt(p.y) && isTurn(p.r)) &&
    b.laid.every((c) => isObj(c) && typeof c.conduit === 'string' && Object.hasOwn(CONDUIT, c.conduit) && isInt(c.x) && isInt(c.y) && isTurn(c.r)) &&
    b.fitted.every((f) => isObj(f) && isInt(f.mount) && typeof f.thing === 'string' && Object.hasOwn(OUTSIDE, f.thing))
  );
}

/** A device's blueprint lines as page keys: each core kind, each pairing its ends carry, each modifier kind, each feed fed; once each, in that order. */
function blueprintOf(build: Build, ends: End[], pieces: readonly Piece[]): string[] {
  const keys: string[] = [];
  const add = (k: string) => {
    if (!keys.includes(k)) keys.push(k);
  };
  const kinds = build.placed.map((p) => pieces.find((x) => x.id === p.piece)!.kind);
  for (const k of kinds) if (isCoreLook(k)) add(k);
  const drives = (c: Charge): void => {
    if (!c.by) return;
    drives(c.by);
    add(pairingKey('drive', c.by.kind, c.kind));
  };
  for (const e of ends) {
    for (const c of e.charges) drives(c);
    for (let i = 1; i < e.charges.length; i++) add(pairingKey('join', e.charges[0]!.kind, e.charges[i]!.kind));
  }
  for (const k of kinds) if (!isCoreLook(k)) add(k);
  for (const f of flowOf(build, pieces).fed) add(feedKey(pieces.find((x) => x.id === f.piece)!.kind, f.energy));
  return keys;
}

export function deviceOf(s: GameState, n: number | null): Device | null {
  return n === null ? null : (s.hook.devices.find((d) => d.n === n) ?? null);
}

/**
 * `build`: the case closed, at the workbench with nothing under way there: every piece held in the stores (once), the
 * case's own rules met, the parts there. The pieces and parts leave the stores, the pages of its pairings and feeds
 * open, and the fever starts: 10 game minutes for each piece, length of conduit, and thing screwed on.
 */
export function startBuild(s: GameState, cmd: Extract<Command, { c: 'build' }>): boolean {
  if (!stationAt(s, 'workbench') || s.hook.bench || !wellFormed(cmd.build)) return false;
  const b = cmd.build;
  const ids = b.placed.map((p) => p.piece);
  if (ids.some((id, i) => ids.indexOf(id) !== i)) return false;
  const pieces = ids.map((id) => s.hook.pieces.find((p) => p.id === id));
  if (pieces.some((p) => !p || p.device !== null || p.ruined)) return false;
  if (closeProblems(b, s.hook.pieces).length) return false;
  const flow = flowOf(b, s.hook.pieces);
  const cost = partsFor(flow.makes);
  if (s.hook.parts < cost) return false;
  const build: Build = { case: b.case, placed: b.placed.map((p) => ({ ...p })), laid: b.laid.map((c) => ({ ...c })), fitted: b.fitted.map((f) => ({ ...f })) };
  const device = s.hook.devices.length + 1;
  for (const p of pieces) p!.device = device;
  s.hook.parts -= cost;
  for (const k of blueprintOf(build, flow.ends, s.hook.pieces)) meet(s, k);
  const things = build.placed.length + build.laid.length + build.fitted.length;
  s.hook.bench = { job: 'fever', device, build, ends: flow.ends, done: 0, need: things * BENCH.thingTicks, brokenOff: false, hurt: false };
  return true;
}

/** `pickup`: the device lying on the bench into the empty hand, at the workbench. */
export function pickUp(s: GameState, n: number): boolean {
  const d = deviceOf(s, n);
  if (!stationAt(s, 'workbench') || !d || d.where !== 'bench' || s.scientist.hand !== null || (s.hook.bench?.job === 'dismantle' && s.hook.bench.device === n)) return false;
  d.where = 'hand';
  s.scientist.hand = { kind: 'device', n: d.n };
  return true;
}

/** `putdown`: the device in hand onto the bench, at the workbench, unless it is being recharged there. */
export function putDown(s: GameState): boolean {
  const d = deviceOf(s, deviceInHand(s.scientist));
  if (!stationAt(s, 'workbench') || !d || (s.hook.bench?.job === 'recharge' && s.hook.bench.device === d.n)) return false;
  d.where = 'bench';
  s.scientist.hand = null;
  return true;
}

/** `recharge`: the device in hand, short of charges, at the workbench with nothing else under way there. */
export function startRecharge(s: GameState): boolean {
  const d = deviceOf(s, deviceInHand(s.scientist));
  if (!stationAt(s, 'workbench') || s.hook.bench || !d || d.charges >= HOOK.charges) return false;
  s.hook.bench = { job: 'recharge', device: d.n, done: 0, need: HOOK.rechargeTicks };
  return true;
}

/** `dismantle`: a device lying on the bench taken apart, at the workbench with nothing else under way there. */
export function startDismantle(s: GameState, n: number): boolean {
  const d = deviceOf(s, n);
  if (!stationAt(s, 'workbench') || s.hook.bench || !d || d.where !== 'bench' || !canAct(s)) return false;
  s.hook.bench = { job: 'dismantle', device: d.n, done: 0, need: HOOK.dismantleTicks };
  return true;
}

/** A tick at the bench: work goes on only while the scientist is there. */
export function tickBench(s: GameState): void {
  const w = s.hook.bench;
  if (!w) return;
  if (!stationAt(s, 'workbench')) {
    if (w.job === 'fever') w.brokenOff = true;
    return;
  }
  if (w.job === 'fever' && (harmState(s.bodies[s.scientist.body]!) !== 'well' || s.clock.unrested)) w.hurt = true;
  if (!worksThisTick(s)) return;
  if (w.job === 'dismantle') {
    const d = deviceOf(s, w.device);
    if (!d || d.where !== 'bench') {
      s.hook.bench = null;
      return;
    }
    if (++w.done >= w.need) {
      for (const p of s.hook.pieces) if (p.device === d.n && !p.ruined) p.device = null;
      d.where = 'apart';
      d.charges = 0;
      s.hook.bench = null;
    }
    return;
  }
  if (w.job === 'recharge') {
    const d = deviceOf(s, w.device);
    // The device left the hand while the recharge was broken off (mounted at the console): it ends.
    if (!d || deviceInHand(s.scientist) !== d.n) {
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
  const n = w.device;
  const { core, mods } = buildKinds(s.hook.pieces, w.build);
  s.hook.devices.push({ n, core, mods, build: w.build, ends: w.ends, on: false, charges: HOOK.charges, where: 'bench', at: null, dial: 1 });
  const built = FLAW_IDS.filter((f) => FLAWS[f].built);
  const count = 1 + (w.brokenOff ? 1 : 0) + (w.hurt ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const left = built.filter((f) => !s.laws.flaws.some((x) => x.device === n && x.flaw === f));
    s.laws.flaws.push({ device: n, flaw: pick(s.rng.fever, left), odds: pick(s.rng.fever, FLAW_ODDS) });
  }
  s.known.devices.push({ n, parts: blueprintOf(w.build, w.ends, s.hook.pieces), trials: [], flaws: [] });
  s.hook.bench = null;
}
