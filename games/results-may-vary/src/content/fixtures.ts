// The fixture kinds (SPEC 6.3, 6.8): what stands in the base's open cells. In this build only the workbench, the
// console, and the bed answer `use`; a ladder is climbed, not used; doors, the bulkhead, and the hatch stand in
// open cells and never block a body; the device rack holds devices, reached from the workbench (SPEC 6.3, 7.4);
// every other fixture is drawn and named only.

export const FIXTURE_KINDS = [
  'workbench',
  'splicer',
  'freezer',
  'ratRack',
  'bed',
  'desk',
  'chalkboard',
  'sign',
  'console',
  'window',
  'scale',
  'door',
  'bulkhead',
  'cabinet',
  'partsRack',
  'coldStore',
  'vatSmall',
  'vatLarge',
  'burner',
  'fuseBoard',
  'penGate',
  'trough',
  'ladder',
  'hatch',
  'mooring',
  'launch',
  'turbine',
  'fishTrap',
  'lamp',
  'lever',
  'intercom',
  'fan',
  'deviceRack',
] as const;
export type FixtureKind = (typeof FIXTURE_KINDS)[number];

/** The fixtures that answer `use` in this build. */
export const USABLE: readonly FixtureKind[] = ['workbench', 'console', 'bed'];
