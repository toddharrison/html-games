// The HUD (SPEC 2 pillar 2, 7.1, 12.1): as little as possible. The day; a slip of the notebook in the
// corner saying what needs seeing to (thirsty, cold, queasy), the small form of the "How I feel" page
// (ui/feeling.ts), which a click on it opens; what the kid is doing; and the last few lines of the log.

import { partOfDay } from '../content/text.ts';
import type { GameState } from '../sim/state.ts';
import { clock, formatClock } from '../sim/time.ts';
import { WEATHER } from '../content/weather.ts';
import { skyNow, weatherAt, weatherNow } from '../sim/weather.ts';
import { WEATHER_TEXT } from '../content/weatherText.ts';
import type { World } from '../sim/world.ts';
import { TECHNIQUES } from '../content/insights.ts';
import { h } from './dom.ts';
import { slipKey, slipRows } from './feeling.ts';

/** Log lines that pop up as notes instead (SPEC 12.2): the kid's thoughts, in quotes, and what was worked out. */
const REALIZED = new Set(TECHNIQUES.map((t) => t.learned));
const isNote = (text: string) => text.startsWith('“') || REALIZED.has(text);

export class Hud {
  readonly el = h('div', { class: 'hud' });
  private readonly when = h('div', { class: 'when' });
  /** What needs seeing to, on a slip of the notebook; a click opens the "How I feel" page. */
  private readonly slip = h('div', { class: 'slip', title: 'How I feel (click for the page)' });
  /** Called when the slip is clicked: `idle` when nothing needs seeing to and it shows only the notebook. */
  onSlip: (idle: boolean) => void = () => {};
  private readonly task = h('div', { class: 'task' }, h('span', { class: 'label' }), h('span', { class: 'bar' }, h('span', { class: 'fill' })));
  private readonly lines = h('div', { class: 'lines' });
  private readonly caption = h('div', { class: 'caption' });
  /** What the slip shows now (`slipKey`); never '-' so the first update always draws it. */
  private lastKey = '-';
  private shownLog = 0;
  private captionTimer = 0;

  constructor() {
    this.slip.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      this.onSlip(this.lastKey === '');
    });
    this.el.append(this.when, this.slip, this.task, this.lines, this.caption);
  }

  /** Start fresh for a new run, showing nothing older than now. */
  reset(state: GameState): void {
    this.shownLog = state.log.length;
    this.lines.replaceChildren();
    this.lastKey = '-';
  }

  /** `covered`: the kid is under a roof that keeps the rain off (the overhang, a lean-to, a hut). */
  update(s: GameState, taskLabel: string | null, w?: World, covered = false): void {
    const c = clock(s.tick);
    const watch = s.inventory.some((i) => i.k === 'watch');
    const sleeping = s.sleep ? (s.sleep.awake ? ' · resting' : ' · asleep') : '';
    const wid = weatherAt(s);
    // Wet weather where it's falling as snow is called that.
    const snowName = w && weatherNow(s, w).snow ? WEATHER_TEXT.snowName[wid] : undefined;
    // Set by hand in the dev panel: its own words.
    const set = skyNow(s);
    const sky = set.set ? ` · ${set.name}` : wid === 'clear' ? '' : ` · ${snowName ?? WEATHER[wid].name}`;
    // Under a roof, it says so (2026-11-29, the user: "i was just standing there and not sure if i was out of the rain").
    const text = `Day ${c.day} · ${watch ? formatClock(c) : partOfDay(c.minute)}${sky}${covered ? ' · under cover' : ''}${sleeping}`;
    if (text !== this.when.textContent) this.when.textContent = text;

    const key = slipKey(s);
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.slip.replaceChildren(...slipRows(s));
      // All's well: just the notebook, to open it.
      const idle = key === '';
      this.slip.classList.toggle('idle', idle);
      this.slip.title = idle ? 'The notebook (J)' : 'How I feel (click for the page)';
    }

    this.task.classList.toggle('on', !!s.task && !!taskLabel);
    if (s.task && taskLabel) {
      (this.task.firstChild as HTMLElement).textContent = taskLabel;
      ((this.task.lastChild as HTMLElement).firstChild as HTMLElement).style.width = `${Math.round(100 * (1 - s.task.left / s.task.total))}%`;
    }

    if (s.log.length < this.shownLog) this.shownLog = 0;
    if (s.log.length > this.shownLog) {
      for (const l of s.log.slice(this.shownLog)) {
        if (isNote(l.text)) continue;
        // Said again while it's still up: once is enough.
        if ([...this.lines.children].some((x) => x.textContent === l.text && !x.classList.contains('old'))) continue;
        const p = h('p', {}, l.text);
        this.lines.append(p);
        setTimeout(() => p.classList.add('old'), 9000);
        setTimeout(() => p.remove(), 11000);
      }
      while (this.lines.childElementCount > 4) this.lines.firstElementChild!.remove();
      this.shownLog = s.log.length;
    }
  }

  /** Show lines of text in the middle of the screen, fading after `ms`. */
  say(lines: readonly string[], ms = 6000): void {
    this.caption.replaceChildren(...lines.map((l) => h('p', {}, l)));
    this.caption.classList.add('on');
    clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => this.caption.classList.remove('on'), ms);
  }
}
