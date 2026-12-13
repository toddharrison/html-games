// The console's sheet, on a clipboard (SPEC 11.1–11.3): the mount (mount the device in hand, take it down), the
// subject (load a rat from the rack by number, the animal from the pen, or a body in the scientist's hand; what
// the scale reads), the dose dial,
// running the trial and its progress, the trial's lines afterwards in the lab-report voice, and releasing the
// subject or trying again. The dose is set by clicking the dial, never by the digit keys (they are the speed).

import { say } from '../../content/text/index.ts';
import type { Body } from '../../sim/body.ts';
import { timeOf } from '../../sim/clock.ts';
import { bodyInHand } from '../../sim/hook/held.ts';
import { letOutTo, releaseTo } from '../../sim/hook/kept.ts';
import { canUse, drawOf, linesOf, sourcesOn } from '../../sim/hook/lines.ts';
import { sayLine, sayPhrase, who } from '../../sim/hook/notebook.ts';
import type { Device } from '../../sim/hook/types.ts';
import { deviceInHand } from '../../sim/scientist.ts';
import type { GameState } from '../../sim/state.ts';
import { fixtureBy } from '../../sim/world.ts';
import { button, el } from './draw.ts';
import type { Sheet } from './index.ts';
import { scale, timeLeft, two, when } from './pages.ts';

/** Is the scientist working at the console? */
const atConsole = (s: GameState) => fixtureBy(s, s.scientist.at)?.kind === 'console';

/** A body by the name it goes by before it is a subject: "Rat 3", "Boar 1". */
function nameOf(b: Body): string {
  return b.species === 'rat' ? say('core.body.rat', { n: b.num }) : say(`scientist.body.${b.species}`, { n: b.num });
}

/** The latest chamber trial's lines: the trial itself, then what was seen of it later. */
function record(s: GameState): string[] {
  let last = null;
  for (const t of s.hook.trials) if (t.from === 'chamber') last = t;
  if (!last) return [];
  return s.known.lines.filter((l) => l.trial === last.n).map((l) => `${when(l.tick)} ${sayLine(l)}`);
}

/**
 * Why a trial of the mounted device at this dose would be refused, in words: its sources empty, or what they give
 * feeding no core that reaches an end (sim/hook/lines.ts `canUse`). Null if it would fire.
 */
export function unfedNote(s: GameState, d: Device, dose: number): string | null {
  if (canUse(d.build, s.hook.pieces, s.hook.sources, dose)) return null;
  const dry = drawOf(d.build, s.hook.pieces, s.hook.sources, dose).lines.every((l) => l.why === 'empty');
  return dry ? say('papers.console.dry') : say('papers.console.unfed', { n: dose });
}

/** What the mounted device's sources hold, each that is on a line to an inlet, in words: "6 of 8 in the battery pack, 2 of 4 in the glass vial". */
export function heldNote(s: GameState, d: Device): string {
  const lines = linesOf(d.build, s.hook.pieces, s.hook.sources);
  return sourcesOn(d.build, s.hook.sources)
    .filter((x) => lines.some((l) => l.mounts.includes(x.mount)))
    .map((x) => say('papers.console.source', { n: x.level, max: x.holds, thing: say(`bench.thing.${x.thing}`) }))
    .join(', ');
}

export const CONSOLE: Sheet = {
  sig(ctx) {
    const s = ctx.state();
    const c = s.hook.chamber;
    const subject = s.bodies.find((b) => b.id === c.subject);
    const loadable = s.bodies.filter((b) => b.place === 'rack' || b.place === 'pen').map((b) => b.id);
    return JSON.stringify([c.device, c.subject, c.dose, c.job && [c.job.job, c.job.body], c.trial, c.keptUntil, subject?.scaleMass, s.hook.devices, s.hook.sources, s.scientist.hand, atConsole(s), loadable, record(s)]);
  },

  draw(ctx, root) {
    const s = ctx.state();
    const c = s.hook.chamber;
    const can = !ctx.paused() && atConsole(s);
    const live: (() => void)[] = [];
    const send = (cmd: Parameters<typeof ctx.send>[0]) => () => {
      if (!ctx.paused()) ctx.send(cmd);
    };
    /** A work-left line for a console job of this kind. */
    const progress = (parent: HTMLElement, job: 'mount' | 'load' | 'trial', line: (left: string) => string) => {
      const p = el('p', 'typed', parent);
      live.push(() => {
        const j = ctx.state().hook.chamber.job;
        if (j?.job === job) p.textContent = line(timeLeft(j.need - j.done));
      });
    };

    el('div', 'clip', root);
    el('h2', '', root, say('papers.console.title'));
    if (ctx.paused()) el('p', 'notice', root, say('papers.paused'));
    else if (!atConsole(s)) el('p', 'notice', root, say('papers.console.away'));

    // The mount.
    el('h3', '', root, say('papers.console.mount'));
    const mount = el('div', 'row', root);
    const mounted = s.hook.devices.find((d) => d.n === c.device) ?? null;
    const inHand = s.hook.devices.find((d) => d.n === deviceInHand(s.scientist)) ?? null;
    el('p', 'typed', mount, mounted ? say('papers.console.mounted', { n: mounted.n }) : say('papers.console.mountEmpty'));
    if (mounted) el('p', 'note', mount, say('papers.console.holds', { list: heldNote(s, mounted) }));
    if (c.job?.job === 'mount') progress(mount, 'mount', (left) => say('papers.console.fitting', { left }));
    else if (!mounted && inHand) button(mount, say('papers.console.doMount', { n: inHand.n }), 'mount', can && !c.job, send({ c: 'mount' }));
    else if (mounted) {
      button(mount, say('papers.console.unmount'), 'unmount', can && !c.job && s.scientist.hand === null, send({ c: 'unmount' }));
      // Hands full: the device held must be set down at the workbench before this one can come down.
      if (inHand) el('p', 'note', mount, say('papers.console.handFull', { n: inHand.n }));
    }

    // The subject.
    el('h3', '', root, say('papers.console.subject'));
    const subj = el('div', 'row', root);
    const subject = s.bodies.find((b) => b.id === c.subject) ?? null;
    if (subject) el('p', 'typed', subj, say('papers.console.subjectIn', { who: sayPhrase(who(subject)), mass: scale(subject.scaleMass) }));
    else el('p', 'typed', subj, say('papers.console.empty'));
    if (c.job?.job === 'load') {
      const b = s.bodies.find((x) => x.id === c.job!.body);
      if (b) progress(subj, 'load', (left) => say('papers.console.loading', { who: nameOf(b), left }));
    } else if (!subject) {
      const held = bodyInHand(s);
      if (held) {
        const btn = button(el('div', 'loads', subj), say('papers.console.loadHand', { who: nameOf(held) }), 'load', can && !c.job, send({ c: 'load', body: held.id }));
        btn.dataset.body = String(held.id);
      }
      for (const place of ['rack', 'pen'] as const) {
        const bodies = s.bodies.filter((b) => b.place === place);
        if (!bodies.length) continue;
        const row = el('div', 'loads', subj);
        el('span', 'label', row, say(`papers.console.${place}`));
        for (const b of bodies) {
          const btn = button(row, nameOf(b), 'load', can && !c.job, send({ c: 'load', body: b.id }));
          btn.dataset.body = String(b.id);
        }
      }
    }

    // The dose dial.
    el('h3', '', root, say('papers.console.dose'));
    const dial = el('div', 'dial', root);
    for (const n of [1, 2, 3] as const) {
      const set = c.dose === n;
      const b = button(dial, String(n), 'dose', can && !set && c.job?.job !== 'trial', send({ c: 'dose', n }));
      b.dataset.dose = String(n);
      b.classList.toggle('on', set);
      b.setAttribute('aria-pressed', String(set));
      if (set) el('span', 'set', b, say('papers.console.doseSet'));
    }

    // The trial.
    const trial = el('div', 'row trial', root);
    if (c.job?.job === 'trial') progress(trial, 'trial', (left) => say('papers.console.running', { left }));
    else {
      // A device its sources don't feed is not run: the sheet says why.
      const unfed = mounted && unfedNote(s, mounted, c.dose);
      if (unfed) el('p', 'note', trial, unfed).dataset.note = 'unfed';
      const ready = can && !c.job && mounted !== null && subject !== null && !unfed;
      button(trial, say(c.trial === null ? 'papers.console.trial' : 'papers.console.again'), 'trial', ready, send({ c: 'trial' }));
      if (subject && releaseTo(s)) button(trial, say('papers.console.release'), 'release', can && !c.job, send({ c: 'release' }));
      else if (subject) {
        // It fits neither its rack nor the pen: it stays in, unless the door is opened on purpose.
        el('p', 'note', trial, say('papers.console.nowhere', { who: nameOf(subject) }));
        button(trial, say('papers.console.letOut'), 'letOut', can && !c.job && letOutTo(s) !== null, send({ c: 'letOut' }));
      }
    }
    if (subject && c.keptUntil !== null) {
      const t = timeOf(c.keptUntil);
      el('p', 'note', trial, say('papers.console.kept', { hh: two(t.hour), mm: two(t.minute) }));
    }

    // The record: the latest trial's lines.
    const lines = record(s);
    if (lines.length) {
      el('h3', '', root, say('papers.console.record'));
      const rec = el('div', 'record', root);
      for (const l of lines) el('p', 'typed line', rec, l);
    }
    const update = () => live.forEach((f) => f());
    update();
    return update;
  },
};
