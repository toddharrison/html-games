// The kinds of flaw (SPEC 10.8): fixed in every seed. Which one a device carries, and how often it shows, is dealt in
// the fever from the `fever` stream (sim/hook/) and kept in the laws, hidden. A flaw only adds or stops: it never
// changes which principle lands, how many steps, or what the effect reaches.
//
// M0: six of the twelve, the ones that fit the ray and need nothing unbuilt. A device has one, one more if its fever
// was broken off, one more if the scientist was hurt or unrested at the bench (SPEC 10.8; sim/hook/bench.ts). The
// rest stay here, flagged, until what they touch (cells beside the device, fire, power, smoke, smell) is built.

export const FLAW_IDS = ['kickback', 'spill', 'misfire', 'echo', 'bang', 'flash', 'hungry', 'burnout', 'clings', 'smoke', 'stink', 'scald'] as const;
export type FlawId = (typeof FLAW_IDS)[number];

export interface Flaw {
  id: FlawId;
  /**
   * Enacted in this build: kickback (the user takes the effect too, at one step), misfire (stops the use), echo (a
   * second landing), bang (a report), burnout, scald (10 harm to the hand holding it).
   */
  built: boolean;
}

export const FLAWS: Readonly<Record<FlawId, Flaw>> = {
  kickback: { id: 'kickback', built: true },
  spill: { id: 'spill', built: false },
  misfire: { id: 'misfire', built: true },
  echo: { id: 'echo', built: true },
  bang: { id: 'bang', built: true },
  flash: { id: 'flash', built: false },
  hungry: { id: 'hungry', built: false },
  burnout: { id: 'burnout', built: true },
  clings: { id: 'clings', built: false },
  smoke: { id: 'smoke', built: false },
  stink: { id: 'stink', built: false },
  scald: { id: 'scald', built: true },
};

/** How often a flaw shows: on 1 use in this many *(tuning)*. Dealt per device, never shown. */
export const FLAW_ODDS: readonly number[] = [4, 6, 10];
