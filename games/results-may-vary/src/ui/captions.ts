// Captions (SPEC 19.6): everything heard is also shown, so the game plays the same with the sound off. A few words
// in the scientist's hand at the source if it is in view, or at the screen's edge toward it (`creaking ›`). From
// the same hearing the sound plays (sim/hearing.ts): a held sound's caption stays while it is heard, a one-shot's
// for a few seconds, fading. Captions at one spot stack upward, loudest lowest; at most `MOST` show.
// A hum is its hum ("a low hum"), never what its core does: nothing here names anything unknown.

import { say } from '../content/text/index.ts';
import { cellToScreen, type Screen, type View } from '../render/camera.ts';
import type { Heard } from '../sim/hearing.ts';

export type Edge = 'left' | 'right' | 'up' | 'down';

/** How long a one-shot's caption stays, and the last part of that over which it fades, in ms *(provisional)*. */
const SHOWN_MS = 3000;
const FADE_MS = 1000;
/** The most captions on screen at once, the loudest. */
const MOST = 6;
/** Pixels kept clear at the screen's edge, and a stacked caption's step. */
const MARGIN = 14;
const LINE = 17;
/** Captions closer than this (px) share a spot and stack. */
const SAME_SPOT = 24;
/** Below this level (of 1,000) a caption is written fainter. */
const FAINT = 80;

/** A heard thing's few words, turned toward the edge it is beyond if it is out of view. */
export function captionText(h: Pick<Heard, 'kind' | 'hum' | 'dose'>, edge: Edge | null = null): string {
  const hum = say(`sound.hum.${h.hum ?? 'unknown'}`);
  const what = h.kind === 'hum' ? hum : h.kind === 'fire' ? say(`sound.fire.${h.dose}`, { hum }) : say(`sound.${h.kind}`);
  return edge ? say(`sound.edge.${edge}`, { what }) : what;
}

/**
 * Where a caption for a sound at (x, y) mm goes, in CSS pixels: at the source on screen, else held to the edge it is
 * beyond (the side it is furthest past, left or right first on a tie).
 */
export function captionSpot(view: View, screen: Screen, x: number, y: number): { x: number; y: number; edge: Edge | null } {
  const p = cellToScreen(view, screen, x / 1000, y / 1000);
  const x0 = MARGIN;
  const x1 = screen.w - MARGIN;
  const y0 = screen.top + MARGIN;
  const y1 = screen.h - MARGIN;
  const out = { left: x0 - p.x, right: p.x - x1, up: y0 - p.y, down: p.y - y1 };
  let edge: Edge | null = null;
  for (const e of ['left', 'right', 'up', 'down'] as const) if (out[e] > 0 && (!edge || out[e] > out[edge])) edge = e;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return { x: clamp(p.x, x0, x1), y: clamp(p.y, y0, y1), edge };
}

interface Shown {
  el: HTMLElement;
  heard: Heard;
  /** A one-shot's time to go, ms; null for a held sound (it goes when no longer heard). */
  until: number | null;
}

/** The captions' layer over the cutaway, under the papers. */
export function makeCaptions(root: HTMLElement): { update(held: Heard[], once: Heard[], view: View, screen: Screen, now: number): void } {
  const layer = document.createElement('div');
  layer.className = 'captions';
  root.insertBefore(layer, root.querySelector('.papers'));
  const shown: Shown[] = [];
  const add = (heard: Heard, until: number | null) => {
    const el = document.createElement('div');
    el.className = 'caption';
    layer.appendChild(el);
    shown.push({ el, heard, until });
  };

  return {
    update(held, once, view, screen, now) {
      // One-shots join for a while; held sounds are what is heard now.
      for (const h of once) add(h, now + SHOWN_MS);
      for (const h of held) {
        const was = shown.find((c) => c.until === null && c.heard.key === h.key);
        if (was) was.heard = h;
        else add(h, null);
      }
      for (let i = shown.length - 1; i >= 0; i--) {
        const c = shown[i]!;
        const gone = c.until === null ? !held.some((h) => h.key === c.heard.key) : now >= c.until;
        if (gone) {
          c.el.remove();
          shown.splice(i, 1);
        }
      }

      // The loudest few, placed; the rest hidden. Each stacks above those already at its spot.
      const order = [...shown].sort((a, b) => b.heard.level - a.heard.level);
      const placed: { x: number; y: number }[] = [];
      order.forEach((c, i) => {
        if (i >= MOST) {
          c.el.hidden = true;
          return;
        }
        const spot = captionSpot(view, screen, c.heard.x, c.heard.y);
        const below = placed.filter((p) => Math.abs(p.x - spot.x) < SAME_SPOT && Math.abs(p.y - spot.y) < SAME_SPOT).length;
        placed.push({ x: spot.x, y: spot.y });
        const text = captionText(c.heard, spot.edge);
        if (c.el.textContent !== text) c.el.textContent = text;
        c.el.hidden = false;
        // Centred over its spot (held inside the screen), lifted by the captions under it.
        const half = c.el.offsetWidth / 2;
        const x = Math.min(screen.w - MARGIN - half, Math.max(MARGIN + half, spot.x));
        const y = spot.y - LINE * below - (spot.edge === 'down' ? LINE : 0);
        c.el.style.transform = `translate(${Math.round(x - half)}px, ${Math.round(y - LINE)}px)`;
        c.el.classList.toggle('faint', c.heard.level < FAINT);
        c.el.style.opacity = c.until === null ? '' : String(Math.min(1, (c.until - now) / FADE_MS));
      });
    },
  };
}
