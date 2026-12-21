import { ENEMY_ART, JUMP_TROOPER, RIFLEMAN, SKI_TROOPS, TRAPDOOR, WEAPONS_TEAM } from '../placeholder';
import { PAL } from '../palette';
import { HEIGHTS } from './heights';
import { paint, type LitPainter, type LitPicture } from './picture';
import type { Entry, LitFamily } from './family';

/**
 * The enemy's troops on foot as lit pictures (SPEC §11.5): riflemen and the fallen rifleman, the
 * heavy weapons team, sappers in every frame, jump troops on the ground and in the air, ski troops,
 * and the trapdoor team. Each keeps the old art's shape, size, and pivot (render/placeholder.ts),
 * every material one colour, the outline kept, and the shape in the heights; no lit helmet, no
 * shaded flank. A soldier is stage 1's (render/lit/enemies.ts `squad`): shoulders round the edge,
 * lower at the corners, the helmet in the middle. Every squad has one frame a soldier left, the
 * soldiers where the old frames have them (the old art does not export its tables of where: they
 * are copied here, and tests/render/lit/troops.test.ts holds every picture to the old one's outline).
 */

const OUT = PAL.outline;
const S = HEIGHTS.soldier;

/** A soldier: a 4×4 figure, outlined, shoulders lower at the corners, a helmet in rust red; `lift` is what he stands on (the hull). */
function soldier(p: LitPainter, x: number, y: number, lift = 0): void {
  p.rect(x, y, 4, 4, OUT, (i, j) => lift + ((i === x || i === x + 3) && (j === y || j === y + 3) ? S.corner : S.shoulders));
  p.rect(x + 1, y + 1, 2, 2, PAL.enemy, lift + S.helmet);
}

/** The shield: a plate `h` tall at (x, y), 3 wide, a pale wall on end. */
function shieldPlate(p: LitPainter, x: number, y: number, h: number, lift = 0): void {
  const P = HEIGHTS.sappers;
  p.rect(x, y, 3, h, OUT, lift + P.plateEdge);
  p.rect(x + 1, y + 1, 1, h - 2, PAL.tankHi, lift + P.plate);
}

// ── Riflemen ─────────────────────────────────────────────────────────────────────────────────

function rifleman(): LitPicture {
  const R = HEIGHTS.rifleman;
  return paint(RIFLEMAN.w, RIFLEMAN.h, (p) => {
    // Shoulders across, the corners off so he reads round.
    p.rect(0, 1, 3, 2, OUT, R.shoulders);
    p.rect(1, 0, 1, 4, OUT, R.arm);
    p.rect(1, 1, 1, 2, OUT, R.shoulders);
    // The tunic at the shoulder, the helmet over the middle of him.
    p.px(1, 1, PAL.enemyDark, R.tunic);
    p.px(1, 2, PAL.enemy, R.helmet);
    // The rifle out forward: the stock in his shoulder, the barrel dark.
    p.rect(2, 2, 4, 1, OUT, R.rifle);
    p.px(2, 2, PAL.trunk, R.stock);
  });
}

function fallenRifleman(): LitPicture {
  const R = HEIGHTS.rifleman;
  return paint(5, 2, (p) => {
    // On his side: the body long, the helmet at one end, the rifle under him.
    p.rect(0, 0, 4, 2, OUT, R.fallen);
    p.px(1, 0, PAL.enemyDark, R.fallenTunic);
    p.px(2, 0, PAL.enemyDark, R.fallenTunic);
    p.px(0, 0, PAL.enemy, R.fallenHelmet);
    p.px(4, 1, OUT, R.fallenRifle);
  });
}

// ── Ski troops ───────────────────────────────────────────────────────────────────────────────

/** Skiers' places in a frame (the old art's `SKIERS`), in the order they fall. */
const SKIERS = [
  [1, 1],
  [7, 5],
  [1, 9],
] as const;

function skiTroops(count: number): LitPicture {
  const K = HEIGHTS.skiTroops;
  return paint(SKI_TROOPS.w, SKI_TROOPS.h, (p) => {
    for (const [x, y] of SKIERS.slice(SKIERS.length - count)) {
      // Two long runners either side of him, the tips past the body, flat on the snow.
      for (const row of [y, y + 3]) {
        p.rect(x, row, 7, 1, OUT, K.ski);
        p.px(x + 6, row, PAL.steelMid, K.tip);
      }
      // The smock, snow-white, its edge dark; a rust-red helmet, a rust-red pack behind.
      p.rect(x + 1, y + 1, 4, 2, OUT, K.smockEdge);
      p.rect(x + 2, y + 1, 2, 2, PAL.snow, K.smock);
      p.px(x + 3, y + 1, PAL.enemy, K.helmet);
      p.px(x + 1, y + 2, PAL.enemyDark, K.pack);
      // The rocket tube over a shoulder, pointing forward.
      p.px(x + 5, y + 1, OUT, K.tube);
    }
  });
}

// ── The heavy weapons team ───────────────────────────────────────────────────────────────────

/** The team's places (the old art's `TEAM`), the gunner last to fall. */
const TEAM = [
  [1, 9],
  [1, 2],
] as const;

function weaponsTeam(count: number): LitPicture {
  const W = HEIGHTS.weaponsTeam;
  return paint(WEAPONS_TEAM.w, WEAPONS_TEAM.h, (p) => {
    // Tripod legs splayed under the launcher, the near ones higher.
    for (const [x, y] of [[7, 9], [6, 10], [10, 9], [11, 10], [9, 9], [9, 10]] as const) p.px(x, y, OUT, y === 9 ? W.legHigh : W.legLow);
    // The tube: long, pale, round (its middle two rows its crown), the seeker lens lit at the muzzle end.
    p.rect(5, 4, 13, 4, OUT, W.tubeEdge);
    p.rect(6, 5, 11, 2, PAL.tankHi, W.tube);
    p.px(17, 5, PAL.amberHot, W.lens);
    p.px(17, 6, PAL.amber, W.lens);
    // The sight box on top, and the mount under the tube.
    p.rect(9, 2, 4, 3, OUT, W.sight);
    p.rect(10, 3, 2, 1, PAL.enemy, W.sightTop);
    p.rect(8, 8, 3, 1, OUT, W.mount);
    for (const [x, y] of TEAM.slice(TEAM.length - count)) soldier(p, x, y);
  });
}

// ── Sappers ──────────────────────────────────────────────────────────────────────────────────

/** The team's places on the ground (the old art's `SAPPERS`), the two riflemen first to fall, the carrier last. */
const SAPPERS = [
  [0, 1],
  [0, 9],
  [11, 5],
  [7, 5],
] as const;
/** Kneeling at a component, the case in front of them (`SAPPERS_SETTING`). */
const SETTING = [
  [1, 1],
  [1, 9],
  [5, 10],
  [4, 5],
] as const;
/** The climb's figures, in a file along the hull's side (`SAPPERS_CLIMBING`). */
const CLIMBING = [
  [2, 1],
  [2, 16],
  [2, 6],
  [2, 11],
] as const;
const GROUND = { w: 18, h: 14 };
const SET = 14;
const CLIMB = { w: 8, h: 21 };

/** The charge: a case `w` wide and 6 tall at (x, y), warning yellow with a black band, its lamp at the top; `lift` is what it stands on. */
function chargeCase(p: LitPainter, x: number, y: number, w: number, lamp: string, lift = 0): void {
  const P = HEIGHTS.sappers;
  p.rect(x, y, w, 6, OUT, lift + P.caseEdge);
  p.rect(x + 1, y + 1, w - 2, 4, PAL.warn, lift + P.case);
  p.markRect(x + 1, y + 3, w - 2, 1, OUT);
  p.px(x + 1, y + 1, lamp, lift + P.lamp);
}

/** The charge alone, on the ground or set on a deck: a 5×5 case, striped, its lamp in the top stripe; `dead`, burnt dark and slumped. */
function chargeAlone(lamp: string, hot = false, dead = false): LitPicture {
  const P = HEIGHTS.sappers;
  const k = dead ? P.ruin : 1;
  return paint(5, 5, (p) => {
    p.rect(0, 0, 5, 5, OUT, P.caseEdge * k);
    for (const y of [1, 3]) p.rect(1, y, 3, 1, dead ? PAL.ash : PAL.warn, P.case * k);
    p.px(2, 1, lamp, P.lamp * k);
    if (hot) p.px(2, 0, PAL.lamp, P.caseEdge);
  });
}

function sappers(count: number, charge: boolean): LitPicture {
  const bearer = count >= 2;
  return paint(GROUND.w, GROUND.h, (p) => {
    // The case on the carrier's back, behind him.
    if (charge) chargeCase(p, SAPPERS[3][0] - 4, 4, 4, PAL.lampOff);
    for (const [x, y] of SAPPERS.slice(SAPPERS.length - count)) soldier(p, x, y);
    if (bearer) shieldPlate(p, SAPPERS[2][0] + 4, 1, GROUND.h - 2);
  });
}

/** Down in front of them against the component, armed: seen only on a hull, so over its deck. */
function sappersSetting(count: number): LitPicture {
  const lift = HEIGHTS.sappers.deck;
  return paint(SET, SET, (p) => {
    chargeCase(p, 9, 4, 4, PAL.lamp, lift);
    for (const [x, y] of SETTING.slice(SETTING.length - count)) soldier(p, x, y, lift);
    if (count >= 2) shieldPlate(p, 9, 10, 4, lift);
  });
}

/** Climbing a hull's side on ropes up to the rail: seen only there, so up against its skirt and tracks. */
function sappersClimbing(count: number, frame: 'a' | 'b'): LitPicture {
  const P = HEIGHTS.sappers;
  const lift = P.side;
  const climbers = CLIMBING.slice(CLIMBING.length - count);
  return paint(CLIMB.w, CLIMB.h, (p) => {
    climbers.forEach(([x0, y], i) => {
      // Every other one a pixel further up, the other frame the other way: they scramble.
      const x = x0 + ((i % 2 === 0) === (frame === 'a') ? 1 : 0);
      p.rect(x + 4, y + 1, CLIMB.w - x - 4, 1, PAL.sandHi, lift + P.rope);
      soldier(p, x, y, lift);
      if (i === climbers.length - 1) {
        // The carrier's case on his back.
        p.rect(x - 2, y, 2, 4, OUT, lift + P.caseEdge);
        p.rect(x - 1, y + 1, 1, 2, PAL.warn, lift + P.case);
      } else if (i === climbers.length - 2) {
        // The bearer's shield slung on his.
        p.rect(x - 2, y - 1, 2, 6, OUT, lift + P.plateEdge);
        p.rect(x - 1, y, 1, 4, PAL.tankHi, lift + P.plate);
      }
    });
  });
}

// ── Jump troops ──────────────────────────────────────────────────────────────────────────────

function jumpTrooper(frame: 'ground' | 'a' | 'b'): LitPicture {
  const { w, h } = JUMP_TROOPER;
  const J = HEIGHTS.jumpTrooper;
  const air = frame !== 'ground';
  const lift = air ? J.air : 0;
  return paint(w, h, (p) => {
    if (air) {
      // A flame out of each nozzle, white-hot at the nozzle, longer and shorter by turns; a thin sheet under the pack.
      for (const y of [2, 5]) {
        p.rect(2, y, 1, 2, PAL.amberHot, lift + J.flame);
        p.rect(1, y, 1, 2, PAL.amber, lift + J.flame);
        if (frame === 'a') p.px(0, y + (y === 2 ? 1 : 0), PAL.ember, lift + J.flame);
        else p.px(1, y + (y === 2 ? 0 : 1), PAL.amberHot, lift + J.flame);
      }
    }
    // The jet pack: steel, outlined, its two nozzles at the back.
    p.rect(3, 1, 4, 7, OUT, lift + J.packEdge);
    p.rect(4, 2, 2, 5, PAL.steelMid, lift + J.pack);
    // The armor: broad shoulders, its top a little domed across, a dark panel at its foot.
    p.rect(6, 0, 6, 9, OUT, lift + J.armorEdge);
    p.rect(7, 1, 4, 7, PAL.enemy, (_x, y) => lift + J.armor - J.camber * Math.abs(y - 4));
    p.markRect(8, 7, 3, 1, PAL.enemyDark);
    // The helmet, and its visor lit at the front.
    p.rect(8, 3, 2, 3, PAL.steelMid, lift + J.helmet);
    p.rect(10, 3, 1, 3, PAL.lamp, lift + J.visor);
    p.mark(10, 4, PAL.lampHot);
    // The rocket tube along the right shoulder, its mouth dark.
    p.rect(10, 6, 6, 3, OUT, lift + J.tubeEdge);
    p.rect(11, 7, 4, 1, PAL.tankHi, lift + J.tube);
    if (air) p.hollow(J.air);
  });
}

// ── The trapdoor team ────────────────────────────────────────────────────────────────────────

function trapdoor(look: 'shut' | 'open' | 'wreck'): LitPicture {
  const n = TRAPDOOR.size;
  const c = n / 2;
  const T = HEIGHTS.trapdoor;
  return paint(n, n, (p) => {
    if (look === 'shut') {
      // A round lid under sand, lying nearly flush, with a red pull ring.
      p.disc(c, c, 5, OUT, T.lidEdge);
      p.disc(c, c, 4, PAL.sand, T.lid);
      p.rect(c - 1, c, 2, 1, PAL.enemy, T.pull);
    } else if (look === 'open') {
      // The lid propped up behind (−x), the dark pit, two heads and a rocket tube pointing at the target (+x).
      p.rect(0, c - 5, 3, 10, OUT, T.propEdge);
      p.rect(1, c - 4, 1, 8, PAL.sand, T.prop);
      p.disc(c, c, 5, OUT, T.rim);
      p.disc(c, c, 4, PAL.hole, T.floor);
      for (const y of [c - 3, c + 1]) {
        p.rect(c - 2, y, 3, 3, OUT, T.heads);
        p.px(c - 1, y + 1, PAL.enemy, T.helmet);
      }
      p.rect(c, c - 1, 6, 2, OUT, T.tubeEdge);
      p.rect(c + 1, c - 1, 5, 1, PAL.tankHi, T.tube);
    } else {
      // The caved-in pit.
      p.disc(c, c, 5, PAL.sandDark, T.ruinRim);
      p.disc(c, c, 3, PAL.hole, T.ruinFloor);
      p.mark(c + 1, c, PAL.ember);
    }
  });
}

export function troopPictures(): Entry[] {
  const sapperCount = ENEMY_ART.sappers.squad!.soldiers;
  const counts = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  return [
    ['rifle_1', rifleman()],
    ['rifle_down', fallenRifleman()],
    ...counts(SKI_TROOPS.soldiers).map((n): Entry => [`ski_${n}`, skiTroops(n)]),
    ...counts(WEAPONS_TEAM.soldiers).map((n): Entry => [`hwt_${n}`, weaponsTeam(n)]),
    ...counts(sapperCount).flatMap((n): Entry[] => [
      [`sap_${n}`, sappers(n, true)],
      [`sapx_${n}`, sappers(n, false)],
      [`sap_set_${n}`, sappersSetting(n)],
      [`sap_climb_${n}_a`, sappersClimbing(n, 'a')],
      [`sap_climb_${n}_b`, sappersClimbing(n, 'b')],
    ]),
    ['sap_charge', chargeAlone(PAL.lampOff)],
    ['sap_charge_lit', chargeAlone(PAL.lampHot, true)],
    ['sap_charge_dead', chargeAlone(PAL.hole, false, true)],
    ['jt_ground', jumpTrooper('ground')],
    ['jt_air_a', jumpTrooper('a')],
    ['jt_air_b', jumpTrooper('b')],
    ['trap_shut', trapdoor('shut')],
    ['trap_open', trapdoor('open')],
    ['trap_wreck', trapdoor('wreck')],
  ];
}

export const FAMILY: LitFamily = {
  id: 'troops',
  title: 'The enemy’s troops',
  pictures: troopPictures,
  pending: [],
  exempt: {},
};
