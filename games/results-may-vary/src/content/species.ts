// The species of this build (SPEC 7.1, 8.2, 8.8, 9.1): each body starts as its species at natural size. Integer
// units: mass and strength in grams, length (nose to tail, or a person front to back) and height in millimetres,
// body heat and its tolerance in tenths of a °C. Speed, the senses, wits, nerve, and temper are 0 to 10; weapon
// and armour are harm points a blow (SPEC 16.1). All *(tuning)*.
//
// A number the spec gives is the spec's. Strength it doesn't give is mass × the body plan's lift (SPEC 8.2's
// table: four-legged 1.5). Any other it doesn't give is from the real animal, against a person's 5, and marked
// (provisional) where it is set.
//
// The boar's length and height are set so its box (sim/body.ts) is 2 cells by 1 at 100 kg, 3 by 2 at 250 kg (one
// dose-3 growth), and 4 by 2 at 350 kg (one amplified dose-3 growth).

export type SpeciesId = 'human' | 'rat' | 'boar';

/** Upright walks and works with hands (SPEC 8.2); four-legged walks. */
export type BodyPlan = 'upright' | 'fourLegged';

export interface Species {
  id: SpeciesId;
  /** Natural mass, grams. */
  mass: number;
  /** Natural length and height, millimetres. */
  length: number;
  height: number;
  /** Grams it can lift (SPEC 8.2). */
  strength: number;
  speed: number;
  sight: number;
  hearing: number;
  smell: number;
  wits: number;
  /** A fighter breaks at harm 10 × its nerve (SPEC 16.1). */
  nerve: number;
  temper: number;
  /** Normal body heat, tenths of a °C. */
  heat: number;
  /** The heat it can live in, tenths of a °C. */
  heatMin: number;
  heatMax: number;
  /** Harm points a blow: what its natural weapon adds, and what its armour takes off (SPEC 16.1). */
  weapon: number;
  armour: number;
  plan: BodyPlan;
  /** Climbs ladders. */
  climbs: boolean;
}

export const SPECIES: Readonly<Record<SpeciesId, Species>> = {
  // SPEC 7.1: 70 kg, 1 cell wide and 2 tall, strength 40 kg, speed 4, senses 5, wits 8, nerve 5, temper 3, 5 to
  // 40 °C. Fists, + 0 (SPEC 16.1's gear), and no armour.
  human: {
    id: 'human',
    mass: 70_000,
    length: 450,
    height: 1800,
    strength: 40_000,
    speed: 4,
    sight: 5,
    hearing: 5,
    smell: 5,
    wits: 8,
    nerve: 5,
    temper: 3,
    heat: 370,
    heatMin: 50,
    heatMax: 400,
    weapon: 0,
    armour: 0,
    plan: 'upright',
    climbs: true,
  },
  // SPEC 8.8: 0.3 kg, speed 5, smell 7, wits 1, nerve 2, temper 2, 5 to 40 °C. Under half a metre both ways: it
  // shares a cell.
  rat: {
    id: 'rat',
    mass: 300,
    length: 250,
    height: 100,
    strength: 450, // 0.3 kg × 1.5
    speed: 5,
    sight: 3, // (provisional) short-sighted: it makes out little past a few metres
    hearing: 7, // (provisional) keen, well above a person's range
    smell: 7,
    wits: 1,
    nerve: 2,
    temper: 2,
    heat: 375,
    heatMin: 50,
    heatMax: 400,
    weapon: 2, // (provisional) a bite that breaks the skin
    armour: 0,
    plan: 'fourLegged',
    climbs: false,
  },
  // SPEC 9.1, the feral boar: 100 kg, wits 3, tusks + 15, smell 8, hide (armour 2), of a temper; quick over ground;
  // wallows to cool (the real animal).
  boar: {
    id: 'boar',
    mass: 100_000,
    length: 2000,
    height: 900,
    strength: 150_000, // 100 kg × 1.5
    speed: 6,
    sight: 3, // (provisional) poor eyes: it knows the world by its nose
    hearing: 6, // (provisional) good
    smell: 8,
    wits: 3,
    nerve: 6, // (provisional) it stands its ground and charges, and runs only when badly hurt
    temper: 7,
    heat: 390,
    heatMin: -50,
    heatMax: 350,
    weapon: 15,
    armour: 2,
    plan: 'fourLegged',
    climbs: false,
  },
};
