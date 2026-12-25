import type { BiomeId } from '../content/biomes';
import { hashSeed } from '../sim/rng';
import { PAL } from './palette';

/**
 * A battle's look (SPEC §4.6 "Looks"): the season, or its counterpart in a biome without seasons,
 * picked from the terrain seed. It recolors the biome's tiles and sets how the open ground is painted
 * (render/views/ground.ts): three ground tones laid out in big patches, bare patches, the river banks,
 * and the scattered detail. Cosmetic only: the sim never sees it.
 */

/** A ground color with its speckle: [base, light, dark]. */
export type Ramp = readonly [base: string, light: string, dark: string];

/** Small details stamped on open ground (render/views/ground.ts `DECALS`). */
export type DecalKind = 'tuft' | 'flowers' | 'stones' | 'scuff' | 'shrub' | 'scorch';

export interface Look {
  id: string;
  /** Shown in the dev overlay and the title's attract-mode caption. */
  name: string;
  /**
   * Ground tones: the first is the biome's ground (it also becomes `grass`/`grassLight`/`grassDark`
   * in the tile palette, so dunes and tank traps match it); the second fills the low patches of the
   * tone noise and the third the high ones.
   */
  tones: readonly [Ramp, Ramp, Ramp];
  /** Bare patches (mud, gravel, tundra, slabs) and how much of the ground they cover (0 to ~0.3). */
  bare: Ramp;
  bareCover: number;
  /** River and lake banks. */
  bank: Ramp;
  /** Flower and leaf colors for `flowers` decals and leaf litter at forest edges. */
  accents: readonly string[];
  /** Decals per open tile on average (clustered by noise), and how often each kind turns up. */
  decalDensity: number;
  decals: Partial<Record<DecalKind, number>>;
  /** Chance a stretch of three chunks has an old set of tank ruts wandering through it. */
  ruts: number;
  /** Tile palette overrides on top of the biome's (canopy colors in autumn, red sandstone, …). */
  pal?: Partial<Pal>;
  /**
   * The green along a river where the biome's own rivers are dry (the desert's: SPEC §W2, "real rivers
   * in both"): only a river battle has water there, so open ground near water or shallows is that
   * river's bank. `near` by the water, `far` out to where it gives way to the sand (render/views/ground.ts
   * `VERGE` has the widths), and the decals the green grows in place of the look's own. A look without
   * it paints its rivers' banks as it always has.
   */
  verge?: Verge;
}

/** A look's river green (`Look.verge`). */
export interface Verge {
  near: Ramp;
  far: Ramp;
  decalDensity: number;
  decals: Partial<Record<DecalKind, number>>;
}

/**
 * The desert's river green: reeds and grass by the water (the desert's own palm green, a little
 * fresher), olive scrub grass past it (its lawn's colours), and tufts and bushes thick in it. The same
 * in every desert look: the plants are the river's, not the sand's.
 */
const DESERT_VERGE: Verge = {
  near: ['#5c7032', '#748a40', '#4a5a28'],
  far: ['#7c8442', '#949c52', '#646a34'],
  decalDensity: 0.9,
  decals: { tuft: 4, shrub: 2 },
};

export const LOOKS: Record<BiomeId, readonly Look[]> = {
  temperate: [
    {
      id: 'spring',
      name: 'Spring',
      tones: [
        ['#4a6b2c', '#5a7d36', '#3e5c25'],
        ['#3a6630', '#4a783a', '#305728'],
        ['#64823a', '#749244', '#56722f'],
      ],
      bare: ['#5a4a32', '#6a5a3e', '#46392a'],
      bareCover: 0.07,
      bank: ['#7a6a48', '#8e7e58', '#5e5038'],
      accents: ['#ece8d4', '#e8cf4a', '#c58ad6'],
      decalDensity: 0.45,
      decals: { flowers: 5, tuft: 3, shrub: 1, stones: 0.5 },
      ruts: 0.35,
      pal: { canopy: '#356a2a', canopyLight: '#4e873a', canopyHi: '#6fa64c', cropA: '#7c9a3c', cropB: '#5e8a34' },
    },
    {
      id: 'summer',
      name: 'Summer',
      tones: [
        ['#3f5b2c', '#4b6a33', '#354d26'],
        ['#6a6a33', '#7a7a3e', '#58582b'],
        ['#30502a', '#3c5e31', '#294524'],
      ],
      bare: ['#6b5a3a', '#7b6a48', '#574a30'],
      bareCover: 0.1,
      bank: ['#a89468', '#bba77a', '#8c7a54'],
      accents: ['#e8cf4a', '#ece8d4'],
      decalDensity: 0.35,
      decals: { tuft: 4, flowers: 1.5, shrub: 1.5, stones: 1, scuff: 1 },
      ruts: 0.5,
    },
    {
      id: 'autumn',
      name: 'Autumn',
      tones: [
        ['#5c5a30', '#6a6838', '#4c4a28'],
        ['#7a5428', '#8e6430', '#62421f'],
        ['#86783a', '#988a48', '#6e622f'],
      ],
      bare: ['#5a4630', '#6a553c', '#463626'],
      bareCover: 0.12,
      bank: ['#6e5a3e', '#7e6a4a', '#56462f'],
      accents: ['#c8642a', '#a8382a', '#d8a838'],
      decalDensity: 0.4,
      decals: { flowers: 3, tuft: 3, scuff: 1, stones: 1 },
      ruts: 0.5,
      pal: {
        canopyShadow: '#3a2414',
        canopy: '#8a4a1e',
        canopyLight: '#b0662a',
        canopyHi: '#d8a440',
        cropA: '#a89a48',
        cropB: '#8a7a3a',
        cropDark: '#6a5a2a',
      },
    },
  ],
  arctic: [
    {
      id: 'deepSnow',
      name: 'Deep snow',
      tones: [
        ['#dce4ea', '#f0f5f8', '#c0ccd5'],
        ['#c2d0dc', '#d6e2ea', '#a6b6c4'],
        ['#eaf0f4', '#ffffff', '#d2dce2'],
      ],
      bare: ['#7d7c76', '#93918a', '#5f605c'],
      bareCover: 0.03,
      bank: ['#b4ccd8', '#d6e8f0', '#92aebe'],
      accents: ['#ffffff'],
      decalDensity: 0.15,
      decals: { stones: 2, tuft: 1 },
      ruts: 0.4,
    },
    {
      id: 'windswept',
      name: 'Windswept',
      tones: [
        ['#c8d2da', '#dde5ea', '#aab8c4'],
        ['#a4b2c0', '#b8c6d2', '#8a98a8'],
        ['#9aa29e', '#b0b6b2', '#7e8682'],
      ],
      bare: ['#6a6860', '#7e7c72', '#545249'],
      bareCover: 0.14,
      bank: ['#a8c2d0', '#c8dce6', '#86a2b4'],
      accents: ['#ffffff'],
      decalDensity: 0.3,
      decals: { stones: 4, scuff: 1 },
      ruts: 0.3,
    },
    {
      id: 'thaw',
      name: 'Thaw',
      tones: [
        ['#d0d8de', '#e6ecf0', '#b0bcc6'],
        ['#a6acae', '#babfc2', '#8a9092'],
        ['#7a7058', '#8c826a', '#625a46'],
      ],
      bare: ['#5a5040', '#6a604e', '#463e32'],
      bareCover: 0.24,
      bank: ['#6e6452', '#80766a', '#564e40'],
      accents: ['#8a7a4a'],
      decalDensity: 0.35,
      decals: { tuft: 3, stones: 2, scuff: 2 },
      ruts: 0.6,
    },
  ],
  industrial: [
    // Dark and cool: blue-grey slag and concrete dust, low contrast, stained where something spilled.
    {
      id: 'cinders',
      name: 'Cinders',
      tones: [
        ['#45484d', '#515459', '#393c41'],
        ['#303236', '#3a3c40', '#26282b'],
        ['#575b61', '#63676d', '#494d53'],
      ],
      bare: ['#6c6e72', '#7c7e82', '#585a5e'],
      bareCover: 0.08,
      bank: ['#3c4446', '#4a5254', '#2e3537'],
      accents: ['#8a8e94'],
      decalDensity: 0.35,
      decals: { stones: 3, scuff: 3, tuft: 0.5 },
      ruts: 0.7,
    },
    {
      id: 'rust',
      name: 'Rust',
      tones: [
        ['#4a4d52', '#56595e', '#3e4146'],
        ['#6e3e26', '#844a2e', '#56301e'],
        ['#5b5f65', '#676b71', '#4d5157'],
      ],
      bare: ['#7a4a2e', '#99633f', '#5e3822'],
      bareCover: 0.1,
      bank: ['#4e3e34', '#5e4c40', '#3c2e26'],
      accents: ['#99633f'],
      decalDensity: 0.35,
      decals: { stones: 3, scuff: 3 },
      ruts: 0.7,
      pal: { dirt: '#5e4636', dirtDark: '#463428' },
    },
    {
      id: 'chemical',
      name: 'Chemical',
      tones: [
        ['#464b4e', '#52575a', '#3a3f42'],
        ['#2e4846', '#385450', '#243a38'],
        ['#575d62', '#63696e', '#4b5156'],
      ],
      bare: ['#7a7636', '#8a8640', '#62602a'],
      bareCover: 0.1,
      bank: ['#6e8a6a', '#86a280', '#566e52'],
      accents: ['#c8c858', '#6ac8b0'],
      decalDensity: 0.3,
      decals: { scuff: 3, stones: 2 },
      ruts: 0.6,
      pal: { water: '#2e4a46', waterDeep: '#203834', waterLight: '#4a7a6a', shallow: '#3e5e56', shallowLight: '#5a7c70' },
    },
  ],
  desert: [
    {
      id: 'paleSand',
      name: 'Pale sand',
      tones: [
        ['#c6ad78', '#d8c290', '#ad935f'],
        ['#d6c290', '#e6d4a6', '#beaa7a'],
        ['#b8955e', '#c8a66e', '#9e7e4c'],
      ],
      bare: ['#a89070', '#b8a282', '#8c7658'],
      bareCover: 0.08,
      bank: ['#9c7f52', '#b89c6c', '#7f6541'],
      accents: ['#71833d'],
      decalDensity: 0.25,
      decals: { stones: 2, tuft: 1.5, shrub: 0.6 },
      ruts: 0.5,
      verge: DESERT_VERGE,
    },
    {
      id: 'redSand',
      name: 'Red sand',
      tones: [
        ['#b8784a', '#c88a5a', '#9c643c'],
        ['#9e5e38', '#b06c42', '#824c2c'],
        ['#c89a68', '#d8ac7a', '#ae845a'],
      ],
      bare: ['#8a5a3a', '#9c6a48', '#70462c'],
      bareCover: 0.07,
      bank: ['#80543a', '#9a6a4a', '#64402a'],
      accents: ['#6e7a3a'],
      decalDensity: 0.25,
      decals: { stones: 2, tuft: 1, shrub: 0.6 },
      ruts: 0.5,
      verge: DESERT_VERGE,
      pal: {
        dirt: '#8c5a38',
        dirtDark: '#6e442a',
        stone: '#a8705a',
        stoneHi: '#c88e72',
        stoneDark: '#7a4e3e',
        gravel: '#7a5038',
        pavement: '#9a7058',
        roofA: '#b86e48',
        roofAHi: '#d08860',
        roofADark: '#94543a',
      },
    },
    {
      id: 'hamada',
      name: 'Stony plain',
      // Gravel packed into the sand: a little darker and greyer than the dunes, never the wasteland's
      // dead brown; the stones scattered over it do the work.
      tones: [
        ['#b8a07a', '#c8b08a', '#9e8864'],
        ['#a48c68', '#b49c78', '#8c7656'],
        ['#ccb486', '#dcc498', '#b29c70'],
      ],
      bare: ['#9a8466', '#ac9676', '#7e6a50'],
      bareCover: 0.12,
      bank: ['#8e7a5e', '#a28e70', '#76644a'],
      accents: ['#6e7a3a'],
      decalDensity: 0.55,
      decals: { stones: 6, tuft: 1, scuff: 0.5 },
      ruts: 0.6,
      verge: DESERT_VERGE,
    },
  ],
  wasteland: [
    // Burnt out: washed-out warm grey, black scorch and pale ash side by side (high contrast, where the
    // desert is smooth and the industrial zone is dark and even).
    {
      id: 'ash',
      name: 'Ash',
      tones: [
        ['#6e6a61', '#7a766d', '#5e5a52'],
        ['#36322d', '#403c36', '#2b2824'],
        ['#949088', '#a29e96', '#827e76'],
      ],
      bare: ['#584a3e', '#685a4c', '#463a30'],
      bareCover: 0.08,
      bank: ['#6b7a46', '#7e8e54', '#55623a'],
      accents: ['#8a8478'],
      decalDensity: 0.4,
      decals: { scorch: 3, stones: 2, scuff: 1.5 },
      ruts: 0.8,
    },
    {
      id: 'rustDust',
      name: 'Rust dust',
      tones: [
        ['#6e5e50', '#7a6a5c', '#5e5044'],
        ['#764830', '#86543a', '#5e3826'],
        ['#868078', '#948e86', '#76706a'],
      ],
      bare: ['#3a302a', '#463a32', '#2e2622'],
      bareCover: 0.08,
      bank: ['#7a7040', '#8e8450', '#625a32'],
      accents: ['#99633f'],
      decalDensity: 0.4,
      decals: { scorch: 2.5, stones: 3, scuff: 2 },
      ruts: 0.8,
      pal: { dirt: '#6e4a36', dirtDark: '#523628' },
    },
    {
      id: 'toxic',
      name: 'Toxic',
      tones: [
        ['#5c6252', '#686e5e', '#4e5446'],
        ['#6e7c30', '#7e8c3a', '#5a6626'],
        ['#86867c', '#94948a', '#76766e'],
      ],
      bare: ['#30322a', '#3a3c32', '#262820'],
      bareCover: 0.08,
      bank: ['#8a9a48', '#a0b058', '#6e7c38'],
      accents: ['#c8e050'],
      decalDensity: 0.4,
      decals: { scorch: 2, scuff: 2, stones: 1.5, tuft: 0.5 },
      ruts: 0.7,
      pal: { water: '#4a5a2a', waterDeep: '#36421e', waterLight: '#7a9a3a', shallow: '#5e6a36', shallowLight: '#7e8c48' },
    },
  ],
};

/**
 * The battle's look, from its terrain seed (its own stream: nothing else draws on it), unless
 * `wanted` names one of the biome's looks (the `?look=` playtest shortcut).
 */
export function lookFor(biome: BiomeId, terrainSeed: number, wanted?: string): Look {
  const looks = LOOKS[biome];
  return looks.find((l) => l.id === wanted) ?? looks[hashSeed(terrainSeed, 0x5ea5) % looks.length]!;
}

/** A palette with the base one's color names (any colors). */
export type Pal = { [K in keyof typeof PAL]: string };

/**
 * Each biome's palette over the base (temperate) one: the ground, trees, roofs, and water change;
 * everything that isn't terrain keeps its colors.
 */
const BIOME_PAL: Record<BiomeId, Partial<Pal>> = {
  temperate: {},
  arctic: {
    // Snow for grass, frozen earth for dirt, snow-laden pines, snow on the roofs.
    grass: '#d4dde3',
    grassLight: '#eaf0f3',
    grassDark: '#b4c1ca',
    dirt: '#7d7c76',
    dirtDark: '#5f605c',
    canopyShadow: '#132219',
    canopy: '#24443a',
    canopyLight: '#35604f',
    canopyHi: '#e9f1f3',
    trunk: '#43352a',
    roofAHi: '#eef3f5',
    roofBHi: '#eef3f5',
    pavement: '#767d84',
    waterDeep: '#15293a',
    water: '#1f3c50',
    waterLight: '#3a6077',
    shallow: '#476b78',
    shallowLight: '#6a8e9a',
    silt: '#5d6c72',
    lawn: '#d8e1e6',
    lawnHi: '#eef3f5',
    lawnDark: '#b9c6ce',
    asphalt: '#5a6168',
    asphaltHi: '#6c737a',
  },
  industrial: {
    // Blue-grey cinders and grimy dirt for ground, scrubby olive trees, grimy concrete, murky water.
    grass: '#45484d',
    grassLight: '#515459',
    grassDark: '#393c41',
    dirt: '#4e4a46',
    dirtDark: '#3a3734',
    canopyShadow: '#22281a',
    canopy: '#3c4529',
    canopyLight: '#525d37',
    canopyHi: '#6a7444',
    pavement: '#3d3e40',
    roofA: '#6e5040',
    roofADark: '#533b2f',
    roofAHi: '#86624f',
    water: '#2f3e37',
    waterDeep: '#222e29',
    waterLight: '#465a4f',
    shallow: '#47544a',
    shallowLight: '#5d6c5f',
    silt: '#4e5242',
    lawn: '#4a5434',
    lawnHi: '#5a6640',
    lawnDark: '#3a4229',
  },
  desert: {
    // Sand for grass, sandstone for rock, dusty palms and scrub, adobe roofs.
    grass: '#c6ad78',
    grassLight: '#d8c290',
    grassDark: '#ad935f',
    dirt: '#9c7f52',
    dirtDark: '#7f6541',
    canopyShadow: '#343c1b',
    canopy: '#58682f',
    canopyLight: '#71833d',
    canopyHi: '#8fa04f',
    trunk: '#6a4e30',
    roofA: '#b5845a',
    roofAHi: '#cfa074',
    roofADark: '#93673f',
    roofB: '#b09f84',
    roofBHi: '#c9baa0',
    roofBDark: '#8e7f68',
    pavement: '#9a8766',
    stone: '#a88b64',
    stoneHi: '#c7aa80',
    stoneDark: '#7b6345',
    gravel: '#8d7451',
    rubble: '#a89676',
    rubbleDark: '#857456',
    lawn: '#7c8442',
    lawnHi: '#949c52',
    lawnDark: '#646a34',
    asphalt: '#5e5547',
    asphaltHi: '#6e6455',
    scrub: '#7a7444',
    scrubHi: '#9a9258',
  },
  wasteland: {
    // Ash for grass, scorched earth, dead grey-brown trees, soot-dark roofs, a toxic river.
    grass: '#6e6a61',
    grassLight: '#7a766d',
    grassDark: '#5e5a52',
    dirt: '#584a3e',
    dirtDark: '#463a30',
    canopyShadow: '#2a251f',
    canopy: '#4a4237',
    canopyLight: '#5d5446',
    canopyHi: '#706653',
    trunk: '#3a2f25',
    roofA: '#5e4136',
    roofAHi: '#735245',
    roofADark: '#46302a',
    roofB: '#5f6064',
    roofBHi: '#76777b',
    roofBDark: '#47484b',
    pavement: '#46443f',
    water: '#3b4a2b',
    waterDeep: '#2b371f',
    waterLight: '#58703a',
    shallow: '#4f5a36',
    shallowLight: '#6b7a46',
    silt: '#4b4a35',
    lawn: '#57533e',
    lawnHi: '#66614a',
    lawnDark: '#47432f',
    asphalt: '#3a3936',
  },
};

/** A biome's full palette (the base one with its terrain colors swapped in). */
export function biomePalette(biome: BiomeId): Pal {
  return { ...PAL, ...BIOME_PAL[biome] };
}

/** A biome's palette in a look (the look's ground tone as its grass, and its own overrides). */
export function lookPalette(biome: BiomeId, look: Look): Pal {
  const [grass, grassLight, grassDark] = look.tones[0];
  return { ...biomePalette(biome), grass, grassLight, grassDark, ...look.pal };
}

