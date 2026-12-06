// The generation screen (SPEC 5.2.8): history made a slice at a time while the page stays responsive
// (SPEC 17.8). The chart fills as lanes are charted and places founded, the year counts up, and the
// headlines go by. It ends on the present day and the ship waiting. Skipping runs the rest at once.

import { say } from '../content/text/text.ts';
import { beginGeneration, stepGeneration, whyAgain } from '../sim/sector/generate.ts';
import { nameAt, tell } from '../sim/sector/tell.ts';
import type { Sector } from '../sim/sector/types.ts';
import type { Setup } from '../sim/setup.ts';
import { drawSector } from '../render/map.ts';

/** About how long the history takes to watch, real seconds, whatever its length. */
const WATCH_SECONDS = 9;
/** How long the read-ahead may take of each frame, ms. */
const AHEAD_MS = 6;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

export function openGeneration(host: HTMLElement, setup: Setup, done: (sector: Sector) => void): { root: HTMLElement } {
  const root = el('div', 'paper-screen generating', host);
  const sheet = el('div', 'sheet clerk', root);
  el('h1', '', sheet, say('gen.title'));
  el('p', 'note', sheet, say('gen.note'));
  const year = el('div', 'gen-year num', sheet);
  const body = el('div', 'gen-body', sheet);
  const chart = el('div', 'gen-chart', body);
  const canvas = el('canvas', '', chart);
  const ctx = canvas.getContext('2d')!;
  const heads = el('ol', 'headlines', body);
  const foot = el('div', 'sheet-foot', sheet);
  const skip = el('button', 'small', foot, say('gen.skip'));
  skip.type = 'button';
  const present = el('p', 'present', foot);
  const aboard = el('button', 'sign', foot, say('gen.aboard'));
  aboard.type = 'button';
  aboard.hidden = true;

  // Two runs of the same history (SPEC 5.2.8, 5.7): the one she watches, at reading pace, and the clerk reading
  // ahead at full speed in the frame's spare time. A history that fails the sector's checks is found out seconds
  // in, not after she has watched all of it: the one she watches is dropped then, with the reason, for the next.
  let g = beginGeneration(setup.seed, setup.sector);
  const ahead = beginGeneration(setup.seed, setup.sector);
  let shown = 0;
  let attempt = 0;
  let last = performance.now();
  let owed = 0;
  let finished = false;
  const perSecond = Math.max(10, setup.sector.years / WATCH_SECONDS);

  const draw = () => {
    const r = chart.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(200, Math.floor(r.width));
    const h = Math.max(150, Math.floor(r.height));
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
    if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSector(ctx, g.w.s, w, h, finished && g.w.s.start ? { here: g.w.s.start.port } : {});
  };

  const headlines = () => {
    const s = g.w.s;
    if (g.attempt !== attempt) {
      attempt = g.attempt;
      shown = 0;
      heads.replaceChildren();
      // Why the last one would not do, as far as the clerk will say.
      const failed = ahead.failures[ahead.failures.length - 1] ?? g.failures[g.failures.length - 1];
      const why = failed ? whyAgain(failed) : null;
      el('li', 'again', heads, why ? say('gen.again', { why: say(`gen.why.${why.kind}`, { goods: why.goods.map((x) => say(`good.${x}`)).join(', ') }) }) : say('gen.againPlain'));
    }
    for (; shown < s.chronicle.length; shown++) {
      const e = s.chronicle[shown]!;
      if (e.fame < 3 && !(e.fame === 2 && (e.kind === 'charted' || e.kind.startsWith('lost') || e.kind === 'battle'))) continue;
      // Every headline is kept, to scroll back through; the list follows the newest unless she has scrolled up.
      const follow = heads.scrollHeight - heads.scrollTop - heads.clientHeight < 24;
      const li = el('li', `fame${e.fame}`, heads);
      el('span', 'num', li, String(e.year));
      li.append(` ${tell(s, e)}`);
      if (follow) heads.scrollTop = heads.scrollHeight;
    }
    year.textContent = say('gen.year', { year: g.w.year });
  };

  const finish = () => {
    finished = true;
    const s = g.w.s;
    skip.hidden = true;
    const st = s.start!;
    // The name she will carry, if the form gave her one (sim/sector/arrival.ts renames her as she is signed for).
    const ship = setup.applicant.shipName.trim() || nameAt(s, `#s${st.ship}`);
    present.textContent = say('gen.present', { year: s.year, ship, place: nameAt(s, `#l${st.port}`), org: nameAt(s, `#o${st.lender}`) });
    aboard.hidden = false;
    aboard.focus();
    draw();
  };

  const frame = (now: number) => {
    if (finished) return;
    owed += ((now - last) / 1000) * perSecond;
    last = now;
    // The clerk reads ahead for a few milliseconds of each frame, until the history that stands is known.
    const t0 = performance.now();
    while (!ahead.done && performance.now() - t0 < AHEAD_MS) stepGeneration(ahead, 2);
    if (ahead.attempt !== g.attempt) {
      g = beginGeneration(setup.seed, setup.sector, { from: ahead.attempt });
      owed = 0;
    }
    // Never past where the clerk has read: the watched history can't finish before it is known to stand.
    const years = Math.min(Math.floor(owed), ahead.done ? Infinity : Math.max(0, ahead.w.year - g.w.year - 1));
    owed = Math.min(owed - years, perSecond);
    if (years > 0 && stepGeneration(g, years)) {
      headlines();
      finish();
      return;
    }
    headlines();
    draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  skip.addEventListener('click', () => {
    while (!stepGeneration(ahead, 50));
    g = ahead;
    headlines();
    finish();
  });
  aboard.addEventListener('click', () => {
    root.remove();
    done(g.w.s);
  });
  return { root };
}
