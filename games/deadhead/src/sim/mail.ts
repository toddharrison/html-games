// The mail (SPEC 7.6, M5+): the sector's letters in sacks, posted by its ties, waiting in the post offices'
// pigeonholes, carried by whatever ship is going their way. This file holds the posts and her name with each;
// the posting, the counter, contracts, the news, letters, and the seal come with M5+'s later items.

import { MAIL } from '../content/mail.ts';
import { clamp } from './math.ts';
import { portOf } from './port.ts';
import type { GameState } from './state.ts';

/** The post a port's office belongs to (SPEC 7.6): its government's (`g` + id), or a free port's own (`p` + id). */
export function postOf(s: GameState, place: number): string {
  const owner = s.sector.places[place]?.owner ?? -1;
  return owner >= 0 ? `g${owner}` : `p${place}`;
}

/** A post office here: a port of size 2+ (SPEC 7.6, 6.6). */
export function postOfficeAt(s: GameState, place: number): boolean {
  return (portOf(s, place)?.size ?? 0) >= MAIL.postSize;
}

/** Her name with a post, -100 to 100 (SPEC 7.6, 7.5): 0 until she has carried its mail. */
export function postName(s: GameState, post: string): number {
  return s.postNames.find((x) => x.post === post)?.n ?? 0;
}

/** Move her name with a post, held to -100 to 100. */
export function moveName(s: GameState, post: string, by: number): void {
  let row = s.postNames.find((x) => x.post === post);
  if (!row) {
    row = { post, n: 0 };
    s.postNames.push(row);
    s.postNames.sort((a, b) => (a.post < b.post ? -1 : a.post > b.post ? 1 : 0));
  }
  row.n = clamp(row.n + by, -100, 100);
}
