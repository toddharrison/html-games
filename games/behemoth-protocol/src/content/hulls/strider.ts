import type { ArmorArc, ChassisDef, DriveSetDef } from '../chassis';
import { CLASS2, slot } from './class2';

/**
 * The Strider (SPEC §5.5): a body slung between four legs, in place of tread pods. Every figure is
 * set against the Class II's, as §5.5 gives it: capacity ×0.8, armor ×0.7, the Class II's speeds on open
 * ground, sidestep ×1.5. It steps over what a tracked hull plows through or is turned aside by,
 * crushes only under a foot, and fires over low cover (sim/strider.ts, which reads `drive.kind`).
 */

/**
 * A leg: hit on its own, exposed most to the arcs at its corner. Its first anchor is its **foot**
 * (where the sim puts its pad, `LEGS.footPad`, for crushing and mines), its second the knee.
 * Four carry 224 t between them (×0.8) and hold the Class II's 100 integrity between them. 200 t
 * (×0.71) until Dec 10, 2026, when the cupola and the heavy laser came and the rating rose to keep
 * the starting loadout at the share of it that it was (SPEC §15 "Playtest notes (Dec 10)").
 */
function leg(id: string, name: string, exposure: Record<ArmorArc, number>, sx: number, sy: number): DriveSetDef {
  return { id, name, hp: 25, capacity: 56, exposure, anchors: [{ x: sx * 19, y: sy * 15 }, { x: sx * 16, y: sy * 18 }] };
}

/** Fore left first: the first set's id is always `treads` (the core component). */
const LEGS: DriveSetDef[] = [
  leg('treads', 'Left fore leg', { frontLeft: 3, frontRight: 1, rear: 0.5, left: 2, right: 0.5 }, 1, -1),
  leg('legFR', 'Right fore leg', { frontLeft: 1, frontRight: 3, rear: 0.5, left: 0.5, right: 2 }, 1, 1),
  leg('legAL', 'Left aft leg', { frontLeft: 0.5, frontRight: 0.5, rear: 2, left: 2, right: 0.5 }, -1, -1),
  leg('legAR', 'Right aft leg', { frontLeft: 0.5, frontRight: 0.5, rear: 2, left: 0.5, right: 2 }, -1, 1),
];
const FIRST = LEGS[0]!;

export const STRIDER: ChassisDef = {
  ...CLASS2,
  id: 'strider',
  name: 'Strider',
  blurb: 'Four legs for treads: it steps over rubble, rock, and rivers, and fires over low walls. Light, it crushes almost nothing and tows nothing.',
  drive: { kind: 'legs', noun: 'Legs', sets: LEGS },
  // Its feet reach out past a body 40 × 22; the box round them is a size down from the Class II's 64 × 40.
  length: 54,
  width: 40,
  ground: { length: 0.8, width: 0.8 },
  // The Class II's on open ground.
  speed: { min: 18, cruise: 36, top: 64 },
  accel: 11,
  brake: 22,
  // The quickest sidestep: ×1.5 the Class II's sideways speed, push, and jerk. maxRatio 1.33 lets the
  // 48 be reached at cruise (36 × 1.33), so it crabs up to ~53° off forward where the Class II holds ~41°.
  lateral: { maxSpeed: 48, accel: 68, jerk: 213, maxRatio: 1.33 },
  turrets: [{ id: 'main', pivot: { x: 6, y: 0 }, traverseDegPerSec: 75, slot: 'turret' }],
  treadHp: FIRST.hp,
  massCapacity: FIRST.capacity,
  // The magazine sits under the turret ring, ahead of the deck bay.
  magazine: { hp: 40, neighbors: { turret: 1.5, reactor: 1, fireControl: 1, treads: 1 } },
  // ×0.7 the Class II's on every face.
  armor: { frontLeft: 56, frontRight: 56, rear: 42, left: 56, right: 56 },
  // One turret with a cupola on its roof, a chin mount, a small mount on each flank, point defense (SPEC §5.5).
  hardpoints: [
    slot('turret', 'Turret', 'L', 'turret', 60, { frontLeft: 2, frontRight: 2, left: 1.5, right: 1.5, rear: 1 }, [6, 0], [0, 180], 'main'),
    // A small mount on the turret's roof, at the ring's pivot: it isn't on the ring (it turns on its
    // own, all round, wherever the main gun points), and it's the highest thing on the hull, so
    // every side reaches it a little (the user's call from play, Dec 10, 2026).
    slot('cupola', 'Cupola', 'S', 'turret', 25, { frontLeft: 0.75, frontRight: 0.75, left: 0.75, right: 0.75, rear: 0.75 }, [6, 0], [0, 180]),
    slot('chin', 'Chin', 'M', 'front', 40, { frontLeft: 3, frontRight: 3 }, [19, 0], [0, 70]),
    slot('flankL', 'Left flank', 'S', 'left', 30, { left: 3 }, [-2, -10], [-90, 100]),
    slot('flankR', 'Right flank', 'S', 'right', 30, { right: 3 }, [-2, 10], [90, 100]),
    // Point defense on the aft deck's right corner, the ECM radome's mirror.
    slot('pd', 'Point defense', 'S', 'rear', 25, { rear: 1.5, right: 0.5 }, [-14, 7], [0, 180]),
  ],
  anchors: {
    treads: FIRST.anchors,
    sensors: [{ x: 17, y: -4 }, { x: 17, y: 4 }],
    reactor: [{ x: -17, y: 0 }],
    fireControl: [{ x: 10, y: -4 }],
    magazine: [{ x: -4, y: 0 }],
  },
  // The heavy laser is its main gun (each hull starts with its own, SPEC §5.5); an autocannon in the
  // chin, AP guns on both flanks and in the cupola, the Class II's point defense: 212 t of 224 (95%),
  // over the 85–90% the others start at so it starts even on both sides.
  loadout: { turret: 'heavyLaser', cupola: 'apGuns', chin: 'autocannon', pd: 'pdLaser', flankL: 'apGuns', flankR: 'apGuns' },
  // One deck bay on its back, behind the turret, empty at the start, with no hangar: reached through
  // the flanks and the rear.
  deckBays: [{ at: { x: -9, y: 0 }, exposure: { frontLeft: 0.25, frontRight: 0.25, left: 0.75, right: 0.75, rear: 0.75 } }],
  // No ram plow, outboard treads, or trailer (SPEC §5.5), and no dorsal ring: the deck bay has its back.
  addonMounts: {
    // Sponsons hang off the body's sides between the fore and aft legs.
    sponsonL: {
      hardpoint: slot('sponsonL', 'Left sponson', 'M', 'left', 40, { left: 2.5, frontLeft: 1 }, [2, -13], [-75, 95]),
      anchors: [{ x: 2, y: -13 }],
    },
    sponsonR: {
      hardpoint: slot('sponsonR', 'Right sponson', 'M', 'right', 40, { right: 2.5, frontRight: 1 }, [2, 13], [75, 95]),
      anchors: [{ x: 2, y: 13 }],
    },
    coax: {
      hardpoint: slot('coax', 'Coaxial mount', 'M', 'turret', 30, { frontLeft: 1, frontRight: 1, left: 0.5, right: 0.5, rear: 0.5 }, [12, 5], [0, 180], 'main'),
      anchors: [{ x: 12, y: 5 }],
    },
    twinTurret: {
      hardpoint: slot('twinTurret', 'Turret, 2nd gun', 'L', 'turret', 60, { frontLeft: 2, frontRight: 2, left: 1.5, right: 1.5, rear: 1 }, [6, 5], [0, 180], 'main'),
      moves: { turret: { x: 6, y: -5 }, coax: { x: 13, y: 0 } },
      anchors: [{ x: 6, y: 5 }],
    },
    // Either side of the deck bay's hatch.
    blowoutPanels: { anchors: [{ x: -9, y: -7 }, { x: -9, y: 7 }] },
    // On the aft deck's left corner, the point defense's mirror.
    ecmSuite: { anchors: [{ x: -14, y: -7 }] },
  },
};
