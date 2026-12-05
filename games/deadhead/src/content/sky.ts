// The sky (SPEC 5.10): the stars' tables and the clouds they are born in. Every number is (tuning) and provisional.
// Masses are hundredths of the sun's; times are thousands of years (kyr); map units as the sector's (1000 by 700).

/** SPEC 5.10.2: a star's class by its mass; brown dwarfs never lit. */
export type StarClass = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M' | 'brown';

/** SPEC 5.10.2: each class by its masses, how long it burns, how long it takes to settle, and how bright it is. */
export interface ClassData {
  cls: StarClass;
  /** Masses, hundredths of the sun's, inclusive. */
  mass: readonly [number, number];
  /** How long it burns on the main sequence, kyr (M dwarfs and brown dwarfs outlive the arm). */
  life: number;
  /** A protostar until this old, kyr. */
  forming: number;
  /** Its light, hundredths of the sun's: sets the habitable zone (SPEC 5.10.3). */
  light: number;
  /** Weight a system's star is drawn with, of 1000 (the map's systems are the stars with something to come for). */
  system: number;
  /** Weight a star of the deep sky is drawn with, of 1000: the chart notes the bright and the strange, so heavy stars are over-noted. */
  deep: number;
}

export const CLASSES: readonly ClassData[] = [
  { cls: 'brown', mass: [5, 7], life: 999_999_999, forming: 20_000, light: 0, system: 20, deep: 40 },
  { cls: 'M', mass: [8, 44], life: 999_999_999, forming: 60_000, light: 3, system: 200, deep: 250 },
  { cls: 'K', mass: [45, 79], life: 30_000_000, forming: 30_000, light: 35, system: 300, deep: 150 },
  { cls: 'G', mass: [80, 103], life: 10_000_000, forming: 20_000, light: 100, system: 290, deep: 120 },
  { cls: 'F', mass: [104, 139], life: 4_000_000, forming: 10_000, light: 300, system: 100, deep: 110 },
  { cls: 'A', mass: [140, 209], life: 1_500_000, forming: 3_000, light: 1_500, system: 50, deep: 110 },
  { cls: 'B', mass: [210, 1599], life: 400_000, forming: 300, light: 20_000, system: 25, deep: 140 },
  { cls: 'O', mass: [1600, 6000], life: 6_000, forming: 100, light: 300_000, system: 15, deep: 80 },
];

export const SKY = {
  /** SPEC 5.10.1: giant molecular clouds across the map, and their half-widths. */
  clouds: [1, 3] as const,
  cloudR: [70, 170] as const,
  /** Stars of the deep sky, not systems: no lanes to them, but their deaths and births mark the map (SPEC 5.10.4). */
  deep: [24, 40] as const,
  /** Births: the arm's old disc, kyr ago; the young near a cloud (the lesser of two rolls: most are younger). */
  old: [500_000, 8_000_000] as const,
  young: [0, 40_000] as const,
  /** Within this far of a cloud's edge a star is young this often in 100 (deep stars clump there: a cluster). */
  nearCloud: 80,
  youngNear: 20,
  youngFar: 3,
  /** Of a deep star's births near a cloud, this many in 100 are in a cluster's clump. */
  clustered: 60,
  /** The last share of its life (of 100) a star is a subgiant, then a giant. A supergiant from this mass. */
  subgiant: 88,
  giant: 94,
  supergiantMass: 800,
  /** A dead star (SPEC 5.10.2): a heavy one went supernova; the heaviest left a black hole. */
  supernovaMass: 800,
  blackHoleMass: 2500,
  /** Out of 100: a neutron star that is a magnetar; a giant that pulses; a second star. */
  magnetar: 20,
  pulsing: 50,
  second: 33,
  /** Flares (0-3) on young red dwarfs and K stars, under this age, kyr. */
  flareYoung: 1_000_000,
  /** How long their marks last, kyr: a planetary nebula, a supernova's shell (generous: old shells, wide and faint). */
  planetary: 1_000,
  shell: 5_000,
};

/**
 * SPEC 5.10.3: bodies by their star. An orbit's warmth is 100 at the zone's middle (`zoneAt` round a G star, by
 * the fourth root of the light so the map's orbits hold every zone); above `hot` scorched, `zone` down to `cold`
 * the zone, under `frozen` frozen. A star's light by its stage, percent of its class's.
 */
export const ORBITS = {
  zoneAt: 450,
  hot: 230,
  cold: 60,
  frozen: 25,
  /** Gas giants gather outward of this warmth: the frost line, drawn in close as the map draws everything. */
  frost: 70,
  stageLight: { protostar: 100, main: 100, subgiant: 300, giant: 10_000, supergiant: 1_000, whiteDwarf: 0, neutron: 0, blackHole: 0 } as Record<string, number>,
  /** A star must be this old (kyr) for fair ground round it. */
  settled: 1_000_000,
  /** Kinds of body by the star, weights; comets only at the outermost orbit, this often in 100. */
  kinds: {
    forming: { disc: 55, world: 30, belt: 15 },
    living: { world: 56, moon: 24, belt: 15, cluster: 5 },
    dead: { world: 40, moon: 20, belt: 30, cluster: 10 },
    brown: { world: 40, moon: 40, belt: 20 },
  } as Record<string, Record<string, number>>,
  comets: 25,
  /** A world's quality in the zone round a settled F, G, or K star; round an M dwarf or a young or A star; in the cold. */
  zoneFair: { fair: 75, marginal: 22, hostile: 3 },
  zoneHard: { marginal: 70, hostile: 30 },
  coldBand: { marginal: 85, hostile: 15 },
  /** Out of 100: a giant's zone world thawed to marginal; a world just hot of the zone still marginal. */
  thawed: 60,
  warm: 60,
};

/** SPEC 5.10.4: the regions between the systems, by what made them. */
export type RegionKind = 'dark' | 'emission' | 'reflection' | 'cluster' | 'dust' | 'shell' | 'planetary' | 'field' | 'rogue';

/**
 * SPEC 5.10.4: each region's size (map units) and density (0-100) by its kind and cause. Every number (tuning).
 * `slow`: at density 100 a stretch of the lane takes this much longer, percent of its share of the days.
 */
export const REGIONS = {
  dark: { density: [60, 95] as const },
  /** Gas lit round a young O or B star near a cloud. */
  emission: { r: [30, 60] as const, density: [40, 70] as const },
  /** Dust lit by an A star near a cloud. */
  reflection: { r: [20, 40] as const, density: [25, 45] as const },
  /** A cloud's clump of young stars, if this many were born in it. */
  cluster: { least: 3, pad: 10, density: [30, 50] as const },
  /** Filaments off each cloud: a chain of blobs reaching out from its edge (swept away inside a remnant's shell). */
  dust: { per: [0, 2] as const, blobs: [4, 7] as const, r: [14, 24] as const, density: [40, 70] as const },
  /** A supernova's shell: a ring growing and thinning with its age, from the first numbers to the second. */
  shell: { r: [20, 160] as const, density: [80, 20] as const, ring: 70 },
  /** A recently dead light star's shed skin. */
  planetary: { r: [8, 18] as const, density: [30, 50] as const },
  /** Round a neutron star: a magnetar's field reaches further than a pulsar's. */
  field: { magnetar: 45, pulsar: 25, density: [50, 80] as const },
  /** Worlds thrown out of their systems: landmarks, no effect. */
  rogue: { count: [0, 3] as const, r: 4 },
  slow: { dark: 50, dust: 40 } as Partial<Record<RegionKind, number>>,
  /** A lane passing within `near` of a black hole bends round it: `days` more. */
  bend: { near: 60, days: 2 },
  /** Cover (sight cut, of 100 at density 100) by kind: bands base where they can't be seen (SPEC 5.10.4-5.10.5). */
  cover: { dark: 80, emission: 50, field: 40, reflection: 25, cluster: 25, planetary: 25 } as Partial<Record<RegionKind, number>>,
  /** A lane is looked at in this many steps for what it crosses (a stretch's ends are percent of the lane). */
  steps: 50,
};

/**
 * SPEC 5.10.5: in transit. Wear a day in a region at density 100, tenths of a point by part (beside the parts'
 * own 1-3 a day); harm a day to anyone outside in a shell. Flares: per level (a pulsing giant's is 1), this many
 * in 100 a day, each wearing the parts by `wear` and harming anyone outside. Scrapes: a system leg where there
 * are rocks (belts, discs, clusters) with nobody at the helm, this many in 100 a day, the hull worn by `wear`.
 * Every number (tuning).
 */
/**
 * SPEC 5.11.1: the sky in motion. A body's year in days is its distance times the root of its distance over `k`
 * (an inner world at 150 goes round in about 100 days, an outer one at 1,100 in about 2,000), at least `least`;
 * a moon's the same round its world over `moonK`, at least `moonLeast`. The hours between ports are reckoned
 * again every `every` days; the course slip looks `lookAhead` days on for when two ports are next nearest.
 */
export const MOTION = {
  k: 18,
  least: 30,
  moonK: 4,
  moonLeast: 8,
  every: 5,
  lookAhead: 360,
};

/**
 * SPEC 5.11.2: weather. A flare season: `perDay` in a thousand a day for each of a star's flare points, for
 * `days`; while it lasts the flares off her hull (TRANSIT.flare) come `times` as often and the comms are dead
 * in that system. A storm over a port on a world with air: `perDay` in a thousand, for `days`; landing in one
 * wears `wear` (tenths of a point). A front on a lane that crosses a region: `perDay` in a thousand, for
 * `days`, the lane `more` days longer.
 */
export const WEATHER = {
  flare: { perDay: 8, days: [1, 3] as const, times: 6 },
  storm: { perDay: 4, days: [2, 6] as const, wear: { heatShield: 40, landingGear: 20 } as Record<string, number> },
  front: { perDay: 3, days: [15, 40] as const, more: [1, 3] as const },
};

export const TRANSIT = {
  wear: {
    shell: { sensors: 20, comms: 20 },
    dust: { hull: 10, sensors: 10 },
    emission: { sensors: 5 },
    field: { sensors: 5 },
  } as Partial<Record<RegionKind, Record<string, number>>>,
  shellHarm: 24,
  flare: { perDay: 20, wear: { sensors: 30, comms: 30 } as Record<string, number>, harm: 20 },
  scrape: { perDay: 30, wear: 20, rocks: ['belt', 'disc', 'cluster'] as readonly string[] },
};
