// The ending screen (SPEC 4.3, 10.4, 10.5; M0's plain placeholder): once the expedition has ended, play stops and the
// page says which ending it was and what happened, specifically, from the sim's record (`GameState.end`): what did
// it and where on the body, where in the Deep, who was near, whether anyone came back; what became of each of the
// party; about how long it took. Two ways on: another hireling on a new seed, or the same seed again. Every word is
// in the text table.

import type { Grade, Place } from '../content/body.ts';
import { say } from '../content/text/index.ts';
import { KIND } from '../content/deep.ts';
import { hirelingBody } from '../sim/hireling.ts';
import { apart } from '../sim/party.ts';
import type { GameState } from '../sim/state.ts';
import { woundList } from './hands.ts';
import { nameOf } from './party.ts';

/** A turn is about two seconds of the world's time (SPEC 5.1). */
const SECONDS = 2;

/** Names as a list: "a", "a and b", "a, b and c". */
function listOf(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return say('end.and', { list: names.slice(0, -1).join(', '), last: names[names.length - 1]! });
}

/** A body as the screen names it: as the log does, and the hireling as "you". */
function who(s: GameState, body: number): string {
  return body === s.hireling.body ? say('end.you') : nameOf(s, body);
}

/** A wound in words: its grade at its place, and who gave it if anyone did. */
function woundWords(s: GameState, w: { grade: Grade; place: Place; by: number }): string {
  const wound = say(`end.wound.${w.grade}`, { place: say(`fight.place.${w.place}`) });
  return w.by >= 0 ? say('end.wound.by', { wound, by: who(s, w.by) }) : wound;
}

/** Where in the Deep a tile is, in words: by the landmarks of the level. */
export function whereOf(s: GameState, x: number, y: number): string {
  const l = s.level;
  const at = { x, y };
  if (apart(at, l.mouth) <= 3) return say('end.where.mouth');
  if (apart(at, l.crystalFront) <= 3) return say('end.where.crystal');
  if (apart(at, l.breakthrough) <= 2) return say('end.where.breakthrough');
  const kind = l.kind[y * l.w + x];
  if (kind === KIND.gallery || kind === KIND.rubble) return say('end.where.gallery');
  return say(apart(at, l.chamber) <= 8 ? 'end.where.chamber' : 'end.where.passage');
}

/** The screen's words: its title, the sim's own line for the ending, and what happened, a sentence a line. */
export function endingOf(s: GameState): { title: string; line: string; lines: string[] } {
  const end = s.end!;
  const me = hirelingBody(s);
  const lines: string[] = [];
  const d = end.death;
  if (d) {
    lines.push(say('end.death', { wound: woundWords(s, d), where: whereOf(s, d.x, d.y) }));
    const near = d.near.map((b) => nameOf(s, b)).filter((n) => n !== '');
    lines.push(near.length ? say('end.near', { list: listOf(near) }) : say('end.near.none'));
  } else {
    // As the foot says them: like with like, counted in words.
    const hurt = woundList(me.wounds);
    lines.push(hurt ? say('end.hurt', { list: hurt }) : say('end.unhurt'));
  }
  // Whether anyone came back: asked only of a hireling who was down at some point.
  if (d || me.down || me.cameRound || end.cameBack.length) {
    const came = end.cameBack.map((b) => nameOf(s, b));
    lines.push(came.length ? say(d ? 'end.cameBack.dead' : 'end.cameBack', { list: listOf(came) }) : say('end.cameBack.none'));
  }
  for (const p of end.party) {
    const name = nameOf(s, p.body);
    if (p.fate === 'dead' && p.death) lines.push(say('end.fate.dead', { name, where: whereOf(s, p.death.x, p.death.y), wound: woundWords(s, p.death) }));
    else lines.push(say(p.fate === 'there' && end.kind === 'dead' ? 'end.fate.waiting' : `end.fate.${p.fate}`, { name }));
  }
  const minutes = Math.round((end.turns * SECONDS) / 60);
  lines.push(minutes <= 1 ? say('end.time.minute') : minutes < 120 ? say('end.time.minutes', { n: minutes }) : say('end.time.hours', { n: Math.round(minutes / 60) }));
  return { title: say(`end.title.${end.kind}`), line: say(`fight.end.${end.kind}`), lines };
}

/**
 * The two ways on, each a button's label and the seed it starts: another hireling on a new seed (the page's own
 * randomness, outside the sim, made as the page's entry makes one), or the same seed again.
 */
export function waysOn(s: GameState): { label: string; seed: string }[] {
  return [
    { label: say('end.again.new'), seed: String(100000 + Math.floor(Math.random() * 900000)) },
    { label: say('end.again.same'), seed: s.setup.seed },
  ];
}

/**
 * Put the ending screen over `root`: the title, the sim's line, what happened, and the two ways on, each a button
 * that starts the page again on its seed (`go`).
 */
export function showEnding(root: HTMLElement, s: GameState, go: (seed: string) => void): void {
  const e = endingOf(s);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => {
    const x = document.createElement(tag);
    x.className = cls;
    x.textContent = text;
    return x;
  };
  const box = el('section', 'ending');
  box.append(el('h1', 'title', e.title), el('p', 'line', e.line));
  for (const l of e.lines) box.append(el('p', '', l));
  const row = el('div', 'again');
  for (const { label, seed } of waysOn(s)) {
    const b = el('button', 'answer', label);
    b.type = 'button';
    b.addEventListener('click', () => go(seed));
    row.append(b);
  }
  box.append(row);
  root.append(box);
}
