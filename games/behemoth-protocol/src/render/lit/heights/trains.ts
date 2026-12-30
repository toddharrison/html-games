/**
 * The armored trains: how tall each part stands, in game pixels above the ground (the track's
 * ballast is the terrain's). Each group here joins the one `HEIGHTS` (render/lit/heights.ts).
 *
 * A train is the longest, heaviest thing the enemy has, and stands so: a box car's roof is 7.2,
 * the engine's boiler 9 and its stack 10.8 (the Class II's deck is 8, its turret 11.5; the engine's flamers stand over its stack). Each is
 * written over the ground, so a car's turret is given over the ground too, standing on the roof or
 * ring it is drawn on; only what is carried, and not drawn on a car, is given standing on nothing
 * (the riders' nest: `trainRide` says how high a car's roof is, for the view).
 */

/** What every vehicle of a train runs on: the bogies (the frame's edge round their wheels, their tread), the buffers and the coupling at each end. */
export const trainRunning = { bogieEdge: 1.8, bogie: 2.2, coupler: 2.8, buffer: 3 } as const;

/** A hulk is its car burnt out and broken down to this much of its height; the holes burnt through it lie at `hole` before that. */
export const trainWreck = { ruin: 0.6, hole: 2.4 } as const;

/**
 * The box cars (the boxcar, the troop car, the ammo car): the frame's side wall (its edge and its
 * plate), the roof (crowned: it falls `camber` to either side), the seams between plates cut
 * `seam` deep, the door guides along the wall, and what stands on the roof: the troop car's
 * ventilator hatch and its firing slits cut in, the ammo car's warning panel let in.
 */
export const trainBox = { sideEdge: 4.8, side: 5.2, roof: 7.2, troopRoof: 7.4, ammoRoof: 6.6, camber: 0.4, seam: 0.3, guide: 5.8, hatch: 7.9, slit: 6.2, panel: 0.5 } as const;

/**
 * The flat cars: the frame's edge, the deck, the sandbagged turret ring (its sandbags, its floor)
 * the autocannon car's lockers and its mount's pad, the howitzer car's well (its lip, its floor) and
 * racked shells, the rocket car's turntable, the missile car's tube racks (ribs over their bed) and
 * turntable, the mine flinger's hopper (its coaming, its floor, the mines in it, its arm and the
 * arm's pivot, the crate of mines at the tail), the shield car's counterweight and slewing ring
 * (the laser car's capacitor banks stand as the counterweight, its turntable as the slewing ring).
 * The howitzer's gun (render/lit/emplacements.ts) stands on the well: its lowest is 5.4.
 */
export const trainDeck = {
  edge: 4.2,
  deck: 4.6,
  bag: 5.8,
  ringFloor: 5,
  locker: 5.6,
  lockerTop: 6.4,
  pad: 5.2,
  lip: 4.7,
  well: 4.1,
  shell: 5.2,
  scorch: 4.4,
  plinth: 5,
  plinthTop: 5.4,
  rackBed: 5.8,
  rib: 6.2,
  coaming: 5.6,
  hopper: 4,
  mine: 4.9,
  arm: 5.4,
  armTop: 5.8,
  pivot: 5.2,
  pivotTop: 6,
  crate: 4.8,
  weight: 5.8,
  weightTop: 6.4,
  slew: 5.2,
  hub: 5.6,
} as const;

/** The ambush car with its mask off: the gun deck, the torn plates left at its corners (from `torn` to `torn` + `jag`), the rings. */
export const trainAmbush = { edge: 4, deck: 4.2, torn: 5.6, jag: 1, ring: 5, mount: 5 } as const;

/** The armored caboose: the frame's edge, the steel roof, the grooves between its bands cut `groove` deep, the spine down it, its three mounts' pads, the tail lamps. */
export const trainCaboose = { edge: 4.6, roof: 5.4, groove: 0.5, spine: 5.9, pad: 5.8, lamp: 5.6 } as const;

/** The railway gun: the long car's frame, the casemate's roof, its turntable ring, the racked shells beside it. */
export const trainRailgun = { edge: 4.2, frame: 4.6, casemate: 6.4, ring: 7, rack: 7 } as const;

/**
 * The engine: black iron and a long frame of coupled drive wheels (the wheels' edge, the rods on
 * them), the hull, the plow tapering down to its point (from `plow` at its root to `point`) and
 * the headlamp on it, the boiler (its top at its middle, its sides falling to `boilerEdge`, the
 * brass bands `band` proud), the stack and its fire down it, the brass and sand domes, the cab (its
 * roof, its hatch, the lookout slits cut in).
 */
export const trainEngine = {
  wheelEdge: 2.6,
  wheel: 3,
  rod: 3.4,
  hullEdge: 5,
  hull: 5.5,
  plow: 4.5,
  point: 2.4,
  lamp: 3.2,
  boilerEdge: 6.4,
  boiler: 9,
  band: 0.3,
  stackEdge: 10,
  stack: 10.8,
  fire: 9.6,
  brass: 9.8,
  sand: 10,
  cabEdge: 7.8,
  cab: 8.4,
  hatchEdge: 8.4,
  hatch: 8.1,
  slit: 7,
} as const;

/** The cars' turrets and mounts (over the ground, on the roof or ring each is drawn on), for each the gun turret's, the rack's, the big gun's, the autocannon mount's, the rocket rack's, the shield arm's, the engine's flamer's, the laser car's emitter's (its housing's edge and top, its cooling fins, its drum's rim and crown, its lens cap's ring and glass). */
export const trainTurrets = {
  gunFoot: 6,
  gunTop: 7.6,
  gunBarrel: 6.9,
  gunMuzzle: 7,
  rackEdge: 7.2,
  rack: 7.8,
  rackMouth: 7,
  bigFoot: 8.2,
  bigTop: 9.8,
  bigBarrel: 9.2,
  bigMuzzle: 9.4,
  autoFoot: 6,
  autoTop: 7.2,
  autoBarrel: 6.8,
  rocketEdge: 6.4,
  rocket: 7.2,
  rocketTube: 6.6,
  rocketMouth: 6,
  boom: 6.3,
  boomTop: 6.6,
  plateEdge: 8.8,
  plate: 9.2,
  plateRidge: 9.6,
  hub: 6.8,
  hubTop: 7.4,
  flamerEdge: 11,
  flamer: 11.4,
  nozzle: 11.2,
  laserFoot: 6.6,
  laserHousing: 7.2,
  laserFin: 7.6,
  laserDrumFoot: 6.8,
  laserDrum: 8,
  laserRing: 7.4,
  laserLens: 7.1,
} as const;

/** A sandbagged nest on a car's roof, standing on nothing (the view lifts it by `trainRide`): its outer rim, the gap between bags, a bag, the floor inside. */
export const trainNest = { rim: 0.3, gap: 1, bag: 1.8, floor: 0.2 } as const;

/** How high a car's roof is by the car (`TrainCarDef.id`) for the troops riding it: only the box cars carry riders (render/views/unitViews.ts). */
export const trainRide = { boxcar: trainBox.roof, troopCar: trainBox.troopRoof, ammoCar: trainBox.ammoRoof } as const;

/** A mine a flinger has thrown, lying on the ground. */
export const flungMine = { rim: 0.8, dome: 1.6 } as const;
