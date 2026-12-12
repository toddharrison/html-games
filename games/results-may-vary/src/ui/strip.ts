// The top strip (SPEC 19.2): what a wall clock would show. The day, the time, and the speed or Paused (asleep at
// the night pace, that in words; at the benchtop, the clock stopped there); one line, in the scientist's register and with no number, saying how the
// scientist is (SPEC 7.7: the body the scientist's mind is in; while that is not their own, which body it is, as a
// line would name it, and how that body is); and, at its end before the in-development notice, a
// small switch plate with the Sound switch (SPEC 19.5 row 18, 19.6: the base draws no switch plate, so it hangs
// here). Nothing else. The line takes the room between the readings and the plate, so the plate keeps one place
// however long the line is.

import { say } from '../content/text/index.ts';
import { atNightPace, timeOf } from '../sim/clock.ts';
import { harmState, type HarmState } from '../sim/harm.ts';
import type { GameState } from '../sim/state.ts';
import { bodyName } from './hover.ts';
import { two } from './papers/pages.ts';
import './strip.css';

/** How the scientist is: the state of the body the scientist's mind is in, and its line on the strip. */
export function health(s: GameState): { state: HarmState; line: string } {
  const b = s.bodies[s.scientist.body]!;
  const state = harmState(b);
  if (b.id !== 0) return { state, line: say(`papers.strip.swapped.${state}`, { name: s.applicant, body: bodyName(s, b) }) };
  return { state, line: say(`scientist.strip.health.${state}`, { name: s.applicant }) };
}

/** The setting the Sound switch shows and sets. */
interface SoundSwitch {
  on(): boolean;
  setOn(on: boolean): void;
}

/** The strip's three readings and the switch plate, kept before the notice; `update` rewrites only what changed. */
export function makeStrip(strip: HTMLElement, sound: SoundSwitch): { update(s: GameState, paused: boolean, atBench: boolean): void } {
  const make = (cls: string, tag = 'span') => {
    const el = document.createElement(tag);
    el.className = cls;
    strip.insertBefore(el, strip.querySelector('.notice'));
    return el;
  };
  const day = make('day');
  const time = make('time');
  const pace = make('pace');
  const healthEl = make('health').appendChild(document.createElement('span'));
  const set = (el: HTMLElement, text: string) => {
    if (el.textContent !== text) el.textContent = text;
  };

  // The switch plate: a brass plate, the word, and a toggle up for on. A click flips it; it never takes the keys'
  // focus (Space is the pause).
  const plate = make('switch-plate', 'button') as HTMLButtonElement;
  plate.type = 'button';
  plate.tabIndex = -1;
  const word = document.createElement('span');
  word.className = 'word';
  word.textContent = say('sound.switch');
  const toggle = document.createElement('span');
  toggle.className = 'toggle';
  const state = document.createElement('span');
  state.className = 'state';
  plate.append(word, toggle, state);
  const show = () => {
    const on = sound.on();
    plate.classList.toggle('on', on);
    plate.setAttribute('aria-pressed', String(on));
    state.textContent = say(on ? 'sound.switch.on' : 'sound.switch.off');
  };
  plate.addEventListener('mousedown', (e) => e.preventDefault());
  plate.addEventListener('click', () => {
    sound.setOn(!sound.on());
    show();
  });
  show();

  return {
    update(s, paused, atBench) {
      const t = timeOf(s.tick);
      set(day, say('scientist.strip.day', { n: t.day }));
      set(time, say('scientist.strip.time', { h: two(t.hour), m: two(t.minute) }));
      const night = atNightPace(s.clock, s.tick);
      const speed = s.clock.asleep ? 1 : s.clock.speed;
      set(pace, atBench ? say('bench.strip.stopped') : paused ? say('scientist.strip.paused') : night ? say('scientist.strip.night') : say('scientist.strip.speed', { n: speed }));
      pace.classList.toggle('paused', paused);
      const h = health(s);
      set(healthEl, h.line);
      if (healthEl.dataset.state !== h.state) healthEl.dataset.state = h.state;
    },
  };
}
