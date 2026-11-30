// The run's notable moments (SPEC 14.4): kept as they happen, unlike the log's last lines, for the epitaph and
// the legacy. Plain data: a text key and its slots, as a log line. The first few and the latest are kept.

import { MOMENTS_KEEP } from '../content/law.ts';
import type { GameState } from './state.ts';

export function moment(s: GameState, key: string, slots: Record<string, string | number> = {}): void {
  s.moments.push({ t: s.time, key, slots });
  if (s.moments.length > MOMENTS_KEEP.most) s.moments.splice(MOMENTS_KEEP.first, 1);
}
