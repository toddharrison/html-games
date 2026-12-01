// How a run starts (SPEC 4.5): the sector's history supplies the port, the year, the ship, her name, and
// her components' condition (SPEC 8.11); these are the rest.

/** SPEC 11.4: the backgrounds open from the first run, and the skills each starts with. Edges and first
 * contacts come with crew (M2) and contacts (M5). */
export const BACKGROUNDS = {
  mechanic: { mechanics: 3, piloting: 1, cooking: 1 },
  exSoldier: { fighting: 3, gunnery: 2, piloting: 1 },
  exSmuggler: { piloting: 3, talking: 2, mechanics: 1 },
  purser: { talking: 3, medicine: 1, piloting: 1 },
  // M5b (SPEC 16.2): unlocked by what earlier runs did (content/legacy.ts UNLOCKS).
  drifter: { piloting: 2, talking: 1, mechanics: 1, cooking: 1 },
  lawyer: { talking: 3, medicine: 1, piloting: 1 },
  salvor: { mechanics: 2, piloting: 2 },
} as const;

/** The backgrounds on the form from the first run (SPEC 16.2); the rest are unlocked. */
export const OPEN_BACKGROUNDS = ['mechanic', 'exSoldier', 'exSmuggler', 'purser'] as const;

/**
 * SPEC 11.4: each background's past (drawn from the chronicle like a crew member's, the second if the sector
 * lacks the first), first contact (a person of note), and edge. M2 builds the purser's edge (better prices and
 * freight rates); M3 the mechanic's (jury-rigs), M4a the smuggler's (a hidden compartment), M4b the soldier's:
 * `nerve`, the percent of the chance her crew break in a text fight (SPEC 15.1: they hold their nerve longer).
 * Numbers *(tuning)*.
 */
export const EDGES = {
  mechanic: { past: ['wreck', 'exCaptain'], contact: 'shipwright', spread: 0, freight: 0, nerve: 100, word: 0, salvage: 0 },
  exSoldier: { past: ['veteran', 'deserter'], contact: 'quartermaster', spread: 0, freight: 0, nerve: 50, word: 0, salvage: 0 },
  exSmuggler: { past: ['wanted', 'owes'], contact: 'fence', spread: 0, freight: 0, nerve: 100, word: 0, salvage: 0 },
  purser: { past: ['owes', 'exLaw'], contact: 'broker', spread: 2, freight: 10, nerve: 100, word: 0, salvage: 0 },
  // M5b: the drifter knows a captain; the lawyer a harbour clerk, and gets a quiet word 20 points of trust sooner
  // (`word`); the salvor a prospector, and strips a quarter more from a wreck (`salvage`, percent).
  drifter: { past: ['exCaptain', 'owes'], contact: 'captain', spread: 0, freight: 0, nerve: 100, word: 0, salvage: 0 },
  lawyer: { past: ['exLaw', 'owes'], contact: 'clerk', spread: 0, freight: 0, nerve: 100, word: 20, salvage: 0 },
  salvor: { past: ['wreck', 'exCaptain'], contact: 'prospector', spread: 0, freight: 0, nerve: 100, word: 0, salvage: 25 },
} as const;

export const SKILLS = ['fighting', 'gunnery', 'piloting', 'talking', 'mechanics', 'cooking', 'medicine'] as const;

export const START = {
  /** The hour of day 1 the run begins. */
  hour: 8,
  /** Used spares aboard (SPEC 8.6). M0. */
  spares: 2,
  /** Packs of medical stores in the cabinet (SPEC 8.7, 11.5; tuning). */
  medical: 4,
  /** The captain's age on signing. M1a. */
  captainAge: 34,
};
