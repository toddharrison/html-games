// The benchtop (SPEC 10.1, 19.5): at the workbench the bench opens as the bench itself, over the cutaway under the
// strip, while the clock is stopped. On it the case seen side-on with its lid off (one of three, ANOTHER CASE changes
// it, keeping what fits), the bins of the pieces the scientist holds (one a kind, named by look), the bench's own
// conduit and the things that screw on outside, the slip saying what the bench may say (report.ts), and beside it the
// workbench's sheet: what the notebook can predict of each end of the device being arranged (ui/papers/pages.ts
// `predictEnds`, from inked pages alone), and the bench's other work. A canvas drawn W by H and scaled to fit
// (draw.ts), with the sheet in the DOM laid over its corner.
//
// Handling, as proto/case.html: drag a piece from its bin, conduit or a thing from the stock; drop a piece or conduit
// in the case where it fits, a thing on a bare mount of a wall it suits; drag one out to lift it, off the case to put
// it back. R, the right button, or the wheel turns what is in the hand or under the pointer; D or the bin's tab digs
// for another piece; C or CLOSE THE CASE closes it when nothing is missing; Esc or PUT IT AWAY puts the bench away,
// the arrangement kept for the page's life. While it is out it takes every key but the dev panel's (keys let go still
// reach the page), so the game's own keys don't act. The arrangement is the page's (arrange.ts): closing puts the lid
// on, and once it is down the page lets the clock run and sends one `build` carrying the whole of it. An act on the
// sheet (take up, take apart, recharge, set down) puts the bench away and sends its command the same way.

import { CASE_IDS, CONDUIT, CONDUIT_IDS, ENERGIES, LETTER, OUTSIDE, OUTSIDE_IDS, type ConduitId, type OutsideId, type Side } from '../../content/bench.ts';
import { say } from '../../content/text/index.ts';
import type { Command } from '../../sim/commands.ts';
import { closeProblems, flowOf, key, partsFor, type Flow } from '../../sim/hook/flow.ts';
import { heldPieces, storeKinds, turnedCells } from '../../sim/hook/pieces.ts';
import type { Build } from '../../sim/hook/types.ts';
import type { GameState } from '../../sim/state.ts';
import { ANGLE, box, VEC } from '../../render/bodies/device.ts';
import { el } from '../papers/draw.ts';
import { lookWord, predictEnds, willLines } from '../papers/pages.ts';
import { atBench, benchWork } from '../papers/workbench.ts';
import {
  binOf,
  closeCase,
  conduitLeft,
  dig,
  dropAt,
  dropOnMount,
  handFits,
  layOut,
  liftAt,
  liftMount,
  newBench,
  pieceAt,
  putBack,
  setCase,
  suits,
  takeConduit,
  takeFromBin,
  takeThing,
  thingLeft,
  tidy,
  topOf,
  turnAt,
  turnHand,
  type Bench,
} from './arrange.ts';
import './bench.css';
import { C, caseAt, drawCase, drawConduit, drawLid, drawPiece, drawPlate, drawThing, drawWrong, H, INK, MONO, mountsAt, PAPER, pip, sizeOf, TAB, text, THING, W } from './draw.ts';
import { endSlots, list, makesWord, slipLines } from './report.ts';

interface BenchContext {
  state(): GameState;
  /** The bench has come out: the page stops the clock. */
  opened(): void;
  /** The bench is put away; with a command (the build, or other work at the bench) the page lets the clock run and sends it. */
  closed(cmd: Command | null): void;
}

interface Benchtop {
  /** Bring the bench out (if it isn't), the arrangement as it was left; `null` empties it, a build lays that out. */
  open(arrangement?: Build | null): void;
  /** Put it away without building. */
  away(): void;
  isOpen(): boolean;
}

/** What lies on the shelf: the things that screw on, a bin for each kind held, the conduit. */
type Item = { is: 'thing'; thing: OutsideId } | { is: 'kind'; kind: string } | { is: 'conduit'; conduit: ConduitId };

/** How long the lid takes to come down, and how long it rests before the bench is put away, ms. */
const LID_MS = 380;
const LID_REST_MS = 900;
/** The sheet's place on the bench, in the bench's units: the corner over the buttons. */
const SHEET = { x: 1000, y: 512, w: 350, h: 182 };

const tray = (i: number, rows: number): [number, number, number, number] => {
  const th = Math.min(74, Math.floor(702 / rows) - 4);
  return [16 + (i % 2) * 166, 58 + Math.floor(i / 2) * (th + 4), 160, th];
};
const BUTTONS = ['close', 'case', 'away'] as const;
const buttonAt = (i: number): [number, number, number, number] => [944 + i * 138, 702, 130, 44];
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
  let open = false;
  let mouse = { x: 0, y: 0 };
  let msg = '';
  /** The lid coming down: when it started, what will be sent, and the name stamped on it. */
  let lid: { start: number; build: Build; name: string; struck: boolean } | null = null;
  let frame = 0;
  let sheetSig = '';
  /** The bench's units to the canvas's CSS pixels. */
  let view = { sc: 1, ox: 0, oy: 0 };

  const s = () => ctx.state();
  const held = () => heldPieces(s());
  const shelf = (): Item[] => [...OUTSIDE_IDS.map((thing): Item => ({ is: 'thing', thing })), ...storeKinds(s()).map((kind): Item => ({ is: 'kind', kind })), ...CONDUIT_IDS.map((conduit): Item => ({ is: 'conduit', conduit }))];
  const pieceById = (id: number) => s().hook.pieces.find((p) => p.id === id);

  // --- What the pointer is over --------------------------------------------------------------------------------

  /** The case cell under a point, in cells (may be outside the case). */
  const cellAt = (p: { x: number; y: number }) => {
    const g = caseAt(bench.build.case);
    return { x: Math.floor((p.x - g.gx) / C), y: Math.floor((p.y - g.gy) / C) };
  };
  const overCase = (p: { x: number; y: number }) => {
    const g = caseAt(bench.build.case);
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
      const [lx, ly] = local(m, mouse);
      const d = Math.abs(lx) + Math.max(0, -ly);
      if (Math.abs(lx) <= 60 && ly >= -50 && ly <= 230 && d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  /** The hand's piece or conduit: its turned cells, and where its top left would land under the pointer. */
  const landing = () => {
    const h = bench.hand;
    if (!h || h.is === 'thing') return null;
    const p = h.is === 'piece' ? pieceById(h.piece) : null;
    const cells = p ? turnedCells(p.shape, h.r) : ([[0, 0]] as [number, number][]);
    const size = sizeOf(cells);
    const g = caseAt(bench.build.case);
    return { cells, size, x: Math.round((mouse.x - (size.w * C) / 2 - g.gx) / C), y: Math.round((mouse.y - (size.h * C) / 2 - g.gy) / C) };
  };

  // --- Acts --------------------------------------------------------------------------------------------------

  const digIn = (kind: string) => {
    const r = dig(bench, held(), kind);
    const now = bench.hand?.is === 'piece' && pieceById(bench.hand.piece)?.kind === kind ? pieceById(bench.hand.piece)! : topOf(bench, held(), kind);
    msg = r === 'dug' && now ? say('bench.msg.dug', { look: lookWord(now.kind), size: say(`bench.size.${now.shape}`), n: now.fittings.length }) : say(r === 'last' ? 'bench.msg.last' : 'bench.msg.emptyBin');
  };
  const turnIt = () => {
    if (bench.hand) return turnHand(bench);
    const at = cellAt(mouse);
    if (turnAt(bench, held(), at.x, at.y) === 'noRoom') msg = say('bench.msg.noTurn');
  };
  const take = (it: Item) => {
    if (it.is === 'kind') {
      if (!takeFromBin(bench, held(), it.kind)) msg = say('bench.msg.emptyBin');
    } else if (it.is === 'conduit') {
      if (!takeConduit(bench, it.conduit)) msg = say('bench.msg.noMore', { n: CONDUIT[it.conduit].most });
    } else if (!takeThing(bench, it.thing)) msg = say('bench.msg.noMore', { n: OUTSIDE[it.thing].most });
  };
  const drop = () => {
    const h = bench.hand;
    if (!h) return;
    if (h.is === 'thing') {
      const m = mountFor(h.thing);
      if (m !== null) dropOnMount(bench, m);
      else {
        if (mountFor(h.thing, true) !== null) msg = say('bench.msg.wall', { thing: say(`bench.thing.${h.thing}`), walls: OUTSIDE[h.thing].walls.map((w) => say(`bench.wall.${w}`)).join(say('bench.msg.or')) });
        putBack(bench);
      }
      return;
    }
    const at = landing()!;
    if (!overCase(mouse)) return putBack(bench);
    if (dropAt(bench, held(), at.x, at.y) !== 'placed') msg = say('bench.msg.noRoom');
  };
  /** The parts this arrangement would cost, against the racks. */
  const partsShort = (f: Flow) => s().hook.parts < partsFor(f.makes);
  const close = () => {
    putBack(bench);
    const build = closeCase(bench, held());
    const f = flowOf(bench.build, held());
    if (!build || partsShort(f)) return;
    lid = { start: performance.now(), build, name: say('bench.lid', { n: s().hook.devices.length + 1 }), struck: f.struck.length > 0 };
  };
  const hide = (cmd: Command | null) => {
    putBack(bench);
    open = false;
    lid = null;
    top.hidden = true;
    cancelAnimationFrame(frame);
    ctx.closed(cmd);
  };
  const act = (b: (typeof BUTTONS)[number]) => {
    if (b === 'close') close();
    else if (b === 'away') hide(null);
    else setCase(bench, held(), CASE_IDS[(CASE_IDS.indexOf(bench.build.case) + 1) % CASE_IDS.length]!);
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
      if (it.is === 'kind' && inBox(mouse, [t[0] + t[2] - 50, t[1] + 3, 47, 17])) return digIn(it.kind);
      return take(it);
    }
    const mounts = mountsAt(bench.build.case);
    for (const f of bench.build.fitted) {
      const m = mounts[f.mount]!;
      const [lx, ly] = local(m, mouse);
      if (Math.abs(lx) <= THING[f.thing].half && ly >= -4 && ly <= THING[f.thing].len) return void liftMount(bench, f.mount);
    }
    const at = cellAt(mouse);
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
      else if (e.code === 'KeyD') {
        const h = bench.hand;
        const items = shelf();
        const under = items.find((_, i) => inBox(mouse, tray(i, Math.ceil(items.length / 2))));
        const kind = h?.is === 'piece' ? pieceById(h.piece)?.kind : under?.is === 'kind' ? under.kind : undefined;
        if (kind) digIn(kind);
      } else if (e.code === 'KeyC') close();
      else if (e.code === 'Escape') hide(null);
    },
    true,
  );

  // --- Drawing -----------------------------------------------------------------------------------------------

  /** The sheet beside the bench: what the notebook predicts of each end, and the bench's other work. */
  const drawSheet = (f: Flow) => {
    const st = s();
    const ends = predictEnds(st.known, f.ends);
    const sig = JSON.stringify([ends, bench.build.case, st.hook.devices.map((d) => [d.n, d.where]), st.scientist.hand]);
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
    benchWork(st, sheet, atBench(st), (cmd) => hide(cmd), []);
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
    const b = bench.build;
    const f = flowOf(b, pieces);
    const problems = closeProblems(b, pieces);
    const runs: Record<string, 'in' | 'out'> = {};
    for (const x of f.carrying) runs[key(x.x, x.y, x.side)] ??= x.dir;
    const g = caseAt(b.case);
    const mounts = mountsAt(b.case);

    box(c, 16, 10, W - 32, 40, 4, '#d9c08a', '#6b5a36');
    text(c, say('bench.header', { n: st.hook.devices.length + 1, case: say(`bench.case.${b.case}`), makes: makesWord(f.makes) }), 34, 36, `bold 16px ${MONO}`, INK);
    text(c, say('bench.keys'), W - 34, 36, `12px ${MONO}`, '#5a4b2c', 'right');

    // The shelf.
    const items = shelf();
    const rows = Math.ceil(items.length / 2);
    items.forEach((it, i) => {
      const [x, y, w, h] = tray(i, rows);
      const n = it.is === 'kind' ? binOf(bench, pieces, it.kind).length : it.is === 'conduit' ? conduitLeft(bench, it.conduit) : thingLeft(bench, it.thing);
      const name = it.is === 'kind' ? lookWord(it.kind) : it.is === 'conduit' ? say(`bench.conduit.${it.conduit}`) : say(`bench.thing.${it.thing}`);
      box(c, x, y, w, h, 4, '#2b2119', '#15100b');
      const room = h - 28;
      c.save();
      c.globalAlpha = n ? 1 : 0.25;
      c.translate(x + w / 2, y + 3 + room / 2);
      if (it.is === 'kind') {
        const p = topOf(bench, pieces, it.kind);
        if (p) {
          const t = sizeOf(turnedCells(p.shape, 0));
          const k = Math.min(100 / (t.w * C), room / (t.h * C), 0.6);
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
        const k = lying ? Math.min(120 / t.len, room / (2 * t.half)) : Math.min(120 / (2 * t.half), room / t.len);
        c.scale(k, k);
        if (lying) c.rotate(Math.PI / 2);
        c.translate(0, t.len / 2);
        drawThing(c, it.thing);
      }
      c.restore();
      box(c, x + 5, y + h - 24, w - 10, 20, 2, PAPER);
      fitText(name, x + 10, y + h - 10, w - 44, 11, INK);
      text(c, `×${n}`, x + w - 10, y + h - 10, `bold 12px ${MONO}`, INK, 'right');
      if (it.is === 'kind' && n > 1) {
        box(c, x + w - 50, y + 3, 47, 17, 3, '#d9c08a', '#15100b');
        text(c, say('bench.another'), x + w - 26.5, y + 15, `10px ${MONO}`, INK, 'center');
      }
    });

    // What is screwed on, the bare mounts, and where a thing in the hand would go.
    const h = bench.hand;
    const aim = h?.is === 'thing' ? mountFor(h.thing) : null;
    const reached = (i: number) => f.ends.some((e) => e.mount === i);
    mounts.forEach((m, i) => {
      const on = b.fitted.find((x) => x.mount === i);
      c.save();
      c.translate(m.px, m.py);
      c.rotate(ANGLE[m.side]);
      if (on) drawThing(c, on.thing, reached(i), now);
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
      c.globalAlpha = on ? 1 : 0.3;
      pip(c, g.gx + m.x * C + VEC[m.side][0] * 12, g.gy + m.y * C + VEC[m.side][1] * 12, m.side, t?.gives ?? (t?.end ? 'charge' : 'any'), t?.end ? 'in' : on ? 'out' : 'any', t?.end ? reached(i) : !!on);
      c.globalAlpha = 1;
    });
    for (const p of b.placed) {
      const piece = pieces.find((x) => x.id === p.piece);
      if (!piece) continue;
      const lit = f.struck.includes(piece.id) || f.carrying.some((x) => x.what === 'charge' && x.dir === 'in' && pieceAt(bench, pieces, x.x, x.y) === p);
      drawPiece(c, piece, p.r, g.gx + p.x * C, g.gy + p.y * C, lit, (fx, fy, side) => runs[key(p.x + fx, p.y + fy, side)] !== undefined, now);
    }
    for (const l of b.laid) drawConduit(c, l.conduit, l.r, g.gx + l.x * C, g.gy + l.y * C, (side) => runs[key(l.x, l.y, side)] ?? null, now);
    for (const w of f.wrong) drawWrong(c, g.gx + w.x * C + C / 2 + (VEC[w.side][0] * C) / 2, g.gy + w.y * C + C / 2 + (VEC[w.side][1] * C) / 2);

    if (lid) {
      const t = Math.min(1, (now - lid.start) / LID_MS);
      drawLid(c, b.case, lid.name, t, lid.struck);
      if (now - lid.start >= LID_MS + LID_REST_MS) {
        const build = lid.build;
        bench = newBench(b.case);
        return hide({ c: 'build', build });
      }
    }

    // The slip: what was just met, then what the bench says.
    const said = slipLines(b, pieces, f, problems, st.hook.parts);
    const lines = (msg ? [msg, ...said.slice(1)] : said).flatMap((l) => wrap(l, 122)).slice(0, 8);
    box(c, 352, 56, 998, 12 + lines.length * 16, 2, PAPER);
    lines.forEach((l, i) => text(c, l, 364, 73 + i * 16, `13px ${MONO}`, INK));

    // The key to the fittings, and the buttons.
    let kx = 352;
    for (const t of [...ENERGIES, 'charge'] as const) {
      const word = t === 'charge' ? say('bench.charge') : say(`bench.energy.${t}`);
      box(c, kx, 742, 16, 16, 3, TAB[t].mat, '#14110e');
      if (t !== 'charge') text(c, LETTER[t], kx + 8, 754, `bold 10px ${MONO}`, TAB[t].ink, 'center');
      text(c, word, kx + 21, 754, `11px ${MONO}`, PAPER);
      c.font = `11px ${MONO}`;
      kx += 34 + c.measureText(word).width;
    }
    const closable = !problems.length && !partsShort(f);
    BUTTONS.forEach((name, i) => {
      const [x, y, w, bh] = buttonAt(i);
      const main = name === 'close';
      box(c, x, y, w, bh, 5, main ? (closable ? '#7a2a22' : '#5a4a40') : '#d9c08a', '#15100b');
      text(c, say(`bench.button.${name}`), x + w / 2, y + 27, `bold 12px ${MONO}`, main ? (closable ? PAPER : '#a89c88') : INK, 'center');
    });

    // What is in the hand.
    if (h?.is === 'thing') {
      c.save();
      c.globalAlpha = 0.9;
      c.translate(mouse.x, mouse.y);
      if (aim !== null) c.rotate(ANGLE[mounts[aim]!.side]);
      c.translate(0, THING[h.thing].len / 2);
      drawThing(c, h.thing);
      c.restore();
    } else if (h) {
      const at = landing()!;
      if (at.x > -at.size.w && at.y > -at.size.h && at.x < g.w && at.y < g.h) {
        c.strokeStyle = handFits(bench, pieces, at.x, at.y) ? '#63c27f' : '#e0553a';
        c.lineWidth = 2;
        c.setLineDash([6, 4]);
        for (const [a, d] of at.cells) c.strokeRect(g.gx + (at.x + a) * C + 2, g.gy + (at.y + d) * C + 2, C - 4, C - 4);
        c.setLineDash([]);
      }
      c.globalAlpha = 0.9;
      const x0 = mouse.x - (at.size.w * C) / 2;
      const y0 = mouse.y - (at.size.h * C) / 2;
      if (h.is === 'piece') drawPiece(c, pieceById(h.piece)!, h.r, x0, y0);
      else drawConduit(c, h.conduit, h.r, x0, y0);
      c.globalAlpha = 1;
    }
    canvas.style.cursor = h ? 'grabbing' : 'grab';
    drawSheet(f);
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
      if (arrangement === null) bench = newBench(bench.build.case);
      else if (arrangement) layOut(bench, arrangement);
      tidy(bench, held());
      msg = '';
      if (open) return;
      open = true;
      sheetSig = '';
      top.hidden = false;
      ctx.opened();
      frame = requestAnimationFrame(draw);
    },
    away() {
      if (open) hide(null);
    },
    isOpen: () => open,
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
