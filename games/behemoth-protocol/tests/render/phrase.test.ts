import { describe, expect, it } from 'vitest';
import { PHRASE, phraseBanner, phraseKey } from '../../src/scenes/phrase';

/** The secret phrase's matcher (SPEC §9.1 "The secret phrase"): keys in, where it is after each. */

/** Keys typed from the start: the letters typed after each, the keys that finished it (by index), and the keys the title holds back. */
function typed(keys: readonly string[]) {
  let at = 0;
  const after: number[] = [];
  const whole: number[] = [];
  const held: string[] = [];
  keys.forEach((key, i) => {
    const step = phraseKey(at, key);
    at = step.typed;
    after.push(at);
    if (step.whole) whole.push(i);
    if (step.held) held.push(key);
  });
  return { after, whole, held };
}

describe('the secret phrase', () => {
  it('is the user’s phrase', () => {
    expect(PHRASE).toBe('allyourbasearebelongtous');
  });

  it('typed whole, in lower case, capitals, or both, it takes at its last letter and starts over', () => {
    for (const keys of [[...PHRASE], [...PHRASE.toUpperCase()], [...'AllYourBaseAreBelongToUs']]) {
      const t = typed(keys);
      expect(t.whole).toEqual([PHRASE.length - 1]);
      expect(t.after).toEqual([...Array.from({ length: PHRASE.length - 1 }, (_, i) => i + 1), 0]);
    }
  });

  it('Shift, Caps Lock, and the other keys that only change the next letter are passed over', () => {
    const keys = ['Shift', 'A', 'l', 'l', 'CapsLock', 'Y', 'O', 'U', 'CapsLock', 'r', 'Control', 'Alt', 'Meta', 'AltGraph', ...'basearebelongtous'];
    expect(typed(keys).whole).toEqual([keys.length - 1]);
  });

  it('a wrong key in the middle starts it over: another letter, a digit, an arrow, Enter, a space, Backspace', () => {
    for (const wrong of ['x', 'Z', '1', 'ArrowUp', 'Enter', ' ', 'Backspace', 'Escape']) {
      const keys = [...'allyourba', wrong, ...'searebelongtous'];
      const t = typed(keys);
      expect(t.whole, wrong).toEqual([]);
      expect(t.after[9], wrong).toBe(0);
      // Typed whole after it, it takes.
      expect(typed([...keys, ...PHRASE]).whole, wrong).toEqual([keys.length + PHRASE.length - 1]);
    }
  });

  it('a wrong "a" starts it again at one, so "aallyour..." takes', () => {
    expect(typed([...'a' + PHRASE]).whole).toEqual([PHRASE.length]);
    expect(typed([...'allyoua']).after.at(-1)).toBe(1);
    expect(typed([...'allyoua' + PHRASE.slice(1)]).whole).toEqual([6 + PHRASE.length - 1]);
    // An "a" the phrase asks for is the phrase, not a fresh start: "basea" carries on.
    expect(typed([...'allyourbasea']).after.at(-1)).toBe(12);
  });

  it('there is no time limit: where it is is the letters typed, nothing else', () => {
    expect(phraseKey(23, 's')).toEqual({ typed: 0, whole: true, held: true });
    expect(phraseKey(6, 'R')).toEqual({ typed: 7, whole: false, held: true });
  });

  it('typed twice, it takes twice', () => {
    expect(typed([...PHRASE, ...PHRASE]).whole).toEqual([PHRASE.length - 1, 2 * PHRASE.length - 1]);
  });

  it('holds back every letter that carries it on past its first, and nothing else: an R or an N out of turn is the title’s', () => {
    // Every letter but the first "a" (which does nothing on the title).
    expect(typed([...PHRASE]).held).toEqual([...PHRASE.slice(1)]);
    expect(typed(['a', 'r']).held).toEqual([]);
    expect(typed(['r']).held).toEqual([]);
    expect(typed([...'allyoun']).held).toEqual([...'llyou']);
    expect(phraseKey(18, 'n')).toEqual({ typed: 19, whole: false, held: true });
    expect(phraseKey(17, 'n')).toEqual({ typed: 0, whole: false, held: false });
  });

  it('the banners: opened, and put back', () => {
    expect(phraseBanner(true)).toEqual(['ALL YOUR BASE', 'Everything is authorized']);
    expect(phraseBanner(false)).toEqual(['AS YOU WERE', 'Locks restored']);
  });
});
