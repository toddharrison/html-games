// The kinds of flaw (SPEC 10.8): fixed in every seed. Which one a device carries, and how often it shows, is dealt in
// the fever from the `fever` stream (sim/hook/) and kept in the laws, hidden. A flaw only adds or stops: it never
// changes which principle lands, how many steps, or what the effect reaches.
//
// PLACEHOLDER (the early look): one flaw a device, from the four that need nothing unbuilt. The rest stay here,
// flagged, until what they touch (the operator, cells, fire, power, smoke, harm) is built.

export const FLAW_IDS = ['kickback', 'spill', 'misfire', 'echo', 'bang', 'flash', 'hungry', 'burnout', 'clings', 'smoke', 'stink', 'scald'] as const;
export type FlawId = (typeof FLAW_IDS)[number];

export interface Flaw {
  id: FlawId;
  /** Enacted in this build: misfire (stops the use), bang (a line, no sound), echo (a second landing), burnout. */
  built: boolean;
}

export const FLAWS: Readonly<Record<FlawId, Flaw>> = {
  kickback: { id: 'kickback', built: false },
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
  scald: { id: 'scald', built: false },
};

/** How often a flaw shows: on 1 use in this many *(tuning)*. Dealt per device, never shown. */
export const FLAW_ODDS: readonly number[] = [4, 6, 10];
