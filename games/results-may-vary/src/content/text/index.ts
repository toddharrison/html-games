// The text table (SPEC 19.4): every line the player reads, with {slots}. No strings shown to the player anywhere
// else. One file per area, each key starting with its area and a dot (`base.fixture.workbench`); this file
// merges them. The voice is a lab report: third person, past tense, no exclamation marks, never winking.

import { BASE_TEXT } from './base.ts';
import { CORE_TEXT } from './core.ts';
import { HOOK_TEXT } from './hook.ts';
import { ISLAND_TEXT } from './island.ts';
import { PAPERS_TEXT } from './papers.ts';
import { SCIENTIST_TEXT } from './scientist.ts';

/** Each area's own lines, by area name (for tests/text.test.ts). */
export const AREAS: Readonly<Record<string, Record<string, string>>> = {
  core: CORE_TEXT,
  island: ISLAND_TEXT,
  base: BASE_TEXT,
  scientist: SCIENTIST_TEXT,
  hook: HOOK_TEXT,
  papers: PAPERS_TEXT,
};

export const TEXT: Readonly<Record<string, string>> = {
  ...CORE_TEXT,
  ...ISLAND_TEXT,
  ...BASE_TEXT,
  ...SCIENTIST_TEXT,
  ...HOOK_TEXT,
  ...PAPERS_TEXT,
};

/** A line with its `{name}` slots filled. A missing key gives the key itself; a slot with no value stays as written. */
export function say(key: string, slots: Record<string, string | number> = {}): string {
  const line = TEXT[key] ?? key;
  return line.replace(/\{(\w+)\}/g, (whole: string, name: string) => {
    const v = slots[name];
    return v === undefined ? whole : String(v);
  });
}
