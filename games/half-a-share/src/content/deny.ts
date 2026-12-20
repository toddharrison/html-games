// The deny list (SPEC 3): words, terms, and names from the works Half a Share must stay clear of. tests/originality
// .test.ts checks the source, the text table, package.json, and index.html against it; a name generator will reject
// a name it matches. This file is the one place the terms may be written; the originality test skips it. Add any
// term found later, under the work it belongs to.

/** Banned terms, anywhere. */
export const DENY_TERMS: readonly string[] = [
  // The Hitchhiker's Guide to the Galaxy: the homage is the voice only (SPEC 3.1).
  'hitchhiker', "hitchhiker's", 'hitch-hiker', "don't panic", 'towel', 'towels', 'babel fish', 'vogon', 'vogons',
  'zaphod', 'beeblebrox', 'arthur dent', 'ford prefect', 'slartibartfast', 'magrathea', 'deep thought',
  'mostly harmless', 'thanks for all the fish', 'improbability drive', 'gargle blaster', 'life, the universe',
  'paranoid android', 'heart of gold', 'betelgeuse', 'trillian', 'milliways', 'restaurant at the end',
  // Darkest Dungeon.
  'darkest dungeon', 'affliction', 'afflictions', 'afflicted', 'heirloom', 'heirlooms', 'stagecoach', 'the ancestor',
  'crimson curse', 'plague doctor', 'grave robber', 'man-at-arms', 'houndmaster', 'occultist', 'vestal', 'hellion',
  'flagellant', 'arbalest', 'antiquarian', 'resolve is tested', 'ruin has come',
  // Torchbearer.
  'torchbearer', 'torchbearers',
  // Dungeons & Dragons.
  'dungeons & dragons', 'dungeons and dragons', 'hit points', 'hit point', 'saving throw', 'armor class',
  'armour class', 'spell slot', 'spell slots', 'cantrip', 'cantrips', 'dungeon master', 'beholder', 'mind flayer',
  'illithid', 'owlbear', 'gelatinous cube', 'tarrasque', 'displacer beast', 'rust monster', 'bugbear', 'kobold',
  'kobolds', 'drow', 'underdark', 'forgotten realms', 'faerun', 'greyhawk', 'waterdeep', "baldur's gate",
  'magic missile',
  // Dark Souls.
  'dark souls', 'estus', 'firelink', 'lordran', 'soapstone', 'hollowing', 'chosen undead', 'praise the sun',
  'you died', 'try finger', 'age of fire',
  // Rogue Legacy.
  'rogue legacy', 'castle hamson', 'charon',
  // Dungeon Meshi.
  'dungeon meshi', 'delicious in dungeon', 'senshi', 'laios', 'marcille', 'chilchuck', 'walking mushroom',
];

/** Banned as the name of a person, place, or creature; ordinary words elsewhere. */
export const DENY_NAMES: readonly string[] = [
  // The Hitchhiker's Guide.
  'Arthur', 'Marvin', 'Eddie', 'Fenchurch', 'Agrajag',
  // Darkest Dungeon.
  'Reynauld', 'Dismas', 'Junia', 'Paracelsus',
  // Dungeon Meshi.
  'Falin', 'Namari', 'Izutsumi',
];

/**
 * A term as a whole-word pattern, case-insensitive: not inside a longer word at either end. Spaces in a phrase match
 * any run of whitespace.
 */
export function denyPattern(term: string): RegExp {
  const body = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return new RegExp(`(?<![\\w])${body}(?![\\w])`, 'i');
}

const ANYWHERE = DENY_TERMS.map(denyPattern);
const NAMES = DENY_NAMES.map(denyPattern);
/** The guidebook's title pattern the homage leaves alone (SPEC 3.1): "The X's Guide to the Y". */
const GUIDE_TITLE = /\b\w+'s\s+guide\s+to\s+the\b/i;

/** The banned terms this text holds (none: it is clear). `asName`: it is a name, so the banned names count too. */
export function deniedIn(text: string, asName = false): string[] {
  const out: string[] = [];
  for (const [i, p] of ANYWHERE.entries()) if (p.test(text)) out.push(DENY_TERMS[i]!);
  if (asName) for (const [i, p] of NAMES.entries()) if (p.test(text)) out.push(DENY_NAMES[i]!);
  if (GUIDE_TITLE.test(text)) out.push("the X's guide to the Y");
  return out;
}

/** Does this text hold a banned term? */
export function denied(text: string, asName = false): boolean {
  return deniedIn(text, asName).length > 0;
}
