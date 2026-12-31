import type Phaser from 'phaser';
import { ARMOR_ARCS } from '../../content/chassis';
import { isDroneBay } from '../../content/trailer';
import { bayId, bayOf, deckId, fraction, hitched, treadSets, type BayState, type BehemothState } from '../../sim/behemoth';
import type { Drone } from '../../sim/entities';
import type { SapperMark } from '../../sim/sappers';
import { linePixels, Mask, type Box } from '../depotProfile/raster';
import { boundsOf, schematicMarks, trailerBoxes } from '../hulls';
import { flashGrey } from '../hulls/compositor';
import type { Schematic } from '../hulls/types';
import { hex, PAL } from '../palette';
import { fuseTrail } from '../views/sapperView';
import { DAMAGE_LEVELS, HIT_FLASH } from '../../content/tuning';

/**
 * The HUD's damage display (SPEC §10): the hull's schematic drawn as a heads-up diagram, one shape a
 * system, in whole pixels. A part reads by how loud it is as well as by its color (`STEPS`): a sound
 * part is a thin green outline, it fills as it wears through lime, amber, and orange, a failing one
 * is solid red, one at its last blinks, and a lost one is a dark hole with a dead rim and a cross
 * through it. What a part is shows in its shape: tracks with links that run with the ground,
 * turrets and mounts with a barrel on their real aim, a reactor with a core that beats, a sensor
 * that sweeps, and a bay with what it holds, each drone a small craft of its own.
 */

/**
 * The display's steps, soundest first: a part whose integrity is over `over` is drawn in `color`,
 * its inside filled that strongly (1 = solid); `blink` blinks it down to its rim. At nothing it's
 * lost. The steps the rest of the game knows (`DAMAGE_LEVELS`) are among them, with one more
 * either side of amber.
 */
const STEPS: readonly { over: number; color: string; fill: number; blink?: boolean }[] = [
  { over: 0.8, color: PAL.good, fill: 0.14 },
  { over: DAMAGE_LEVELS.amber, color: PAL.hudFair, fill: 0.3 },
  { over: 0.45, color: PAL.warn, fill: 0.5 },
  { over: DAMAGE_LEVELS.red, color: PAL.hudPoor, fill: 0.72 },
  { over: DAMAGE_LEVELS.critical, color: PAL.bad, fill: 1 },
  { over: 0, color: PAL.bad, fill: 1, blink: true },
];
/** How strongly a failing trailer's frame fills its bed: short of solid, so its bays still read on it. */
const BED_FILL = 0.7;
/** A part at its last (`critical`) blinks this many times a second. */
const CRITICAL_BLINK = 3;
/** Track links: the pixels between two, and the pixels they run per unit the machine drives. */
const LINK_PITCH = 4;
const LINK_RUN = 0.5;
/** The reactor's core beats, and the sensor's eye crosses its box, this many times a second. */
const CORE_BEAT = 0.8;
const SENSOR_SWEEP = 0.5;
/** Sappers' marks: brackets blink this many times a second while the team crosses the deck; a fuse in its last `FUSE_LAST` blinks at `CRITICAL_BLINK`. */
const BOARDER_BLINK = 2;
const FUSE_LAST = 0.25;

/** What a part is drawn as. */
type Kind = 'arc' | 'track' | 'ring' | 'mount' | 'reactor' | 'sensors' | 'fireControl' | 'magazine' | 'bay' | 'dome' | 'plate';

/** A part's shape in screen pixels local to the schematic's origin: its border, its inside, and the marks drawn over it. */
interface Shape {
  kind: Kind;
  edge: readonly Box[];
  inner: readonly Box[];
  detail: readonly Box[];
  /** The shape's bounds, and the boxes it was made of. */
  bounds: Box;
  boxes: readonly Box[];
}

const touching = (a: Box, b: Box) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

/** A box with its corners cut `c` pixels (less where it's too small to keep a middle). */
function cut(m: Mask, b: Box, c: number): void {
  const n = Math.max(0, Math.min(c, Math.floor((Math.min(b.w, b.h) - 2) / 2)));
  for (let i = 0; i < n; i++) {
    m.rect(b.x + n - i, b.y + i, b.w - 2 * (n - i), 1);
    m.rect(b.x + n - i, b.y + b.h - 1 - i, b.w - 2 * (n - i), 1);
  }
  m.rect(b.x, b.y + n, b.w, b.h - 2 * n);
}

/** A small drawing in rows of pixels (`X` = lit), as the rectangles to fill. */
function glyph(rows: readonly string[]): { w: number; h: number; runs: Box[] } {
  const runs: Box[] = [];
  rows.forEach((row, y) => {
    for (const m of row.matchAll(/X+/g)) runs.push({ x: m.index, y, w: m[0].length, h: 1 });
  });
  return { w: rows[0]!.length, h: rows.length, runs };
}

/**
 * What a bay holds, drawn in it as small objects, biggest drawing first (the one that fits is
 * used; a pip where nothing else does, and for a drone bay's many in a small box (a Drone rack's
 * levels, up to six in a hangar), a speck):
 * a repair drone (a body between four rotors), a sentinel (a diamond), a hunter (a dart), a
 * bunker's load (a crate), a pod's tubes, a generator's core.
 */
const PIP = glyph(['XXX', 'XXX']);
const SPECK = glyph(['XX']);
const HELD = {
  drones: [
    glyph(['XX...XX', 'XX...XX', '..XXX..', '..XXX..', '..XXX..', 'XX...XX', 'XX...XX']),
    glyph(['X...X', '.XXX.', '.XXX.', '.XXX.', 'X...X']),
    glyph(['X.X', 'XXX', 'X.X']),
    PIP,
    SPECK,
  ],
  sentinels: [
    glyph(['...X...', '..XXX..', '.XX.XX.', 'XX...XX', '.XX.XX.', '..XXX..', '...X...']),
    glyph(['..X..', '.XXX.', 'XXXXX', '.XXX.', '..X..']),
    glyph(['.X.', 'XXX', '.X.']),
    PIP,
    SPECK,
  ],
  hunters: [
    glyph(['...X...', '..XXX..', '..XXX..', '.XXXXX.', '.XXXXX.', 'XXX.XXX', 'XX...XX']),
    glyph(['..X..', '.XXX.', '.XXX.', 'XXXXX', 'X...X']),
    glyph(['.X.', 'XXX', 'X.X']),
    PIP,
    SPECK,
  ],
  bunker: [
    glyph(['XXXXXXX', 'XX...XX', 'X.X.X.X', 'X..X..X', 'X.X.X.X', 'XX...XX', 'XXXXXXX']),
    glyph(['XXXXX', 'X...X', 'X.X.X', 'X...X', 'XXXXX']),
    glyph(['XXX', 'X.X', 'XXX']),
    PIP,
  ],
  pod: [glyph(['.XXX.', 'XXXXX', 'XXXXX', 'XXXXX', '.XXX.']), glyph(['XX', 'XX'])],
  generator: [
    glyph(['..XXX..', '.X...X.', 'X..X..X', 'X.XXX.X', 'X..X..X', '.X...X.', '..XXX..']),
    glyph(['.XXX.', 'X...X', 'X.X.X', 'X...X', '.XXX.']),
    glyph(['.X.', 'X.X', '.X.']),
  ],
} as const;
/** A pod's tubes, as many as are drawn: they empty as its rounds go. */
const POD_TUBES = 4;
/** How bright a drone in its bay is beside one that's out (1). */
const DOCKED = 0.5;

/** Where `n` drawings of one size sit in a box, in rows, centered; null if they don't fit inside its rim. */
function seats(at: Box, n: number, w: number, h: number): { x: number; y: number }[] | null {
  const gap = 2;
  const room = { w: at.w - 4, h: at.h - (h <= 2 ? 2 : 4) };
  const cols = Math.min(n, Math.floor((room.w + gap) / (w + gap)));
  if (cols < 1) return null;
  const rows = Math.ceil(n / cols);
  if (rows * h + (rows - 1) * gap > room.h) return null;
  const x0 = at.x + Math.floor((at.w - (cols * w + (cols - 1) * gap)) / 2);
  const y0 = at.y + Math.floor((at.h - (rows * h + (rows - 1) * gap)) / 2);
  // A last row that's short sits in the middle too.
  const short = n - (rows - 1) * cols;
  const indent = Math.floor(((cols - short) * (w + gap)) / 2);
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols);
    return { x: x0 + (i % cols) * (w + gap) + (row === rows - 1 ? indent : 0), y: y0 + row * (h + gap) };
  });
}

export class HudSchematic {
  private readonly shapes = new Map<string, Shape>();
  private readonly body: { edge: readonly Box[]; inner: readonly Box[] };

  /** `s`: the pixels a schematic unit is drawn as. */
  constructor(
    private readonly art: Schematic,
    private readonly s: number,
  ) {
    const m = new Mask();
    const boxes = art.body.map((b) => this.px(b));
    for (const b of boxes) cut(m, b, boxes.length === 1 ? 2 * s : 0);
    this.body = { edge: m.edge(), inner: m.inner() };
  }

  private px(b: Box): Box {
    return { x: b.x * this.s, y: b.y * this.s, w: b.w * this.s, h: b.h * this.s };
  }

  private kindOf(b: BehemothState, id: string): Kind {
    if ((ARMOR_ARCS as readonly string[]).includes(id)) return 'arc';
    if (id === 'reactor' || id === 'sensors' || id === 'fireControl' || id === 'magazine') return id;
    if (id === 'ecmSuite') return 'dome';
    if (/^(deck|bay)\d$/.test(id)) return 'bay';
    if (treadSets(b).some((t) => t.id === id)) return 'track';
    const h = b.hardpoints.find((hp) => hp.slot.id === id);
    if (!h || h.slot.position === 'trailer' || h.slot.position === 'deck') return 'plate';
    return b.turrets.some((t) => t.def.slot === id) ? 'ring' : 'mount';
  }

  /** A part's shape, made once: the Behemoth's parts and their boxes don't change in a battle. */
  private shape(b: BehemothState, id: string, units: readonly Box[], as?: Kind): Shape {
    let shape = this.shapes.get(id);
    if (shape) return shape;
    const s = this.s;
    const boxes = units.map((u) => this.px(u));
    const all = boundsOf(boxes);
    const apart = boxes.every((a, i) => boxes.every((o, j) => i === j || !touching(a, o)));
    let kind = as ?? this.kindOf(b, id);
    // A track is a long run a link fits across; a drive of anything else (legs, skirts) is plates.
    if (kind === 'track' && !boxes.every((x) => x.w >= 4 * s && x.h >= 2 * x.w)) kind = 'plate';
    const small = Math.min(all.w, all.h);
    const corner: Record<Kind, number> = {
      arc: s > 1 ? 1 : 0,
      track: s,
      ring: Math.round(small / 4),
      mount: small >= 6 ? 1 : 0,
      reactor: Math.round(small / 4),
      sensors: small >= 6 ? 1 : 0,
      fireControl: small >= 6 ? 1 : 0,
      magazine: small >= 6 ? 1 : 0,
      bay: small >= 12 ? 2 : small >= 6 ? 1 : 0,
      dome: Math.round(small / 3),
      plate: small >= 6 ? 1 : 0,
    };
    const m = new Mask();
    for (const x of boxes) cut(m, x, apart ? corner[kind] : 0);

    const d = new Mask();
    const cx = all.x + all.w / 2;
    const cy = all.y + all.h / 2;
    if (kind === 'reactor' && small >= 10) {
      // The core: a ring round the middle.
      const r = Math.floor(small / 2) - 3;
      const ring = new Mask().disc(cx, cy, r);
      for (const e of ring.edge()) d.rect(e.x, e.y, e.w, e.h);
    } else if (kind === 'magazine' && all.h >= 4) {
      // Rounds racked side by side.
      for (let x = all.x + 2; x < all.x + all.w - 2; x += 3) d.rect(x, all.y + 1, 1, all.h - 2);
    } else if (kind === 'fireControl' && all.h >= 4) {
      // A reticle: a pip between two ticks.
      d.rect(Math.floor(cx) - 1, all.y + 1, 2, all.h - 2);
      d.rect(all.x + 2, all.y + 1, 1, all.h - 2).rect(all.x + all.w - 3, all.y + 1, 1, all.h - 2);
    } else if (kind === 'ring' && boxes.length === 1 && small >= 12) {
      // The hub the barrel turns on.
      d.disc(cx, cy, 2.5);
    }
    shape = { kind, edge: m.edge(), inner: m.inner(), detail: d.fill(), bounds: all, boxes };
    this.shapes.set(id, shape);
    return shape;
  }

  /**
   * Draws the machine with the schematic's origin at (`ox`, `oy`). `drones` are the battle's (the
   * ones out of their bays); `flashes` holds the ids just hit (drawn white for a moment, grey for a hit
   * the armor bore: `HIT_FLASH`); `boarders` the parts sappers are working on or have set a charge on
   * (`sapperMarks`).
   */
  draw(g: Phaser.GameObjects.Graphics, ox: number, oy: number, b: BehemothState, drones: readonly Drone[], time: number, flashes: ReadonlyMap<string, { readonly dull: boolean }>, boarders: readonly SapperMark[]): void {
    const s = this.s;
    const art = this.art;
    const bg = hex(PAL.hudBg);
    const fill = (boxes: readonly Box[], color: number, alpha = 1) => {
      g.fillStyle(color, alpha);
      for (const r of boxes) g.fillRect(ox + r.x, oy + r.y, r.w, r.h);
    };
    const blink = Math.floor(time * CRITICAL_BLINK * 2) % 2 === 1;
    const barrels: (() => void)[] = [];
    const step = (frac: number) => STEPS.find((st) => frac > st.over) ?? null;

    /** What a bay holds, as small objects in `ink`: what's left of it lit, what's spent or lost a dot. */
    const held = (at: Box, id: string, bay: BayState, ink: number, open: boolean) => {
      const def = bay.def;
      const count = isDroneBay(def) ? def.drones : def.kind === 'bunker' ? def.loads : def.kind === 'pod' ? POD_TUBES : 1;
      const pod = def.kind === 'pod' ? b.hardpoints.find((hp) => hp.slot.id === id) : undefined;
      const rounds = pod?.weapon?.ammo;
      const left = isDroneBay(def) || def.kind === 'bunker' ? bay.loads : pod && rounds && pod.ammo !== null ? Math.ceil((count * pod.ammo) / rounds) : count;
      // Drones count their bays the trailer's first, then the deck's (`baySites`).
      const towed = b.trailer?.bays.length ?? 0;
      const out = isDroneBay(def) ? drones.filter((d) => d.alive && (d.bay < towed ? bayId(d.bay) : deckId(d.bay - towed)) === id).length : 0;
      for (const art of HELD[def.kind]) {
        const places = seats(at, count, art.w, art.h);
        if (!places) continue;
        places.forEach((seat, i) => {
          if (i >= left) {
            if (open) g.fillStyle(hex(PAL.hudDim), 0.7).fillRect(ox + seat.x + Math.floor(art.w / 2), oy + seat.y + Math.floor(art.h / 2), 1, 1);
            return;
          }
          // The drones that are out come last, at full brightness; the rest sit in the bay.
          g.fillStyle(ink, isDroneBay(def) && i < left - out ? DOCKED : 1);
          for (const r of art.runs) g.fillRect(ox + seat.x + r.x, oy + seat.y + r.y, r.w, r.h);
        });
        return;
      }
    };

    /** A stepped line from a part's middle along a hull angle (0 = ahead, + = to the right); a thick one is dark round it, so it reads over anything. */
    const barrel = (at: Box, angle: number, length: number, brush: number, color: number) => {
      const x0 = Math.floor(at.x + at.w / 2 - brush / 2);
      const y0 = Math.floor(at.y + at.h / 2 - brush / 2);
      const x1 = Math.round(x0 + Math.sin(angle) * length);
      const y1 = Math.round(y0 - Math.cos(angle) * length);
      barrels.push(() => {
        if (brush > 1) {
          g.fillStyle(bg);
          linePixels(x0, y0, x1, y1, (x, y) => g.fillRect(ox + x - 1, oy + y - 1, brush + 2, brush + 2));
        }
        g.fillStyle(color);
        linePixels(x0, y0, x1, y1, (x, y) => g.fillRect(ox + x, oy + y, brush, brush));
      });
    };

    /** A part by its integrity; `frac` null is an empty slot, a dim outline. */
    const part = (id: string, units: readonly Box[], frac: number | null, as?: Kind) => {
      const sh = this.shape(b, id, units, as);
      if (frac === null) {
        fill(sh.edge, hex(PAL.hudDim), 0.6);
        return;
      }
      const st = step(frac);
      const color = hex(st ? st.color : PAL.hudDead);
      const flash = flashes.get(id);
      const hit = flash !== undefined;
      const fused = id === 'reactor' && b.reactorFuse !== null && Math.floor(b.reactorFuse * 8) % 2 === 0;
      // Solid: just hit, failing, or at its last (which blinks down to its rim).
      const solid = hit || fused || (st !== null && st.fill >= 1 && !(st.blink && blink));
      const rim = flash?.dull ? flashGrey(HIT_FLASH.dull) : hit || fused ? 0xffffff : color;
      if (solid) {
        fill(sh.edge, rim);
        fill(sh.inner, rim);
      } else {
        fill(sh.inner, bg);
        if (st && st.fill < 1) fill(sh.inner, color, st.fill);
        fill(sh.edge, rim);
      }
      if (!st && !hit) {
        // Lost: a cross through the hole, where there's room for one.
        const { x, y, w, h } = sh.bounds;
        if (sh.boxes.length === 1 && Math.min(w, h) >= 6 && Math.max(w, h) <= 3 * Math.min(w, h)) {
          g.fillStyle(color);
          linePixels(x + 2, y + 2, x + w - 3, y + h - 3, (i, j) => g.fillRect(ox + i, oy + j, 1, 1));
          linePixels(x + w - 3, y + 2, x + 2, y + h - 3, (i, j) => g.fillRect(ox + i, oy + j, 1, 1));
        }
        return;
      }
      // What's drawn over it shows dark on a solid part, in the part's color on an open one.
      const ink = solid ? bg : color;
      const all = sh.bounds;
      if (sh.kind === 'track') {
        // Links, running back as the machine drives on.
        const run = Math.floor(b.x * LINK_RUN * (s / 2)) % LINK_PITCH;
        g.fillStyle(ink, solid ? 0.55 : 0.5);
        for (const x of sh.boxes) {
          for (let y = x.y + 1 + ((run + LINK_PITCH - 1) % LINK_PITCH); y < x.y + x.h - 1; y += LINK_PITCH) g.fillRect(ox + x.x + 1, oy + y, x.w - 2, 1);
        }
      } else if (sh.kind === 'reactor') {
        fill(sh.detail, ink, solid ? 1 : 0.55 + 0.45 * Math.sin(time * CORE_BEAT * Math.PI * 2));
      } else if (sh.kind === 'sensors' && all.w >= 8 && all.h >= 4) {
        // An eye that crosses the box and back.
        const span = all.w - 4;
        const t = (time * SENSOR_SWEEP) % 1;
        const at = Math.round((t < 0.5 ? t * 2 : 2 - t * 2) * (span - 2));
        g.fillStyle(ink).fillRect(ox + all.x + 2 + at, oy + all.y + 1, 2, all.h - 2);
      } else {
        fill(sh.detail, ink);
      }
      const bay = sh.kind === 'bay' ? bayOf(b, id) : null;
      if (bay) held(all, id, bay, solid ? bg : hex(PAL.hudText), !solid);
      // A gun points where it's aimed: a ring's with the ring, a mount's own.
      const h = b.hardpoints.find((hp) => hp.slot.id === id);
      if (h && (sh.kind === 'ring' || sh.kind === 'mount')) {
        const ring = h.slot.ring ? b.turrets.find((t) => t.def.id === h.slot.ring) : undefined;
        const small = Math.min(all.w, all.h);
        const main = sh.kind === 'ring';
        if (small >= 6) barrel(all, ring ? ring.angle : h.angle, main ? Math.max(all.w, all.h) / 2 + 2 * s : small / 2 + s, main && s > 1 ? 2 : 1, solid ? 0xffffff : rim);
      }
    };

    // The hull: a dark deck with a thin rim, under everything.
    fill(this.body.inner, hex(PAL.hudLine), 0.45);
    fill(this.body.edge, hex(PAL.hudLine));

    for (const m of schematicMarks(art, b)) part(m.id, m.boxes, m.frac);
    // An empty deck bay is outlined, as an empty slot is (the marks have only what's in one).
    b.deck.forEach((bay, i) => {
      const units = art.parts[deckId(i)];
      if (!bay && units) part(deckId(i), units, null);
    });

    // The trailer: the tow bar and the bed are its frame, the bed's rim its armor, and and each
    // bay a box with what it holds. Once it's gone, only a dim outline is left.
    const t = b.trailer;
    const T = art.trailer;
    if (t && hitched(b) && T) {
      const laid = trailerBoxes(T.bar, t.bays.length);
      part('trailer', [T.bar], fraction(t.frame), 'plate');
      const bed = this.shape(b, 'trailerBed', [laid.body], 'bay');
      const frame = step(fraction(t.frame));
      const armor = step(fraction(t.armor));
      fill(bed.inner, bg);
      if (flashes.has('trailer')) fill(bed.inner, 0xffffff);
      else if (frame && !(frame.blink && blink)) fill(bed.inner, hex(frame.color), Math.min(frame.fill, BED_FILL));
      // The armor is a rim two lines thick.
      const rim = flashes.has('trailerArmor') ? 0xffffff : hex(armor && !(armor.blink && blink) ? armor.color : PAL.hudDead);
      const { w, h } = bed.bounds;
      const inset = this.shape(b, 'trailerRim', [{ x: laid.body.x + 1 / s, y: laid.body.y + 1 / s, w: laid.body.w - 2 / s, h: laid.body.h - 2 / s }], 'bay');
      fill(bed.edge, rim);
      if (armor && w > 8 && h > 8) fill(inset.edge, rim);
      t.bays.forEach((bay, i) => part(bayId(i), [laid.bays[i]!], bay ? fraction(bay.integrity) : null));
    } else if (t && T) {
      fill(this.shape(b, 'trailerBed', [trailerBoxes(T.bar, t.bays.length).body], 'bay').edge, hex(PAL.hudLine));
    }

    for (const draw of barrels) draw();
    this.boarders(g, ox, oy, boarders, time);
  }

  /**
   * Sappers on the part (SPEC §7.5), over everything: red brackets round it, blinking while a team
   * crosses the deck to it and steady while it sets the charge; once the charge is set, its fuse
   * runs round the part in amber, a hot spark at its end, burning back to nothing (the shortest
   * fuse, with several), and blinking in its last stretch.
   */
  private boarders(g: Phaser.GameObjects.Graphics, ox: number, oy: number, marks: readonly SapperMark[], time: number): void {
    const parts = new Map<string, { working: boolean; fuse: number | null }>();
    for (const m of marks) {
      const at = parts.get(m.component) ?? { working: false, fuse: null };
      if ('fuse' in m) at.fuse = Math.min(at.fuse ?? 1, m.fuse);
      else if (m.setting > 0) at.working = true;
      parts.set(m.component, at);
    }
    const s = this.s;
    for (const [id, mark] of parts) {
      const sh = this.shapes.get(id);
      if (!sh) continue;
      const { x, y, w, h } = sh.bounds;
      const out = { x: x - s, y: y - s, w: w + 2 * s, h: h + 2 * s };
      const arm = Math.max(2, Math.round(Math.min(out.w, out.h) / 3));
      if (mark.fuse !== null || mark.working || Math.floor(time * BOARDER_BLINK * 2) % 2 === 0) {
        g.fillStyle(hex(PAL.enemyHi));
        for (const [cx, cy] of [[out.x, out.y], [out.x + out.w - 1, out.y], [out.x, out.y + out.h - 1], [out.x + out.w - 1, out.y + out.h - 1]] as const) {
          g.fillRect(ox + (cx === out.x ? cx : cx - arm + 1), oy + cy, arm, 1);
          g.fillRect(ox + cx, oy + (cy === out.y ? cy : cy - arm + 1), 1, arm);
        }
      }
      if (mark.fuse === null || (mark.fuse < FUSE_LAST && Math.floor(time * CRITICAL_BLINK * 2) % 2 === 1)) continue;
      const trail = fuseTrail(out, mark.fuse);
      g.fillStyle(hex(PAL.warn));
      for (const p of trail) g.fillRect(ox + p.x, oy + p.y, 1, 1);
      const spark = trail[trail.length - 1];
      if (spark) g.fillStyle(hex(PAL.amberHot)).fillRect(ox + spark.x - (s - 1), oy + spark.y - (s - 1), 2 * s - 1, 2 * s - 1);
    }
  }
}
