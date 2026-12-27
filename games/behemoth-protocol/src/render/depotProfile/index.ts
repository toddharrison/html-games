import type Phaser from 'phaser';
import { hasIntegrity, type AddonId } from '../../content/addons';
import { moduleMagazines } from '../../content/trailer';
import { WEAPONS } from '../../content/weapons';
import { bayIndex, deckId, deckIndex } from '../../sim/behemoth';
import { addonDef, bayModule, bayPart, fittedChassis, trailerDef } from '../../sim/depot';
import type { BehemothSnapshot } from '../../sim/run';
import { hullArt } from '../hulls';
import { belt, dome, drawEmpty, drawModule, drawWeapon } from './kit';
import { trailerLayout, type Piece, type Pt } from './layout';
import { insidePolygon, Mask, type Box } from './raster';
import { DIAG, levelOf, Pen, TONES, type Level } from './style';

/**
 * The depot's profile of the Behemoth (SPEC §8.2, §15 "Depot looks (Dec 7)"), an exploded view: the
 * machine's own display takes it apart for you. A low, sleek hull shell sits in the middle of a dark
 * gridded display; every piece that can be swapped or repaired hangs off it on a dashed drafting
 * centerline back to its socket, filled and edged in its state's color (cyan healthy, amber worn,
 * red critical with a flashing edge, grey and striped when destroyed). The guns lift high (the
 * turret with its second gun over it and the coax pulled off its cheek, the dorsal ring on its
 * pillar), the deck kit and what's drawn out of the hull lift low (the reactor's core out of its
 * chamber, the magazine), the near side's mounts drop below the hull and the far side's rise above
 * it, with the far side's and the hull's inner sockets dashed as hidden lines; the treads drop
 * below, the plow, prow gun, sensors and fire control go forward, and the trailer's modules lift off
 * its bed in a staggered fan. Nothing overlaps anything.
 *
 * It moves like a display that knows what you're doing: the picked piece slides further out along
 * its axis and its axis, socket, and outline light white (pale grey under the pointer); a slot the
 * stock item fits shows a dashed ghost riding the axis into the socket; a scan line sweeps the
 * display; the reactor's core beats and a critical edge flashes. Empty slots and bays are dashed
 * outlines on their axes. Grade pips (Gen 2, 3) sit over a core part's top-right corner (the
 * treads': on the belt by the front; the armor's: on the hull's deck, just behind the nose). It
 * redraws every frame.
 *
 * Files: index.ts (the drawing), layout.ts (the shape of a hull's layout; the trailer's row), kit.ts
 * (weapons, modules, tread belts), style.ts (colors, the pen), raster.ts (whole-pixel shapes,
 * cached). Each hull's layout (where each piece hangs, its socket and axis) and any piece it draws
 * itself (legs, skirts, a hatch) are its art's, render/hulls/<hull>.ts (`HullArt.profile`). It
 * draws with Phaser's Graphics through a type-only import, so it runs in node tests against a
 * stand-in.
 *
 * Gotcha: a new mount, core part, or add-on needs a piece in each hull's layout placed clear of the
 * others (tests/render/depotProfile.test.ts checks nothing overlaps, for every hull, and that every
 * part the depot needs is offered), or it isn't drawn or clickable. A piece the profile doesn't know
 * is drawn only if the hull's `profile.pieces` draws it.
 */

/** Where the depot puts the profile's origin on the screen. */
export const PROFILE_ORIGIN = { x: 62, y: 30 } as const;

/**
 * Where the profile draws, local to its origin: the screen from x 6 to the side panel's rule at 356,
 * and y 46 (under the header's two lines) to 198 (over the For sale list). Every part box and label
 * lies inside it (tests/render/depotProfile.test.ts).
 */
export const PROFILE_BOX: Box = { x: -56, y: 16, w: 350, h: 152 };

/** A clickable part: a core component, a hardpoint slot id, an add-on id, a trailer bay id (`bay<i>`), or a deck bay id (`deck<i>`). */
export interface ProfilePart {
  id: string;
  box: Box;
}

/** What the depot asks the profile to show besides the Behemoth: the part picked, the one under the pointer, and the slots a stock item fits. */
export interface ProfileFrame {
  /** A part id (see `ProfilePart`), or 'armor' for the hull. */
  selected: string | null;
  hover: string | null;
  /** Parts the stock item being considered would go on (slots, bays, a core component a grade replaces). */
  fits: ReadonlySet<string>;
  /** Seconds since the depot opened. */
  time: number;
}

/** A line of text by the profile: the scene draws it through uiText (one line, hudDim unless colored), so the text audit sees it. */
export interface ProfileLabel {
  /** Local to the origin, as the parts are; `y` is the text's top. */
  x: number;
  y: number;
  text: string;
  color: string;
  /** What `x` is: the text's left edge, its center, or its right edge. */
  align: 'left' | 'center' | 'right';
}

export interface ProfileDrawing {
  /**
   * The clickable parts: core components (`treads`, `reactor`, …), hardpoint slot ids, add-on ids
   * (the trailer's frame by its add-on's id), `bay<i>` for trailer bays, and `deck<i>` for the
   * hull's deck bays (full or empty, where the hull's layout places them). Every part the Behemoth
   * has is here, and no two overlap.
   */
  parts: ProfilePart[];
  labels: ProfileLabel[];
}

/** The scan line: across the display in `sweep` seconds, once every `period`. */
const SCAN = { period: 4, sweep: 3 };

type Core = 'reactor' | 'sensors' | 'fireControl' | 'magazine';

/** Draws the profile into `g` (cleared by the scene) with its origin at (ox, oy). */
export function drawProfile(g: Phaser.GameObjects.Graphics, s: BehemothSnapshot, ox: number, oy: number, f: ProfileFrame): ProfileDrawing {
  const { layout: L, pieces: drawn = {} } = hullArt(s.chassis).profile;
  const c = fittedChassis(s);
  const pen = new Pen(g, ox, oy);
  const time = f.time;
  const parts: ProfilePart[] = [];
  const labels: ProfileLabel[] = [];
  const has = (id: AddonId) => s.addons.find((a) => a.id === id);
  const plate = (id: AddonId): Level => {
    const a = has(id);
    const def = addonDef(s, id);
    // The amphibious kit has nothing to wear: whole while it's fitted.
    if (a && !hasIntegrity(def)) return 'ok';
    return levelOf(a && a.hp !== null && hasIntegrity(def) ? a.hp / def.hp : 0);
  };
  // What each part is drawn as, to light the one picked and the one under the pointer.
  const shapes = new Map<string, Mask[]>();
  const own = (id: string, m: Mask) => shapes.set(id, [...(shapes.get(id) ?? []), m]);
  /** Where a part's socket and axis are, for lighting them and for a fit's ghost. */
  const rigs = new Map<string, { socket: Box; hidden: boolean; axis: [Pt, Pt] | null; box: Box }>();

  screen(pen);

  // Which pieces this machine has, and each one's state.
  const levels: Record<Core, Level> = {
    reactor: levelOf(s.reactor / c.reactor.hp),
    sensors: levelOf(s.sensors / c.sensorsHp),
    fireControl: levelOf(s.fireControl / c.fireControl.hp),
    magazine: levelOf(s.magazine / c.magazine.hp),
  };
  const pieces: { id: string; p: Piece }[] = [];
  const add = (id: string) => {
    const p = L.pieces[id];
    if (p) pieces.push({ id, p });
  };
  for (const id of ['reactor', 'magazine', 'sensors', 'fireControl'] as const) add(id);
  for (const h of s.hardpoints) add(h.slot);
  for (const id of ['blowoutPanels', 'ecmSuite', 'ramPlow', 'amphibKit'] as const) if (has(id)) add(id);
  // The deck bays, full or empty (a pod's is in already, as a hardpoint).
  (c.deckBays ?? []).forEach((_, i) => {
    if (!s.hardpoints.some((h) => h.slot === deckId(i))) add(deckId(i));
  });
  // The pieces the hull draws itself, where it has them (in place of the belts too).
  for (const [id, art] of Object.entries(drawn)) if (art.has(s) && !pieces.some((q) => q.id === id)) add(id);
  /** Where a piece is drawn: out along its axis when picked. */
  const placed = (id: string, p: Piece): Box => {
    const k = f.selected === id ? (p.slide ?? 4) : 0;
    return { ...p.box, x: p.box.x + p.out[0] * k, y: p.box.y + p.out[1] * k };
  };

  // The trailer behind: its belt dropped below the bed, the tow bar to the hull, a socket per bay,
  // and its modules lifted off them.
  const tdef = trailerDef(s);
  const trailer = tdef && has(tdef.id);
  if (trailer && s.trailer && tdef) {
    const T = trailerLayout(L.trailer, tdef.bays.length);
    const frame = levelOf((trailer.hp ?? 0) / tdef.hp);
    pen.structure(new Mask().rect(T.bed.x + T.bed.w, L.trailer.bedY + 3, L.trailer.hitch - T.bed.x - T.bed.w, 2), null);
    for (const x of [T.belt.x + 8, T.belt.x + T.belt.w - 9]) pen.dashLine(x, T.belt.y - 1, x, T.bed.y + T.bed.h + 1, DIAG.leader);
    own(tdef.id, belt(pen, T.belt, frame, time));
    own(tdef.id, pen.part(new Mask().poly(chamfer(T.bed, 3)), frame, time));
    // The rear plate is the trailer's armor.
    pen.part(new Mask().rect(T.bed.x - 2, T.bed.y - 1, 3, T.bed.h + 1), levelOf(s.trailer.armor / tdef.armor), time);
    s.trailer.bays.forEach((_, i) => {
      const at = T.bays[i];
      if (!at) return;
      const id = `bay${i}`;
      const box = f.selected === id ? { ...at.box, y: at.box.y - 3 } : at.box;
      socket(pen, at.socket, false);
      pen.dashLine(at.axis[0][0], box.y + box.h + 1, at.axis[1][0], at.axis[1][1], DIAG.leader, 0);
      own(id, drawBay(pen, s, id, box, time));
      rigs.set(id, { socket: at.socket, hidden: false, axis: [[at.axis[0][0], box.y + box.h + 1], at.axis[1]], box });
      parts.push({ id, box });
    });
    const frameBox = { x: T.bed.x - 2, y: T.bed.y - 1, w: T.bed.w + 2, h: T.belt.y + T.belt.h - T.bed.y + 1 };
    rigs.set(tdef.id, { socket: T.bed, hidden: false, axis: null, box: frameBox });
    parts.push({ id: tdef.id, box: frameBox });
  }

  // The hull shell: line art over a dark body, white when the armor is picked; its plates on it,
  // the far side's as hidden lines.
  const hullEdge = f.selected === 'armor' ? DIAG.select : f.hover === 'armor' ? DIAG.hover : DIAG.line;
  const hull = new Mask().poly(L.hull);
  pen.structure(hull, DIAG.hull, hullEdge);
  // Its panel seams, and the running light along the nose.
  for (const x of L.seams) pen.rect(x, L.hull[2]![1] + 2, 1, L.hull[0]![1] - L.hull[2]![1] - 6, DIAG.rib);
  pen.rect(L.light[0], L.light[1], 4, 1, DIAG.line);
  for (const arc of ['right', 'frontRight'] as const) {
    const [[x0, y0], [x1, y1]] = L.armor[arc];
    pen.dashLine(x0, y0, x1, y1, TONES[levelOf(s.armor[arc] / c.armor[arc])].line, 0, [3, 2]);
  }
  for (const arc of ['rear', 'left', 'frontLeft'] as const) pen.armor(new Mask().poly(L.armor[arc]), levelOf(s.armor[arc] / c.armor[arc]), time, s.armorFit?.kind);
  pen.runs(hull.edge(), hullEdge);
  // The armor's grade pips (Gen 2, 3): on the deck, just behind where its top edge ends at the nose.
  const top = Math.min(...L.hull.map((p) => p[1]));
  const deckEnd = Math.max(...L.hull.filter((p) => p[1] === top).map((p) => p[0]));
  for (let i = 1; i < (s.armorFit?.gen ?? 1); i++) pen.rect(deckEnd - 3 - 3 * i, top + 3, 2, 2, DIAG.bright);
  if (f.selected === 'armor' || f.hover === 'armor') {
    const xs = L.hull.map((p) => p[0]);
    const ys = L.hull.map((p) => p[1]);
    pen.brackets({ x: Math.min(...xs) - 3, y: Math.min(...ys) - 3, w: Math.max(...xs) - Math.min(...xs) + 6, h: Math.max(...ys) - Math.min(...ys) + 6 }, hullEdge, 8);
  }

  // Every piece's socket and axis, under the pieces.
  for (const { id, p } of pieces) {
    const box = placed(id, p);
    const dx = box.x - p.box.x;
    const dy = box.y - p.box.y;
    const axis: [Pt, Pt] = [[p.axis[0][0] + dx, p.axis[0][1] + dy], p.axis[1]];
    socket(pen, p.socket, p.hidden === true);
    pen.dashLine(axis[0][0], axis[0][1], axis[1][0], axis[1][1], DIAG.leader, 0);
    rigs.set(id, { socket: p.socket, hidden: p.hidden === true, axis, box });
  }

  // The running gear, dropped below: the treads on axes up to the hull, the outboard set below them.
  if (L.pieces.treads && !drawn.treads) {
    const p = L.pieces.treads;
    const box = placed('treads', p);
    for (const x of L.treadAxes) pen.dashLine(x, box.y - 1, x, p.socket.y + 1, DIAG.leader);
    own('treads', belt(pen, box, levelOf(s.treads / c.treadHp), time));
    for (let i = 1; i < (s.grades.treads ?? 1); i++) pen.rect(box.x + box.w - 9 - 3 * i, box.y + 2, 2, 2, DIAG.bright);
    rigs.set('treads', { socket: p.socket, hidden: false, axis: null, box });
    parts.push({ id: 'treads', box });
  }
  if (has('outerTreads') && L.pieces.outerTreads && !drawn.outerTreads) {
    const p = L.pieces.outerTreads;
    const box = placed('outerTreads', p);
    for (const x of [box.x + 6, box.x + box.w - 7]) pen.dashLine(x, box.y - 1, x, p.socket.y, DIAG.leader);
    own('outerTreads', belt(pen, box, plate('outerTreads'), time));
    rigs.set('outerTreads', { socket: p.socket, hidden: false, axis: null, box });
    parts.push({ id: 'outerTreads', box });
  }

  // The pieces.
  for (const { id, p } of pieces) {
    const box = placed(id, p);
    parts.push({ id, box });
    if (p.tag) {
      const k = f.selected === id ? (p.slide ?? 4) : 0;
      const lv = id in levels ? levels[id as Core] : null;
      labels.push({
        text: p.tag.text,
        x: p.tag.x + p.out[0] * k,
        y: p.tag.y + p.out[1] * k,
        align: p.tag.align,
        color: lv === null ? DIAG.tag : lv === 'destroyed' ? '#7d8a95' : TONES[lv].line,
      });
    }
    const art = drawn[id];
    if (art) {
      own(id, art.draw(pen, s, box, time));
      continue;
    }
    if (deckIndex(id) !== null) {
      own(id, drawBay(pen, s, id, box, time));
      continue;
    }
    const h = s.hardpoints.find((q) => q.slot === id);
    if (h) {
      const slot = c.hardpoints.find((sl) => sl.id === id) ?? c.addonMounts[id as AddonId]?.hardpoint;
      // The dorsal ring stands on its pillar.
      if (id === 'dorsalRing') pen.structure(new Mask().rect(box.x + 9, box.y + box.h, box.w - 18, 6).rect(box.x + 5, box.y + box.h + 5, box.w - 10, 2), DIAG.hull);
      own(id, h.weapon && slot ? drawWeapon(pen, WEAPONS[h.weapon], box, levelOf(h.hp / slot.hp), time) : drawEmpty(pen, box));
      continue;
    }
    if (id in levels) {
      own(id, drawCore(pen, s, id as Core, box, levels[id as Core], time));
      const gen = s.grades[id as Core] ?? 1;
      for (let i = 1; i < gen; i++) pen.rect(box.x + box.w - 3 * i - 1, box.y - 3, 2, 2, DIAG.bright);
      continue;
    }
    own(id, drawAddon(pen, id as AddonId, box, plate(id as AddonId), time));
  }

  // A slot the stock item fits: its axis marches and a dashed ghost rides it into the socket.
  for (const id of f.fits) {
    const r = rigs.get(id);
    if (!r) continue;
    const [[ax, ay], [bx, by]] = r.axis ?? [
      [r.box.x + r.box.w / 2, r.box.y],
      [r.socket.x + r.socket.w / 2, r.socket.y],
    ];
    pen.dashLine(Math.round(ax), Math.round(ay), Math.round(bx), Math.round(by), DIAG.fits, Math.floor(time * 12), [3, 2]);
    const u = (time * 0.7) % 1;
    const gx = Math.round(r.box.x + (bx - ax) * u);
    const gy = Math.round(r.box.y + (by - ay) * u);
    pen.dashed(clip({ x: gx, y: gy, w: r.box.w, h: r.box.h }), DIAG.fits, Math.floor(time * 8), 2, 2);
    pen.dashed(clip(grow(r.socket, 1)), DIAG.fits, Math.floor(time * 8), 2, 1);
  }

  // Under the pointer and picked: the outline, the axis, and the socket lit, and brackets round it.
  for (const [id, picked] of [
    [f.hover === f.selected ? null : f.hover, false],
    [f.selected, true],
  ] as const) {
    const p = parts.find((q) => q.id === id);
    if (!p) continue;
    const color = picked ? DIAG.select : DIAG.hover;
    const r = rigs.get(p.id);
    if (r?.axis) pen.dashLine(r.axis[0][0], r.axis[0][1], r.axis[1][0], r.axis[1][1], color, picked ? Math.floor(time * 10) : 0);
    if (r) pen.dashed(clip(grow(r.socket, 1)), color, 0, r.hidden ? 2 : 1, r.hidden ? 1 : 0);
    for (const m of shapes.get(p.id) ?? []) pen.runs(m.edge(), color);
    pen.brackets(clip(grow(p.box, 2)), color, picked ? 5 : 3);
  }

  scanLine(pen, time);
  return { parts, labels };
}

/** A bay's module in its state (its integrity, what's left in it, its drones), or the empty bay. Any bay, by component id. */
function drawBay(pen: Pen, s: BehemothSnapshot, id: string, box: Box, time: number): Mask {
  const def = bayModule(s, id);
  if (!def) return drawEmpty(pen, box);
  const bay = bayPart(s, id);
  const pod = s.hardpoints.find((h) => h.slot === id);
  const hp = bay?.hp ?? pod?.hp ?? 0;
  const rounds = pod?.weapon ? WEAPONS[pod.weapon].ammo : undefined;
  const mags = moduleMagazines(def);
  const left = mags !== null ? (bay?.magazines ?? mags) / mags : rounds ? (pod!.ammo ?? 0) / rounds : 1;
  return drawModule(pen, def, box, levelOf(hp / def.hp), left, bay?.loads ?? 0, time);
}

/** A box grown by `m` on every side. */
function grow(b: Box, m: number): Box {
  return { x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m };
}

/** A box with its top corners cut by `c`. */
function chamfer(b: Box, c: number): Pt[] {
  return [
    [b.x, b.y + b.h],
    [b.x, b.y + c],
    [b.x + c, b.y],
    [b.x + b.w - c, b.y],
    [b.x + b.w, b.y + c],
    [b.x + b.w, b.y + b.h],
  ];
}

/** A socket: where a piece goes. On view, a solid bracket; hidden (the far side, inside), dashed. */
function socket(pen: Pen, b: Box, hidden: boolean): void {
  if (hidden) {
    pen.dashed(b, DIAG.empty, 0, 2, 1);
    return;
  }
  pen.rect(b.x, b.y, b.w, b.h, DIAG.bg);
  pen.dashed(b, DIAG.empty, 0, 1, 0);
}

/** The core components, drawn out of the hull. */
function drawCore(pen: Pen, s: BehemothSnapshot, id: Core, b: Box, lv: Level, time: number): Mask {
  const t = TONES[lv];
  if (id === 'reactor') {
    // A core cartridge: a capsule with its end caps, rings, and a beating core in a window.
    const m = pen.part(new Mask().rect(b.x + 3, b.y, b.w - 6, b.h).rect(b.x, b.y + 3, b.w, b.h - 6), lv, time);
    if (lv === 'destroyed') return m;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    pen.rect(b.x + 2, b.y + 4, b.w - 4, 1, t.mid);
    pen.rect(b.x + 2, b.y + b.h - 5, b.w - 4, 1, t.mid);
    pen.runs(new Mask().disc(cx, cy, 6).edge(), t.mid);
    pen.runs(new Mask().disc(cx, cy, Math.floor(time * 3) % 2 === 0 ? 4 : 3).fill(), t.line);
    pen.runs(new Mask().disc(cx, cy, 1.5).fill(), DIAG.bright);
    return m;
  }
  const m = pen.part(new Mask().rect(b.x, b.y, b.w, b.h), lv, time);
  if (lv === 'destroyed') return m;
  if (id === 'magazine') {
    // Racks of rounds, their tips lit while there's ammunition.
    const loaded = s.hardpoints.some((h) => h.ammo !== null && h.ammo > 0 && bayIndex(h.slot) === null && deckIndex(h.slot) === null);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const x = b.x + 2 + col * 4;
        const y = b.y + 2 + row * 7;
        pen.rect(x, y + 1, 2, 5, loaded ? t.mid : t.fill);
        pen.rect(x, y, 2, 1, loaded ? t.line : t.mid);
      }
    }
  } else if (id === 'sensors') {
    pen.rect(b.x + 2, b.y + 2, 3, 4, DIAG.line);
    pen.rect(b.x + 8, b.y + 2, 3, 4, DIAG.line);
  } else {
    pen.rect(b.x + 3, b.y + 2, b.w - 6, 3, t.mid);
    pen.rect(b.x + 3 + (Math.floor(time * 6) % (b.w - 8)), b.y + 3, 2, 1, DIAG.bright);
    pen.rect(b.x + 3, b.y + 6, b.w - 6, 1, t.mid);
  }
  return m;
}

/** The add-ons with a part of their own: the panels, the radome, the plow, the amphibious kit. */
function drawAddon(pen: Pen, id: AddonId, b: Box, lv: Level, time: number): Mask {
  const t = TONES[lv];
  if (id === 'amphibKit') {
    // A float, its bow raked up to the right, on a strut over the screw's housing at its rear, the screw's shaft running on under the float.
    const { x, y } = b;
    const m = new Mask()
      .poly([
        [x + 8, y],
        [x + b.w - 4, y],
        [x + b.w, y + 3],
        [x + b.w - 3, y + 6],
        [x + 8, y + 6],
      ])
      .rect(x + 10, y + 6, 2, 3)
      .rect(x, y + 5, 9, b.h - 5)
      .rect(x + 9, y + 9, 5, 2);
    pen.part(m, lv, time);
    pen.rect(x + 10, y + 2, b.w - 16, 1, t.mid);
    for (const rx of [x + 2, x + 6]) pen.rect(rx, y + 6, 1, b.h - 7, t.mid);
    return m;
  }
  if (id === 'ecmSuite') {
    const cx = b.x + b.w / 2;
    const m = pen.part(new Mask().poly(dome(cx, b.y + 6, b.w / 2)).rect(b.x, b.y + 5, b.w, 3).rect(cx - 1, b.y + 8, 2, b.h - 8).rect(b.x + 3, b.y + b.h - 2, b.w - 6, 2), lv, time);
    if (lv !== 'destroyed') {
      pen.rect(b.x + 1, b.y + 6, b.w - 2, 1, t.mid);
      pen.rect(b.x + 1 + (Math.floor(time * 8) % (b.w - 3)), b.y + 6, 2, 1, DIAG.line);
    }
    return m;
  }
  if (id === 'ramPlow') {
    // A dozer blade, curved like a C, on its two push arms.
    const { x, y } = b;
    const m = new Mask()
      .poly([
        [x + 18, y],
        [x + 23, y + 2],
        [x + 18, y + 14],
        [x + 17, y + 28],
        [x + 20, y + 38],
        [x + 28, y + 42],
        [x + 28, y + 44],
        [x + 18, y + 44],
        [x + 13, y + 34],
        [x + 11, y + 18],
        [x + 13, y + 4],
      ])
      .line(x, y + 8, x + 13, y + 10, 3)
      .line(x, y + 30, x + 13, y + 32, 3);
    pen.part(m, lv, time);
    if (lv !== 'destroyed') for (let ry = y + 6; ry < y + 38; ry += 6) pen.rect(x + 15, ry, 2, 2, t.mid);
    return m;
  }
  // Blowout panels: a hinged plate; blown, two torn halves.
  if (lv === 'destroyed') {
    const m = new Mask().rect(b.x, b.y + 1, 6, 3).rect(b.x + 9, b.y, 5, 3);
    return pen.part(m, lv, time);
  }
  const m = pen.part(new Mask().rect(b.x, b.y, b.w, b.h), lv, time);
  pen.rect(b.x + Math.floor(b.w / 2), b.y + 1, 1, b.h - 2, t.mid);
  return m;
}

/** The display: a dark panel with a grid (a brighter line every fourth) and its corners marked. */
function screen(pen: Pen): void {
  const B = PROFILE_BOX;
  pen.rect(B.x, B.y, B.w, B.h, DIAG.bg);
  for (let x = Math.ceil(B.x / 8) * 8; x < B.x + B.w; x += 8) pen.rect(x, B.y, 1, B.h, x % 32 === 0 ? DIAG.gridMajor : DIAG.grid);
  for (let y = Math.ceil(B.y / 8) * 8; y < B.y + B.h; y += 8) pen.rect(B.x, y, B.w, 1, y % 32 === 0 ? DIAG.gridMajor : DIAG.grid);
  pen.brackets({ x: B.x + 1, y: B.y + 1, w: B.w - 2, h: B.h - 2 }, DIAG.corner, 8);
}

/** Keeps a frame inside the display. */
function clip(b: Box): Box {
  const x0 = Math.max(b.x, PROFILE_BOX.x);
  const y0 = Math.max(b.y, PROFILE_BOX.y);
  const x1 = Math.min(b.x + b.w, PROFILE_BOX.x + PROFILE_BOX.w);
  const y1 = Math.min(b.y + b.h, PROFILE_BOX.y + PROFILE_BOX.h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The scan line: a bright column with a fading wake in flat bands, and a tick at each end. */
function scanLine(pen: Pen, time: number): void {
  const B = PROFILE_BOX;
  const u = (time % SCAN.period) / SCAN.sweep;
  if (u >= 1) return;
  const x = B.x + Math.floor(u * B.w);
  const band = (dx: number, w: number, alpha: number) => {
    const x0 = Math.max(B.x, x - dx - w + 1);
    pen.rect(x0, B.y, x - dx + 1 - x0, B.h, DIAG.scan, alpha);
  };
  band(9, 8, 0.05);
  band(3, 6, 0.1);
  band(1, 2, 0.2);
  band(0, 1, 0.45);
  pen.rect(x, B.y, 1, 4, DIAG.line);
  pen.rect(x, B.y + B.h - 4, 1, 4, DIAG.line);
}

/** Whether a point (local to the origin) is on the hull, where a click picks the armor. Parts are tried first. */
export function onHull(s: BehemothSnapshot, x: number, y: number): boolean {
  return insidePolygon(hullArt(s.chassis).profile.layout.hull, x, y);
}
