import type { ArmorArc, ChassisDef, DriveSetDef, HardpointSlotDef } from '../chassis';
import { slot, towMounts } from './class2';

/**
 * The Dreadnought (SPEC §5.5): colossal. Two main turret rings, fore and aft, each turning on its
 * own; a broadside battery down each flank (an M mount and three S mounts); two point-defense
 * mounts; three fire-control channels; four tread sets. Slow, with a wide turn, and a huge target,
 * but medium obstacles cost it what light ones cost a Class II. Every figure is the Class II's
 * scaled by §5.5's ratios: length and width ×1.4, capacity ×1.8, armor ×1.6, reactor and capacitor
 * ×1.4, speed ×0.7, sideways speed ×0.6. Drawn at the same camera scale, so it fills more of the
 * screen.
 */

/**
 * A tread set: one pod, fore or aft on its side (four pods, four sets), 126 t of the 504 each. A
 * set is struck through the arcs it faces: a fore pod from its front half and its side, an aft pod
 * from its side and the rear (shared with the other aft pod).
 */
function pod(id: string, name: string, fore: boolean, side: -1 | 1): DriveSetDef {
  const exposure: Record<ArmorArc, number> = { frontLeft: 0, frontRight: 0, rear: fore ? 0 : 0.5, left: side < 0 ? 1 : 0, right: side > 0 ? 1 : 0 };
  if (fore) exposure[side < 0 ? 'frontLeft' : 'frontRight'] = 1;
  return { id, name, hp: 60, capacity: 126, exposure, anchors: (fore ? [13, 33] : [-13, -33]).map((x) => ({ x, y: side * 21.5 })) };
}

const TREADS = pod('treads', 'Left fore', true, -1);
const SETS = [TREADS, pod('treadsFR', 'Right fore', true, 1), pod('treadsAL', 'Left aft', false, -1), pod('treadsAR', 'Right aft', false, 1)];

/** A broadside battery's four mounts down one flank, fore to aft: S, M, S, S. */
function battery(side: -1 | 1): HardpointSlotDef[] {
  const s = side < 0 ? 'L' : 'R';
  const name = side < 0 ? 'Left battery' : 'Right battery';
  const flank: ArmorArc = side < 0 ? 'left' : 'right';
  const front: ArmorArc = side < 0 ? 'frontLeft' : 'frontRight';
  const pos = side < 0 ? 'left' : 'right';
  const y = side * 17;
  const center = side * 90;
  return [
    slot(`batt${s}1`, `${name} S1`, 'S', pos, 30, { [flank]: 1.5, [front]: 0.5 }, [16, y], [center, 85]),
    slot(`batt${s}M`, `${name} M`, 'M', pos, 40, { [flank]: 2, [front]: 0.25 }, [2, y], [center, 80]),
    slot(`batt${s}2`, `${name} S2`, 'S', pos, 30, { [flank]: 1.5 }, [-12, y], [center, 85]),
    slot(`batt${s}3`, `${name} S3`, 'S', pos, 30, { [flank]: 1.5, rear: 0.5 }, [-28, y], [center, 85]),
  ];
}

/** The tow hitch on the stern. */
const HITCH = { x: -45, y: 0 };

export const DREADNOUGHT: ChassisDef = {
  id: 'dreadnought',
  name: 'Dreadnought',
  blurb: 'Two turrets, broadside batteries, four tread sets: it flattens what it meets. Slow, turns wide, and a huge target.',
  // The depot repairs the fore pods together and the aft pods together: two actions for the drive.
  drive: {
    kind: 'treads',
    noun: 'Treads',
    sets: SETS,
    areas: [
      { name: 'Fore treads', sets: ['treads', 'treadsFR'] },
      { name: 'Aft treads', sets: ['treadsAL', 'treadsAR'] },
    ],
  },
  // It flattens: a heavy tank or a small building costs it what a light tank costs a Class II.
  classAs: { medium: 'light' },
  // 64 × 40 → 90 × 56.
  length: 90,
  width: 56,
  ground: { length: 0.8, width: 0.8 },
  // Speeds, acceleration, and braking ×0.7.
  speed: { min: 13, cruise: 25, top: 45 },
  accel: 8,
  brake: 15,
  // Sideways speed, accel, and jerk ×0.6: slow into a turn and slow out of it. At cruise the ratio
  // (25 × 0.87 ≈ 22) is above the sideways speed, so the turn is held to 19 sideways.
  lateral: { maxSpeed: 19, accel: 27, jerk: 85, maxRatio: 0.87 },
  // The fore ring carries the heavier gun and turns a little slower than the Class II's; the aft
  // ring, slower still, so the two read as separate guns.
  turrets: [
    { id: 'fore', pivot: { x: 24, y: 0 }, traverseDegPerSec: 60, slot: 'turret' },
    { id: 'aft', pivot: { x: -20, y: 0 }, traverseDegPerSec: 50, slot: 'aftTurret' },
  ],
  treadHp: TREADS.hp,
  massCapacity: TREADS.capacity,
  sensorsHp: 40,
  revealRadius: 90,
  fireControl: { hp: 40, channels: 3 },
  // Between the turrets, under the dorsal ring's place.
  magazine: { hp: 40, neighbors: { aftTurret: 1.5, turret: 0.75, dorsalRing: 1, fireControl: 1, reactor: 0.5, treads: 1.5 } },
  // ×1.4 throughout, the blast's reach and damage too.
  reactor: { hp: 126, output: 14, capacitor: 84, fuse: 2, blastRadius: 154, blastDamage: 560, criticalAt: 0.25 },
  // ×1.6.
  armor: { frontLeft: 128, frontRight: 128, rear: 96, left: 128, right: 128 },
  // The Class II's: the reactor at the stern, sensors at the bow, the tread pods down the flanks,
  // fire control under the fore turret (left of center), the magazine deep amidships.
  internals: {
    frontLeft: { treads: 2, sensors: 2, reactor: 0.5, fireControl: 1.25, magazine: 0.3 },
    frontRight: { treads: 2, sensors: 2, reactor: 0.5, fireControl: 0.75, magazine: 0.3 },
    rear: { treads: 2, sensors: 0, reactor: 3, fireControl: 0.5, magazine: 0.6 },
    left: { treads: 4, sensors: 0.5, reactor: 1, fireControl: 0.75, magazine: 0.4 },
    right: { treads: 4, sensors: 0.5, reactor: 1, fireControl: 0.75, magazine: 0.4 },
  },
  hardpoints: [
    // The fore turret's slot keeps the Class II's id (`turret`), so what names the main turret (a
    // map event's traverse mod, `?mods=turret.traverse:N`) finds it.
    // Either main turret may go on Auto (SPEC §5.5): it aims apart from the other, for two channels.
    { ...slot('turret', 'Fore turret', 'L', 'turret', 60, { frontLeft: 2, frontRight: 2, left: 1.5, right: 1.5, rear: 0.5 }, [24, 0], [0, 180], 'fore'), autoChannels: 2 },
    { ...slot('aftTurret', 'Aft turret', 'L', 'turret', 60, { rear: 2, left: 1.5, right: 1.5, frontLeft: 0.5, frontRight: 0.5 }, [-20, 0], [0, 180], 'aft'), autoChannels: 2 },
    ...battery(-1),
    ...battery(1),
    // Point defense fore on the right and aft on the left, so between them they cover both ends.
    slot('pd', 'Fore point defense', 'S', 'front', 25, { frontRight: 1.5, frontLeft: 0.5, right: 0.5 }, [34, 12], [0, 180]),
    slot('pdAft', 'Aft point defense', 'S', 'rear', 25, { rear: 1, left: 0.5 }, [-40, -12], [0, 180]),
  ],
  anchors: {
    treads: TREADS.anchors,
    sensors: [{ x: 38, y: -7 }, { x: 38, y: 7 }],
    reactor: [{ x: -34, y: 0 }],
    fireControl: [{ x: 14, y: -4 }],
    magazine: [{ x: -6, y: 0 }],
  },
  // 444 t of 504 (88%): a titan cannon fore (LMB) and a heavy cannon aft (on Auto), an
  // autocannon in each battery's M mount (RMB), AP guns in the six S mounts, and two PD lasers.
  loadout: {
    turret: 'titanCannon',
    aftTurret: 'heavyCannon',
    battLM: 'autocannon',
    battRM: 'autocannon',
    battL1: 'apGuns',
    battL2: 'apGuns',
    battL3: 'apGuns',
    battR1: 'apGuns',
    battR2: 'apGuns',
    battR3: 'apGuns',
    pd: 'pdLaser',
    pdAft: 'pdLaser',
  },
  // The aft turret comes on Auto (the user's call, Dec 9): two of the three channels.
  startBindings: { aftTurret: 'auto' },
  ram: 0,
  // Every add-on fits it (the Lance's tail sponson is the Lance's alone).
  addonMounts: {
    ramPlow: { anchors: [{ x: 46, y: -12 }, { x: 47, y: 12 }, { x: 49, y: 0 }] },
    // A long pod outside each side's two: the hull goes from 56 to 72 units wide.
    outerTreads: { widen: 8, anchors: [-30, -10, 10, 30].flatMap((x) => [-1, 1].map((side) => ({ x, y: side * 32 }))) },
    amphibKit: { anchors: [-1, 1].map((side) => ({ x: -43, y: side * 21.5 })) },
    // On the fore tread pods, ahead of the batteries.
    sponsonL: {
      hardpoint: slot('sponsonL', 'Left sponson', 'M', 'left', 40, { left: 2.5, frontLeft: 1 }, [32, -25], [-75, 95]),
      anchors: [{ x: 32, y: -25 }],
    },
    sponsonR: {
      hardpoint: slot('sponsonR', 'Right sponson', 'M', 'right', 40, { right: 2.5, frontRight: 1 }, [32, 25], [75, 95]),
      anchors: [{ x: 32, y: 25 }],
    },
    // A third ring amidships between the two, raised to fire over both.
    dorsalRing: {
      turret: { id: 'dorsal', pivot: { x: 2, y: 0 }, traverseDegPerSec: 90, slot: 'dorsalRing' },
      hardpoint: slot('dorsalRing', 'Dorsal turret', 'L', 'turret', 60, { left: 1.5, right: 1.5, rear: 1, frontLeft: 1, frontRight: 1 }, [2, 0], [0, 180], 'dorsal'),
      anchors: [{ x: 2, y: 0 }],
    },
    // On the fore turret's right cheek.
    coax: {
      hardpoint: slot('coax', 'Coaxial mount', 'M', 'turret', 30, { frontLeft: 1, frontRight: 1, left: 0.5, right: 0.5, rear: 0.5 }, [30, 6], [0, 180], 'fore'),
      anchors: [{ x: 30, y: 6 }],
    },
    // The fore turret rebuilt for two guns either side of the centerline, the coax between them.
    twinTurret: {
      hardpoint: slot('twinTurret', 'Fore turret, 2nd gun', 'L', 'turret', 60, { frontLeft: 2, frontRight: 2, left: 1.5, right: 1.5, rear: 0.5 }, [24, 6], [0, 180], 'fore'),
      moves: { turret: { x: 24, y: -6 }, coax: { x: 31, y: 0 } },
      anchors: [{ x: 24, y: 6 }],
    },
    // Over the magazine.
    blowoutPanels: { anchors: [{ x: -6, y: -9 }, { x: -6, y: 9 }] },
    // On the fore deck, the fore point defense's mirror.
    ecmSuite: { anchors: [{ x: 34, y: -12 }] },
    ...towMounts(HITCH),
  },
};
