/**
 * The secret phrase on the title (SPEC §9.1 "The secret phrase"): its letters typed in order, in
 * either case, with nothing between them, open every lock or put them back as earned. No Phaser
 * here: the title feeds it each key it hears.
 */

export const PHRASE = 'allyourbasearebelongtous';

/** Keys that only change what the next key types: pressed between letters (Shift for a capital), they neither count nor break the phrase. */
const MODIFIERS = new Set(['Shift', 'CapsLock', 'Control', 'Alt', 'AltGraph', 'Meta']);

/**
 * One key on the title (`key`: a KeyboardEvent's `key`, "a", "A", "Shift", "ArrowUp", "1"), with
 * `typed` letters of the phrase typed before it. `typed`: how many are typed after it: one more for
 * the next letter, else it starts over (at one for an "a", the phrase's first letter, so "aall..."
 * still counts). `whole`: that key finished it (it starts over at none). `held`: the title holds back
 * what the key would do there, as it does for every letter that carries the phrase on past its
 * first: so R (the Service record) and N (the run setup) never leave the title mid-phrase, while an R
 * or an N that isn't the phrase's next letter does what it always did.
 */
export function phraseKey(typed: number, key: string): { typed: number; whole: boolean; held: boolean } {
  if (MODIFIERS.has(key)) return { typed, whole: false, held: false };
  const next = key.toLowerCase() === PHRASE[typed] ? typed + 1 : key.toLowerCase() === PHRASE[0] ? 1 : 0;
  const whole = next === PHRASE.length;
  return { typed: whole ? 0 : next, whole, held: next > 1 };
}

/** The title's banner as the phrase takes: what it says on opening every lock, and on putting them back. */
export function phraseBanner(open: boolean): [string, string] {
  return open ? ['ALL YOUR BASE', 'Everything is authorized'] : ['AS YOU WERE', 'Locks restored'];
}
