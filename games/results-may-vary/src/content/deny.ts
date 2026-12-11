// The deny list (SPEC 3.5), verbatim: words, terms, and names from the works Results May Vary must stay clear of.
// tests/originality.test.ts checks the source, the text table, package.json, index.html, and a sample of generated
// names against it; the name generator (sim/names.ts) rejects a name it matches. This file is the one place the
// terms may be written; the originality test skips it. Add any term found later.

/** Banned words, anywhere. */
export const DENY_WORDS: readonly string[] = ['minion', 'minions', 'henchman', 'henchmen', 'henchwoman', 'henchwomen', 'monster', 'monsters'];

/** Banned terms, anywhere. */
export const DENY_TERMS: readonly string[] = [
  // Evil Genius.
  'evil genius', 'forces of justice', 'super agent', 'act of infamy', 'inner sanctum', 'notoriety', 'infamy', 'doomsday device',
  // Dungeon Keeper.
  'dungeon keeper', 'dungeon heart', 'hand of evil', 'horned reaper', 'bile demon', 'dark mistress', 'imp', 'imps',
  // Oxygen Not Included.
  'duplicant', 'duplicants', 'printing pod', 'oxylite', 'puft', 'slickster', 'drecko', 'morb', 'shine bug',
  // Fallout Shelter.
  'vault-tec', 'vault dweller', 'pip-boy', 'vault boy', 'nuka-cola', 'mr. handy',
  // Impossible Creatures.
  'sigma technology', 'army builder',
  // Spore.
  'grox', 'spode', 'creature creator',
  // Jurassic Park.
  'jurassic', 'ingen', 'isla nublar', 'nublar', 'isla sorna', 'life finds a way', 'clever girl',
  // The Island of Doctor Moreau.
  'moreau', 'prendick', "m'ling", 'sayer of the law', 'house of pain', 'beast folk', 'are we not men', 'island of lost souls',
  // Frankenstein.
  'frankenstein', 'ingolstadt', "it's alive",
  // The Fly.
  'brundle', 'brundlefly', 'telepod', 'telepods',
  // Despicable Me and Minions.
  'gru', 'nefario', 'anti-villain league', 'bank of evil', 'bee-do',
  // Phineas and Ferb.
  'doofenshmirtz', 'perry the platypus', 'agent p', 'o.w.c.a.', 'evil incorporated',
  // Austin Powers.
  'dr. evil', 'mini-me', 'frau farbissina', 'virtucon', 'bigglesworth', 'goldmember', 'fat bastard', "frickin' laser", 'one million dollars', 'yeah baby',
  // Bond.
  '007', 'spectre', 'smersh', 'blofeld', 'goldfinger', 'dr. no', 'oddjob', 'scaramanga', 'stromberg', 'drax', 'rosa klebb', 'q branch', 'licence to kill', 'shaken not stirred', 'i expect you to die',
  // Pinky and the Brain.
  'pinky and the brain', 'narf', 'same thing we do every night', 'acme labs',
  // The Awful Green Things from Outer Space.
  'awful green', 'tom wham', 'znutar',
];

/** Banned as the name of a person, place, institution, paper, boat, or creature; ordinary words elsewhere. */
export const DENY_NAMES: readonly string[] = [
  // Evil Genius.
  'Maximilian', 'Alexis', 'Shen Yu', 'Red Ivan', 'Jubei', 'Mai Bai Ling', 'Eli Barracuda', 'John Steele',
  // Dungeon Keeper.
  'Horny',
  // Oxygen Not Included.
  'Gravitas', 'Gossmann',
  // Impossible Creatures.
  'Rex Chance', 'Lucy Willing', 'Upton Julius', 'Whitey Hooten', 'Eric Chester',
  // Spore.
  'Spore', 'Maxis',
  // Jurassic Park.
  'Hammond', 'Malcolm', 'Grant', 'Sattler', 'Nedry', 'Muldoon',
  // Moreau.
  'Montgomery', 'Lota',
  // Frankenstein.
  'Victor', 'Igor', 'Ygor', 'Fritz', 'Clerval', 'Lavenza',
  // The Fly.
  'Delambre',
  // Despicable Me.
  'Vector', 'El Macho', 'Scarlet Overkill',
  // Austin Powers.
  'Number Two', 'Scott Evil',
  // Bond.
  'Bond', 'Jaws', 'Klebb', 'Largo',
  // Pinky and the Brain.
  'Pinky',
];

/** The banned ending: any word ending in it, but these. */
export const DENY_ENDING = 'inator';
export const ENDING_ALLOWED: readonly string[] = [
  'coordinator', 'coordinators', 'originator', 'originators', 'denominator', 'discriminator', 'eliminator', 'illuminator',
];

/**
 * A term as a whole-word pattern, case-insensitive: not inside a longer word at either end (so `imp` is not found
 * in `impact`, and `o.w.c.a.` ends at its last dot). Spaces in a phrase match any run of whitespace.
 */
export function denyPattern(term: string): RegExp {
  const body = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return new RegExp(`(?<![\\w])${body}(?![\\w])`, 'i');
}

const ANYWHERE_TERMS = [...DENY_WORDS, ...DENY_TERMS];
const ANYWHERE = ANYWHERE_TERMS.map(denyPattern);
const NAMES = DENY_NAMES.map(denyPattern);
const ENDING = new RegExp(`\\b\\w*${DENY_ENDING}\\b`, 'gi');

/** The banned words, terms, or endings this text holds (none: it is clear). */
export function deniedIn(text: string, asName = false): string[] {
  const out: string[] = [];
  for (const [i, p] of ANYWHERE.entries()) if (p.test(text)) out.push(ANYWHERE_TERMS[i]!);
  if (asName) for (const [i, p] of NAMES.entries()) if (p.test(text)) out.push(DENY_NAMES[i]!);
  for (const m of text.matchAll(ENDING)) if (!ENDING_ALLOWED.includes(m[0].toLowerCase())) out.push(m[0]);
  return out;
}

/** Does this text hold a banned word, term, or ending? `asName`: it is a name, so the banned names count too. */
export function denied(text: string, asName = false): boolean {
  return deniedIn(text, asName).length > 0;
}
