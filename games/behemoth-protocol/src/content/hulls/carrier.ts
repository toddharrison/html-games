import type { ChassisDef } from '../chassis';
import { CLASS2, slot, towMounts } from './class2';

/**
 * The Carrier (SPEC §5.5): a flat deck on two tread pods, three deck bays built into it down its
 * left side, each with a hangar under it, and no main gun. A light island turret at the deck's right
 * edge carries an M gun all round; a small mount on each flank and two point-defense mounts. Every
 * figure is the Class II's scaled by §5.5's ratios: capacity and armor ×1, reactor ×1.3 (for the
 * drones it keeps out), speed ×0.9. It can tow a trailer as well.
 */

export const CARRIER: ChassisDef = {
  ...CLASS2,
  id: 'carrier',
  name: 'Carrier',
  blurb: 'A flat deck with three module bays, drones in them to start, and a light island gun. No main gun.',
  // Three deck bays down the left of the deck, each with a hangar under it (a drone module flies
  // one drone more: three repair drones or sentinels, six hunters since Dec 29, 2026), starting
  // with a repair, a sentinel, and a hunter bay. The fore one is reached from ahead and the flanks,
  // the aft one from behind and the flanks, the middle one mostly through a flank.
  deckBays: [
    { at: { x: 18, y: -5 }, exposure: { frontLeft: 1, frontRight: 1, left: 0.75, right: 0.75 }, hangar: { extra: 1 }, start: 'droneBay' },
    { at: { x: 2, y: -5 }, exposure: { frontLeft: 0.25, frontRight: 0.25, left: 1, right: 1, rear: 0.25 }, hangar: { extra: 1 }, start: 'sentinelBay' },
    { at: { x: -14, y: -5 }, exposure: { left: 0.75, right: 0.75, rear: 1 }, hangar: { extra: 1 }, start: 'hunterBay' },
  ],
  // The Class II's two tread pods (its drive set, 280 t of capacity) and footprint.
  length: 64,
  width: 40,
  ground: { length: 0.8, width: 0.8 },
  // Speeds, acceleration, and braking ×0.9; the sideways speed too, which keeps the ~41° angle
  // reachable at cruise (32 × 0.87 ≈ 28).
  speed: { min: 16, cruise: 32, top: 58 },
  accel: 10,
  brake: 20,
  lateral: { maxSpeed: 29, accel: 45, jerk: 142, maxRatio: 0.87 },
  // The island: light and quick, a little quicker than the dorsal ring.
  turrets: [{ id: 'island', pivot: { x: 6, y: 10 }, traverseDegPerSec: 100, slot: 'island' }],
  // Under the deck beside the island, between the middle and aft bays.
  magazine: { hp: 40, neighbors: { island: 1, flankR: 0.5, reactor: 1, fireControl: 1, treads: 1.5 } },
  // ×1.3 throughout, the blast's reach and damage too.
  reactor: { hp: 117, output: 13, capacitor: 78, fuse: 2, blastRadius: 143, blastDamage: 520, criticalAt: 0.25 },
  hardpoints: [
    // The island turret at the deck's right edge: an M gun all round, the ring's main slot.
    slot('island', 'Island turret', 'M', 'turret', 40, { right: 2, frontRight: 1, frontLeft: 0.5, left: 0.5, rear: 0.5 }, [6, 10], [0, 180], 'island'),
    slot('flankL', 'Left flank', 'S', 'left', 30, { left: 3 }, [-4, -15], [-90, 100]),
    slot('flankR', 'Right flank', 'S', 'right', 30, { right: 3 }, [-20, 14], [90, 100]),
    // Point defense fore on the right and aft on the left, so between them they cover both ends.
    slot('pd', 'Fore point defense', 'S', 'front', 25, { frontRight: 1.5, frontLeft: 0.5, right: 0.5 }, [26, 10], [0, 180]),
    slot('pdAft', 'Aft point defense', 'S', 'rear', 25, { rear: 1.5, left: 0.5 }, [-26, -11], [0, 180]),
  ],
  anchors: {
    treads: CLASS2.anchors.treads,
    sensors: [{ x: 28, y: -7 }, { x: 28, y: 7 }],
    reactor: [{ x: -26, y: 0 }],
    fireControl: [{ x: 6, y: 5 }],
    magazine: [{ x: -8, y: 9 }],
  },
  // 96 t of guns: an autocannon on the island (LMB, as a ring's main gun), AP guns on the flanks,
  // and a PD laser at each point-defense mount; with the deck modules, 171 t of 280.
  loadout: { island: 'autocannon', flankL: 'apGuns', flankR: 'apGuns', pd: 'pdLaser', pdAft: 'pdLaser' },
  ram: 0,
  // No main gun, so no dorsal ring, coax, or twin turret; the rest as the Class II, trailers included.
  addonMounts: {
    ramPlow: { anchors: [{ x: 30, y: -9 }, { x: 31, y: 9 }, { x: 33, y: 0 }] },
    outerTreads: { widen: 8, anchors: [-18, 0, 18].flatMap((x) => [-1, 1].map((side) => ({ x, y: side * 24 }))) },
    amphibKit: { anchors: [-1, 1].map((side) => ({ x: -31, y: side * 14.5 })) },
    // On the inner tread pods: the left one level with the fore bay, the right one ahead of the island.
    sponsonL: {
      hardpoint: slot('sponsonL', 'Left sponson', 'M', 'left', 40, { left: 2.5, frontLeft: 1 }, [12, -17], [-75, 95]),
      anchors: [{ x: 12, y: -17 }],
    },
    sponsonR: {
      hardpoint: slot('sponsonR', 'Right sponson', 'M', 'right', 40, { right: 2.5, frontRight: 1 }, [20, 17], [75, 95]),
      anchors: [{ x: 20, y: 17 }],
    },
    // Hinged plates in the deck over the magazine, aft of the island.
    blowoutPanels: { anchors: [{ x: -12, y: 9 }, { x: -5, y: 9 }] },
    // On the aft deck, the aft point defense's mirror.
    ecmSuite: { anchors: [{ x: -27, y: 11 }] },
    ...towMounts(),
  },
};
