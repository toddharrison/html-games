import { BATTERY, BUNKER, EMP, HEDGE_GUN, PIT, POST, TOWER, TRAIN_ART } from '../oldPictures/placeholder';
import { PAL } from '../palette';
import { HEIGHTS } from './heights';
import { dome, inset, paint, type LitPainter, type LitPicture } from './picture';
import type { Entry, LitFamily } from './family';

/**
 * The enemy's fixed positions as lit pictures (SPEC §11.5): the gun emplacement, the howitzer pit
 * and its gun (which the train's howitzer car shares), the weapon tower, the rocket bunker, the
 * command post, the field battery, and the hedge gun. Each keeps the old art's shape, size, and
 * pivot (render/oldPictures/placeholder.ts), every material one colour (concrete, earth, the enemy's rust
 * red), the outline kept, and the shape in the heights: a wall's crown, a sunk floor, a turret
 * standing over its body. What the old art lit and shaded by hand (a concrete's bright top row and
 * dark bottom row, a disc's lit rim) is one tone here, for the light to find. A wreck is its body
 * ash and slumped to a part of its height, with its floor dark, its embers kept.
 */

const OUT = PAL.outline;
/** How high an ember lying on bare ground stands. */
const EMBER = 0.4;

/** A wreck's embers: recoloured where something lies, a low glow on the ground where nothing does (a hedge gun's, between its legs). */
function embers(p: LitPainter, at: readonly (readonly [number, number])[]): void {
  for (const [x, y] of at) {
    if (p.opaque(x, y)) p.mark(x, y, PAL.ember);
    else p.px(x, y, PAL.ember, EMBER);
  }
}

/** A rectangle's bevel: `lo` at its edge rising to `hi` `width` px in (how a pillbox's crown is round), over a `w`×`h` picture. */
function bevel(w: number, h: number, inside: (x: number, y: number) => boolean, lo: number, hi: number, width: number): (x: number, y: number) => number {
  const d = inset(w, h, inside);
  return (x, y) => lo + (hi - lo) * dome((d[y * w + x]! - 1) / width);
}

// ── The gun emplacement ──────────────────────────────────────────────────────────────────────

function empBody(dead: boolean): LitPicture {
  const n = EMP.body;
  const c = n / 2;
  const E = HEIGHTS.gunEmplacement;
  const k = dead ? E.ruin : 1;
  const radius = (x: number, y: number) => Math.hypot(x + 0.5 - c, y + 0.5 - c);
  return paint(n, n, (p) => {
    // The revetment: a ring of concrete, its crown a little inside its rim; the bay sunk inside it.
    p.disc(c, c, c, OUT, E.rim * k);
    p.disc(c, c, c - 1, dead ? PAL.ash : PAL.concrete, (x, y) => k * (E.rim + (E.wall - E.rim) * dome((c - 1 - radius(x, y)) / 1.8)));
    p.disc(c, c, c - 4, OUT, E.lip * k);
    p.disc(c, c, c - 5, dead ? PAL.hole : PAL.dirtDark, E.floor * k);
    // Thicker berm on the face (+x).
    p.rect(n - 4, 4, 3, n - 8, dead ? PAL.ash : PAL.concrete, E.berm * k);
    if (dead) embers(p, [[c - 2, c], [c + 3, c - 3]]);
  });
}

function empTurret(): LitPicture {
  const { w: tw, h: th } = EMP.turret;
  const E = HEIGHTS.gunEmplacement;
  return paint(tw, th, (p) => {
    // The gun: a barrel (its middle row its crest) out of a heavy shield, a muzzle brake at its end.
    p.rect(9, 3, tw - 10, 3, OUT, E.barrel);
    p.rect(9, 4, tw - 11, 1, PAL.enemyDark, E.crest);
    p.rect(tw - 3, 2, 3, 5, OUT, E.muzzle);
    p.rect(1, 1, 11, 7, OUT, E.shieldEdge);
    p.rect(2, 2, 9, 5, PAL.enemy, E.shield);
  });
}

// ── The howitzer pit and its gun ─────────────────────────────────────────────────────────────

function pitBody(dead: boolean): LitPicture {
  const n = PIT.body;
  const P = HEIGHTS.howitzerPit;
  const k = dead ? P.ruin : 1;
  return paint(n, n, (p) => {
    // A square parapet round a sunk floor, its crown along its middle.
    p.rect(0, 0, n, n, OUT, P.edge * k);
    p.rect(1, 1, n - 2, n - 2, dead ? PAL.ash : PAL.concrete, (x, y) => k * (Math.min(x, y, n - 1 - x, n - 1 - y) === 2 ? P.crown : P.parapet));
    p.rect(4, 4, n - 8, n - 8, OUT, P.face * k);
    p.rect(5, 5, n - 10, n - 10, dead ? PAL.hole : PAL.dirtDark, P.floor * k);
    if (dead) {
      embers(p, [[8, 12], [13, 8]]);
      return;
    }
    // Ready rounds, nose up, against the back wall.
    for (const y of [6, 9, 12, 15]) p.px(6, y, PAL.plank, P.rounds);
  });
}

function howitzerGun(): LitPicture {
  const { w: tw, h: th, pivotX } = TRAIN_ART.howitzer;
  const G = HEIGHTS.howitzerGun;
  const m = Math.floor(th / 2);
  return paint(tw, th, (p) => {
    // A short fat barrel (its bore dark at the muzzle) behind a wide gun shield, its cradle across the pivot.
    p.rect(pivotX, m - 2, tw - pivotX, 5, OUT, G.barrelEdge);
    p.rect(pivotX, m - 1, tw - pivotX - 1, 3, PAL.enemyDark, G.barrel);
    p.rect(tw - 2, m - 1, 1, 3, PAL.hole, G.bore);
    p.rect(0, 2, 8, th - 4, OUT, G.shieldEdge);
    p.rect(1, 3, 6, th - 6, PAL.enemy, G.shield);
    p.rect(7, 0, 3, th, OUT, G.shieldEdge);
    p.rect(8, 1, 1, th - 2, PAL.enemy, G.cradle);
  });
}

// ── The weapon tower ─────────────────────────────────────────────────────────────────────────

function towerBody(dead: boolean): LitPicture {
  const n = TOWER.body;
  const T = HEIGHTS.weaponTower;
  const k = dead ? T.ruin : 1;
  return paint(n, n, (p) => {
    // From above: a parapet round a roof, a leg at each corner standing up past the parapet.
    p.rect(0, 0, n, n, OUT, T.edge * k);
    p.rect(1, 1, n - 2, n - 2, dead ? PAL.ash : PAL.concrete, T.parapet * k);
    p.rect(3, 3, n - 6, n - 6, dead ? PAL.ash : PAL.concrete, T.roof * k);
    for (const [x, y] of [[1, 1], [n - 3, 1], [1, n - 3], [n - 3, n - 3]] as const) p.rect(x, y, 2, 2, dead ? PAL.hole : PAL.enemyDark, T.leg * k);
    if (dead) embers(p, [[n / 2, n / 2]]);
  });
}

function towerTurret(): LitPicture {
  const { w: tw, h: th } = TOWER.turret;
  const T = HEIGHTS.weaponTower;
  const m = 4.5;
  return paint(tw, th, (p) => {
    for (const y of [2, 5]) p.rect(6, y, tw - 6, 2, OUT, T.guns);
    const top = (x: number, y: number) => T.turretFoot + (T.turretTop - T.turretFoot) * dome(1 - Math.hypot(x + 0.5 - TOWER.pivotX, y + 0.5 - m) / 4);
    p.disc(TOWER.pivotX, m, 4, OUT, top);
    p.disc(TOWER.pivotX, m, 3, PAL.enemy, top);
  });
}

// ── The rocket bunker ────────────────────────────────────────────────────────────────────────

function bunkerBody(dead: boolean): LitPicture {
  const n = BUNKER.body;
  const B = HEIGHTS.rocketBunker;
  const k = dead ? B.ruin : 1;
  const crown = bevel(n, n, (x, y) => x >= 2 && y >= 3 && x < n - 2 && y < n - 3, B.rim, B.crown, 3);
  return paint(n, n, (p) => {
    // A low, thick pillbox, its crown bevelled; a firing slit in its face.
    p.rect(1, 2, n - 2, n - 4, OUT, B.rim * k);
    p.rect(2, 3, n - 4, n - 6, dead ? PAL.ash : PAL.concrete, (x, y) => crown(x, y) * k);
    p.rect(n - 4, 6, 2, n - 12, PAL.hole, B.slit * k);
    if (dead) embers(p, [[7, 8], [13, 12]]);
  });
}

function bunkerTurret(): LitPicture {
  const { w: tw, h: th } = BUNKER.turret;
  const B = HEIGHTS.rocketBunker;
  return paint(tw, th, (p) => {
    // A launcher box with two slits, a rocket's nose lit in each.
    p.rect(0, 1, tw, th - 2, OUT, B.boxEdge);
    p.rect(1, 2, tw - 2, th - 4, PAL.enemy, B.box);
    for (const y of [2, 5]) {
      p.rect(tw - 3, y, 2, 2, PAL.hole, B.tubes);
      p.mark(tw - 3, y, PAL.amberHot);
    }
  });
}

// ── The command post ─────────────────────────────────────────────────────────────────────────

function postBody(dead: boolean): LitPicture {
  const n = POST.body;
  const C = HEIGHTS.commandPost;
  const k = dead ? C.ruin : 1;
  return paint(n, n, (p) => {
    // A big concrete blockhouse: a parapet round its roof, a blast door at the back (−x).
    p.rect(1, 1, n - 2, n - 2, OUT, C.edge * k);
    p.rect(2, 2, n - 4, n - 4, dead ? PAL.ash : PAL.concrete, C.parapet * k);
    p.rect(4, 4, n - 8, n - 8, dead ? PAL.ash : PAL.concrete, C.roof * k);
    p.rect(1, n / 2 - 3, 3, 6, OUT, C.door * k);
    p.rect(2, n / 2 - 2, 1, 4, dead ? PAL.hole : PAL.enemyDark, C.door * k);
    if (dead) {
      embers(p, [[9, 9], [16, 14], [12, 18]]);
      return;
    }
    // The dish toward the approach (+x), a feed horn at its middle; two masts with their red warning lights; vents.
    const bowl = (x: number, y: number) => C.dish + (C.dishRim - C.dish) * (1 - dome(1 - Math.hypot(x + 0.5 - 16, y + 0.5 - 10) / 3));
    p.disc(16, 10, 4, OUT, C.dishRim);
    p.disc(16, 10, 3, PAL.steelMid, bowl);
    p.px(17, 10, OUT, C.feed);
    for (const [x, y] of [[8, 8], [9, 18]] as const) {
      p.rect(x - 1, y - 1, 3, 3, OUT, C.mastEdge);
      p.px(x, y, PAL.enemy, C.mast);
    }
    p.rect(13, 17, 6, 3, OUT, C.ventEdge);
    p.rect(14, 18, 4, 1, PAL.enemyDark, C.vent);
  });
}

// ── The field battery ────────────────────────────────────────────────────────────────────────

function batteryBody(dead: boolean): LitPicture {
  const n = BATTERY.body;
  const c = n / 2;
  const F = HEIGHTS.fieldBattery;
  const k = dead ? F.ruin : 1;
  const radius = (x: number, y: number) => Math.hypot(x + 0.5 - c, y + 0.5 - c);
  return paint(n, n, (p) => {
    // An earth berm round the gun pit, its crown inside its rim.
    p.disc(c, c, c, OUT, F.rim * k);
    p.disc(c, c, c - 1, dead ? PAL.ash : PAL.dirt, (x, y) => k * (F.rim + (F.berm - F.rim) * dome((c - 1 - radius(x, y)) / 2.5)));
    p.disc(c - 1, c, c - 5, OUT, F.berm * 0.6 * k);
    p.disc(c - 1, c, c - 6, dead ? PAL.hole : PAL.dirtDark, F.floor * k);
    // The open back: a gap in the berm, crates either side of it.
    p.rect(0, c - 3, 5, 6, dead ? PAL.hole : PAL.dirtDark, F.floor * k);
    if (dead) {
      embers(p, [[c - 3, c + 1], [c + 2, c - 3]]);
      return;
    }
    for (const y of [c - 6, c + 4] as const) {
      p.rect(2, y, 4, 3, OUT, F.crateEdge);
      p.rect(3, y + 1, 2, 1, PAL.plank, F.crate);
    }
    // The berm's crest toward the approach: stones piled along it.
    p.rect(n - 4, 5, 2, n - 10, PAL.rubble, F.crest);
  });
}

function batteryTurret(): LitPicture {
  const { w: tw, h: th } = BATTERY.turret;
  const F = HEIGHTS.fieldBattery;
  return paint(tw, th, (p) => {
    // Split trail behind the pivot, a thick barrel (its middle row its crest) with a muzzle brake, a gun shield.
    p.rect(0, 1, 6, 2, OUT, F.trail);
    p.rect(0, 6, 6, 2, OUT, F.trail);
    p.rect(8, 3, tw - 10, 3, OUT, F.barrel);
    p.rect(8, 4, tw - 11, 1, PAL.enemyDark, F.crown);
    p.rect(tw - 3, 2, 3, 5, OUT, F.brake);
    p.rect(3, 1, 7, 7, OUT, F.shieldEdge);
    p.rect(4, 2, 5, 5, PAL.enemy, F.shield);
  });
}

// ── The hedge gun ────────────────────────────────────────────────────────────────────────────

/** The camouflage net's sprigs on the trail: where, and which of the foliage's tones, as the old art lays them (a pattern of the net itself). */
const NET = [
  [1, -3, PAL.canopy],
  [2, 2, PAL.canopyLight],
  [4, -1, PAL.canopyHi],
  [5, 3, PAL.canopy],
  [6, -4, PAL.canopyLight],
  [3, 0, PAL.canopyShadow],
] as const;

function hedgeGunBody(dead: boolean): LitPicture {
  const { w, h } = HEDGE_GUN.body;
  const c = h / 2;
  const H = HEIGHTS.hedgeGun;
  const k = dead ? H.ruin : 1;
  return paint(w, h, (p) => {
    // The trail legs, splayed back from the axle.
    for (const [y0, dy] of [[c - 2, -1], [c + 1, 1]] as const) {
      for (let i = 0; i < 7; i++) p.rect(w - 6 - i, y0 + Math.round((dy * i) / 2), 2, 1, OUT, H.trail * k);
    }
    // The wheels, either side of the axle.
    for (const y of [0, h - 3]) {
      p.rect(w - 6, y, 4, 3, OUT, H.wheel * k);
      p.rect(w - 5, y + 1, 2, 1, dead ? PAL.ash : PAL.tread, H.hub * k);
    }
    if (dead) {
      embers(p, [[4, c], [w - 4, c - 1]]);
      return;
    }
    // Netting: leafy sprigs spread over the trail, each a little higher or lower than the next.
    NET.forEach(([x, dy, col], i) => p.rect(x, c + dy, 2, 2, col, H.net + H.netStep * (i % 3)));
  });
}

function hedgeGunTurret(): LitPicture {
  const { w: tw, h: th } = HEDGE_GUN.turret;
  const H = HEIGHTS.hedgeGun;
  return paint(tw, th, (p) => {
    // A long thin barrel with a muzzle brake; a wide thin shield across it at the pivot.
    p.rect(5, 2, tw - 6, 3, OUT, H.barrel);
    p.rect(5, 3, tw - 7, 1, PAL.enemyDark, H.crown);
    p.rect(tw - 3, 1, 3, 5, OUT, H.brake);
    p.rect(tw - 2, 2, 1, 3, PAL.enemy, H.brake + 0.2);
    p.rect(2, 0, 4, th, OUT, H.shieldEdge);
    p.rect(3, 1, 2, th - 2, PAL.enemy, H.shield);
  });
}

export function emplacementPictures(): Entry[] {
  return [
    ['emp_body', empBody(false)],
    ['emp_wreck', empBody(true)],
    ['emp_turret', empTurret()],
    ['pit_body', pitBody(false)],
    ['pit_wreck', pitBody(true)],
    ['train_howitzer_gun', howitzerGun()],
    ['tower_body', towerBody(false)],
    ['tower_wreck', towerBody(true)],
    ['tower_turret', towerTurret()],
    ['bunker_body', bunkerBody(false)],
    ['bunker_wreck', bunkerBody(true)],
    ['bunker_turret', bunkerTurret()],
    ['post_body', postBody(false)],
    ['post_wreck', postBody(true)],
    ['battery_body', batteryBody(false)],
    ['battery_wreck', batteryBody(true)],
    ['battery_turret', batteryTurret()],
    ['hedgegun_body', hedgeGunBody(false)],
    ['hedgegun_wreck', hedgeGunBody(true)],
    ['hedgegun_turret', hedgeGunTurret()],
  ];
}

export const FAMILY: LitFamily = {
  id: 'emplacements',
  title: 'The enemy’s fixed positions',
  pictures: emplacementPictures,
  pending: [],
  exempt: {},
};
