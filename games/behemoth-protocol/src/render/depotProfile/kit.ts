import type { ModuleDef } from '../../content/trailer';
import type { WeaponDef } from '../../content/weapons';
import { PAL } from '../palette';
import { Mask, type Box } from './raster';
import { DIAG, TONES, type Level, type Pen } from './style';

/**
 * The profile's weapons, trailer modules, and tread belts: each a silhouette filled with its state's color (one
 * outline round the whole shape, barrel and all), with its detail drawn over in the same state's
 * bands, so a weapon or a module reads by its shape and its state by its color.
 */

/** A half disc standing on (cx, base), as a polygon of whole-pixel corners. */
export function dome(cx: number, base: number, r: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = (Math.PI * i) / 8;
    pts.push([Math.round(cx + r * Math.cos(a)), Math.round(base - r * Math.sin(a))]);
  }
  return pts;
}

/** A box with its top corners cut: `front` at the front (right), `rear` at the back. */
function chamfered(x: number, y: number, w: number, h: number, front: number, rear = 0): [number, number][] {
  return [
    [x, y + h],
    [x, y + rear],
    [x + rear, y],
    [x + w - front, y],
    [x + w, y + front],
    [x + w, y + h],
  ];
}

/** A weapon in its mount box (front to the right). Returns its silhouette. */
export function drawWeapon(pen: Pen, weapon: WeaponDef, b: Box, level: Level, time: number): Mask {
  const { x, y, w, h } = b;
  const dead = level === 'destroyed';
  const t = TONES[level];
  const m = new Mask();
  const detail: (() => void)[] = [];
  const spec = weapon.projectile;

  if (weapon.role === 'missile') {
    // A box of tubes, warheads showing at the front.
    m.poly(chamfered(x, y, w, h, 3));
    const tubes = weapon.salvo && weapon.salvo.count >= 4 ? 3 : 2;
    const th = Math.floor((h - 2) / tubes);
    for (let i = 0; i < tubes; i++) {
      detail.push(() => {
        pen.rect(x + 2, y + 2 + i * th, w - 6, th - 2, t.mid);
        pen.rect(x + w - 4, y + 2 + i * th, 2, th - 2, t.line);
      });
    }
  } else if (spec.kind === 'intercept') {
    // A small dome with twin barrels, or an emitter's lens.
    m.poly(dome(x + w / 2, y + h, Math.min(w, h * 2) / 2));
    m.rect(x + Math.floor(w / 2) + 2, y + h - 5, 5, 2);
    detail.push(() => pen.rect(x + Math.floor(w / 2) + 6, y + h - 5, 1, 2, weapon.category === 'energy' ? DIAG.bright : t.line));
  } else if (spec.kind === 'pulse') {
    // A coil dish on a squat base, its core lit.
    m.rect(x + 2, y + h - 4, w - 4, 4);
    m.disc(x + w / 2, y + h - 6, Math.min(w, h * 2) / 2.5);
    detail.push(() => pen.rect(Math.floor(x + w / 2) - 1, y + h - 7, 2, 2, DIAG.bright));
  } else {
    // Guns: a faceted housing and a barrel (main guns long; a mortar's tube angled up).
    const lobbed = spec.kind === 'shell' && spec.lobbed === true;
    const big = h >= 16;
    m.poly(chamfered(x, y + 2, w, h - 2, big ? 6 : 3, big ? 3 : 1));
    // Shorter than the battle's: an exploded drawing keeps each piece clear of the next.
    const len = weapon.role === 'main' ? (lobbed ? 24 : 40) : weapon.role === 'auto' ? 6 : 10;
    const thick = weapon.role === 'main' ? (lobbed ? 5 : weapon.id === 'titanCannon' ? 5 : 4) : 3;
    const by = y + Math.floor(h / 2) - Math.floor(thick / 2);
    const bx = x + w;
    if (dead) {
      m.rect(bx, y + Math.floor(h / 2) - 1, 4, 3);
    } else if (lobbed && weapon.role !== 'main') {
      m.line(x + Math.floor(w / 2), y + 2, x + w - 1, y - 3, 3);
    } else {
      m.rect(bx, by, len, thick);
      m.rect(bx + len - 4, by - 1, 4, thick + 2);
      if (weapon.id === 'flakCannon') m.rect(bx, by + thick + 1, len - 2, 2);
      // Railguns and coilguns: coil clamps along the barrel; arc weapons: insulator rings.
      if (spec.kind === 'rail' || spec.kind === 'arc') {
        for (let cx = bx + 5; cx < bx + len - 5; cx += 8) {
          m.rect(cx, by - 1, 2, thick + 2);
          if (spec.kind === 'arc') detail.push(() => pen.rect(cx, by - 1, 2, thick + 2, t.line));
        }
      }
      // Energy weapons: a lens at the muzzle.
      if (spec.kind === 'beam' || spec.kind === 'rail' || spec.kind === 'arc') detail.push(() => pen.rect(bx + len - 2, by, 2, thick, DIAG.bright));
      // Thermobaric: a band at the muzzle. A ballistic missile: its nose in the tube.
      if (spec.kind === 'shell' && spec.incendiary) detail.push(() => pen.rect(bx + len - 5, by - 1, 1, thick + 2, t.line));
      if (spec.kind === 'shell' && spec.vertical) detail.push(() => pen.rect(bx + len - 3, by + 1, 2, thick - 2, TONES.critical.line));
    }
    // A seam along the housing, and the main gun's sensor eye.
    if (!dead && w >= 16) detail.push(() => pen.rect(x + 2, y + h - 3, w - 4, 1, t.mid));
    if (!dead && weapon.role === 'main') detail.push(() => pen.rect(x + w - (big ? 12 : 8), y + 5, 3, 1, DIAG.line));
    // Flamethrower: a fuel tank in the housing, a pilot light at the nozzle. Plasma: its chamber.
    if (!dead && spec.kind === 'flame') detail.push(() => (pen.rect(x + 3, y + 5, w - 6, h - 9, t.mid), pen.rect(bx + len - 2, by, 2, thick, TONES.worn.line)));
    if (!dead && spec.kind === 'shell' && spec.pool) detail.push(() => pen.rect(x + 3, y + 5, w - 6, h - 9, PAL.plasma));
  }
  pen.part(m, level, time);
  if (!dead) for (const d of detail) d();
  return m;
}

/**
 * A trailer module in its bay (front to the right); returns the bay's shape. `left`: the share of its rounds
 * still aboard; `drones`: drones in the bay, for a drone bay.
 */
export function drawModule(pen: Pen, def: ModuleDef, b: Box, level: Level, left: number, drones: number, time: number): Mask {
  const { x, y, w, h } = b;
  const t = TONES[level];
  const bay = pen.part(new Mask().poly(chamfered(x, y, w, h, 2, 2)), level, time);
  if (level === 'destroyed') return bay;
  const mx = x + Math.floor(w / 2);
  // The three drone bays: a launch deck with every drone the bay flies parked on it (2 to 6: the
  // user, Dec 30, 2026, "redraw the hunter bay picture to show its drone count", the others "the same
  // way"): two on wide pads side by side, as every bay was drawn before Dec 29, 2026; more, three to a
  // row (the last row's in the middle) on small pads. Each is the same small machine with the kind's
  // light (repair cyan, sentinel amber, hunter red) and trim (`wide`: on a wide pad); a lost one leaves a
  // dim pad. The deck's own kit is drawn first, so a drone parked over it is still seen.
  const deck = (count: number, light: string, trim?: (cx: number, ry: number, wide: boolean) => void) => {
    pen.rect(x + 2, y + 3, w - 4, 1, t.mid);
    if (count === 2) {
      [0.3, 0.7].forEach((dx, i) => {
        const cx = Math.round(x + w * dx);
        if (i >= drones) {
          pen.rect(cx - 3, y + 6, 7, 1, t.mid);
          return;
        }
        pen.rect(cx - 3, y + 5, 7, 1, t.line);
        pen.rect(cx - 1, y + 6, 3, 2, t.line);
        pen.rect(cx, y + 6, 1, 1, light);
        trim?.(cx, y + 5, true);
      });
      return;
    }
    const rows = Math.ceil(count / 3);
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / 3);
      const inRow = row < rows - 1 ? 3 : count - row * 3;
      // Five apart in a full row, six in a short one (whole pixels either way).
      const cx = mx + ((i % 3) - (inRow - 1) / 2) * (inRow === 3 ? 5 : 6);
      const ry = y + 5 + row * 4;
      if (i >= drones) {
        pen.rect(cx - 2, ry + 1, 4, 1, t.mid);
        continue;
      }
      pen.rect(cx - 2, ry, 4, 1, t.line);
      pen.rect(cx - 1, ry + 1, 3, 1, t.line);
      pen.rect(cx, ry + 1, 1, 1, light);
      trim?.(cx, ry, false);
    }
  };
  switch (def.kind) {
    case 'pod': {
      if (def.weapon === 'bfr') {
        // A cradle of two saddles on a rail; while it's aboard, the rocket lies in them nose
        // forward: a long white body, a red nose, fins at the tail. Fired: the saddles stand empty.
        pen.rect(x + 2, y + h - 5, w - 4, 2, t.mid);
        for (const sx of [x + 4, x + w - 7]) pen.rect(sx, y + h - 9, 3, 4, t.mid);
        const ry = y + h - 14;
        if (left > 0) {
          pen.rect(x + 3, ry, w - 7, 5, DIAG.bright);
          pen.rect(x + 4, ry + 2, w - 10, 1, t.mid);
          pen.rect(x + w - 4, ry + 1, 2, 3, TONES.critical.line);
          pen.rect(x + w - 2, ry + 2, 1, 1, TONES.critical.line);
          pen.rect(x + 1, ry - 2, 3, 2, DIAG.bright);
          pen.rect(x + 1, ry + 5, 3, 2, DIAG.bright);
        } else {
          pen.dashed({ x: x + 3, y: ry, w: w - 5, h: 5 }, t.mid);
        }
        break;
      }
      // An erector's two missiles on their rails; a pod's three tubes, a warhead lit per share left.
      const rows = def.weapon === 'erectorMissile' ? 2 : 3;
      const lit = Math.ceil(left * rows);
      for (let i = 0; i < rows; i++) {
        const ty = rows === 2 ? y + 5 + i * 7 : y + 4 + i * 5;
        const th = rows === 2 ? 4 : 3;
        pen.rect(x + 3, ty, w - 7, th, t.mid);
        pen.rect(x + w - 4, ty, 2, th, i < lit ? t.line : t.fill);
      }
      break;
    }
    case 'bunker':
      // A crate under a hazard band.
      for (let sx = 0; sx < w - 4; sx += 4) pen.rect(x + 2 + sx, y + 3, 2, 2, t.line);
      pen.rect(x + 3, y + 7, w - 6, h - 10, t.mid);
      pen.rect(mx, y + 7, 1, h - 10, t.fill);
      break;
    case 'generator':
      // A core between cooling fins, beating.
      for (let fx = x + 3; fx < x + w - 2; fx += 3) pen.rect(fx, y + 3, 1, h - 6, t.mid);
      pen.part(new Mask().disc(x + w / 2, y + h / 2, 5), level, time);
      pen.rect(mx - 1, y + Math.floor(h / 2) - 1, 2, 2, Math.floor(time * 2) % 2 === 0 ? DIAG.bright : t.line);
      break;
    case 'drones':
      // Repair drones: a cross on the bay's floor.
      pen.rect(mx - 3, y + h - 7, 7, 1, t.line);
      pen.rect(mx, y + h - 10, 1, 7, t.line);
      deck(def.drones, PAL.glow);
      break;
    case 'sentinels':
      // Sentinels: the bay's tracking dish on its mast, and a lens under each drone.
      pen.rect(mx, y + h - 11, 1, 1, PAL.amber);
      pen.rect(mx - 4, y + h - 10, 9, 1, t.line);
      pen.rect(mx - 3, y + h - 9, 7, 1, t.line);
      pen.rect(mx - 1, y + h - 8, 3, 1, t.line);
      pen.rect(mx, y + h - 7, 1, 4, t.mid);
      deck(def.drones, PAL.amber, (cx, ry, wide) => pen.rect(cx, ry + (wide ? 3 : 2), 1, wide ? 2 : 1, DIAG.bright));
      break;
    case 'hunters':
      // Hunters: each with its gun ahead.
      deck(def.drones, PAL.enemy, (cx, ry, wide) => (wide ? pen.rect(cx + 2, ry + 2, 3, 1, t.line) : pen.rect(cx + 2, ry + 1, 1, 1, t.line)));
      break;
  }
  return bay;
}

/** An empty mount or bay: a dark socket in dashes, a cross at its middle. */
export function drawEmpty(pen: Pen, b: Box): Mask {
  pen.rect(b.x, b.y, b.w, b.h, DIAG.bg);
  pen.dashed(b, DIAG.empty);
  const cx = b.x + Math.floor(b.w / 2);
  const cy = b.y + Math.floor(b.h / 2);
  pen.rect(cx - 1, cy, 3, 1, DIAG.empty);
  pen.rect(cx, cy - 1, 1, 3, DIAG.empty);
  return new Mask().rect(b.x, b.y, b.w, b.h);
}

/** A tread belt in its state: rounded ends, road wheels, links along its runs. Returns its shape. Any hull's tread set. */
export function belt(pen: Pen, b: Box, lv: Level, time: number): Mask {
  const r = b.h / 2;
  const t = TONES[lv];
  const m = pen.part(new Mask().rect(b.x + r, b.y, b.w - 2 * r, b.h).disc(b.x + r, b.y + r, r).disc(b.x + b.w - r, b.y + r, r), lv, time);
  for (let x = b.x + Math.ceil(r); x < b.x + b.w - r - 2; x += 5) {
    pen.rect(x, b.y + 1, 2, 1, t.mid);
    pen.rect(x, b.y + b.h - 2, 2, 1, t.mid);
  }
  const count = Math.max(2, Math.round((b.w - 2 * r) / 22) + 1);
  for (let i = 0; i < count; i++) {
    const x = Math.round(b.x + r + (i * (b.w - 2 * r)) / (count - 1));
    pen.runs(new Mask().disc(x, b.y + r, r - 2).edge(), t.mid);
    pen.runs(new Mask().disc(x, b.y + r, 1.5).fill(), t.mid);
  }
  return m;
}
