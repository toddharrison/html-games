// The hand's tag (SPEC 19.3, 7.4; provisional, Q65): a manila tag tied on with string at the foot of the screen, in
// the papers' look, saying what is in hand: a device's number, the device drawn small as it was built, its sources
// at their levels (with a toggle switch beside it if it carries an emitter dish, which sends `switch`), its core's
// look, each source's level as pips (a group a source, in mount order, its energy's letter before it while it holds
// anything), why a use at its dial would be refused (its sources are empty; no core is fed at this dial: read through
// `sim/hook/lines.ts` `canUse` and `drawOf`), and its dial (1, 2, 3, set by a click here, or R); or a body's name. *Set down* puts what is held down at
// the feet (G). While the hands are at work, what they are doing and how far. Nothing on it says what a device
// does: not its principle, not its modifiers, not even once the notebook has inked them (that is the notebook's to
// say).
//
// It is the driven body's hand: driving a body with no hands (a swap, SPEC 7.7), the tag is put away. The sim keeps
// what was held in `scientist.hand` all the while (not dropped, and no command can use it, sim/hook/held.ts
// `canAct`); it is in hand again when the scientist is back in a body with hands.

import { LETTER, type EnergyId } from '../content/bench.ts';
import { SPECIES } from '../content/species.ts';
import { say } from '../content/text/index.ts';
import { deviceShape, drawDevice, type DeviceLook } from '../render/bodies/device.ts';
import type { Pen } from '../render/bodies/pen.ts';
import type { Command } from '../sim/commands.ts';
import { bodyInHand } from '../sim/hook/held.ts';
import { canUse, drawOf, sourcesOn } from '../sim/hook/lines.ts';
import type { Device } from '../sim/hook/types.ts';
import { deviceInHand } from '../sim/scientist.ts';
import type { GameState } from '../sim/state.ts';
import { bodyName } from './hover.ts';
import { button, el, swatch } from './papers/draw.ts';
import { lookWord } from './papers/pages.ts';

/** A source's level on the tag: what it holds (null, nothing), and a pip for each measure it holds full, those it holds filled. */
interface SourcePips {
  energy: EnergyId | null;
  pips: boolean[];
}

/** What the hand's tag shows: a device (with why a use at its dial would be refused, or null), a body, or (a take under way) only the work. */
type HandTagView =
  | { kind: 'device'; n: number; core: string; look: string; sources: SourcePips[]; refused: 'empty' | 'unfed' | null; dial: 1 | 2 | 3; job: string | null }
  | { kind: 'body'; name: string; job: string | null }
  | { kind: 'empty'; job: string };

/** The hand's tag, worked out from the state; null when the hand is empty and idle, or the driven body has none. */
export function handTag(s: GameState): HandTagView | null {
  if (SPECIES[s.bodies[s.scientist.body]!.species].plan !== 'upright') return null;
  const job = s.hook.hand ? say(`papers.hand.job.${s.hook.hand.job}`) : null;
  const n = deviceInHand(s.scientist);
  const d = n === null ? null : (s.hook.devices.find((x) => x.n === n) ?? null);
  if (d) {
    const sources = sourcesOn(d.build, s.hook.sources).map((x) => ({ energy: x.level > 0 ? x.energy : null, pips: Array.from({ length: x.holds }, (_, i) => i < x.level) }));
    return { kind: 'device', n: d.n, core: d.core, look: lookWord(d.core), sources, refused: refusal(s, d), dial: d.dial, job };
  }
  const b = bodyInHand(s);
  if (b) return { kind: 'body', name: bodyName(s, b), job };
  return job ? { kind: 'empty', job } : null;
}

/**
 * Why a use at the device's dial would be refused: `empty`, every line its sources make holds nothing; `unfed`, they
 * hold something but no core is fed at this dial (or nothing reaches one). Null when it may be used.
 */
function refusal(s: GameState, d: Device): 'empty' | 'unfed' | null {
  if (canUse(d.build, s.hook.pieces, s.hook.sources, d.dial)) return null;
  const { lines } = drawOf(d.build, s.hook.pieces, s.hook.sources, d.dial);
  return lines.length && lines.every((l) => l.why === 'empty') ? 'empty' : 'unfed';
}

/** The device drawing on the tag, in CSS pixels. */
const DRAWN = { w: 150, h: 60 };
/** The tag's pen: a pixel a unit, no light, nothing moving. */
const PEN: Pen = { px: 1, t: 0, still: true, detail: true, col: (hex) => hex };

/** A device drawn as built, as large as fits the tag's drawing. */
function drawnDevice(parent: HTMLElement, d: DeviceLook): void {
  const canvas = el('canvas', 'device', parent);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(DRAWN.w * dpr);
  canvas.height = Math.round(DRAWN.h * dpr);
  const c = canvas.getContext('2d');
  if (!c) return;
  const b = deviceShape(d.build, 1, false).box;
  const k = Math.min((DRAWN.w - 6) / (b.x1 - b.x0), (DRAWN.h - 6) / (b.y1 - b.y0));
  c.scale(dpr, dpr);
  c.translate(DRAWN.w / 2 - ((b.x0 + b.x1) / 2) * k, DRAWN.h / 2 - ((b.y0 + b.y1) / 2) * k);
  drawDevice(c, PEN, d, k);
}

/** The tag on the page. `update` each frame redraws it only when what it shows changes. */
export function makeHandTag(root: HTMLElement, send: (cmd: Command) => void): { update(s: GameState, paused: boolean): void } {
  const tag = el('div', 'hand-tag', root);
  tag.hidden = true;
  tag.dataset.tag = 'hand';
  // A button pressed here never takes the keyboard's focus (Space is the pause).
  tag.addEventListener('mousedown', (e) => e.preventDefault());
  let sig = '';
  let fill: HTMLElement | null = null;

  return {
    update(s, paused) {
      const v = handTag(s);
      const j = s.hook.hand;
      const d = v?.kind === 'device' ? s.hook.devices.find((x) => x.n === v.n) : undefined;
      const next = JSON.stringify([v, paused, d?.on]);
      if (next !== sig) {
        sig = next;
        tag.replaceChildren();
        fill = null;
        tag.hidden = v === null;
        if (!v) return;
        el('div', 'string', tag);
        el('div', 'eyelet', tag);
        const card = el('div', 'card', tag);
        if (v.kind === 'device') {
          el('div', 'printed', card, say('hook.device', { n: v.n }));
          if (d) {
            const row = el('div', 'device-row', card);
            drawnDevice(row, { ...d, sources: s.hook.sources });
            if (d.build.fitted.some((f) => f.thing === 'dish')) {
              // A toggle switch: the lever up and the lamp lit when on.
              const sw = button(row, '', 'switch', !paused && !j, () => send({ c: 'switch' }));
              sw.className = d.on ? 'switch on' : 'switch';
              sw.setAttribute('aria-pressed', String(d.on));
              sw.setAttribute('aria-label', say('papers.hand.switch'));
              sw.title = say('papers.hand.switch');
              el('span', 'lamp', sw);
              el('span', 'lever', sw);
            }
          }
          const look = el('div', 'look', card);
          look.appendChild(swatch(v.core));
          el('span', 'hand', look, v.look);
          if (v.sources.length) {
            const pips = el('div', 'pips', card);
            el('span', 'label', pips, say('papers.hand.sources'));
            for (const src of v.sources) {
              const group = el('span', 'source', pips);
              if (src.energy) el('span', 'letter', group, LETTER[src.energy]);
              for (const on of src.pips) el('span', on ? 'pip on' : 'pip', group);
            }
          }
          if (v.refused) el('div', 'refused hand', card, say(`papers.hand.${v.refused}`));
          const dial = el('div', 'hand-dial', card);
          el('span', 'label', dial, say('papers.hand.dial'));
          for (const n of [1, 2, 3] as const) {
            const b = button(dial, String(n), 'dial', !paused && v.dial !== n && !j, () => send({ c: 'dial', n }));
            b.dataset.dial = String(n);
            b.classList.toggle('on', v.dial === n);
            b.setAttribute('aria-pressed', String(v.dial === n));
          }
        } else if (v.kind === 'body') el('div', 'printed', card, v.name);
        if (v.kind !== 'empty') button(card, say('papers.hand.drop'), 'drop', !paused && !j, () => send({ c: 'drop' }));
        if (v.job) {
          el('div', 'job hand', card, v.job);
          fill = el('div', '', el('div', 'work', card));
        }
      }
      if (fill && j) fill.style.width = `${Math.floor((j.done * 100) / j.need)}%`;
    },
  };
}
