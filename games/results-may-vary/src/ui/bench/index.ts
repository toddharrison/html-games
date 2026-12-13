// The benchtop (SPEC 10.1, 19.5): at the workbench the bench opens as the bench itself, over the cutaway under the
// strip, while the clock is stopped. On it the case seen side-on with its lid off (one of six, ANOTHER CASE goes round
// them, keeping what fits), the shelf (the bench's stock that screws on outside, the vials' and the packs' bins, a bin
// for each kind of piece held, named by look, and the conduit, brass and copper), the four tools along the bench's
// front each with its seat, the slip saying what the bench may say (report.ts), and down the right the workbench's
// sheet: what the notebook can predict of each end at the device's dial (ui/papers/pages.ts `predictEnds`, from inked
// pages alone), the sources' lines, the work once closed, and the bench's other work, where each device in hand or
// lying there may be opened again. A canvas drawn W by H and scaled to fit (draw.ts), with the sheet in the DOM laid
// over its right side; nothing on the case is ever covered (see the layout below).
//
// Handling, as proto/case.html: drag a piece from its bin, a source from its, conduit or a thing from the stock; drop
// a piece or conduit in the case where it fits, a thing on a bare mount of a wall it suits, a source on a tool to fill
// it (it waits there until taken); drag one out to lift it, off the case to put it back. R, the right button, or the
// wheel turns what is in the hand or under the pointer, F flips it left to right and V top to bottom; D or a bin's tab
// digs for another; C or CLOSE THE CASE closes it when nothing is missing; Esc or PUT IT AWAY puts the bench away.
// While it is out it takes every key but the dev panel's (keys let go still reach the page), so the game's own keys
// don't act. The arrangement is the page's (arrange.ts): closing puts the lid on, and once it is down the page lets
// the clock run and sends one `build` carrying the whole of it and the fills made; putting it away sends the fills
// alone (`fill`), if any, and keeps a new arrangement for the page's life. A device opened again is laid out as built;
// the new arrangement waits aside until it is put away or closed. An act on the sheet (take up, take apart, set down)
// puts the bench away and sends its command the same way.

import { BENCH, CONDUIT, CONDUIT_IDS, ENERGIES, LETTER, OUTSIDE, OUTSIDE_IDS, TOOL_IDS, TOOLS, type ConduitId, type FittingType, type OutsideId, type Side, type ToolId } from '../../content/bench.ts';
import { say } from '../../content/text/index.ts';
import type { Command } from '../../sim/commands.ts';
import { closeProblems, flowOf, key } from '../../sim/hook/flow.ts';
import { endsAt, sourcesOn } from '../../sim/hook/lines.ts';
import { turnedCells, type FittedSource } from '../../sim/hook/pieces.ts';
import type { Build } from '../../sim/hook/types.ts';
import type { GameState } from '../../sim/state.ts';
import { ANGLE, box, VEC } from '../../render/bodies/device.ts';
import { el } from '../papers/draw.ts';
import { lookWord, predictEnds, timeLeft, willLines } from '../papers/pages.ts';
import { atBench, benchWork } from '../papers/workbench.ts';
import {
  asSource,
  binOf,
  caseFull,
  closeCase,
  conduitLeft,
  dig,
  digSource,
  dropAt,
  dropOnMount,
  dropOnTool,
  flipAt,
  flipHand,
  handFits,
  layOut,
  liftAt,
  liftMount,
  live,
  newBench,
  nextCase,
  openDevice,
  partsNeed,
  pieceAt,
  piecesFor,
  putAway,
  putBack,
  sourceBin,
  suits,
  takeConduit,
  takeFromBin,
  takeFromTool,
  takeSource,
  takeThing,
  thingLeft,
  tidy,
  topOf,
  topSource,
  turnAt,
  turnHand,
  workOf,
  type Bench,
} from './arrange.ts';
import './bench.css';
import { C, caseAt, drawCase, drawConduit, drawLid, drawPiece, drawPlate, drawThing, drawTool, drawWrong, H, INK, MONO, mountsAt, PAPER, pip, sizeOf, TAB, text, THING, toolBox, W, type SourceLook } from './draw.ts';
import { endSlots, levelWords, list, makesWord, slipLines, sourceLines, sourceName, workLine } from './report.ts';

interface BenchContext {
  state(): GameState;
  /** The bench has come out: the page stops the clock. */
  opened(): void;
  /** The bench is put away; with a command (the build, or other work at the bench) the page lets the clock run and sends it. */
  closed(cmd: Command | null): void;
}

interface Benchtop {
  /**
   * Bring the bench out (if it isn't), the new arrangement as it was left; `null` empties it, a build lays that out,
   * `{ device }` opens that device again (in hand or lying on the bench), the new arrangement kept aside.
   */
  open(arrangement?: Build | null | { device: number }): void;
  /** Put it away (as PUT IT AWAY: the fills made are sent by themselves). */
  away(): void;
  isOpen(): boolean;
  /** Put a source (a vial's or pack's id, or the grip on the case) on a tool, as a drop there would (the dev hook). */
  onTool(tool: ToolId, source: number | 'grip'): void;
}

/** What lies on the shelf: the bench's stock that screws on, the vials' and packs' bins, a bin for each kind held, the conduit. */
type Item = { is: 'thing'; thing: OutsideId } | { is: 'source'; thing: 'vial' | 'pack' } | { is: 'kind'; kind: string } | { is: 'conduit'; conduit: ConduitId };

/** How long the lid takes to come down, and how long it rests before the bench is put away; a tool's fill, ms. */
const LID_MS = 380;
const LID_REST_MS = 900;
const FILL_MS = 1600;
/**
 * The bench laid out so nothing on the case is ever covered, whatever case and whatever is screwed on: the shelf down
 * the left; the slip over the middle; the case under it, drawn at CASE_SCALE in a region that holds the widest and
 * tallest case with the longest thing on every wall (`CASE_ROOM`); the tools along the front of the bench under the
 * case, each with the place beside it where a source waits; the sheet and the buttons down the right.
 */
const MID = { x0: 352, x1: 1078 };
const SLIP = { y: 56, lines: 7, line: 16 };
/** The slip's line, in characters of its 13px type across the middle. */
const SLIP_CHARS = 88;
const CASE_ROOM = { y0: SLIP.y + 12 + SLIP.lines * SLIP.line + 4, y1: 622 };
/** One scale for all six cases: the widest (9 cells) with a vial at the back and a barrel at the front fits MID. */
const CASE_SCALE = 0.7;
/** How far things stand off each wall, the wall's own 16 counted: the longest that may go there (a barrel only in front). */
const REACH = { N: 162, S: 206, W: 162, E: 286 };
/** The sheet and the buttons, down the right. */
const SHEET = { x: 1086, y: 56, w: 266, h: 596 };
/** The tools in a row along the bench's front, drawn at TOOL_SCALE, each with its seat (a source waiting, at SEAT_SCALE) beside it. */
const TOOL_SCALE = 0.72;
const SEAT_SCALE = 0.55;
const TOOL_FOOT = 732;
const SEAT_W: Readonly<Record<ToolId, number>> = { dynamo: 80, bellows: 50, burner: 50, lodestone: 50 };
/** Each tool's footprint and its seat (a box each, in the bench's units), left to right from the middle's edge. */
const TOOL_AT = ((): Record<ToolId, { tool: [number, number, number, number]; seat: [number, number, number, number] }> => {
  const out = {} as Record<ToolId, { tool: [number, number, number, number]; seat: [number, number, number, number] }>;
  let x = MID.x0;
  for (const t of TOOL_IDS) {
    const w = toolBox(t).w * TOOL_SCALE;
    const h = toolBox(t).h * TOOL_SCALE;
    const sh = Math.max(...(['vial', 'pack', 'grip'] as const).map((k) => THING[k].len)) * SEAT_SCALE;
    out[t] = { tool: [x, TOOL_FOOT - h, w, h], seat: [x + w + 2, TOOL_FOOT - sh, SEAT_W[t], sh] };
    x += w + 2 + SEAT_W[t] + 8;
  }
  return out;
})();
/** The shelf: trays two across down the left. */
const tray = (i: number, rows: number): [number, number, number, number] => {
  const th = Math.min(74, Math.floor(702 / rows) - 4);
  return [16 + (i % 2) * 166, 58 + Math.floor(i / 2) * (th + 4), 160, th];
};
const BUTTONS = ['close', 'case', 'away'] as const;
const buttonAt = (i: number): [number, number, number, number] => (i === 0 ? [SHEET.x, 660, SHEET.w, 38] : [SHEET.x + (i - 1) * 136, 706, 130, 38]);
/** Where the case is drawn: its own units (draw.ts `caseAt`, 64 a cell) to the bench's, centred in the case's room with its things' reach. */
function caseView(caseId: Build['case']): { ox: number; oy: number; k: number } {
  const g = caseAt(caseId);
  const k = CASE_SCALE;
  const mx = (g.gx - REACH.W + g.gx + g.w * C + REACH.E) / 2;
  const my = (g.gy - REACH.N + g.gy + g.h * C + REACH.S) / 2;
  return { ox: (MID.x0 + MID.x1) / 2 - mx * k, oy: (CASE_ROOM.y0 + CASE_ROOM.y1) / 2 - my * k, k };
}
const inBox = (p: { x: number; y: number }, b: readonly number[]) => p.x >= b[0]! && p.x < b[0]! + b[2]! && p.y >= b[1]! && p.y < b[1]! + b[3]!;

export function makeBenchtop(root: HTMLElement, ctx: BenchContext): Benchtop {
  const top = el('div', 'benchtop');
  top.hidden = true;
  root.appendChild(top);
  const canvas = el('canvas', '', top);
  const sheet = el('div', 'bench-sheet', top);
  sheet.dataset.paper = 'bench';
  // A button pressed never takes the keyboard's focus.
  sheet.addEventListener('mousedown', (e) => e.preventDefault());
  const c = canvas.getContext('2d')!;

  let bench: Bench = newBench();
  /** The new arrangement, waiting while a device is opened again. */
  let aside: Bench | null = null;
  let open = false;
  let mouse = { x: 0, y: 0 };
  let msg = '';
  /** The lid coming down: when it started, what will be sent (nothing for an opened device unchanged), and the name stamped on it. */
  let lid: { start: number; cmd: Command | null; name: string; struck: boolean } | null = null;
  /** When each tool's fill began (its animation). */
  let filling: Partial<Record<ToolId, number>> = {};
  let frame = 0;
  let sheetSig = '';
  /** The bench's units to the canvas's CSS pixels. */
  let view = { sc: 1, ox: 0, oy: 0 };

  const s = () => ctx.state();
  const held = () => piecesFor(bench, s().hook.pieces);
  const sources = () => s().hook.sources;
  const shelf = (): Item[] => {
    const pieces = held();
    const kinds = s().hook.pieces.map((p) => p.kind).filter((k, i, all) => all.indexOf(k) === i && pieces.some((p) => p.kind === k));
    return [
      ...OUTSIDE_IDS.map((thing): Item => (thing === 'vial' || thing === 'pack' ? { is: 'source', thing } : { is: 'thing', thing })),
      ...kinds.map((kind): Item => ({ is: 'kind', kind })),
      ...CONDUIT_IDS.map((conduit): Item => ({ is: 'conduit', conduit })),
    ];
  };
  const pieceById = (id: number) => s().hook.pieces.find((p) => p.id === id);
  const lookOf = (x: FittedSource | null): SourceLook | undefined => (x ? { shape: x.shape, energy: x.energy, level: x.level, holds: x.holds } : undefined);
  /** The device being arranged: the one opened again, or the next number. */
  const deviceN = () => bench.device ?? s().hook.devices.length + 1;

  // --- What the pointer is over --------------------------------------------------------------------------------

  /** The pointer in the case's own units (it is drawn at `caseView`). */
  const cm = () => {
    const v = caseView(bench.build.case);
    return { x: (mouse.x - v.ox) / v.k, y: (mouse.y - v.oy) / v.k };
  };
  /** The case cell under the pointer, in cells (may be outside the case). */
  const cellAt = () => {
    const g = caseAt(bench.build.case);
    const p = cm();
    return { x: Math.floor((p.x - g.gx) / C), y: Math.floor((p.y - g.gy) / C) };
  };
  const overCase = () => {
    const g = caseAt(bench.build.case);
    const p = cm();
    return p.x > g.gx - 40 && p.x < g.gx + g.w * C + 40 && p.y > g.gy - 40 && p.y < g.gy + g.h * C + 40;
  };
  /** A point in a mount's frame: across the wall, and out from it. */
  const local = (m: { side: Side; px: number; py: number }, p: { x: number; y: number }): [number, number] => {
    const a = -ANGLE[m.side];
    const dx = p.x - m.px;
    const dy = p.y - m.py;
    return [dx * Math.cos(a) - dy * Math.sin(a), -(dx * Math.sin(a) + dy * Math.cos(a))];
  };
  /** The mount a thing would go on: the nearest bare one that suits it with the pointer by it; `any`: suiting or not. */
  const mountFor = (thing: OutsideId, any = false): number | null => {
    let best: number | null = null;
    let bd = Infinity;
    mountsAt(bench.build.case).forEach((m, i) => {
      if (!any && !suits(bench, i, thing)) return;
      const [lx, ly] = local(m, cm());
      const d = Math.abs(lx) + Math.max(0, -ly);
      if (Math.abs(lx) <= 60 && ly >= -50 && ly <= 230 && d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  /** The tool under the pointer, with its seat, if any. */
  const toolUnder = (): ToolId | null => TOOL_IDS.find((t) => inBox(mouse, TOOL_AT[t].tool) || inBox(mouse, TOOL_AT[t].seat)) ?? null;
  /** The hand's piece or conduit: its placed cells, and where its top left would land under the pointer. */
  const landing = () => {
    const h = bench.hand;
    if (!h || h.is === 'thing') return null;
    const piece = h.is === 'piece' ? pieceById(h.piece) : null;
    const cells = piece ? turnedCells(piece.shape, h.r, h.flip) : ([[0, 0]] as [number, number][]);
    const size = sizeOf(cells);
    const g = caseAt(bench.build.case);
    const p = cm();
    return { cells, size, x: Math.round((p.x - (size.w * C) / 2 - g.gx) / C), y: Math.round((p.y - (size.h * C) / 2 - g.gy) / C) };
  };

  // --- Acts --------------------------------------------------------------------------------------------------

  const digIn = (kind: string) => {
    const r = dig(bench, held(), kind);
    const now = bench.hand?.is === 'piece' && pieceById(bench.hand.piece)?.kind === kind ? pieceById(bench.hand.piece)! : topOf(bench, held(), kind);
    msg = r === 'dug' && now ? say('bench.msg.dug', { look: lookWord(now.kind), size: say(`bench.size.${now.shape}`), n: now.fittings.length }) : say(r === 'last' ? 'bench.msg.last' : 'bench.msg.emptyBin');
  };
  /** A source's whole name, as on the shelf: "glass bulb", "battery pack". */
  const shelfName = (x: Pick<FittedSource, 'thing' | 'shape'>) => (x.shape ? say(`bench.glass.${x.shape}`) : sourceName(x));
  const digSources = (thing: 'vial' | 'pack') => {
    const r = digSource(bench, sources(), thing);
    const h = bench.hand;
    const now = h?.is === 'thing' && h.thing === thing ? asSource(bench, sources(), h) : asSource(bench, sources(), { thing, source: topSource(bench, sources(), thing)?.id ?? -1 });
    msg = r === 'dug' && now ? say('bench.msg.dugSource', { name: shelfName(now), level: levelWords(now) }) : say(r === 'last' ? 'bench.msg.last' : 'bench.msg.emptyBin');
  };
  const turnIt = () => {
    if (bench.hand) return turnHand(bench);
    const at = cellAt();
    if (turnAt(bench, held(), at.x, at.y) === 'noRoom') msg = say('bench.msg.noTurn');
  };
  const flipIt = (axis: 'h' | 'v') => {
    if (bench.hand) return flipHand(bench, axis);
    const at = cellAt();
    if (flipAt(bench, held(), at.x, at.y, axis) === 'noRoom') msg = say('bench.msg.noFlip');
  };
  const take = (it: Item) => {
    if (it.is === 'kind') {
      if (!takeFromBin(bench, held(), it.kind)) msg = say('bench.msg.emptyBin');
    } else if (it.is === 'source') {
      if (!takeSource(bench, sources(), it.thing)) msg = say('bench.msg.emptyBin');
    } else if (it.is === 'conduit') {
      if (!takeConduit(bench, it.conduit)) msg = say('bench.msg.noMore', { n: CONDUIT[it.conduit].most });
    } else if (!takeThing(bench, it.thing)) msg = say('bench.msg.noMore', { n: OUTSIDE[it.thing].most });
  };
  /** The thing in the hand dropped on a tool: filled there, its animation begun, and the line for it; or refused, with its line. */
  const fillOn = (tool: ToolId) => {
    const h = bench.hand;
    if (h?.is !== 'thing') return;
    const was = asSource(bench, sources(), h);
    const r = dropOnTool(bench, sources(), tool);
    const slots = { tool: say(`bench.tool.${tool}`), name: was ? sourceName(was) : say(`bench.thing.${h.thing}`) };
    if (r === 'filled') {
      filling[tool] = performance.now();
      const n = was!.holds - was!.level;
      const time = timeLeft(n * BENCH.fillTicks);
      msg = h.thing === 'grip' ? say('bench.msg.chargedGrip', { n, time }) : h.thing === 'pack' ? say('bench.msg.charged', { ...slots, n, time }) : say('bench.msg.filled', { ...slots, energy: say(`bench.energy.${TOOLS[tool].energy}`), n, time });
    } else if (r === 'notThisTool') msg = h.thing === 'grip' ? say('bench.msg.notThisToolGrip', slots) : say('bench.msg.notThisTool', { ...slots, name: was ? shelfName(was) : slots.name });
    else if (r === 'holdsOther') msg = say('bench.msg.holdsOther', { ...slots, energy: say(`bench.energy.${was!.energy}`) });
    else if (r === 'full') msg = say('bench.msg.full', slots);
    else msg = say('bench.msg.toolBusy', slots);
  };
  const drop = () => {
    const h = bench.hand;
    if (!h) return;
    const tool = toolUnder();
    if (h.is === 'thing') {
      if (tool) return fillOn(tool);
      const m = mountFor(h.thing);
      if (m !== null) dropOnMount(bench, m);
      else {
        const near = mountFor(h.thing, true);
        if (near === null) return putBack(bench);
        msg = caseFull(bench, h.thing)
          ? say('bench.msg.noMore', { n: OUTSIDE[h.thing].most })
          : say('bench.msg.wall', { thing: say(`bench.thing.${h.thing}`), walls: OUTSIDE[h.thing].walls.map((w) => say(`bench.wall.${w}`)).join(say('bench.msg.or')) });
        dropOnMount(bench, near);
      }
      return;
    }
    const at = landing()!;
    if (tool || !overCase()) return putBack(bench);
    if (dropAt(bench, held(), at.x, at.y) !== 'placed') msg = say('bench.msg.noRoom');
  };
  /** The arrangement and the sources as filled, with what the bench works out from them; worked out again only when they change. */
  let memo: { sig: string; derived: ReturnType<typeof derive> } | null = null;
  const derive = () => {
    const st = s();
    const pieces = held();
    const now = live(bench, st.hook.sources);
    const f = flowOf(now.build, pieces, now.sources);
    const problems = closeProblems(now.build, pieces, now.sources);
    const need = partsNeed(bench, pieces, st.hook.sources);
    const dial = st.hook.devices.find((d) => d.n === bench.device)?.dial ?? 1;
    const said = slipLines(now.build, pieces, f, problems, { need, parts: st.hook.parts });
    const srcLines = sourceLines(now.build, pieces, now.sources, dial);
    const work = workLine(workOf(bench, st.hook.sources), bench.device !== null);
    const ends = predictEnds(st.known, f.ends, (dose: number) => endsAt(now.build, pieces, now.sources, dose));
    return { now, f, problems, need, said, srcLines, work, ends };
  };
  const derived = () => {
    const sig = JSON.stringify([bench.build, bench.fills, bench.device, s().hook.sources, s().hook.parts, s().known]);
    if (memo?.sig !== sig) memo = { sig, derived: derive() };
    return memo.derived;
  };
  const close = () => {
    putBack(bench);
    const cmd = closeCase(bench, held(), sources());
    const d = derived();
    if (!cmd || (cmd !== 'unchanged' && s().hook.parts < d.need)) return;
    lid = { start: performance.now(), cmd: cmd === 'unchanged' ? null : cmd, name: say('bench.lid', { n: deviceN() }), struck: d.f.struck.length > 0 };
  };
  const hide = (cmd: Command | null) => {
    putBack(bench);
    open = false;
    lid = null;
    top.hidden = true;
    cancelAnimationFrame(frame);
    ctx.closed(cmd);
  };
  /** Leave a device opened again: the new arrangement comes back. */
  const leaveDevice = () => {
    bench = aside ?? newBench();
    aside = null;
    filling = {};
  };
  const away = () => {
    const cmd = putAway(bench);
    if (bench.device !== null) leaveDevice();
    hide(cmd);
  };
  /** Open a device again on the bench, the new arrangement kept aside: in hand, lying on the bench, or on the rack. */
  const openOn = (n: number) => {
    const d = s().hook.devices.find((x) => x.n === n);
    if (!d || (d.where !== 'hand' && d.where !== 'bench' && d.where !== 'rack')) return;
    putBack(bench);
    if (bench.device === null) aside = bench;
    bench = openDevice(d, s().hook.pieces, sources());
    filling = {};
    msg = '';
    sheetSig = '';
  };
  const act = (b: (typeof BUTTONS)[number]) => {
    if (b === 'close') close();
    else if (b === 'away') away();
    else nextCase(bench, held());
  };

  // --- The pointer and keys ----------------------------------------------------------------------------------

  const pos = (e: PointerEvent | WheelEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.ox) / view.sc, y: (e.clientY - r.top - view.oy) / view.sc };
  };
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      mouse = pos(e);
      if (!lid && Math.abs(e.deltaY) > 20) turnIt();
    },
    { passive: false },
  );
  canvas.addEventListener('pointerdown', (e) => {
    if (lid) return;
    mouse = pos(e);
    msg = '';
    if (e.button === 2) return turnIt();
    if (e.button !== 0 || bench.hand) return;
    const b = BUTTONS.findIndex((_, i) => inBox(mouse, buttonAt(i)));
    if (b >= 0) return act(BUTTONS[b]!);
    const items = shelf();
    const rows = Math.ceil(items.length / 2);
    for (let i = 0; i < items.length; i++) {
      const t = tray(i, rows);
      if (!inBox(mouse, t)) continue;
      const it = items[i]!;
      const tab = inBox(mouse, [t[0] + t[2] - 50, t[1] + 3, 47, 17]);
      if (it.is === 'kind' && tab) return digIn(it.kind);
      if (it.is === 'source' && tab) return digSources(it.thing);
      return take(it);
    }
    const tool = toolUnder();
    if (tool) return void takeFromTool(bench, tool);
    const mounts = mountsAt(bench.build.case);
    for (const f of bench.build.fitted) {
      const m = mounts[f.mount]!;
      const [lx, ly] = local(m, cm());
      if (Math.abs(lx) <= THING[f.thing].half && ly >= -4 && ly <= THING[f.thing].len) return void liftMount(bench, f.mount);
    }
    const at = cellAt();
    liftAt(bench, held(), at.x, at.y);
  });
  // Moves and the release are the window's, so a drag let go anywhere ends.
  window.addEventListener('pointermove', (e) => {
    if (open) mouse = pos(e);
  });
  window.addEventListener('pointerup', (e) => {
    if (!open || lid) return;
    mouse = pos(e);
    drop();
  });
  window.addEventListener(
    'keydown',
    (e) => {
      if (!open || e.code === 'Backquote' || e.ctrlKey || e.metaKey || e.altKey) return;
      e.stopPropagation();
      e.preventDefault();
      if (lid || e.repeat) return;
      if (e.code === 'KeyR') turnIt();
      else if (e.code === 'KeyF') flipIt('h');
      else if (e.code === 'KeyV') flipIt('v');
      else if (e.code === 'KeyD') {
        const h = bench.hand;
        const items = shelf();
        const under = items.find((_, i) => inBox(mouse, tray(i, Math.ceil(items.length / 2))));
        const kind = h?.is === 'piece' ? pieceById(h.piece)?.kind : under?.is === 'kind' ? under.kind : undefined;
        const src = h?.is === 'thing' && (h.thing === 'vial' || h.thing === 'pack') ? h.thing : under?.is === 'source' ? under.thing : undefined;
        if (kind) digIn(kind);
        else if (src) digSources(src);
      } else if (e.code === 'KeyC') close();
      else if (e.code === 'Escape') away();
    },
    true,
  );

  // --- Drawing -----------------------------------------------------------------------------------------------

  /** The sheet beside the bench: what the notebook predicts of each end, the sources' lines, the work once closed, and (on a new arrangement) the bench's other work. */
  const drawSheet = ({ ends, srcLines, work }: ReturnType<typeof derive>) => {
    const st = s();
    const sig = JSON.stringify([ends, srcLines, work, bench.build.case, bench.device, st.hook.devices.map((d) => [d.n, d.where]), st.scientist.hand]);
    if (sig === sheetSig) return;
    sheetSig = sig;
    sheet.replaceChildren();
    el('h3', '', sheet, say('bench.sheet.predict'));
    if (!ends.length) el('p', 'note', sheet, say('bench.sheet.nothing'));
    for (const e of ends) {
      el('h4', '', sheet, say('bench.sheet.end', endSlots(bench.build.case, e)));
      if (e.will) for (const l of willLines(e.will)) el('p', 'ink', sheet, l);
      else el('p', 'note', sheet, say('bench.sheet.unknown', { looks: list(e.unknown.map(lookWord)) }));
    }
    el('h3', '', sheet, say('bench.sheet.sources'));
    if (!srcLines.length) el('p', 'note', sheet, say('bench.sheet.noSources'));
    for (const l of srcLines) el('p', 'typed', sheet, l);
    el('h3', '', sheet, say('bench.sheet.work'));
    el('p', 'typed', sheet, work);
    if (bench.device === null) benchWork(st, sheet, atBench(st), (cmd) => hide(cmd), [], openOn);
  };

  const placeSheet = () => {
    const css = (n: number) => `${Math.round(n)}px`;
    sheet.style.left = css(view.ox + SHEET.x * view.sc);
    sheet.style.top = css(view.oy + SHEET.y * view.sc);
    sheet.style.width = css(SHEET.w * view.sc);
    sheet.style.maxHeight = css(SHEET.h * view.sc);
  };

  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const sc = Math.min(cw / W, ch / H);
    const next = { sc, ox: (cw - W * sc) / 2, oy: (ch - H * sc) / 2 };
    if (next.sc !== view.sc || next.ox !== view.ox || next.oy !== view.oy) {
      view = next;
      placeSheet();
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#3a2d22';
    c.fillRect(0, 0, cw, ch);
    c.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * view.ox, dpr * view.oy);
    // The bench's planks.
    for (let y = 96; y < H; y += 112) {
      c.beginPath();
      c.moveTo(-view.ox / sc, y);
      c.lineTo(W + view.ox / sc, y);
      c.strokeStyle = 'rgba(0,0,0,.22)';
      c.lineWidth = 2;
      c.stroke();
    }

    const st = s();
    const pieces = held();
    const d = derived();
    const b = d.now.build;
    const f = d.f;
    const fitted = sourcesOn(b, d.now.sources);
    const runs: Record<string, { dir: 'in' | 'out'; what: FittingType }> = {};
    for (const x of f.carrying) runs[key(x.x, x.y, x.side)] ??= { dir: x.dir, what: x.what };
    const g = caseAt(b.case);
    const mounts = mountsAt(b.case);

    box(c, 16, 10, W - 32, 40, 4, '#d9c08a', '#6b5a36');
    text(c, say('bench.header', { n: deviceN(), case: say(`bench.case.${b.case}`), makes: makesWord(f.makes) }), 34, 36, `bold 16px ${MONO}`, INK);
    text(c, say('bench.keys'), W - 34, 36, `12px ${MONO}`, '#5a4b2c', 'right');

    // The shelf.
    const items = shelf();
    const rows = Math.ceil(items.length / 2);
    items.forEach((it, i) => {
      const [x, y, w, h] = tray(i, rows);
      const topSrc = it.is === 'source' ? asSource(bench, st.hook.sources, { thing: it.thing, source: topSource(bench, st.hook.sources, it.thing)?.id ?? -1 }) : null;
      const n =
        it.is === 'kind' ? binOf(bench, pieces, it.kind).length : it.is === 'source' ? sourceBin(bench, st.hook.sources, it.thing).length : it.is === 'conduit' ? conduitLeft(bench, it.conduit) : thingLeft(bench, it.thing);
      const name = it.is === 'kind' ? lookWord(it.kind) : it.is === 'conduit' ? say(`bench.conduit.${it.conduit}`) : topSrc ? shelfName(topSrc) : say(`bench.thing.${it.thing}`);
      box(c, x, y, w, h, 4, '#2b2119', '#15100b');
      const room = h - 28;
      c.save();
      c.globalAlpha = n ? 1 : 0.25;
      c.translate(x + w / 2, y + 3 + room / 2);
      if (it.is === 'kind') {
        const p = topOf(bench, pieces, it.kind);
        if (p) {
          const t = sizeOf(turnedCells(p.shape, 0));
          const k = Math.min(92 / (t.w * C), room / (t.h * C), 0.6);
          c.scale(k, k);
          drawPiece(c, p, 0, (-t.w * C) / 2, (-t.h * C) / 2);
        }
      } else if (it.is === 'conduit') {
        const k = Math.min(room / C, 0.6);
        c.scale(k, k);
        drawConduit(c, it.conduit, 0, -C / 2, -C / 2);
      } else {
        const t = THING[it.thing];
        const lying = t.len > 2.4 * t.half;
        const k = lying ? Math.min(96 / t.len, room / (2 * t.half)) : Math.min(96 / (2 * t.half), room / t.len);
        c.scale(k, k);
        if (lying) c.rotate(Math.PI / 2);
        c.translate(0, t.len / 2);
        drawThing(c, it.thing, false, now, lookOf(topSrc));
      }
      c.restore();
      text(c, `×${n}`, x + 6, y + 15, `bold 11px ${MONO}`, PAPER);
      box(c, x + 4, y + h - 22, w - 8, 18, 2, PAPER);
      fitText(name, x + 8, y + h - 9, w - 16, 10, INK);
      if ((it.is === 'kind' || it.is === 'source') && n > 1) {
        box(c, x + w - 50, y + 3, 47, 17, 3, '#d9c08a', '#15100b');
        text(c, say('bench.another'), x + w - 26.5, y + 15, `10px ${MONO}`, INK, 'center');
      }
    });

    // The tools along the front, each with its seat beside it, where a source waits filled.
    TOOL_IDS.forEach((tool) => {
      const at = TOOL_AT[tool];
      const [x, y, w] = at.tool;
      const [sx, sy, sw, sh] = at.seat;
      const start = filling[tool];
      const t = start !== undefined && now - start < FILL_MS ? (now - start) / FILL_MS : null;
      c.save();
      c.translate(x, y);
      c.scale(TOOL_SCALE, TOOL_SCALE);
      drawTool(c, tool, 0, 0, t);
      c.restore();
      // The seat: a brass plate on the bench by the tool, its lead from the tool's foot.
      c.beginPath();
      c.moveTo(x + w - 6, TOOL_FOOT - 2);
      c.lineTo(sx + 6, TOOL_FOOT - 2);
      c.strokeStyle = '#4d3a10';
      c.lineWidth = 2;
      c.stroke();
      box(c, sx, TOOL_FOOT - 4, sw, 6, 2, '#b8923f', '#4d3a10');
      const on = bench.tools[tool];
      if (!on) return;
      c.save();
      c.beginPath();
      c.rect(sx - 2, sy - 2, sw + 4, sh + 2);
      c.clip();
      c.translate(sx + sw / 2, TOOL_FOOT - 4);
      c.scale(SEAT_SCALE, SEAT_SCALE);
      drawThing(c, on.thing, false, now, lookOf(asSource(bench, st.hook.sources, on)));
      c.restore();
    });

    // The case, drawn at its view: what is screwed on, the bare mounts, and where a thing in the hand would go.
    const v = caseView(b.case);
    c.save();
    c.translate(v.ox, v.oy);
    c.scale(v.k, v.k);
    const h = bench.hand;
    const aim = h?.is === 'thing' ? mountFor(h.thing) : null;
    const reached = (i: number) => f.ends.some((e) => e.mount === i);
    const srcAt = (i: number) => fitted.find((x) => x.mount === i) ?? null;
    mounts.forEach((m, i) => {
      const on = b.fitted.find((x) => x.mount === i);
      c.save();
      c.translate(m.px, m.py);
      c.rotate(ANGLE[m.side]);
      if (on) drawThing(c, on.thing, reached(i), now, lookOf(srcAt(i)));
      else {
        drawPlate(c, i === aim);
        if (h?.is === 'thing' && suits(bench, i, h.thing)) {
          c.setLineDash([5, 5]);
          box(c, -34, -70, 68, 58, 6, null, i === aim ? '#fff5c8' : 'rgba(239,230,204,.4)');
          c.setLineDash([]);
        }
      }
      c.restore();
    });

    // The case, its mounts' fittings on the wall, and what is in it.
    drawCase(c, b.case);
    mounts.forEach((m, i) => {
      const on = b.fitted.find((x) => x.mount === i);
      if (on?.thing === 'trigger') return;
      const t = on ? OUTSIDE[on.thing] : null;
      // A source's fitting shows what it holds (an empty one, plain glass); it gives only while it holds some.
      const src = srcAt(i);
      c.globalAlpha = on ? 1 : 0.3;
      pip(c, g.gx + m.x * C + VEC[m.side][0] * 12, g.gy + m.y * C + VEC[m.side][1] * 12, m.side, src ? (src.energy ?? 'glass') : (t?.gives ?? (t?.end ? 'charge' : 'any')), t?.end ? 'in' : on ? 'out' : 'any', t?.end ? reached(i) : src ? src.level > 0 : !!on);
      c.globalAlpha = 1;
    });
    for (const p of b.placed) {
      const piece = pieces.find((x) => x.id === p.piece);
      if (!piece) continue;
      const lit = f.struck.includes(piece.id) || f.carrying.some((x) => x.what === 'charge' && x.dir === 'in' && pieceAt(bench, pieces, x.x, x.y) === p);
      drawPiece(c, piece, p.r, g.gx + p.x * C, g.gy + p.y * C, lit, (fx, fy, side) => runs[key(p.x + fx, p.y + fy, side)] !== undefined, now, p.flip === true);
    }
    for (const l of b.laid) drawConduit(c, l.conduit, l.r, g.gx + l.x * C, g.gy + l.y * C, (side) => runs[key(l.x, l.y, side)] ?? null, now, l.flip === true);
    for (const w of f.wrong) drawWrong(c, g.gx + w.x * C + C / 2 + (VEC[w.side][0] * C) / 2, g.gy + w.y * C + C / 2 + (VEC[w.side][1] * C) / 2);
    const at = h && h.is !== 'thing' ? landing() : null;
    if (at && at.x > -at.size.w && at.y > -at.size.h && at.x < g.w && at.y < g.h) {
      c.strokeStyle = handFits(bench, pieces, at.x, at.y) ? '#63c27f' : '#e0553a';
      c.lineWidth = 2;
      c.setLineDash([6, 4]);
      for (const [a, d] of at.cells) c.strokeRect(g.gx + (at.x + a) * C + 2, g.gy + (at.y + d) * C + 2, C - 4, C - 4);
      c.setLineDash([]);
    }
    if (lid) drawLid(c, b.case, lid.name, Math.min(1, (now - lid.start) / LID_MS), lid.struck);
    c.restore();
    if (lid && now - lid.start >= LID_MS + LID_REST_MS) {
      const cmd = lid.cmd;
      if (bench.device !== null) leaveDevice();
      else bench = newBench(b.case);
      return hide(cmd);
    }

    // The slip, over the case's room: what was just met, then what the bench says, held to its lines; the last line
    // (what is missing to close, parts short, or that it may be closed) is always kept.
    const said = msg ? [msg, ...d.said.slice(1)] : d.said;
    const last = said.length > 1 ? wrap(said[said.length - 1]!, SLIP_CHARS) : [];
    const head = said.slice(0, said.length > 1 ? -1 : undefined).flatMap((l) => wrap(l, SLIP_CHARS));
    const room = SLIP.lines - last.length;
    const lines = [...(head.length > room ? [...head.slice(0, room - 1), `${head[room - 1]} …`] : head), ...last];
    box(c, MID.x0, SLIP.y, MID.x1 - MID.x0, 12 + lines.length * SLIP.line, 2, PAPER);
    lines.forEach((l, i) => text(c, l, MID.x0 + 12, SLIP.y + 17 + i * SLIP.line, `13px ${MONO}`, INK));

    // The key to the fittings, and the buttons.
    let kx = MID.x0;
    for (const t of [...ENERGIES, 'charge'] as const) {
      const word = t === 'charge' ? say('bench.charge') : say(`bench.energy.${t}`);
      box(c, kx, 742, 16, 16, 3, TAB[t].mat, '#14110e');
      if (t !== 'charge') text(c, LETTER[t], kx + 8, 754, `bold 10px ${MONO}`, TAB[t].ink, 'center');
      text(c, word, kx + 21, 754, `11px ${MONO}`, PAPER);
      c.font = `11px ${MONO}`;
      kx += 34 + c.measureText(word).width;
    }
    const closable = !d.problems.length && st.hook.parts >= d.need;
    BUTTONS.forEach((name, i) => {
      const [x, y, w, bh] = buttonAt(i);
      const main = name === 'close';
      box(c, x, y, w, bh, 5, main ? (closable ? '#7a2a22' : '#5a4a40') : '#d9c08a', '#15100b');
      text(c, say(`bench.button.${name}`), x + w / 2, y + bh / 2 + 4, `bold 12px ${MONO}`, main ? (closable ? PAPER : '#a89c88') : INK, 'center');
    });

    // What is in the hand, at the case's size.
    if (h?.is === 'thing') {
      c.save();
      c.globalAlpha = 0.9;
      c.translate(mouse.x, mouse.y);
      c.scale(v.k, v.k);
      if (aim !== null) c.rotate(ANGLE[mounts[aim]!.side]);
      c.translate(0, THING[h.thing].len / 2);
      drawThing(c, h.thing, false, now, lookOf(asSource(bench, st.hook.sources, h)));
      c.restore();
    } else if (at) {
      c.save();
      c.globalAlpha = 0.9;
      c.translate(mouse.x, mouse.y);
      c.scale(v.k, v.k);
      const x0 = -(at.size.w * C) / 2;
      const y0 = -(at.size.h * C) / 2;
      if (h!.is === 'piece') drawPiece(c, pieceById(h!.piece)!, h!.r, x0, y0, false, undefined, now, h!.flip);
      else if (h!.is === 'conduit') drawConduit(c, h!.conduit, h!.r, x0, y0, undefined, now, h!.flip);
      c.restore();
    }
    canvas.style.cursor = h ? 'grabbing' : 'grab';
    drawSheet(d);
  };

  /** Text held to a width: the font made smaller until it fits. */
  function fitText(t: string, x: number, y: number, w: number, size: number, colour: string): void {
    let px = size;
    c.font = `${px}px ${MONO}`;
    while (px > 7 && c.measureText(t).width > w) c.font = `${--px}px ${MONO}`;
    text(c, t, x, y, `${px}px ${MONO}`, colour);
  }

  return {
    open(arrangement) {
      if (arrangement && 'device' in arrangement) openOn(arrangement.device);
      else if (arrangement !== undefined) {
        if (bench.device !== null) leaveDevice();
        if (arrangement === null) bench = newBench(bench.build.case);
        else layOut(bench, arrangement);
      }
      tidy(bench, held(), sources());
      msg = '';
      if (open) return;
      open = true;
      sheetSig = '';
      top.hidden = false;
      ctx.opened();
      frame = requestAnimationFrame(draw);
    },
    away() {
      if (open) away();
    },
    isOpen: () => open,
    onTool(tool, source) {
      if (!open || lid) return;
      putBack(bench);
      const fittedAt = bench.build.fitted.find((f) => (source === 'grip' ? f.thing === 'grip' : f.source === source));
      const waiting = TOOL_IDS.find((t) => {
        const w = bench.tools[t];
        return w && (source === 'grip' ? w.thing === 'grip' : 'source' in w && w.source === source);
      });
      const src = source === 'grip' ? undefined : sources().find((x) => x.id === source);
      if (fittedAt) liftMount(bench, fittedAt.mount);
      else if (waiting) takeFromTool(bench, waiting);
      else if (!src || !takeSource(bench, sources(), src.thing, src.id)) return;
      fillOn(tool);
    },
  };
}

/** A line broken at spaces to `n` characters, the rest indented. */
function wrap(line: string, n: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const w of line.split(' ')) {
    if (cur && `${cur} ${w}`.length > n) {
      out.push(cur);
      cur = `  ${w}`;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  out.push(cur);
  return out;
}
