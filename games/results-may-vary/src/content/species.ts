// The species of this build (SPEC 7.1, 8.2, 8.8, 9.1): each body starts as its species at natural size. Integer
// units: mass in grams, length (nose to tail, or a person front to back) and height in millimetres, body heat
// and its tolerance in tenths of a °C. Speed, wits, and temper are 0 to 10. All *(tuning)*.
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
  speed: number;
  wits: number;
  temper: number;
  /** Normal body heat, tenths of a °C. */
  heat: number;
  /** The heat it can live in, tenths of a °C. */
  heatMin: number;
  heatMax: number;
  plan: BodyPlan;
  /** Climbs ladders. */
  climbs: boolean;
}

export const SPECIES: Readonly<Record<SpeciesId, Species>> = {
  // SPEC 7.1: 70 kg, 1 cell wide and 2 tall, speed 4, wits 8, temper 3, 5 to 40 °C.
  human: { id: 'human', mass: 70_000, length: 450, height: 1800, speed: 4, wits: 8, temper: 3, heat: 370, heatMin: 50, heatMax: 400, plan: 'upright', climbs: true },
  // SPEC 8.8: 0.3 kg, speed 5, wits 1, temper 2, 5 to 40 °C. Under half a metre both ways: it shares a cell.
  rat: { id: 'rat', mass: 300, length: 250, height: 100, speed: 5, wits: 1, temper: 2, heat: 375, heatMin: 50, heatMax: 400, plan: 'fourLegged', climbs: false },
  // SPEC 9.1, the feral boar: 100 kg, wits 3, of a temper; quick over ground; wallows to cool (the real animal).
  boar: { id: 'boar', mass: 100_000, length: 2000, height: 900, speed: 6, wits: 3, temper: 7, heat: 390, heatMin: -50, heatMax: 350, plan: 'fourLegged', climbs: false },
};
