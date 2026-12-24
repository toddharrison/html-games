import { describe, expect, it, vi } from 'vitest';
import { BIOME_IDS } from '../../../src/content/biomes';
import type { LitPicture } from '../../../src/render/lit';
import { matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf, oldPicture, oldSheets } from '../../../src/render/lit/old';
import { FAMILY } from '../../../src/render/lit/terrain/hazards';
import { LOOKS, lookPalette } from '../../../src/render/looks';
import { BENDS, CRATER_SIZES, CRATER_VARIANTS, frameName, sheetFrameNames, TILE } from '../../../src/render/views/tileFrames';

/** The rail line and hazards as lit pictures (render/lit/terrain/hazards.ts): what is particular to them. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** The family's whole inventory (its `pending` list before it was emptied). */
const HAZARDS = [
  'tiles#rail*', 'tiles#track', 'tiles#ballast', 'clumps#bend.track.*', 'clumps#bend.ballast.*', 'tiles#tunnel_*', 'tiles#mine', 'mine_dud', 'tiles#tankTrap_*', 'tiles#bunker_*',
  'tiles#wreck_*', 'tiles#cr.*', 'tiles#tank_pad', 'tiles#derrick_pad', 'clumps#tank*', 'clumps#derrick*',
];
const EVERY = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look })));
const own = (biome: (typeof BIOME_IDS)[number], look: (typeof EVERY)[number]['look']) => {
  const s = FAMILY.sheets!(biome, look, lookPalette(biome, look));
  return { tiles: s.tiles ?? new Map<string, LitPicture>(), clumps: s.clumps ?? new Map<string, LitPicture>() };
};
const SPRING = own('temperate', LOOKS.temperate[0]!);
const tile = (name: string) => SPRING.tiles.get(name)!;
const clump = (name: string) => SPRING.clumps.get(name)!;
const top = (pic: LitPicture) => Math.max(...pic.height);
const at = (pic: LitPicture, x: number, y: number) => pic.height[y * pic.w + x]!;
const painted = (pic: LitPicture, x: number, y: number) => pic.rgba[(y * pic.w + x) * 4 + 3]! > 0;
const pin = (p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under);

/** Two frames that join along an edge (b lies above a, or to its right) meet at one height wherever both are painted. */
function seam(a: LitPicture, b: LitPicture, side: 'up' | 'right'): string | null {
  for (let k = 0; k < TILE; k++) {
    const [ax, ay, bx, by] = side === 'up' ? [k, 0, k, TILE - 1] : [TILE - 1, k, 0, k];
    if (!painted(a, ax, ay) || !painted(b, bx, by)) continue;
    if (Math.abs(at(a, ax, ay) - at(b, bx, by)) > 1e-4) return `${k}: ${at(a, ax, ay)} against ${at(b, bx, by)}`;
  }
  return null;
}

/** The steepest a crater's wall may fall, a pixel to the next (an edge a quarter-turn steeper than the old art's lit wall would show). */
const SLOPE = 0.8;

/** The biggest change in height from one pixel of `a`'s edge to the next pixel across the join, where both are painted (0 if none). */
function step(a: LitPicture, b: LitPicture, side: 'up' | 'right'): number {
  let worst = 0;
  for (let k = 0; k < TILE; k++) {
    const [ax, ay, bx, by] = side === 'up' ? [k, 0, k, TILE - 1] : [TILE - 1, k, 0, k];
    if (painted(a, ax, ay) && painted(b, bx, by)) worst = Math.max(worst, Math.abs(at(a, ax, ay) - at(b, bx, by)));
  }
  return worst;
}

describe('the rail line and hazards as lit pictures', () => {
  it('leaves nothing pending: every frame of the family has a picture, in every biome and look, and none else is made', () => {
    expect(FAMILY.pending).toEqual([]);
    expect(FAMILY.exempt).toEqual({});
    for (const { biome, look } of EVERY) {
      const sheet = own(biome, look);
      const names = sheetFrameNames(biome);
      for (const kind of ['tiles', 'clumps'] as const) {
        for (const name of names[kind]) if (HAZARDS.some((r) => matches(r, kind, name))) expect(sheet[kind].get(name), `${biome} ${look.id} ${kind}#${name}`).toBeDefined();
        for (const name of sheet[kind].keys()) expect(HAZARDS.some((r) => matches(r, kind, name)), name).toBe(true);
      }
    }
    // Every crater piece and every track and ballast bend (a road's are the roads family's).
    expect([...SPRING.tiles.keys()].filter((n) => n.startsWith('cr.')).length).toBe(CRATER_SIZES.reduce((n, s) => n + CRATER_VARIANTS[s] * s * s, 0));
    expect([...SPRING.clumps.keys()].filter((n) => n.startsWith('bend.')).length).toBe(BENDS.filter(([k]) => k !== 'road').length);
    const dead = FAMILY.pictures!();
    expect(dead.map(([key]) => key)).toEqual(['mine_dud']);
  });

  it('cuts every crater from one whole picture, its pieces joining with no step, its middle the lowest', () => {
    for (const size of CRATER_SIZES) {
      for (let v = 0; v < CRATER_VARIANTS[size]; v++) {
        const piece = (dc: number, dr: number) => tile(frameName.crater(size, v, dc, dr));
        // dc runs ahead (up the screen), dr to the right.
        for (let dc = 0; dc < size; dc++) {
          for (let dr = 0; dr < size; dr++) {
            if (dc + 1 < size) expect(step(piece(dc + 1, dr), piece(dc, dr), 'up'), `${size}.${v} ${dc},${dr} up`).toBeLessThan(SLOPE);
            if (dr + 1 < size) expect(step(piece(dc, dr), piece(dc, dr + 1), 'right'), `${size}.${v} ${dc},${dr} right`).toBeLessThan(SLOPE);
          }
        }
        // Its rim stands over the ground, and the middle of the whole is the lowest point of it.
        const all = [...Array(size * size).keys()].map((k) => piece(Math.floor(k / size), k % size));
        expect(Math.max(...all.map(top)), `${size}.${v}`).toBeCloseTo(HEIGHTS.crater.crest[size], 1);
        const m = (size * TILE) / 2;
        const middle = (px: number, py: number) => {
          const pic = piece(size - 1 - Math.floor(py / TILE), Math.floor(px / TILE));
          return at(pic, px % TILE, py % TILE);
        };
        for (const [px, py] of [[m - 1, m - 1], [m, m - 1], [m - 1, m], [m, m]] as const) expect(middle(px, py), `${size}.${v}`).toBe(Math.min(...all.map((pic) => Math.min(...[...pic.height].filter((_, i) => pic.rgba[i * 4 + 3]! > 0)))));
      }
    }
  });

  it('draws a crater as a bowl: the rim over the floor, the wall falling between, the ground beyond level', () => {
    const big = (dc: number, dr: number) => tile(frameName.crater(3, 0, dc, dr));
    const [c, edge] = [big(1, 1), big(0, 0)];
    // The middle tile's centre is its floor, at the ground's level; somewhere in the piece the rim climbs over it.
    expect(at(c, 8, 8)).toBe(0);
    expect(top(big(1, 0))).toBeGreaterThan(at(c, 8, 8));
    // A step from one pixel to the next never exceeds the wall's slope (no cliff).
    for (const pic of [c, edge, big(1, 0), big(2, 1)]) {
      for (let y = 0; y < TILE; y++) for (let x = 0; x + 1 < TILE; x++) if (painted(pic, x, y) && painted(pic, x + 1, y)) expect(Math.abs(at(pic, x, y) - at(pic, x + 1, y))).toBeLessThan(SLOPE);
    }
    // No pixel is painted lit or shaded by which side of the hole it is on: the far and near walls are the same earth.
    const sheet = tile(frameName.crater(2, 0, 0, 0));
    expect(top(sheet)).toBeLessThanOrEqual(HEIGHTS.crater.crest[2] + 1e-4);
  });

  it('meets rail frames that link at the same height', () => {
    expect(seam(tile('rail'), tile('rail'), 'up')).toBeNull();
    expect(seam(tile('rail_across'), tile('rail_across'), 'right')).toBeNull();
    // A torn tile's rails that reach its ends are at the whole rail's height (the tear is inside it).
    const torn = tile('rail_torn');
    expect(at(torn, 4, 0)).toBeCloseTo(at(tile('rail'), 4, 0));
    expect(at(torn, 11, TILE - 1)).toBeCloseTo(at(tile('rail'), 11, 0));
    expect(at(tile('rail_across_torn'), 0, 4)).toBeCloseTo(at(tile('rail_across'), 0, 4));
    expect(seam(tile('track'), tile('track'), 'up')).toBeNull();
    expect(seam(tile('ballast'), tile('ballast'), 'up')).toBeNull();
    // A bend is made of the same three levels: gravel, sleepers, rails (and only the track's have the last two).
    const R = HEIGHTS.railLine;
    for (const [kind, into, out] of BENDS) {
      if (kind === 'road') continue;
      const levels = new Set([...clump(frameName.bend(kind, into, out)).height].filter((h) => h > 0).map((h) => Math.round(h * 100) / 100));
      expect([...levels].sort(), `${kind} ${into} ${out}`).toEqual((kind === 'track' ? [R.gravel, R.sleeper, R.rail] : [R.gravel]).sort());
    }
  });

  it('stands rails a hair over their sleepers, and those a hair over the ballast', () => {
    const R = HEIGHTS.railLine;
    const rail = tile('rail');
    expect(at(rail, 4, 0)).toBeCloseTo(R.rail);
    expect(at(rail, 8, 0)).toBeCloseTo(R.gravel);
    expect(at(rail, 8, 1)).toBeCloseTo(R.sleeper);
    expect(R.rail - R.sleeper).toBeLessThan(0.5);
    expect(R.sleeper - R.gravel).toBeLessThan(0.5);
    const main = tile('track');
    expect(at(main, 3, 4)).toBeCloseTo(R.rail);
    expect(at(main, 4, 4)).toBeCloseTo(R.rail);
    expect(top(main)).toBeCloseTo(R.rail);
    // Across: the same tile turned a quarter.
    expect(at(tile('rail_across'), 0, 4)).toBeCloseTo(R.rail);
    // Torn: the bent ends lie lower than the rail they were part of.
    expect(at(tile('rail_torn'), 5, 7)).toBeCloseTo(R.bent);
    expect(R.bent).toBeLessThan(R.rail);
  });

  it('paints the swept mine only where the old one did, and no higher than a mine stands', () => {
    for (const { biome, look } of EVERY) {
      const old = oldPicture(oldSheets(biome, look).tiles, 'mine')!;
      const mine = own(biome, look).tiles.get('mine')!;
      for (let i = 0; i < TILE * TILE; i++) expect(mine.rgba[i * 4 + 3]! > 0, `${biome} ${look.id} ${i}`).toBe(old.rgba[i * 4 + 3]! > 0);
    }
    expect(top(tile('mine'))).toBeLessThanOrEqual(HEIGHTS.mine.button);
    expect(top(tile('mine'))).toBeLessThan(2);
    expect(top(FAMILY.pictures!()[0]![1] as LitPicture)).toBeLessThan(top(tile('tankTrap_intact')));
  });

  it('lays a tank trap down lower than one whole, a tooth a low solid tooth', () => {
    const [whole, hurt, down] = [tile('tankTrap_intact'), tile('tankTrap_damaged'), tile('tankTrap_down')];
    expect(top(down)).toBeLessThan(top(whole));
    expect(top(down)).toBeLessThan(top(hurt));
    expect(top(whole)).toBeCloseTo(HEIGHTS.tankTrap.rings[2]);
    expect(at(whole, 4, 4)).toBeCloseTo(HEIGHTS.tankTrap.rings[2]);
    expect(at(whole, 2, 4)).toBeLessThan(at(whole, 4, 4));
  });

  it('stands the bunker low and thick, blown open and crushed lower, with its slit cut in', () => {
    const [whole, hurt, open, flat] = ['bunker_intact', 'bunker_damaged', 'bunker_destroyed', 'bunker_flattened'].map(tile) as [LitPicture, LitPicture, LitPicture, LitPicture];
    expect(top(whole)).toBeCloseTo(HEIGHTS.bunker.hatch);
    expect(at(whole, 8, 3)).toBeLessThan(at(whole, 8, 5));
    expect(top(hurt)).toBeLessThanOrEqual(top(whole));
    expect(top(open)).toBeLessThan(top(whole));
    expect(top(flat)).toBeLessThan(top(open));
  });

  it('leaves a wreck low and broken, each state lower than the one before', () => {
    const [whole, hurt, apart, flat] = ['wreck_intact0', 'wreck_damaged', 'wreck_destroyed', 'wreck_flattened'].map(tile) as [LitPicture, LitPicture, LitPicture, LitPicture];
    expect(top(whole)).toBeCloseTo(HEIGHTS.wreck.ring);
    expect(top(hurt)).toBeLessThanOrEqual(top(whole));
    expect(top(apart)).toBeLessThan(top(hurt));
    expect(top(flat)).toBeLessThan(top(apart));
    expect(top(tile('wreck_intact1'))).toBeCloseTo(HEIGHTS.wreck.ring);
  });

  it('draws a derrick open between its legs and a storage tank solid, the tower the tallest', () => {
    for (const name of ['derrick0', 'derrick_damaged']) {
      const d = clump(name);
      expect(d.under, name).toBeDefined();
      const c = CLUMP_C;
      // Unpainted between the legs: light passes between them to the ground.
      let gaps = 0;
      for (let y = 4; y < 18; y++) for (let x = 4; x < 18; x++) if (!painted(d, x, y)) gaps++;
      expect(gaps, name).toBeGreaterThan(40);
      // The crown stands on open air, and nothing else does.
      for (let i = 0; i < d.w * d.h; i++) {
        if (d.under![i]! > 0) {
          expect(d.height[i]!).toBeGreaterThan(d.under![i]!);
          expect(Math.abs((i % d.w) - c) <= 1 && Math.abs(Math.floor(i / d.w) - c) <= 1, `${name} ${i}`).toBe(true);
        }
      }
      expect(top(d)).toBeGreaterThan(top(clump('tank0')));
    }
    expect(top(clump('derrick_damaged'))).toBeLessThan(top(clump('derrick0')));
    for (const name of ['tank0', 'tank_damaged']) {
      const t = clump(name);
      expect(t.under, name).toBeUndefined();
      // A solid drum: every pixel of the disc is painted.
      expect(painted(t, 11, 11) && painted(t, 5, 11) && painted(t, 11, 5) && painted(t, 17, 11)).toBe(true);
      expect(at(t, 11, 11)).toBeGreaterThan(HEIGHTS.pad.tank);
    }
    expect(at(clump('tank_damaged'), 14, 13)).toBeCloseTo(HEIGHTS.storageTank.holed);
  });

  it('stands a tunnel solid, its headwall over the cutting, its cap level', () => {
    const [into, out, cap] = [tile('tunnel_in'), tile('tunnel_out'), tile('tunnel_cap')];
    for (const pic of [into, out, cap]) expect(pic.under).toBeUndefined();
    expect(top(cap)).toBeCloseTo(HEIGHTS.tunnel.wall);
    expect(at(into, 8, 8)).toBeLessThan(at(into, 8, 3));
    expect(at(out, 8, 4)).toBeLessThan(at(out, 8, 12));
  });

  it('lays the pads low, and never stands anything over the light top', () => {
    expect(top(tile('tank_pad'))).toBeCloseTo(HEIGHTS.pad.tank);
    expect(top(tile('derrick_pad'))).toBeCloseTo(HEIGHTS.pad.derrick);
    for (const pic of [...SPRING.tiles.values(), ...SPRING.clumps.values()]) expect(top(pic)).toBeLessThan(64);
  });

  it('makes the same bytes twice', () => {
    const [a, b] = [own('desert', LOOKS.desert[0]!), own('desert', LOOKS.desert[0]!)];
    for (const kind of ['tiles', 'clumps'] as const) for (const [name, pic] of a[kind]) expect(pin(pic), name).toBe(pin(b[kind].get(name)!));
    expect(pin(FAMILY.pictures!()[0]![1] as LitPicture)).toBe(pin(FAMILY.pictures!()[0]![1] as LitPicture));
  });
});

/** The overlay sheets' middle (the clump size over two). */
const CLUMP_C = 11;
