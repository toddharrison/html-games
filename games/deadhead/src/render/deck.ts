// The decks, drawn from the plan and the ship's state (SPEC 18.1): heavy bulkheads, scuffed plates, oil,
// faded hazard stripes, hand-painted labels, mismatched panels, warm lamps inside and cold dark outside;
// outside, the roof of a lower deck as dimmer plating, superstructure, and the external fixtures; open
// tiles show the deck below. Wear is drawn from state: a rough part looks rough, a repair leaves a patch.
// This is the still layer, redrawn only when its key changes; people and alerts are drawn over it each
// frame (scene.ts). The ship builder draws with it too, from a plan alone.

import type { Good } from '../content/goods.ts';
import type { ComponentId, Facing, FixtureData } from '../content/ships/format.ts';
import { say } from '../content/text/text.ts';
import type { Band } from '../content/tuning.ts';
import { FUEL_UNIT, RATION_UNIT } from '../content/economy.ts';
import { GRADES, MEDICAL, RACKS } from '../content/upkeep.ts';
import { fixtureBox, fixtureCells, index, inside, isHull, nodeAt, tileAt, type Plan, type TileKind } from '../sim/deck.ts';
import { cargoTons, shipClass } from '../sim/course.ts';
import { band } from '../sim/ship.ts';
import type { GameState } from '../sim/state.ts';
import { mailAboard, openHold } from '../sim/stowage.ts';
import { drawDeepSky, drawField, drawLimb, lampLight, lightsOf, limbKey, limbOf, shadeFloor, type Lights, type Limb } from './atmosphere.ts';
import { drawBay, drawStowed, stowage, units, type Quarter, type Unit } from './cargo.ts';
import { CASK_STEPS, FUEL_STEPS, MEDICAL_SLOTS, RATION_STEPS, stocking, type Stock, type Supplies } from './supplies.ts';
import { drawFixture, frontOf, outwardOf, stripes } from './fixtures.ts';
import { inBack, type BackFrame, type DeckLayout } from './layout.ts';
import { rand3, seedOf } from './noise.ts';
import * as P from './palette.ts';

type Ctx = CanvasRenderingContext2D;

/** What the look of a ship depends on besides its plan: its name (the seed of its stains) and its parts' wear. */
export interface ShipLook {
  name: string;
  /** A part's band, the patches of this run's repairs, and the scars of her past's damage (SPEC 8.11, 18.1). */
  wear(id: ComponentId): { band: Band; patches: number; scars: number } | null;
  /** What is in the open hold, and the tons she holds (SPEC 8.2): it stands on the bays in proportion. */
  cargo: readonly { good: Good; tons: number }[];
  hold: number;
  /** The mail aboard by its post's government (-1 a free port's), in tons (SPEC 7.6): sacks after the cargo. */
  mail: readonly { post: number; tons: number }[];
  /** Fuel, rations, and spares, drawn where they are kept (SPEC 8.7). */
  supplies: Supplies;
  /** Tiles where a refit cut a bulkhead out (SPEC 8.12, 8.11): the deck keeps the weld's line. */
  seams?: readonly number[];
  /** Suits being worn (SPEC 8.6): their hooks in the lockers hang empty. */
  suitsOut?: number;
  /** Her lamps (SPEC 18.1): lit, browned out, or out. Lit if not said. */
  lights?: Lights;
}

export function shipLook(s: GameState): ShipLook {
  return {
    name: s.ship.name,
    wear: (id) => {
      const c = s.ship.components.find((x) => x.id === id);
      const scars = s.sector.ships[s.ship.note]?.marks.filter((m) => m.part === id && m.kind === 'damage').length ?? 0;
      return c ? { band: band(c.condition), patches: c.patches, scars } : null;
    },
    cargo: openHold(s),
    hold: shipClass(s).hold,
    mail: mailAboard(s),
    supplies: supplies(s),
    seams: s.ship.seams ?? [],
    suitsOut: s.people.filter((p) => p.suit).length,
    lights: lightsOf(s),
  };
}

/** The supplies in the drawing's steps: a nearly empty tank or larder still shows a little. */
function supplies(s: GameState): Supplies {
  const c = shipClass(s);
  const step = (v: number, steps: number) => Math.ceil(Math.max(0, Math.min(1, v)) * steps) / steps;
  return {
    fuel: step(s.ship.fuel / (c.tank * FUEL_UNIT), FUEL_STEPS),
    reserve: c.fuelPerDay / c.tank,
    rations: step(s.ship.rations / (c.stores * RATION_UNIT), RATION_STEPS),
    // A spare in someone's hands is off the racks (SPEC 8.6).
    spares: GRADES.flatMap((g) => Array.from({ length: Math.max(0, s.ship.spares[g] - s.people.filter((p) => p.carry === g).length) }, () => g)),
    racks: RACKS[s.ship.plan as keyof typeof RACKS],
    medical: step(s.ship.medical / MEDICAL.room[s.ship.plan as keyof typeof MEDICAL.room], MEDICAL_SLOTS),
    casks: step(cargoTons(s) / Math.max(1, c.hold), CASK_STEPS),
  };
}

/** What the still layer depends on: when this changes, redraw it. */
export function deckKey(s: GameState, layout: DeckLayout, backdrop: Backdrop = 'space'): string {
  const parts = s.ship.components.map((c) => `${c.id}:${band(c.condition)}:${c.patches}`).join(',');
  const o = layout.origins[0]!;
  const hold = openHold(s).map((l) => `${l.good}:${l.tons}`).join(',');
  const u = supplies(s);
  const mail = mailAboard(s).map((m) => `${m.post}:${m.tons}`).join(',');
  const suits = s.people.filter((p) => p.suit).length;
  return `${s.ship.decksKey}/${suits}/${lightsOf(s)}/${backdrop}/${limbKey(backdrop === 'space' ? limbOf(s) : null)}/${layout.width}x${layout.height}@${layout.scale}/${o.x},${o.y}/${layout.arrangement}/${s.ship.name}/${parts}/${hold}/${mail}/${u.fuel},${u.rations},${u.spares.join('')},${u.medical}`;
}

/**
 * What lies behind the decks: space with its dust; clear, for the stars going by to be drawn under it while she makes
 * way (render/motion.ts); the ground of a landing pad, down on an airless world; or a dirt field, down on a world
 * with air (SPEC 4.2). At a station's berth the world it stands over is `limb`.
 */
export type Backdrop = 'space' | 'clear' | 'ground' | 'field';

export function drawDecks(ctx: Ctx, plan: Plan, layout: DeckLayout, look: ShipLook, backdrop: Backdrop = 'space', limb: Limb | null = null): void {
  const seed = seedOf(look.name);
  const stowed = stowage(plan, look.cargo, look.hold, look.mail);
  const unitOf = units(plan, stowed, seed);
  const stock = stocking(plan, look.supplies);
  // What lies behind is the ship's surroundings: it pans and zooms with her (SPEC 18.2).
  const b = layout.back;
  if (backdrop === 'clear') ctx.clearRect(0, 0, layout.width, layout.height);
  else {
    inBack(ctx, b, () => {
      if (backdrop === 'space') {
        drawDeepSky(ctx, b.w, b.h, seed);
        // The world under her keeps its place in the fitted view.
        ctx.translate(b.pad, b.pad);
        if (limb) drawLimb(ctx, layout.width, layout.height, limb);
      } else if (backdrop === 'ground') drawGround(ctx, b, seed);
      else drawField(ctx, b, seed);
    });
  }
  const down = backdrop === 'ground' || backdrop === 'field';
  for (let d = 0; d < plan.decks; d++) drawDeck(ctx, plan, layout, look, d, seed, stowed, stock, unitOf, down);
}

/** A landing pad (SPEC 4.2): poured slabs with seams, scorch under where bells fire, painted lines, grit. */
function drawGround(ctx: Ctx, b: BackFrame, seed: number): void {
  const S = b.scale;
  const W = b.w;
  const H = b.h;
  ctx.fillStyle = '#4a463f';
  ctx.fillRect(0, 0, W, H);
  const slab = S * 6;
  for (let y = 0; y < H; y += slab) {
    for (let x = 0; x < W; x += slab) {
      const v = rand3(seed, Math.floor(x / slab), Math.floor(y / slab), 90);
      ctx.fillStyle = `rgba(${v < 0.5 ? '0,0,0' : '255,240,220'}, ${0.03 + v * 0.05})`;
      ctx.fillRect(x, y, slab, slab);
    }
  }
  ctx.strokeStyle = 'rgba(20, 18, 14, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= W; x += slab) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, H);
  }
  for (let y = 0; y <= H; y += slab) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
  }
  ctx.stroke();
  // Grit and stains.
  const n = Math.floor((W * H) / 900);
  for (let i = 0; i < n; i++) {
    const x = rand3(seed, i, 2, 1) * W;
    const y = rand3(seed, i, 2, 2) * H;
    ctx.fillStyle = rand3(seed, i, 2, 3) < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(200,190,170,0.18)';
    ctx.fillRect(x, y, 1.2, 1.2);
  }
  for (let i = 0; i < 6; i++) {
    const x = rand3(seed, i, 3, 1) * W;
    const y = rand3(seed, i, 3, 2) * H;
    const r = S * (2 + rand3(seed, i, 3, 3) * 4);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(20, 14, 8, 0.35)');
    g.addColorStop(1, 'rgba(20, 14, 8, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // The pad's painted edge lines, faded.
  ctx.strokeStyle = 'rgba(201, 162, 39, 0.35)';
  ctx.lineWidth = Math.max(2, S * 0.2);
  ctx.setLineDash([S * 1.2, S * 0.8]);
  ctx.strokeRect(b.pad + S * 2, b.pad + S * 2, W - b.pad * 2 - S * 4, H - b.pad * 2 - S * 4);
  ctx.setLineDash([]);
}

function kind(plan: Plan, d: number, x: number, y: number): TileKind {
  return tileAt(plan, { deck: d, x, y });
}

function touchesVoid(plan: Plan, d: number, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (kind(plan, d, x + dx, y + dy) === 'void') return true;
  return false;
}

/** The room a door or a tile belongs to, for its floor colour. */
function roomKindNear(plan: Plan, d: number, x: number, y: number) {
  for (const [dx, dy] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    const t = kind(plan, d, x + dx, y + dy);
    if (t === 'void' || t === 'wall' || t === 'hatch') continue;
    const r = plan.roomOf[index(plan, { deck: d, x: x + dx, y: y + dy })]!;
    if (r >= 0) return plan.rooms[r]!.kind;
  }
  return 'corridor' as const;
}

function drawDeck(ctx: Ctx, plan: Plan, layout: DeckLayout, look: ShipLook, d: number, seed: number, stowed: Map<number, Quarter[]>, stock: Map<number, Stock>, unitOf: Map<number, Unit>, down: boolean): void {
  const S = layout.scale;
  const o = layout.origins[d]!;
  const X = (x: number) => o.x + x * S;
  const Y = (y: number) => o.y + y * S;
  const salt = d * 1000;
  const b = layout.bounds[d]!;
  const each = (fn: (x: number, y: number) => void) => {
    for (let y = Math.max(0, b.y0); y < Math.min(plan.h, b.y0 + b.h); y++) for (let x = Math.max(0, b.x0); x < Math.min(plan.w, b.x0 + b.w); x++) fn(x, y);
  };

  // Outside: the roof of the deck below (SPEC 8.1), then struts and sponsons.
  const hullWear = look.wear('hull');
  each((x, y) => {
    if (plan.roof[index(plan, { deck: d, x, y })]) drawRoof(ctx, plan, d, x, y, X(x), Y(y), S, seed, hullWear?.band ?? 'worn');
  });
  each((x, y) => {
    if (kind(plan, d, x, y) === 'super') drawSuper(ctx, plan, d, x, y, X(x), Y(y), S, seed);
  });

  // External fixtures, under the hull's edge.
  for (const f of plan.fixtures) {
    if (f.deck !== d || !f.external) continue;
    fixture(ctx, f, X(f.x), Y(f.y), S, seed, look, outwardOf(plan, f), stock.get(plan.fixtures.indexOf(f)));
  }

  // The hull: plating a little proud of the outer bulkheads. Down on a world it throws her shadow on the ground.
  ctx.fillStyle = P.HULL;
  ctx.beginPath();
  each((x, y) => {
    if (!isHull(kind(plan, d, x, y))) return;
    ctx.rect(X(x) - S * 0.22, Y(y) - S * 0.22, S * 1.44, S * 1.44);
  });
  if (down) {
    const k = ctx.getTransform().a;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = S * 0.9 * k;
    ctx.shadowOffsetX = S * 0.55 * k;
    ctx.shadowOffsetY = S * 0.7 * k;
    ctx.fill();
    ctx.restore();
  }
  ctx.fill();

  // Floor plates and catwalks; open tiles show the deck below, darker.
  each((x, y) => {
    const t = kind(plan, d, x, y);
    if (t === 'floor' || t === 'door' || t === 'ladder' || t === 'lift') drawFloor(ctx, plan, d, x, y, X(x), Y(y), S, seed, salt);
    else if (t === 'catwalk') drawCatwalk(ctx, plan, d, x, y, X(x), Y(y), S, seed, salt);
    if (t === 'floor' || t === 'catwalk') shadeFloor(ctx, plan, d, x, y, X(x), Y(y), S);
    else if (t === 'open') drawOpen(ctx, plan, d, x, y, X(x), Y(y), S, seed, stowed.get(index(plan, { deck: d + 1, x, y })), unitOf.get(index(plan, { deck: d + 1, x, y })));
  });

  // Where a refit cut a bulkhead out (SPEC 8.12, 8.11), the weld's line stays in the deck.
  for (const i of look.seams ?? []) {
    const n = nodeAt(plan, i);
    const t = plan.tiles[i];
    if (n.deck !== d || (t !== 'floor' && t !== 'door')) continue;
    const stood = (dx: number, dy: number) => kind(plan, d, n.x + dx, n.y + dy) === 'wall' || look.seams!.includes(index(plan, { deck: d, x: n.x + dx, y: n.y + dy }));
    drawSeam(ctx, X(n.x), Y(n.y), S, stood(-1, 0) || stood(1, 0) || !(stood(0, -1) || stood(0, 1)), rand3(seed, n.x, n.y, salt + 40));
  }

  // Hazard stripes on the floor round the drive, faded.
  ctx.globalAlpha = 0.5;
  for (const f of plan.fixtures) {
    if (f.deck !== d || f.kind !== 'drive' || f.external) continue;
    for (const c of fixtureCells(f)) {
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
        const n = { deck: d, x: c.x + dx, y: c.y + dy };
        if (tileAt(plan, n) !== 'floor' || !plan.walkable[index(plan, n)]) continue;
        const m = S * 0.2;
        const px = X(c.x + dx) + (dx === -1 ? S - m : 0);
        const py = Y(c.y + dy) + (dy === -1 ? S - m : 0);
        stripes(ctx, px, py, dx === 0 ? S : m, dy === 0 ? S : m, S);
      }
    }
  }
  ctx.globalAlpha = 1;

  // Bulkheads, hatches, doors, ladders.
  each((x, y) => {
    const t = kind(plan, d, x, y);
    if (t === 'wall' || t === 'hatch') drawWall(ctx, plan, d, x, y, X(x), Y(y), S, seed, t === 'hatch');
    else if (t === 'door') drawDoor(ctx, plan, d, x, y, X(x), Y(y), S);
    else if (t === 'ladder' || t === 'lift') drawLadder(ctx, X(x), Y(y), S);
  });

  // Painted room names, on the room's own floor where nothing stands on it.
  for (const room of plan.rooms) {
    if (room.deck !== d || room.kind === 'corridor') continue;
    const spot = labelSpot(plan, room);
    if (!spot) continue;
    paintLabel(ctx, say(`room.${room.kind}`), X(spot.x), Y(spot.y), spot.w * S * 0.92, S, rand3(seed, room.x, room.y, salt + 20));
  }

  // The hold's bays, and the cargo on them.
  each((x, y) => {
    const i = index(plan, { deck: d, x, y });
    if (!plan.bay[i]) return;
    drawBay(ctx, plan, { deck: d, x, y }, X(x), Y(y), S);
  });
  // The cargo after every bay, so a pen drawn across two tiles lies over both floors.
  each((x, y) => {
    const i = index(plan, { deck: d, x, y });
    const q = plan.bay[i] ? stowed.get(i) : undefined;
    if (q) drawStowed(ctx, q, X(x), Y(y), S, seed, x, y + d * 1000, unitOf.get(i));
  });

  // Fixtures inside the hull.
  for (const f of plan.fixtures) {
    if (f.deck !== d || f.external) continue;
    fixture(ctx, f, X(f.x), Y(f.y), S, seed, look, frontOf(f), stock.get(plan.fixtures.indexOf(f)), emptyHooks(plan, f, look.suitsOut ?? 0));
  }

  // The dusk inside, and each room's lamps (render/atmosphere.ts).
  lampLight(ctx, plan, layout, d, look.lights ?? 'on', seed);

  // The deck's name above it: side by side, all on one line.
  const top = layout.arrangement === 'side' ? Math.min(...layout.bounds.map((x) => x.y0)) : b.y0;
  ctx.fillStyle = P.PAINT;
  ctx.font = `${Math.max(10, Math.min(22, Math.round(S * 0.8)))}px ${P.STENCIL}`;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'center';
  ctx.fillText(say(`deck.${plan.deckIds[d]}`).toUpperCase(), X(b.x0 + b.w / 2), Y(top) - S * 0.45);
}

/** Where a room's name is painted: the middle of its longest clear run of floor, lower rows first on a tie. */
function labelSpot(plan: Plan, room: Plan['rooms'][number]): { x: number; y: number; w: number } | null {
  let best: { x: number; y: number; w: number } | null = null;
  for (let y = room.y + room.h - 1; y >= room.y; y--) {
    let run = 0;
    for (let x = room.x; x <= room.x + room.w; x++) {
      const n = { deck: room.deck, x, y };
      const clear = x < room.x + room.w && inside(plan, n) && plan.walkable[index(plan, n)]! && plan.fixtureOn[index(plan, n)] === -1 && tileAt(plan, n) !== 'ladder';
      if (clear) run++;
      else {
        if (run > (best?.w ?? 1)) best = { x: x - run / 2, y: y + 0.5, w: run };
        run = 0;
      }
    }
  }
  return best;
}

/** How many of a suit locker's hooks hang empty: the suits worn, taken from the lockers in plan order. */
function emptyHooks(plan: Plan, f: FixtureData, out: number): number {
  if (f.kind !== 'suits') return 0;
  let left = out;
  for (const g of plan.fixtures) {
    if (g.kind !== 'suits') continue;
    const hooks = fixtureCells(g).filter((c) => c.blocks).length;
    if (g === f) return Math.min(hooks, left);
    left = Math.max(0, left - hooks);
  }
  return 0;
}

function fixture(ctx: Ctx, f: FixtureData, x: number, y: number, S: number, seed: number, look: ShipLook, front: Facing, stock?: Stock, empty = 0): void {
  const box = fixtureBox(f);
  const wear = f.component ? look.wear(f.component) : null;
  drawFixture({
    ctx,
    f,
    x,
    y,
    S,
    w: box.w,
    h: box.h,
    cells: fixtureCells(f).map((c) => ({ x: c.x - f.x, y: c.y - f.y, blocks: c.blocks })),
    front,
    seed,
    r: rand3(seed, f.x, f.y, f.deck + 40),
    band: wear?.band ?? null,
    patches: wear?.patches ?? 0,
    scars: wear?.scars ?? 0,
    stock,
    empty,
  });
}

function drawFloor(ctx: Ctx, plan: Plan, d: number, x: number, y: number, px: number, py: number, S: number, seed: number, salt: number): void {
  const rk = roomKindNear(plan, d, x, y);
  const [base, alt] = P.FLOOR[rk];
  const odd = rand3(seed, x, y, salt + 1) < 0.1;
  const shade = (rand3(seed, x, y, salt + 2) - 0.5) * 14;
  ctx.fillStyle = P.rgb(odd ? alt! : base!, shade);
  ctx.fillRect(px, py, S, S);
  ctx.strokeStyle = P.SEAM;
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, S - 1, S - 1);
  if (rk === 'hold' || rk === 'engine') {
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(px + (i * S) / 4, py + 2);
      ctx.lineTo(px + (i * S) / 4, py + S - 2);
      ctx.stroke();
    }
  }
  if (S >= 12) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    for (const [cx, cy] of [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]] as const) ctx.fillRect(px + cx * S - 0.75, py + cy * S - 0.75, 1.5, 1.5);
  }
  if (rand3(seed, x, y, salt + 3) < 0.35) {
    ctx.strokeStyle = P.SCUFF;
    ctx.beginPath();
    const sx = px + rand3(seed, x, y, salt + 4) * S;
    const sy = py + rand3(seed, x, y, salt + 5) * S;
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (rand3(seed, x, y, salt + 6) - 0.5) * S * 0.8, sy + (rand3(seed, x, y, salt + 7) - 0.5) * S * 0.4);
    ctx.stroke();
  }
  const oily = rk === 'engine' || rk === 'hold' || rk === 'workshop' || rk === 'plant';
  if (rand3(seed, x, y, salt + 8) < (oily ? 0.22 : 0.04)) {
    ctx.fillStyle = P.OIL;
    ctx.beginPath();
    ctx.ellipse(
      px + rand3(seed, x, y, salt + 9) * S,
      py + rand3(seed, x, y, salt + 10) * S,
      S * (0.15 + rand3(seed, x, y, salt + 11) * 0.35),
      S * (0.1 + rand3(seed, x, y, salt + 12) * 0.2),
      rand3(seed, x, y, salt + 13) * 3,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}

/** The line a cut-out bulkhead leaves: its two faces ground flush, and the welder's tacks between them. */
function drawSeam(ctx: Ctx, px: number, py: number, S: number, across: boolean, r: number): void {
  ctx.save();
  if (!across) {
    ctx.translate(px + S, py);
    ctx.rotate(Math.PI / 2);
  } else ctx.translate(px, py);
  ctx.strokeStyle = 'rgba(16, 12, 8, 0.5)';
  ctx.lineWidth = Math.max(1, S * 0.07);
  ctx.beginPath();
  for (const y of [0.3, 0.7]) {
    ctx.moveTo(0, y * S);
    ctx.lineTo(S, y * S);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(190, 180, 160, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const x = (0.15 + 0.3 * i + r * 0.12) * S;
    ctx.moveTo(x, 0.34 * S);
    ctx.lineTo(x + 0.06 * S, 0.66 * S);
  }
  ctx.stroke();
  ctx.restore();
}

/** A catwalk: steel grating over the drop, a rail on each edge that faces open tiles. */
function drawCatwalk(ctx: Ctx, plan: Plan, d: number, x: number, y: number, px: number, py: number, S: number, seed: number, salt: number): void {
  ctx.fillStyle = P.rgb([60, 62, 60], (rand3(seed, x, y, salt + 2) - 0.5) * 10);
  ctx.fillRect(px, py, S, S);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  const n = Math.max(3, Math.round(S / 5));
  ctx.beginPath();
  for (let i = 1; i < n; i++) {
    ctx.moveTo(px + (i * S) / n, py);
    ctx.lineTo(px + (i * S) / n, py + S);
    ctx.moveTo(px, py + (i * S) / n);
    ctx.lineTo(px + S, py + (i * S) / n);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160, 160, 150, 0.18)';
  ctx.strokeRect(px + 0.5, py + 0.5, S - 1, S - 1);
  railings(ctx, plan, d, x, y, px, py, S);
}

/** A hole over the tall space below: the lower deck's floor, deep in shadow. */
function drawOpen(ctx: Ctx, plan: Plan, d: number, x: number, y: number, px: number, py: number, S: number, seed: number, cargo?: Quarter[], unit?: Unit): void {
  const below = d + 1 < plan.decks ? kind(plan, d + 1, x, y) : 'void';
  if (below === 'floor' || below === 'door' || below === 'ladder') {
    drawFloor(ctx, plan, d + 1, x, y, px, py, S, seed, (d + 1) * 1000);
    if (cargo) drawStowed(ctx, cargo, px, py, S, seed, x, y + (d + 1) * 1000, unit);
  } else {
    ctx.fillStyle = '#0d0e0f';
    ctx.fillRect(px, py, S, S);
  }
  ctx.fillStyle = P.DEPTH;
  ctx.fillRect(px, py, S, S);
  // The deck's own edge throws a long shadow onto the floor below, so the drop reads as a drop.
  const g = (dx: number, dy: number) => kind(plan, d, x + dx, y + dy) !== 'open';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  if (g(0, -1)) ctx.fillRect(px, py, S, S * 0.5);
  if (g(-1, 0)) ctx.fillRect(px, py, S * 0.5, S);
  if (g(1, 0)) ctx.fillRect(px + S * 0.75, py, S * 0.25, S);
  if (g(0, 1)) ctx.fillRect(px, py + S * 0.8, S, S * 0.2);
}

function railings(ctx: Ctx, plan: Plan, d: number, x: number, y: number, px: number, py: number, S: number): void {
  ctx.strokeStyle = P.RAIL;
  ctx.lineWidth = Math.max(1.5, S * 0.08);
  ctx.beginPath();
  const k = S * 0.06;
  if (kind(plan, d, x, y - 1) === 'open') {
    ctx.moveTo(px, py + k);
    ctx.lineTo(px + S, py + k);
  }
  if (kind(plan, d, x, y + 1) === 'open') {
    ctx.moveTo(px, py + S - k);
    ctx.lineTo(px + S, py + S - k);
  }
  if (kind(plan, d, x - 1, y) === 'open') {
    ctx.moveTo(px + k, py);
    ctx.lineTo(px + k, py + S);
  }
  if (kind(plan, d, x + 1, y) === 'open') {
    ctx.moveTo(px + S - k, py);
    ctx.lineTo(px + S - k, py + S);
  }
  ctx.stroke();
}

/** The roof of the deck below: outside plating, dimmer than inside, with seams, rivets, and wear by the hull's band. */
function drawRoof(ctx: Ctx, plan: Plan, d: number, x: number, y: number, px: number, py: number, S: number, seed: number, b: Band): void {
  const shade = (rand3(seed, x, y, d * 1000 + 80) - 0.5) * 10;
  ctx.fillStyle = P.rgb(P.ROOF, shade);
  ctx.fillRect(px, py, S, S);
  ctx.strokeStyle = P.ROOF_SEAM;
  ctx.lineWidth = 1;
  // Plates are two tiles wide, staggered row by row.
  ctx.beginPath();
  ctx.moveTo(px, py + 0.5);
  ctx.lineTo(px + S, py + 0.5);
  if ((x + (y % 2)) % 2 === 0) {
    ctx.moveTo(px + 0.5, py);
    ctx.lineTo(px + 0.5, py + S);
  }
  ctx.stroke();
  if (S >= 12) {
    ctx.fillStyle = 'rgba(120, 125, 130, 0.35)';
    for (let i = 0; i < 3; i++) ctx.fillRect(px + S * (0.2 + i * 0.3) - 0.75, py + S * 0.12 - 0.75, 1.5, 1.5);
  }
  const worn = { good: 0.04, worn: 0.12, rough: 0.25, failing: 0.4, dead: 0.4 }[b];
  if (rand3(seed, x, y, d * 1000 + 81) < worn) {
    ctx.fillStyle = rand3(seed, x, y, d * 1000 + 82) < 0.5 ? 'rgba(20, 14, 10, 0.35)' : P.RUST;
    ctx.beginPath();
    ctx.ellipse(px + S * rand3(seed, x, y, 83), py + S * rand3(seed, x, y, 84), S * 0.3, S * 0.16, rand3(seed, x, y, 85) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Where the roof meets the deck above's hull, a shadow.
  if (isHull(kind(plan, d, x, y - 1))) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(px, py, S, S * 0.3);
  }
}

/** Superstructure: a girder joined to its neighbours, with a truss across it. */
function drawSuper(ctx: Ctx, plan: Plan, d: number, x: number, y: number, px: number, py: number, S: number, seed: number): void {
  const joins = (dx: number, dy: number) => {
    const n = { deck: d, x: x + dx, y: y + dy };
    const t = kind(plan, d, n.x, n.y);
    return t === 'super' || isHull(t) || (inside(plan, n) && plan.fixtureOn[index(plan, n)] !== -1);
  };
  const k = S * 0.28;
  ctx.fillStyle = P.SUPER;
  ctx.fillRect(px + k, py + k, S - 2 * k, S - 2 * k);
  if (joins(-1, 0)) ctx.fillRect(px, py + k, k, S - 2 * k);
  if (joins(1, 0)) ctx.fillRect(px + S - k, py + k, k, S - 2 * k);
  if (joins(0, -1)) ctx.fillRect(px + k, py, S - 2 * k, k);
  if (joins(0, 1)) ctx.fillRect(px + k, py + S - k, S - 2 * k, k);
  ctx.strokeStyle = P.SUPER_DARK;
  ctx.lineWidth = Math.max(1, S * 0.05);
  ctx.beginPath();
  ctx.moveTo(px + k, py + k);
  ctx.lineTo(px + S - k, py + S - k);
  ctx.moveTo(px + S - k, py + k);
  ctx.lineTo(px + k, py + S - k);
  ctx.stroke();
  if (rand3(seed, x, y, d * 1000 + 86) < 0.3) {
    ctx.fillStyle = P.RUST;
    ctx.fillRect(px + S * 0.4, py + S * 0.4, S * 0.2, S * 0.14);
  }
}

function drawWall(ctx: Ctx, plan: Plan, d: number, x: number, y: number, px: number, py: number, S: number, seed: number, hatch: boolean): void {
  const outer = touchesVoid(plan, d, x, y);
  ctx.fillStyle = outer ? P.WALL_DARK : P.WALL;
  ctx.fillRect(px, py, S, S);
  // Bevels where the bulkhead meets an open tile.
  const open = (dx: number, dy: number) => {
    const t = kind(plan, d, x + dx, y + dy);
    return t !== 'wall' && t !== 'void' && t !== 'hatch';
  };
  ctx.fillStyle = P.WALL_LIGHT;
  if (open(0, 1)) ctx.fillRect(px, py + S - S * 0.12, S, S * 0.12);
  if (open(1, 0)) ctx.fillRect(px + S - S * 0.12, py, S * 0.12, S);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  if (open(0, -1)) ctx.fillRect(px, py, S, S * 0.1);
  if (open(-1, 0)) ctx.fillRect(px, py, S * 0.1, S);
  if (outer && S >= 10) {
    ctx.fillStyle = P.RIVET;
    ctx.fillRect(px + S * 0.5 - 1, py + S * 0.5 - 1, 2, 2);
  }
  // A mismatched plate where something was replaced.
  if (!outer && rand3(seed, x, y, d * 1000 + 30) < 0.12) {
    ctx.fillStyle = 'rgba(110, 100, 80, 0.35)';
    ctx.fillRect(px + S * 0.15, py + S * 0.15, S * 0.7, S * 0.7);
  }
  // The bridge's windows: cold glass in its outer plating.
  const r = [[0, 1], [1, 0], [-1, 0], [0, -1]]
    .map(([dx, dy]) => plan.roomOf[index(plan, { deck: d, x: x + dx!, y: y + dy! })] ?? -1)
    .find((ri) => ri >= 0 && plan.rooms[ri]!.kind === 'bridge');
  if (outer && r !== undefined && !hatch) {
    ctx.fillStyle = '#1d3346';
    ctx.fillRect(px + S * 0.25, py + S * 0.25, S * 0.5, S * 0.5);
    ctx.fillStyle = 'rgba(160, 200, 230, 0.25)';
    ctx.fillRect(px + S * 0.28, py + S * 0.28, S * 0.15, S * 0.44);
  }
  if (hatch) {
    ctx.fillStyle = '#3e4246';
    ctx.fillRect(px + S * 0.1, py + S * 0.05, S * 0.8, S * 0.9);
    ctx.globalAlpha = 0.6;
    stripes(ctx, px + S * 0.1, py + S * 0.05, S * 0.8, S * 0.16, S);
    stripes(ctx, px + S * 0.1, py + S * 0.79, S * 0.8, S * 0.16, S);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#15171a';
    ctx.strokeRect(px + S * 0.1 + 0.5, py + S * 0.05 + 0.5, S * 0.8 - 1, S * 0.9 - 1);
  }
}

function drawDoor(ctx: Ctx, plan: Plan, d: number, x: number, y: number, px: number, py: number, S: number): void {
  const solid = (dx: number, dy: number) => kind(plan, d, x + dx, y + dy) === 'wall';
  const across = solid(-1, 0) && solid(1, 0); // a passage running north-south: jambs left and right
  ctx.fillStyle = P.WALL_LIGHT;
  const j = S * 0.16;
  if (across) {
    ctx.fillRect(px, py, j, S);
    ctx.fillRect(px + S - j, py, j, S);
  } else {
    ctx.fillRect(px, py, S, j);
    ctx.fillRect(px, py + S - j, S, j);
  }
  ctx.globalAlpha = 0.5;
  if (across) {
    stripes(ctx, px + j, py + S * 0.44, S - 2 * j, S * 0.12, S);
  } else {
    stripes(ctx, px + S * 0.44, py + j, S * 0.12, S - 2 * j, S);
  }
  ctx.globalAlpha = 1;
}

function drawLadder(ctx: Ctx, px: number, py: number, S: number): void {
  ctx.globalAlpha = 0.6;
  stripes(ctx, px + S * 0.04, py + S * 0.04, S * 0.92, S * 0.92, S);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#0e1012';
  ctx.fillRect(px + S * 0.16, py + S * 0.16, S * 0.68, S * 0.68);
  ctx.strokeStyle = '#8b8f8a';
  ctx.lineWidth = Math.max(1, S * 0.06);
  ctx.beginPath();
  ctx.moveTo(px + S * 0.3, py + S * 0.18);
  ctx.lineTo(px + S * 0.3, py + S * 0.82);
  ctx.moveTo(px + S * 0.7, py + S * 0.18);
  ctx.lineTo(px + S * 0.7, py + S * 0.82);
  for (let i = 0; i < 3; i++) {
    const ry = py + S * (0.3 + i * 0.2);
    ctx.moveTo(px + S * 0.3, ry);
    ctx.lineTo(px + S * 0.7, ry);
  }
  ctx.stroke();
}

function paintLabel(ctx: Ctx, text: string, cx: number, cy: number, maxW: number, S: number, wobble: number): void {
  let size = Math.min(24, Math.round(S * 0.62));
  ctx.font = `${size}px ${P.STENCIL}`;
  const label = text.toUpperCase();
  while (size > 7 && ctx.measureText(label).width > maxW) {
    size--;
    ctx.font = `${size}px ${P.STENCIL}`;
  }
  if (ctx.measureText(label).width > maxW) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((wobble - 0.5) * 0.06);
  ctx.fillStyle = P.PAINT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0);
  ctx.restore();
}
