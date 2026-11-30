// The run's log (SPEC 18.2, bottom): text keys and slots, never text.

import { LOG_KEEP } from '../content/tuning.ts';
import type { GameState } from './state.ts';

export function addLog(s: GameState, key: string, slots?: Record<string, string | number>): void {
  s.log.push(slots ? { t: s.time, key, slots } : { t: s.time, key });
  if (s.log.length > LOG_KEEP) s.log.splice(0, s.log.length - LOG_KEEP);
}
