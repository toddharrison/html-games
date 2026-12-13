// The lab notebook, a bound book (SPEC 11.4): open at one spread, its pages listed on tabs down the fore-edge and
// turned at the corners. Method (inked from the start: the forms, the dose, steps, the case, the rule for ink, and
// the theory, every principle and modifier that might be, ticked when inked here, with the energies and what a fed
// inlet may raise); a page for each kind of component met (its look, hum, smell, role, how many held, its tallies in
// pencil strokes, the player's pencilled guess in the margin, and once established its name and per-step effect in
// ink, a wrong guess struck through and left), a core's with each energy fed into it below, tallied, guessed, and
// inked the same way; a page for each pairing met, the same; a page for each device (its blueprint in the fever's
// hand, a line legible once its part is inked; what each end will do; its trials; flaws seen). Before
// them, the inside cover: the owner's bookplate, a line to file a fair copy of the run away (the save as a file, SPEC
// 18.7), and *Withdraw the application* (SPEC 4.6, provisional, Q65), which asks once and ends the run as fled.
//
// The fever's hand is drawn: an uninked line puts only a scribble in the page, no words. A line seen turning
// legible for the first time resolves from its scribble into letters.

import { QUALITIES } from '../../content/bench.ts';
import { MODIFIER_IDS } from '../../content/modifiers.ts';
import { PRINCIPLE_IDS, PRINCIPLES } from '../../content/principles.ts';
import { say } from '../../content/text/index.ts';
import { endsAt } from '../../sim/hook/lines.ts';
import { keyOf } from '../../sim/hook/notebook.ts';
import { heldCount, storeKinds } from '../../sim/hook/pieces.ts';
import type { End, Known } from '../../sim/hook/types.ts';
import type { GameState } from '../../sim/state.ts';
import { button, el, scribble, swatch, tallyStrokes } from './draw.ts';
import type { PaperContext, Sheet } from './index.ts';
import { deviceView, feedsOf, guessOf, kindView, lawWord, lineSeed, lookWord, pageNames, pencil, theory, when, willLines, type KindView, type SignRow } from './pages.ts';

/** The page open, and the page key whose margin has its list of guesses out (the page's own, or a feed's on it). */
let page = 'method';
let picking: string | null = null;
/** The inside cover: whether *Withdraw* is asking, and when a fair copy was last filed (a tick), for the page's life. */
let asking = false;
let filed: { run: string; tick: number } | null = null;
/** Blueprint lines already seen legible (by seed): a line resolves from its scribble only the first time. */
const seenLegible: string[] = [];

/**
 * The page's frame held still (`?still=1`, the tour's screenshots): a legible line shows legible at once. Read from
 * the address, because `window.rmv.still` doesn't reach the papers (PaperContext has no still).
 */
function heldStill(): boolean {
  return new URLSearchParams(window.location.search).get('still') === '1';
}

function tab(name: string): string {
  if (name === 'cover') return say('papers.cover.tab');
  if (name === 'method') return say('papers.book.method');
  if (name.startsWith('kind:')) return lookWord(name.slice(5));
  return say('papers.book.device', { n: name.slice(7) });
}

/** Open a page, with no guess list out and no question asked. */
function openPage(to: string): void {
  page = to;
  picking = null;
  asking = false;
}

function turn(to: string, redraw: () => void): void {
  openPage(to);
  redraw();
}

/** The inside cover: the bookplate, the fair copy filed away, withdrawing; and the contents on the facing leaf. */
function coverSpread(ctx: PaperContext, s: GameState, names: string[], left: HTMLElement, right: HTMLElement, redraw: () => void): void {
  const plate = el('div', 'bookplate', left);
  el('div', 'plate-head', plate, say('papers.cover.plate'));
  el('div', 'plate-name', plate, s.applicant);
  el('div', 'plate-ref', plate, say('papers.cover.ref', { ref: s.setup.seed }));

  const file = el('div', 'cover-note', left);
  button(file, say('papers.cover.file'), 'file', true, () => {
    ctx.fileCopy();
    filed = { run: s.setup.seed, tick: ctx.state().tick };
    redraw();
  }).className = 'ink line-act';
  if (filed?.run === s.setup.seed) el('p', 'ink small', file, say('papers.cover.filed', { when: when(filed.tick) }));

  const out = el('div', 'cover-note', left);
  if (ctx.paused()) el('p', 'notice', out, say('papers.paused'));
  if (!asking) {
    button(out, say('papers.cover.withdraw'), 'withdraw', !ctx.paused(), () => {
      asking = true;
      redraw();
    }).className = 'ink line-act';
  } else {
    el('p', 'ink', out, say('papers.cover.ask'));
    const acts = el('div', 'cover-acts', out);
    button(acts, say('papers.cover.yes'), 'withdraw-yes', !ctx.paused(), () => {
      asking = false;
      if (!ctx.paused()) ctx.send({ c: 'withdraw' });
    }).className = 'ink line-act';
    button(acts, say('papers.cover.no'), 'withdraw-no', true, () => {
      asking = false;
      redraw();
    }).className = 'ink line-act';
  }

  el('h2', 'ink', right, say('papers.book.contents'));
  const list = el('div', 'contents', right);
  for (const name of names.slice(1)) {
    const b = button(list, tab(name), 'contents', true, () => turn(name, redraw));
    b.className = 'ink line-act';
    b.dataset.page = name;
  }
}

function methodSpread(known: Known, left: HTMLElement, right: HTMLElement): void {
  el('h2', 'ink', left, say('papers.book.method'));
  for (const k of ['ray', 'emitter', 'dose', 'steps', 'bench', 'established'] as const) {
    const p = el('p', 'ink', left);
    el('strong', '', p, `${say(`papers.book.${k}`)} `);
    p.append(say(`papers.book.${k}Rule`));
  }
  const t = theory(known);
  el('h2', 'ink', right, say('papers.book.theory'));
  const cols = el('div', 'theory', right);
  const list = (parent: HTMLElement, items: { id: string; word: string; found: boolean }[]) => {
    const ul = el('ul', 'ticks', parent);
    for (const i of items) {
      const li = el('li', i.found ? 'found' : '', ul, i.word);
      li.dataset.law = i.id;
    }
  };
  // Two columns: the principles of the body and the mind, then those of matter and the modifiers.
  const pcol = el('div', '', cols);
  const mcol = el('div', '', cols);
  el('h3', 'ink', pcol, say('papers.book.principles'));
  for (const g of t.principles) {
    const col = g.group === 'matter' ? mcol : pcol;
    el('h4', 'ink', col, say(`papers.book.group.${g.group}`));
    list(col, g.items);
  }
  el('h3', 'ink', mcol, say('papers.book.modifiers'));
  list(mcol, t.modifiers);
  // Known terms, never which raises which.
  el('h3', 'ink', pcol, say('papers.book.energies'));
  el('p', 'ink', pcol, t.energies.join(', '));
  el('h3', 'ink', mcol, say('papers.book.qualities'));
  el('p', 'ink', mcol, t.qualities.join(', '));
}

/** Tallies by sign, each kind of subject with its pencil strokes. */
function tallies(parent: HTMLElement, rows: SignRow[]): void {
  const box = el('div', 'tallies', parent);
  for (const r of rows) {
    const row = el('div', 'tally-row pencil', box);
    el('span', 'sign', row, r.label);
    for (const m of r.marks) {
      const mk = el('span', 'mark', row);
      el('span', 'who', mk, m.label);
      mk.appendChild(tallyStrokes(m.groups));
    }
  }
}

/**
 * A page's margin: the player's guess, pencilled (a click rubs it out), or the faint word that opens the list to pick
 * one from (principles for a core or a pairing, modifiers for a modifier, what a fed inlet may raise for a feed); and
 * the ink, once established. `big` is a page's own margin; a feed's on its core's page is smaller.
 */
function margin(parent: HTMLElement, run: string, v: KindView, big: boolean, redraw: () => void): void {
  const m = el('div', big ? 'margin' : 'margin small-margin', parent);
  m.dataset.click = 'margin';
  m.dataset.key = v.kind;
  if (v.guess) {
    const g = el('button', `pencil guess${v.guess.struck ? ' struck' : ''}`, m, say('papers.book.guess', { word: v.guess.word }));
    g.type = 'button';
    g.dataset.act = 'rub';
    g.disabled = v.ink !== null;
    g.addEventListener('click', () => {
      pencil(run, v.kind, null);
      redraw();
    });
  } else if (!v.ink) {
    const open = el('button', 'pencil faint', m, say('papers.book.margin'));
    open.type = 'button';
    open.dataset.act = 'guess';
    open.addEventListener('click', () => {
      picking = picking === v.kind ? null : v.kind;
      redraw();
    });
    if (picking === v.kind) {
      const principles = v.role === 'core' || v.role === 'pairing';
      const ids: readonly string[] = principles ? PRINCIPLE_IDS : v.role === 'feed' ? QUALITIES : MODIFIER_IDS;
      const pick = el('div', 'picker', m);
      for (const id of ids) {
        const b = el('button', 'pencil', pick, lawWord(id));
        b.type = 'button';
        b.dataset.law = id;
        if (principles) b.dataset.group = PRINCIPLES[id as keyof typeof PRINCIPLES].group;
        b.addEventListener('click', () => {
          pencil(run, v.kind, id);
          picking = null;
          redraw();
        });
      }
    }
  }
  if (v.ink) {
    const ink = el('div', big ? 'inked' : 'inked small-ink', parent);
    el('div', 'ink small', ink, say('papers.book.inked'));
    el('div', 'ink word', ink, v.ink.word);
    el('p', 'ink', ink, v.ink.effect);
  }
}

/** A kind's page, or a pairing's: on the left what it is and what was seen; on the right the margin and the ink, and a core's feeds. */
function kindSpread(known: Known, run: string, kind: string, held: number, left: HTMLElement, right: HTMLElement, redraw: () => void): void {
  const v = kindView(known, held, kind, guessOf(run, kind));
  if (!v) return;
  const head = el('div', 'kind-head', left);
  const k = keyOf(kind);
  for (const look of k.is === 'pairing' ? [k.a, k.b] : [kind]) head.appendChild(swatch(look));
  el('h2', 'ink look', head, v.look);
  if (v.role === 'pairing') el('p', 'ink', left, `${v.roleWord}.`);
  else {
    el('p', 'ink', left, v.describe);
    el('p', 'ink', left, `${v.roleWord}. ${say('papers.book.held', { n: v.held })}`);
  }
  el('p', 'ink small', left, say(v.role === 'pairing' ? 'papers.book.metPairing' : 'papers.book.met', { when: v.met }));
  el('h3', 'ink', left, say('papers.book.seen'));
  if (!v.rows.length) el('p', 'pencil', left, say('papers.book.nothingSeen'));
  tallies(left, v.rows);

  margin(right, run, v, true, redraw);

  // Each energy fed into a core of this kind: its own tallies, guess, and ink.
  const feeds = feedsOf(known, kind);
  if (!feeds.length) return;
  el('h3', 'ink', right, say('papers.book.fed'));
  for (const key of feeds) {
    const f = kindView(known, 0, key, guessOf(run, key))!;
    const k = keyOf(key);
    const box = el('div', 'feed', right);
    box.dataset.feed = key;
    el('h4', 'ink look', box, k.is === 'feed' ? say(`bench.energy.${k.energy}`) : f.look);
    if (!f.rows.length) el('p', 'pencil', box, say('papers.book.nothingSeen'));
    tallies(box, f.rows);
    margin(box, run, f, false, redraw);
  }
}

function deviceSpread(known: Known, run: string, n: number, ends: readonly End[] | undefined, fedAt: ((dose: number) => readonly End[]) | undefined, broken: boolean, left: HTMLElement, right: HTMLElement): void {
  const v = deviceView(known, run, n, ends, fedAt);
  if (!v) return;
  el('h2', 'ink', left, say('papers.book.device', { n }));
  el('p', 'ink', left, say('papers.book.builtFrom', { parts: v.parts.join(say('papers.book.and')) }));
  if (broken) el('p', 'ink', left, say('hook.flaw.burnout'));
  el('h3', 'ink', left, say('papers.book.blueprint'));
  const bp = el('div', 'blueprint', left);
  v.lines.forEach((l, i) => {
    const line = el('div', 'bp-line', bp);
    line.dataset.line = String(i);
    if (!l.legible) {
      line.classList.add('illegible');
      line.appendChild(scribble(l.seed));
      return;
    }
    line.classList.add('legible');
    const seed = lineSeed(run, n, i);
    if (!seenLegible.includes(seed) && !heldStill()) {
      // Seen legible for the first time: the scrawl resolves into the letters (not in a still frame: no fade).
      seenLegible.push(seed);
      line.classList.add('resolving');
      const ghost = scribble(seed);
      ghost.classList.add('ghost');
      line.appendChild(ghost);
    }
    el('span', 'hand', line, l.text);
  });
  if (v.will) {
    el('h3', 'ink', left, say('papers.book.will'));
    for (const e of v.will) {
      if (e.end) el('h4', 'ink', left, e.end);
      for (const w of willLines(e.will)) el('p', 'ink', left, w);
    }
  }
  el('h3', 'ink', right, say('papers.book.trials'));
  if (!v.trials.length) el('p', 'ink', right, say('papers.book.noTrials'));
  for (const t of v.trials) el('p', 'ink trial-line', right, t);
  el('h3', 'ink', right, say('papers.book.flaws'));
  if (!v.flaws.length) el('p', 'ink', right, say('papers.book.noFlaws'));
  for (const f of v.flaws) {
    const row = el('div', 'tally-row pencil', right);
    el('span', 'sign', row, f.label);
    row.appendChild(tallyStrokes(f.groups));
  }
}

export const NOTEBOOK: Sheet = {
  turnTo: openPage,

  sig(ctx) {
    const s = ctx.state();
    const guesses = s.known.kinds.map((k) => guessOf(s.setup.seed, k.kind));
    // (The sources' levels and each device's build: what a device will do goes by what its sources give it.)
    return JSON.stringify([page, picking, asking, filed, s.known, storeKinds(s).map((k) => heldCount(s, k)), s.hook.devices.map((d) => [d.where, d.build]), s.hook.sources, guesses]);
  },

  draw(ctx, root, redraw) {
    const s = ctx.state();
    const run = s.setup.seed;
    const names = pageNames(s.known);
    if (!names.includes(page)) page = 'method';
    const at = names.indexOf(page);

    const book = el('div', 'book', root);
    const spread = el('div', 'spread', book);
    spread.dataset.page = page;
    const left = el('div', 'page left', spread);
    const right = el('div', 'page right', spread);
    if (page === 'cover') coverSpread(ctx, s, names, left, right, redraw);
    else if (page === 'method') methodSpread(s.known, left, right);
    else if (page.startsWith('kind:')) kindSpread(s.known, run, page.slice(5), heldCount(s, page.slice(5)), left, right, redraw);
    else {
      const n = Number(page.slice(7));
      const d = s.hook.devices.find((x) => x.n === n);
      // What a device in one piece will do is told as its sources would feed it now, at each dial.
      const whole = d && d.where !== 'broken' && d.where !== 'apart';
      deviceSpread(s.known, run, n, d?.ends, whole ? (dose) => endsAt(d.build, s.hook.pieces, s.hook.sources, dose) : undefined, d?.where === 'broken', left, right);
    }

    // Turning: the corners, and the tabs down the fore-edge.
    const corner = (cls: string, to: number, label: string) => {
      const b = el('button', `corner ${cls}`, book);
      b.type = 'button';
      b.dataset.act = cls;
      b.title = label;
      b.setAttribute('aria-label', label);
      b.disabled = to < 0 || to >= names.length;
      b.addEventListener('click', () => turn(names[to]!, redraw));
    };
    corner('prev', at - 1, say('papers.book.prev'));
    corner('next', at + 1, say('papers.book.next'));
    const tabs = el('div', 'tabs', book);
    for (const name of names) {
      const t = el('button', `tab${name === page ? ' on' : ''}`, tabs, tab(name));
      t.type = 'button';
      t.title = tab(name);
      t.dataset.page = name;
      t.addEventListener('click', () => turn(name, redraw));
    }
  },
};
