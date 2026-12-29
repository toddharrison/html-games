import type { ArmorArc, ChassisDef, DriveSetDef } from '../chassis';
import { CLASS2, slot } from './class2';

/**
 * The Skimmer (SPEC §5.5): a hull on a cushion of air inside four skirt sections, in place of tread
 * pods. Every figure is set against the Class II's, as §5.5 gives it: cruise and top ×1.35, minimum
 * ×1.3, capacity ×0.67, armor ×0.6. It skims deep water, ice, drifts, and dunes for nothing and sets
 * off no pressure mine (sim/collision.ts, sim/hazards.ts read `drive.kind`), and it can't crush:
 * everything bigger than the trivial class costs it a class more (`classAs`).
 */

/** A skirt section: a quarter of the ring round the hull, hit on its own, exposed most to the arcs at its corner. */
function skirt(id: string, name: string, exposure: Record<ArmorArc, number>, anchors: [number, number][]): DriveSetDef {
  // Four sections carry 192 t between them (×0.69), exactly the starting load, so the stock hull needs
  // no lift (the user, Dec 26, 2026: "starting lift sufficient for it's default load, without power";
  // SPEC §15 "The Skimmer's skirts carry its start (Dec 26)"). 188 t (×0.67) from Dec 10, 2026, when the
  // cupola and the ballistic launcher came and the rating rose to keep the starting loadout at the share
  // of it that it was; 156 t (×0.557) before. They hold 150 integrity between them, half again the Class
  // II's 100 (the user, Dec 26, 2026: "skirts that are 50% tougher than now"; 25 a section before, SPEC
  // §15 "The Skimmer's skirts 50% tougher (Dec 26)").
  return { id, name, hp: 37.5, capacity: 48, exposure, anchors: anchors.map(([x, y]) => ({ x, y })) };
}

/** Fore left first: the first set's id is always `treads` (the core component). */
const SKIRTS: DriveSetDef[] = [
  skirt('treads', 'Left fore skirt', { frontLeft: 3, frontRight: 1, rear: 0.5, left: 2, right: 0.5 }, [[22, -14], [8, -17]]),
  skirt('skirtFR', 'Right fore skirt', { frontLeft: 1, frontRight: 3, rear: 0.5, left: 0.5, right: 2 }, [[22, 14], [8, 17]]),
  skirt('skirtAL', 'Left aft skirt', { frontLeft: 0.5, frontRight: 0.5, rear: 2, left: 2, right: 0.5 }, [[-8, -17], [-22, -14]]),
  skirt('skirtAR', 'Right aft skirt', { frontLeft: 0.5, frontRight: 0.5, rear: 2, left: 0.5, right: 2 }, [[-8, 17], [-22, 14]]),
];
const FIRST = SKIRTS[0]!;

export const SKIMMER: ChassisDef = {
  ...CLASS2,
  id: 'skimmer',
  name: 'Skimmer',
  blurb: "Skirts for treads: the fastest, it skims water, ice, and mines, and slides through a turn. It can't crush, and it's the lightest.",
  drive: { kind: 'skirts', noun: 'Skirts', sets: SKIRTS },
  // Anything bigger than the trivial class costs it one class more (SPEC §4.2): rubble (below light)
  // as light, light as medium, medium and tank traps (a medium obstacle) as heavy.
  classAs: { rubble: 'light', light: 'medium', medium: 'heavy', trap: 'heavy' },
  // A size down from the Class II's 64 × 40.
  length: 58,
  width: 36,
  ground: { length: 0.8, width: 0.8 },
  speed: { min: 23, cruise: 49, top: 86 },
  // Quick off the mark; it brakes on air, so a little softer than the Class II.
  accel: 14,
  brake: 18,
  // The drift: half the Class II's sideways push, building and easing off at under half its rate, so
  // it's slow into a slide and slow out of one; once going, a third faster sideways (43 × 0.87 of
  // its cruise, the same ~41° of heading at most).
  lateral: { maxSpeed: 43, accel: 24, jerk: 55, maxRatio: 0.87 },
  // A hovercraft's slide (the user, Dec 28, 2026: "let's introduce some drift"; SPEC §15 "The Skimmer
  // drifts (Dec 28)"): the steering turns the nose and the course follows half a second behind, so a
  // full turn at cruise leads by about 10° and it slides about 20 units further on after letting go.
  drift: 0.5,
  turrets: [{ id: 'main', pivot: { x: 4, y: 0 }, traverseDegPerSec: 75, slot: 'turret' }],
  treadHp: FIRST.hp,
  massCapacity: FIRST.capacity,
  // The cushion lifts more on reactor output (SPEC §5.5): 1 power a second per 10 t over the skirts'
  // rating, to 60% over it. First guesses (§15 "The Skimmer's lift (Dec 9)").
  lift: { tonsPerPower: 10, ceiling: 0.6 },
  // The magazine sits under the spine rack, between the turret ring and the reactor.
  magazine: { hp: 40, neighbors: { spine: 1.5, turret: 1, reactor: 1, fireControl: 1, treads: 1.5 } },
  armor: { frontLeft: 48, frontRight: 48, rear: 36, left: 48, right: 48 },
  // One turret with a cupola on its roof, a spine rack, a small mount on each flank, point defense (SPEC §5.5).
  hardpoints: [
    slot('turret', 'Turret', 'L', 'turret', 60, { frontLeft: 2, frontRight: 2, left: 1.5, right: 1.5, rear: 1 }, [4, 0], [0, 180], 'main'),
    // A small mount on the turret's roof, at the ring's pivot: it isn't on the ring (it turns on its
    // own, all round, wherever the main gun points), and it's the highest thing on the hull, so
    // every side reaches it a little (the user's call from play, Dec 10, 2026).
    slot('cupola', 'Cupola', 'S', 'turret', 25, { frontLeft: 0.75, frontRight: 0.75, left: 0.75, right: 0.75, rear: 0.75 }, [4, 0], [0, 180]),
    slot('flankL', 'Left flank', 'S', 'left', 30, { left: 3 }, [-6, -11], [-90, 100]),
    slot('flankR', 'Right flank', 'S', 'right', 30, { right: 3 }, [-6, 11], [90, 100]),
    slot('spine', 'Spine', 'M', 'rear', 40, { rear: 2, left: 0.5, right: 0.5 }, [-14, 0], [0, 180]),
    slot('pd', 'Point defense', 'S', 'front', 25, { frontRight: 1.5, frontLeft: 0.5, right: 0.5 }, [15, 9], [0, 180]),
  ],
  anchors: {
    treads: FIRST.anchors,
    sensors: [{ x: 21, y: -5 }, { x: 21, y: 5 }],
    // Between the two lift fans at the stern.
    reactor: [{ x: -21, y: 0 }],
    fireControl: [{ x: 9, y: -4 }],
    magazine: [{ x: -9, y: 0 }],
  },
  // The siege howitzer is its main gun (each hull starts with its own, SPEC §5.5; the user's call,
  // Dec 26, 2026); AP guns on both flanks and in the cupola, the Class II's point defense: 192 t of
  // 192, exactly the skirts' rating, so the lift draws nothing. The spine is left for the depot.
  // Dec 10 to Dec 26 the turret held the ballistic missile launcher (182 t of 188, 97%), which opening
  // the hull still authorizes (SPEC §9.2 "A hull brings its guns").
  loadout: { turret: 'siegeHowitzer', cupola: 'apGuns', pd: 'pdLaser', flankL: 'apGuns', flankR: 'apGuns' },
  authorizes: ['ballisticMissile'],
  // No ram plow, outboard treads, trailer, dorsal ring, or twin turret (SPEC §5.5).
  addonMounts: {
    // Sponsons ride on the skirts' shoulders, ahead of the flank mounts.
    sponsonL: {
      hardpoint: slot('sponsonL', 'Left sponson', 'M', 'left', 40, { left: 2.5, frontLeft: 1 }, [9, -15], [-75, 95]),
      anchors: [{ x: 9, y: -15 }],
    },
    sponsonR: {
      hardpoint: slot('sponsonR', 'Right sponson', 'M', 'right', 40, { right: 2.5, frontRight: 1 }, [9, 15], [75, 95]),
      anchors: [{ x: 9, y: 15 }],
    },
    coax: {
      hardpoint: slot('coax', 'Coaxial mount', 'M', 'turret', 30, { frontLeft: 1, frontRight: 1, left: 0.5, right: 0.5, rear: 0.5 }, [10, 5], [0, 180], 'main'),
      anchors: [{ x: 10, y: 5 }],
    },
    blowoutPanels: { anchors: [{ x: -9, y: -6 }, { x: -9, y: 6 }] },
    ecmSuite: { anchors: [{ x: 15, y: -9 }] },
  },
};
