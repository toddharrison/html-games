import { LASER_HOT, LASER_LIGHT, TRAIN_ART } from '../oldPictures/placeholder';
import { PAL } from '../palette';
import { HEIGHTS } from './heights';
import { inset, paint, type LitPainter, type LitPicture } from './picture';
import type { Entry, LitFamily } from './family';
import { domed, slumped, type Brush } from './vehicles';

/**
 * The armored trains as lit pictures (SPEC §11.5): the engine, every car, each one's hulk, their
 * turrets and mounts (the howitzer's gun is the howitzer pit's: render/lit/emplacements.ts, which
 * the howitzer car carries), the riders' nest, and the mines a flinger throws. Each keeps the old
 * art's shape, size, and pivot (render/oldPictures/placeholder.ts), drawn in the same order, so every pixel the
 * old picture painted is painted and no other; each material is one colour (the old lit edges and
 * shaded rows are the plate's own tone, and their shape is in the heights); the outline, rivets,
 * seams, hatches, markings, and the warning stripes stay in the colours.
 *
 * A hulk is its car drawn again burnt (ash, its running gear and the holes burnt through it dark)
 * and broken down to `HEIGHTS.trainWreck.ruin` of its height. Nothing here has open air under it
 * (no gun barrel: the user's call; the railway gun's barrel is solid too).
 */

const OUT = PAL.outline;
const H = HEIGHTS;

/** A flat top falling `camber` to either side of row `mid` over `half` rows. */
const crown = (top: number, camber: number, mid: number, half: number) => (_x: number, y: number) => top - (camber * Math.abs(y + 0.5 - mid)) / half;

/** The colours of a living car or a hulk: `t(live, ash)`. */
const tones = (dead: boolean) => (live: string, ash: string) => (dead ? ash : live);

/** What every vehicle runs on: bogies showing under the ends, buffers and a coupling at each end, the armored body on them (its outline at `edge`, its plate at `side`). */
function railBody(b: Brush, w: number, h: number, dead: boolean, edge: number, side: number): void {
  const t = tones(dead);
  const R = H.trainRunning;
  for (const x of [4, w - 10]) {
    b.rect(x, 1, 6, h - 2, OUT, R.bogieEdge);
    b.rect(x + 1, 2, 4, h - 4, t(PAL.enemyTread, PAL.hole), R.bogie);
  }
  b.rect(1, 3, w - 2, h - 6, OUT, edge);
  b.rect(2, 4, w - 4, h - 8, t(PAL.enemyDark, PAL.ash), side);
  b.rect(0, Math.floor(h / 2) - 1, 1, 2, PAL.steelDark, R.coupler);
  b.rect(w - 1, Math.floor(h / 2) - 1, 1, 2, PAL.steelDark, R.coupler);
  for (const y of [5, h - 6]) {
    b.px(0, y, PAL.steelDark, R.buffer);
    b.px(w - 1, y, PAL.steelDark, R.buffer);
  }
}

/** Where a hulk's fire burnt through it. */
function burnt(p: LitPainter, where: readonly (readonly [number, number])[]): void {
  for (const [x, y] of where) p.rect(x, y, 3, 2, PAL.hole, H.trainWreck.hole);
}

const ruin = (dead: boolean) => (dead ? H.trainWreck.ruin : 1);

// ── The engine ───────────────────────────────────────────────────────────────────────────────

function engine(dead: boolean): LitPicture {
  const { w, h } = TRAIN_ART.engine;
  const E = H.trainEngine;
  const t = tones(dead);
  const c = h / 2;
  const stack = w / 2 + TRAIN_ART.engine.stack;
  const iron = t(PAL.enemyTread, PAL.ash);
  const plate = t(PAL.enemyDark, PAL.ashLight);
  const red = t(PAL.enemy, PAL.ash);
  const brass = t(PAL.amber, PAL.hole);
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    // Running gear: the frame of coupled drive wheels down each side, their rods.
    b.rect(5, 0, w - 18, h, OUT, E.wheelEdge);
    b.rect(6, 1, w - 20, h - 2, t(PAL.enemyTread, PAL.hole), E.wheel);
    for (let x = 8; x < w - 16; x += 5) for (const y of [1, h - 3]) b.rect(x, y, 3, 2, t(PAL.steelMid, PAL.ash), E.rod);
    // The hull, and the plow tapering to a point ahead of it.
    b.rect(1, 3, w - 11, h - 6, OUT, E.hullEdge);
    b.rect(2, 4, w - 13, h - 8, plate, E.hull);
    const wedge = 10;
    for (let i = 0; i < wedge; i++) {
      const x = w - wedge + i;
      const half = Math.max(1, c - 3 - Math.floor((i * (c - 3)) / wedge));
      const z = E.plow + ((E.point - E.plow) * i) / (wedge - 1);
      b.rect(x, c - half, 1, half * 2, OUT, z - 0.3);
      if (half > 1) b.rect(x, c - half + 1, 1, half * 2 - 2, i % 4 < 2 ? t(PAL.warn, PAL.ash) : t(PAL.enemyTread, PAL.hole), z);
    }
    if (!dead) b.rect(w - 2, c - 1, 2, 2, PAL.amberHot, E.lamp);
    // The boiler: a cylinder down the middle, brass bands round it.
    const cylinder = (_x: number, y: number) => E.boilerEdge + (E.boiler - E.boilerEdge) * Math.sqrt(Math.max(0, 1 - ((y + 0.5 - c) / ((h - 12) / 2)) ** 2));
    b.rect(13, 5, w - 24, h - 10, OUT, E.boilerEdge - 0.3);
    b.rect(13, 6, w - 24, h - 12, iron, cylinder);
    for (let x = 17; x < w - 13; x += 7) b.rect(x, 6, 1, h - 12, brass, (px, y) => cylinder(px, y) + E.band);
    // Stack at the front (the fire showing down it), a brass dome, a red sand dome.
    b.disc(stack, c, 4, OUT, E.stackEdge);
    b.disc(stack, c, 3, iron, domed(stack, c, 3, E.stackEdge, E.stack));
    b.rect(stack - 1, c - 1, 2, 2, t(PAL.ember, PAL.hole), E.fire);
    if (!dead) b.px(stack - 1, c - 1, PAL.amberHot, E.fire);
    b.disc(stack - 10, c, 2.6, OUT, E.brass - 0.6);
    b.disc(stack - 10, c, 1.7, brass, domed(stack - 10, c, 1.7, E.brass - 0.4, E.brass));
    b.disc(stack - 17, c, 2.6, OUT, E.sand - 0.6);
    b.disc(stack - 17, c, 1.7, red, domed(stack - 17, c, 1.7, E.sand - 0.4, E.sand));
    // The cab: its roof (chamfered at the edge) with a hatch, lookout slits at its front corners.
    b.rect(2, 4, 11, h - 8, red, E.cabEdge);
    b.rect(3, 5, 9, h - 10, red, E.cab);
    b.rect(5, c - 2, 5, 4, OUT, E.hatchEdge);
    b.rect(6, c - 1, 3, 2, plate, E.hatch);
    for (const y of [6, h - 9]) b.rect(12, y, 1, 3, t(PAL.steelGlint, PAL.hole), E.slit);
    // Buffers and coupling at the back.
    b.rect(0, c - 1, 1, 2, PAL.steelDark, H.trainRunning.coupler);
    for (const y of [5, h - 6]) b.px(0, y, PAL.steelDark, H.trainRunning.buffer);
    if (dead) burnt(p, [[8, 7], [22, 12], [31, 7]]);
  });
}

// ── The cars ─────────────────────────────────────────────────────────────────────────────────

const BOX = TRAIN_ART.boxcar;

/** A box car: its plates over the frame, the roof crowned. `roof` is its roof's top. */
function boxBody(b: Brush, dead: boolean, roof: number): (x: number, y: number) => number {
  const { w, h } = BOX;
  const B = H.trainBox;
  railBody(b, w, h, dead, B.sideEdge, B.side);
  const z = crown(roof, B.camber, h / 2, (h - 10) / 2);
  b.rect(3, 5, w - 6, h - 10, tones(dead)(PAL.concreteDark, PAL.ashLight), z);
  return z;
}

function boxcar(dead: boolean): LitPicture {
  const { w, h } = BOX;
  const B = H.trainBox;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    const z = boxBody(b, dead, B.roof);
    // Plates with seams, a sliding door amidships between its guides on the wall.
    for (let x = 7; x < w - 4; x += 6) b.rect(x, 5, 1, h - 10, dead ? PAL.hole : PAL.steelDark, (px, y) => z(px, y) - B.seam);
    for (const y of [4, h - 5]) b.rect(Math.floor(w / 2) - 3, y, 6, 1, dead ? PAL.hole : PAL.enemy, B.guide);
    if (dead) burnt(p, [[9, 7], [21, 10], [29, 6]]);
  });
}

function troopCar(dead: boolean): LitPicture {
  const { w, h } = BOX;
  const B = H.trainBox;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    const z = boxBody(b, dead, B.troopRoof);
    // A high armored box (red, not the boxcar's grey), firing slits down both sides, a ventilator between.
    b.rect(3, 5, w - 6, h - 10, dead ? PAL.ashLight : PAL.enemy, z);
    for (let x = 6; x < w - 5; x += 4) for (const y of [6, h - 7]) b.rect(x, y, 2, 1, PAL.hole, B.slit);
    b.rect(Math.floor(w / 2) - 1, 7, 2, h - 14, dead ? PAL.hole : PAL.enemyDark, B.hatch);
    if (dead) burnt(p, [[8, 8], [22, 10], [30, 6]]);
  });
}

function ammoCar(dead: boolean): LitPicture {
  const { w, h } = BOX;
  const B = H.trainBox;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    const z = boxBody(b, dead, B.ammoRoof);
    // A thin-skinned box striped in warning colors, a warning panel let into its roof.
    b.rect(3, 5, w - 6, h - 10, dead ? PAL.ash : PAL.concreteDark, z);
    if (!dead) for (let x = 4; x < w - 4; x += 4) b.rect(x, 5, 2, h - 10, PAL.warn, z);
    const m = Math.floor(h / 2);
    b.rect(Math.floor(w / 2) - 3, m - 2, 6, 4, OUT, B.ammoRoof - B.panel);
    b.rect(Math.floor(w / 2) - 2, m - 1, 4, 2, dead ? PAL.hole : PAL.bad, B.ammoRoof - B.panel);
    if (dead) burnt(p, [[8, 8], [22, 10], [30, 6]]);
  });
}

/** An armed car: the frame and a flat deck. */
function flatCar(dead: boolean, draw: (b: Brush, w: number, h: number, t: ReturnType<typeof tones>) => void, spots: readonly (readonly [number, number])[] = [[8, 8], [22, 10], [30, 6]]): LitPicture {
  const { w, h } = BOX;
  const D = H.trainDeck;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    railBody(b, w, h, dead, D.edge - 0.3, D.edge);
    draw(b, w, h, tones(dead));
    if (dead) burnt(p, spots);
  });
}

/** A turret ring of sandbags on a deck, `r` out: a rim of bags round a floor. */
function ring(b: Brush, cx: number, cy: number, r: number, bags: string, bag: number, inner: number): void {
  b.disc(cx, cy, r, OUT, bag - 0.4);
  b.disc(cx, cy, r - 1, bags, (x, y) => (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > r - 2.6 ? bag : inner));
}

function gunCar(dead: boolean): LitPicture {
  const D = H.trainDeck;
  return flatCar(dead, (b, w, h, t) => {
    b.rect(3, 5, w - 6, h - 10, t(PAL.enemy, PAL.ash), D.deck);
    ring(b, w / 2, h / 2, 5.5, t(PAL.concreteDark, PAL.hole), D.bag, D.ringFloor);
  });
}

function twinGunCar(dead: boolean): LitPicture {
  const D = H.trainDeck;
  return flatCar(dead, (b, w, h, t) => {
    b.rect(3, 5, w - 6, h - 10, t(PAL.enemy, PAL.ash), D.deck);
    for (const x of [w / 2 - 9, w / 2 + 9]) ring(b, x, h / 2, 5.5, t(PAL.concreteDark, PAL.hole), D.bag, D.ringFloor);
  });
}

function autocannonCar(dead: boolean): LitPicture {
  const D = H.trainDeck;
  return flatCar(dead, (b, w, h, t) => {
    // A low armored tub with an ammunition locker at each end, the mount's round pad amidships.
    b.rect(3, 5, w - 6, h - 10, t(PAL.enemyDark, PAL.ash), D.scorch);
    for (const x of [4, w - 9]) {
      b.rect(x, 6, 5, h - 12, OUT, D.locker);
      b.rect(x + 1, 7, 3, h - 14, t(PAL.steelMid, PAL.hole), D.lockerTop);
    }
    b.disc(w / 2, h / 2, 5, OUT, D.pad - 0.4);
    b.disc(w / 2, h / 2, 4, t(PAL.steelDark, PAL.hole), D.pad);
  });
}

function howitzerCar(dead: boolean): LitPicture {
  const D = H.trainDeck;
  return flatCar(dead, (b, w, h, t) => {
    // A wide turntable in a well, shells racked along one side. The howitzer's gun stands on it.
    b.rect(3, 5, w - 6, h - 10, t(PAL.enemy, PAL.ash), D.deck);
    b.disc(w / 2, h / 2, 6, OUT, D.lip);
    b.disc(w / 2, h / 2, 5, t(PAL.enemyDark, PAL.hole), D.well);
    if (!dead) for (let x = 5; x < w - 5; x += 3) b.px(x, 6, PAL.amber, D.shell);
    else for (let x = 5; x < w - 5; x += 3) b.px(x, 6, PAL.hole, D.shell);
  });
}

function rocketCar(dead: boolean): LitPicture {
  const D = H.trainDeck;
  return flatCar(dead, (b, w, h, t) => {
    // A blast-scorched deck under a rack on a pivot.
    b.rect(3, 5, w - 6, h - 10, t(PAL.concreteDark, PAL.ash), D.deck);
    b.rect(3, 6, 8, h - 12, t(PAL.ash, PAL.hole), D.deck);
    b.disc(w / 2, h / 2, 4, OUT, D.plinth - 0.4);
    b.disc(w / 2, h / 2, 3, t(PAL.enemy, PAL.hole), D.plinthTop);
    for (const y of [6, h - 7]) b.rect(w - 12, y, 8, 1, t(PAL.warn, PAL.hole), D.deck);
  });
}

function missileCar(dead: boolean): LitPicture {
  const D = H.trainDeck;
  return flatCar(dead, (b, w, h, t) => {
    // A launcher bed with spare tubes racked fore and aft, each tube's end a rib over the bed.
    b.rect(3, 5, w - 6, h - 10, t(PAL.enemyDark, PAL.ash), D.deck);
    for (const x of [5, w - 10]) {
      b.rect(x, 6, 5, h - 12, OUT, D.rackBed);
      for (let y = 7; y < h - 7; y += 2) b.rect(x + 1, y, 3, 1, t(PAL.steelMid, PAL.hole), D.rib);
    }
    b.disc(w / 2, h / 2, 5, OUT, D.plinth - 0.4);
    b.disc(w / 2, h / 2, 4, t(PAL.enemy, PAL.hole), D.plinthTop);
  });
}

function mineCar(dead: boolean): LitPicture {
  const D = H.trainDeck;
  return flatCar(dead, (b, w, h, t) => {
    // An open hopper of mines and a throwing arm on a pivot.
    const m = Math.floor(h / 2);
    b.rect(3, 5, 18, h - 10, OUT, D.coaming);
    b.rect(4, 6, 16, h - 12, t(PAL.enemyDark, PAL.hole), D.hopper);
    for (const [x, y] of [[5, 7], [9, 6], [13, 7], [17, 6], [7, 10], [11, 9], [15, 10]] as const) b.rect(x, y, 2, 2, t(PAL.mineBody, PAL.ash), D.mine);
    b.rect(23, m - 1, w - 27, 2, OUT, D.arm);
    b.rect(24, m - 1, w - 29, 1, t(PAL.steelMid, PAL.ash), D.armTop);
    b.disc(24, h / 2, 3, OUT, D.pivot);
    b.disc(24, h / 2, 2, t(PAL.enemy, PAL.ash), domed(24, h / 2, 2, D.pivot, D.pivotTop));
    b.rect(w - 6, m - 2, 3, 4, t(PAL.mineBody, PAL.hole), D.crate);
  }, [[8, 7], [22, 11], [30, 6]]);
}

function shieldCar(dead: boolean): LitPicture {
  const D = H.trainDeck;
  return flatCar(dead, (b, w, h, t) => {
    // A flatcar with a loader's slewing ring amidships and a counterweight at one end.
    b.rect(3, 5, w - 6, h - 10, t(PAL.concreteDark, PAL.ash), D.deck);
    b.rect(4, 6, 8, h - 12, OUT, D.weight);
    b.rect(5, 7, 6, h - 14, t(PAL.enemyDark, PAL.hole), D.weightTop);
    b.disc(w / 2, h / 2, 5.5, OUT, D.slew - 0.4);
    b.disc(w / 2, h / 2, 4.5, t(PAL.warn, PAL.hole), D.slew);
    b.disc(w / 2, h / 2, 2, OUT, D.hub);
  });
}

function laserCar(dead: boolean): LitPicture {
  const D = H.trainDeck;
  return flatCar(dead, (b, w, h, t) => {
    // A power car for a beam: a capacitor bank at each end under a radiator of cooling fins, cable
    // runs from both to the emitter's turntable amidships, a charge lamp on each bank (out when burnt).
    b.rect(3, 5, w - 6, h - 10, t(PAL.enemyDark, PAL.ash), D.deck);
    for (const x of [3, w - 11]) {
      b.rect(x, 5, 8, h - 10, OUT, D.weight);
      b.rect(x + 1, 6, 6, h - 12, t(PAL.enemy, PAL.hole), D.weightTop - 0.2);
      for (let f = x + 1; f < x + 7; f += 2) b.rect(f, 6, 1, h - 12, t(PAL.steelMid, PAL.ash), D.weightTop);
    }
    const m = Math.floor(h / 2);
    for (const [x0, x1] of [[11, w / 2 - 5], [w / 2 + 5, w - 11]] as const) b.rect(x0, m, x1 - x0, 1, t(PAL.steelDark, PAL.hole), D.deck + 0.2);
    b.disc(w / 2, h / 2, 5.5, OUT, D.slew - 0.4);
    b.disc(w / 2, h / 2, 4.5, t(PAL.steelDark, PAL.hole), D.pad);
    if (!dead) for (const x of [6, w - 7]) b.px(x, 5, LASER_LIGHT, D.weight);
  }, [[7, 7], [20, 10], [29, 6]]);
}

function ambushCar(dead: boolean): LitPicture {
  const { w, h } = BOX;
  const A = H.trainAmbush;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    const t = tones(dead);
    railBody(b, w, h, dead, A.edge - 0.3, A.edge);
    // The roof and sides gone from a gun deck, their torn edges left at the corners.
    b.rect(3, 5, w - 6, h - 10, t(PAL.steelDark, PAL.ash), A.deck);
    for (const [x, y] of [[3, 4], [w - 7, 4], [3, h - 5], [w - 7, h - 5]] as const) b.rect(x, y, 4, 1, t(PAL.concreteDark, PAL.hole), (px) => A.torn + (((px * 7 + y * 3) % 3) * A.jag) / 2);
    for (let x = 9; x < w - 8; x += 5) for (const y of [4, h - 5]) p.mark(x, y, t(PAL.warn, PAL.hole));
    ring(b, w / 2, h / 2, 5.5, t(PAL.concreteDark, PAL.hole), A.ring + 0.8, A.ring);
    for (const x of [w / 2 - 12, w / 2 + 12]) {
      b.disc(x, h / 2, 4, OUT, A.mount - 0.4);
      b.disc(x, h / 2, 3, t(PAL.enemyDark, PAL.hole), A.mount);
    }
    if (dead) burnt(p, [[8, 8], [22, 10], [30, 6]]);
  });
}

function caboose(dead: boolean): LitPicture {
  const { w, h } = TRAIN_ART.caboose;
  const C = H.trainCaboose;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    const t = tones(dead);
    railBody(b, w, h, dead, C.edge - 0.3, C.edge);
    // Steel plate where the cars are red, banded, three mounts down its spine, tail lamps at the back.
    b.rect(2, 4, w - 4, h - 8, t(PAL.steelDark, PAL.ash), C.roof);
    for (const [x, y] of [[2, 4], [w - 3, 4], [2, h - 5], [w - 3, h - 5]] as const) b.px(x, y, OUT, C.roof);
    for (let x = 7; x < w - 4; x += 6) b.rect(x, 4, 1, h - 8, t(OUT, PAL.hole), C.roof - C.groove);
    b.rect(3, h / 2 - 1, w - 6, 2, t(PAL.enemy, PAL.hole), C.spine);
    for (const x of [w / 2 - 12, w / 2, w / 2 + 12]) {
      b.disc(x, h / 2, 4.5, OUT, C.pad - 0.4);
      b.disc(x, h / 2, 3.5, t(PAL.enemyDark, PAL.hole), C.pad);
    }
    if (!dead) for (const y of [5, h - 6]) b.px(1, y, PAL.bad, C.lamp);
    if (dead) burnt(p, [[8, 7], [23, 11], [31, 6]]);
  });
}

function railwayGun(dead: boolean): LitPicture {
  const { w, h } = TRAIN_ART.railwayGun;
  const G = H.trainRailgun;
  const t = tones(dead);
  const R = H.trainRunning;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    // A long double-bogie car, a casemate amidships where the barrel turns.
    for (const x of [3, 11, w - 17, w - 9]) {
      b.rect(x, 1, 6, h - 2, OUT, R.bogieEdge);
      b.rect(x + 1, 2, 4, h - 4, t(PAL.enemyTread, PAL.hole), R.bogie);
    }
    b.rect(1, 3, w - 2, h - 6, OUT, G.edge);
    b.rect(2, 4, w - 4, h - 8, t(PAL.enemyDark, PAL.ash), G.frame);
    b.rect(0, Math.floor(h / 2) - 1, 1, 2, PAL.steelDark, R.coupler);
    b.rect(w - 1, Math.floor(h / 2) - 1, 1, 2, PAL.steelDark, R.coupler);
    b.rect(6, 6, w - 12, h - 12, t(PAL.enemy, PAL.ashLight), G.casemate);
    b.disc(w / 2, h / 2, 7, OUT, G.ring - 0.4);
    b.disc(w / 2, h / 2, 6, t(PAL.concreteDark, PAL.hole), G.ring);
    for (const x of [8, w - 11]) b.rect(x, 8, 3, h - 16, t(PAL.amber, PAL.hole), G.rack);
    if (dead) burnt(p, [[14, 8], [44, 11], [53, 7]]);
  });
}

// ── Turrets and mounts ───────────────────────────────────────────────────────────────────────

function gunTurret(): LitPicture {
  const { w, h, pivotX } = TRAIN_ART.gunTurret;
  const T = H.trainTurrets;
  const m = Math.floor(h / 2);
  return paint(w, h, (p) => {
    // The barrel and its muzzle, out of a boxy turret whose roof is chamfered at its edge.
    p.rect(pivotX, m - 1, w - pivotX, 3, OUT, T.gunBarrel - 0.3);
    p.rect(pivotX, m, w - pivotX - 1, 1, PAL.steelMid, T.gunBarrel);
    p.rect(w - 3, m - 2, 3, 5, OUT, T.gunMuzzle);
    p.rect(0, 1, 12, h - 2, OUT, T.gunFoot);
    const roof = inset(w, h, (x, y) => x >= 1 && x < 11 && y >= 2 && y < h - 2);
    p.rect(1, 2, 10, h - 4, PAL.enemy, (x, y) => T.gunFoot + (T.gunTop - T.gunFoot) * Math.min(1, (0.4 + roof[y * w + x]!) / 2));
  });
}

function rack(): LitPicture {
  const { w, h } = TRAIN_ART.rack;
  const T = H.trainTurrets;
  return paint(w, h, (p) => {
    // Two tubes on a turntable, open end forward.
    p.rect(0, 0, w, h, OUT, T.rackEdge);
    p.rect(1, 1, w - 2, h - 2, PAL.enemy, T.rack);
    for (const y of [1, h - 3]) {
      p.rect(w - 3, y, 2, 2, PAL.hole, T.rackMouth);
      p.px(w - 3, y, PAL.amberHot, T.rackMouth);
    }
  });
}

function bigGun(): LitPicture {
  const { w, h, pivotX } = TRAIN_ART.bigGun;
  const T = H.trainTurrets;
  const m = Math.floor(h / 2);
  return paint(w, h, (p) => {
    // A very long barrel with a muzzle brake, out of a heavy breech (solid to the ground: the user's call, as every gun's).
    p.rect(pivotX, m - 2, w - pivotX - 3, 4, OUT, T.bigBarrel - 0.3);
    p.rect(pivotX, m - 1, w - pivotX - 4, 2, PAL.steelMid, T.bigBarrel);
    p.rect(w - 4, m - 3, 4, 6, OUT, T.bigMuzzle - 0.3);
    p.rect(w - 3, m - 2, 2, 4, PAL.steelDark, T.bigMuzzle);
    p.rect(0, 1, 16, h - 2, OUT, T.bigFoot);
    const roof = inset(w, h, (x, y) => x >= 1 && x < 15 && y >= 2 && y < h - 2);
    p.rect(1, 2, 14, h - 4, PAL.enemy, (x, y) => T.bigFoot + (T.bigTop - T.bigFoot) * Math.min(1, (0.4 + roof[y * w + x]!) / 2));
  });
}

function autoMount(): LitPicture {
  const { w, h, pivotX } = TRAIN_ART.autoMount;
  const T = H.trainTurrets;
  return paint(w, h, (p) => {
    // Twin thin barrels out of a small shielded mount.
    for (const y of [1, h - 3]) {
      p.rect(pivotX, y, w - pivotX, 2, OUT, T.autoBarrel - 0.3);
      p.rect(pivotX, y, w - pivotX - 1, 1, PAL.steelMid, T.autoBarrel);
    }
    p.rect(0, 0, 9, h, OUT, T.autoFoot);
    const roof = inset(w, h, (x, y) => x >= 1 && x < 8 && y >= 1 && y < h - 1);
    p.rect(1, 1, 7, h - 2, PAL.enemy, (x, y) => T.autoFoot + (T.autoTop - T.autoFoot) * Math.min(1, (0.4 + roof[y * w + x]!) / 2));
  });
}

function rocketRack(): LitPicture {
  const { w, h } = TRAIN_ART.rocketRack;
  const T = H.trainTurrets;
  return paint(w, h, (p) => {
    // A box of tubes, three rows deep, open ends forward.
    p.rect(0, 0, w, h, OUT, T.rocketEdge);
    p.rect(1, 1, w - 2, h - 2, PAL.enemy, T.rocket);
    for (let y = 2; y < h - 2; y += 3) {
      p.rect(2, y, w - 4, 2, PAL.enemyDark, T.rocketTube);
      p.rect(w - 3, y, 2, 2, PAL.hole, T.rocketMouth);
      p.px(w - 3, y, PAL.amberHot, T.rocketMouth);
    }
  });
}

function shieldArm(): LitPicture {
  const { w, h, pivotX } = TRAIN_ART.shieldArm;
  const T = H.trainTurrets;
  const c = Math.floor(h / 2);
  return paint(w, h, (p) => {
    // A striped boom out to an armor plate held square to it (its edge standing proud of its face), rivets along the boom.
    p.rect(pivotX, c - 2, w - pivotX - 3, 4, OUT, T.boom - 0.3);
    p.rect(pivotX, c - 1, w - pivotX - 4, 2, PAL.warn, T.boomTop);
    for (let x = pivotX + 3; x < w - 5; x += 4) p.rect(x, c - 1, 2, 2, OUT, T.boomTop);
    p.rect(w - 4, 0, 4, h, OUT, T.plateEdge);
    p.rect(w - 3, 1, 2, h - 2, PAL.steelMid, (x) => (x === w - 2 ? T.plateRidge : T.plate));
    for (let y = 3; y < h - 2; y += 5) p.mark(w - 3, y, PAL.steelDark);
    p.disc(pivotX, c, 3.5, OUT, T.hub - 0.4);
    p.disc(pivotX, c, 2.5, PAL.enemy, domed(pivotX, c, 2.5, T.hub, T.hubTop));
  });
}

function laserEmitter(): LitPicture {
  const { w, h, pivotX } = TRAIN_ART.laserEmitter;
  const T = H.trainTurrets;
  const m = Math.floor(h / 2);
  return paint(w, h, (p) => {
    // A squat housing forward of a domed drum (no barrel), three cooling fins across it standing out
    // past its sides, and the lens cap at its tip: a ring of plate round a glass glowing magenta.
    p.rect(pivotX, 2, w - pivotX - 2, h - 4, OUT, T.laserFoot);
    p.rect(pivotX, 3, w - pivotX - 3, h - 6, PAL.enemy, T.laserHousing);
    for (const x of [pivotX + 5, pivotX + 7, pivotX + 9]) {
      p.rect(x, 0, 1, h, OUT, T.laserFin - 0.3);
      p.rect(x, 1, 1, h - 2, PAL.steelMid, T.laserFin);
    }
    p.rect(w - 3, 1, 3, h - 2, OUT, T.laserRing);
    p.rect(w - 2, 2, 1, h - 4, PAL.enemyDark, T.laserRing);
    p.rect(w - 1, 3, 1, h - 6, LASER_LIGHT, T.laserLens);
    p.mark(w - 1, m, LASER_HOT);
    p.disc(pivotX, h / 2, 4.5, OUT, T.laserDrumFoot - 0.3);
    p.disc(pivotX, h / 2, 3.5, PAL.enemy, domed(pivotX, h / 2, 3.5, T.laserDrumFoot, T.laserDrum));
    p.mark(pivotX, m, LASER_LIGHT);
  });
}

function flamer(): LitPicture {
  const { w, h, pivotX } = TRAIN_ART.flamer;
  const T = H.trainTurrets;
  const c = Math.floor(h / 2);
  return paint(w, h, (p) => {
    // A squat cupola with a fuel tank behind it and a stubby nozzle, its pilot light burning.
    p.rect(pivotX, c - 1, w - pivotX, 3, OUT, T.nozzle - 0.3);
    p.rect(pivotX, c, w - pivotX - 1, 1, PAL.steelMid, T.nozzle);
    p.px(w - 1, c, PAL.torchHot, T.nozzle);
    p.rect(0, 0, 6, h, OUT, T.flamerEdge);
    p.rect(1, 1, 4, h - 2, PAL.warn, T.flamer);
    p.px(2, c, OUT, T.flamer);
  });
}

// ── The nest and the mine ────────────────────────────────────────────────────────────────────

function nest(): LitPicture {
  const n = TRAIN_ART.nest;
  const N = H.trainNest;
  return paint(n, n, (p) => {
    // A ring of bags, open in the middle where the squad is drawn; it stands on nothing (the roof it is on is said by the view).
    p.rect(0, 0, n, n, OUT, N.rim);
    p.rect(1, 1, n - 2, n - 2, PAL.sandDark, N.gap);
    for (let i = 1; i < n - 2; i += 3) {
      for (const j of [1, n - 3]) {
        p.rect(i, j, 2, 2, PAL.sand, N.bag);
        p.rect(j, i, 2, 2, PAL.sand, N.bag);
      }
    }
    p.rect(3, 3, n - 6, n - 6, PAL.concreteDark, N.floor);
  });
}

function flungMine(): LitPicture {
  const M = H.flungMine;
  return paint(5, 5, (p) => {
    p.disc(2.5, 2.5, 2.5, OUT, M.rim);
    p.disc(2.5, 2.5, 1.6, PAL.mineBody, domed(2.5, 2.5, 1.6, M.rim, M.dome));
    p.mark(2, 2, PAL.bad);
  });
}

export function trainPictures(): Entry[] {
  const cars: [string, (dead: boolean) => LitPicture][] = [
    ['train_engine', engine],
    ['train_boxcar', boxcar],
    ['train_gun', gunCar],
    ['train_twin', twinGunCar],
    ['train_auto', autocannonCar],
    ['train_howitzer', howitzerCar],
    ['train_rockets', rocketCar],
    ['train_missile', missileCar],
    ['train_laser', laserCar],
    ['train_troop', troopCar],
    ['train_mines', mineCar],
    ['train_ammo', ammoCar],
    ['train_shield', shieldCar],
    ['train_ambush', ambushCar],
    ['train_caboose', caboose],
    ['train_railgun', railwayGun],
  ];
  return [
    ...cars.flatMap(([key, draw]): Entry[] => [[key, draw(false)], [`${key}_hulk`, draw(true)]]),
    ['train_gun_turret', gunTurret()],
    ['train_rack', rack()],
    ['train_biggun', bigGun()],
    ['train_auto_mount', autoMount()],
    ['train_rocket_rack', rocketRack()],
    ['train_shield_arm', shieldArm()],
    ['train_laser_emitter', laserEmitter()],
    ['rider_nest', nest()],
    ['train_flamer', flamer()],
    ['flung_mine', flungMine()],
  ];
}

export const FAMILY: LitFamily = {
  id: 'trains',
  title: 'The armored trains',
  pictures: trainPictures,
  pending: [],
  exempt: {},
};
