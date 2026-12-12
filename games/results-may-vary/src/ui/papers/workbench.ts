// The workbench's paper (SPEC 10.1): the bench's work other than building, which is done at the benchtop (ui/bench/):
// the fever's progress, the devices lying on the bench (take one up, or take it apart: its pieces back to the stores),
// and the device in hand (recharge it, or set it down). It opens when the scientist is at the workbench with work
// under way there (else the benchtop opens), and carries a button that opens the benchtop. The benchtop's sheet shows
// the same work (`benchWork`), each act putting the bench away first.

import { HOOK } from '../../content/hook.ts';
import { say } from '../../content/text/index.ts';
import type { Command } from '../../sim/commands.ts';
import { buildKinds } from '../../sim/hook/pieces.ts';
import { deviceInHand } from '../../sim/scientist.ts';
import type { GameState } from '../../sim/state.ts';
import { fixtureBy } from '../../sim/world.ts';
import { list } from '../bench/report.ts';
import { button, el } from './draw.ts';
import type { Sheet } from './index.ts';
import { lookWord, timeLeft } from './pages.ts';

/** Is the scientist working at the workbench? */
export const atBench = (s: GameState) => fixtureBy(s, s.scientist.at)?.kind === 'workbench';

/**
 * The bench's work into `root`: the fever under way, the devices lying there, the device in hand. `can`: may its
 * buttons act; `act` does what one asks; work-left lines update in place through `live`.
 */
export function benchWork(s: GameState, root: HTMLElement, can: boolean, act: (cmd: Command) => void, live: (() => void)[]): void {
  const bench = s.hook.bench;
  const lying = s.hook.devices.filter((d) => d.where === 'bench');
  const work = el('div', 'bench', root);
  if (bench?.job === 'fever') {
    const { core, mods } = buildKinds(s.hook.pieces, bench.build);
    el('h3', '', work, say('bench.sheet.fever', { parts: list([core, ...mods].map(lookWord)) }));
    const left = el('p', 'typed', work);
    const bar = el('div', 'progress', work);
    const fill = el('div', '', bar);
    live.push(() => {
      const b = s.hook.bench;
      if (b?.job !== 'fever') return;
      left.textContent = say('bench.sheet.feverLeft', { left: timeLeft(b.need - b.done) });
      fill.style.width = `${Math.floor((b.done * 100) / b.need)}%`;
    });
    if (!atBench(s)) el('p', 'note', work, say('bench.sheet.brokenOff'));
  }
  if (lying.length) {
    el('h3', '', work, say('bench.sheet.onBench'));
    for (const d of lying) {
      const row = el('div', 'lying', work);
      el('span', 'typed', row, say('bench.sheet.lying', { n: d.n, charges: say('papers.charges', { n: d.charges, max: HOOK.charges }) }));
      if (bench?.job === 'dismantle' && bench.device === d.n) {
        const left = el('span', 'typed', row);
        live.push(() => {
          const b = s.hook.bench;
          if (b?.job === 'dismantle') left.textContent = say('bench.sheet.dismantling', { left: timeLeft(b.need - b.done) });
        });
        continue;
      }
      button(row, say('bench.sheet.pickup'), 'pickup', can && s.scientist.hand === null, () => act({ c: 'pickup', device: d.n })).dataset.device = String(d.n);
      button(row, say('bench.sheet.dismantle'), 'dismantle', can && !bench, () => act({ c: 'dismantle', device: d.n })).dataset.device = String(d.n);
    }
    if (s.scientist.hand !== null) el('p', 'note', work, say('bench.sheet.handFull'));
  }
  const inHand = s.hook.devices.find((d) => d.n === deviceInHand(s.scientist)) ?? null;
  if (inHand) {
    el('p', 'typed', work, say('bench.sheet.inHand', { n: inHand.n, charges: say('papers.charges', { n: inHand.charges, max: HOOK.charges }) }));
    if (bench?.job === 'recharge') {
      const left = el('p', 'typed', work);
      live.push(() => {
        const b = s.hook.bench;
        if (b?.job === 'recharge') left.textContent = say('bench.sheet.recharging', { n: b.device, left: timeLeft(b.need - b.done) });
      });
    } else {
      button(work, say('bench.sheet.recharge'), 'recharge', can && !bench && inHand.charges < HOOK.charges, () => act({ c: 'recharge' }));
      button(work, say('bench.sheet.putdown'), 'putdown', can, () => act({ c: 'putdown' }));
    }
  }
}

export const WORKBENCH: Sheet = {
  sig(ctx) {
    const s = ctx.state();
    const b = s.hook.bench;
    return JSON.stringify([b && (b.job === 'fever' ? [b.job, b.device, b.brokenOff] : [b.job, b.device]), s.hook.devices.map((d) => [d.n, d.where, d.charges]), s.scientist.hand, atBench(s)]);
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
