import { APC_ART, BOMB_TRUCK, ENEMY_ART, GEN_BARS, GUN_TRUCK, HAUL, HEDGEHOG, hedgehogDeck, hedgehogEdge, hedgehogRim, HOVER, HT, LASER_LIGHT, LAYER, ML, MOBILE_POST, PD_MOUNT, RADAR, SCORCHER, SIEGE, WALKER } from '../oldPictures/placeholder';
import { PAL } from '../palette';
import { HEIGHTS } from './heights';
import { dome, inset, paint, type LitPainter, type LitPicture, type Z } from './picture';
import type { Entry, LitFamily } from './family';

/**
 * The enemy's vehicles as lit pictures (SPEC §11.5): the heavy tank, the APC (ramp up and down), the
 * missile launcher, the mobile radar and its dish, the scrambler and its mast's crossed bars, the
 * siege tank's hull, turret, and rear gun, the twin's turret and the barrage tank's pod, the mobile command post, the hauler, the mine layer, the
 * gun truck, the hovercraft, the bomb truck, the spider walker (body, both steps, turret), the
 * Hedgehog and its two mounts, the Scorcher and its projector, the two point-defense mounts, the
 * bars any unit above Gen 1 carries beside it (SPEC §8.2a), and every wreck. Each but the scrambler's
 * (which had no old picture) keeps the old art's shape, size, and pivot (render/lit/index.ts says
 * what that was), drawn in the same order, so every pixel the old picture painted is painted
 * and no other; each material is one colour (the old lit edges, shaded rows, and lit glacis plates
 * are the hull's own red, and their shape is in the heights); the outline, panel seams, grilles,
 * stowage, hazard stripes, windscreens, and lamps stay in the colours. A wreck is its body drawn
 * again burnt (ash, its tracks and floors holes, its embers) and slumped (`HEIGHTS.vehicleWreck`).
 * The spider walker's carapace is held up on its legs with open air under it; nothing else here has
 * any (no gun barrel: the user's call).
 */

const OUT = PAL.outline;

/** A living vehicle's colours, and a wreck's. */
const LIVE = { main: PAL.enemy, dark: PAL.enemyDark, tread: PAL.enemyTread, link: PAL.treadLink, glass: PAL.steelGlint, floor: PAL.enemyDark, cargo: PAL.concrete, cargoRim: PAL.concreteDark };
const DEAD = { main: PAL.ash, dark: PAL.hole, tread: PAL.hole, link: PAL.ash, glass: PAL.hole, floor: PAL.hole, cargo: PAL.hole, cargoRim: PAL.ash };
type Tones = Record<keyof typeof LIVE, string>;

/** A wreck's heights are its body's, slumped. */
const ruin = (dead: boolean) => (dead ? HEIGHTS.vehicleWreck.ruin : 1);

/** Heights scaled by `k` (a wreck's slump). */
const at = (z: Z, k: number): Z => (typeof z === 'number' ? z * k : (x: number, y: number) => z(x, y) * k);

/** A painter that lays every height `k` times as high (a wreck's slump), so one drawing serves the body and its wreck (a train car and its hulk too: render/lit/trains.ts). */
export function slumped(p: LitPainter, k: number) {
  return {
    rect: (x: number, y: number, w: number, h: number, c: string, z: Z) => p.rect(x, y, w, h, c, at(z, k)),
    px: (x: number, y: number, c: string, z: Z) => p.px(x, y, c, at(z, k)),
    disc: (cx: number, cy: number, r: number, c: string, z: Z) => p.disc(cx, cy, r, c, at(z, k)),
  };
}
export type Brush = ReturnType<typeof slumped>;

/** A run of track `rows` deep along a side: the outline round it at `z - 0.4`, the tread inside at `z`, links on its outer row (and its inner, if `both`) a little proud. */
function track(b: Brush, x0: number, y0: number, len: number, rows: number, c: Tones, z: number, links: number[]): void {
  b.rect(x0, y0, len, rows, OUT, z - 0.4);
  b.rect(x0 + 1, y0 + 1, len - 2, rows - 2, c.tread, z);
  for (const y of links) for (let x = x0 + 1; x < x0 + len - 1; x += 2) b.px(x, y, c.link, z + 0.2);
}

/** A flat deck falling `camber` to either side of row `mid` over `half` rows, and from `top` to `nose` over the columns from `x0` to `x1` (a sloped front plate). */
const deck = (top: number, camber: number, mid: number, half: number, x0 = Infinity, x1 = Infinity, nose = top) => (x: number, y: number) =>
  (x >= x0 ? top + ((nose - top) * (x - x0 + 1)) / (x1 - x0 + 1) : top) - (camber * Math.abs(y + 0.5 - mid)) / half;

/** A domed round turret's height at (x, y): `foot` at its rim `r` from (cx, cy), `top` over its middle. */
export const domed = (cx: number, cy: number, r: number, foot: number, top: number) => (x: number, y: number) => foot + (top - foot) * dome(1 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r);

/** Embers on a wreck. */
function embers(p: LitPainter, where: readonly (readonly [number, number])[]): void {
  for (const [x, y] of where) p.mark(x, y, PAL.ember);
}

// ── The heavy tank ───────────────────────────────────────────────────────────────────────────

function heavyBody(dead: boolean): LitPicture {
  const { w, h } = HT.body;
  const T = HEIGHTS.heavyTank;
  const c = dead ? DEAD : LIVE;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    track(b, 0, 0, w, 4, c, T.track, [1]);
    track(b, 0, h - 4, w, 4, c, T.track, [h - 2]);
    // Side skirts over the tracks' inner edge.
    b.rect(3, 3, w - 6, 1, c.dark, T.skirt);
    b.rect(3, h - 4, w - 6, 1, c.dark, T.skirt);
    // The hull, its front plate sloping down to the nose, the engine deck's grille let in at the back with two slots.
    const z = deck(T.hull, T.camber, h / 2, h / 2 - 4, w - 4, w - 1, T.glacis);
    b.rect(1, 4, w - 2, h - 8, OUT, (x, y) => z(x, y) - 0.3);
    b.rect(2, 4, w - 5, h - 8, c.main, z);
    b.rect(w - 4, 5, 3, h - 10, c.main, z);
    b.rect(2, 5, 3, h - 10, c.dark, (x, y) => z(x, y) - T.grille);
    b.px(3, 6, OUT, T.hull - T.grille - 0.2);
    b.px(3, 7, OUT, T.hull - T.grille - 0.2);
    if (dead) embers(p, [[8, 5], [13, 8], [5, 7]]);
  });
}

function heavyTurret(): LitPicture {
  const { w, h } = HT.turret;
  const T = HEIGHTS.heavyTank;
  return paint(w, h, (p) => {
    // The long gun and its muzzle brake.
    p.rect(10, 3, w - 12, 3, OUT, T.gun - 0.3);
    p.rect(10, 4, w - 13, 1, PAL.enemyDark, T.gun);
    p.rect(w - 3, 2, 3, 5, OUT, T.brake);
    p.px(w - 2, 4, PAL.enemyDark, T.brake);
    // The boxy cast turret, its roof chamfered at its edge, the cupola's hatch over it.
    p.rect(1, 1, 10, 7, OUT, T.turretFoot);
    const roof = inset(w, h, (x, y) => x >= 2 && x < 10 && y >= 2 && y < 7);
    p.rect(2, 2, 8, 5, PAL.enemy, (x, y) => T.turretFoot + (T.turretTop - T.turretFoot) * Math.min(1, (0.4 + roof[y * w + x]!) / 2));
    p.disc(HT.pivotX - 2, 4.5, 1.4, PAL.enemyDark, T.hatch);
  });
}

// ── The APC ──────────────────────────────────────────────────────────────────────────────────

function apcBody(dead: boolean, open: boolean): LitPicture {
  const { w, h } = APC_ART.body;
  const { x0, hull: len } = APC_ART;
  const T = HEIGHTS.apc;
  const c = dead ? DEAD : LIVE;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    track(b, x0, 0, len, 4, c, T.track, [1]);
    track(b, x0, h - 4, len, 4, c, T.track, [h - 2]);
    // The box: a high flat deck, its nose plate sloping down to the front, a vision block in it, grab rails along the deck.
    const z = deck(T.deck, 0, h / 2, 1, x0 + len - 4, x0 + len - 1, T.nose);
    b.rect(x0, 3, len, h - 6, OUT, (x, y) => z(x, y) - 0.3);
    b.rect(x0 + 1, 4, len - 2, h - 8, c.main, z);
    b.px(x0 + len - 3, 6, OUT, z(x0 + len - 3, 6) - 0.2);
    for (let x = x0 + 4; x < x0 + 12; x += 2) {
      b.px(x, 5, c.dark, T.rail);
      b.px(x, h - 6, c.dark, T.rail);
    }
    if (open) {
      // The ramp let down behind it, from its hinge at the back to the ground, ribbed; the troop bay's floor seen through the open back.
      const ramp = (x: number) => T.ramp + ((T.hinge - T.ramp) * x) / x0;
      b.rect(0, 4, x0 + 1, h - 8, OUT, ramp);
      b.rect(0, 5, x0, h - 10, PAL.steelMid, ramp);
      for (let y = 5; y < h - 5; y += 2) p.mark(1, y, PAL.steelDark);
      b.rect(x0 + 1, 5, 3, h - 10, PAL.hole, T.bay);
    } else {
      // The rear door shut: a plate sloping back from the deck, its hinge.
      b.rect(x0 + 1, 5, 2, h - 10, c.dark, (x) => T.door + ((T.deck - T.door) * (x - x0)) / 3);
      p.mark(x0 + 1, Math.floor(h / 2), OUT);
    }
    if (dead) embers(p, [[x0 + 6, 6], [x0 + 12, 8], [x0 + 3, 7]]);
  });
}

function apcTurret(): LitPicture {
  const { w, h } = APC_ART.turret;
  const T = HEIGHTS.apc;
  return paint(w, h, (p) => {
    // A thin autocannon off a small round turret.
    p.rect(4, 2, w - 4, 2, OUT, T.gun - 0.3);
    p.rect(5, 2, w - 6, 1, PAL.enemyDark, T.gun);
    p.disc(APC_ART.pivotX, 3, 2.8, OUT, T.turretFoot);
    p.disc(APC_ART.pivotX, 3, 2, PAL.enemy, domed(APC_ART.pivotX, 3, 2.8, T.turretFoot, T.turretTop));
  });
}

// ── The trucks: missile launcher and mobile radar ────────────────────────────────────────────

/** A wheeled truck's chassis, as the launcher and the radar have it: wheels at `axles`, a flatbed, the cab at the front with its windscreen. */
function truck(b: Brush, w: number, h: number, axles: readonly number[], c: Tones, T: { wheel: number; bed: number; cab: number; windscreen: number }): void {
  for (const x of axles) {
    b.rect(x, 0, 3, 2, OUT, T.wheel);
    b.rect(x, h - 2, 3, 2, OUT, T.wheel);
  }
  b.rect(0, 1, w - 4, h - 2, OUT, T.bed - 0.3);
  b.rect(1, 2, w - 6, h - 4, c.floor, T.bed);
  // The cab: its roof, the windscreen sloping down to its front.
  b.rect(w - 5, 1, 5, h - 2, OUT, (x) => (x === w - 1 ? T.windscreen - 0.3 : T.cab - 0.3));
  b.rect(w - 4, 2, 3, h - 4, c.main, T.cab);
  b.rect(w - 2, 3, 1, h - 6, c.glass, T.windscreen);
}

function launcherBody(dead: boolean): LitPicture {
  const { w, h } = ML.body;
  return paint(w, h, (p) => {
    truck(slumped(p, ruin(dead)), w, h, [2, 7, 13], dead ? DEAD : LIVE, HEIGHTS.missileLauncher);
    if (dead) embers(p, [[5, 4], [10, 5]]);
  });
}

function launcherBox(): LitPicture {
  const { w, h } = ML.turret;
  const T = HEIGHTS.missileLauncher;
  return paint(w, h, (p) => {
    // A box of four tubes, open end forward: the missiles' warheads in their mouths.
    p.rect(0, 0, w, h, OUT, T.boxEdge);
    p.rect(1, 1, w - 2, h - 2, PAL.enemy, T.box);
    for (const y of [1, 4]) {
      p.rect(w - 3, y, 2, 2, PAL.hole, T.mouth);
      p.px(w - 3, y, PAL.amberHot, T.mouth);
    }
  });
}

function radarBody(dead: boolean): LitPicture {
  const { w, h } = RADAR.body;
  const T = HEIGHTS.mobileRadar;
  const mid = h / 2;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    truck(b, w, h, [2, 12], dead ? DEAD : LIVE, T);
    // The ring the dish's mast stands in, amidships.
    b.disc(w / 2, mid, 2.2, OUT, T.ring);
    b.disc(w / 2, mid, 1.4, dead ? PAL.ash : PAL.steelDark, T.ring);
    if (dead) {
      embers(p, [[4, 4], [11, 5]]);
      return;
    }
    // The jammer: a radome at the tail, a whip aerial beside it.
    p.disc(3, mid, 1.8, OUT, T.radome - 0.4);
    p.disc(3, mid, 1.1, PAL.concreteDark, domed(3, mid, 1.8, T.radome - 0.4, T.radome));
    p.px(5, 2, OUT, T.bed + 0.4);
    p.px(5, 1, PAL.steelHi, T.aerial);
  });
}

/** The dish from above: a pale reflector curving round toward +x, its back the outline, a feed arm out to a red horn at its focus. It stands on its mast, highest across its middle. */
function radarDish(): LitPicture {
  const { w, h } = RADAR.dish;
  const T = HEIGHTS.mobileRadar;
  const mid = Math.floor(h / 2);
  return paint(w, h, (p) => {
    for (let y = 0; y < h; y++) {
      const r = (y - mid) / mid;
      const x = Math.round(2.4 * r * r);
      const z = T.hub + T.dish * Math.sqrt(Math.max(0, 1 - r * r));
      p.px(x, y, OUT, z - 0.3);
      p.px(x + 1, y, PAL.steelHi, z);
      p.px(x + 2, y, Math.abs(r) < 0.9 ? PAL.steelHi : OUT, z);
    }
    p.rect(3, mid, w - 4, 1, PAL.steelMid, T.hub);
    p.px(w - 1, mid, PAL.lamp, T.horn);
  });
}

// ── The scrambler ────────────────────────────────────────────────────────────────────────────

/**
 * The scrambler's truck (SPEC §7.15), drawn only here (it never had an old picture: the light pilot
 * makes its textures, render/light/pilot.ts `unmade`): the radar's chassis at the radar's size, but no
 * dish and no gun; the emitter's cabinet, dark steel with its louvres, across the bed behind the mast,
 * and the mast's foot amidships, where its crossed bars stand (`scramblerMast`, its turret).
 */
function scramblerBody(dead: boolean): LitPicture {
  const { w, h } = RADAR.body;
  const T = HEIGHTS.scrambler;
  const mid = h / 2;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    truck(b, w, h, [2, 12], dead ? DEAD : LIVE, T);
    b.rect(1, 2, 4, h - 4, OUT, T.cabinet - 0.3);
    b.rect(2, 3, 2, h - 6, dead ? PAL.ash : PAL.steelDark, T.cabinet);
    b.disc(w / 2, mid, 1.6, OUT, T.foot);
    if (dead) {
      embers(p, [[3, 4], [11, 5]]);
      return;
    }
    p.px(w / 2 - 1, mid - 1, PAL.steelMid, T.foot);
    for (let y = 3; y < h - 3; y += 2) p.mark(2, y, PAL.steelMid);
  });
}

/** The mast's head from above (`ENEMY_ART.scrambler.turret`, square, turned about its middle): two bars crossed at a hub, a magenta lamp at each of the four tips (lit marks: the light falls on them as on the bar). */
function scramblerMast(): LitPicture {
  const { w } = ENEMY_ART.scrambler.turret!;
  const c = (w - 1) / 2;
  const T = HEIGHTS.scrambler;
  return paint(w, w, (p) => {
    p.rect(0, c, w, 1, PAL.steelMid, T.bars);
    p.rect(c, 0, 1, w, PAL.steelMid, T.bars);
    p.rect(c - 1, c - 1, 3, 3, OUT, T.hub - 0.3);
    p.px(c, c, PAL.steelHi, T.hub);
    for (const [x, y] of [[0, c], [w - 1, c], [c, 0], [c, w - 1]] as const) p.mark(x, y, PAL.scrambler);
  });
}

// ── The siege tank, its twin, and the barrage tank ───────────────────────────────────────────

function siegeBody(dead: boolean): LitPicture {
  const { w, h } = SIEGE.body;
  const T = HEIGHTS.siegeTank;
  const c = dead ? DEAD : LIVE;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    // Doubled tracks: two runs a side, the gap between them.
    for (const y0 of [0, h - 6]) {
      track(b, 0, y0, w, 6, c, T.track, [y0 + 1, y0 + 4]);
      b.rect(1, y0 + 3, w - 2, 1, OUT, T.track - 0.3);
    }
    // The hull: slab sides, the glacis sloping down to the nose behind its seam, the engine deck at the back with its grilles.
    const z = deck(T.hull, T.camber, h / 2, h / 2 - 6, w - 6, w - 2, T.glacis);
    b.rect(1, 5, w - 2, h - 10, OUT, (x, y) => z(x, y) - 0.3);
    b.rect(2, 6, w - 4, h - 12, c.main, z);
    b.rect(w - 6, 6, 1, h - 12, OUT, (x, y) => z(x, y) - 0.3);
    b.rect(2, 7, 7, h - 14, c.dark, T.deck);
    for (let y = 8; y < h - 8; y += 2) b.rect(3, y, 5, 1, OUT, T.deck - T.grille);
    if (dead) embers(p, [[8, 9], [15, 13], [22, 10], [12, 15]]);
  });
}

/** A barrel `rows` thick along +x from `x0` to `x1` (exclusive) at row `y`: its outline rows a little under its crown, its core rounded across. */
function barrel(p: LitPainter, x0: number, x1: number, y: number, rows: number, z: number): void {
  p.rect(x0, y, x1 - x0, rows, OUT, z - 0.6);
  const mid = y + rows / 2;
  p.rect(x0, y + 1, x1 - x0 - 1, rows - 2, PAL.enemy, (_x, j) => z - (0.6 * Math.abs(j + 0.5 - mid)) / (rows / 2 - 1));
}

function siegeTurret(): LitPicture {
  const { w, h } = SIEGE.turret;
  const T = HEIGHTS.siegeTank;
  return paint(w, h, (p) => {
    // A huge thick barrel, a fume extractor round it and a muzzle brake at its end.
    barrel(p, 15, w - 2, 4, 5, T.barrel);
    p.rect(21, 3, 4, 7, OUT, T.extractor - 0.3);
    p.rect(22, 4, 2, 5, PAL.enemyDark, T.extractor);
    p.rect(w - 4, 2, 4, 9, OUT, T.brake - 0.3);
    p.rect(w - 3, 3, 2, 7, PAL.enemyDark, T.brake);
    // The wide cast turret, chamfered at its edge, the mantlet sloping down at its front, two hatches.
    p.rect(1, 0, 16, h, OUT, T.turretFoot);
    const roof = inset(w, h, (x, y) => x >= 2 && x < 16 && y >= 1 && y < h - 1);
    const z = (x: number, y: number) => (x >= 13 ? T.mantlet : T.turretFoot + (T.turretTop - T.turretFoot) * Math.min(1, (0.4 + roof[y * w + x]!) / 2));
    p.rect(2, 1, 14, h - 2, PAL.enemy, z);
    p.disc(SIEGE.pivotX - 4, 4, 1.6, PAL.enemyDark, T.hatch);
    p.disc(SIEGE.pivotX - 4, h - 4, 1.6, PAL.enemyDark, T.hatch);
  });
}

function siegeAux(): LitPicture {
  const { w, h, pivotX } = SIEGE.aux;
  const T = HEIGHTS.siegeTank;
  return paint(w, h, (p) => {
    // Twin autocannon barrels off a small round turret on the engine deck.
    p.rect(5, 1, w - 5, 2, OUT, T.auxGun);
    p.rect(5, 4, w - 5, 2, OUT, T.auxGun);
    p.disc(pivotX, 3.5, 3.4, OUT, T.auxFoot);
    p.disc(pivotX, 3.5, 2.6, PAL.enemy, domed(pivotX, 3.5, 3.4, T.auxFoot, T.auxTop));
  });
}

function twinTurret(): LitPicture {
  const { w, h } = SIEGE.twin;
  const T = HEIGHTS.siegeTank;
  return paint(w, h, (p) => {
    for (const [y, out] of [[h / 2 - 5, -1], [h / 2 + 1, 1]] as const) {
      // A barrel four rows thick, its fume extractor and brake bulging outward only, so the gap between the two stays open.
      const bulge = out < 0 ? y - 1 : y;
      barrel(p, 17, w - 2, y, 4, T.barrel);
      p.rect(21, bulge, 4, 5, OUT, T.extractor - 0.3);
      p.rect(22, bulge + 1, 2, 3, PAL.enemyDark, T.extractor);
      p.rect(w - 4, bulge, 4, 5, OUT, T.brake - 0.3);
      p.rect(w - 3, bulge + 1, 2, 3, PAL.enemyDark, T.brake);
    }
    // A broad turret with its front corners cut, the bustle at its back, a full-width mantlet behind its seam, the cupola and a hatch.
    p.rect(0, 0, 18, h, OUT, T.turretFoot);
    const roof = inset(w, h, (x, y) => x >= 1 && x < 17 && y >= 1 && y < h - 1);
    p.rect(1, 1, 16, h - 2, PAL.enemy, (x, y) => (x >= 15 ? T.mantlet : T.turretFoot + (T.turretTop - T.turretFoot) * Math.min(1, (0.4 + roof[y * w + x]!) / 2)));
    p.rect(1, 2, 3, h - 4, PAL.enemyDark, T.bustle);
    p.rect(14, 2, 1, h - 4, OUT, T.mantlet - 0.3);
    p.clear(17, 0);
    p.clear(17, h - 1);
    p.disc(8, 4.5, 2.2, OUT, T.hatch);
    p.disc(8, 4.5, 1.4, PAL.enemyDark, T.hatch + 0.2);
    p.disc(8, h - 4, 1.4, PAL.enemyDark, T.hatch);
  });
}

/** The barrage tank's pod: a long armored box of six tubes on a cradle, raised toward its launch face, the tubes ribbed along its top and their warheads in their mouths. */
function siegePod(): LitPicture {
  const { w, h } = SIEGE.pod;
  const T = HEIGHTS.siegeTank;
  const box = (x: number) => T.podBack + (T.podFront - T.podBack) * Math.min(1, Math.max(0, x - 4) / (w - 11));
  return paint(w, h, (p) => {
    p.rect(0, 2, 6, h - 4, OUT, T.cradle - 0.3);
    p.rect(1, 3, 4, h - 6, PAL.enemyDark, T.cradle);
    p.rect(3, 0, w - 3, h, OUT, (x) => box(x) - 0.4);
    p.rect(4, 1, w - 5, h - 2, PAL.enemy, box);
    // Each tube's rib, and the seam between it and the next.
    for (const y of [2, 5, 8]) {
      p.rect(5, y, w - 11, 1, PAL.enemy, (x) => box(x) + T.rib);
      p.rect(5, y + 2, w - 11, 1, PAL.enemyDark, (x) => box(x) - T.rib);
    }
    // The launch face: six open tubes.
    p.rect(w - 7, 1, 1, h - 2, OUT, T.face - 0.2);
    p.rect(w - 6, 1, 5, h - 2, PAL.enemyDark, T.face);
    for (const y of [2, 5, 8]) {
      for (const x of [w - 6, w - 3]) {
        p.rect(x, y, 2, 2, PAL.hole, T.mouth);
        p.px(x, y, PAL.amberHot, T.mouth);
      }
    }
  });
}

// ── The mobile command post ──────────────────────────────────────────────────────────────────

function mobilePost(dead: boolean): LitPicture {
  const { w, h } = MOBILE_POST.body;
  const T = HEIGHTS.mobilePost;
  const c = dead ? DEAD : LIVE;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    for (const y0 of [0, h - 5]) track(b, 0, y0, w, 5, c, T.track, [y0 + 1, y0 + 3]);
    // The hull: the glacis forward behind its seam, the engine deck and its grilles aft.
    const z = deck(T.hull, T.camber, h / 2, h / 2 - 5, w - 5, w - 2, T.glacis);
    b.rect(1, 4, w - 2, h - 8, OUT, (x, y) => z(x, y) - 0.3);
    b.rect(2, 5, w - 4, h - 10, c.main, z);
    b.rect(w - 5, 5, 1, h - 10, OUT, (x, y) => z(x, y) - 0.3);
    b.rect(2, 6, 5, h - 12, c.dark, T.deck);
    for (let y = 7; y < h - 7; y += 2) b.rect(3, y, 3, 1, OUT, T.deck - T.grille);
    // The blockhouse on the deck: its outer edge, the parapet, the roof inside it.
    b.rect(8, 5, 15, h - 10, OUT, T.edge);
    b.rect(9, 6, 13, h - 12, dead ? PAL.ash : PAL.concreteDark, T.parapet);
    b.rect(10, 7, 11, h - 14, dead ? PAL.hole : PAL.concrete, T.roof);
    if (dead) {
      embers(p, [[12, 9], [17, 12], [5, 10], [24, 8]]);
      return;
    }
    // The dish toward the way it faces, dished in its middle, the feed at its focus; two masts with red lamps.
    p.disc(17, h / 2, 3, OUT, T.dishRim - 0.3);
    p.disc(17, h / 2, 2, PAL.steelMid, (x, y) => T.dish + (T.dishRim - T.dish) * Math.min(1, Math.hypot(x + 0.5 - 17, y + 0.5 - h / 2) / 2));
    p.px(18, h / 2, OUT, T.feed);
    for (const [x, y] of [[11, 8], [11, h - 9]] as const) {
      p.rect(x - 1, y - 1, 3, 3, OUT, T.mast - 0.4);
      p.px(x, y, PAL.lamp, T.mast);
    }
  });
}

// ── The convoy: hauler, mine layer, gun truck, bomb truck, hovercraft ────────────────────────

function haulerBody(dead: boolean): LitPicture {
  const { w, h } = HAUL.body;
  const T = HEIGHTS.hauler;
  const c = dead ? DEAD : LIVE;
  const mid = h / 2;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    track(b, 0, 0, w, 3, c, T.track, [1]);
    track(b, 0, h - 3, w, 3, c, T.track, [h - 2]);
    b.rect(1, 3, w - 2, h - 6, OUT, T.rim - 0.3);
    // The cargo box: its rim, its roof, the corrugations standing proud across it.
    b.rect(2, 3, w - 9, h - 6, c.cargoRim, T.rim);
    b.rect(3, 4, w - 11, h - 8, c.cargo, T.box);
    for (let x = 4; x < w - 9; x += 4) b.rect(x, 4, 1, h - 8, c.cargoRim, T.rib);
    // The armored cab and its windscreen, the gap behind it, hazard stripes on the tail.
    b.rect(w - 7, 3, 6, h - 6, c.main, T.cab);
    b.rect(w - 2, 5, 1, h - 10, c.glass, T.windscreen);
    for (let y = 3; y < h - 3; y += 2) p.mark(1, y, dead ? PAL.ash : PAL.amber);
    b.rect(w - 8, 3, 1, h - 6, c.dark, T.gap);
    if (dead) {
      embers(p, [[8, 6], [14, 8]]);
      return;
    }
    // The jammer on the box (`EnemyDef.ecm`): a radome, its lamp, and a whip aerial beside it.
    p.disc(4.5, mid, 2.4, OUT, T.radome - 0.5);
    p.disc(4.5, mid, 1.6, PAL.concreteDark, domed(4.5, mid, 2.4, T.radome - 0.5, T.radome));
    p.mark(4, mid - 1, PAL.lamp);
    p.px(7, 4, OUT, T.box + 0.3);
    p.px(7, 3, PAL.steelHi, T.aerial);
  });
}

function layerBody(dead: boolean): LitPicture {
  const { w, h } = LAYER.body;
  const T = HEIGHTS.mineLayer;
  const c = dead ? DEAD : LIVE;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    track(b, 0, 0, w, 3, c, T.track, []);
    track(b, 0, h - 3, w, 3, c, T.track, []);
    b.rect(1, 3, w - 2, h - 6, OUT, T.hull - 0.3);
    b.rect(2, 3, w - 4, h - 6, c.main, T.hull);
    // The drum of mines on the deck, its lamp, and the chute out of the back.
    b.disc(6, h / 2, 2.5, c.dark, domed(6, h / 2, 2.5, T.hull, T.drum));
    p.mark(6, Math.floor(h / 2), dead ? PAL.ash : PAL.amber);
    b.rect(0, 5, 2, 2, OUT, T.chute);
    if (dead) embers(p, [[10, 5]]);
  });
}

function hoverBody(dead: boolean): LitPicture {
  const { w, h } = HOVER.body;
  const T = HEIGHTS.hovercraft;
  const c = dead ? DEAD : LIVE;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    // The rubber skirt round it, the deck on it, sloping down at the bow; the stern fans' housings, their hubs let in.
    b.rect(1, 0, w - 3, h, OUT, T.skirt - 0.3);
    b.rect(0, 1, w - 1, h - 2, OUT, T.skirt - 0.3);
    b.rect(1, 1, w - 3, h - 2, c.tread, T.skirt);
    const z = deck(T.deck, 0, h / 2, 1, w - 4, w - 3, T.bow);
    b.rect(3, 2, w - 6, h - 4, c.main, z);
    b.rect(w - 4, 3, 2, h - 6, c.main, z);
    for (const y of [2, h - 5]) {
      b.rect(1, y, 3, 3, OUT, T.fan);
      b.px(2, y + 1, dead ? PAL.ash : PAL.steelMid, T.hub);
    }
    if (dead) embers(p, [[7, 5]]);
  });
}

function hoverTurret(): LitPicture {
  const { w } = HOVER.turret;
  const T = HEIGHTS.hovercraft;
  return paint(w, HOVER.turret.h, (p) => {
    p.rect(4, 2, w - 4, 1, OUT, T.gun);
    p.disc(HOVER.pivotX, 2.5, 2.4, OUT, T.turretFoot);
    p.disc(HOVER.pivotX, 2.5, 1.6, PAL.enemy, domed(HOVER.pivotX, 2.5, 2.4, T.turretFoot, T.turretTop));
  });
}

function bombTruckBody(dead: boolean): LitPicture {
  const { w, h } = BOMB_TRUCK.body;
  const T = HEIGHTS.bombTruck;
  const c = dead ? DEAD : LIVE;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    for (const x of [2, 7, w - 4]) {
      b.rect(x, 0, 3, 2, OUT, T.wheel);
      b.rect(x, h - 2, 3, 2, OUT, T.wheel);
    }
    b.rect(0, 1, w, h - 2, OUT, (x) => (x >= w - 5 ? T.cab - 0.3 : T.bed - 0.3));
    b.rect(1, 2, w - 6, h - 4, dead ? PAL.ash : PAL.enemyDark, T.bed);
    b.rect(w - 5, 2, 4, h - 4, c.main, T.cab);
    b.rect(w - 2, 3, 1, h - 6, c.glass, T.windscreen);
    if (dead) {
      b.rect(3, 3, 6, h - 6, PAL.hole, T.bed - 0.6);
      embers(p, [[5, 4], [8, 6]]);
      return;
    }
    // The bomb: a dark drum lying along the bed, round across, two hazard bands, a fuse box on top.
    const drum = (_x: number, y: number) => T.bed + (T.drum - T.bed) * Math.sqrt(Math.max(0, 1 - ((y + 0.5 - h / 2) / 2.2) ** 2));
    p.rect(2, 3, w - 8, h - 6, OUT, (x, y) => drum(x, y) - 0.3);
    p.rect(3, 3, w - 10, h - 6, PAL.steelDark, drum);
    for (const x of [4, 8]) {
      p.markRect(x, 3, 1, h - 6, PAL.amber);
      p.mark(x, 4 + ((x / 4) % 2), OUT);
    }
    p.px(6, Math.floor(h / 2), PAL.enemy, T.fuse);
  });
}

function gunTruckBody(dead: boolean): LitPicture {
  const { w, h } = GUN_TRUCK.body;
  const T = HEIGHTS.gunTruck;
  const c = dead ? DEAD : LIVE;
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    for (const x of [1, w - 4]) {
      b.rect(x, 0, 3, 1, OUT, T.wheel);
      b.rect(x, h - 1, 3, 1, OUT, T.wheel);
    }
    // The open bed: its armored sides round its floor, a striped tailgate; the cab and windscreen; the bumper.
    b.rect(0, 1, w, h - 2, OUT, (x) => (x === w - 1 ? T.windscreen - 0.6 : T.side - 0.3));
    b.rect(1, 1, w - 5, h - 2, c.main, T.side);
    b.rect(2, 2, w - 7, h - 4, c.floor, T.floor);
    b.rect(w - 4, 1, 3, h - 2, c.main, T.cab);
    b.rect(w - 2, 2, 1, h - 4, c.glass, T.windscreen);
    p.markRect(0, 2, 1, h - 4, dead ? PAL.ash : PAL.amber);
    if (dead) embers(p, [[4, 3]]);
  });
}

function gunTruckGun(): LitPicture {
  const { w, h } = GUN_TRUCK.turret;
  const pivotX = GUN_TRUCK.pivotX;
  const T = HEIGHTS.gunTruck;
  return paint(w, h, (p) => {
    // Twin barrels on a ring mount.
    p.rect(3, 0, w - 3, 1, OUT, T.guns);
    p.rect(3, 3, w - 3, 1, OUT, T.guns);
    p.disc(pivotX, 2, 2, OUT, T.ring - 0.3);
    p.disc(pivotX, 2, 1.3, PAL.steelMid, T.ring);
  });
}

// ── The Hedgehog and the Scorcher ────────────────────────────────────────────────────────────

/** The Hedgehog: its short tracks, the low eight-sided deck (its rim bevelled, its front faces lower), the squat cupola and its hatch, the eight sockets its mounts turn in. */
function hedgehogBody(dead: boolean): LitPicture {
  const { w, h } = HEDGEHOG.body;
  const [cx, cy] = [w / 2, h / 2];
  const T = HEIGHTS.hedgehog;
  const c = dead ? DEAD : LIVE;
  const face = (x: number) => (x + 0.5 - cx > 6 ? T.glacis : T.rim);
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    for (const y0 of [0, h - 5]) track(b, 4, y0, w - 8, 5, c, T.track, [y0 + 1, y0 + 3]);
    p.shape(hedgehogDeck, c.main, at((x, y) => (hedgehogEdge(x, y) ? face(x) - 0.3 : hedgehogRim(x, y) ? face(x) : T.deck), ruin(dead)), OUT);
    b.disc(cx, cy, 4, OUT, T.cupola - 0.4);
    b.disc(cx, cy, 3, c.main, domed(cx, cy, 4, T.cupola - 0.4, T.cupola));
    b.disc(cx - 1, cy, 1.2, c.dark, T.hatch);
    for (const m of HEDGEHOG.mounts) {
      b.disc(cx + m.x, cy + m.y, 3, OUT, T.socket - 0.2);
      b.disc(cx + m.x, cy + m.y, 2, c.dark, T.socket);
    }
    if (dead) embers(p, [[7, 9], [15, 14], [10, 16], [17, 8]]);
  });
}

/** A Hedgehog's mount on its socket: a domed ring, and its twin gun's two short barrels or its autocannon's one with a muzzle brake. */
function hedgehogGun(gun: 'twin' | 'auto'): LitPicture {
  const { w, h, pivotX } = HEDGEHOG[gun];
  const T = HEIGHTS.hedgehog;
  return paint(w, h, (p) => {
    if (gun === 'twin') {
      p.rect(3, 1, w - 3, 1, OUT, T.guns);
      p.rect(3, 3, w - 3, 1, OUT, T.guns);
    } else {
      p.rect(3, 2, w - 3, 1, OUT, T.guns);
      p.rect(w - 2, 1, 2, 3, OUT, T.brake);
    }
    p.disc(pivotX, 2.5, 2.3, OUT, T.mountFoot);
    p.disc(pivotX, 2.5, 1.5, PAL.enemy, domed(pivotX, 2.5, 2.3, T.mountFoot, T.mountTop));
  });
}

/** The Scorcher: tyre tops, the open tub (its sides, the floor amidships, the bonnet forward), the windscreen, the fuel tank across its tail and its strap. */
function scorcherBody(dead: boolean): LitPicture {
  const { w, h } = SCORCHER.body;
  const T = HEIGHTS.scorcher;
  const c = dead ? DEAD : LIVE;
  const tank = (_x: number, y: number) => T.side + (T.tank - T.side) * Math.sqrt(Math.max(0, 1 - ((y + 0.5 - h / 2) / 2.2) ** 2));
  return paint(w, h, (p) => {
    const b = slumped(p, ruin(dead));
    for (const x of [1, w - 4]) {
      b.rect(x, 0, 3, 1, OUT, T.wheel);
      b.rect(x, h - 1, 3, 1, OUT, T.wheel);
    }
    b.rect(0, 1, w, h - 2, OUT, T.side - 0.3);
    b.rect(1, 1, w - 2, h - 2, c.main, (x, y) => (x >= 8 && y >= 2 && y < h - 2 ? (x === w - 2 ? T.bonnet - 0.3 : T.bonnet) : T.side));
    b.rect(3, 2, 4, h - 4, c.floor, T.floor);
    b.rect(7, 2, 1, h - 4, c.glass, T.windscreen);
    b.rect(1, 2, 2, h - 4, dead ? PAL.hole : PAL.warn, dead ? T.floor : tank);
    p.mark(2, 4, OUT);
    if (dead) embers(p, [[4, 3], [1, 4]]);
  });
}

/** The Scorcher's projector: a domed swivel, the thick nozzle off it standing clear of the windscreen, the blue pilot light at its tip. */
function scorcherGun(): LitPicture {
  const { w, h, pivotX } = SCORCHER.gun;
  const T = HEIGHTS.scorcher;
  return paint(w, h, (p) => {
    p.rect(3, 1, w - 3, 3, OUT, T.nozzle - 0.3);
    p.rect(3, 2, w - 4, 1, PAL.steelMid, T.nozzle);
    p.px(w - 1, 2, PAL.torchHot, T.nozzle);
    p.disc(pivotX, 2.5, 2.3, OUT, T.swivelFoot);
    p.disc(pivotX, 2.5, 1.5, PAL.enemy, domed(pivotX, 2.5, 2.3, T.swivelFoot, T.swivelTop));
  });
}

// ── The spider walker ────────────────────────────────────────────────────────────────────────

/**
 * The carapace held up on six jointed legs (three a side, splayed), open air under it; `step` poses
 * the legs for the walk (`WALKER.gait`), two tripods swung forward or back by 2 px. Each leg rises
 * from under the carapace's rim to its knee and comes down to its foot on the ground, a solid
 * column (a pixel holds one stretch of open air: the carapace's). A wreck is the carapace slumped
 * onto its legs, no air under it.
 */
function walkerBody(dead: boolean, step: -1 | 0 | 1 = 0): LitPicture {
  const n = WALKER.body;
  const c = n / 2;
  const T = HEIGHTS.spiderWalker;
  const k = ruin(dead);
  const r = 5;
  const carapace = (x: number, y: number) => Math.hypot(x + 0.5 - c, y + 0.5 - c) <= r;
  const top = domed(c, c, r, T.rim, T.top);
  return paint(n, n, (p) => {
    p.disc(c, c, r, OUT, at(T.rim, k));
    p.disc(c, c, 4, dead ? PAL.ash : PAL.enemy, at(top, k));
    if (!dead) p.hollow(T.under);
    const b = slumped(p, k);
    // A leg's pixel, where the carapace does not cover it.
    const leg = (x: number, y: number, w: number, h: number, color: string, z: Z) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (!carapace(i, j)) b.px(i, j, color, z);
    };
    const legTone = dead ? PAL.ash : PAL.enemyDark;
    ([[-5, 1], [0, 0], [5, 1]] as const).forEach(([dx, reach], i) => {
      for (const side of [-1, 1]) {
        const tripod = (i + (side > 0 ? 1 : 0)) % 2 === 0 ? 1 : -1;
        const swing = step * tripod * 2;
        const root = c + dx;
        const knee = root + swing;
        const foot = knee + Math.sign(dx);
        const kneeY = c + side * 6;
        const footY = c + side * (9 - reach);
        const from = c + side * 3;
        // Up from under the rim to the knee, along the knee, and down to the foot.
        leg(root, Math.min(from, kneeY), 1, Math.abs(kneeY - from) + 1, OUT, (_x, y) => T.root + ((T.knee - T.root) * Math.abs(y - from)) / Math.abs(kneeY - from));
        leg(Math.min(root, knee), kneeY, Math.abs(swing) + 1, 1, OUT, T.knee);
        leg(foot, Math.min(kneeY, footY), 1, Math.abs(footY - kneeY) + 1, legTone, (_x, y) => T.knee + ((T.foot - T.knee) * Math.abs(y - kneeY)) / Math.abs(footY - kneeY));
        leg(foot, footY, 1, 1, OUT, T.foot);
      }
    });
    if (dead) embers(p, [[c - 1, c], [c + 2, c + 1]]);
  });
}

function walkerTurret(): LitPicture {
  const { w, h } = WALKER.turret;
  const x0 = WALKER.pivotX;
  const T = HEIGHTS.spiderWalker;
  return paint(w, h, (p) => {
    // Two barrels side by side from a small domed mount.
    for (const y of [1, h - 3]) {
      p.rect(x0, y, w - x0, 2, OUT, T.guns - 0.3);
      p.rect(x0 + 1, y, w - x0 - 2, 1, PAL.steelMid, T.guns);
    }
    p.disc(x0, h / 2, 3, OUT, T.turretFoot);
    p.disc(x0, h / 2, 2, PAL.enemy, domed(x0, h / 2, 3, T.turretFoot, T.turretTop));
  });
}

// ── Point defense ────────────────────────────────────────────────────────────────────────────

/** A convoy vehicle's point-defense gun (`pd_mount`): a small ring mount, a twin barrel along +x; or the walker's laser (`pd_laser_mount`): a domed emitter, a short lens housing, its lens glowing the enemy's laser magenta. Standing on nothing: its carrier's view says how high it rides. */
function pointDefense(laser: boolean): LitPicture {
  const { w, h, pivotX } = PD_MOUNT;
  const T = HEIGHTS.pointDefense;
  const cx = pivotX + 0.5;
  const cy = h / 2;
  return paint(w, h, (p) => {
    if (laser) {
      p.rect(pivotX + 1, 1, w - pivotX - 2, 3, OUT, T.barrel - 0.3);
      p.rect(pivotX + 1, 2, w - pivotX - 3, 1, PAL.steelMid, T.barrel);
      p.disc(cx, cy, 2.4, OUT, T.ring);
      p.disc(cx, cy, 1.5, PAL.steelMid, domed(cx, cy, 2.4, T.ring, T.dome));
      p.mark(w - 2, Math.floor(cy), LASER_LIGHT);
    } else {
      p.rect(pivotX + 1, 1, w - pivotX - 1, 3, OUT, T.barrel - 0.3);
      p.rect(pivotX + 1, 2, w - pivotX - 2, 1, PAL.steelMid, T.barrel);
      p.rect(pivotX + 1, 3, w - pivotX - 2, 1, PAL.steelMid, T.barrel);
      p.disc(cx, cy, 2.4, OUT, T.ring);
      p.disc(cx, cy, 1.5, PAL.steelDark, domed(cx, cy, 2.4, T.ring, T.dome));
    }
  });
}

/** A unit's generation bars (`gen_bars_2`, `gen_bars_3`, SPEC §8.2a): one pale bar or two in a dark edge, a low plate standing on nothing (the unit's view says how high it rides). */
function genBars(gen: 2 | 3): LitPicture {
  const { w } = GEN_BARS;
  const h = GEN_BARS.h[gen];
  const T = HEIGHTS.genBars;
  return paint(w, h, (p) => {
    p.rect(0, 0, w, h, OUT, T.edge);
    for (let y = 1; y < h; y += 2) p.rect(1, y, w - 2, 1, PAL.amberHot, T.bar);
  });
}

export function vehiclePictures(): Entry[] {
  return [
    ['ht_body', heavyBody(false)],
    ['ht_wreck', heavyBody(true)],
    ['ht_turret', heavyTurret()],
    ['apc_body', apcBody(false, false)],
    ['apc_open', apcBody(false, true)],
    ['apc_wreck', apcBody(true, false)],
    ['apc_turret', apcTurret()],
    ['ml_body', launcherBody(false)],
    ['ml_wreck', launcherBody(true)],
    ['ml_turret', launcherBox()],
    ['radar_body', radarBody(false)],
    ['radar_wreck', radarBody(true)],
    ['radar_dish', radarDish()],
    ['scrambler_body', scramblerBody(false)],
    ['scrambler_wreck', scramblerBody(true)],
    ['scrambler_mast', scramblerMast()],
    ['siege_body', siegeBody(false)],
    ['siege_wreck', siegeBody(true)],
    ['siege_turret', siegeTurret()],
    ['siege_aux', siegeAux()],
    ['siege_twin_turret', twinTurret()],
    ['siege_pod', siegePod()],
    ['mpost_body', mobilePost(false)],
    ['mpost_wreck', mobilePost(true)],
    ['haul_body', haulerBody(false)],
    ['haul_wreck', haulerBody(true)],
    ['layer_body', layerBody(false)],
    ['layer_wreck', layerBody(true)],
    ['guntruck_body', gunTruckBody(false)],
    ['guntruck_wreck', gunTruckBody(true)],
    ['guntruck_turret', gunTruckGun()],
    ['hover_body', hoverBody(false)],
    ['hover_wreck', hoverBody(true)],
    ['hover_turret', hoverTurret()],
    ['bombtruck_body', bombTruckBody(false)],
    ['bombtruck_wreck', bombTruckBody(true)],
    ['walker_body', walkerBody(false)],
    ['walker_step_a', walkerBody(false, -1)],
    ['walker_step_b', walkerBody(false, 1)],
    ['walker_wreck', walkerBody(true)],
    ['walker_turret', walkerTurret()],
    ['hedgehog_body', hedgehogBody(false)],
    ['hedgehog_wreck', hedgehogBody(true)],
    ['hedgehog_twin', hedgehogGun('twin')],
    ['hedgehog_auto', hedgehogGun('auto')],
    ['scorcher_body', scorcherBody(false)],
    ['scorcher_wreck', scorcherBody(true)],
    ['scorcher_gun', scorcherGun()],
    ['pd_mount', pointDefense(false)],
    ['pd_laser_mount', pointDefense(true)],
    ['gen_bars_2', genBars(2)],
    ['gen_bars_3', genBars(3)],
  ];
}

export const FAMILY: LitFamily = {
  id: 'vehicles',
  title: 'The enemy’s vehicles',
  pictures: vehiclePictures,
  pending: [],
  exempt: {
    'boat_*':
      'the patrol boat (SPEC §W4: its hull at rest and under way, its wreck, its gun, its wake): drawn in its old picture, lit as flat, until its lit picture is made (the river’s section 6)',
    'gunboat_*':
      'the gunboat (SPEC §W4: its hull at rest and under way, its wreck, its gun, its wake): drawn in its old picture, lit as flat, until its lit picture is made (the river’s section 6)',
  },
};
