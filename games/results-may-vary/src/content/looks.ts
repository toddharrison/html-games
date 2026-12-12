// What components look, sound, and smell like (SPEC 10.2): the only names a component has. A seed draws 8 core looks
// of the 16 and 6 modifier looks of the 12, so no look is in every run and the deal can't be read by elimination.
// Each look has a drawn colour (a device is drawn in its core's; the beam is that colour) and a form it is drawn in at
// the bench. A colour, a form, a look, a hum, or a smell never says what a component does: the deal decides that, per
// seed.
//
// Cores hum (each core in a run hums differently, so the hum tells kinds apart); modifiers are silent. A core's
// smell follows its principle's group, one of three (SPEC 10.2); a modifier's smell is dealt and says nothing.

import type { PrincipleGroup } from './principles.ts';

/**
 * How a component is drawn at the bench (ui/bench/): a crystal clamped in brass cradles, a bulb on a screw base, an
 * egg in a ring stand, a coil of copper turns on a pale former, a sponge in a brass cage, a rod between caps, a disc
 * in a brass yoke. A form is the look's, by its name; like the colour, it never says what the component does.
 */
export type LookForm = 'crystal' | 'bulb' | 'egg' | 'coil' | 'sponge' | 'rod' | 'disc';

export interface Look {
  id: string;
  /** Drawn colour, `#rrggbb`. */
  colour: string;
  form: LookForm;
}

/** Core looks (16). Text: `hook.look.<id>`. */
export const CORE_LOOKS: readonly Look[] = [
  { id: 'violetCrystal', colour: '#8a5cc8', form: 'crystal' },
  { id: 'amberValve', colour: '#d8952e', form: 'bulb' },
  { id: 'blueGlobe', colour: '#3f6fc4', form: 'bulb' },
  { id: 'blackLodestone', colour: '#3a3840', form: 'egg' },
  { id: 'greenAmpoule', colour: '#56a84e', form: 'rod' },
  { id: 'redPrism', colour: '#c63f36', form: 'crystal' },
  { id: 'porcelainSpindle', colour: '#e6e1d3', form: 'rod' },
  { id: 'brassGyroscope', colour: '#b48c34', form: 'disc' },
  { id: 'milkyOrb', colour: '#d3cfe0', form: 'egg' },
  { id: 'cobaltTube', colour: '#24449c', form: 'rod' },
  { id: 'pinkGeode', colour: '#d684a6', form: 'crystal' },
  { id: 'smokedCylinder', colour: '#6c6258', form: 'bulb' },
  { id: 'sulphurPhial', colour: '#dcc63a', form: 'bulb' },
  { id: 'silverEgg', colour: '#b6bac4', form: 'egg' },
  { id: 'jadeDisc', colour: '#3f9677', form: 'disc' },
  { id: 'orangeBead', colour: '#e0762a', form: 'egg' },
];

/** Modifier looks (12). Text: `hook.look.<id>`. */
export const MOD_LOOKS: readonly Look[] = [
  { id: 'copperCoil', colour: '#b8693a', form: 'coil' },
  { id: 'greySponge', colour: '#8e8c86', form: 'sponge' },
  { id: 'bakeliteKnob', colour: '#5a2e1e', form: 'disc' },
  { id: 'steelSpring', colour: '#9aa4ae', form: 'coil' },
  { id: 'glassReed', colour: '#bcd8d4', form: 'rod' },
  { id: 'leadWasher', colour: '#5e626a', form: 'disc' },
  { id: 'corkBung', colour: '#c49a64', form: 'sponge' },
  { id: 'micaSheet', colour: '#d8cfa8', form: 'sponge' },
  { id: 'feltPad', colour: '#6e2c3c', form: 'sponge' },
  { id: 'tinBaffle', colour: '#c2c6c0', form: 'disc' },
  { id: 'braidedWire', colour: '#a0582e', form: 'coil' },
  { id: 'boneToggle', colour: '#ece2c6', form: 'rod' },
];

/** Hums (10, so 8 cores in a run never share one). Text: `hook.hum.<id>`. */
export const HUMS = ['low', 'high', 'pulses', 'rising', 'falling', 'whine', 'purr', 'drone', 'flutter', 'tick'] as const;
export type HumId = (typeof HUMS)[number];

/** A core's smell, by its principle's group (SPEC 10.2) *(provisional)*. Text: `hook.smell.<id>`. */
export const CORE_SMELLS: Readonly<Record<PrincipleGroup, readonly string[]>> = {
  body: ['pennies', 'wetFur', 'warmMilk'],
  matter: ['matches', 'ozone', 'hotIron'],
  mind: ['cloves', 'oldPaper', 'violets'],
};

/** Modifiers' smells (8), none a core's. Text: `hook.smell.<id>`. */
export const MOD_SMELLS: readonly string[] = ['tar', 'linseed', 'camphor', 'beeswax', 'carbolicSoap', 'vinegar', 'pineResin', 'chalkDust'];

/** Is this kind of component a core? Every kind is a look, and core looks and modifier looks never overlap. */
export function isCoreLook(kind: string): boolean {
  return CORE_LOOKS.some((l) => l.id === kind);
}

export function isModLook(kind: string): boolean {
  return MOD_LOOKS.some((l) => l.id === kind);
}
