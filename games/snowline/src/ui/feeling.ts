// How the kid feels (2026-11-28): one set of rows, drawn small as a slip in the corner of the screen
// (only what needs seeing to, most pressing first) and large as the notebook's "How I feel" page (every
// vital, what's wrong, and what helps). The same words, bars, and paper in both, so they read as one
// thing. Words and thresholds are in content/feelings.ts.

import { CONDITIONS } from '../content/conditions.ts';
import { FEELINGS, FEELING_OK, WET_HELP, WET_WORDS } from '../content/feelings.ts';
import type { Condition, GameState } from '../sim/state.ts';
import { h } from './dom.ts';

interface FeelingRow {
  /** What it is: a vital's name, "wet", or a condition. */
  name: string;
  /** How it feels now, if it needs seeing to ("thirsty"), else null. */
  word: string | null;
  /** How full, 0–100, for a bar; null for a condition (no bar). */
  value: number | null;
  /** How pressing, 0–1: the slip lists the most pressing first. */
  urgency: number;
  help?: string;
  /** A condition's shape (SPEC 12.4: never told apart by colour alone). */
  shape?: string;
}

/** The word for a vital at this level, or null when it's fine. */
function word(words: [number, string][], v: number): string | null {
  for (const [below, w] of words) if (v < below) return w;
  return null;
}

/** Every row: each vital, then wet clothes, then each condition. */
function feelingRows(s: GameState): FeelingRow[] {
  const rows: FeelingRow[] = FEELINGS.map((f) => {
    const v = s.vitals[f.key];
    const w = word(f.words, v);
    return { name: f.name, word: w, value: v, urgency: w ? 1 - v / 100 : 0, help: f.help };
  });
  const wet = s.player.wet;
  const ww = WET_WORDS.find(([above]) => wet > above)?.[1] ?? null;
  rows.push({ name: 'wet', word: ww, value: null, urgency: ww ? (wet / 100) * 0.6 : 0, help: WET_HELP });
  for (const c of s.conditions) {
    if (c.since > s.tick) continue;
    const def = CONDITIONS[c.id];
    rows.push({ name: def.name, word: conditionWord(s, c), value: null, urgency: 0.25 + (c.sev / 100) * 0.6, shape: def.shape, help: def.help });
  }
  return rows;
}

/**
 * A condition's word now: one that creeps up (the cold) has a word for each stage, and none until it's
 * noticeable; frostbite, once it has bitten, is called that until it's healed.
 */
function conditionWord(s: GameState, c: Condition): string | null {
  const def = CONDITIONS[c.id];
  if (!def.words) return def.word;
  if (c.id === 'frostbite-hands' && s.memory['frost-bitten-hands']) return def.word;
  if (c.id === 'frostbite-feet' && s.memory['frost-bitten-feet']) return def.word;
  let w: string | null = null;
  for (const [from, word] of def.words) if (c.sev >= from) w = word;
  return w;
}

/** What needs seeing to, most pressing first. */
function needs(s: GameState): FeelingRow[] {
  return feelingRows(s)
    .filter((r) => r.word)
    .sort((a, b) => b.urgency - a.urgency);
}

/** A pencil bar, how full; red and pulsing when nearly empty. */
function meter(value: number): HTMLElement {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return h('span', { class: `meter${v <= 10 ? ' critical' : v <= 30 ? ' low' : ''}` }, h('span', { style: `width:${v}%` }));
}

/** The slip in the corner: what needs seeing to, a line each, or that all's well. */
/**
 * When nothing needs seeing to, the slip is just the notebook, pencilled (2026-11-28): a click opens it. Its
 * cover, a spiral down the side, and a few ruled lines.
 */
function notebookMark(): HTMLElement {
  const el = h('span', { class: 'book', 'aria-label': `${FEELING_OK}: open the notebook` });
  el.innerHTML =
    '<svg viewBox="0 0 20 22" width="1.5em" height="1.65em" fill="none" stroke="#3f392f" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M5 2.2 L17.4 1.8 L17.8 20.2 L5.3 20.6 Z"/>' +
    '<path d="M3 4.5 h3 M3 8.5 h3 M3 12.5 h3 M3 16.5 h3" stroke-width="1.1"/>' +
    '<path d="M8.5 7 L15.2 6.8 M8.5 10.4 L15 10.2 M8.6 13.8 L13.4 13.7" stroke-width="0.9" opacity="0.7"/>' +
    '</svg>';
  return el;
}

export function slipRows(s: GameState): HTMLElement[] {
  const rows = needs(s).slice(0, 5);
  if (!rows.length) return [notebookMark()];
  return rows.map((r) => h('p', { class: r.urgency > 0.75 ? 'bad' : '' }, h('span', { class: 'word' }, r.shape ? `${r.shape} ${r.word}` : r.word!), r.value !== null ? meter(r.value) : ''));
}

/** A key for the slip, so it's only redrawn when what it says changes. */
export function slipKey(s: GameState): string {
  return needs(s)
    .slice(0, 5)
    .map((r) => `${r.word}${r.value === null ? '' : Math.round(r.value / 5)}`)
    .join();
}

/** The notebook's "How I feel" page: every vital with its bar and word, what's wrong, and what helps. */
export function feelPage(s: GameState): HTMLElement {
  const rows = feelingRows(s);
  const vitals = rows.filter((r) => r.value !== null);
  const wrong = rows.filter((r) => r.value === null && r.word);
  return h(
    'div',
    { class: 'body' },
    h('h3', {}, 'How I feel'),
    h(
      'table',
      {},
      ...vitals.map((r) => h('tr', { class: r.word ? 'needs' : '' }, h('td', {}, r.name), h('td', {}, meter(r.value!)), h('td', { class: 'word' }, r.word ?? ''), h('td', { class: 'help' }, r.word ? r.help! : ''))),
    ),
    h('h3', {}, "What's wrong"),
    wrong.length
      ? h('ul', {}, ...wrong.map((r) => h('li', {}, r.shape ? `${r.shape} ` : '', h('b', {}, r.word!), r.name !== r.word ? ` (${r.name})` : '', r.help ? `: ${r.help}` : '')))
      : h('p', { class: 'empty' }, 'Nothing, for now.'),
  );
}
