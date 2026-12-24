import { INFANTRY, JEEP, LASER_HOT, LASER_LIGHT, LASER_TOWER, LT } from '../oldPictures/placeholder';
import { PAL } from '../palette';
import { HEIGHTS } from './heights';
import { dome, paint, type LitPicture } from './picture';
import type { Entry, LitFamily } from './family';

/**
 * Four enemy kinds as lit pictures (SPEC §11.5): the light tank, the infantry squad, the command
 * jeep, and the heavy laser tower, in plan. Each keeps the old art's shape, size, and pivot
 * (render/oldPictures/placeholder.ts), with each material one colour, the outline kept, and the shape in the
 * heights. The laser tower is redrawn from straight above (SPEC §11.5 "Seen from straight above"):
 * its base with an open mast of four legs standing on it, and the head on top of them with open
 * air under it; no side of the mast, no lift up the screen, no shadow in the picture.
 */

/** A wreck's colours for the living ones. */
const DEAD = { main: PAL.ash, dark: PAL.hole, tread: PAL.hole, link: PAL.ash };
const LIVE = { main: PAL.enemy, dark: PAL.enemyDark, tread: PAL.enemyTread, link: PAL.treadLink };

// ── The light tank ───────────────────────────────────────────────────────────────────────────

function tankBody(dead: boolean): LitPicture {
  const { w, h } = LT.body;
  const T = HEIGHTS.lightTank;
  const c = dead ? DEAD : LIVE;
  const sink = dead ? 0.4 : 0;
  // The hull: its deck falling away a little to either side of its middle, its front plate sloping down to the nose over the last two columns.
  const hull = (x: number, y: number) => (x >= w - 3 ? T.hull + ((T.glacis - T.hull) * (x - (w - 4))) / 2 : T.hull) - (T.camber * Math.abs(y + 0.5 - h / 2)) / (h / 2 - 3) - sink;
  return paint(w, h, (p) => {
    // Tracks along both sides, links on them.
    for (const y0 of [0, h - 3]) {
      p.rect(0, y0, w, 3, PAL.outline, T.track - 0.4 - sink);
      p.rect(1, y0 + 1, w - 2, 1, c.tread, T.track - sink);
      for (let x = 1; x < w - 1; x += 2) p.px(x, y0 + 1, c.link, T.track + 0.2 - sink);
    }
    p.rect(1, 3, w - 2, h - 6, PAL.outline, (x, y) => hull(x, y) - 0.3);
    p.rect(2, 3, w - 5, h - 6, c.main, hull);
    p.rect(w - 3, 4, 2, h - 8, c.main, hull);
    // The engine deck's grille.
    p.rect(2, 4, 2, h - 8, c.dark, (x, y) => hull(x, y) - T.grille);
    if (dead) {
      p.mark(6, 4, PAL.ember);
      p.mark(10, 6, PAL.ember);
    }
  });
}

function tankTurret(): LitPicture {
  const { w, h } = LT.turret;
  const T = HEIGHTS.lightTank;
  const z = (x: number, y: number) => T.turretFoot + (T.turretTop - T.turretFoot) * dome(1 - Math.hypot(x + 0.5 - LT.pivotX, y + 0.5 - 3) / 3.2);
  return paint(w, h, (p) => {
    // The gun (two rows of gunmetal, where the old art lit one and shaded the other) and its muzzle.
    p.rect(6, 2, w - 8, 2, PAL.enemyDark, T.gun);
    p.rect(w - 2, 1, 2, 4, PAL.outline, T.gun + 0.1);
    p.disc(LT.pivotX, 3, 3.2, PAL.outline, z);
    p.disc(LT.pivotX, 3, 2.4, PAL.enemy, z);
  });
}

// ── The infantry squad ───────────────────────────────────────────────────────────────────────

/** Soldier positions in the squad's picture (as the old art's `SQUAD`, which it doesn't export), in the order they fall. */
const SQUAD = [
  [1, 9],
  [8, 1],
  [1, 2],
  [8, 9],
] as const;

function squad(count: number): LitPicture {
  const I = HEIGHTS.infantry;
  return paint(INFANTRY.size, INFANTRY.size, (p) => {
    for (const [x, y] of SQUAD.slice(SQUAD.length - count)) {
      // Shoulders round the edge and lower at the corners, the helmet in the middle, the rocket tube over a shoulder pointing forward.
      p.rect(x, y, 4, 4, PAL.outline, (i, j) => ((i === x || i === x + 3) && (j === y || j === y + 3) ? I.corner : I.shoulders));
      p.rect(x + 1, y + 1, 2, 2, PAL.enemy, I.helmet);
      p.rect(x + 3, y, 2, 1, PAL.outline, I.tube);
    }
  });
}

// ── The command jeep ─────────────────────────────────────────────────────────────────────────

function jeep(look: 'dark' | 'lit' | 'dead'): LitPicture {
  const { w, h } = JEEP;
  const J = HEIGHTS.jeep;
  const dead = look === 'dead';
  const c = dead ? DEAD : LIVE;
  const sink = dead ? 0.3 : 0;
  return paint(w, h, (p) => {
    // Four wheels at its corners.
    for (const x of [3, w - 4]) {
      p.rect(x, 1, 2, 1, PAL.outline, J.wheel);
      p.rect(x, h - 1, 2, 1, PAL.outline, J.wheel);
    }
    // The tub, its floor down inside its rim, and the bonnet ahead of the windscreen.
    p.rect(2, 2, w - 2, h - 3, PAL.outline, J.rim - 0.3 - sink);
    p.rect(3, 3, w - 4, h - 5, c.dark, J.floor);
    p.rect(3, 3, w - 4, 1, c.main, J.rim - sink);
    p.rect(w - 4, 3, 3, h - 5, c.main, (x) => J.bonnet + ((J.nose - J.bonnet) * (x - (w - 4))) / 2 - sink);
    p.px(w - 1, 4, dead ? PAL.hole : PAL.steelHi, J.nose - 0.3 - sink);
    p.rect(w - 5, 3, 1, h - 5, dead ? PAL.hole : PAL.pane, J.windscreen - sink * 4);
    if (dead) {
      p.mark(5, 4, PAL.ember);
      p.mark(8, 5, PAL.ember);
      return;
    }
    // Two officers side by side.
    for (const y of [3, 5]) {
      p.px(7, y, PAL.outline, J.crew - 0.3);
      p.px(8, y, PAL.enemy, J.crew);
    }
    // The radio set, and its whip aerial leaning back off it, higher and higher, to the lamp at its tip.
    p.rect(3, 4, 2, 2, PAL.steelDark, J.radio);
    p.px(2, 2, PAL.steelMid, J.radio + (J.aerial - J.radio) * 0.45);
    p.px(1, 1, PAL.steelMid, J.radio + (J.aerial - J.radio) * 0.75);
    p.px(0, 0, look === 'lit' ? PAL.lampHot : PAL.lampOff, J.aerial);
  });
}

// ── The heavy laser tower ────────────────────────────────────────────────────────────────────

/** The mast in plan: four legs, each `leg` px square, at the corners of a square `half` px either way from the tower's middle. Narrower than the head's drum (11 across), so the head hides it from above; its shadow shows it. */
const MAST = { half: 6, leg: 3 };

/**
 * The tower's base, from straight above: an eight-sided concrete pad chamfered at its rim, the
 * mast's footing, and the mast: four thin legs standing straight up to the head's underside, well
 * apart, with nothing between them, so light passes through and each throws its own shadow. (No
 * braces: a pixel holds one stretch of open air, so a brace half way up would be a wall to the ground.)
 * A wreck keeps the pad, burnt, with stumps of the legs.
 */
function towerBase(dead: boolean): LitPicture {
  const n = LASER_TOWER.body;
  const L = HEIGHTS.laserTower;
  const r = (x: number, y: number, x0: number, y0: number, w: number, h: number) => x >= x0 && y >= y0 && x < x0 + w && y < y0 + h;
  const pad = (x: number, y: number) => r(x, y, 3, 0, n - 6, n) || r(x, y, 0, 3, n, n - 6) || r(x, y, 1, 2, n - 2, n - 4);
  const band = (x: number, y: number) => r(x, y, 4, 1, n - 8, n - 2) || r(x, y, 1, 4, n - 2, n - 8);
  const top = (x: number, y: number) => r(x, y, 2, 3, n - 4, n - 6) || r(x, y, 3, 2, n - 6, 1);
  const mid = n / 2;
  const far = mid + MAST.half - MAST.leg;
  const legs = [[mid - MAST.half, mid - MAST.half], [far, mid - MAST.half], [mid - MAST.half, far], [far, far]] as const;
  return paint(n, n, (p) => {
    const concrete = dead ? PAL.ash : PAL.concrete;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (top(x, y)) p.px(x, y, concrete, L.base);
        else if (band(x, y)) p.px(x, y, concrete, L.rim);
        else if (pad(x, y)) p.px(x, y, PAL.outline, L.rim - 0.4);
      }
    }
    // The mast's footing: a steel plate bolted to the pad.
    p.disc(mid, mid, MAST.half + 1.5, PAL.outline, L.base + 0.3);
    p.disc(mid, mid, MAST.half + 0.5, dead ? PAL.hole : PAL.enemyDark, L.foot);
    // The legs, straight up to the head's underside (a wreck's: stumps, each broken off at its own height).
    legs.forEach(([x, y], i) => p.rect(x, y, MAST.leg, MAST.leg, dead ? PAL.ashLight : PAL.enemy, dead ? L.stump * (0.55 + 0.15 * i) : L.under));
    if (dead) {
      p.mark(mid, mid, PAL.ember);
      p.mark(mid + 3, mid - 2, PAL.ember);
    }
  });
}

/**
 * The emitter head from straight above, the part that turns (about `pivotX`, the tower's middle):
 * an armored drum, the emitter housing out from it with three coils glowing magenta, and the lens
 * cap at its tip, the muzzle. Its drum's crown is the tallest thing in the lit set. All of it is
 * held up on the mast: open air under it, from its underside down.
 */
function towerHead(): LitPicture {
  const { w, h } = LASER_TOWER.turret;
  const c = LASER_TOWER.pivotX;
  const m = Math.floor(h / 2);
  const top = HEIGHTS.laserTower.head;
  const round = (lo: number) => (_x: number, y: number) => top - lo - Math.abs(y + 0.5 - (m + 0.5)) * 0.25;
  return paint(w, h, (p) => {
    p.rect(c, 2, w - c - 3, h - 4, PAL.outline, round(1.8));
    p.rect(c, 3, w - c - 4, h - 6, PAL.enemyDark, round(1.4));
    for (const x of [c + 4, c + 7, c + 10]) {
      p.rect(x, 1, 2, h - 2, PAL.outline, round(1));
      p.rect(x, 2, 2, h - 4, PAL.enemy, round(0.7));
      p.mark(x + 1, m, LASER_LIGHT);
    }
    p.rect(w - 4, 0, 4, h, PAL.outline, round(1.1));
    p.rect(w - 3, 1, 2, h - 2, PAL.enemy, round(0.8));
    p.markRect(w - 2, 3, 2, h - 6, LASER_LIGHT);
    p.mark(w - 1, m, LASER_HOT);
    // The drum, domed, with a port on its crown.
    const drum = (x: number, y: number) => top - 1.5 + 1.5 * dome(1 - Math.hypot(x + 0.5 - c, y + 0.5 - m) / 5.5);
    p.disc(c, m, 5.5, PAL.outline, drum);
    p.disc(c, m, 4.5, PAL.enemy, drum);
    p.markRect(c - 1, m - 1, 3, 3, PAL.outline);
    p.mark(c, m, LASER_LIGHT);
    p.hollow(HEIGHTS.laserTower.under);
  });
}

export function enemyPictures(): Entry[] {
  return [
    ['lt_body', tankBody(false)],
    ['lt_wreck', tankBody(true)],
    ['lt_turret', tankTurret()],
    ...Array.from({ length: INFANTRY.soldiers }, (_, i): Entry => [`inf_${i + 1}`, squad(i + 1)]),
    ['jeep_body', jeep('dark')],
    ['jeep_lit', jeep('lit')],
    ['jeep_wreck', jeep('dead')],
    ['laser_body', towerBase(false)],
    ['laser_wreck', towerBase(true)],
    ['laser_turret', towerHead()],
  ];
}

export const FAMILY: LitFamily = {
  id: 'enemies',
  title: 'The light tank, infantry, command jeep, and laser tower',
  pictures: enemyPictures,
  pending: [],
  exempt: {
    laser_column: 'the old tower’s pylon, drawn side on: under the light the tower is drawn from above, its mast in `laser_body`, and this is not made',
    laser_shadow: 'a painted shadow: the light throws the tower’s own',
  },
};
