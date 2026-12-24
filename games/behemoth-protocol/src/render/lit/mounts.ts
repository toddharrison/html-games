import { MOUNT_ART } from '../oldPictures/placeholder';
import { PAL } from '../palette';
import { HEIGHTS } from './heights';
import { dome, paint, type LitPainter, type LitPicture } from './picture';

/**
 * Every weapon mount in `MOUNT_ART` as a lit picture (`wpn_<id>`), each the old one's shape and size
 * (render/oldPictures/placeholder.ts `makeMounts`), standing on the deck as stage 1's four do: a housing to
 * `mount`, a gun to `gun`, a round mount a dome from the deck to the mount's top. One gunmetal
 * (`steelMid`) for the steel; lenses, coils, warheads, a fuel tank's rust, and a dark recess keep
 * their colours. Part of the `behemoth` family (render/lit/behemoth.ts), which derives their stubs
 * and heat masks. A mount's gun is solid to the deck (only the turrets' main barrels have open air
 * under them).
 */

const H = HEIGHTS.behemoth;
const STEEL: string = PAL.steelMid;

/** A gun on a mount: rows `y`..`y + n - 1` of tube from `x0` to the picture's end, outlined. */
function gun(p: LitPainter, x0: number, x1: number, y0: number, rows: number): void {
  p.rect(x0, y0 - 1, x1 - x0, rows + 2, PAL.outline, H.gun - 0.5);
  p.rect(x0, y0, x1 - x0 - 1, rows, STEEL, H.gun);
}

/** A box housing: its outline a chamfer below its top. */
function housing(p: LitPainter, x: number, y: number, w: number, h: number, color = STEEL): void {
  p.rect(x, y, w, h, PAL.outline, H.mount - 0.6);
  p.rect(x + 1, y + 1, w - 2, h - 2, color, H.mount);
}

/** A round mount: a dome from the deck to the mount's top. */
function ball(p: LitPainter, cx: number, cy: number, r: number, inner: number, color = STEEL): void {
  const z = (x: number, y: number) => H.deck + (H.mount - H.deck) * dome(1 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r);
  p.disc(cx, cy, r, PAL.outline, z);
  p.disc(cx, cy, inner, color, z);
}

/** A rack's tubes: `w`×`rows` of tube over the housing's top, its warhead's pixels at the front standing a little more. */
function tubes(p: LitPainter, x: number, y: number, w: number, rows: number): void {
  p.rect(x, y, w, rows, STEEL, H.mount + 0.1);
}

const sized = (id: string, draw: (p: LitPainter) => void) => () => paint(MOUNT_ART[id]!.w, MOUNT_ART[id]!.h, draw);

/** Each mount's picture, by weapon id. */
export const MOUNTS: Record<string, () => LitPicture> = {
  // A squat armored housing with one thick barrel.
  autocannon: sized('autocannon', (p) => {
    gun(p, 5, 12, 2, 2);
    housing(p, 0, 0, 6, 6);
    p.mark(4, 3, PAL.glow);
  }),
  // A small ball mount with twin thin barrels.
  apGuns: sized('apGuns', (p) => {
    for (const y of [0, 4]) {
      p.rect(3, y === 0 ? 0 : 3, 6, 2, PAL.outline, H.gun - 0.5);
      p.rect(3, y, 5, 1, STEEL, H.gun);
    }
    housing(p, 0, 0, 4, 5);
  }),
  // Two armored pods of tubes either side of the spine, warheads showing.
  missileRack: sized('missileRack', (p) => {
    for (const y0 of [0, 10]) {
      housing(p, 0, y0, 9, 6, PAL.steelDark);
      for (const y of [y0 + 1, y0 + 3]) {
        tubes(p, 1, y, 6, 2);
        p.rect(6, y, 2, 2, PAL.amber, H.mount + 0.3);
      }
    }
    p.rect(3, 6, 3, 4, PAL.steelDark, H.mount - 1);
  }),
  // A small dome with a glowing emitter.
  pdLaser: sized('pdLaser', (p) => {
    ball(p, 3, 3, 3, 2.2);
    p.markRect(4, 2, 2, 2, PAL.glow);
    p.mark(5, 2, PAL.glowHot);
  }),
  // A boxy mount with a cluster of three barrels and a band clamp: the middle barrel the cluster's top.
  rotaryGun: sized('rotaryGun', (p) => {
    p.rect(5, 1, 8, 5, PAL.outline, H.gun - 0.5);
    for (const y of [2, 3, 4]) p.rect(5, y, 7, 1, STEEL, y === 3 ? H.gun + 0.15 : H.gun - 0.25);
    p.rect(9, 1, 1, 5, PAL.steelDark, H.gun + H.band);
    housing(p, 0, 0, 6, 7);
    p.mark(3, 3, PAL.glow);
  }),
  // Twin short barrels with flash cones on a round mount.
  flakCannon: sized('flakCannon', (p) => {
    for (const y of [0, 4]) {
      p.rect(4, y, 8, 3, PAL.outline, H.gun - 0.5);
      p.rect(4, y + 1, 7, 1, STEEL, H.gun);
      p.rect(10, y, 2, 3, STEEL, H.gun);
    }
    ball(p, 3, 3.5, 3.2, 2.3);
  }),
  // A fat, short tube on a ring base, seen from above: it rises steeply to its muzzle, the bore dark in it.
  mortar: sized('mortar', (p) => {
    p.disc(4, 4, 3.8, PAL.outline, H.mount - 1.6);
    p.disc(4, 4, 2.9, PAL.steelDark, H.mount - 1.2);
    const rise = (x: number) => H.gun + (H.muzzleUp - H.gun) * Math.min(1, (x - 4) / 4);
    p.rect(4, 2, 6, 4, PAL.outline, (x) => rise(x) - 0.5);
    p.rect(4, 3, 5, 2, STEEL, rise);
    p.rect(8, 2, 2, 4, STEEL, H.muzzleUp);
    p.px(9, 3, PAL.outline, H.muzzleUp - 1);
    p.px(9, 4, PAL.outline, H.muzzleUp - 1);
  }),
  // Two heavy single tubes either side of the mount, big warheads.
  bunkerBuster: sized('bunkerBuster', (p) => {
    for (const y0 of [0, 9]) {
      p.rect(0, y0, 11, 5, PAL.outline, H.mount - 0.6);
      p.rect(1, y0 + 1, 7, 3, STEEL, (_x, y) => (y === y0 + 2 ? H.mount + 0.2 : H.mount - 0.1));
      p.rect(8, y0 + 1, 2, 3, PAL.amber, (_x, y) => (y === y0 + 2 ? H.mount + 0.1 : H.mount - 0.2));
      p.mark(9, y0 + 2, PAL.amberHot);
    }
    p.rect(3, 5, 5, 4, PAL.steelDark, H.mount - 1);
  }),
  // A tiny twin gatling on a ball.
  pdGuns: sized('pdGuns', (p) => {
    for (const y of [0, 4]) {
      p.rect(3, y === 0 ? 0 : 3, 4, 2, PAL.outline, H.gun - 0.5);
      p.rect(3, y, 3, 1, STEEL, H.gun);
    }
    ball(p, 2, 2.5, 2.4, 1.5);
  }),
  // A small ball turret with a short emitter and a glowing lens.
  pulseLaser: sized('pulseLaser', (p) => {
    gun(p, 4, 8, 2, 1);
    p.px(7, 2, PAL.glow, H.gun);
    ball(p, 2.5, 2.5, 2.5, 1.6);
  }),
  // An armored housing with a long, thin emitter through two collars and a lens at the tip.
  beamLaser: sized('beamLaser', (p) => {
    p.rect(5, 2, 9, 2, PAL.outline, H.gun - 0.5);
    p.rect(5, 2, 8, 1, STEEL, H.gun);
    p.rect(8, 1, 2, 4, PAL.outline, H.gun + H.band - 0.2);
    p.rect(12, 1, 2, 4, PAL.outline, H.gun + H.band - 0.2);
    p.px(13, 2, PAL.glow, H.gun + H.band);
    p.px(13, 3, PAL.glowDim, H.gun);
    housing(p, 0, 0, 6, 6);
    p.mark(3, 3, PAL.glow);
  }),
  // A bulbous containment chamber glowing violet through its window, with a flared nozzle.
  plasmaThrower: sized('plasmaThrower', (p) => {
    p.rect(7, 2, 4, 4, PAL.outline, H.gun - 0.5);
    p.rect(7, 3, 4, 2, STEEL, H.gun);
    p.rect(10, 1, 3, 6, PAL.outline, H.gun);
    p.rect(11, 2, 1, 4, PAL.plasmaDim, H.gun - H.well);
    ball(p, 4, 4, 4, 3);
    p.disc(4, 4, 1.8, PAL.plasma, (x, y) => p.z(x, y));
    p.mark(4, 4, PAL.plasmaHot);
  }),
  // A squat box of nine small tubes, their warheads showing.
  swarmPod: sized('swarmPod', (p) => {
    housing(p, 0, 0, 11, 12, PAL.steelDark);
    for (const y of [1, 4.5, 8]) {
      for (const x of [1, 4, 7]) {
        tubes(p, x, Math.round(y), 3, 3);
        p.px(x + 2, Math.round(y) + 1, PAL.amber, H.mount + 0.3);
      }
    }
  }),
  // A coil dish on a squat base: the dish sunk, its core rising in the middle and glowing.
  empEmitter: sized('empEmitter', (p) => {
    p.disc(5, 5, 5, PAL.outline, H.mount - 0.6);
    p.disc(5, 5, 4, STEEL, H.mount);
    p.disc(5, 5, 3, PAL.steelDark, H.mount - H.well);
    p.disc(5, 5, 2, PAL.glowDim, H.mount - H.well / 2);
    p.px(5, 5, PAL.glowHot, H.mount - 0.2);
    p.mark(4, 4, PAL.glow);
    for (const [x, y] of [[5, 1], [9, 5], [5, 9], [1, 5]] as const) p.mark(x, y, PAL.amber);
  }),
  // A round fuel tank behind a short nozzle, scorched at the tip, a pilot light.
  flamethrower: sized('flamethrower', (p) => {
    gun(p, 6, 13, 3, 1);
    p.rect(11, 1, 3, 5, PAL.outline, H.gun);
    p.rect(12, 2, 1, 3, PAL.ash, H.gun - H.well);
    p.mark(13, 3, PAL.ember);
    ball(p, 3.5, 3.5, 3.5, 2.5, PAL.rust);
    p.mark(4, 4, PAL.amber);
  }),
  // A slim barrel threaded through three glowing coils.
  coilgun: sized('coilgun', (p) => {
    p.rect(4, 2, 11, 2, PAL.outline, H.gun - 0.5);
    p.rect(4, 2, 10, 1, STEEL, H.gun);
    const coil = (_x: number, y: number) => H.gun + H.band + 0.2 - 0.15 * Math.abs(y + 0.5 - 3);
    for (const x of [6, 9, 12]) {
      p.rect(x, 0, 2, 6, PAL.outline, coil);
      p.rect(x, 1, 1, 4, PAL.glowDim, coil);
    }
    ball(p, 2.5, 3, 2.6, 1.6);
  }),
  // A stubby insulated post with a glowing crown on its arm.
  teslaCoil: sized('teslaCoil', (p) => {
    ball(p, 3, 3.5, 3, 2);
    p.rect(3, 2, 4, 3, PAL.outline, H.gun - 0.5);
    p.rect(3, 3, 3, 1, PAL.amber, H.gun);
    p.disc(6.5, 3.5, 1.5, PAL.glow, H.crown);
    p.mark(6, 3, PAL.glowHot);
  }),
  // A launcher box of tubes in a grid, nose caps showing.
  rocketArtillery: sized('rocketArtillery', (p) => {
    housing(p, 0, 0, 12, 13, PAL.steelDark);
    for (let y = 1; y < 12; y += 3) {
      tubes(p, 1, y, 10, 2);
      p.px(10, y, PAL.ember, H.mount + 0.3);
      p.px(10, y + 1, PAL.amber, H.mount + 0.3);
    }
  }),
  // A fat short tube on a round mount, a hazard band painted round its muzzle.
  thermobaric: sized('thermobaric', (p) => {
    p.rect(5, 1, 8, 6, PAL.outline, H.gun - 0.5);
    p.rect(5, 2, 7, 4, STEEL, (_x, y) => (y === 3 || y === 4 ? H.gun + H.swell : H.gun));
    p.markRect(10, 1, 2, 6, PAL.amber);
    p.mark(11, 2, PAL.outline);
    p.mark(10, 5, PAL.outline);
    ball(p, 3.5, 4, 3.5, 2.4);
  }),
};
