// What flows through a case (SPEC 10.1), for any arrangement, and whether it may be closed. Reads no laws (nor does
// anything it imports): a piece's role is its look's (content/looks.ts), so the bench's screen may show the flow.
//
// - A source screwed on gives its energy in at its mount, into whatever meets the case's wall there, while it holds
//   anything: a vial what it holds, a battery pack or the grip's cell galvanic current. An empty one gives nothing.
// - Conduit carries whatever reaches it, out of every other opening of the same channel: brass has one channel, a
//   copper crossover or double bend two, kept apart.
// - An inlet of that energy is fed. At a use (`given`), only an inlet given a volume is fed: the draw says which
//   (sim/hook/lines.ts `drawOf`). A core strikes on any one feed it takes, or when a struck core's charge reaches
//   its charge inlet (it is driven).
// - A struck core's charge leaves by every outlet, through any modifier it meets (in at a charge inlet, out at every
//   outlet), to every end (a barrel, a dish) it reaches. A charge reaching another core's charge inlet drives it and
//   goes no further; a charge meeting an outlet stops there.
// - A meeting of the wrong types passes nothing and is listed in `wrong`: an energy at a charge fitting, at an
//   inlet of another energy, or at an end; a charge at an energy inlet or at a thing that gives an energy.
// - Two charges at one end are joined, whatever drove them; one core's charge reaching an end by two ways is one
//   charge (the first way found, outlets in the piece's order). A charge never runs back into a core already in its
//   chain, so two cores driving each other give each a driver that is driven by nothing.
// Ends are in mount order; the charges at an end in the order their cores were placed.

import { BENCH, CONDUIT, CONDUIT_IDS, ENERGIES, FORMS, inCase, mountsOf, OUTSIDE, OUTSIDE_IDS, type EnergyId, type FittingType, type Side } from '../../content/bench.ts';
import { isCoreLook } from '../../content/looks.ts';
import { conduitChannels, fittedSource, OPP, STEP, turnedCells, turnedFittings } from './pieces.ts';
import type { Build, Charge, End, Feed, Fitting, Piece, Source } from './types.ts';

export interface Flow {
  /** Core piece ids that strike, in the order placed. */
  struck: number[];
  /** Inlets fed, by core piece (in the order placed) and energy (in the energies' order), with the volume each is given. */
  fed: { piece: number; energy: EnergyId; n: number; volumes: number[] }[];
  /** Every fitting and conduit opening the flow runs through, and what runs there: for drawing it. */
  carrying: { x: number; y: number; side: Side; what: FittingType; dir: 'in' | 'out' }[];
  /** Meetings of the wrong types, which pass nothing. */
  wrong: { x: number; y: number; side: Side }[];
  ends: End[];
  makes: { rays: number; emitters: number };
}

/** Why a case can't be closed: its own rules (geometry, mounts, flow, the form's needs), never what is held or the parts. */
export type Problem = 'empty' | 'outside' | 'overlap' | 'badMount' | 'tooMany' | 'tooManyCores' | 'noCore' | 'unstruck' | 'noEnd' | 'noTrigger' | 'noGrip';

/** A cell's side as a key. */
export const key = (x: number, y: number, side: Side) => `${x},${y},${side}`;

/** What sits at a cell's side: a piece's fitting (in case cells), or a length of conduit's opening and the others of its channel. */
type At = { piece: Piece; f: Fitting } | { conduit: true; opens: Side[] };

/** A placed piece found among `pieces`, its fittings turned and moved into the case. */
interface InCase {
  piece: Piece;
  fits: Fitting[];
}

function placedIn(build: Build, pieces: readonly Piece[]): InCase[] {
  const out: InCase[] = [];
  for (const p of build.placed) {
    const piece = pieces.find((x) => x.id === p.piece);
    if (piece) out.push({ piece, fits: turnedFittings(piece, p.r, p.flip === true).map((f) => ({ ...f, x: f.x + p.x, y: f.y + p.y })) });
  }
  return out;
}

/** What sits at each cell side of an arrangement: the placed pieces' fittings and the conduit's openings, by `key`. */
export function sidesOf(build: Build, pieces: readonly Piece[]): Record<string, At> {
  const at: Record<string, At> = {};
  for (const p of placedIn(build, pieces)) for (const f of p.fits) at[key(f.x, f.y, f.side)] = { piece: p.piece, f };
  for (const c of build.laid) for (const opens of conduitChannels(c.conduit, c.r, c.flip === true)) for (const side of opens) at[key(c.x, c.y, side)] = { conduit: true, opens };
  return at;
}

/**
 * The flow through an arrangement (see the header). `sources`: every source, looked up by a fitted vial's or pack's
 * id. `given`: at a use, the volume each inlet is given, by its `key` in the case (sim/hook/lines.ts `drawOf`); an
 * inlet given 0 or not named is not fed. Untold, every inlet an energy reaches is fed at volume 1.
 */
export function flowOf(build: Build, pieces: readonly Piece[], sources: readonly Source[], given?: Readonly<Record<string, number>>): Flow {
  const mounts = mountsOf(build.case);
  const placed = placedIn(build, pieces);
  const at = sidesOf(build, pieces);
  /** What is screwed on at the mount a cell's side sits against, or null. */
  const thingAt = (x: number, y: number, side: Side) => {
    const i = mounts.findIndex((m) => m.x === x && m.y === y && m.side === side);
    const f = i < 0 ? undefined : build.fitted.find((t) => t.mount === i);
    return f ? { mount: i, thing: f.thing } : null;
  };
  const outside = (x: number, y: number) => !inCase(build.case, x, y);

  const carrying: Flow['carrying'] = [];
  const wrong: Flow['wrong'] = [];
  const carry = (x: number, y: number, side: Side, what: FittingType, dir: 'in' | 'out') => {
    if (!carrying.some((c) => c.x === x && c.y === y && c.side === side && c.what === what && c.dir === dir)) carrying.push({ x, y, side, what, dir });
  };
  const wrongAt = (x: number, y: number, side: Side) => {
    if (!wrong.some((c) => c.x === x && c.y === y && c.side === side)) wrong.push({ x, y, side });
  };

  // Each energy given in at a mount: through conduit to the inlets it feeds. Fed inlets by piece, energy, and key.
  const fedAt: Record<number, Partial<Record<EnergyId, string[]>>> = {};
  for (let i = 0; i < mounts.length; i++) {
    const m = mounts[i]!;
    const t = build.fitted.find((x) => x.mount === i);
    // A source gives what it holds while it holds any; an empty one gives nothing.
    const src = t ? fittedSource(t, sources) : null;
    const energy = src && src.level > 0 ? src.energy : null;
    if (!energy) continue;
    const seen: Record<string, true> = {};
    const enter = (x: number, y: number, side: Side): void => {
      const k = key(x, y, side);
      const a = at[k];
      if (seen[k] || !a) return;
      seen[k] = true;
      if ('conduit' in a) {
        carry(x, y, side, energy, 'in');
        for (const o of a.opens) if (o !== side) leave(x, y, o);
      } else if (a.f.dir === 'in' && a.f.type === energy) {
        if (given && !((given[k] ?? 0) > 0)) return;
        carry(x, y, side, energy, 'in');
        const mine = (fedAt[a.piece.id] ??= {});
        const keys = (mine[energy] ??= []);
        if (!keys.includes(k)) keys.push(k);
      } else wrongAt(x, y, side);
    };
    const leave = (x: number, y: number, side: Side): void => {
      const k = key(x, y, side);
      if (seen[k]) return;
      seen[k] = true;
      carry(x, y, side, energy, 'out');
      const nx = x + STEP[side][0];
      const ny = y + STEP[side][1];
      if (!outside(nx, ny)) return enter(nx, ny, OPP[side]);
      const thing = thingAt(x, y, side);
      if (thing && OUTSIDE[thing.thing].end) wrongAt(x, y, side);
    };
    enter(m.x, m.y, m.side);
  }

  // Where each core's charge would go: the cores it would drive and the ends it would reach, with the modifiers on
  // the way; and what it would run through (kept only for a core that strikes).
  const cores = placed.filter((p) => isCoreLook(p.piece.kind));
  interface Reach {
    drives: { to: number; mods: string[] }[];
    ends: { mount: number; mods: string[] }[];
    carrying: Flow['carrying'];
    wrong: Flow['wrong'];
  }
  const reach: Record<number, Reach> = {};
  for (const c of cores) {
    const r: Reach = { drives: [], ends: [], carrying: [], wrong: [] };
    const seen: Record<string, true> = {};
    const leave = (x: number, y: number, side: Side, mods: string[]): void => {
      const k = key(x, y, side);
      if (seen[k]) return;
      seen[k] = true;
      r.carrying.push({ x, y, side, what: 'charge', dir: 'out' });
      const nx = x + STEP[side][0];
      const ny = y + STEP[side][1];
      if (!outside(nx, ny)) return enter(nx, ny, OPP[side], mods);
      const thing = thingAt(x, y, side);
      if (!thing) return;
      if (OUTSIDE[thing.thing].end) {
        if (!r.ends.some((e) => e.mount === thing.mount)) r.ends.push({ mount: thing.mount, mods });
      } else if (OUTSIDE[thing.thing].gives || OUTSIDE[thing.thing].source) r.wrong.push({ x, y, side });
    };
    const enter = (x: number, y: number, side: Side, mods: string[]): void => {
      const k = key(x, y, side);
      const a = at[k];
      if (seen[k] || !a) return;
      if ('conduit' in a) {
        seen[k] = true;
        r.carrying.push({ x, y, side, what: 'charge', dir: 'in' });
        for (const o of a.opens) if (o !== side) leave(x, y, o, mods);
        return;
      }
      if (a.f.type !== 'charge') {
        r.wrong.push({ x, y, side });
        return;
      }
      if (a.f.dir === 'out' || a.piece.id === c.piece.id) return;
      seen[k] = true;
      r.carrying.push({ x, y, side, what: 'charge', dir: 'in' });
      if (isCoreLook(a.piece.kind)) {
        if (!r.drives.some((d) => d.to === a.piece.id)) r.drives.push({ to: a.piece.id, mods });
        return;
      }
      const mod = placed.find((p) => p.piece.id === a.piece.id)!;
      for (const f of mod.fits) if (f.type === 'charge' && f.dir === 'out') leave(f.x, f.y, f.side, [...mods, a.piece.kind]);
    };
    for (const f of c.fits) if (f.type === 'charge' && f.dir === 'out') leave(f.x, f.y, f.side, []);
    reach[c.piece.id] = r;
  }

  // Struck: fed, or driven by a struck core.
  const struck = cores.filter((c) => fedAt[c.piece.id] !== undefined).map((c) => c.piece.id);
  for (let more = true; more; ) {
    more = false;
    for (const c of cores) {
      if (struck.includes(c.piece.id)) continue;
      if (cores.some((q) => struck.includes(q.piece.id) && reach[q.piece.id]!.drives.some((d) => d.to === c.piece.id))) {
        struck.push(c.piece.id);
        more = true;
      }
    }
  }
  const struckInOrder = cores.map((c) => c.piece.id).filter((id) => struck.includes(id));
  for (const id of struckInOrder) {
    for (const x of reach[id]!.carrying) carry(x.x, x.y, x.side, x.what, x.dir);
    for (const x of reach[id]!.wrong) wrongAt(x.x, x.y, x.side);
  }

  const feedsOf = (id: number): Feed[] =>
    ENERGIES.flatMap((energy) => {
      const keys = fedAt[id]?.[energy];
      return keys ? [{ energy, n: keys.length, volumes: keys.map((k) => (given ? given[k]! : 1)) }] : [];
    });
  /** What drives a core: the first struck core (in the order placed) whose charge reaches its charge inlet and isn't already in its chain. */
  const driverOf = (id: number, chain: number[]): Charge | null => {
    for (const q of cores) {
      const qid = q.piece.id;
      if (chain.includes(qid) || !struckInOrder.includes(qid)) continue;
      const d = reach[qid]!.drives.find((x) => x.to === id);
      if (d) return { piece: qid, kind: q.piece.kind, feeds: feedsOf(qid), by: driverOf(qid, [...chain, qid]), mods: d.mods };
    }
    return null;
  };

  const ends: End[] = [];
  for (let i = 0; i < mounts.length; i++) {
    const t = build.fitted.find((x) => x.mount === i);
    if (!t || (t.thing !== 'barrel' && t.thing !== 'dish')) continue;
    const charges: Charge[] = [];
    for (const c of cores) {
      const id = c.piece.id;
      const e = struckInOrder.includes(id) ? reach[id]!.ends.find((x) => x.mount === i) : undefined;
      if (e) charges.push({ piece: id, kind: c.piece.kind, feeds: feedsOf(id), by: driverOf(id, [id]), mods: e.mods });
    }
    if (charges.length) ends.push({ mount: i, thing: t.thing, charges });
  }

  return {
    struck: struckInOrder,
    fed: cores.flatMap((c) => feedsOf(c.piece.id).map((f) => ({ piece: c.piece.id, ...f }))),
    carrying,
    wrong,
    ends,
    makes: { rays: ends.filter((e) => e.thing === 'barrel').length, emitters: ends.filter((e) => e.thing === 'dish').length },
  };
}

/**
 * Why the case can't be closed, each problem once, in `Problem`'s order; none if it can. Read with the sources as they
 * are (an empty one feeds nothing: a case closes with it only if it closes without it).
 */
export function closeProblems(build: Build, pieces: readonly Piece[], sources: readonly Source[]): Problem[] {
  const out: Problem[] = [];
  const mounts = mountsOf(build.case);
  const placed = build.placed.flatMap((p) => {
    const piece = pieces.find((x) => x.id === p.piece);
    return piece ? [{ p, piece }] : [];
  });
  if (!placed.length) out.push('empty');

  const cells = [...placed.flatMap(({ p, piece }) => turnedCells(piece.shape, p.r, p.flip === true).map(([x, y]) => [x + p.x, y + p.y])), ...build.laid.map((c) => [c.x, c.y])];
  if (cells.some(([x, y]) => !inCase(build.case, x!, y!))) out.push('outside');
  if (cells.some(([x, y], i) => cells.findIndex(([a, b]) => a === x && b === y) !== i)) out.push('overlap');

  if (build.fitted.some((f, i) => !mounts[f.mount] || !(OUTSIDE[f.thing].walls as readonly Side[]).includes(mounts[f.mount]!.side) || build.fitted.findIndex((g) => g.mount === f.mount) !== i)) out.push('badMount');
  const tooManyLaid = CONDUIT_IDS.some((id) => build.laid.filter((c) => c.conduit === id).length > CONDUIT[id].most);
  const tooManyFitted = OUTSIDE_IDS.some((id) => build.fitted.filter((f) => f.thing === id).length > OUTSIDE[id].most);
  if (tooManyLaid || tooManyFitted) out.push('tooMany');

  const cores = placed.filter(({ piece }) => isCoreLook(piece.kind)).length;
  if (cores > BENCH.maxCores) out.push('tooManyCores');
  if (placed.length && !cores) out.push('noCore');
  if (cores) {
    const flow = flowOf(build, pieces, sources);
    if (!flow.struck.length) out.push('unstruck');
    else if (!flow.ends.length) out.push('noEnd');
  }
  if (!build.fitted.some((f) => f.thing === 'trigger')) out.push('noTrigger');
  if (build.fitted.some((f) => f.thing === 'barrel') && !build.fitted.some((f) => f.thing === 'grip')) out.push('noGrip');
  return out;
}

/** The parts a device costs (SPEC 10.6): the forms it makes, summed. */
export function partsFor(makes: { rays: number; emitters: number }): number {
  return (makes.rays > 0 ? FORMS.ray.parts : 0) + (makes.emitters > 0 ? FORMS.emitter.parts : 0);
}
