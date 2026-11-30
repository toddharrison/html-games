// The ship builder's model (SPEC 8.12): a plan being edited, every edit a pure function of plan data, undo
// and redo as snapshots, and the writer that turns a plan back into its ship file. The screen
// (ui/builder/) only calls these; the checks are plan.ts's, the same the tests run.

import { KIND_COMPONENT, STANDABLE_KINDS } from '../content/ships/components.ts';
import { EXTERNAL_KINDS, FIXTURE_GLYPH, type DeckData, type DeckPlanData, type Facing, type FixtureData, type FixtureKind, type Place, type RoomData, type RoomKind } from '../content/ships/format.ts';

/** How many steps undo remembers. */
const HISTORY = 200;

export interface History {
  now: DeckPlanData;
  past: DeckPlanData[];
  future: DeckPlanData[];
}

export function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

export function history(data: DeckPlanData): History {
  return { now: clone(data), past: [], future: [] };
}

/** Apply an edit to a copy of the plan. An edit that changes nothing leaves no step to undo. */
export function apply(h: History, edit: (d: DeckPlanData) => void): History {
  const next = clone(h.now);
  edit(next);
  if (JSON.stringify(next) === JSON.stringify(h.now)) return h;
  return { now: next, past: [...h.past, h.now].slice(-HISTORY), future: [] };
}

export function undo(h: History): History {
  const prev = h.past[h.past.length - 1];
  return prev ? { now: prev, past: h.past.slice(0, -1), future: [h.now, ...h.future] } : h;
}

export function redo(h: History): History {
  const next = h.future[0];
  return next ? { now: next, past: [...h.past, h.now], future: h.future.slice(1) } : h;
}

/** Move everything in the frame: decks, rooms, fixtures, the start. */
export function shiftFrame(d: DeckPlanData, dx: number, dy: number): void {
  for (const k of d.decks) {
    k.x += dx;
    k.y += dy;
  }
  for (const r of d.rooms) {
    r.x += dx;
    r.y += dy;
  }
  for (const f of d.fixtures) {
    f.x += dx;
    f.y += dy;
  }
  d.start.x += dx;
  d.start.y += dy;
}

/** Make room in the frame for (x, y), shifting everything if it lies left of or above it. Returns the point after. */
function room(d: DeckPlanData, x: number, y: number): { x: number; y: number } {
  const dx = Math.max(0, -x);
  const dy = Math.max(0, -y);
  if (dx || dy) shiftFrame(d, dx, dy);
  return { x: x + dx, y: y + dy };
}

/** Grow a deck to take in frame tile (x, y). */
function reach(k: DeckData, x: number, y: number): void {
  if (x < k.x) {
    k.rows = k.rows.map((r) => ' '.repeat(k.x - x) + r);
    k.x = x;
  }
  if (y < k.y) {
    k.rows = [...new Array<string>(k.y - y).fill(''), ...k.rows];
    k.y = y;
  }
  while (k.rows.length <= y - k.y) k.rows.push('');
  const r = y - k.y;
  const c = x - k.x;
  if (k.rows[r]!.length <= c) k.rows[r] = k.rows[r]!.padEnd(c + 1, ' ');
}

/** The tile character at frame (x, y) of a deck. */
export function tileChar(d: DeckPlanData, deck: number, x: number, y: number): string {
  const k = d.decks[deck];
  if (!k) return ' ';
  return k.rows[y - k.y]?.[x - k.x] ?? ' ';
}

/** Paint one tile of a deck, growing the deck (and the frame) to reach it. */
export function setTile(d: DeckPlanData, deck: number, x: number, y: number, ch: string): void {
  const k = d.decks[deck];
  if (!k) return;
  if (ch === ' ' && tileChar(d, deck, x, y) === ' ') return;
  const p = room(d, x, y);
  reach(k, p.x, p.y);
  const r = p.y - k.y;
  const c = p.x - k.x;
  const row = k.rows[r]!;
  k.rows[r] = row.slice(0, c) + ch + row.slice(c + 1);
}

/** Drop a deck's blank rows and columns at its edges. */
export function trimDeck(d: DeckPlanData, deck: number): void {
  const k = d.decks[deck];
  if (!k) return;
  k.rows = k.rows.map((r) => r.replace(/\s+$/, ''));
  while (k.rows.length > 0 && k.rows[0] === '') {
    k.rows.shift();
    k.y++;
  }
  while (k.rows.length > 0 && k.rows[k.rows.length - 1] === '') k.rows.pop();
  const lead = Math.min(...k.rows.filter((r) => r.length > 0).map((r) => r.length - r.trimStart().length));
  if (Number.isFinite(lead) && lead > 0) {
    k.rows = k.rows.map((r) => r.slice(lead));
    k.x += lead;
  }
}

/** Set a deck's size: rows and columns past it are cut off; new ones are outside. */
export function resizeDeck(d: DeckPlanData, deck: number, w: number, h: number): void {
  const k = d.decks[deck];
  if (!k || w < 1 || h < 1) return;
  k.rows = Array.from({ length: h }, (_, r) => (k.rows[r] ?? '').slice(0, w).padEnd(w, ' ').replace(/\s+$/, ''));
}

/** Move a deck in the frame, with its rooms, fixtures, and the start if it is on it. */
export function moveDeck(d: DeckPlanData, deck: number, dx: number, dy: number): void {
  const k = d.decks[deck];
  if (!k) return;
  k.x += dx;
  k.y += dy;
  for (const r of d.rooms) if (r.deck === deck) Object.assign(r, { x: r.x + dx, y: r.y + dy });
  for (const f of d.fixtures) if (f.deck === deck) Object.assign(f, { x: f.x + dx, y: f.y + dy });
  if (d.start.deck === deck) Object.assign(d.start, { x: d.start.x + dx, y: d.start.y + dy });
  inFrame(d, k.x, k.y);
}

/** Shift the frame so that (x, y) is in it. */
function inFrame(d: DeckPlanData, x: number, y: number): void {
  if (x < 0 || y < 0) shiftFrame(d, Math.max(0, -x), Math.max(0, -y));
}

/** Put a new, empty deck at index `at` (0 is the top), the same place in the frame as the deck it displaces. */
export function addDeck(d: DeckPlanData, id: string, at: number): void {
  const i = Math.max(0, Math.min(d.decks.length, at));
  const near = d.decks[i] ?? d.decks[i - 1];
  d.decks.splice(i, 0, { id, x: near?.x ?? 0, y: near?.y ?? 0, rows: [] });
  const bump = <T extends { deck: number }>(x: T) => {
    if (x.deck >= i) x.deck++;
  };
  d.rooms.forEach(bump);
  d.fixtures.forEach(bump);
  if (d.decks.length > 1) bump(d.start);
}

/** Remove a deck and everything on it. The start moves to the top deck if it was there. */
export function removeDeck(d: DeckPlanData, deck: number): void {
  if (d.decks.length <= 1 || !d.decks[deck]) return;
  d.decks.splice(deck, 1);
  d.rooms = d.rooms.filter((r) => r.deck !== deck);
  d.fixtures = d.fixtures.filter((f) => f.deck !== deck);
  const drop = <T extends { deck: number }>(x: T) => {
    if (x.deck > deck) x.deck--;
  };
  d.rooms.forEach(drop);
  d.fixtures.forEach(drop);
  if (d.start.deck === deck) d.start.deck = 0;
  else drop(d.start);
}

/** An id not yet used by any fixture or room: `base`, then `base2`, `base3`... */
export function freshId(d: DeckPlanData, base: string): string {
  const used = (id: string) => d.fixtures.some((f) => f.id === id) || d.rooms.some((r) => r.id === id);
  if (!used(base)) return base;
  for (let n = 2; ; n++) if (!used(`${base}${n}`)) return `${base}${n}`;
}

export function addRoom(d: DeckPlanData, kind: RoomKind, deck: number, x0: number, y0: number, x1: number, y1: number): string {
  const id = freshId(d, kind);
  const r: RoomData = { id, kind, deck, x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0) + 1, h: Math.abs(y1 - y0) + 1 };
  d.rooms.push(r);
  return id;
}

export function updateRoom(d: DeckPlanData, id: string, patch: Partial<RoomData>): void {
  const r = d.rooms.find((x) => x.id === id);
  if (r) Object.assign(r, patch);
}

export function removeRoom(d: DeckPlanData, id: string): void {
  d.rooms = d.rooms.filter((r) => r.id !== id);
}

/** A new fixture of a kind on one square: standable kinds stood on, others blocking; outside kinds external. */
export function addFixture(d: DeckPlanData, kind: FixtureKind, deck: number, x: number, y: number): string {
  const external = (EXTERNAL_KINDS as readonly string[]).includes(kind);
  const stand = STANDABLE_KINDS.includes(kind);
  const p = room(d, x, y);
  const f: FixtureData = {
    id: freshId(d, kind),
    kind,
    deck,
    x: p.x,
    y: p.y,
    shape: [stand ? 'o' : 'X'],
    use: stand ? [{ x: 0, y: 0, facing: 'n' }] : [],
  };
  const c = KIND_COMPONENT[kind];
  if (c) f.component = c;
  if (external) f.external = true;
  d.fixtures.push(f);
  return f.id;
}

export function updateFixture(d: DeckPlanData, id: string, patch: Partial<FixtureData>): void {
  const f = d.fixtures.find((x) => x.id === id);
  if (!f) return;
  Object.assign(f, patch);
  if (patch.component === undefined && 'component' in patch) delete f.component;
  if (patch.external === false) delete f.external;
}

export function removeFixture(d: DeckPlanData, id: string): void {
  d.fixtures = d.fixtures.filter((f) => f.id !== id);
}

export function moveFixture(d: DeckPlanData, id: string, dx: number, dy: number): void {
  const f = d.fixtures.find((x) => x.id === id);
  if (!f) return;
  const p = room(d, f.x + dx, f.y + dy);
  f.x = p.x;
  f.y = p.y;
}

/** Grow a fixture's shape to take in relative (rx, ry); returns the point after any shift of its origin. */
function stretch(f: FixtureData, rx: number, ry: number): { rx: number; ry: number } {
  if (rx < 0) {
    f.shape = f.shape.map((r) => '.'.repeat(-rx) + r);
    f.x += rx;
    for (const u of f.use) u.x -= rx;
    rx = 0;
  }
  if (ry < 0) {
    f.shape = [...new Array<string>(-ry).fill(''), ...f.shape];
    f.y += ry;
    for (const u of f.use) u.y -= ry;
    ry = 0;
  }
  while (f.shape.length <= ry) f.shape.push('');
  if (f.shape[ry]!.length <= rx) f.shape[ry] = f.shape[ry]!.padEnd(rx + 1, '.');
  return { rx, ry };
}

/** Drop a shape's empty rows and columns at its edges, keeping its squares where they are. */
function tidy(f: FixtureData): void {
  f.shape = f.shape.map((r) => r.replace(/\.+$/, ''));
  while (f.shape.length > 1 && f.shape[0] === '') {
    f.shape.shift();
    f.y++;
    for (const u of f.use) u.y--;
  }
  while (f.shape.length > 1 && f.shape[f.shape.length - 1] === '') f.shape.pop();
  const lead = Math.min(...f.shape.filter((r) => r.length > 0).map((r) => r.length - r.replace(/^\.+/, '').length));
  if (Number.isFinite(lead) && lead > 0) {
    f.shape = f.shape.map((r) => r.slice(lead));
    f.x += lead;
    for (const u of f.use) u.x -= lead;
  }
  const w = Math.max(...f.shape.map((r) => r.length));
  f.shape = f.shape.map((r) => r.padEnd(w, '.'));
}

const CYCLE: Record<string, string> = { '.': 'X', X: 'o', o: '.' };

/** Cycle one square of a fixture's shape, at frame (x, y): not part of it, blocking, standable, not part. */
export function cycleCell(d: DeckPlanData, id: string, x: number, y: number): void {
  const f = d.fixtures.find((k) => k.id === id);
  if (!f) return;
  const { rx, ry } = stretch(f, x - f.x, y - f.y);
  const row = f.shape[ry]!;
  const ch = row[rx] ?? '.';
  f.shape[ry] = row.slice(0, rx) + (CYCLE[ch] ?? 'X') + row.slice(rx + 1);
  tidy(f);
  inFrame(d, f.x, f.y);
}

const TURN: Facing[] = ['n', 'e', 's', 'w'];

/** A use spot at frame (x, y): add one facing north, else turn it a quarter, and after west, remove it. */
export function cycleUse(d: DeckPlanData, id: string, x: number, y: number): void {
  const f = d.fixtures.find((k) => k.id === id);
  if (!f) return;
  const rx = x - f.x;
  const ry = y - f.y;
  const i = f.use.findIndex((u) => u.x === rx && u.y === ry);
  if (i < 0) {
    f.use.push({ x: rx, y: ry, facing: 'n' });
    return;
  }
  const u = f.use[i]!;
  const next = TURN.indexOf(u.facing) + 1;
  if (next >= TURN.length) f.use.splice(i, 1);
  else u.facing = TURN[next]!;
}

export function setStart(d: DeckPlanData, at: Place): void {
  d.start = { ...at };
}

/** A blank plan: one small deck with a room's worth of floor. */
export function blankPlan(id: string): DeckPlanData {
  return {
    id,
    decks: [{ id: 'main', x: 2, y: 2, rows: ['#####', '#...#', '#...#', '#...#', '#####'] }],
    rooms: [],
    fixtures: [],
    start: { deck: 0, x: 4, y: 4 },
  };
}

/** The exported constant's name for a ship id: `dray` -> `DRAY`, `oldTub` -> `OLD_TUB`. */
export function constName(id: string): string {
  return id.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
}

const q = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

function fixtureSource(f: FixtureData): string {
  const use = f.use.map((u) => `{ x: ${u.x}, y: ${u.y}, facing: '${u.facing}' }`).join(', ');
  const parts = [
    `id: ${q(f.id)}`,
    `kind: '${f.kind}'`,
    `deck: ${f.deck}`,
    `x: ${f.x}`,
    `y: ${f.y}`,
    `shape: [${f.shape.map(q).join(', ')}]`,
    `use: [${use}]`,
  ];
  if (f.component) parts.push(`component: '${f.component}'`);
  if (f.external) parts.push('external: true');
  return `    { ${parts.join(', ')} },`;
}

/** Each deck as a picture: its tiles with each fixture's glyph over them, rows numbered by frame y. */
export function planPicture(d: DeckPlanData): string[] {
  const out: string[] = [];
  d.decks.forEach((k, i) => {
    const x0 = Math.min(k.x, ...d.fixtures.filter((f) => f.deck === i).map((f) => f.x));
    const y0 = Math.min(k.y, ...d.fixtures.filter((f) => f.deck === i).map((f) => f.y));
    const fx = d.fixtures.filter((f) => f.deck === i);
    const x1 = Math.max(k.x + Math.max(0, ...k.rows.map((r) => r.length)), ...fx.map((f) => f.x + Math.max(...f.shape.map((r) => r.length))));
    const y1 = Math.max(k.y + k.rows.length, ...fx.map((f) => f.y + f.shape.length));
    const grid: string[][] = [];
    for (let y = y0; y < y1; y++) {
      const row: string[] = [];
      for (let x = x0; x < x1; x++) row.push(k.rows[y - k.y]?.[x - k.x] ?? ' ');
      grid.push(row);
    }
    for (const f of fx) {
      f.shape.forEach((r, dy) => {
        for (let dx = 0; dx < r.length; dx++) if (r[dx] !== '.') grid[f.y + dy - y0]![f.x + dx - x0] = FIXTURE_GLYPH[f.kind];
      });
    }
    out.push(`// ${k.id} (frame x from ${x0}):`);
    grid.forEach((row, r) => out.push(`// ${String(y0 + r).padStart(2)} ${row.join('')}`.trimEnd()));
  });
  return out;
}

/** The ship file for a plan: the drawing as a comment, then the data, laid out for reading and hand edits. */
export function planSource(d: DeckPlanData, name = constName(d.id)): string {
  const lines: string[] = [];
  lines.push("import type { DeckPlanData } from './format.ts';");
  lines.push('');
  lines.push('// The drawing, written by the ship builder from the data below (which is what counts). Glyphs: FIXTURE_GLYPH');
  lines.push('// in format.ts; the roof surface is not drawn here, being derived.');
  lines.push(...planPicture(d));
  lines.push('');
  lines.push(`export const ${name}: DeckPlanData = {`);
  lines.push(`  id: ${q(d.id)},`);
  lines.push('  decks: [');
  for (const k of d.decks) {
    const w = Math.max(0, ...k.rows.map((r) => r.length));
    lines.push('    {');
    lines.push(`      id: ${q(k.id)},`);
    lines.push(`      x: ${k.x},`);
    lines.push(`      y: ${k.y},`);
    lines.push('      rows: [');
    k.rows.forEach((r, i) => lines.push(`        ${q(r.padEnd(w, ' '))}, // ${String(k.y + i).padStart(2)}`));
    lines.push('      ],');
    lines.push('    },');
  }
  lines.push('  ],');
  lines.push('  rooms: [');
  for (const r of d.rooms) lines.push(`    { id: ${q(r.id)}, kind: '${r.kind}', deck: ${r.deck}, x: ${r.x}, y: ${r.y}, w: ${r.w}, h: ${r.h} },`);
  lines.push('  ],');
  lines.push('  fixtures: [');
  for (const f of d.fixtures) lines.push(fixtureSource(f));
  lines.push('  ],');
  lines.push(`  start: { deck: ${d.start.deck}, x: ${d.start.x}, y: ${d.start.y} },`);
  lines.push('};');
  return lines.join('\n') + '\n';
}
