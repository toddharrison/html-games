import type { AddonId } from '../addons';
import type { AddonMount, ArmorArc, ChassisDef, DriveSetDef, HardpointSize, HardpointSlotDef, MountPosition } from '../chassis';

/** The Class II (SPEC §5.5): the starting hull, balanced. One turret, two tread pods. */

/** A hardpoint slot, shorthand for the hull files (theirs to import from here). */
export function slot(
  id: string,
  name: string,
  size: HardpointSize,
  position: MountPosition,
  hp: number,
  exposure: Partial<Record<ArmorArc, number>>,
  [x, y]: [number, number],
  [center, half]: [number, number],
  ring?: string,
): HardpointSlotDef {
  return { id, name, size, position, hp, exposure, mount: { x, y }, arc: { center, half }, ...(ring ? { ring } : {}) };
}

/** The three trailers' mounts: each hitches at `hitch` (the trailer's own parts are placed in trailer space). */
export function towMounts(hitch = { x: -32, y: 0 }): Partial<Record<AddonId, AddonMount>> {
  return { trailer: { hitch, anchors: [hitch] }, heavyTrailer: { hitch, anchors: [hitch] }, superTrailer: { hitch, anchors: [hitch] } };
}

/** Its one drive set: the two tread pods along the flanks. */
const TREADS: DriveSetDef = {
  id: 'treads',
  name: 'Treads',
  hp: 100,
  // The starting loadout weighs 245 t (88%): room for a heavier gun or two, not a full refit.
  capacity: 280,
  exposure: { frontLeft: 1, frontRight: 1, rear: 1, left: 1, right: 1 },
  anchors: [-18, 0, 18].flatMap((x) => [-1, 1].map((side) => ({ x, y: side * 14.5 }))),
};

export const CLASS2: ChassisDef = {
  id: 'class2',
  name: 'Class II',
  blurb: 'One turret on two tread pods, and room to grow. Good at everything, best at nothing.',
  drive: { kind: 'treads', noun: 'Treads', sets: [TREADS] },
  length: 64,
  width: 40,
  ground: { length: 0.8, width: 0.8 },
  speed: { min: 18, cruise: 36, top: 64 },
  accel: 11,
  brake: 22,
  // maxRatio 0.87 lets the hull angle up to ~41° off forward; maxSpeed 32 keeps that reachable
  // at cruise (36 × 0.87 ≈ 31).
  lateral: { maxSpeed: 32, accel: 45, jerk: 142, maxRatio: 0.87 },
  turrets: [{ id: 'main', pivot: { x: 4, y: 0 }, traverseDegPerSec: 75, slot: 'turret' }],
  treadHp: TREADS.hp,
  massCapacity: TREADS.capacity,
  sensorsHp: 40,
  revealRadius: 90,
  fireControl: { hp: 40, channels: 2 },
  // Aft of center under the spine rack, between the turret ring and the reactor.
  magazine: { hp: 40, neighbors: { spine: 1.5, turret: 1, reactor: 1, fireControl: 1, treads: 1.5 } },
  reactor: { hp: 90, output: 10, capacitor: 60, fuse: 2, blastRadius: 110, blastDamage: 400, criticalAt: 0.25 },
  // Each front half is as thick as a flank (user's call).
  armor: { frontLeft: 80, frontRight: 80, rear: 60, left: 80, right: 80 },
  // The reactor sits at the rear, sensors at the front, tread pods along the flanks, fire
  // control amidships under the turret (a little left of center), the magazine deep in the
  // hull aft of center (hard to reach from any side, a little easier from behind).
  internals: {
    frontLeft: { treads: 2, sensors: 2, reactor: 0.5, fireControl: 1.25, magazine: 0.3 },
    frontRight: { treads: 2, sensors: 2, reactor: 0.5, fireControl: 0.75, magazine: 0.3 },
    rear: { treads: 2, sensors: 0, reactor: 3, fireControl: 0.5, magazine: 0.6 },
    left: { treads: 4, sensors: 0.5, reactor: 1, fireControl: 0.75, magazine: 0.4 },
    right: { treads: 4, sensors: 0.5, reactor: 1, fireControl: 0.75, magazine: 0.4 },
  },
  hardpoints: [
    slot('turret', 'Turret', 'L', 'turret', 60, { frontLeft: 2, frontRight: 2, left: 1.5, right: 1.5, rear: 1 }, [4, 0], [0, 180], 'main'),
    slot('prow', 'Prow', 'M', 'front', 40, { frontLeft: 3, frontRight: 3 }, [22, 0], [0, 70]),
    slot('flankL', 'Left flank', 'S', 'left', 30, { left: 3 }, [-4, -10], [-90, 100]),
    slot('flankR', 'Right flank', 'S', 'right', 30, { right: 3 }, [-4, 10], [90, 100]),
    slot('spine', 'Spine', 'M', 'rear', 40, { rear: 2, left: 0.5, right: 0.5 }, [-13, 0], [0, 180]),
    slot('pd', 'Point defense', 'S', 'front', 25, { frontRight: 1.5, frontLeft: 0.5, right: 0.5 }, [16, 10], [0, 180]),
  ],
  anchors: {
    treads: TREADS.anchors,
    sensors: [{ x: 18, y: -7.5 }, { x: 18, y: 7.5 }],
    reactor: [{ x: -19, y: 0 }],
    fireControl: [{ x: 10, y: -4 }],
    magazine: [{ x: -8, y: 0 }],
  },
  loadout: { turret: 'heavyCannon', prow: 'autocannon', spine: 'missileRack', flankL: 'apGuns', flankR: 'apGuns', pd: 'pdLaser' },
  ram: 0,
  addonMounts: {
    ramPlow: { anchors: [{ x: 30, y: -9 }, { x: 31, y: 9 }, { x: 33, y: 0 }] },
    // A second pair of pods outside the first: the hull goes from 40 to 56 units wide.
    outerTreads: { widen: 8, anchors: [-18, 0, 18].flatMap((x) => [-1, 1].map((side) => ({ x, y: side * 24 }))) },
    // Floats along the pods and a screw at the rear of each side's (render/hulls/amphib.ts): no width of its own.
    amphibKit: { anchors: [-1, 1].map((side) => ({ x: -31, y: side * 14.5 })) },
    // Sponsons ride on the inner tread pods, ahead of the flank mounts, and cover that side
    // and a little forward.
    sponsonL: {
      hardpoint: slot('sponsonL', 'Left sponson', 'M', 'left', 40, { left: 2.5, frontLeft: 1 }, [10, -16], [-75, 95]),
      anchors: [{ x: 10, y: -16 }],
    },
    sponsonR: {
      hardpoint: slot('sponsonR', 'Right sponson', 'M', 'right', 40, { right: 2.5, frontRight: 1 }, [10, 16], [75, 95]),
      anchors: [{ x: 10, y: 16 }],
    },
    // A second turret ring raised on the aft deck over the spine, firing over the main turret.
    // A little quicker on its traverse than the main ring, so the two read as separate guns.
    dorsalRing: {
      turret: { id: 'dorsal', pivot: { x: -14, y: 0 }, traverseDegPerSec: 90, slot: 'dorsalRing' },
      hardpoint: slot('dorsalRing', 'Dorsal turret', 'L', 'turret', 60, { rear: 2, left: 1.5, right: 1.5, frontLeft: 1, frontRight: 1 }, [-14, 0], [0, 180], 'dorsal'),
      anchors: [{ x: -14, y: 0 }],
    },
    // Beside the main gun, on the turret's right cheek: it turns with the main ring and fires
    // along its facing (no traverse of its own).
    coax: {
      hardpoint: slot('coax', 'Coaxial mount', 'M', 'turret', 30, { frontLeft: 1, frontRight: 1, left: 0.5, right: 0.5, rear: 0.5 }, [10, 5], [0, 180], 'main'),
      anchors: [{ x: 10, y: 5 }],
    },
    // The main turret rebuilt wider: a second L mount on the main ring. The two guns sit either
    // side of the centerline (the main gun moves over), and a coax goes between them.
    twinTurret: {
      hardpoint: slot('twinTurret', 'Turret, 2nd gun', 'L', 'turret', 60, { frontLeft: 2, frontRight: 2, left: 1.5, right: 1.5, rear: 1 }, [4, 5], [0, 180], 'main'),
      moves: { turret: { x: 4, y: -5 }, coax: { x: 11, y: 0 } },
      anchors: [{ x: 4, y: 5 }],
    },
    // Hinged plates in the deck over the magazine.
    blowoutPanels: { anchors: [{ x: -8, y: -8 }, { x: -8, y: 8 }] },
    // A radome on the front-left deck, the point defense's mirror (aft of the turret it would sit
    // under the turret and the flank mounts).
    ecmSuite: { anchors: [{ x: 16, y: -10 }] },
    // A trailer's own parts are placed in trailer space (`TrailerAddon.bays`); the anchor is the hitch.
    ...towMounts(),
  },
};
