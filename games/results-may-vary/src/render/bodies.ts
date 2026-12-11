// Bodies (SPEC 19.1, 7.1, 8.2, 11.3): the scientist, the rats, the caught animal, each drawn in code from what it
// is (its species' body plan, sized by its mass) and from what the eye can see of it (asleep, held fast, out of
// sight, agitated, placid, steaming, frosted), never from what a device did to it. With them the devices where they
// lie: on the workbench, in the hand, in the chamber's mount; and the fever's work on the bench.
//
// Drawn from the state every frame between the last two ticks by `frame.alpha` (the previous tick's positions are
// kept here, the one thing this layer remembers); every idle motion held when `frame.still` is set. A walk's or a
// climb's phase follows the distance moved, so a quicker body paces quicker and a still frame holds its stride.
// Not cached: a run has a handful of bodies, each a few dozen strokes.

import type { Body } from '../sim/body.ts';
import type { GameState } from '../sim/state.ts';
import type { Fixture } from '../sim/world.ts';
import { drawDevice, drawMounted, HELD } from './bodies/device.ts';
import { drawFourLegged } from './bodies/fourLegged.ts';
import { drawHuman, drawSleeper, type HumanAct } from './bodies/human.ts';
import { anger, frost, seen, sleepZs, steam, strain, type Box } from './bodies/marks.ts';
import { lightAt, lit, type Pen } from './bodies/pen.ts';
import { drawnSize } from './bodies/size.ts';
import { cellToScreen, type Screen, type View } from './camera.ts';
import type { Frame } from './draw.ts';

/** A rat in the rack is drawn at this part of its size, two to a cage. */
const RACK_SCALE = 0.5;

/** Each body's position at the last two ticks seen, in cells, for drawing between them. */
const seenAt: Record<number, { tick: number; x: number; y: number; px: number; py: number }> = {};

/** Where a body is drawn: between its last two ticks' positions, or where it is when still or after a jump. */
function drawnAt(s: GameState, b: Body, frame: Frame): { x: number; y: number } {
  const x = b.x / 1000;
  const y = b.y / 1000;
  let m = seenAt[b.id];
  if (!m || s.tick < m.tick) m = seenAt[b.id] = { tick: s.tick, x, y, px: x, py: y };
  else if (s.tick > m.tick) {
    // Several ticks since the last frame: the position one tick back lies that part of the way along.
    const k = s.tick - m.tick;
    m.px = m.x + ((x - m.x) * (k - 1)) / k;
    m.py = m.y + ((y - m.y) * (k - 1)) / k;
    m.tick = s.tick;
    m.x = x;
    m.y = y;
  }
  if (frame.still || Math.abs(x - m.px) > 1.5 || Math.abs(y - m.py) > 1.5) return { x, y };
  return { x: m.px + (x - m.px) * frame.alpha, y: m.py + (y - m.py) * frame.alpha };
}

/** A number for the seed, so a lab rat's coat is the seed's. */
function saltOf(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return h;
}

function covering(s: GameState, kind: Fixture['kind'], x: number, y: number): Fixture | null {
  return s.fixtures.find((f) => f.kind === kind && x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h) ?? null;
}

export function drawBodies(ctx: CanvasRenderingContext2D, s: GameState, view: View, screen: Screen, frame: Frame): void {
  const S = view.ppc;
  const px = 1 / S;
  const pen = (x: number, y: number): Pen => ({
    px,
    t: frame.still ? 0 : frame.now / 1000,
    still: frame.still,
    detail: S >= 10,
    col: lit(lightAt(s, Math.floor(x), Math.floor(y - 0.01), frame)),
  });
  const toScreen = (x: number, y: number) => cellToScreen(view, screen, x, y);
  const offScreen = (x: number, y: number, r: number) => {
    const a = toScreen(x, y);
    return a.x < -r * S || a.x > screen.w + r * S || a.y < screen.top - r * S || a.y > screen.h + r * S;
  };
  const salt = saltOf(s.setup.seed);
  const sci = s.scientist;
  const station = sci.at === null ? null : s.fixtures[sci.at] ?? null;

  // The devices lying where they are: on the workbench, in the mount; the fever's work on the bench.
  const bench = s.fixtures.find((f) => f.kind === 'workbench');
  if (bench) {
    const onBench = s.hook.devices.find((d) => d.where === 'bench');
    const work = s.hook.bench?.job === 'fever' ? s.hook.bench : null;
    if ((onBench || work) && !offScreen(bench.x + 1, bench.y, 2)) {
      const a = toScreen(bench.x + 1.2, bench.y + 0.4);
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.scale(S, S);
      const p = pen(bench.x + 1, bench.y + 1);
      if (onBench) drawDevice(ctx, p, onBench.core, onBench.mods, HELD);
      else if (work) drawDevice(ctx, p, work.core, work.mods, HELD, work.done / work.need);
      ctx.restore();
    }
  }
  const mounted = s.hook.devices.find((d) => d.where === 'mount');
  if (mounted) {
    const room = s.rooms.find((r) => r.kind === 'chamber');
    if (room && !offScreen(room.x + room.w / 2, room.y, 3)) drawMounted(ctx, pen(room.x + 1, room.y + room.h), s, mounted, toScreen, S);
  }

  // Bodies: the rack's rats first, then the rest, the scientist last (in front).
  const order = [...s.bodies.filter((b) => b.place === 'rack'), ...s.bodies.filter((b) => b.place !== 'rack' && b.id !== sci.body), ...s.bodies.filter((b) => b.id === sci.body)];
  for (const b of order) {
    if (b.unseen) continue;
    const at = drawnAt(s, b, frame);
    const size = drawnSize(b.species, b.mass);
    if (offScreen(at.x, at.y, Math.max(size.len, size.h) + 1)) continue;
    const look = seen(b);
    const p = pen(at.x, at.y);
    const mark = Math.max(0.28, Math.min(0.7, Math.max(size.len, size.h) * 0.5));
    const asleep = b.asleep || b.motion === 'sleep';
    let box: Box;
    ctx.save();

    const bed = b.species === 'human' && asleep ? covering(s, 'bed', Math.floor(at.x), Math.floor(at.y - 0.01)) : null;
    if (bed) {
      // Asleep in the bed: drawn in the bed's own units.
      const a = toScreen(bed.x, bed.y);
      ctx.translate(a.x, a.y);
      ctx.scale(S, S);
      const z = drawSleeper(ctx, p, size.h);
      sleepZs(ctx, p, z.x, z.y, 0.22);
      ctx.restore();
      continue;
    }

    let rackAt: { x: number; y: number } | null = null;
    let scale = 1;
    if (b.place === 'rack') {
      // In the rack: two to a cage, three cages high, by the rat's number, small enough to fit.
      const rack = s.fixtures.find((f) => f.kind === 'ratRack' && Math.floor(at.x) === f.x) ?? s.fixtures.find((f) => f.kind === 'ratRack');
      if (rack) {
        const slot = (b.num - 1) % 6;
        const cage = Math.floor(slot / 2);
        rackAt = { x: rack.x + 0.12 + 0.76 * (slot % 2 === 0 ? 0.28 : 0.68), y: rack.y + 0.12 + cage * 0.62 + 0.46 };
        scale = Math.min(RACK_SCALE, 0.36 / size.len);
      }
    }
    const fx = rackAt?.x ?? at.x;
    const fy = rackAt?.y ?? at.y;
    const a = toScreen(fx, fy);
    ctx.translate(a.x, a.y);
    ctx.scale(S, S);

    let facing: number = b.facing;
    if (b.species === 'human') {
      let act: HumanAct = b.motion === 'walk' ? 'walk' : b.motion === 'climb' ? 'climb' : b.motion === 'fall' ? 'fall' : 'stand';
      const isSci = b.id === sci.body;
      if (isSci && act === 'stand' && station?.kind === 'workbench') {
        act = 'work';
        facing = station.x + station.w / 2 >= at.x ? 1 : -1;
      } else if (isSci && act === 'stand' && station?.kind === 'console') {
        act = 'console';
        const room = s.rooms.find((r) => r.kind === 'chamber');
        if (room) facing = room.x + room.w / 2 >= at.x ? 1 : -1;
      }
      const held = isSci && sci.hand !== null ? s.hook.devices.find((d) => d.n === sci.hand) ?? null : null;
      const h = size.h * scale;
      ctx.save();
      // Asleep out of a bed: lying on the floor, head toward its facing.
      if (asleep) ctx.rotate((Math.PI / 2) * facing);
      ctx.scale(facing, 1);
      const hb = drawHuman(ctx, p, h, {
        act,
        walked: at.x * facing,
        climbed: at.y,
        fever: s.hook.bench?.job === 'fever' && act === 'work',
        heldFast: b.heldFast,
        device: held ? { core: held.core, mods: held.mods } : null,
      });
      ctx.restore();
      box = asleep ? { x0: 0, x1: h * facing, top: -h * 0.15, belly: 0, head: h * facing } : { ...hb, head: hb.head * facing };
    } else {
      const len = size.len * scale;
      const h = size.h * scale;
      ctx.scale(facing, 1);
      const fb = drawFourLegged(ctx, p, b.species, b.num, salt, len, h, {
        walked: at.x * facing,
        walking: b.motion === 'walk' && !b.heldFast,
        asleep,
        heldFast: b.heldFast,
        agitated: look.agitated && !asleep,
        placid: look.placid && !asleep,
      });
      ctx.scale(facing, 1);
      box = { ...fb, head: fb.head * facing };
    }

    // The marks, unmirrored.
    const m = mark * scale;
    if (asleep) sleepZs(ctx, p, box.head, box.top, m * 0.45);
    if (b.heldFast) strain(ctx, p, box, m);
    if (look.agitated && !asleep) anger(ctx, p, box.head, box.top, m);
    if (look.steaming) steam(ctx, p, box, m);
    if (look.frosted) frost(ctx, p, box, m);
    ctx.restore();
  }
}
