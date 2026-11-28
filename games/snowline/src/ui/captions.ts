// Sound captions (docs/spec/12-sound.md), a setting, on by default: a few words toward each thing heard,
// at the edge of the screen in its direction, and what's all round at the top left, under the time.
// The bottom left is the log's: nothing is put where its lines build up (2026-11-28, they overlapped). They read the
// same hearing as Listen and the audio, so a player who can't hear gets the same clues.

import { ARROWS, bedLines, SOUND_WORDS } from '../content/soundText.ts';
import type { Hearing, Heard } from '../sim/hearing.ts';
import { h } from './dom.ts';

/** Where each compass point's caption sits, as % of the screen (0 north, clockwise). South and south-west sit high enough to clear the log. */
const SPOT: [number, number][] = [
  [50, 12],
  [84, 24],
  [92, 50],
  [84, 78],
  [50, 75],
  [12, 62],
  [8, 46],
  [16, 26],
];

export class Captions {
  readonly el = h('div', { class: 'sounds' });
  on = false;
  private key = '';

  update(heard: Hearing | null): void {
    if (!this.on || !heard) {
      if (this.key) this.el.replaceChildren();
      this.key = '';
      return;
    }
    // One per kind and way, only what stands out, at most four.
    const shown: Heard[] = [];
    for (const s of heard.sources) {
      if (!s.clear || shown.some((o) => o.kind === s.kind && o.dir === s.dir)) continue;
      shown.push(s);
      if (shown.length === 4) break;
    }
    const beds = bedLines(heard.beds).slice(0, 2);
    const key = shown.map((s) => `${s.kind}${s.dir}${Math.round(s.level * 4)}`).join() + beds.join();
    if (key === this.key) return;
    this.key = key;
    // Captions that share a spot (two things the same way, or right here) stack, a line apart, so none
    // lies over another (2026-11-28).
    const atSpot = new Map<number, number>();
    this.el.replaceChildren(
      ...shown.map((s) => {
        const words = SOUND_WORDS[s.kind].caption;
        const n = atSpot.get(s.dir) ?? 0;
        atSpot.set(s.dir, n + 1);
        // Things right here stack under the kid; elsewhere, below the first (above it at the bottom of the screen).
        const [x, y0] = s.dir < 0 ? [50, 58] : SPOT[s.dir]!;
        const y = y0 + (y0 > 70 ? -5.5 : 5.5) * n;
        const text = s.dir < 0 ? `(${words}, here)` : s.dir >= 5 || s.dir === 0 ? `${ARROWS[s.dir]} ${words}` : `${words} ${ARROWS[s.dir]}`;
        return h('div', { class: `cap ${s.level > 0.4 ? 'loud' : s.level < 0.22 ? 'faint' : ''}`, style: `left:${x}%;top:${y}%` }, text);
      }),
      ...(beds.length ? [h('div', { class: 'cap bed' }, beds.map((b) => b.toLowerCase()).join(' · '))] : []),
    );
  }
}
