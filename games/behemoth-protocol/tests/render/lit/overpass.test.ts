import { describe, expect, it, vi } from 'vitest';
import { lightHeights } from '@html-games/light/webgl';
import { BIOME_IDS } from '../../../src/content/biomes';
import { LIGHT } from '../../../src/content/tuning';
import type { TimeOfDay } from '../../../src/config';
import { sunOf } from '../../../src/render/light/lights';
import type { LitPicture } from '../../../src/render/lit';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf } from '../../../src/render/lit/old';
import { ABUTMENT, FAMILY, ovPieces, overpassSheet, rise } from '../../../src/render/lit/terrain/overpass';
import { roadTile, wrecksFor } from '../../../src/render/lit/terrain/roads';
import { LOOKS, lookPalette } from '../../../src/render/looks';
import { offsetsOf, OV_WRECK, ovFrame, RAMP_ROWS, type OvOffsets, type OvRole, type OvSide } from '../../../src/render/views/overpassPieces';
import { frameName, TILE } from '../../../src/render/views/tileFrames';

/** A city's overpass as lit pictures (render/lit/terrain/overpass.ts): what is particular to them. */

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const O = HEIGHTS.overpass;
const S = HEIGHTS.sunkBridge;
const EVERY = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look })));
const ROLES: readonly OvRole[] = ['lo', 'mid', 'hi'];
const SIDES: readonly OvSide[] = ['w', 'e'];
const opaque = (p: LitPicture, i: number) => p.rgba[i * 4 + 3]! > 0;
const each = (f: (x: number, y: number, i: number) => void) => {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) f(x, y, y * TILE + x);
};
/** How far row `y` is in from a column's outer side (0 the edge pixel). */
const fromOuter = (role: OvRole, y: number) => (role === 'lo' ? TILE - 1 - y : y);
/** Whether pixel x of a deck's end on `side` is over its abutment. */
const onAbutment = (side: OvSide, x: number) => (side === 'w' ? x < ABUTMENT : x >= TILE - ABUTMENT);
/** A row of a carriageway's or the median's road clear of every wall, parapet, and the median's strip. */
const ROAD_ROW: Record<OvRole, number> = { lo: 3, mid: 3, hi: 12 };

/** Every frame a tile can lay from the overpass sheet (render/views/overpassPieces.ts `ovLay`). */
function names(): string[] {
  const out: string[] = [];
  for (const role of ROLES) {
    for (const s of ['0', '1', 'd0', 'd1', 'd2', 'd3']) out.push(ovFrame.deck(role, s));
    for (const side of SIDES) {
      for (const k of offsetsOf(role).filter((o) => !o.includes('+'))) for (const s of ['i', 'd0', 'd1']) out.push(ovFrame.end(role, side, k, s));
      for (let p = 0; p < RAMP_ROWS; p++) {
        for (const k of offsetsOf(role)) for (const s of ['i', 'd'] as const) out.push(ovFrame.ramp(role, side, p, k, s));
        for (const s of ['x', 'f'] as const) for (const foot of p > 0 ? [false, true] : [false]) for (const deck of p === RAMP_ROWS - 1 ? [true] : [false, true]) out.push(ovFrame.rubble(role, side, p, s, foot, deck));
      }
      for (let v = 0; v < 4; v++) out.push(ovFrame.fall(role, side, frameName.dryWreck(OV_WRECK, v)));
    }
  }
  return out.sort();
}
const SPRING_LOOK = LOOKS.temperate[0]!;
const SPRING = ovPieces('temperate', SPRING_LOOK);
const piece = (name: string) => SPRING.get(name)!;
const level = (role: OvRole): OvOffsets => (role === 'lo' ? 'x0' : role === 'hi' ? '0x' : '00');

describe('an overpass as lit pictures', () => {
  it('has every piece a tile can lay, on its look’s own sheet, in every biome and look, under names no other sheet’s pieces are routed by', () => {
    for (const { biome, look } of EVERY) {
      const sheets = FAMILY.own!(biome, look);
      expect(sheets.map((s) => [s.key, s.edges])).toEqual([[`lit_overpass_${biome}_${look.id}`, 'repeat']]);
      expect(overpassSheet(`${biome}_${look.id}`)).toBe(`lit_overpass_${biome}_${look.id}`);
      expect([...sheets[0]!.frames.keys()].sort(), `${biome} ${look.id}`).toEqual(names());
      for (const [name, pic] of sheets[0]!.frames) {
        expect([pic.w, pic.h], name).toEqual([TILE, TILE]);
        for (const routed of ['cut.', 'dry_', 'bend.', 'c.', 'boulder']) expect(name.startsWith(routed), name).toBe(false);
      }
    }
    expect(FAMILY.sheets).toBeUndefined();
    expect(FAMILY.pending).toEqual([]);
  });

  it('stands the deck a storey over the street: its top 10 to 12 over it, about 8 of open air under it, its parapet 1 to 2 over its road, plainly lower than a midrise', () => {
    expect(O.top).toBeGreaterThanOrEqual(10);
    expect(O.top).toBeLessThanOrEqual(12);
    expect(O.under).toBeGreaterThanOrEqual(7.5);
    expect(O.under).toBeLessThanOrEqual(8.5);
    expect(O.parapet).toBeGreaterThanOrEqual(1);
    expect(O.parapet).toBeLessThanOrEqual(2);
    expect(O.top + O.pier).toBeLessThan(HEIGHTS.skyline.midrise.roof / 2);
    for (const role of ROLES) {
      for (const s of ['0', '1', 'd0', 'd1', 'd2', 'd3']) {
        const p = piece(ovFrame.deck(role, s));
        each((x, y, i) => {
          if (!opaque(p, i)) return;
          // Open air under every pixel of it, down to the street.
          expect(p.under![i], `${role} ${s} ${x},${y}`).toBe(O.under);
          expect(p.height[i]).toBeGreaterThanOrEqual(O.top - 0.6 - 1e-4);
          expect(p.height[i]).toBeLessThanOrEqual(O.top + O.parapet + 1e-4);
        });
        if (role === 'mid') continue;
        for (let x = 0; x < TILE; x++) {
          const y0 = role === 'lo' ? TILE - 1 : 0;
          expect(p.height[y0 * TILE + x], `${role} ${s} parapet at ${x}`).toBeCloseTo(O.top + O.parapet, 5);
        }
      }
    }
  });

  it("carries the city's own crossing road over the deck, its colours the roads' own picture pixel for pixel", () => {
    for (const { biome, look } of EVERY) {
      const pal = lookPalette(biome, look);
      const pieces = ovPieces(biome, look);
      for (const v of [0, 1]) {
        const road = roadTile('cross', 15, v, pal);
        for (const role of ['lo', 'hi'] as const) {
          const p = pieces.get(ovFrame.deck(role, `${v}`))!;
          each((x, y, i) => {
            if (fromOuter(role, y) < 2) return;
            expect([0, 1, 2].map((c) => p.rgba[i * 4 + c]), `${biome} ${look.id} ${role} ${v} ${x},${y}`).toEqual([0, 1, 2].map((c) => road.rgba[i * 4 + c]));
          });
        }
      }
    }
  });

  it("stands each deck's end on its abutment, solid to the ground over the curb's strip, open air past it, a pier cap at each outer corner over the parapet and the ramp's wall", () => {
    for (const role of ROLES) {
      for (const side of SIDES) {
        for (const k of offsetsOf(role).filter((o) => !o.includes('+'))) {
          for (const s of ['i', 'd0', 'd1']) {
            const p = piece(ovFrame.end(role, side, k, s));
            each((x, y, i) => {
              if (onAbutment(side, x)) {
                expect(opaque(p, i), `${role} ${side} ${k} ${s} ${x},${y}`).toBe(true);
                expect(p.under![i], `${role} ${side} ${k} ${s} ${x},${y}`).toBe(0);
                // Its top the deck's, or a low wall's face where the neighbour's ramp beside it is lower: well over the clearance either way.
                expect(p.height[i]).toBeGreaterThan(O.under);
              } else if (opaque(p, i)) expect(p.under![i]).toBe(O.under);
            });
            if (role === 'mid') continue;
            for (let x = 0; x < TILE; x++) if (onAbutment(side, x)) expect(p.height[(role === 'lo' ? TILE - 1 : 0) * TILE + x]).toBeCloseTo(O.top + O.pier, 5);
          }
        }
      }
    }
  });

  it('raises each ramp from the street’s road at its foot to the deck’s at its top, smooth to the pixel, with no step at the foot, between its rows, or at the deck', () => {
    for (const role of ROLES) {
      for (const side of SIDES) {
        // Along the road's row from the foot's outer edge to the deck's: the ramp's three tiles, then the deck's end.
        const run: number[] = [];
        for (let p = 0; p < RAMP_ROWS; p++) {
          const pic = piece(ovFrame.ramp(role, side, p, level(role), 'i'));
          const y = ROAD_ROW[role];
          const row = Array.from({ length: TILE }, (_, x) => pic.height[y * TILE + x]!);
          run.push(...(side === 'w' ? row : row.reverse()));
        }
        const end = piece(ovFrame.end(role, side, level(role), 'i'));
        const deckRow = Array.from({ length: TILE }, (_, x) => end.height[ROAD_ROW[role] * TILE + x]!);
        run.push(...(side === 'w' ? deckRow : deckRow.reverse()));
        expect(run[0], `${role} ${side} at the foot`).toBeLessThanOrEqual(HEIGHTS.road.surface + 0.05);
        for (let i = 1; i < run.length; i++) {
          expect(run[i]! - run[i - 1]!, `${role} ${side} at ${i}`).toBeGreaterThanOrEqual(-1e-6);
          expect(run[i]! - run[i - 1]!, `${role} ${side} at ${i}`).toBeLessThan(0.4);
        }
        expect(run.at(-1)).toBe(O.top);
      }
    }
    // The road beyond the foot is the street's own (its surface over its apron), and the ramp's foot meets it there.
    expect(rise(0)).toBe(O.foot);
    expect(O.foot).toBe(HEIGHTS.road.surface);
  });

  it("walls the ramps along the overpass's outer side, the face wider as the ramp is higher and the coping a parapet over the road that dies into the street at the foot; solid, with nothing see-through", () => {
    for (const role of ['lo', 'hi'] as const) {
      for (const side of SIDES) {
        const widths: number[] = [];
        for (let p = 0; p < RAMP_ROWS; p++) {
          for (const s of ['i', 'd'] as const) {
            const pic = piece(ovFrame.ramp(role, side, p, level(role), s));
            each((x, y, i) => {
              expect(opaque(pic, i), `${role} ${side} ${p} ${s} ${x},${y}`).toBe(true);
              expect(pic.under).toBeUndefined();
            });
          }
          const pic = piece(ovFrame.ramp(role, side, p, level(role), 'i'));
          // The face: from the outer edge, the pixels lower than the road beside them.
          const x = side === 'w' ? 8 : 7;
          const road = pic.height[ROAD_ROW[role] * TILE + x]!;
          let w = 0;
          while (w < TILE && pic.height[(role === 'lo' ? TILE - 1 - w : w) * TILE + x]! < road - 0.01) w++;
          widths.push(w);
          // Its coping over the road beyond the face.
          if (p > 0) expect(pic.height[(role === 'lo' ? TILE - 1 - w : w) * TILE + x]! - road).toBeGreaterThan(1);
        }
        expect(widths[0]!).toBeLessThan(widths[2]!);
        expect(widths[2]!).toBeGreaterThanOrEqual(3);
        // At the very foot the coping is flush with the road.
        const foot = piece(ovFrame.ramp(role, side, 0, level(role), 'i'));
        const fx = side === 'w' ? 0 : TILE - 1;
        expect(foot.height[(role === 'lo' ? TILE - 1 : 0) * TILE + fx]!).toBeLessThan(0.3);
      }
    }
  });

  it("walls a column's ramp along an inner edge where its road stands over its neighbour's (their decks a row apart), and not where they are level", () => {
    for (const side of SIDES) {
      const levelPic = piece(ovFrame.ramp('lo', side, 1, 'x0', 'i'));
      const higher = piece(ovFrame.ramp('lo', side, 1, 'x-', 'i'));
      const lower = piece(ovFrame.ramp('lo', side, 1, 'x+', 'i'));
      // The inner edge of the low column is its top row; the neighbour a row behind is lower, so this one's edge stands a wall's coping over its road.
      const x = 8;
      const road = levelPic.height[3 * TILE + x]!;
      expect(levelPic.height[0 * TILE + x]).toBeCloseTo(road, 5);
      expect(lower.height[0 * TILE + x]).toBeCloseTo(road, 5);
      expect(Math.max(...[0, 1, 2].map((y) => higher.height[y * TILE + x]!))).toBeGreaterThan(road + 0.5);
      expect(higher.height[0 * TILE + x]).toBeLessThan(road);
    }
  });

  it('lets nothing be seen through but a damaged deck’s holes, never at its parapet or abutment; a ramp knocked down a heap of rubble, banked toward what stands beside it', () => {
    for (const [name, pic] of SPRING) {
      const [, kind] = name.split('.');
      let holes = 0;
      each((x, y, i) => {
        if (opaque(pic, i)) return;
        holes++;
        expect(['deck', 'end', 'fall'], `${name} ${x},${y}`).toContain(kind);
        if (kind === 'fall') return;
        expect(name, `${name} ${x},${y}`).toMatch(/\.d\d$/);
        const role = name.split('.')[2] as OvRole;
        if (role !== 'mid') expect(fromOuter(role, y)).toBeGreaterThan(2);
        if (kind === 'end') expect(onAbutment(name.split('.')[3] as OvSide, x)).toBe(false);
      });
      if (/^ov\.(deck|end)\..*\.d\d$/.test(name)) expect(holes, name).toBeGreaterThan(4);
    }
    for (const role of ROLES) {
      for (const side of SIDES) {
        // Banked up to most of the standing neighbour's height at that edge, low in its middle.
        const banked = piece(ovFrame.rubble(role, side, 1, 'x', true, true));
        const bare = piece(ovFrame.rubble(role, side, 1, 'x', false, false));
        const [footX, deckX] = side === 'w' ? [0, TILE - 1] : [TILE - 1, 0];
        const at = (p: LitPicture, x: number) => p.height[7 * TILE + x]!;
        expect(at(banked, deckX)).toBeGreaterThan(rise(2 * TILE) * 0.6);
        expect(at(banked, footX)).toBeGreaterThan(rise(TILE) * 0.6);
        expect(at(bare, deckX)).toBeLessThan(rise(2 * TILE) * 0.6);
        const crushed = piece(ovFrame.rubble(role, side, 1, 'f', false, false));
        each((_x, _y, i) => expect(crushed.height[i]).toBeLessThan(1.2));
      }
    }
  });

  it('lays a fallen span’s end low and solid between the curbs, its panels where the wreck on dry ground has them and none past the curb, the abutment standing to the deck with its broken edge', () => {
    for (const { biome, look } of EVERY) {
      const wrecks = wrecksFor(biome, look);
      const pieces = ovPieces(biome, look);
      for (const role of ROLES) {
        for (const side of SIDES) {
          for (let v = 0; v < 4; v++) {
            const dry = frameName.dryWreck(OV_WRECK, v);
            const src = wrecks.get(dry)!;
            const p = pieces.get(ovFrame.fall(role, side, dry))!;
            expect(p.under).toBeUndefined();
            each((x, y, i) => {
              if (onAbutment(side, x)) {
                expect(opaque(p, i), `${biome} ${role} ${side} ${v} ${x},${y}`).toBe(true);
                expect(p.height[i]).toBeGreaterThanOrEqual(O.top - O.broken);
                return;
              }
              expect(opaque(p, i)).toBe(opaque(src, i));
              if (!opaque(p, i)) return;
              expect(p.height[i]).toBe(src.height[i]);
              expect(p.height[i]).toBeLessThanOrEqual(S.slabHigh + 1e-4);
            });
          }
        }
      }
    }
  });

  it("keeps the road beside the parapet lit by a low sun, a sun at noon, and the moon: no dark kerb line along it (the coping's inner pixel flush with the road, only its outer one standing)", () => {
    // Three columns of deck (low, median, high), five tiles across, over a street 1.6 px up, with a margin of street round it.
    const M = 24;
    const [w, h] = [5 * TILE + 2 * M, 3 * TILE + 2 * M];
    const n = w * h;
    const [data, fine, under, below] = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
    const lv = (z: number) => (z / LIGHT.top) * 255;
    const street = O.street;
    for (let i = 0; i < n; i++) {
      data[i] = Math.floor(lv(street));
      under[i] = below[i] = data[i]!;
    }
    ROLES.forEach((role, c) => {
      const p = piece(ovFrame.deck(role, '0'));
      for (let tx = 0; tx < 5; tx++) {
        each((x, y, i) => {
          const k = (M + (2 - c) * TILE + y) * w + M + tx * TILE + x;
          const z = lv(street + p.height[i]!);
          data[k] = Math.floor(z);
          fine[k] = Math.floor((z - data[k]!) * 256);
          under[k] = Math.round(lv(street + p.under![i]!));
          below[k] = Math.floor(lv(street));
        });
      }
    });
    const light = (time: TimeOfDay) => {
      const sky = { area: { x: 0, y: 0, w, h }, top: LIGHT.top, margin: 0, sun: sunOf(time), lights: [], casters: LIGHT.casters, least: time === 'night' ? LIGHT.nightLeast : LIGHT.least, steps: LIGHT.steps, shadow: LIGHT.shadow };
      const l = lightHeights({ w, h, data, fine, under, below }, sky, 'soft');
      return (x: number, y: number) => (l[(y * w + x) * 4]! + l[(y * w + x) * 4 + 1]! + l[(y * w + x) * 4 + 2]!) / 3;
    };
    for (const time of ['morning', 'afternoon', 'noon', 'night'] as TimeOfDay[]) {
      const at = light(time);
      for (let x = M + TILE; x < M + 4 * TILE; x++) {
        // The high column (the top tile): its parapet at rows 0 and 1, the road from row 2; the low column's parapet at its bottom.
        const top = M;
        const bottom = M + 3 * TILE - 1;
        expect(at(x, top + 2), `${time} beside the high parapet at ${x}`).toBeGreaterThanOrEqual(at(x, top + 6) - 3);
        expect(at(x, bottom - 2), `${time} beside the low parapet at ${x}`).toBeGreaterThanOrEqual(at(x, bottom - 6) - 3);
      }
    }
  }, 30_000);

  it('takes each look’s own tones: its rubble and fallen panels the biome’s, its walls the look’s dressed stone and concrete', () => {
    const firsts = BIOME_IDS.map((biome) => ovPieces(biome, LOOKS[biome][0]!));
    // (What is built, the road, the concrete, and the dressed stone, is the look's palette, as alike between two biomes as theirs is:
    // temperate's and industrial's are the same. The embankment's rubble is the biome's; the fallen panels at least as unlike as the roads' own.)
    const name = ovFrame.rubble('mid', 'w', 1, 'x', true, true);
    expect(new Set(firsts.map((p) => hashOf('', p.get(name)!.rgba))).size, name).toBe(BIOME_IDS.length);
    const slab = frameName.dryWreck(OV_WRECK, 0);
    const fallen = new Set(firsts.map((p) => hashOf('', p.get(ovFrame.fall('lo', 'e', slab))!.rgba))).size;
    expect(fallen).toBeGreaterThanOrEqual(new Set(BIOME_IDS.map((biome) => hashOf('', wrecksFor(biome, LOOKS[biome][0]!).get(slab)!.rgba))).size);
    // The ramp's wall is the look's dressed stone and its coping the look's pale concrete.
    for (const { biome, look } of EVERY) {
      const pal = lookPalette(biome, look);
      const p = ovPieces(biome, look).get(ovFrame.ramp('lo', 'w', 2, 'x0', 'i'))!;
      const hex = new Set(Array.from({ length: TILE * TILE }, (_, i) => `#${[0, 1, 2].map((c) => p.rgba[i * 4 + c]!.toString(16).padStart(2, '0')).join('')}`));
      for (const c of [pal.stone, pal.stoneDark, pal.concreteHi]) expect(hex.has(c), `${biome} ${look.id} ${c}`).toBe(true);
    }
  });

  it('makes the same bytes twice', async () => {
    const pins = (m: ReadonlyMap<string, LitPicture>) => [...m].map(([name, p]) => `${name} ${hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under)}`);
    const first = EVERY.map(({ biome, look }) => pins(ovPieces(biome, look)));
    vi.resetModules();
    const again = await import('../../../src/render/lit/terrain/overpass');
    expect(EVERY.map(({ biome, look }) => pins(again.ovPieces(biome, look)))).toEqual(first);
  }, 30_000);
});
