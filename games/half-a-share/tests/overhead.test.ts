// What is overhead is drawn overhead (SPEC 12.1): the timber sets' caps and the soda straws hang over everyone beneath
// them, drawn only where the hireling sees, a little see-through where someone is beneath (solid when the drawing's
// number says so, or the page's ?overhead=, remembered); what lies on the floor is under whoever stands, and what flies
// is over them, whatever the ids.

import { describe, expect, it } from 'vitest';
import { DETAIL, KINDS } from '../src/content/deep.ts';
import { OVERHEAD } from '../src/content/light.ts';
import { makeStore } from '@html-games/core/platform';
import { type Body } from '../src/sim/body.ts';
import { addCreature } from '../src/sim/creatures.ts';
import { walkable } from '../src/sim/deep/level.ts';
import { fieldOf, seen, sightOf } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { drawBodies, inDrawOrder } from '../src/render/bodies.ts';
import { ART } from '../src/render/ground.ts';
import { bakeOverhead, layOverhead, overheadSolid, type Pixels } from '../src/render/overhead.ts';

function start(): GameState {
  const s = newGame({ seed: '42', creatures: false });
  s.party.stage = 'start';
  s.party.halt = 100000;
  return s;
}

/** Put a body on a tile, standing there since before this turn. */
function put(b: Body, x: number, y: number): void {
  Object.assign(b, { x, y, px: x, py: y, moved: -1, stride: 1 });
}

/** A walkable tile under a timber set's cap. */
function underCap(s: GameState): { x: number; y: number } {
  const l = s.level;
  for (let i = 0; i < l.kind.length; i++) if (l.detail[i]! & DETAIL.timber && walkable(l, i)) return { x: i % l.w, y: Math.floor(i / l.w) };
  throw new Error('no timber set');
}

/** A canvas as `drawBodies` uses one, that draws nothing. */
const blank = (width: number, height: number) => ({ canvas: { width, height }, fillStyle: '', fillRect() {} }) as unknown as CanvasRenderingContext2D;

/** The overhead's alpha in view at each pixel, with the hireling drawn (marking `under`) in a window round them. */
function laid(s: GameState, solid: number, seenAt: (x: number, y: number) => boolean = () => true) {
  const me = s.bodies[0]!;
  const v = { x0: (me.x - 4) * ART, y0: (me.y - 4) * ART, per: ART };
  const out: Pixels = { data: new Uint8ClampedArray(9 * ART * 9 * ART * 4), width: 9 * ART, height: 9 * ART };
  const under = new Uint8Array(out.width * out.height);
  drawBodies(blank(out.width, out.height), s, [me], v, 1, 0, [], [], true, under);
  layOverhead(bakeOverhead(s.level), out, v.x0, v.y0, seenAt, under, solid);
  return { out, under, alpha: (j: number) => out.data[j * 4 + 3]! };
}

describe('what is overhead', () => {
  it('each timber set has its cap overhead across the gallery, and each tile of soda straws its straws', () => {
    const s = start();
    const l = s.level;
    const o = bakeOverhead(l);
    const tilesWith = new Set<number>();
    for (const i of o.at) tilesWith.add(Math.floor(i / o.w / ART) * l.w + Math.floor((i % o.w) / ART));
    let timber = 0;
    let straws = 0;
    for (let i = 0; i < l.kind.length; i++) {
      if (l.detail[i]! & DETAIL.timber && KINDS[l.kind[i]!]!.walk) {
        timber++;
        expect(tilesWith.has(i)).toBe(true);
      }
      if (l.detail[i]! & DETAIL.straws) {
        straws++;
        expect(tilesWith.has(i)).toBe(true);
      }
    }
    expect(timber).toBeGreaterThan(0);
    expect(straws).toBeGreaterThan(0);
  });

  it('a cap is over the standing figure beneath it: OVERHEAD.solid there, wholly solid round it', () => {
    const s = start();
    const at = underCap(s);
    put(s.bodies[0]!, at.x, at.y);
    const { out, under, alpha } = laid(s, OVERHEAD.solid);
    const capOver = [...under.keys()].filter((j) => under[j] && alpha(j) > 0);
    const capBeside = [...under.keys()].filter((j) => !under[j] && alpha(j) > 0);
    expect(capOver.length).toBeGreaterThan(0);
    expect(capBeside.length).toBeGreaterThan(0);
    expect(OVERHEAD.solid).toBeGreaterThan(0.5);
    expect(OVERHEAD.solid).toBeLessThan(1);
    for (const j of capOver) expect(alpha(j)).toBe(Math.round(255 * OVERHEAD.solid));
    for (const j of capBeside) expect(alpha(j)).toBe(255);
    // Its colour is the cap's, there too: the figure doesn't cut it away.
    expect(out.data[capOver[0]! * 4]).toBeGreaterThan(0);
  });

  it('set to solid, the cap hides what is beneath it as it does the floor', () => {
    const s = start();
    const at = underCap(s);
    put(s.bodies[0]!, at.x, at.y);
    const { under, alpha } = laid(s, 1);
    const capOver = [...under.keys()].filter((j) => under[j] && alpha(j) > 0);
    expect(capOver.length).toBeGreaterThan(0);
    for (const j of capOver) expect(alpha(j)).toBe(255);
  });

  it('nothing overhead is drawn on a tile the hireling does not see', () => {
    const s = start();
    const at = underCap(s);
    put(s.bodies[0]!, at.x, at.y);
    // Every tile but the hireling's seen: nothing overhead on theirs.
    const { out, alpha } = laid(s, OVERHEAD.solid, (x, y) => x !== at.x || y !== at.y);
    for (let py = 4 * ART; py < 5 * ART; py++) for (let px = 4 * ART; px < 5 * ART; px++) expect(alpha(py * out.width + px)).toBe(0);
    // By the sim's own light and sight, over the whole level: overhead only where the hireling sees.
    const l = s.level;
    const field = fieldOf(s);
    const sight = sightOf(s, 0);
    const o = bakeOverhead(l);
    const all: Pixels = { data: new Uint8ClampedArray(o.w * o.h * 4), width: o.w, height: o.h };
    layOverhead(o, all, 0, 0, (x, y) => seen(field, sight, y * l.w + x), null, OVERHEAD.solid);
    let shown = 0;
    let hidden = 0;
    for (const i of o.at) {
      const tile = Math.floor(i / o.w / ART) * l.w + Math.floor((i % o.w) / ART);
      if (seen(field, sight, tile)) {
        shown++;
        expect(all.data[i * 4 + 3]).toBe(255);
      } else {
        hidden++;
        expect(all.data[i * 4 + 3]).toBe(0);
      }
    }
    expect(shown).toBeGreaterThan(0);
    expect(hidden).toBeGreaterThan(0);
  });

  it('the fallen are drawn under those standing, and moths on the wing over them, whatever the ids', () => {
    const s = start();
    const me = s.bodies[0]!;
    const moth = addCreature(s, 'moth', me.x, me.y);
    const tapper = addCreature(s, 'tapper', me.x, me.y);
    const fallenMoth = addCreature(s, 'moth', me.x, me.y);
    fallenMoth.down = true;
    tapper.dead = true;
    tapper.down = true;
    const [a, b] = [s.bodies[1]!, s.bodies[2]!];
    b.down = true;
    // Given with the flying first and the fallen last.
    const order = inDrawOrder([moth, me, a, b, tapper, fallenMoth], s).map((o) => o.id);
    expect(order).toEqual([b.id, tapper.id, fallenMoth.id, me.id, a.id, moth.id]);
    // Given the other way round.
    expect(inDrawOrder([fallenMoth, tapper, b, a, me, moth], s).map((o) => o.id)).toEqual([fallenMoth.id, tapper.id, b.id, a.id, me.id, moth.id]);
  });

  it("how solid it is over someone: the drawing's number, or the page's ?overhead= as a percent within 0 to 100, kept till cleared", () => {
    const kept = new Map<string, string>();
    const store = makeStore('half-a-share', () => ({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) }));
    expect(overheadSolid(null, store)).toBe(OVERHEAD.solid);
    expect(overheadSolid('100', store)).toBe(1);
    expect(kept.get('half-a-share/overhead')).toBe('100');
    // Kept for the next visit, with no parameter.
    expect(overheadSolid(null, store)).toBe(1);
    expect(overheadSolid('0', store)).toBe(0);
    expect(overheadSolid('60', store)).toBe(0.6);
    // Out of range is held to it; not a number changes nothing.
    expect(overheadSolid('250', store)).toBe(1);
    expect(overheadSolid('-5', store)).toBe(0);
    expect(overheadSolid('much', store)).toBe(0);
    // Cleared by ?overhead= with no value: the drawing's own number again.
    expect(overheadSolid('', store)).toBe(OVERHEAD.solid);
    expect(kept.has('half-a-share/overhead')).toBe(false);
    // Something else kept under the key is not believed.
    kept.set('half-a-share/overhead', '"thick"');
    expect(overheadSolid(null, store)).toBe(OVERHEAD.solid);
  });
});
