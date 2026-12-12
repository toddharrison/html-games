// Cage tags (SPEC 8.1, 19.5 row 5, 19.4): a manila tag hung on the rat rack, the pen, and the test chamber's
// subject, of the hand's tag's family. A thing in the lab, not a panel: it hangs beside its cage, shown while the
// pointer is over the cage and pinned by a click on it (put away by Esc or the next click). One entry a body in the
// cage. The printed part typed in capitals: the body's number, its base, the day it came. Then, in the applicant's
// hand, only what a keeper knows: its temper and nerve in the tender's words (SPEC 8.5), its harm in words, the mass
// the scale gave after a trial weighed it, and what was seen of it, from the notebook's lines on trials it was the
// subject of. Never a number nobody measured; never what a device did beyond what was seen. A dead body is dead.
//
// Temper and nerve in words *(provisional)*: SPEC 8.5 gives the words, not the bands; 0–3, 4–6, 7–10 are the bands
// sim/minds.ts acts on (a temper of 3 or less runs, 7 or more attacks).

import { say } from '../content/text/index.ts';
import { cageRect, caged, type Cage } from '../render/overlay.ts';
import { cellToScreen, type Screen, type View } from '../render/camera.ts';
import type { Body } from '../sim/body.ts';
import { timeOf } from '../sim/clock.ts';
import { harmState } from '../sim/harm.ts';
import { sayPhrase } from '../sim/hook/notebook.ts';
import type { Phrase } from '../sim/hook/types.ts';
import type { GameState } from '../sim/state.ts';
import { bodyName } from './hover.ts';
import { el } from './papers/draw.ts';
import { scale, when } from './papers/pages.ts';

/** The trials' lines a tag shows of a body: the latest few. */
const SEEN_LINES = 3;

/** One body's entry on a cage tag. */
export interface TagEntry {
  id: number;
  /** The printed part: "Rat 3. Base: lab rat. In: day 1." (typed in capitals). */
  printed: string;
  /** In the hand: its temper and nerve, its harm, the scale's mass if a trial weighed it, then what was seen. */
  temper: string;
  harm: string;
  mass: string | null;
  seen: string[];
  dead: boolean;
}

/** A band of 0–10 in the tender's words: 0–3, 4–6, 7–10. */
function band<T>(n: number, words: readonly [T, T, T]): T {
  return n <= 3 ? words[0] : n <= 6 ? words[1] : words[2];
}

/** Is this phrase of a trial's line something seen of the subject itself (not of the device, nor of others near)? */
function ofSubject(p: Phrase): boolean {
  return p.key.startsWith('hook.eye.') || (p.key.startsWith('hook.obs.') && p.key !== 'hook.obs.kin');
}

/** A body's entry, from the state: only what was measured or seen. */
export function tagEntry(s: GameState, b: Body): TagEntry {
  const st = harmState(b);
  const trials = s.hook.trials.filter((t) => t.subject === b.id);
  const seen: string[] = [];
  let weighed: string | null = null;
  for (const line of s.known.lines) {
    const t = line.trial === null ? undefined : trials.find((x) => x.n === line.trial);
    if (!t) continue;
    const what = line.phrases.filter(ofSubject);
    if (what.length) seen.push(`${when(line.tick)} ${say('papers.tag.seen', { n: t.n, what: what.map(sayPhrase).join(' ') })}`);
    // The scale's reading, as the line wrote it (only the chamber's lines have one).
    const m = t.from === 'chamber' ? line.phrases.find((p) => p.key.startsWith('hook.obs.mass')) : undefined;
    const after = m?.slots?.b;
    if (after && typeof after === 'object') weighed = sayPhrase(after);
  }
  // On the scale now, after a trial: what it reads.
  const c = s.hook.chamber;
  if (c.subject === b.id && b.place === 'chamber' && c.trial !== null) weighed = scale(b.scaleMass);
  return {
    id: b.id,
    printed: say('papers.tag.printed', { name: bodyName(s, b), base: say(`papers.tag.base.${b.species}`), day: timeOf(0).day }),
    temper: `${say(`papers.tag.temper.${band(b.temper, ['placid', 'irritable', 'savage'])}`)} ${say(`papers.tag.nerve.${band(b.nerve, ['bolts', 'wary', 'stands'])}`)}`,
    harm: say(`papers.tag.harm.${st}`),
    mass: weighed === null ? null : say('papers.tag.mass', { mass: weighed }),
    seen: seen.slice(-SEEN_LINES),
    dead: st === 'dead',
  };
}

/** A cage's tag: an entry for each body in it. */
export function cageTag(s: GameState, cage: Cage): TagEntry[] {
  return caged(s, cage).map((b) => tagEntry(s, b));
}

/** The tag on the page, hung beside its cage. `update` each frame: the cage hovered (or null), the view. */
export function makeCageTag(root: HTMLElement): {
  pin(cage: Cage | null): void;
  update(s: GameState, hovered: Cage | null, view: View, screen: Screen): boolean;
} {
  const tag = el('div', 'cage-tag', root);
  tag.hidden = true;
  tag.dataset.tag = 'cage';
  let pinned: Cage | null = null;
  let sig = '';
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') pinned = null;
  });

  return {
    pin(cage) {
      pinned = cage;
    },
    /** Draws the tag; true if one is shown for the cage hovered. */
    update(s, hovered, view, screen) {
      const cage = hovered ?? pinned;
      const rect = cage && cageRect(s, cage);
      const entries = cage ? cageTag(s, cage) : [];
      if (!cage || !rect) {
        tag.hidden = true;
        sig = '';
        return false;
      }
      const next = JSON.stringify([cage, entries]);
      if (next !== sig) {
        sig = next;
        tag.replaceChildren();
        tag.dataset.cage = cage.kind;
        el('div', 'string', tag);
        el('div', 'eyelet', tag);
        const card = el('div', 'card', tag);
        if (!entries.length) el('div', 'hand', card, say('papers.tag.empty'));
        for (const e of entries) {
          const entry = el('div', e.dead ? 'entry dead' : 'entry', card);
          entry.dataset.body = String(e.id);
          el('div', 'printed', entry, e.printed);
          el('div', 'hand', entry, `${e.temper} ${e.harm}`);
          if (e.mass) el('div', 'hand', entry, e.mass);
          for (const line of e.seen) el('div', 'hand seen', entry, line);
        }
      }
      tag.hidden = false;
      // Beside the cage: to its right, or its left if there is no room; kept on the screen.
      const a = cellToScreen(view, screen, rect.x, rect.y);
      const b = cellToScreen(view, screen, rect.x + rect.w, rect.y + rect.h);
      const w = tag.offsetWidth;
      const h = tag.offsetHeight;
      const right = b.x + 10 + w <= screen.w;
      const x = right ? b.x + 10 : a.x - 10 - w;
      const y = Math.max(screen.top + 4, Math.min(screen.h - h - 4, a.y));
      tag.classList.toggle('left', !right);
      tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      return hovered !== null;
    },
  };
}
