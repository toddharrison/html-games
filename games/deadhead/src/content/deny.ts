// The deny list (SPEC 3.3, 3.4): names and terms from the works Deadhead must stay clear of. The name
// generator rejects any name that contains one as a whole word, and tests/originality.test.ts checks the
// source, the data, and a sample of generated names against it. This file is the one place the terms may
// be written; the originality test skips it. Add any term found later.

/** Whole words or phrases, case-insensitive. Phrases match across any run of whitespace. */
export const DENY: readonly string[] = [
  // Firefly and Serenity.
  'firefly', 'serenity', 'browncoat', 'browncoats', 'reaver', 'reavers', 'the alliance', 'independents',
  "'verse", 'the black', 'gorram', 'blue sun', 'companion', 'companions', 'Reynolds', 'Washburne', 'Kaylee',
  'Jayne', 'Cobb', 'Inara', 'Serra', 'Tam', 'Shepherd Book', 'Badger', 'Niska', 'Miranda', 'Persephone',
  'Whitefall', 'Ariel', 'Sihnon', 'Londinium',
  // Cowboy Bebop.
  'bebop', 'cowboy bebop', 'space cowboy', 'space cowboys', 'Spike Spiegel', 'Spiegel', 'Jet Black',
  'Faye Valentine', 'Faye', 'Radical Edward', 'Tivrusky', 'Mad Pierrot', 'Swordfish', 'Red Tail',
  'Hammerhead', 'Red Dragon', 'ISSP', 'Red Eye', 'Bloody Eye', 'Astral Gate', 'Gate Accident', 'Big Shot',
  // Star Wars.
  'jedi', 'sith', 'the force', 'wookiee', 'hutt', 'tatooine', 'corellia', 'millennium falcon', 'kessel',
  'hyperdrive', 'lightsaber', 'blaster', 'blasters', 'droid', 'droids', 'the empire', 'the rebellion',
  // Traveller, FTL, and Elite.
  'free trader', 'beowulf', 'imperium', 'jump drive', 'zhodani', 'vargr', 'kestrel', 'mantis', 'zoltan',
  'cobra mk', 'thargoid', 'thargoids',
];

/** Bare faction words a government's or an organisation's name may not use (SPEC 3.3). */
export const FACTION_WORDS: readonly string[] = ['alliance', 'empire', 'rebellion', 'rebels', 'independent', 'independents'];

/** A term as a whole-word pattern. A leading apostrophe counts as part of the word. */
export function denyPattern(term: string): RegExp {
  const body = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  const start = term.startsWith("'") ? "(?<![\\w'])" : '\\b';
  return new RegExp(`${start}${body}\\b`, 'i');
}

const PATTERNS = DENY.map(denyPattern);
const FACTION = FACTION_WORDS.map(denyPattern);

/** Does this text contain a denied term? `faction` adds the bare faction words, for governments' names. */
export function denied(text: string, faction = false): boolean {
  return PATTERNS.some((p) => p.test(text)) || (faction && FACTION.some((p) => p.test(text)));
}
