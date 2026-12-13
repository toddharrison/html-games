// Bodies (SPEC 19.1, 7.1, 7.7, 8.2, 11.3, 16.1): the scientist, the rats, the caught animal, each drawn in code from
// what it is (its species' body plan, sized by its mass) and from what the eye can see of it (asleep, held fast,
// out of sight, agitated, placid, steaming, frosted, hurt, down, dead), never from what a device did to it. With
// them the devices where they lie: on the workbench, hung on the device rack over it, on the floor, in the hand (aimed
// while it fires), in the chamber's mount, each with its sources as they are; the fever's work on the bench (a device opened again drawn as
// that work, open); and a small body carried in the hand.
//
// A fight is read from each body's `fight` (SPEC 16.1's last line): a lunge toward the target after each strike,
// the outline flashing after a hit, a broken fighter running with sweat flying off it; a body down lies flat under
// a dazed spiral; a dead one lies greyed under a sheet.
//
// Drawn from the state every frame between the last two ticks by `frame.alpha` (the previous tick's positions are
// kept here, the one thing this layer remembers); every idle motion held when `frame.still` is set. A walk's or a
// climb's phase follows the distance moved, so a quicker body paces quicker and a still frame holds its stride.
// Not cached: a run has a handful of bodies, each a few dozen strokes.

import type { Body } from '../sim/body.ts';
import { harmState } from '../sim/harm.ts';
import { bodyInHand } from '../sim/hook/held.ts';
import { buildKinds } from '../sim/hook/pieces.ts';
import { chamberRoom } from '../sim/hook/stations.ts';
import { deviceInHand } from '../sim/scientist.ts';
import type { GameState } from '../sim/state.ts';
import { fixtureBy, type Fixture } from '../sim/world.ts';
import { deviceShape, drawDevice, drawLying, drawMounted, restOn, SCALE, type DeviceLook } from './bodies/device.ts';
import { drawFourLegged } from './bodies/fourLegged.ts';
import { drawHuman, drawSleeper, harmLook, headroom, type HarmLook, type HumanAct } from './bodies/human.ts';
import { anger, dazed, fleeing, frost, seen, sheet, sleepZs, steam, strain, type Box } from './bodies/marks.ts';
import { lightAt, lit, type Pen } from './bodies/pen.ts';
import { drawnSize } from './bodies/size.ts';
import { cellToScreen, type Screen, type View } from './camera.ts';
import type { Frame } from './draw.ts';
import { ageOf, BEAM_TICKS, handBeamLine } from './effects.ts';
import { hung, hungAt } from './rack.ts';

/** A rat in the rack is drawn at this part of its size, two to a cage. */
const RACK_SCALE = 0.5;
/** A small body in hand is drawn no longer than this, in cells. */
const CARRIED_LEN = 0.6;
/** A lunge lasts this many ticks after its strike (a strike comes every 10) *(tuning)*. */
export const LUNGE_TICKS = 6;
/** The outline flashes on and off for this many ticks after a hit *(tuning)*. */
export const FLASH_TICKS = 8;
/** The colour the outline flashes. */
const FLASH = '#ff4a2a';

/** How a body's harm shows (SPEC 7.7, 19.1): the standing figure's look, lying, the dazed spiral, the sheet. */
export function harmPose(b: Body): { look: HarmLook; lying: boolean; dazed: boolean; dead: boolean } {
  const st = harmState(b);
  const lying = b.motion === 'down';
  return { look: lying ? 'well' : harmLook(b), lying, dazed: lying && st !== 'dead', dead: st === 'dead' };
}

/** A lunge under way: how far out (0 to 1 and back) and at which body; null when not lunging. */
export function lungeOf(s: GameState, b: Body, frame: Frame): { k: number; target: number } | null {
  const st = b.fight.strike;
  if (!st) return null;
  const age = ageOf(s, st.tick, frame);
  if (age < 0 || age >= LUNGE_TICKS) return null;
  return { k: Math.sin((Math.PI * age) / LUNGE_TICKS), target: st.target };
}

/** Is the outline lit now: on and off twice in the ticks after a hit. */
export function flashing(s: GameState, b: Body, frame: Frame): boolean {
  if (b.fight.hitAt === null) return false;
  const age = ageOf(s, b.fight.hitAt, frame);
  return age >= 0 && age < FLASH_TICKS && Math.floor(age / 2) % 2 === 0;
}

/** Where on the workbench the fever's work stands, and a lone finished device: the middle of its foot, cells from the bench's top left. */
const BENCH_WORK = { x: 1.3, y: 0.42 };
/**
 * Where finished devices stand, cells from the bench's top left: on its top, their middles from `x0` to `x1`, right
 * of where the figure at work stands; on the shelf low between its legs while the fever's work has the top.
 */
const BENCH_TOP = { x0: 1.0, x1: 1.62, y: 0.42 };
const BENCH_SHELF = { x0: 1.12, x1: 1.6, y: 0.85 };
/** The room between the shelf and the bench top, in cells: a device on the shelf is drawn no taller. */
const SHELF_ROOM = 0.29;
/** The workbench's width, in cells. */
const BENCH_W = 2;

/**
 * Where `n` finished devices stand on the workbench, in the order given, left to right: the middle of each one's
 * foot, cells from its top left. One alone where the fever's work stands; several spread along the top, each drawn
 * over the front of the one before it so every lid's port (its core's colour) shows; with the fever under way, along
 * the shelf under it, never over the work. Worked from its right-hand cell (`fromRight`), the top's spots and the
 * work are mirrored, so the figure bent over it doesn't hide them; the shelf is the shelf.
 */
export function benchSpots(n: number, fever: boolean, fromRight = false): { x: number; y: number }[] {
  const row = fever ? BENCH_SHELF : BENCH_TOP;
  const across = (x: number) => (fromRight && !fever ? BENCH_W - x : x);
  const spots = n === 1 ? [{ x: fever ? (row.x0 + row.x1) / 2 : BENCH_WORK.x, y: row.y }] : Array.from({ length: n }, (_, i) => ({ x: row.x0 + ((row.x1 - row.x0) * i) / (n - 1), y: row.y }));
  return spots.map((p) => ({ x: across(p.x), y: p.y })).sort((a, b) => a.x - b.x);
}

/** Where the fever's work stands on the workbench (mirrored as `benchSpots`). */
export function workSpot(fromRight: boolean): { x: number; y: number } {
  return { x: fromRight ? BENCH_W - BENCH_WORK.x : BENCH_WORK.x, y: BENCH_WORK.y };
}

/** A colour greyed: the dead are drawn so. */
function greyed(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const y = 0.3 * r + 0.59 * g + 0.11 * b;
  const mix = (v: number) => Math.round((v * 0.2 + y * 0.8) * 0.85);
  return `#${((mix(r) << 16) | (mix(g) << 8) | mix(b)).toString(16).padStart(6, '0')}`;
}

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
  const station = fixtureBy(s, sci.at);

  // The devices lying where they are: on the workbench, in the mount; the fever's work on the bench.
  const bench = s.fixtures.find((f) => f.kind === 'workbench');
  if (bench) {
    const onBench = s.hook.devices.filter((d) => d.where === 'bench');
    const work = s.hook.bench?.job === 'fever' ? s.hook.bench : null;
    if ((onBench.length || work) && !offScreen(bench.x + 1, bench.y, 2)) {
      const p = pen(bench.x + 1, bench.y + 1);
      const lay = (at: { x: number; y: number }, draw: () => void) => {
        const a = toScreen(bench.x + at.x, bench.y + at.y);
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.scale(S, S);
        draw();
        ctx.restore();
      };
      // Each set down turned to lead, on its lowest point; on the shelf, no taller than the room there. A device
      // opened again is drawn only as the work, open with everything in it.
      const stand = (d: DeviceLook, k: number, built = 1, open = false) => {
        const at = restOn(d.build, k);
        ctx.translate(at.x, at.y);
        drawDevice(ctx, p, { ...d, sources: s.hook.sources }, k, { lead: true, built, open, pieces: s.hook.pieces });
      };
      const fromRight = !!bench.use && bench.use.x + 0.5 > bench.x + bench.w / 2;
      const lying = work?.reopened ? onBench.filter((d) => d.n !== work.device) : onBench;
      benchSpots(lying.length, !!work, fromRight).forEach((x, i) => {
        const d = lying[i]!;
        const tall = deviceShape(d.build, 1, true).box;
        lay(x, () => stand(d, work ? Math.min(SCALE.bench, SHELF_ROOM / (tall.y1 - tall.y0)) : SCALE.bench));
      });
      if (work) lay(workSpot(fromRight), () => stand({ build: work.build, core: buildKinds(s.hook.pieces, work.build).core }, SCALE.bench, work.reopened ? 1 : work.done / work.need, work.reopened));
    }
  }
  // The devices on the rack, each hung from its peg by its case's top at the bench's scale, turned as on the bench.
  for (const d of hung(s)) {
    const at = hungAt(s, d);
    if (!at || offScreen(at.peg.x, at.peg.y, 1)) continue;
    const a = toScreen(at.middle.x, at.middle.y);
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.scale(S, S);
    drawDevice(ctx, pen(at.peg.x, at.peg.y + 0.3), { ...d, sources: s.hook.sources }, SCALE.bench, { lead: true });
    ctx.restore();
  }
  const mounted = s.hook.devices.find((d) => d.where === 'mount');
  if (mounted) {
    const room = chamberRoom(s);
    if (room && !offScreen(room.x + room.w / 2, room.y, 3)) drawMounted(ctx, pen(room.x + 1, room.y + room.h), s, { ...mounted, sources: s.hook.sources }, toScreen, S);
  }

  // Devices lying on the floor, in the cell each lies in.
  for (const d of s.hook.devices) {
    if (d.where !== 'floor' || !d.at || offScreen(d.at.x + 0.5, d.at.y + 1, 1)) continue;
    const a = toScreen(d.at.x + 0.5, d.at.y + 1);
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.scale(S, S);
    drawLying(ctx, pen(d.at.x + 0.5, d.at.y + 1), { ...d, sources: s.hook.sources });
    ctx.restore();
  }

  // The device in the driven figure's hand aimed: at its target while it fires, at what it struck while the beam
  // shows.
  const beamAge = s.hook.beam ? ageOf(s, s.hook.beam.tick, frame) : -1;
  const beam = s.hook.beam && beamAge >= 0 && beamAge < BEAM_TICKS ? handBeamLine(s, s.hook.beam) : null;
  const firing = s.hook.hand?.job === 'fire' ? s.hook.hand.aim : null;

  // A small body in hand is drawn in the driven figure's hand (unless it sleeps in the bed), not where the sim
  // keeps it.
  const holder = s.bodies[sci.body];
  const carried = bodyInHand(s);
  const inHand = carried && carried.species !== 'human' && holder?.species === 'human' && !(holder.asleep && covering(s, 'bed', Math.floor(holder.x / 1000), Math.floor((holder.y - 10) / 1000))) ? carried : null;

  // Bodies: the rack's rats first, then the rest, the scientist last (in front).
  const order = [...s.bodies.filter((b) => b.place === 'rack'), ...s.bodies.filter((b) => b.place !== 'rack' && b.id !== sci.body), ...s.bodies.filter((b) => b.id === sci.body)];
  for (const b of order) {
    if (b.unseen || b === inHand) continue;
    let at = drawnAt(s, b, frame);
    const size = drawnSize(b.species, b.mass);
    if (offScreen(at.x, at.y, Math.max(size.len, size.h) + 1)) continue;
    const look = seen(b);
    const hp = harmPose(b);
    const lunging = hp.lying ? null : lungeOf(s, b, frame);
    const target = lunging ? s.bodies.find((x) => x.id === lunging.target) : null;
    const toward: number = target ? (target.x > b.x ? 1 : -1) : b.facing;
    // The lunge: thrown a third of its length toward the target and back.
    if (lunging) at = { x: at.x + toward * lunging.k * Math.min(0.4, Math.max(size.len, size.h * 0.3) * 0.3), y: at.y };
    const lightPen = pen(at.x, at.y);
    const p: Pen = hp.dead ? { ...lightPen, col: (hex) => lightPen.col(greyed(hex)) } : lightPen;
    const mark = Math.max(0.28, Math.min(0.7, Math.max(size.len, size.h) * 0.5));
    const asleep = b.asleep || b.motion === 'sleep';
    // Asleep on the floor, down, or dead: lying.
    const lying = asleep || hp.lying;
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

    let facing: number = lunging ? toward : b.facing;
    let shape: (pp: Pen) => Box;
    if (b.species === 'human') {
      let act: HumanAct = b.motion === 'walk' ? 'walk' : b.motion === 'climb' ? 'climb' : b.motion === 'fall' ? 'fall' : 'stand';
      const isSci = b.id === sci.body;
      const n = isSci ? deviceInHand(sci) : null;
      const found = n !== null ? s.hook.devices.find((d) => d.n === n) : undefined;
      const held: DeviceLook | null = found ? { ...found, sources: s.hook.sources } : null;
      // Firing, or the beam showing, the figure stands to aim, even at a station.
      const aiming = !!held && !!(firing || beam);
      if (isSci && act === 'stand' && station?.kind === 'workbench' && !aiming) {
        act = 'work';
        facing = station.x + station.w / 2 >= at.x ? 1 : -1;
      } else if (isSci && act === 'stand' && station?.kind === 'console' && !aiming) {
        act = 'console';
        const room = chamberRoom(s);
        if (room) facing = room.x + room.w / 2 >= at.x ? 1 : -1;
      }
      if (b.crawl && !lying && (act === 'stand' || act === 'walk')) act = 'crawl';
      // Too tall for the room at a station: kneeling to work it.
      const kneel = act === 'work' || act === 'console' ? headroom(b) : null;
      if (hp.lying) act = 'lie';
      // Aimed while it fires, and at what it struck while the beam shows; turned to face it.
      let aim: number | 'self' | null = null;
      if (isSci && held && !lying && (act === 'stand' || act === 'walk')) {
        if (beam && beam.aim !== null) {
          aim = beam.aim;
          facing = beam.facing;
        } else if (firing) {
          if ('self' in firing) aim = 'self';
          else {
            const dx = firing.ray.dx;
            if (dx !== 0) facing = dx > 0 ? 1 : -1;
            aim = Math.atan2(firing.ray.dy, Math.abs(dx));
          }
        }
      }
      const h = size.h * scale;
      const carry =
        isSci && inHand
          ? (c: CanvasRenderingContext2D, cp: Pen) => {
              const cs = drawnSize(inHand.species, inHand.mass);
              const k = Math.min(1, CARRIED_LEN / cs.len);
              c.translate(-cs.len * k * 0.1, cs.h * k * 0.55);
              drawFourLegged(c, cp, inHand.species, inHand.num, salt, cs.len * k, cs.h * k, {
                walked: 0,
                walking: false,
                asleep: inHand.asleep,
                down: inHand.motion === 'down',
                heldFast: inHand.heldFast,
                agitated: false,
                placid: false,
              });
            }
          : null;
      shape = (pp) => {
        ctx.save();
        // Asleep out of a bed, or down: lying on the floor, head toward its facing (down, face down on the floor).
        if (hp.lying) ctx.translate(0, -h * 0.12);
        if (lying) ctx.rotate((Math.PI / 2) * facing);
        ctx.scale(facing, 1);
        const hb = drawHuman(ctx, pp, h, {
          act,
          walked: at.x * facing,
          climbed: at.y,
          fever: s.hook.bench?.job === 'fever' && act === 'work',
          heldFast: b.heldFast,
          device: held,
          harm: hp.look,
          aim,
          carry,
          kneel,
        });
        ctx.restore();
        return lying ? { x0: 0, x1: h * facing, top: hp.lying ? -h * 0.26 : -h * 0.15, belly: 0, head: h * facing } : { ...hb, x0: Math.min(hb.x0 * facing, hb.x1 * facing), x1: Math.max(hb.x0 * facing, hb.x1 * facing), head: hb.head * facing };
      };
    } else {
      const len = size.len * scale;
      const h = size.h * scale;
      shape = (pp) => {
        ctx.save();
        ctx.scale(facing, 1);
        const fb = drawFourLegged(ctx, pp, b.species, b.num, salt, len, h, {
          walked: at.x * facing,
          walking: b.motion === 'walk' && !b.heldFast,
          asleep: asleep && !hp.lying,
          down: hp.lying,
          heldFast: b.heldFast,
          agitated: look.agitated && !lying,
          placid: look.placid && !lying,
        });
        ctx.restore();
        return { ...fb, head: fb.head * facing };
      };
    }
    // A hit: the outline flashes, drawn as the body in one colour a little out each way, under the body.
    if (flashing(s, b, frame)) {
      const flash: Pen = { ...p, col: () => FLASH };
      const o = Math.max(px * 1.5, 0.04);
      for (const [dx, dy] of [[o, 0], [-o, 0], [0, o], [0, -o]] as const) {
        ctx.save();
        ctx.translate(dx, dy);
        shape(flash);
        ctx.restore();
      }
    }
    const box = shape(p);

    // The marks, unmirrored.
    const m = mark * scale;
    if (hp.dead) {
      // Under a sheet: a person's shoes show, an animal's tail.
      sheet(ctx, p, box.head * (b.species === 'human' ? 0.12 : -0.2), box.head * 1.04, box.top);
      ctx.restore();
      continue;
    }
    if (asleep && !hp.lying) sleepZs(ctx, p, box.head, box.top, m * 0.45);
    if (hp.dazed) dazed(ctx, p, box.head, box.top, m);
    if (b.heldFast) strain(ctx, p, box, m);
    if (b.fight.broken && !lying) fleeing(ctx, p, box, m, facing);
    if (look.agitated && !lying) anger(ctx, p, box.head, box.top, m);
    if (look.steaming) steam(ctx, p, box, m);
    if (look.frosted) frost(ctx, p, box, m);
    ctx.restore();
  }
}
