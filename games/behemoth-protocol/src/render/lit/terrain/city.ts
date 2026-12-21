import { HALL_STYLES, STRUCTURES, structuresOf, type StructureId } from '../../../content/structures';
import { Rng } from '../../../sim/rng';
import type { Pal } from '../../looks';
import { shadeOf } from '../../structureArt';
import { frameName, TILE } from '../../tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { paint, type LitPainter, type LitPicture } from '../picture';

/**
 * The city's big buildings and the works as lit pictures (SPEC §11.5): midrise, tower, capitol,
 * office, garage, shops, stadium, gas station, gasholder, warehouse, smokestack, cooling tower, in
 * every style, whole and damaged; the factory halls (a nine-slice a style); and the plain
 * `factory_*` tiles. Each is its roof from straight above: no lit or shaded face, no drop shadow,
 * no side drawn in; its height and its long shadow are the light's. A roof keeps its own pattern in
 * its own tones (plant, vents, skylights, glass panels and mullions, a helipad's marking, a
 * stadium's tiers and pitch, sawtooth lights, vaults). A building is drawn whole and cut into its
 * tiles as the old sheets cut it, so its heights run on across a cut. Heights: render/lit/heights/city.ts.
 */

const S = HEIGHTS.skyline;
const L = HEIGHTS.lowCity;
const W = HEIGHTS.works;
const H = HEIGHTS.hall;
const F = HEIGHTS.flats;
const B = HEIGHTS.building;
const R = HEIGHTS.ruin;
const CAR = HEIGHTS.parkedCar;

// Small helpers the country buildings' module (terrain/buildings.ts) keeps to itself.

const away = (x: number, y: number, cx: number, cy: number) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy);

/** A round roof's height: `base` at its edge, `base + rise` at its middle. */
const sphere = (cx: number, cy: number, r: number, base: number, rise: number) => (x: number, y: number) => base + rise * Math.sqrt(Math.max(0, 1 - (away(x, y, cx, cy) / r) ** 2));

/** A flat roof behind a parapet: the roof, and its rim standing over it as a coping course. */
function flatRoof(p: LitPainter, x: number, y: number, w: number, h: number, color: string, z: number, parapet: number = S.parapet): void {
  p.rect(x, y, w, h, color, z);
  const coping = shadeOf(color, 12);
  for (let i = 0; i < w; i++) for (const j of [0, h - 1]) p.px(x + i, y + j, coping, z + parapet);
  for (let j = 0; j < h; j++) for (const i of [0, w - 1]) p.px(x + i, y + j, coping, z + parapet);
}

/** Paving round a building: its plot. */
function apron(p: LitPainter, rng: Rng, pal: Pal, w: number, h: number): void {
  p.rect(0, 0, w, h, pal.rubble, 0);
  p.speckle(rng, 0, 0, w, h, (w * h) / 24, pal.rubbleDark);
}

function ac(p: LitPainter, pal: Pal, x: number, y: number, roof: number): void {
  p.rect(x, y, 3, 2, pal.concrete, roof + F.ac);
  p.px(x + 1, y, pal.steelDark, roof + F.ac);
}
function vent(p: LitPainter, pal: Pal, x: number, y: number, roof: number): void {
  p.rect(x, y, 2, 2, pal.steelDark, roof + F.vent);
  p.px(x, y, pal.steelMid, roof + F.vent);
}
function tank(p: LitPainter, pal: Pal, cx: number, cy: number, r: number, roof: number): void {
  p.disc(cx, cy, r, pal.steelMid, roof + F.tank);
  p.disc(cx, cy, r / 2, pal.steelDark, roof + F.tank + 0.4);
}

function scatter(rng: Rng, x: number, y: number, w: number, h: number, n: number, put: (x: number, y: number) => void): void {
  for (let i = 0; i < n; i++) put(x + rng.int(0, w - 1), y + rng.int(0, h - 1));
}

const snowOn = (p: LitPainter, rng: Rng, pal: Pal, snow: boolean, x: number, y: number, w: number, h: number, n: number) => {
  if (snow) p.speckle(rng, x, y, w, h, n, pal.snowHi);
};

/** A glass roof: a dark edge course standing over it, panes between mullions (no sky reflected in it). */
function glass(p: LitPainter, pal: Pal, x: number, y: number, w: number, h: number, z: number): void {
  p.rect(x, y, w, h, pal.paneDark, z + S.parapet);
  p.rect(x + 1, y + 1, w - 2, h - 2, pal.pane, z);
  for (let i = x + 3; i < x + w - 1; i += 4) p.markRect(i, y + 1, 1, h - 2, pal.paneDark);
  for (let j = y + 3; j < y + h - 1; j += 4) p.markRect(x + 1, j, w - 2, 1, pal.paneDark);
}

/** A dome with its ribs: `rise` over `base` at its middle, rounding away at its edge. */
function domeRoof(p: LitPainter, cx: number, cy: number, r: number, color: string, rib: string, base: number, rise: number): void {
  p.disc(cx, cy, r, color, sphere(cx, cy, r, base, rise));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    for (let t = r * 0.35; t < r - 1; t += 1) p.mark(Math.round(cx + Math.cos(a) * t - 0.5), Math.round(cy + Math.sin(a) * t - 0.5), rib);
  }
}

/** A helipad: its ring and its H, flush with the roof it is on. */
function helipad(p: LitPainter, pal: Pal, cx: number, cy: number, r: number, z: number): void {
  p.disc(cx, cy, r, pal.paint, z);
  p.disc(cx, cy, r - 1, pal.asphalt, z);
  p.rect(cx - 2, cy - 2, 1, 5, pal.paint, z);
  p.rect(cx + 1, cy - 2, 1, 5, pal.paint, z);
  p.rect(cx - 1, cy, 2, 1, pal.paint, z);
}

/**
 * Blown-in roof, scorch, and debris over a damaged building's tile at (`ox`, `oy`), from the same
 * stream as the old `damageTile` (the same dice in the same order, so a hole lies where the old one
 * did): the roof fallen in to `floor`, holes through it, soot, and debris lying on what is left. It
 * stays off the tile's edge rows and columns, so the tiles still join along their cuts.
 */
function damage(p: LitPainter, rng: Rng, pal: Pal, floor: number, ox: number, oy: number): void {
  const low = (x: number, y: number) => Math.min(p.z(x, y), floor);
  const hx = ox + rng.int(2, 9);
  const hy = oy + rng.int(2, 9);
  const [w, h] = [rng.int(3, 5), rng.int(3, 4)];
  for (let j = hy; j < hy + h; j++) for (let i = hx; i < hx + w; i++) p.px(i, j, pal.rubbleDark, p.opaque(i, j) ? low(i, j) : 0);
  for (let j = hy - 1; j < hy + 1; j++) for (let i = hx - 1; i < hx + 1; i++) p.px(i, j, pal.rubbleDark, p.z(i, j) + B.debris);
  scatter(rng, ox + 1, oy + 1, 14, 14, 10, (i, j) => {
    if (p.opaque(i, j) && p.z(i, j) > floor) p.px(i, j, pal.hole, floor);
  });
  scatter(rng, ox + 1, oy + 1, 14, 14, 8, (i, j) => (p.opaque(i, j) ? p.mark(i, j, pal.ash) : p.px(i, j, pal.ash, 0)));
  scatter(rng, ox + 1, oy + 1, 14, 14, 4, (i, j) => p.px(i, j, pal.rubble, p.z(i, j) + B.debris));
}

/** What draws one kind whole: its style, its size in pixels, the palette, its seeded stream, and whether it is snowed on (the arctic). */
type Draw = (p: LitPainter, style: number, w: number, h: number, pal: Pal, rng: Rng, snow: boolean) => void;

/** Open air under a rect of what is painted (the painter was `hollow(0)`ed first, which made the array): up to `under`, never over a pixel less than its height. */
function air(p: LitPainter, x: number, y: number, w: number, h: number, under: number): void {
  const u = p.picture().under!;
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) u[j * p.w + i] = Math.max(0, Math.min(under, p.z(i, j) - 1));
}

const DRAW: Partial<Record<StructureId, Draw>> = {
  midrise: (p, style, w, h, pal, rng, snow) => {
    const M = S.midrise;
    apron(p, rng, pal, w, h);
    const color = style === 0 ? pal.concrete : pal.roofA;
    flatRoof(p, 2, 2, 42, 42, color, M.roof);
    // A setback penthouse, and the machine room on it.
    flatRoof(p, 8, 8, 20, 16, color, M.penthouse);
    p.rect(12, 11, 8, 6, pal.concrete, M.machine);
    p.markRect(14, 13, 3, 2, pal.hole);
    if (style === 1) {
      p.rect(30, 8, 10, 30, pal.lawn, M.roof + M.lawn);
      for (let k = 0; k < 4; k++) p.disc(35, 12 + k * 7, 2.5, pal.canopy, sphere(35, 12 + k * 7, 2.5, M.roof + M.lawn, M.tree));
      tank(p, pal, 14, 34, 4, M.roof);
    } else {
      for (let k = 0; k < 4; k++) ac(p, pal, 31 + (k % 2) * 5, 9 + Math.floor(k / 2) * 5, M.roof);
      for (let k = 0; k < 3; k++) vent(p, pal, 10 + k * 6, 32, M.roof);
      tank(p, pal, 34, 32, 4, M.roof);
    }
    snowOn(p, rng, pal, snow, 4, 4, 38, 38, 80);
  },

  tower: (p, style, w, h, pal, rng, snow) => {
    const T = S.tower;
    // A plaza round the foot of the tower.
    apron(p, rng, pal, w, h);
    for (let k = 2; k < w; k += 8) p.markRect(k, 0, 1, h, pal.rubbleDark);
    for (let k = 2; k < h; k += 8) p.markRect(0, k, w, 1, pal.rubbleDark);
    if (style === 0) {
      // Glass curtain walls, a concrete crown with the helipad.
      glass(p, pal, 3, 3, 54, 54, T.glass);
      flatRoof(p, 16, 16, 28, 28, pal.concrete, T.crown);
      helipad(p, pal, 30, 30, 9, T.crown);
      vent(p, pal, 18, 18, T.crown);
      vent(p, pal, 40, 41, T.crown);
    } else if (style === 1) {
      // A stepped tower: three setbacks and a spire.
      flatRoof(p, 3, 3, 54, 54, pal.concrete, T.step1);
      flatRoof(p, 11, 11, 38, 38, pal.concrete, T.step2);
      flatRoof(p, 19, 19, 22, 22, pal.roofB, T.step3);
      domeRoof(p, 30, 30, 5, pal.roofB, pal.roofBDark, T.step3, T.spire);
      for (const [x, y] of [[6, 6], [50, 6], [6, 50], [50, 50]] as const) ac(p, pal, x, y, T.step1);
      for (let k = 0; k < 4; k++) vent(p, pal, 14 + k * 9, 44, T.step2);
    } else {
      // Twin glass slabs joined by a core, with roof gardens.
      glass(p, pal, 28, 14, 30, 42, T.slabB);
      glass(p, pal, 3, 3, 30, 54, T.slabA);
      p.rect(22, 20, 14, 16, pal.concrete, T.core);
      p.markRect(24, 23, 4, 3, pal.hole);
      ac(p, pal, 29, 29, T.core);
      p.rect(8, 8, 10, 8, pal.lawn, T.slabA + S.midrise.lawn);
      p.disc(13, 12, 2.5, pal.canopy, sphere(13, 12, 2.5, T.slabA + S.midrise.lawn, S.midrise.tree));
    }
    snowOn(p, rng, pal, snow, 4, 4, 50, 50, 120);
  },

  capitol: (p, _style, w, h, pal, rng) => {
    // A seat of government on its lawn: a cross of wings in pale stone round a great dome, a portico and steps facing the way forward (up), formal paths.
    const C = S.capitol;
    p.rect(0, 0, w, h, pal.lawn, 0);
    p.speckle(rng, 0, 0, w, h, 140, pal.lawnHi);
    p.speckle(rng, 0, 0, w, h, 80, pal.lawnDark);
    p.rect(29, 0, 6, 64, pal.rubble, 0);
    p.rect(0, 50, 64, 4, pal.rubble, 0);
    p.disc(10, 52, 3, pal.rubble, 0);
    p.disc(54, 52, 3, pal.rubble, 0);
    flatRoof(p, 4, 20, 56, 22, pal.marble, C.wing);
    flatRoof(p, 20, 8, 24, 44, pal.marble, C.nave);
    // The portico: its roof on columns, and the steps below it.
    p.rect(22, 3, 20, 1, pal.marble, C.step);
    p.rect(22, 4, 20, 4, pal.marbleDark, C.portico);
    for (let x = 23; x < 42; x += 3) p.markRect(x, 5, 1, 3, pal.marble);
    for (const [x, y] of [[8, 24], [52, 24], [8, 34], [52, 34]] as const) p.rect(x, y, 3, 3, pal.marbleDark, C.wing + C.pillar);
    domeRoof(p, 32, 31, 10, pal.dome, pal.domeDark, C.nave, C.dome);
    p.disc(32, 31, 1.8, pal.domeDark, C.nave + C.dome + C.lantern);
  },

  office: (p, style, w, h, pal, rng, snow) => {
    const O = S.office;
    // A glass slab (32 across, 48 along) on a paved apron, a concrete core and plant on the roof.
    apron(p, rng, pal, w, h);
    if (style === 0) {
      glass(p, pal, 2, 2, 27, 43, O.slab);
      flatRoof(p, 9, 16, 12, 14, pal.concrete, O.core);
      p.markRect(12, 20, 4, 3, pal.hole);
      ac(p, pal, 11, 6, O.slab);
      ac(p, pal, 17, 6, O.slab);
      vent(p, pal, 12, 36, O.slab);
    } else {
      // Two wings of concrete floors round a glass atrium.
      flatRoof(p, 2, 2, 27, 14, pal.concrete, O.wing);
      flatRoof(p, 2, 31, 27, 14, pal.concrete, O.wing);
      glass(p, pal, 7, 15, 17, 17, O.atrium);
      ac(p, pal, 5, 5, O.wing);
      ac(p, pal, 21, 5, O.wing);
      tank(p, pal, 15, 38, 3, O.wing);
    }
    snowOn(p, rng, pal, snow, 3, 3, 24, 40, 50);
  },

  garage: (p, _style, _w, _h, pal, rng, snow) => {
    // A parking deck: the top floor open to the sky, bays painted either side of the aisle, a ramp down.
    const G = L.garage;
    flatRoof(p, 1, 1, 28, 28, pal.concrete, G.deck);
    p.rect(3, 13, 24, 5, pal.asphalt, G.aisle);
    for (let k = 0; k < 6; k++) {
      p.markRect(4 + k * 4, 4, 1, 8, pal.paintDim);
      p.markRect(4 + k * 4, 19, 1, 8, pal.paintDim);
    }
    // A few cars left on it.
    for (const [x, y, c] of [[6, 5, pal.carA], [14, 5, pal.carC], [10, 21, pal.carB], [22, 21, pal.carA]] as const) {
      p.rect(x, y, 3, 6, c, G.deck + CAR.body);
      p.rect(x, y + 2, 3, 2, pal.pane, G.deck + CAR.roof);
    }
    p.rect(24, 11, 4, 9, pal.concreteDark, (_x, y) => G.deck - ((G.deck - G.ramp) * (y - 11)) / 8);
    p.rect(25, 12, 2, 7, pal.hole, G.opening);
    snowOn(p, rng, pal, snow, 3, 3, 24, 24, 30);
  },

  shops: (p, style, _w, _h, pal, rng, snow) => {
    // A row of shopfronts (32 across, 16 along): flat roofs, and striped awnings over the pavement (solid to it).
    const Sh = L.shops;
    flatRoof(p, 1, 1, 30, 10, style === 0 ? pal.roofA : pal.roofC, Sh.roof);
    for (let k = 0; k < 4; k++) {
      const x = 2 + k * 7;
      p.rect(x, 11, 6, 3, k % 2 === 0 ? pal.carD : pal.carA, Sh.awning);
      p.rect(x + 2, 11, 1, 3, pal.marble, Sh.awning + Sh.post);
      p.rect(x + 5, 11, 1, 3, pal.marble, Sh.awning + Sh.post);
    }
    ac(p, pal, 5, 4, Sh.roof);
    vent(p, pal, 21, 4, Sh.roof);
    snowOn(p, rng, pal, snow, 2, 2, 28, 8, 16);
  },

  stadium: (p, _style, w, h, pal, rng, snow) => {
    // A bowl of stands round a pitch (64 × 64), lower inside than at its rim; floodlight masts at the corners.
    const T = W.stadium;
    apron(p, rng, pal, w, h);
    p.disc(32, 32, 29, pal.concrete, T.rim);
    p.disc(32, 32, 24, pal.concreteDark, T.upper);
    p.disc(32, 32, 21, pal.roofB, T.middle);
    p.disc(32, 32, 17, pal.concrete, T.front);
    // The pitch, mown in stripes, with its centre line and its marking.
    p.rect(20, 23, 24, 18, pal.lawn, T.pitch);
    for (let k = 0; k < 24; k += 6) p.markRect(20 + k, 23, 3, 18, pal.canopyLight);
    for (const [x, y, rw, rh] of [[31, 23, 1, 18], [20, 23, 24, 1], [20, 40, 24, 1], [20, 23, 1, 18], [43, 23, 1, 18]] as const) p.markRect(x, y, rw, rh, pal.paint);
    for (const [x, y] of [[6, 6], [56, 6], [6, 56], [56, 56]] as const) {
      p.rect(x, y, 2, 2, pal.steelDark, T.mast);
      p.px(x, y, pal.steelMid, T.mast);
    }
    snowOn(p, rng, pal, snow, 6, 6, 52, 52, 120);
  },

  gasStation: (p, _style, w, h, pal, rng, snow) => {
    // A filling station (32 × 32): the forecourt, a canopy over two pump islands on its four posts (open air under it), and the kiosk.
    const G = L.gasStation;
    p.hollow(0); // makes the array that `air` fills
    p.rect(0, 0, w, h, pal.asphalt, 0);
    p.speckle(rng, 0, 0, w, h, 20, pal.asphaltHi);
    flatRoof(p, 2, 2, 12, 9, pal.roofC, G.kiosk);
    p.markRect(4, 4, 3, 2, pal.hole);
    p.rect(4, 15, 24, 13, pal.concrete, G.canopy);
    p.markRect(5, 16, 22, 2, pal.warn);
    p.markRect(5, 25, 22, 2, pal.warn);
    for (const x of [9, 20]) p.markRect(x, 19, 3, 5, pal.steelDark); // the fixtures over the pump islands
    // The price sign: a board on a pole.
    p.rect(22, 3, 6, 4, pal.outline, G.sign);
    p.markRect(23, 4, 4, 2, pal.warn);
    for (const x of [17, 20]) p.rect(x, 10, 2, 2, pal.concreteDark, G.cap);
    snowOn(p, rng, pal, snow, 4, 15, 24, 13, 20);
    air(p, 4, 15, 24, 13, G.canopyUnder);
    for (const [x, y] of [[4, 15], [26, 15], [4, 26], [26, 26]] as const) air(p, x, y, 2, 2, 0);
    air(p, 22, 3, 6, 4, G.signUnder);
    air(p, 24, 5, 2, 1, 0);
  },

  gasholder: (p, _style, w, h, pal, rng, snow) => {
    // A gas holder (32 × 32): the lifting bell inside its ring of guide columns, on a paved apron.
    const G = W.gasholder;
    apron(p, rng, pal, w, h);
    p.disc(15, 15, 14, pal.concreteDark, G.wall);
    p.disc(15, 15, 12, pal.concrete, sphere(15, 15, 12, G.bell, G.crown));
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (away(x, y, 15, 15) < 6) p.mark(x, y, pal.concreteHi);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      p.rect(Math.round(15 + Math.cos(a) * 13) - 1, Math.round(15 + Math.sin(a) * 13) - 1, 2, 2, pal.outline, G.column);
    }
    // A hazard band round the crown.
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      p.mark(Math.round(15 + Math.cos(a) * 9), Math.round(15 + Math.sin(a) * 9), k % 2 === 0 ? pal.warn : pal.outline);
    }
    snowOn(p, rng, pal, snow, 6, 6, 18, 18, 30);
  },

  warehouse: (p, style, w, h, pal, rng) => {
    // A long shed (48 × 32) under a low pitched roof of corrugated sheet, a ridge vent, skylights, loading bays on the near side.
    const K = W.warehouse;
    apron(p, rng, pal, w, h);
    const color = style === 0 ? pal.roofB : pal.rust;
    for (let y = 2; y < 26; y++) p.rect(1, y, 44, 1, color, K.eaves + ((K.ridge - K.eaves) * Math.min(Math.min(y - 2, 25 - y), 11)) / 11);
    for (let x = 2; x < 44; x += 2) p.markRect(x, 3, 1, 22, shadeOf(color, -16));
    p.rect(1, 13, 44, 2, shadeOf(color, 14), K.ridge + K.cap);
    for (let x = 6; x < 42; x += 10) p.rect(x, 6, 4, 3, pal.pane, (i, j) => p.z(i, j) + K.skylight);
    for (let x = 5; x < 42; x += 9) p.rect(x, 26, 5, 3, pal.hole, K.bay);
  },

  smokestack: (p, _style, w, h, pal, rng) => {
    // A chimney on its plinth: its rim at the top of the field, the lined flue inside.
    const K = W.smokestack;
    apron(p, rng, pal, w, h);
    flatRoof(p, 2, 2, 11, 11, pal.concrete, K.plinth, 0.5);
    p.disc(7, 7, 4.5, pal.wall, K.rim);
    p.disc(7, 7, 2.6, pal.hole, K.flue);
    p.speckle(rng, 2, 2, 11, 11, 10, pal.ash);
  },

  coolingTower: (p, _style, w, h, pal, rng) => {
    // A hyperbolic shell from above: its rim round a dark open throat, the shell flaring away steeply at its foot.
    const K = W.coolingTower;
    apron(p, rng, pal, w, h);
    p.disc(24, 24, 23.5, shadeOf(pal.concrete, -10), (x, y) => K.foot + (K.rim - K.foot) * Math.max(0, (23.5 - away(x, y, 24, 24)) / 2.5) ** 1.5);
    p.disc(24, 24, 21, pal.concrete, K.rim);
    p.disc(24, 24, 17, pal.concreteDark, K.rim);
    p.disc(24, 24, 15, pal.hole, K.basin);
    p.speckle(rng, 12, 12, 23, 23, 60, pal.ashLight);
    p.speckle(rng, 14, 14, 18, 18, 30, pal.concreteHi);
  },
};

/** The factory hall's roof's pattern in 16-pixel tiles: whole across the nine-slice, and the same in each edge piece, so a larger hall's middle repeats. */
function hallRoof(p: LitPainter, style: number, rng: Rng, pal: Pal): void {
  const S48 = 48;
  const top = H.roof + H.vault + H.coping;
  if (style === 0) {
    // Sawtooth: slopes of rust rising to a glazed north light along each crest, a rib across each slope.
    for (let y = 0; y < S48; y++) {
      const ph = y % 4;
      p.rect(0, y, S48, 1, ph === 2 ? pal.girder : ph === 3 ? pal.pane : pal.rust, H.roof + (ph * H.tooth) / 3);
    }
  } else if (style === 1) {
    // Barrel vaults, one a tile wide, running down the hall, with a rib across them every four pixels.
    for (let x = 0; x < S48; x++) {
      const x16 = x % 16;
      p.rect(x, 0, 1, S48, x16 < 1 || x16 > 14 ? pal.steelDark : x16 >= 4 && x16 <= 11 ? pal.steelMid : pal.steel, H.roof + H.vault * Math.sin((Math.PI * (x16 + 0.5)) / 16));
    }
    for (let y = 0; y < S48; y += 4) p.markRect(0, y, S48, 1, pal.steelDark);
  } else {
    // Flat roof: concrete panels, skylights, vents.
    p.rect(0, 0, S48, S48, pal.concrete, H.roof);
    for (let k = 0; k < S48; k += 8) {
      p.markRect(k, 0, 1, S48, pal.concreteDark);
      p.markRect(0, k, S48, 1, pal.concreteDark);
    }
    for (let y = 4; y < S48; y += 16) for (let x = 4; x < S48; x += 16) p.rect(x, y, 6, 3, pal.pane, H.roof + H.skylight);
    for (let y = 12; y < S48; y += 16) for (let x = 12; x < S48; x += 16) vent(p, pal, x, y, H.roof);
  }
  p.speckle(rng, 0, 0, S48, S48, 60, pal.concreteDark);
  // The parapet round the outside, a course of coping standing over the whole roof.
  const coping = shadeOf(pal.concrete, 12);
  for (let k = 0; k < S48; k++) for (const [x, y] of [[k, 0], [k, S48 - 1], [0, k], [S48 - 1, k]] as const) p.px(x, y, coping, top);
}

/** The plain `factory_*` tiles: a sawtooth roof, the same hit, and the same come down. */
function factory(name: string, pal: Pal, rng: Rng): LitPicture {
  return paint(TILE, TILE, (p) => {
    if (name === 'factory_destroyed') {
      p.rect(0, 0, TILE, TILE, pal.dirtDark, 0);
      p.speckle(rng, 0, 0, TILE, TILE, 10, pal.dirt);
      for (let i = 0; i < 14; i++) {
        const s = rng.int(1, 2);
        p.rect(rng.int(1, 13), rng.int(1, 13), s, s, rng.pick([pal.rubble, pal.rubbleDark, pal.roofADark, pal.wall]), s === 1 ? R.block : R.bigBlock);
      }
      // Twisted roof girders.
      p.rect(1, 4, 12, 1, pal.girderHi, H.girder);
      p.rect(4, 2, 1, 11, pal.girder, H.girder);
      p.rect(9, 7, 6, 1, pal.rust, H.twisted);
      return;
    }
    for (let y = 0; y < TILE; y++) {
      const ph = y % 4;
      p.rect(0, y, TILE, 1, ph === 2 ? (name === 'factory_intact1' ? pal.steelDark : pal.girder) : ph === 3 ? pal.pane : pal.rust, H.roof + (ph * H.tooth) / 3);
    }
    p.speckle(rng, 0, 0, TILE, TILE, 10, pal.concreteDark);
    if (name === 'factory_damaged') {
      p.rect(rng.int(1, 8), rng.int(1, 8), 6, 5, pal.hole, H.floor);
      p.rect(rng.int(1, 8), rng.int(1, 8), 6, 1, pal.girderHi, H.girder);
      scatter(rng, 0, 0, TILE, TILE, 8, (x, y) => p.px(x, y, pal.hole, H.floor));
    }
  });
}

/** One tile (at `x`, `y`) cut from a whole picture; open air under a pixel is never taller than the pixel allows. */
function cut(src: LitPicture, x0: number, y0: number): LitPicture {
  const rgba = new Uint8ClampedArray(TILE * TILE * 4);
  const height = new Float32Array(TILE * TILE);
  const under = src.under && new Float32Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const i = (y0 + y) * src.w + x0 + x;
      const o = y * TILE + x;
      rgba.set(src.rgba.subarray(i * 4, i * 4 + 4), o * 4);
      height[o] = src.height[i]!;
      if (under) under[o] = Math.max(0, Math.min(src.under![i]!, height[o]! - 1));
    }
  }
  return { w: TILE, h: TILE, rgba, height, ...(under ? { under } : {}) };
}

const FACTORY = ['factory_intact0', 'factory_intact1', 'factory_damaged', 'factory_destroyed'];

export const FAMILY: LitFamily = {
  id: 'city',
  title: 'The city and the works',
  sheets(biome, _look, pal) {
    const tiles = new Map<string, LitPicture>();
    // Seeded as the old sheet seeds each structure, so damage falls where it did.
    const order = structuresOf(biome);
    for (const id of order) {
      const draw = DRAW[id];
      if (!draw) continue;
      const def = STRUCTURES[id];
      const [w, h] = [def.rows * TILE, def.cols * TILE];
      for (let style = 0; style < def.styles; style++) {
        const seed = 7000 + order.indexOf(id) * 131 + style * 17;
        for (const d of [false, true]) {
          const whole = paint(w, h, (p) => {
            draw(p, style, w, h, pal, new Rng(seed), biome === 'arctic');
            if (!d) return;
            const rng = new Rng(seed + 1);
            for (let ty = 0; ty < h; ty += TILE) for (let tx = 0; tx < w; tx += TILE) damage(p, rng, pal, B.floor, tx, ty);
          });
          // Screen x is the row, y counts down from the front (as the old sheet cuts it).
          for (let dc = 0; dc < def.cols; dc++) for (let dr = 0; dr < def.rows; dr++) tiles.set(frameName.structure(id, style, dc, dr, d), cut(whole, dr * TILE, (def.cols - 1 - dc) * TILE));
        }
      }
    }
    for (let style = 0; style < HALL_STYLES; style++) {
      for (const d of [false, true]) {
        const whole = paint(3 * TILE, 3 * TILE, (p) => {
          hallRoof(p, style, new Rng(8000 + style), pal);
          if (!d) return;
          const rng = new Rng(8100 + style);
          for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) damage(p, rng, pal, H.floor, x * TILE, y * TILE);
        });
        for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) tiles.set(frameName.hall(style, x, y, d), cut(whole, x * TILE, y * TILE));
      }
    }
    FACTORY.forEach((name, i) => tiles.set(name, factory(name, pal, new Rng(8200 + i * 13))));
    return { tiles };
  },
  pending: [],
  exempt: {},
};
