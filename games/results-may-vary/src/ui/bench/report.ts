// What the benchtop says (SPEC 10.1), with no DOM: the slip's lines, the sheet's lines of sources and of the work,
// the names of what the device makes, and its sources in words. Only what the bench may say unprompted: which cores strike and on what, where the charge comes
// out and what kind of device that makes, what each line of sources gives its inlets at each setting of the dial and
// how many uses it holds (the form's rules, sim/hook/lines.ts), a source that is empty, a wrong meeting, what is
// missing to close (the case's own rules, sim/hook/flow.ts `closeProblems`), parts short, and the work once closed.
// Pieces by look, energies by name; never what anything does, or how much.

import { mountsOf, type Side } from '../../content/bench.ts';
import { isCoreLook } from '../../content/looks.ts';
import { say } from '../../content/text/index.ts';
import type { Flow, Problem } from '../../sim/hook/flow.ts';
import { drawOf, linesOf, sourcesOn, usesOf, type SourceOn } from '../../sim/hook/lines.ts';
import type { FittedSource } from '../../sim/hook/pieces.ts';
import type { Build, Charge, End, Piece, Source } from '../../sim/hook/types.ts';
import { lookWord, timeLeft } from '../papers/pages.ts';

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

/** A source's short name: "vial", "thistle tube", "battery pack", "grip’s cell". */
export function sourceName(s: Pick<FittedSource, 'thing' | 'shape'>): string {
  return say(`bench.src.${s.shape ?? s.thing}`);
}

/** What a source holds, in words: "empty", "5 of 8 measures", "2 of 4 measures of od"; the grip's cell "flat". */
export function levelWords(s: FittedSource): string {
  if (!s.level) return say(s.thing === 'grip' ? 'bench.src.flat' : 'bench.src.empty');
  return s.thing === 'vial' ? say('bench.src.levelOf', { n: s.level, holds: s.holds, energy: say(`bench.energy.${s.energy}`) }) : say('bench.src.level', { n: s.level, holds: s.holds });
}

/** A device's sources and what each holds, for the sheet: "the battery pack, 5 of 8 measures; the vial, empty". */
export function sourcesWords(build: Build, sources: readonly Source[]): string {
  const on = sourcesOn(build, sources);
  return on.length ? on.map((x) => say('bench.src.holding', { name: sourceName(x), level: levelWords(x) })).join('; ') : say('bench.src.none');
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A source fitted, named where it is: "the vial of od on the top", "the grip’s cell". */
function sourceAt(caseId: Build['case'], s: SourceOn): string {
  const name = s.thing === 'vial' && s.energy ? say('bench.src.of', { name: sourceName(s), energy: say(`bench.energy.${s.energy}`) }) : sourceName(s);
  return s.thing === 'grip' ? say('bench.src.the', { name }) : say('bench.src.on', { name, wall: say(`bench.wall.${mountsOf(caseId)[s.mount]?.side ?? 'W'}`) });
}

/**
 * Each line of sources and what it gives (SPEC 10.1): what each inlet is given at dials 1 to 3 and the uses it holds
 * at `dial`, or that its inlets get nothing; then each source fitted that is empty (the grip's cell only where it is on
 * a line: a grip that feeds nothing is a handle).
 */
export function sourceLines(build: Build, pieces: readonly Piece[], sources: readonly Source[], dial: number): string[] {
  const on = sourcesOn(build, sources);
  const lines = linesOf(build, pieces, sources);
  const gifts = [1, 2, 3].map((d) => drawOf(build, pieces, sources, d).lines);
  const uses = usesOf(build, pieces, sources, dial);
  const out: string[] = [];
  lines.forEach((l, i) => {
    if (!l.level) return;
    const who = cap(list(l.mounts.map((m) => sourceAt(build.case, on.find((x) => x.mount === m)!))));
    const many = l.mounts.length > 1 ? 'many' : 'one';
    const n = l.inlets.length;
    const each = gifts.map((g) => g[i]!.each);
    if (!each[0]) return void out.push(say(`bench.slip.short.${many}`, { sources: who, n }));
    const measures = (k: number) => say(k === 1 ? 'bench.slip.measure' : 'bench.slip.measures', { n: k });
    const gift = each.every((k) => k === each[0]) ? say('bench.slip.gift.every', { measures: measures(each[0]!) }) : each.map((k, d) => say('bench.slip.gift.at', { n: d ? k : measures(k), d: d + 1 })).join(', ');
    const u = uses[i]!.uses;
    out.push(
      say(`bench.slip.gives.${many}`, {
        sources: who,
        inlets: n > 1 ? say('bench.slip.inlet.each', { n }) : say('bench.slip.inlet.its'),
        gifts: gift,
        uses: say(u === 1 ? 'bench.slip.use' : 'bench.slip.uses', { n: u, d: dial }),
      }),
    );
  });
  for (const s of on) {
    if (s.level || (s.thing === 'grip' && !lines.some((l) => l.mounts.includes(s.mount)))) continue;
    out.push(say(s.thing === 'grip' ? 'bench.slip.flat' : 'bench.slip.emptySrc', { source: cap(sourceAt(build.case, s)) }));
  }
  return out;
}

/** The bench's work once closed, in words: how long, for how many things added or moved, measures filled and charged. */
export function workLine(work: { ticks: number; things: number; filled: number; charged: number }, opened: boolean): string {
  if (!work.ticks) return say(opened ? 'bench.slip.work.none' : 'bench.slip.work.nothing');
  const n = (k: string, v: number) => (v ? [say(`bench.slip.work.${k}.${v === 1 ? 'one' : 'many'}`, { n: v })] : []);
  const parts = [...n(opened ? 'moved' : 'put', work.things), ...n('filled', work.filled), ...n('charged', work.charged)];
  return say('bench.slip.work', { time: timeLeft(work.ticks), what: list(parts) });
}

/**
 * The slip: a line for the cores (or the empty case), one for each end the charge comes out of, what it makes, any
 * wrong meeting, and last what is missing to close (or parts short against the racks' `parts`, or that it may be
 * closed). The sources' lines and the work are the sheet's (`sourceLines`, `workLine`). `build` as filled.
 */
export function slipLines(build: Build, pieces: readonly Piece[], flow: Flow, problems: readonly Problem[], cost: { need: number; parts: number }): string[] {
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
  if (problems.length) out.push(say('bench.slip.missing', { list: problems.map((p) => say(`bench.problem.${p}`)).join('; ') }));
  else if (cost.parts < cost.need) out.push(say('bench.slip.parts', { need: cost.need, n: cost.parts }));
  else out.push(say('bench.slip.ready'));
  return out;
}
