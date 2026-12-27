import type { ChassisDef, DriveSetDef } from '../chassis';
import { CLASS2, slot, towMounts } from './class2';

/**
 * The Lance (SPEC §5.5): a wedge with no turret. Seven guns face forward, each swinging to the cursor
 * only inside its own arc, narrow on the centerline and wider outward, so steering is aiming. The
 * heaviest front of any hull, thin flanks, a thin rear, and a ram prow from the start (the plow,
 * built in). Every figure is the Class II's scaled by §5.5's ratios: front ×1.5, flanks ×0.75, rear
 * ×0.5, a little faster ahead and quicker into a turn.
 */

/**
 * Its one drive set: two tread pods under the wedge's broad stern, shorter than the Class II's (the
 * nose runs on past them). It carries more, for its seven guns and the prow: the starting loadout and
 * the prow weigh 365 t (88%), as the Class II's 245 t is of its 280. 350 t until Dec 10, 2026, when
 * the shoulders went from S mounts to M and the rating rose to keep that share.
 */
const TREADS: DriveSetDef = {
  id: 'treads',
  name: 'Treads',
  hp: 100,
  capacity: 415,
  exposure: { frontLeft: 1, frontRight: 1, rear: 1, left: 1, right: 1 },
  anchors: [-26, -8, 10].flatMap((x) => [-1, 1].map((side) => ({ x, y: side * 15 }))),
};

export const LANCE: ChassisDef = {
  ...CLASS2,
  id: 'lance',
  name: 'Lance',
  blurb: 'A ramming wedge with no turret: seven guns face forward, so steering is aiming. Thin and blind behind.',
  drive: { kind: 'treads', noun: 'Treads', sets: [TREADS] },
  builtIn: ['ramPlow'],
  // The Class II's footprint: the wedge is as long, and as wide across its stern.
  length: 64,
  width: 40,
  ground: { length: 0.8, width: 0.8 },
  // About 8% faster ahead (36 → 39 at cruise), and a quarter quicker into a turn (lateral accel and
  // jerk); maxSpeed 34 keeps the ~41° angle reachable at cruise (39 × 0.87 ≈ 34).
  speed: { min: 19, cruise: 39, top: 69 },
  accel: 12,
  brake: 22,
  lateral: { maxSpeed: 34, accel: 56, jerk: 178, maxRatio: 0.87 },
  turrets: [],
  treadHp: TREADS.hp,
  massCapacity: TREADS.capacity,
  // The magazine under the aft deck, between the shoulder guns and the reactor.
  magazine: { hp: 40, neighbors: { reactor: 1.5, fireControl: 1, treads: 1.5, shoulderL: 0.5, shoulderR: 0.5, pd: 1 } },
  // Front ×1.5, flanks ×0.75, rear ×0.5 (SPEC §5.5).
  armor: { frontLeft: 120, frontRight: 120, rear: 30, left: 60, right: 60 },
  hardpoints: [
    // The arcs widen from the centerline out (SPEC §5.5): the casemate ±15°, the bows 10° across the
    // centerline to 46° out on their own side, the faces 20° across to 68° out, the shoulders 10°
    // across to 90° out, straight abeam. The 10° across is what lets a bow or shoulder, off to one
    // side, bear on a target on the hull's centerline from about 60 out.
    // The casemate: the main gun low on the centerline of the glacis, in a fixed housing.
    slot('casemate', 'Casemate', 'L', 'front', 60, { frontLeft: 2, frontRight: 2 }, [12, 0], [0, 15]),
    // A medium mount on each face of the wedge, behind the casemate.
    slot('faceL', 'Left face', 'M', 'front', 40, { frontLeft: 2.5, left: 0.5 }, [0, -10], [-24, 44]),
    slot('faceR', 'Right face', 'M', 'front', 40, { frontRight: 2.5, right: 0.5 }, [0, 10], [24, 44]),
    // A small mount at each bow.
    slot('bowL', 'Left bow', 'S', 'front', 30, { frontLeft: 2 }, [20, -5], [-18, 28]),
    slot('bowR', 'Right bow', 'S', 'front', 30, { frontRight: 2 }, [20, 5], [18, 28]),
    // A medium mount at each shoulder, where the wedge is widest (small mounts until Dec 10, 2026:
    // the user's call from play, SPEC §15 "Playtest notes (Dec 10)").
    slot('shoulderL', 'Left shoulder', 'M', 'front', 40, { left: 2, frontLeft: 0.5 }, [-6, -12], [-40, 50]),
    slot('shoulderR', 'Right shoulder', 'M', 'front', 40, { right: 2, frontRight: 0.5 }, [-6, 12], [40, 50]),
    // Point defense on the aft deck, all round.
    slot('pd', 'Point defense', 'S', 'rear', 25, { rear: 1.5, left: 0.5, right: 0.5 }, [-19, -9], [0, 180]),
  ],
  anchors: {
    treads: TREADS.anchors,
    sensors: [{ x: 25, y: -2.5 }, { x: 25, y: 2.5 }],
    reactor: [{ x: -21, y: 0 }],
    fireControl: [{ x: 4, y: -3 }],
    magazine: [{ x: -10, y: 0 }],
  },
  // 330 t of guns. The arc projector is its main gun (each hull starts with its own, SPEC §5.5).
  loadout: {
    casemate: 'arcProjector',
    faceL: 'autocannon',
    faceR: 'missileRack',
    bowL: 'apGuns',
    bowR: 'apGuns',
    shoulderL: 'autocannon',
    shoulderR: 'autocannon',
    pd: 'pdLaser',
  },
  ram: 0,
  // No ring, so no dorsal ring, coax, or twin turret; the flank sponsons aren't sold to it (the tail
  // sponson is its own).
  addonMounts: {
    // The prow: built in (`builtIn`), the plow's blade over the nose.
    ramPlow: { anchors: [{ x: 30, y: -4 }, { x: 30, y: 4 }, { x: 33, y: 0 }] },
    outerTreads: { widen: 8, anchors: [-26, -8, 10].flatMap((x) => [-1, 1].map((side) => ({ x, y: side * 24 }))) },
    amphibKit: { anchors: [-1, 1].map((side) => ({ x: -38, y: side * 9.5 })) },
    // One M mount on the stern, over the hitch, covering the rear half-circle.
    tailSponson: {
      hardpoint: slot('tailSponson', 'Tail sponson', 'M', 'rear', 40, { rear: 3 }, [-29, 0], [180, 90]),
      anchors: [{ x: -29, y: 0 }],
    },
    blowoutPanels: { anchors: [{ x: -10, y: -5 }, { x: -10, y: 5 }] },
    // On the aft deck, the point defense's mirror.
    ecmSuite: { anchors: [{ x: -19, y: 9 }] },
    ...towMounts(),
  },
};
