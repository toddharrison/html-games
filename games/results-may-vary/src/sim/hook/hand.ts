// The thing in hand (SPEC 7.4, 19.3): picking up and setting down where the scientist stands, swapping one device
// for another where it lies, the carried device's dial, firing its barrels from the hand, and an emitter's switch.
// Each takes real seconds
// at 1× (`hook.hand`): it is done when its time is up, if the scientist has stood still for it, and dropped, nothing
// done, if they move, fall asleep, can't act, or the body they drive changes. Only one at a time.
//
// Reach: the cell the feet are in, and the one in front, on the same row. A device lies in a floor cell (`at`); a
// body is taken from the rack or the pen any time, from anywhere else only if it is down, asleep, or held fast, and
// only if it weighs 10 kg or less. A body set down goes into the rat rack if the rack is in reach and the body shares
// a cell (a rat), into the pen if the feet are in it, else onto the floor, loose. At the console a body in hand is
// loaded as the subject (`load`, sim/hook/chamber.ts).
//
// Firing (SPEC 10.6, 11.6): the device in hand, if its sources feed a barrel at its dial's dose (sim/hook/trial.ts
// `firingEnds`), at the aim (sim/hook/ray.ts `aimAt`), traced again as it fires: every barrel fed along the aimed
// line, and a dish, if it has one fed, once round the holder. Every use from the hand is a trial (sim/hook/trial.ts).
// A device with a dish and no barrel is an emitter and is not fired: it is switched (sim/hook/emitter.ts).
//
// The switch (SPEC 7.4): a device with a dish, in hand or lying on the floor in reach, on or off. On needs its
// sources to feed the dish at its dial, and pulses at once.
//
// The commands: `take` ({ device } or { body } as a click on it, or neither: what is at the feet, as G), `drop` (G,
// with something in hand), `exchange` ({ device }: the one in hand for one lying in reach), `dial` ({ n }, or
// none: turned one on, as R), `fire` ({ at: a cell }, { at: 'self' }, or neither: as F), `switch` ({ device }, or
// none: the one in hand if it has a dish, else one lying in reach). Every one is refused while the scientist can't
// act (asleep, down, dead, or driving a body with no hands) or the hands are busy.

import { HOOK } from '../../content/hook.ts';
import { boxOf, feetCell, type Body } from '../body.ts';
import type { Command } from '../commands.ts';
import { harmState } from '../harm.ts';
import { deviceInHand } from '../scientist.ts';
import type { GameState } from '../state.ts';
import { isSolid, roomAt } from '../world.ts';
import { deviceOf } from './bench.ts';
import { canPulse, hasDish, throwSwitch } from './emitter.ts';
import { bodyInHand, canAct, carry, driven, setDown } from './held.ts';
import { aimAt, handCell } from './ray.ts';
import { firingEnds, useDevice } from './trial.ts';
import type { Aim, Device, HandJob, HandWork } from './types.ts';

/** Standing on a floor: not on a ladder's rungs off it, not falling. */
function onFloor(s: GameState): boolean {
  const me = driven(s);
  const feet = feetCell(me);
  return me.y % 1000 === 0 && isSolid(s.world, feet.x, feet.y + 1);
}

/** Is a cell in reach: the feet's, or the one in front, on the same row? */
function inReach(s: GameState, x: number, y: number): boolean {
  const me = driven(s);
  const feet = feetCell(me);
  return y === feet.y && (x === feet.x || x === feet.x + me.facing);
}

/** A device lying on the floor in reach. */
function lyingInReach(s: GameState, n: number): boolean {
  const d = deviceOf(s, n);
  return !!d && d.where === 'floor' && !!d.at && inReach(s, d.at.x, d.at.y);
}

/** A body that may be taken up: small enough, in reach, from a rack or a pen or else down, asleep, or held fast. */
function takeable(s: GameState, b: Body): boolean {
  if (b.id === s.scientist.body || b.mass > HOOK.carryMax) return false;
  const st = harmState(b);
  const held = b.asleep || b.heldFast || st === 'down' || st === 'dead';
  if (!(b.place === 'rack' || b.place === 'pen' || (b.place === 'loose' && held))) return false;
  const c = feetCell(b);
  return inReach(s, c.x, c.y);
}

/**
 * The device a switch reaches: the one named, or with none the one in hand if it has a dish, else the first lying in
 * reach that has. It must have a dish, be in hand or lying on the floor in reach, and, to go on, be fed to pulse at
 * its dial. Null if none does.
 */
function switched(s: GameState, n: number | undefined): Device | null {
  const held = deviceOf(s, deviceInHand(s.scientist));
  const near = (d: Device) => hasDish(d) && (d === held || lyingInReach(s, d.n));
  const d = n === undefined ? [...(held ? [held] : []), ...s.hook.devices].find(near) : deviceOf(s, n);
  return d && near(d) && (d.on || canPulse(s, d)) ? d : null;
}

/** Would a barrel of the device fire at its dial: do its sources feed a core whose charge reaches one? */
function canFire(s: GameState, d: Device): boolean {
  return firingEnds(s, d, d.dial, 'hand').some((e) => e.thing === 'barrel');
}

/** Start a job of the hands, `need` ticks long, standing as the driven body stands now. */
function start(s: GameState, work: HandWork, need: number): true {
  const me = driven(s);
  s.hook.hand = { ...work, done: 0, need, x: me.x, y: me.y, driven: me.id };
  return true;
}

/** Apply `take`, `drop`, `exchange`, `dial`, or `fire`. True if it applied; a refused one changes nothing. */
export function applyHand(s: GameState, cmd: Command): boolean {
  if (s.hook.hand || !canAct(s)) return false;
  const held = s.scientist.hand;
  const d = deviceOf(s, deviceInHand(s.scientist));
  switch (cmd.c) {
    case 'take': {
      if (held || !onFloor(s)) return false;
      if (cmd.device !== undefined) return lyingInReach(s, cmd.device) && start(s, { job: 'take', device: cmd.device, body: null }, HOOK.handTicks);
      if (cmd.body !== undefined) {
        const b = s.bodies.find((x) => x.id === cmd.body);
        return !!b && takeable(s, b) && start(s, { job: 'take', device: null, body: b.id }, HOOK.bodyTicks);
      }
      // What is at the feet: a device lying there, else a body.
      const feet = feetCell(driven(s));
      const dev = s.hook.devices.find((x) => x.where === 'floor' && x.at?.x === feet.x && x.at.y === feet.y);
      if (dev) return start(s, { job: 'take', device: dev.n, body: null }, HOOK.handTicks);
      const b = s.bodies.find((x) => takeable(s, x) && feetCell(x).x === feet.x);
      return !!b && start(s, { job: 'take', device: null, body: b.id }, HOOK.bodyTicks);
    }
    case 'drop':
      if (!held || !onFloor(s)) return false;
      return start(s, { job: 'drop' }, held.kind === 'device' ? HOOK.handTicks : HOOK.bodyTicks);
    case 'exchange':
      if (!d || !onFloor(s) || !lyingInReach(s, cmd.device)) return false;
      return start(s, { job: 'exchange', device: cmd.device }, HOOK.exchangeTicks);
    case 'dial': {
      if (!d) return false;
      const n = cmd.n ?? ((d.dial % 3) + 1);
      if ((n !== 1 && n !== 2 && n !== 3) || n === d.dial) return false;
      return start(s, { job: 'dial', n }, HOOK.dialTicks);
    }
    case 'fire': {
      if (!d || !canFire(s, d)) return false;
      const aim = aimAt(s, cmd.at);
      return !!aim && start(s, { job: 'fire', aim }, HOOK.fireTicks);
    }
    case 'switch': {
      const t = switched(s, cmd.device);
      return !!t && start(s, { job: 'switch', device: t.n }, HOOK.switchTicks);
    }
    default:
      return false;
  }
}

/** Where a body set down goes: the rack in reach (if it shares a cell), the pen the feet are in, else the floor. */
function putBody(s: GameState, b: Body): void {
  const me = driven(s);
  const feet = feetCell(me);
  const rack = s.fixtures.find((f) => f.kind === 'ratRack' && [feet.x, feet.x + me.facing].some((x) => x >= f.x && x < f.x + f.w) && feet.y >= f.y && feet.y < f.y + f.h);
  if (rack && boxOf(b.species, b.mass).shares) setDown(b, 'rack', rack.x * 1000 + 500, (rack.y + rack.h) * 1000);
  else setDown(b, roomAt(s, feet.x, feet.y)?.kind === 'pen' ? 'pen' : 'loose', feet.x * 1000 + 500, me.y);
}

/** The device in hand fires at its aim, traced again now: its barrels along the line, its dish round the hand. */
function fire(s: GameState, aim: Aim): void {
  const d = deviceOf(s, deviceInHand(s.scientist));
  const me = driven(s);
  if (!d || !canFire(s, d)) return;
  const from = handCell(s);
  const used = useDevice(s, d, d.dial, { from: 'hand', aim }, me, { x: me.x, y: me.y - 1000 });
  // The beam the screens draw: the first barrel's, to where it stopped (turned on the holder, to the hand itself).
  if (used.fired) s.hook.beam = { device: d.n, from, to: used.struck ? { x: used.struck.x, y: used.struck.y } : from, tick: s.tick };
}

/** The job's time is up: it is done, if what it needs still holds. */
function finish(s: GameState, j: HandJob): void {
  const feet = feetCell(driven(s));
  const d = deviceOf(s, deviceInHand(s.scientist));
  switch (j.job) {
    case 'take':
      if (s.scientist.hand) return;
      if (j.device !== null) {
        const t = deviceOf(s, j.device);
        if (!t || !lyingInReach(s, t.n)) return;
        t.where = 'hand';
        t.at = null;
        s.scientist.hand = { kind: 'device', n: t.n };
      } else {
        const b = s.bodies.find((x) => x.id === j.body);
        if (!b || !takeable(s, b)) return;
        b.place = 'carried';
        s.scientist.hand = { kind: 'body', id: b.id };
      }
      return;
    case 'drop': {
      const b = bodyInHand(s);
      s.scientist.hand = null;
      if (d) {
        d.where = 'floor';
        d.at = feet;
      } else if (b) putBody(s, b);
      return;
    }
    case 'exchange': {
      const t = deviceOf(s, j.device);
      if (!d || !t || !lyingInReach(s, t.n)) return;
      d.where = 'floor';
      d.at = t.at;
      t.where = 'hand';
      t.at = null;
      s.scientist.hand = { kind: 'device', n: t.n };
      return;
    }
    case 'dial':
      if (d) d.dial = j.n;
      return;
    case 'fire':
      fire(s, j.aim);
      return;
    case 'switch': {
      const t = switched(s, j.device);
      if (t) throwSwitch(s, t);
      return;
    }
  }
}

/** A tick of the hands: the job under way goes on, is done, or is dropped; the body in hand is carried. */
export function tickHand(s: GameState): void {
  const j = s.hook.hand;
  if (j) {
    const me = driven(s);
    if (j.driven !== me.id || me.x !== j.x || me.y !== j.y || !canAct(s)) s.hook.hand = null;
    else if (++j.done >= j.need) {
      s.hook.hand = null;
      finish(s, j);
    }
  }
  carry(s);
  s.hook.changed = s.hook.changed.filter((c) => s.tick - c.tick < HOOK.changedTicks);
}
