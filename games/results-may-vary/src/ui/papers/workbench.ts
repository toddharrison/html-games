// The workbench's sheet (SPEC 10.1, 10.2): the cabinet's stock by look, hum, and smell, each with its swatch; one
// core and up to two modifiers picked for a ray (the only form); what the notebook can predict of the build from
// inked parts and nothing more, a pencilled guess shown in pencil; starting the build; the fever's progress; taking
// up the finished device, or taking one apart (its components back to the cabinet); recharging the one in hand.
// The plan is the paper's until the build is sent.

import { HOOK } from '../../content/hook.ts';
import { say } from '../../content/text/index.ts';
import { inkedAs } from '../../sim/hook/notebook.ts';
import { deviceInHand } from '../../sim/scientist.ts';
import type { GameState } from '../../sim/state.ts';
import { fixtureBy } from '../../sim/world.ts';
import { button, el, swatch } from './draw.ts';
import type { Sheet } from './index.ts';
import { describeKind, guessOf, lawWord, lookWord, predict, timeLeft, willLines } from './pages.ts';

/** The build being planned: a core kind and up to two modifier kinds. */
const plan: { core: string | null; mods: string[] } = { core: null, mods: [] };

const held = (s: GameState, kind: string) => s.hook.stock.find((x) => x.kind === kind)?.n ?? 0;
/** Is the scientist working at the workbench? */
const atBench = (s: GameState) => fixtureBy(s, s.scientist.at)?.kind === 'workbench';

/** Keep the plan to what the cabinet holds. */
function tidy(s: GameState): void {
  if (plan.core !== null && held(s, plan.core) < 1) plan.core = null;
  plan.mods = plan.mods.filter((m, i) => plan.mods.slice(0, i + 1).filter((x) => x === m).length <= held(s, m));
}

/** "a violet crystal and a copper coil" */
function partsWords(kinds: readonly string[]): string {
  const looks = kinds.map(lookWord);
  return looks.length < 2 ? (looks[0] ?? '') : `${looks.slice(0, -1).join(', ')}${say('papers.book.and')}${looks[looks.length - 1]}`;
}

export const WORKBENCH: Sheet = {
  sig(ctx) {
    const s = ctx.state();
    tidy(s);
    const b = s.hook.bench;
    const inks = s.known.kinds.map((k) => k.ink?.as ?? '');
    const guesses = s.hook.stock.map((x) => guessOf(s.setup.seed, x.kind));
    return JSON.stringify([s.hook.stock, s.hook.parts, b && (b.job === 'fever' ? [b.job, b.core, b.mods, b.brokenOff] : [b.job, b.device]), s.hook.devices, s.scientist.hand, atBench(s), inks, guesses, plan]);
  },

  draw(ctx, root, redraw) {
    const s = ctx.state();
    const run = s.setup.seed;
    const live: (() => void)[] = [];
    const can = !ctx.paused() && atBench(s);

    el('h2', '', root, say('papers.bench.title'));
    el('p', 'typed note', root, say('papers.bench.form'));
    if (ctx.paused()) el('p', 'notice', root, say('papers.paused'));
    else if (!atBench(s)) el('p', 'notice', root, say('papers.bench.away'));

    // The cabinet.
    el('h3', '', root, say('papers.bench.stock'));
    const list = el('ul', 'stock', root);
    const stocked = s.hook.stock.filter((x) => x.n > 0);
    if (!stocked.length) el('li', 'note', list, say('papers.bench.empty'));
    for (const st of stocked) {
      const core = s.known.kinds.find((k) => k.kind === st.kind)?.role === 'core';
      const li = el('li', 'stock-row', list);
      li.dataset.kind = st.kind;
      li.appendChild(swatch(st.kind));
      const words = el('div', 'words', li);
      el('div', 'describe', words, describeKind(s.known, st.kind));
      el('div', 'note', words, `${say(`hook.role.${core ? 'core' : 'modifier'}`)}. ${say('papers.bench.held', { n: st.n })}`);
      const acts = el('div', 'acts', li);
      if (core) {
        const chosen = plan.core === st.kind;
        const b = button(acts, say(chosen ? 'papers.bench.isCore' : 'papers.bench.asCore'), 'core', true, () => {
          plan.core = chosen ? null : st.kind;
          redraw();
        });
        b.classList.toggle('on', chosen);
        b.setAttribute('aria-pressed', String(chosen));
      } else {
        const inPlan = plan.mods.filter((m) => m === st.kind).length;
        if (inPlan > 0) el('span', 'in-plan', acts, say('papers.bench.inPlan', { n: inPlan }));
        button(acts, say('papers.bench.add'), 'add', plan.mods.length < HOOK.maxMods && inPlan < st.n, () => {
          plan.mods.push(st.kind);
          redraw();
        });
        if (inPlan > 0)
          button(acts, say('papers.bench.remove'), 'remove', true, () => {
            plan.mods.splice(plan.mods.lastIndexOf(st.kind), 1);
            redraw();
          });
      }
    }

    // The build: what is chosen, what the notebook predicts of it, and starting it.
    const bench = s.hook.bench;
    const lying = s.hook.devices.filter((d) => d.where === 'bench');
    if (!bench || bench.job !== 'fever') {
      el('h3', '', root, say('papers.bench.plan'));
      const box = el('div', 'plan', root);
      if (plan.core === null) el('p', 'note', box, say('papers.bench.noCore'));
      else {
        el('p', 'typed', box, partsWords([plan.core, ...plan.mods]));
        el('h4', '', box, say('papers.bench.predict'));
        const p = predict(s.known, plan.core, plan.mods);
        const said = el('div', 'predict', box);
        const kinds = [plan.core, ...plan.mods].filter((k, i, all) => all.indexOf(k) === i);
        for (const k of kinds) {
          const as = inkedAs(s.known, k);
          const row = el('p', as ? 'ink' : 'hand', said, as ? say('papers.bench.inked', { look: lookWord(k), word: lawWord(as) }) : say('papers.bench.uninked', { look: lookWord(k) }));
          const g = as ? null : guessOf(run, k);
          if (g) el('span', 'pencil guess', row, ` ${say('papers.book.guess', { word: lawWord(g) })}`);
        }
        if (p.will) for (const line of willLines(p.will)) el('p', 'ink', said, line);
        else el('p', 'hand note', said, say('papers.bench.cannot'));
      }
      el('p', 'note', box, say('papers.bench.parts', { n: s.hook.parts, need: HOOK.rayParts }));
      if (s.hook.parts < HOOK.rayParts) el('p', 'note', box, say('papers.bench.noParts'));
      button(box, say('papers.bench.build'), 'build', can && !bench && s.hook.parts >= HOOK.rayParts && plan.core !== null, () => {
        if (ctx.paused() || plan.core === null) return;
        ctx.send({ c: 'build', core: plan.core, mods: plan.mods.slice() });
        plan.core = null;
        plan.mods = [];
      });
    }

    // The bench: the fever under way, the devices lying there, the device in hand (set down, or recharged).
    const work = el('div', 'bench', root);
    if (bench?.job === 'fever') {
      el('h3', '', work, say('papers.bench.fever', { parts: partsWords([bench.core, ...bench.mods]) }));
      const left = el('p', 'typed', work);
      const bar = el('div', 'progress', work);
      const fill = el('div', '', bar);
      live.push(() => {
        const b = ctx.state().hook.bench;
        if (b?.job !== 'fever') return;
        left.textContent = say('papers.bench.feverLeft', { left: timeLeft(b.need - b.done) });
        fill.style.width = `${Math.floor((b.done * 100) / b.need)}%`;
      });
      if (!atBench(s)) el('p', 'note', work, say('papers.bench.brokenOff'));
    }
    if (lying.length) {
      el('h3', '', work, say('papers.bench.onBench'));
      for (const d of lying) {
        const row = el('div', 'lying', work);
        el('span', 'typed', row, say('papers.bench.lying', { n: d.n, charges: say('papers.charges', { n: d.charges, max: HOOK.charges }) }));
        const apart = bench?.job === 'dismantle' && bench.device === d.n;
        if (apart) {
          const left = el('span', 'typed', row);
          live.push(() => {
            const b = ctx.state().hook.bench;
            if (b?.job === 'dismantle') left.textContent = say('papers.bench.dismantling', { left: timeLeft(b.need - b.done) });
          });
          continue;
        }
        const b = button(row, say('papers.bench.pickup'), 'pickup', can && s.scientist.hand === null, () => {
          if (!ctx.paused()) ctx.send({ c: 'pickup', device: d.n });
        });
        b.dataset.device = String(d.n);
        const take = button(row, say('papers.bench.dismantle'), 'dismantle', can && !bench, () => {
          if (!ctx.paused()) ctx.send({ c: 'dismantle', device: d.n });
        });
        take.dataset.device = String(d.n);
      }
      if (s.scientist.hand !== null) el('p', 'note', work, say('papers.bench.handFull'));
    }
    const inHand = s.hook.devices.find((d) => d.n === deviceInHand(s.scientist)) ?? null;
    if (inHand) {
      el('p', 'typed', work, say('papers.bench.inHand', { n: inHand.n, charges: say('papers.charges', { n: inHand.charges, max: HOOK.charges }) }));
      if (bench?.job === 'recharge') {
        const left = el('p', 'typed', work);
        live.push(() => {
          const b = ctx.state().hook.bench;
          if (b?.job === 'recharge') left.textContent = say('papers.bench.recharging', { n: b.device, left: timeLeft(b.need - b.done) });
        });
      } else {
        button(work, say('papers.bench.recharge'), 'recharge', can && !bench && inHand.charges < HOOK.charges, () => {
          if (!ctx.paused()) ctx.send({ c: 'recharge' });
        });
        button(work, say('papers.bench.putdown'), 'putdown', can, () => {
          if (!ctx.paused()) ctx.send({ c: 'putdown' });
        });
      }
    }
    const update = () => live.forEach((f) => f());
    update();
    return update;
  },
};
