// The components (SPEC 8.3): seventeen in four groups. Each has its fixtures on a ship's plan (format.ts),
// a condition, and an effect when it weakens. Before M3 only the drive's fault and the helm do anything.

import type { ComponentId, FixtureKind } from './format.ts';

export const COMPONENT_GROUPS: { id: string; components: ComponentId[] }[] = [
  { id: 'drivePower', components: ['drive', 'reactor', 'power', 'cooling', 'fuel'] },
  { id: 'flight', components: ['helm', 'thrusters', 'liftEngines', 'airframe', 'heatShield', 'landingGear'] },
  { id: 'systems', components: ['lifeSupport', 'sensors', 'comms', 'dockingCollar'] },
  { id: 'hullCargo', components: ['hull', 'cargoGear'] },
];

/** Every component, in the groups' order. */
export const COMPONENTS: ComponentId[] = COMPONENT_GROUPS.flatMap((g) => g.components);

/** The hull is the whole ship: it has no fixture of its own. Every other component needs at least one. */
export const NEEDS_FIXTURES: ComponentId[] = COMPONENTS.filter((c) => c !== 'hull');

/** The component a new fixture of each kind usually belongs to (the ship builder's default). */
export const KIND_COMPONENT: Partial<Record<FixtureKind, ComponentId>> = {
  helm: 'helm',
  console: 'comms',
  breakers: 'power',
  board: 'power',
  sensorRack: 'sensors',
  gearWell: 'landingGear',
  scrubber: 'lifeSupport',
  waterTank: 'lifeSupport',
  airPlant: 'lifeSupport',
  reactor: 'reactor',
  drive: 'drive',
  crane: 'cargoGear',
  cargoHatch: 'cargoGear',
  pump: 'cargoGear',
  cargoTank: 'cargoGear',
  winch: 'cargoGear',
  towHitch: 'cargoGear',
  heatShield: 'heatShield',
  thruster: 'thrusters',
  liftEngine: 'liftEngines',
  wing: 'airframe',
  elevon: 'airframe',
  fuelTank: 'fuel',
  radiator: 'cooling',
  sensorMast: 'sensors',
  commsMast: 'comms',
  beacon: 'comms',
  derrick: 'cargoGear',
  collar: 'dockingCollar',
  bell: 'drive',
};

/** Kinds a person stands on rather than walks round (a seat, a locker, a bench): new ones are 'o'. */
export const STANDABLE_KINDS: FixtureKind[] = ['desk', 'locker', 'shelf', 'medCabinet', 'crane', 'bench', 'toolChest', 'lock', 'hatch', 'tiedown', 'cargoHatch'];
