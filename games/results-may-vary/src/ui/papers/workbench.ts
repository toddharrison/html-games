// The workbench's paper (SPEC 10.1): the bench's work other than building, which is done at the benchtop (ui/bench/):
// the work under way (the fever, a device opened again and changed, sources filled and charged at the tools) and its progress, the
// devices lying on the bench and those on the device rack over it, by peg (take one up, or take it apart: its pieces
// back to the stores), and the device in hand (set it down: hung on the rack while a peg is free), each device with
// its sources and what they hold. It opens when the scientist is at the workbench with
// work under way there (else the benchtop opens), and carries a button that opens the benchtop. The benchtop's sheet
// shows the same work (`benchWork`), each act putting the bench away first, and there each device may be opened again.

import { say } from '../../content/text/index.ts';
import type { Command } from '../../sim/commands.ts';
import { RACK } from '../../content/base.ts';
import { buildKinds } from '../../sim/hook/pieces.ts';
import { deviceInHand } from '../../sim/scientist.ts';
import type { GameState } from '../../sim/state.ts';
import { fixtureBy } from '../../sim/world.ts';
import { list, sourceName, sourcesWords } from '../bench/report.ts';
import { button, el } from './draw.ts';
import type { Sheet } from './index.ts';
import { lookWord, timeLeft } from './pages.ts';

/** Is the scientist working at the workbench? */
export const atBench = (s: GameState) => fixtureBy(s, s.scientist.at)?.kind === 'workbench';

/**
 * The bench's work into `root`: the work under way, the devices lying there, those on the rack, the device in hand. `can`: may its
 * buttons act; `act` does what one asks; `open`, where given, opens a device again on the benchtop (offered with
 * nothing under way there); work-left lines update in place through `live`.
 */
export function benchWork(s: GameState, root: HTMLElement, can: boolean, act: (cmd: Command) => void, live: (() => void)[], open?: (n: number) => void): void {
  const bench = s.hook.bench;
  const lying = s.hook.devices.filter((d) => d.where === 'bench');
  const onRack = s.hook.devices.filter((d) => d.where === 'rack').sort((a, b) => a.peg! - b.peg!);
  const work = el('div', 'bench', root);
  if (bench?.job === 'fever' || bench?.job === 'fill') {
    let title: string;
    if (bench.job === 'fill') {
      const names = bench.fills.map((f) => say('bench.src.the', { name: 'grip' in f ? say('bench.src.grip') : sourceName(s.hook.sources[f.source - 1]!) }));
      title = say('bench.sheet.filling', { sources: list(names) });
    } else {
      const { core, mods } = buildKinds(s.hook.pieces, bench.build);
      const parts = list([core, ...mods].map(lookWord));
      title = bench.reopened ? say('bench.sheet.reopened', { n: bench.device, parts }) : say('bench.sheet.fever', { parts });
    }
    el('h3', '', work, title);
    const left = el('p', 'typed', work);
    const bar = el('div', 'progress', work);
    const fill = el('div', '', bar);
    live.push(() => {
      const b = s.hook.bench;
      if (b?.job !== 'fever' && b?.job !== 'fill') return;
      left.textContent = say('bench.sheet.feverLeft', { left: timeLeft(b.need - b.done) });
      fill.style.width = `${Math.floor((b.done * 100) / b.need)}%`;
    });
    if (!atBench(s)) el('p', 'note', work, say('bench.sheet.brokenOff'));
  }
  /** A device opened again is at work on the bench until it is done. */
  const inWork = (n: number) => bench?.job === 'fever' && bench.reopened && bench.device === n;
  const openIt = (row: HTMLElement, n: number) => {
    if (open) button(row, say('bench.sheet.openIt'), 'open', can && !bench, () => open(n)).dataset.device = String(n);
  };
  /** A device's row, lying on the bench or on the rack: its acts, or the work on it. */
  const row = (d: (typeof lying)[number], words: string) => {
    const r = el('div', 'lying', work);
    el('span', 'typed', r, words);
    if (inWork(d.n)) {
      el('span', 'typed', r, say('bench.sheet.inWork'));
      return;
    }
    if (bench?.job === 'dismantle' && bench.device === d.n) {
      const left = el('span', 'typed', r);
      live.push(() => {
        const b = s.hook.bench;
        if (b?.job === 'dismantle') left.textContent = say('bench.sheet.dismantling', { left: timeLeft(b.need - b.done) });
      });
      return;
    }
    openIt(r, d.n);
    button(r, say('bench.sheet.pickup'), 'pickup', can && s.scientist.hand === null, () => act({ c: 'pickup', device: d.n })).dataset.device = String(d.n);
    button(r, say('bench.sheet.dismantle'), 'dismantle', can && !bench, () => act({ c: 'dismantle', device: d.n })).dataset.device = String(d.n);
  };
  if (lying.length) {
    el('h3', '', work, say('bench.sheet.onBench'));
    for (const d of lying) row(d, say('bench.sheet.lying', { n: d.n, sources: sourcesWords(d.build, s.hook.sources) }));
  }
  if (onRack.length) {
    el('h3', '', work, say('bench.sheet.onRack'));
    for (const d of onRack) row(d, say('bench.sheet.hung', { peg: d.peg!, n: d.n, sources: sourcesWords(d.build, s.hook.sources) }));
  }
  if ((lying.length || onRack.length) && s.scientist.hand !== null) el('p', 'note', work, say('bench.sheet.handFull'));
  const inHand = s.hook.devices.find((d) => d.n === deviceInHand(s.scientist)) ?? null;
  if (inHand) {
    el('p', 'typed', work, say('bench.sheet.inHand', { n: inHand.n, sources: sourcesWords(inHand.build, s.hook.sources) }));
    openIt(work, inHand.n);
    const free = onRack.length < RACK.pegs && s.fixtures.some((f) => f.kind === 'deviceRack');
    button(work, say(free ? 'bench.sheet.hang' : 'bench.sheet.putdown'), 'putdown', can, () => act({ c: 'putdown' }));
  }
}

export const WORKBENCH: Sheet = {
  sig(ctx) {
    const s = ctx.state();
    const b = s.hook.bench;
    return JSON.stringify([b && (b.job === 'fever' ? [b.job, b.device, b.brokenOff] : [b.job, b.device]), s.hook.devices.map((d) => [d.n, d.where, d.peg, sourcesWords(d.build, s.hook.sources)]), s.scientist.hand, atBench(s)]);
  },

  draw(ctx, root) {
    const s = ctx.state();
    const live: (() => void)[] = [];
    el('h2', '', root, say('bench.sheet.title'));
    if (ctx.paused()) el('p', 'notice', root, say('papers.paused'));
    else if (!atBench(s)) el('p', 'notice', root, say('bench.sheet.away'));
    if (!s.hook.bench) button(root, say('bench.sheet.open'), 'bench', atBench(s), () => ctx.bench());
    benchWork(s, root, !ctx.paused() && atBench(s), ctx.send, live);
    const update = () => live.forEach((f) => f());
    update();
    return update;
  },
};
