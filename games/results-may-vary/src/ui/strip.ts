// The top strip (SPEC 19.2): what a wall clock would show. The day, the time, and the speed or Paused (asleep at
// the night pace, that in words). Nothing else; the in-development notice stays at its end.

import { say } from '../content/text/index.ts';
import { atNightPace, timeOf } from '../sim/clock.ts';
import type { GameState } from '../sim/state.ts';
import { two } from './papers/pages.ts';

/** The strip's three readings, kept before the notice; `update` rewrites only what changed. */
export function makeStrip(strip: HTMLElement): { update(s: GameState, paused: boolean): void } {
  const make = (cls: string) => {
    const el = document.createElement('span');
    el.className = cls;
    strip.insertBefore(el, strip.querySelector('.notice'));
    return el;
  };
  const day = make('day');
  const time = make('time');
  const pace = make('pace');
  const set = (el: HTMLElement, text: string) => {
    if (el.textContent !== text) el.textContent = text;
  };
  return {
    update(s, paused) {
      const t = timeOf(s.tick);
      set(day, say('scientist.strip.day', { n: t.day }));
      set(time, say('scientist.strip.time', { h: two(t.hour), m: two(t.minute) }));
      const night = atNightPace(s.clock, s.tick);
      const speed = s.clock.asleep ? 1 : s.clock.speed;
      set(pace, paused ? say('scientist.strip.paused') : night ? say('scientist.strip.night') : say('scientist.strip.speed', { n: speed }));
      pace.classList.toggle('paused', paused);
    },
  };
}
