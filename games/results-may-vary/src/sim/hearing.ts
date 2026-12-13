// What is heard (SPEC 19.6, Q60): the sim decides, the platform only plays it, and the captions show the same. Pure:
// a function of the state, plain data out, integer units. Every sound comes from something the state holds, at a
// place. Heard at the ear of the body holding the scientist's mind (`scientist.body`), the middle of its top cell.
//
// - Held sounds go on while the state says so: each core kind in the cabinet hums at the cabinet; a device hums
//   where it lies (the workbench, the floor, the mount) or at the ear in hand; the fever's core hums at the
//   workbench; the console's relays click through a trial. Read only from what the screens may read
//   (docs/features/05-hook.md): never the deal, `hook.effects`, or `hook.pending`.
// - One-shots are this tick's `noises` (sim/noise.ts): a device fired (its core's hum, louder with the dose), a
//   bang flaw's report, a breakout, a blow landing.
// - Loudness falls with distance: power × reach² ÷ (reach² + distance²), so a sound is at half its power at its
//   reach. Each solid cell on the straight line between takes its share and dulls the top (content/sound.ts):
//   dense rock keeps a low rumble, ash deadens; open rooms, shafts, and the sea carry. Left and right by which side
//   of the ear it is. Below `HEARING.faint` nothing is heard.
//
// SPEC 7.6's waking and SPEC 8.2's hearing stat will read the same rule for other ears; not in this build.

import { FIRE, HEARING, SOUNDS, THROUGH, type Carry, type SoundKind } from '../content/sound.ts';
import { CELL_KINDS } from '../content/cells.ts';
import { isCoreLook, type HumId } from '../content/looks.ts';
import { boxOf } from './body.ts';
import { buildKinds, storeKinds } from './hook/pieces.ts';
import type { GameState } from './state.ts';
import { kindAt } from './world.ts';

export interface Heard {
  kind: SoundKind;
  /** The same for as long as a held sound goes on (`hum:device:3`, `relays`); a one-shot's names its tick's place. */
  key: string;
  held: boolean;
  /** A core's hum, for `hum` and `fire`; null when no page says it (never for a core met). */
  hum: HumId | null;
  /** `fire`: the dose, 1 to 3; otherwise 0. */
  dose: number;
  /** Where it comes from, mm. */
  x: number;
  y: number;
  /** How loud at the ear, 0 to 1,000. */
  level: number;
  /** −1,000 hard left to 1,000 hard right. */
  pan: number;
  /** 0 to 1,000: how much of the top the rock between has taken. */
  muffle: number;
}

/** A place in mm: the middle of a cell, or of a block of cells. */
const mid = (x: number, w: number) => x * 1000 + w * 500;

/** The ear: the middle of the top cell of the body holding the scientist's mind, mm. */
function earOf(s: GameState): { x: number; y: number } {
  const b = s.bodies[s.scientist.body]!;
  return { x: b.x, y: b.y - boxOf(b.species, b.mass).h * 1000 + 500 };
}

/** What the solid cells on the straight line between two cells (not counting either) keep and dull, of 1,000. */
function between(s: GameState, ax: number, ay: number, bx: number, by: number): { keep: number; dull: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  let keep = 1000;
  let dull = 0;
  for (let k = 1; k < n; k++) {
    // The cell the line passes through at step k, rounded to the nearest.
    const x = ax + Math.floor((2 * dx * k + n) / (2 * n));
    const y = ay + Math.floor((2 * dy * k + n) / (2 * n));
    const r = THROUGH[CELL_KINDS[kindAt(s.world, x, y)]!];
    if (!r) continue;
    keep = Math.floor((keep * r.keep) / 1000);
    dull = Math.min(1000, dull + r.dull);
  }
  return { keep, dull };
}

/** A sound of `carry` at (x, y) mm as heard at the ear, or null below the faint. */
function reach(s: GameState, ear: { x: number; y: number }, src: Omit<Heard, 'level' | 'pan' | 'muffle'>, carry: Carry): Heard | null {
  const dx = src.x - ear.x;
  const dy = src.y - ear.y;
  const r2 = carry.reach * carry.reach * 1_000_000;
  let level = Math.floor((carry.power * r2) / (r2 + dx * dx + dy * dy));
  const rock = between(s, Math.floor(ear.x / 1000), Math.floor(ear.y / 1000), Math.floor(src.x / 1000), Math.floor(src.y / 1000));
  level = Math.min(1000, Math.floor((level * rock.keep) / 1000));
  if (level < HEARING.faint) return null;
  const pan = Math.trunc((1000 * dx) / (Math.abs(dx) + HEARING.panNear * 1000));
  return { ...src, level, pan, muffle: rock.dull };
}

/** A core kind's hum, from its notebook page. */
function humOf(s: GameState, kind: string): HumId | null {
  return s.known.kinds.find((k) => k.kind === kind)?.hum ?? null;
}

/** The sounds that go on while the state holds them, as heard now. */
export function hearHeld(s: GameState): Heard[] {
  const ear = earOf(s);
  const out: Heard[] = [];
  const add = (src: Omit<Heard, 'level' | 'pan' | 'muffle'>, carry: Carry) => {
    const h = reach(s, ear, src, carry);
    if (h) out.push(h);
  };
  const hum = (key: string, kind: string, x: number, y: number) => add({ kind: 'hum', key, held: true, hum: humOf(s, kind), dose: 0, x, y }, SOUNDS.hum);

  const bench = s.fixtures.find((f) => f.kind === 'workbench');
  const rack = s.fixtures.find((f) => f.kind === 'deviceRack');
  const relays = s.fixtures.find((f) => f.kind === 'console');
  const chamber = s.rooms.find((r) => r.kind === 'chamber');

  // The cabinet: each core kind held there (modifiers are silent).
  for (const f of s.fixtures) {
    if (f.kind !== 'cabinet') continue;
    for (const kind of storeKinds(s)) if (isCoreLook(kind)) hum(`hum:cabinet:${f.id}:${kind}`, kind, mid(f.x, f.w), mid(f.y, f.h));
  }
  // The fever's core, on the bench while it is built.
  if (bench && s.hook.bench?.job === 'fever') hum('hum:fever', buildKinds(s.hook.pieces, s.hook.bench.build).core, mid(bench.x, bench.w), mid(bench.y, bench.h));
  // Each device where it lies.
  for (const d of s.hook.devices) {
    const key = `hum:device:${d.n}`;
    if (d.where === 'hand') hum(key, d.core, ear.x, ear.y);
    else if (d.where === 'bench' && bench) hum(key, d.core, mid(bench.x, bench.w), mid(bench.y, bench.h));
    else if (d.where === 'rack' && rack) hum(key, d.core, mid(rack.x, rack.w), mid(rack.y, rack.h));
    else if (d.where === 'floor' && d.at) hum(key, d.core, mid(d.at.x, 1), mid(d.at.y, 1));
    else if (d.where === 'mount' && chamber) hum(key, d.core, mid(chamber.x, chamber.w), mid(chamber.y, chamber.h));
  }
  // The console's relays through a trial.
  if (relays && s.hook.chamber.job?.job === 'trial') {
    add({ kind: 'relays', key: 'relays', held: true, hum: null, dose: 0, x: mid(relays.x, relays.w), y: mid(relays.y, relays.h) }, SOUNDS.relays);
  }
  return out;
}

/** This tick's noises, as heard now. A one-shot's key is its kind, the tick, and its place among the tick's noises. */
export function hearNoises(s: GameState): Heard[] {
  const ear = earOf(s);
  const out: Heard[] = [];
  s.noises.forEach((n, i) => {
    const key = `${n.kind}:${s.tick}:${i}`;
    const dose = n.kind === 'fire' ? Math.min(3, Math.max(1, n.dose ?? 1)) : 0;
    const d = n.kind === 'fire' ? s.hook.devices.find((x) => x.n === n.device) : undefined;
    const src = { kind: n.kind, key, held: false, hum: d ? humOf(s, d.core) : null, dose, x: n.x, y: n.y };
    const h = reach(s, ear, src, n.kind === 'fire' ? FIRE[dose - 1]! : SOUNDS[n.kind]);
    if (h) out.push(h);
  });
  return out;
}
