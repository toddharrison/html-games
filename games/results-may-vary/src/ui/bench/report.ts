// What the benchtop says (SPEC 10.1), with no DOM: the slip's lines and the names of what the device makes. Only what
// the bench may say unprompted: which cores strike and on what, where the charge comes out and what kind of device
// that makes, a wrong meeting, what is missing to close (the case's own rules, sim/hook/flow.ts `closeProblems`), and
// parts short. Pieces by look, energies by name; never what anything does, or how much.

import { mountsOf, type Side } from '../../content/bench.ts';
import { isCoreLook } from '../../content/looks.ts';
import { say } from '../../content/text/index.ts';
import { partsFor, type Flow, type Problem } from '../../sim/hook/flow.ts';
import type { Build, Charge, End, Piece } from '../../sim/hook/types.ts';
import { lookWord } from '../papers/pages.ts';

/** "a, b and c" */
export function list(words: readonly string[]): string {
  return words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')}${say('papers.book.and')}${words[words.length - 1]}`;
}

/** What the device makes, in words: "a ray", "an emitter", "a ray and an emitter", "not yet a device". */
export function makesWord(makes: Flow['makes']): string {
  return say(`bench.makes.${makes.rays && makes.emitters ? 'both' : makes.rays ? 'ray' : makes.emitters ? 'emitter' : 'none'}`);
}

/** An end's thing and the wall it is on, as slots: { thing: 'barrel', wall: 'front' }. */
export function endSlots(caseId: Build['case'], end: Pick<End, 'mount' | 'thing'>): { thing: string; wall: string } {
  const side: Side = mountsOf(caseId)[end.mount]?.side ?? 'N';
  return { thing: say(`bench.thing.${end.thing}`), wall: say(`bench.wall.${side}`) };
}

/** A charge in words: its core by look, what drives it, and the modifiers it passes through. */
function chargeWords(c: Charge): string {
  const by = c.by ? (c.by.mods.length ? say('bench.slip.through', { charge: lookWord(c.by.kind), mods: list(c.by.mods.map(lookWord)) }) : lookWord(c.by.kind)) : null;
  const charge = by ? say('bench.slip.chargeBy', { look: lookWord(c.kind), by }) : say('bench.slip.charge', { look: lookWord(c.kind) });
  return c.mods.length ? say('bench.slip.through', { charge, mods: list(c.mods.map(lookWord)) }) : charge;
}

/**
 * The slip: a line for the cores (or the empty case), one for each end the charge comes out of, what it makes, any
 * wrong meeting, and what is missing to close (or parts short, or that it may be closed).
 */
export function slipLines(build: Build, pieces: readonly Piece[], flow: Flow, problems: readonly Problem[], parts: number): string[] {
  if (!build.placed.length && !build.laid.length && !build.fitted.length) return [say('bench.slip.empty')];
  const out: string[] = [];
  // What drives each core, as the ends' charges carry it.
  const drivers: Record<number, string> = {};
  const walk = (c: Charge) => {
    if (c.by) {
      drivers[c.piece] = lookWord(c.by.kind);
      walk(c.by);
    }
  };
  for (const e of flow.ends) for (const c of e.charges) walk(c);
  const cores: string[] = [];
  for (const p of build.placed) {
    const piece = pieces.find((x) => x.id === p.piece);
    if (!piece || !isCoreLook(piece.kind)) continue;
    const look = lookWord(piece.kind);
    const fed = flow.fed.filter((f) => f.piece === piece.id).map((f) => (f.n > 1 ? say('bench.slip.inlets', { energy: say(`bench.energy.${f.energy}`), n: f.n }) : say(`bench.energy.${f.energy}`)));
    if (!flow.struck.includes(piece.id)) cores.push(say('bench.slip.unfed', { look }));
    else if (!fed.length) cores.push(say('bench.slip.driven', { look, by: drivers[piece.id] ?? say('bench.slip.anotherCore') }));
    else if (drivers[piece.id]) cores.push(say('bench.slip.struckDriven', { look, energies: list(fed), by: drivers[piece.id]! }));
    else cores.push(say('bench.slip.struck', { look, energies: list(fed) }));
  }
  if (cores.length) out.push(cores.join(' '));
  if (flow.struck.length && !flow.ends.length) out.push(say('bench.slip.nowhere'));
  for (const e of flow.ends) {
    const charges = e.charges.map(chargeWords);
    out.push(say('bench.slip.end', { ...endSlots(build.case, e), charges: charges.length > 1 ? say('bench.slip.joined', { a: charges[0]!, b: charges[1]! }) : charges[0]! }));
  }
  if (flow.ends.length) out.push(say('bench.slip.makes', { makes: makesWord(flow.makes) }));
  if (flow.wrong.length) out.push(flow.wrong.length > 1 ? say('bench.slip.wrongs', { n: flow.wrong.length }) : say('bench.slip.wrong'));
  const need = partsFor(flow.makes);
  if (problems.length) out.push(say('bench.slip.missing', { list: problems.map((p) => say(`bench.problem.${p}`)).join('; ') }));
  else if (parts < need) out.push(say('bench.slip.parts', { need, n: parts }));
  else out.push(say('bench.slip.ready'));
  return out;
}
