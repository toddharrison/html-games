import { mapArcs } from './behemoth';
import { applyWear, practiceBehemoth, type PracticeLoadout } from './practice';
import { newRun, restoreBehemoth, snapshotBehemoth, type BaySnapshot, type BehemothSnapshot, type RunState } from './run';

/**
 * Survivors (SPEC §3.2 "Survivors"): a Behemoth that came through a Directive run alive, kept with
 * its whole fit as the run ended, to be taken out again in No extraction. Its save is
 * `save/survivors.ts`; a run's end keeps one in `scenes/recordHooks.ts`.
 */
export interface Survivor {
  callsign: string;
  /** Its run's seed: one survivor a run. */
  seed: number;
  /** The day its run ended (ISO, YYYY-MM-DD). */
  date: string;
  /** How the run ended: its Directive complete, or failed with the machine alive. */
  outcome: 'won' | 'failed';
  /** The machine as the run ended, its damage and spent ammo with it (`refitted` makes it whole at the roll-out). */
  behemoth: BehemothSnapshot;
}

/** The survivor of a run that has ended alive (`next` is `won` or `failed`); null for any other run. */
export function survivorOf(run: RunState, date: string): Survivor | null {
  if (run.next !== 'won' && run.next !== 'failed') return null;
  return { callsign: run.callsign, seed: run.seed, date, outcome: run.next, behemoth: run.behemoth };
}

/** More than any part or rack holds: `restoreBehemoth` caps each at what it has when new. */
const FULL = Infinity;

/**
 * The fit repaired and rearmed, as a fresh hull of that fit starts: every part whole (one at zero
 * too), every rack, bunker, drone bay, and hunter bay's store full. What is fitted where, each
 * binding, and each shell stay, by `restoreBehemoth`'s own rules.
 */
export function refitted(s: BehemothSnapshot): BehemothSnapshot {
  const full = (n: number | null) => (n === null ? null : FULL);
  const bay = (b: BaySnapshot | null): BaySnapshot | null => b && { ...b, hp: full(b.hp), loads: full(b.loads), ...(b.magazines === undefined ? {} : { magazines: FULL }) };
  const whole: BehemothSnapshot = {
    ...s,
    treads: FULL,
    ...(s.drive ? { drive: s.drive.map(() => FULL) } : {}),
    sensors: FULL,
    fireControl: FULL,
    magazine: FULL,
    reactor: FULL,
    armor: mapArcs(() => FULL),
    hardpoints: s.hardpoints.map((h) => ({ ...h, hp: FULL, ammo: full(h.ammo) })),
    addons: s.addons.map((a) => ({ ...a, hp: full(a.hp) })),
    trailer: s.trailer && { armor: FULL, bays: s.trailer.bays.map(bay) },
    ...(s.deck ? { deck: s.deck.map(bay) } : {}),
  };
  return snapshotBehemoth(restoreBehemoth(whole, 0, 0));
}

/**
 * The endless run a survivor rolls out into (SPEC §3.2): a new run on `seed`, as that machine under
 * its own callsign, repaired and rearmed. The survivor itself is left as it was.
 */
export function survivorRun(s: Survivor, seed: number): RunState {
  return { ...newRun(seed, s.behemoth.chassis), callsign: s.callsign, behemoth: refitted(s.behemoth) };
}

/** A sample survivor (`?survivors=N`): its fit as the practice URL would name it, and how worn it ended (`applyWear`). */
interface Sample {
  callsign: string;
  date: string;
  outcome: Survivor['outcome'];
  fit: Partial<PracticeLoadout> & Pick<PracticeLoadout, 'chassis'>;
  wear: Partial<Record<string, number>>;
}

/**
 * Eight sample survivors for the dev switch, the newest first. Between them: every hull, trailers
 * with modules, deck bays with drones, grades, mods, shells and bindings off their defaults, and
 * damage of every kind (so the roll-out's repair shows). The first and the last share the longest
 * callsign and hull name, so the list has two to tell apart.
 */
const SAMPLES: readonly Sample[] = [
  {
    callsign: 'Glasya-Labolas',
    date: '2026-12-22',
    outcome: 'won',
    fit: {
      chassis: 'dreadnought',
      addons: ['ramPlow', 'outerTreads', 'sponsonL', 'sponsonR', 'dorsalRing', 'blowoutPanels', 'ecmSuite'],
      bays: ['ammoBunker', 'droneBay', 'hunterBay', 'missilePod'],
      weapons: { battLM: 'rotaryGun', sponsonL: 'flakCannon' },
      shells: { turret: 'ap', dorsalRing: 'incendiary' },
      bindings: { aftTurret: 'rmb', battL1: 'space' },
      grades: { reactor: '3', fireControl: '2', treads: '2' },
      mods: { 'turret.traverse': '2', 'armor.front.plate': '2', 'reactor.capacitor': '1' },
    },
    wear: { treads: 35, armor: 20, reactor: 60, sensors: 0, weapons: 45, ammo: 10, addons: 30, trailer: 50, modules: 40, stores: 0 },
  },
  {
    callsign: 'Marchosias',
    date: '2026-12-21',
    outcome: 'failed',
    fit: {
      chassis: 'strider',
      addons: ['sponsonL', 'sponsonR', 'coax', 'blowoutPanels'],
      deck: ['droneBay'],
      weapons: { chin: 'rotaryGun' },
      bindings: { cupola: 'rmb' },
      grades: { sensors: '2' },
      mods: { 'turret.traverse': '1' },
    },
    wear: { treads: 50, legFR: 0, armor: 35, fireControl: 40, weapons: 70, ammo: 25, modules: 30, stores: 50 },
  },
  {
    callsign: 'Astaroth',
    date: '2026-12-20',
    outcome: 'won',
    fit: {
      chassis: 'carrier',
      addons: ['ramPlow', 'sponsonL', 'sponsonR', 'ecmSuite'],
      bays: ['ammoBunker', 'missilePod', 'droneBay'],
      deck: ['droneBay', 'hunterBay', 'sentinelBay'],
      bindings: { flankL: 'rmb' },
      grades: { reactor: '2', magazine: '2' },
      mods: { 'treads.load': '2' },
    },
    wear: { armor: 45, magazine: 30, weapons: 60, ammo: 0, trailer: 25, modules: 55, stores: 34 },
  },
  { callsign: 'Bael', date: '2026-12-19', outcome: 'failed', fit: { chassis: 'class2' }, wear: { treads: 20, armor: 10, reactor: 30, ammo: 5 } },
  {
    callsign: 'Forneus',
    date: '2026-12-18',
    outcome: 'won',
    fit: { chassis: 'skimmer', addons: ['sponsonL', 'sponsonR', 'coax'], weapons: { spine: 'missileRack' }, grades: { treads: '3' }, mods: { 'reactor.capacitor': '2' } },
    wear: { treads: 40, armor: 60, weapons: 50, ammo: 50 },
  },
  {
    callsign: 'Naberius',
    date: '2026-12-17',
    outcome: 'won',
    fit: { chassis: 'lance', addons: ['ramPlow', 'tailSponson', 'blowoutPanels'], bays: ['auxGenerator', 'missilePod'], weapons: { tailSponson: 'autocannon' }, grades: { fireControl: '3' } },
    wear: { armor: 15, sensors: 50, trailer: 0, modules: 20, ammo: 40 },
  },
  {
    callsign: 'Purson',
    date: '2026-12-16',
    outcome: 'failed',
    fit: { chassis: 'class2', addons: ['twinTurret', 'coax', 'outerTreads'], bays: ['sentinelBay', 'bfrCradle', 'missileErector'], shells: { turret: 'canister', twinTurret: 'ap' }, mods: { 'turret.harden': '2' } },
    wear: { outerTreads: 0, armor: 50, weapons: 30, modules: 65, stores: 50 },
  },
  {
    callsign: 'Glasya-Labolas',
    date: '2026-12-15',
    outcome: 'won',
    fit: { chassis: 'dreadnought', addons: ['twinTurret'], shells: { aftTurret: 'he' }, grades: { reactor: '2' } },
    wear: { armor: 70, ammo: 60 },
  },
];

/** The first `n` sample survivors (`?survivors=N`), the same every time; their seeds are 1, 2, and so on. */
export function sampleSurvivors(n: number): Survivor[] {
  return SAMPLES.slice(0, Math.max(0, n)).map(({ callsign, date, outcome, fit, wear }, i) => {
    const behemoth = practiceBehemoth({ addons: [], bays: null, weapons: {}, shells: {}, grades: {}, mods: {}, ...fit });
    applyWear(behemoth, wear);
    return { callsign, seed: i + 1, date, outcome, behemoth };
  });
}
