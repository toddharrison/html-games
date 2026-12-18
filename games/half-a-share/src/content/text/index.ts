// The text table (SPEC 12.4): every line the player reads, with {slots}. No strings shown to the player anywhere
// else. One file per area, each key starting with its area and a dot; this file merges them. The voice is the
// Companion's: dry, digressive, fond of the reader, never winking at the player about being a game.

import { CORE_TEXT } from './core.ts';
import { CREATURES_TEXT } from './creatures.ts';
import { DRAW_TEXT } from './draw.ts';
import { END_TEXT } from './end.ts';
import { FIGHT_TEXT } from './fight.ts';
import { FLAMES_TEXT } from './flames.ts';
import { HANDS_TEXT } from './hands.ts';
import { PARTY_TEXT } from './party.ts';
import { SCREEN_TEXT } from './screen.ts';

/** Each area's own lines, by area name. */
export const AREAS: Readonly<Record<string, Record<string, string>>> = {
  core: CORE_TEXT,
  flames: FLAMES_TEXT,
  hands: HANDS_TEXT,
  party: PARTY_TEXT,
  fight: FIGHT_TEXT,
  creatures: CREATURES_TEXT,
  draw: DRAW_TEXT,
  end: END_TEXT,
  screen: SCREEN_TEXT,
};

export const TEXT: Readonly<Record<string, string>> = {
  ...CORE_TEXT,
  ...FLAMES_TEXT,
  ...HANDS_TEXT,
  ...PARTY_TEXT,
  ...FIGHT_TEXT,
  ...CREATURES_TEXT,
  ...DRAW_TEXT,
  ...END_TEXT,
  ...SCREEN_TEXT,
};

/** A line, its {slots} filled. An unknown key is a bug: it throws. */
export function say(key: string, slots: Readonly<Record<string, string | number>> = {}): string {
  const line = TEXT[key];
  if (line === undefined) throw new Error(`no text "${key}"`);
  return line.replace(/\{(\w+)\}/g, (m, name: string) => (name in slots ? String(slots[name]) : m));
}
