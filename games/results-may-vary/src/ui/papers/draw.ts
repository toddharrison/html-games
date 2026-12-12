// What the papers draw rather than write (SPEC 19.1): the fever's illegible hand, a signature, pencil tallies, and
// a component's swatch. SVG in code, no assets and no fonts. The scribble is seeded, so the same line is the same
// scrawl every time, and it is drawn from the seed alone: it holds nothing of what the line will say.
//
// A signature (SPEC 4.4) carries its own timing for being written a stroke at a time, in order, as a pen would:
// each stroke (a scrawl's path, a typed name's letter) has `--at` and `--for` in ms and the whole `data-ms`. It is
// drawn written; the class `writing` (form.css) plays the pen.

import { makeRng, nextInt, type RngState } from '@html-games/core';
import { CORE_LOOKS, MOD_LOOKS } from '../../content/looks.ts';

const NS = 'http://www.w3.org/2000/svg';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

/** A paper's control: `data-act` names it for scripts; disabled, a click does nothing. */
export function button(parent: HTMLElement, text: string, act: string, enabled: boolean, onClick: () => void): HTMLButtonElement {
  const b = el('button', '', parent, text);
  b.type = 'button';
  b.dataset.act = act;
  b.disabled = !enabled;
  b.addEventListener('click', onClick);
  return b;
}

function svg(cls: string, w: number, h: number): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('class', cls);
  s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.setAttribute('width', String(w));
  s.setAttribute('height', String(h));
  s.setAttribute('aria-hidden', 'true');
  return s;
}

function path(parent: SVGElement, d: string, attrs: Record<string, string> = {}): SVGPathElement {
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d);
  for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, v);
  parent.appendChild(p);
  return p;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const between = (r: RngState, lo: number, hi: number) => lo + nextInt(r, hi - lo + 1);

/** The pen's pace over a signature, CSS px a ms; its pause between strokes and words, ms; the longest it takes. */
const PEN_SPEED = 0.55;
const PEN_LIFT = 90;
const LETTER_MS = 80;
const SIGN_MAX_MS = 1800;

/** Time each stroke of a signature in turn, from its length in ms at the pen's pace, held to the longest. */
function timeStrokes(root: HTMLElement | SVGSVGElement, parts: { el: HTMLElement | SVGElement; ms: number; lift: number }[]): void {
  const total = parts.reduce((t, p) => t + p.lift + p.ms, 0);
  const k = total > SIGN_MAX_MS ? SIGN_MAX_MS / total : 1;
  let at = 0;
  for (const p of parts) {
    at += p.lift * k;
    p.el.style.setProperty('--at', `${Math.round(at)}ms`);
    p.el.style.setProperty('--for', `${Math.round(p.ms * k)}ms`);
    at += p.ms * k;
  }
  root.dataset.ms = String(Math.round(at));
}

/** A smooth pen stroke through points (Catmull-Rom as cubic Béziers). */
function stroke(pts: { x: number; y: number }[]): string {
  let d = `M ${r1(pts[0]!.x)} ${r1(pts[0]!.y)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    d += ` C ${r1(p1.x + (p2.x - p0.x) / 6)} ${r1(p1.y + (p2.y - p0.y) / 6)}, ${r1(p2.x - (p3.x - p1.x) / 6)} ${r1(p2.y - (p3.y - p1.y) / 6)}, ${r1(p2.x)} ${r1(p2.y)}`;
  }
  return d;
}

/**
 * Cursive that can't be read: words of humps, loops, and tails at a slant, with the odd crossing stroke. `scale` 1
 * is a notebook line (22 px tall); the width is the seed's, never the text's.
 */
function scrawlPaths(r: RngState, width: number, scale: number): { d: string; len: number }[] {
  const base = 16 * scale;
  const out: { d: string; len: number }[] = [];
  const along = (pts: { x: number; y: number }[]) => pts.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - pts[i]!.x, p.y - pts[i]!.y), 0);
  let x = 2 * scale;
  while (x < width - 24 * scale) {
    const letters = between(r, 2, 7);
    const pts: { x: number; y: number }[] = [{ x, y: base - between(r, 0, 2) * scale }];
    for (let i = 0; i < letters && x < width - 10 * scale; i++) {
      const w = between(r, 5, 9) * scale;
      const kind = nextInt(r, 8);
      // A peak (an x-height hump, or an ascender's loop), then down to the line (or a descender's tail).
      const top = base - (kind < 2 ? between(r, 12, 15) : between(r, 5, 8)) * scale;
      const bottom = kind === 7 ? base + between(r, 4, 6) * scale : base;
      const back = kind < 2 || kind === 7 ? 3 * scale : 0;
      pts.push({ x: x + w * 0.7 + (base - top) * 0.25, y: top });
      pts.push({ x: x + w - back, y: bottom });
      x += w;
    }
    pts.push({ x: x + 3 * scale, y: base - 3 * scale });
    // Humps run longer than the straight line through their points: a third more.
    out.push({ d: stroke(pts), len: along(pts) * 1.3 });
    // Now and then a stroke across, as a t is crossed.
    if (nextInt(r, 3) === 0) {
      const cx = pts[1]!.x;
      out.push({ d: `M ${r1(cx - 4 * scale)} ${r1(base - 8 * scale)} L ${r1(cx + 6 * scale)} ${r1(base - 9 * scale)}`, len: 10 * scale });
    }
    x += between(r, 6, 10) * scale;
  }
  return out;
}

/** A blueprint line in the fever's hand: nothing in it but ink. */
export function scribble(seed: string): SVGSVGElement {
  const r = makeRng(seed, 'scribble');
  const w = between(r, 260, 360);
  const s = svg('scribble', w, 24);
  for (const p of scrawlPaths(r, w, 1)) path(s, p.d);
  return s;
}

/** A signature nobody could read: the scrawl of an applicant who left the name blank, its strokes in order. */
export function scrawlSignature(seed: string): SVGSVGElement {
  const r = makeRng(seed, 'signature');
  const s = svg('signature scrawl', 230, 44);
  const parts = scrawlPaths(r, 150, 1.6).map((p, i) => ({ el: path(s, p.d, { pathLength: '100' }), ms: p.len / PEN_SPEED, lift: i === 0 ? 0 : PEN_LIFT }));
  timeStrokes(s, parts);
  return s;
}

/** A typed name signed in a hand: each letter in turn, the pen lifted between words. */
export function nameSignature(name: string): HTMLSpanElement {
  const s = el('span', 'signature');
  let lift = 0;
  const parts: { el: HTMLElement; ms: number; lift: number }[] = [];
  for (const ch of name) {
    if (ch === ' ') {
      s.append(' ');
      lift = PEN_LIFT * 2;
      continue;
    }
    parts.push({ el: el('span', 'letter', s, ch), ms: LETTER_MS, lift });
    lift = 0;
  }
  timeStrokes(s, parts);
  return s;
}

/** Pencil strokes for a tally: gates of five, four upright and one across. */
export function tallyStrokes(groups: readonly number[]): SVGSVGElement {
  const gw = 26;
  const s = svg('tally', Math.max(1, groups.length * gw), 16);
  groups.forEach((n, g) => {
    const x0 = g * gw + 3;
    for (let i = 0; i < Math.min(4, n); i++) path(s, `M ${x0 + i * 5} 2 L ${x0 + i * 5 + (i % 2 === 0 ? 0.6 : -0.4)} 14`);
    if (n === 5) path(s, `M ${x0 - 2} 12 L ${x0 + 18} 4`);
  });
  return s;
}

type Shape = 'gem' | 'round' | 'egg' | 'tube' | 'lump' | 'ring' | 'coil' | 'slab' | 'knob';

/** How each look is drawn on a swatch. */
const SHAPES: Readonly<Record<string, Shape>> = {
  violetCrystal: 'gem', amberValve: 'tube', blueGlobe: 'round', blackLodestone: 'lump', greenAmpoule: 'tube', redPrism: 'gem',
  porcelainSpindle: 'tube', brassGyroscope: 'ring', milkyOrb: 'round', cobaltTube: 'tube', pinkGeode: 'gem', smokedCylinder: 'tube',
  sulphurPhial: 'tube', silverEgg: 'egg', jadeDisc: 'ring', orangeBead: 'round',
  copperCoil: 'coil', greySponge: 'lump', bakeliteKnob: 'knob', steelSpring: 'coil', glassReed: 'slab', leadWasher: 'ring',
  corkBung: 'knob', micaSheet: 'slab', feltPad: 'slab', tinBaffle: 'slab', braidedWire: 'coil', boneToggle: 'tube',
};

/** A small drawing of a component, in its look's colour. */
export function swatch(kind: string): SVGSVGElement {
  const look = [...CORE_LOOKS, ...MOD_LOOKS].find((l) => l.id === kind);
  const fill = look?.colour ?? '#888888';
  const s = svg('swatch', 30, 30);
  const a = { fill, stroke: '#2a241a', 'stroke-width': '1.2', 'stroke-linejoin': 'round' };
  const shine = { fill: 'none', stroke: 'rgba(255,255,255,0.55)', 'stroke-width': '1.2', 'stroke-linecap': 'round' };
  switch (SHAPES[kind] ?? 'lump') {
    case 'gem':
      path(s, 'M 15 3 L 24 11 L 20 27 L 10 27 L 6 11 Z', a);
      path(s, 'M 6 11 L 24 11 M 15 3 L 12 11 L 15 27 M 15 3 L 18 11 L 15 27', { fill: 'none', stroke: 'rgba(0,0,0,0.3)', 'stroke-width': '0.8' });
      break;
    case 'round':
      path(s, 'M 15 4 A 11 11 0 1 1 14.9 4 Z', a);
      path(s, 'M 9 11 Q 11 7 15 7', shine);
      break;
    case 'egg':
      path(s, 'M 15 3 C 23 3 25 17 24 21 C 23 26 19 28 15 28 C 11 28 7 26 6 21 C 5 17 7 3 15 3 Z', a);
      path(s, 'M 10 11 Q 11 7 14 6', shine);
      break;
    case 'tube':
      path(s, 'M 11 4 L 19 4 L 19 24 Q 19 28 15 28 Q 11 28 11 24 Z', a);
      path(s, 'M 10 4 L 20 4', { stroke: '#2a241a', 'stroke-width': '2' });
      path(s, 'M 13.5 8 L 13.5 22', shine);
      break;
    case 'lump':
      path(s, 'M 6 16 C 5 9 11 5 16 6 C 22 6 26 11 25 17 C 24 24 18 27 13 26 C 8 25 6 21 6 16 Z', a);
      path(s, 'M 11 12 L 12 12.5 M 17 18 L 18 18.5 M 19 11 L 19.5 12', { fill: 'none', stroke: 'rgba(0,0,0,0.45)', 'stroke-width': '1.6', 'stroke-linecap': 'round' });
      break;
    case 'ring':
      path(s, 'M 15 4 A 11 11 0 1 1 14.9 4 Z M 15 10 A 5 5 0 1 0 15.1 10 Z', { ...a, 'fill-rule': 'evenodd' });
      break;
    case 'coil':
      path(s, 'M 5 15 C 7 5 10 5 10 15 C 10 25 13 25 13 15 C 13 5 16 5 16 15 C 16 25 19 25 19 15 C 19 5 22 5 22 15 C 22 25 25 25 25 15', { fill: 'none', stroke: fill, 'stroke-width': '3', 'stroke-linecap': 'round' });
      path(s, 'M 5 15 C 7 5 10 5 10 15 C 10 25 13 25 13 15 C 13 5 16 5 16 15 C 16 25 19 25 19 15 C 19 5 22 5 22 15 C 22 25 25 25 25 15', { fill: 'none', stroke: 'rgba(0,0,0,0.35)', 'stroke-width': '0.6' });
      break;
    case 'slab':
      path(s, 'M 6 8 L 24 6 L 25 22 L 7 24 Z', a);
      path(s, 'M 9 11 L 20 10', shine);
      break;
    case 'knob':
      path(s, 'M 8 10 L 22 10 L 24 25 L 6 25 Z', a);
      path(s, 'M 9 6 L 21 6 L 22 10 L 8 10 Z', { ...a, fill: 'rgba(0,0,0,0.25)' });
      break;
  }
  return s;
}
