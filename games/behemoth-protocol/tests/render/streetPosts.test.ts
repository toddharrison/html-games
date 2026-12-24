import { describe, expect, it, vi } from 'vitest';
import { RESOLUTION } from '../../src/config';
import { BIOME_IDS } from '../../src/content/biomes';
import type { MaterialId } from '../../src/content/terrain';
import { LIGHT, TERRAIN_GEN } from '../../src/content/tuning';
import { botCommand } from '../../src/input/demoBot';
import { StreetLights } from '../../src/render/light/streets';
import { COUNTRY, placeChunk, postFrame, StreetPosts, type Post } from '../../src/render/light/streetLamps';
import { FACES, LIT_POSTS, POST_LOOKS, POST_REACH, type Face } from '../../src/render/lit/terrain/posts';
import { hitched, hullBox } from '../../src/sim/behemoth';
import type { SimEvent } from '../../src/sim/events';
import { pointInBox } from '../../src/sim/math';
import { newRun } from '../../src/sim/run';
import { feet } from '../../src/sim/strider';
import { LINK, Terrain, type TerrainRecipe, type Tile } from '../../src/sim/terrain';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { createDemoWorld, demoClip, prerollDemo } from '../../src/scenes/demo';
import { viewX, viewY } from '../../src/viewTransform';

/**
 * The battle's lamp posts (render/light/streetLamps.ts; docs/features/03-settlements-under-the-light.md "Street
 * lamps"): where they stand, by country and on the road, spaced as a real street's and the same
 * however the ground arrives; and how they fall, the picture's only.
 */

// The lamp heights and the Monolith's measures live beside the old art's Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const FIELD = 21;
const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const CHUNKS = 14;
const SEEDS = [1, 2, 3, 4, 5, 6];
const APPROACHES = [null, 'urban'] as const;
const SPACING = LIGHT.street.spacing;
const STREETS = new Set(['street', 'avenue', 'cross']);
const RAIL = new Set<MaterialId>(['rail', 'track', 'ballast']);

/** A world that has done nothing: what placing reads of it (the frame's place), with no hull, Monolith, or event to fell a post. */
const still = (left = 0) => ({ frame: { left }, behemoth: { destroyed: true }, events: [], monolith: null }) as unknown as World;

function ground(seed: number, recipe: TerrainRecipe, chunks = CHUNKS): Terrain {
  const t = new Terrain(seed, FIELD, recipe);
  t.ensure(0, chunks * CHUNK * TS - 1);
  return t;
}

function postsOn(t: Terrain): Post[] {
  const posts = new StreetPosts(t);
  posts.step(still());
  return posts.lamps;
}

/** Every battle the placing tests look at: each country, in the open and as a city, over the seeds. */
const BATTLES = BIOME_IDS.flatMap((biome) => APPROACHES.flatMap((approach) => SEEDS.map((seed) => ({ biome, approach, seed }))));
const PLACED = BATTLES.map((b) => {
  const t = ground(b.seed, { biome: b.biome, approach: b.approach });
  return { ...b, t, posts: postsOn(t) };
});

/** A post's kerb: the road tile it lines, and the way its arm reaches. */
function kerbOf(p: Post): { col: number; row: number; face: Face } {
  const [, col, row, face] = p.key.split(':');
  return { col: Number(col), row: Number(row), face: face as Face };
}
const styleOf = (t: Tile | undefined) => (t?.art?.kind === 'road' ? t.art.style : null);
const nearWorks = (t: Terrain, col: number, row: number) => {
  for (let c = col - 2; c <= col + 2; c++) for (let r = row - 2; r <= row + 2; r++) if (t.tile(c, r)?.mat === 'factory' || t.tile(c, r)?.mat === 'fuelTank') return true;
  return false;
};
/** What leaves a kerb no room for a post: a wall, water, a rail line, a bridge. */
const NO_ROOM = new Set<MaterialId>(['wall', 'water', 'shallows', 'ice', 'thinIce', 'rail', 'track', 'ballast', 'bridge', 'lightBridge', 'railBridge', 'footbridge', 'tunnel']);
/** Whether the far side of the road a post's arm reaches over (beyond the road, the way the arm points) has no room for one. */
function oneSided(t: Terrain, p: Post): boolean {
  const k = kerbOf(p);
  const [ax, ay] = ({ e: [0, 1], w: [0, -1], s: [-1, 0], n: [1, 0] } as const)[k.face];
  for (let i = 1; i < 6; i++) {
    const x = t.tile(k.col + ax * i, k.row + ay * i);
    if (!x) return true;
    if (x.mat !== 'road' && x.mat !== 'car') return NO_ROOM.has(x.mat);
  }
  return false;
}
const half = (v: number) => Math.abs(v - Math.floor(v) - 0.5) < 1e-9;
const ALONG = new Set<Face>(['e', 'w']);

describe('where lamp posts stand', () => {
  it('has a rule for each of the five countries the game has, and there is no other kind of country', () => {
    expect(Object.keys(COUNTRY).sort()).toEqual([...BIOME_IDS].sort());
    expect(BIOME_IDS).toHaveLength(5);
  });

  it('lines paved roads only: a town’s or a city’s streets, and in industrial and wasteland country the asphalt roads and a works’ roads; never a track, another road with no art, a rail line, or ballast', { timeout: 60_000 }, () => {
    let total = 0;
    for (const { biome, t, posts } of PLACED) {
      for (const p of posts) {
        const k = kerbOf(p);
        const tile = t.tile(k.col, k.row)!;
        const style = styleOf(tile);
        expect(['road', 'car'], `${biome} ${p.key}`).toContain(tile.mat);
        if (COUNTRY[biome].roads === 'streets') expect(STREETS.has(style ?? ''), `${biome} ${p.key}: ${style}`).toBe(true);
        else expect(STREETS.has(style ?? '') || style === 'paved' || (style === null && nearWorks(t, k.col, k.row)), `${biome} ${p.key}: ${style}`).toBe(true);
        total++;
      }
    }
    expect(total).toBeGreaterThan(1000);
  });

  it('in temperate, arctic, and desert country stops where the town ends: a street that runs on as a country track has none past its edge', () => {
    let meetings = 0;
    for (const { biome, t, posts } of PLACED) {
      if (COUNTRY[biome].roads !== 'streets') continue;
      const lined = new Set(posts.map((p) => `${kerbOf(p).col}:${kerbOf(p).row}`));
      for (let c = 0; c < CHUNKS * CHUNK; c++) {
        for (let r = 0; r < FIELD; r++) {
          const tile = t.tile(c, r)!;
          if (styleOf(tile) !== 'track') continue;
          expect(lined.has(`${c}:${r}`)).toBe(false);
          if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => STREETS.has(styleOf(t.tile(c + dc!, r + dr!)) ?? ''))) meetings++;
        }
      }
    }
    // Over these seeds there are such places to stop at.
    expect(meetings).toBeGreaterThan(0);
  });

  it('on industrial ground stands on every straight stretch of paved road with open ground either side, at every place of the pace', () => {
    let places = 0;
    for (const { biome, t, posts } of PLACED) {
      if (biome !== 'industrial') continue;
      const step = SPACING / TS;
      const along = posts.filter((p) => ALONG.has(p.face));
      const lattice = ((kerbOf(along[0]!).col % step) + step) % step;
      const at = new Set(along.map((p) => `${kerbOf(p).col}:${kerbOf(p).row}`));
      for (let c = CHUNK; c < (CHUNKS - 1) * CHUNK; c++) {
        if (c % step !== lattice) continue;
        for (let r = 1; r + 2 < FIELD; r++) {
          // Two rows of paved road running straight on, with open ground on both sides.
          const [a, b] = [t.tile(c, r)!, t.tile(c, r + 1)!];
          const straight = (x: Tile) => styleOf(x) === 'paved' && x.links! & LINK.fwd && x.links! & LINK.back;
          const open = (x: Tile | undefined) => x?.mat === 'ground' || x?.mat === 'farmland' || x?.mat === 'forest';
          if (!straight(a) || !straight(b) || !open(t.tile(c, r - 1)) || !open(t.tile(c, r + 2))) continue;
          if ([c - 1, c + 1].some((cc) => RAIL.has(t.tile(cc, r)!.mat) || RAIL.has(t.tile(cc, r + 1)!.mat))) continue;
          places++;
          expect(at.has(`${c}:${r}`) || at.has(`${c}:${r + 1}`), `${t.seed} ${c}:${r}`).toBe(true);
        }
      }
    }
    expect(places).toBeGreaterThan(50);
  });

  it('in the wasteland lines every paved road as industrial ground is lined, the posts dead and worn, about one in twelve still alight (between 1/20 and 1/8 over the seeds), the same ones on a second play', () => {
    let all = 0;
    let alight = 0;
    const dead = new Set<string>();
    for (const { biome, approach, seed, t, posts } of PLACED) {
      if (biome !== 'wasteland') continue;
      expect(posts.length).toBeGreaterThan(0);
      for (const p of posts) {
        all++;
        expect(p.alight).not.toBe('steady');
        if (p.alight === 'flicker') {
          alight++;
          expect(p.look).toBe('worn');
        } else dead.add(p.look);
      }
      const again = postsOn(ground(seed, { biome, approach }));
      expect(again.map((p) => [p.key, p.alight, p.look])).toEqual(posts.map((p) => [p.key, p.alight, p.look]));
      expect(t.seed).toBe(ground(seed, { biome, approach }).seed);
    }
    expect(alight / all).toBeGreaterThan(1 / 20);
    expect(alight / all).toBeLessThan(1 / 8);
    expect([...dead].sort()).toEqual(['bent', 'headless', 'worn']);
    // Everywhere else every post is a working lamp.
    for (const { biome, posts } of PLACED) if (biome !== 'wasteland') for (const p of posts) expect([p.alight, p.look]).toEqual(['steady', 'whole']);
  });

  it('stands at the road’s edge, never in the carriageway, a building, a wall, on a bridge, at a rail crossing, or in a junction; the head over the road; every place the middle of a pixel and every key its own', () => {
    for (const { biome, t, posts } of PLACED) {
      const keys = new Set<string>();
      for (const p of posts) {
        const name = `${biome} ${t.seed} ${p.key}`;
        expect(keys.has(p.key), name).toBe(false);
        keys.add(p.key);
        for (const v of [p.x, p.y, p.fx, p.fy]) expect(half(v), name).toBe(true);
        expect(Math.hypot(p.x - p.fx, p.y - p.fy)).toBe(POST_REACH);
        const k = kerbOf(p);
        // The head over the kerb's own road tile, past its pavement and kerb (four pixels in from its edge).
        expect([Math.floor(p.x / TS), Math.floor(p.y / TS)], name).toEqual([k.col, k.row]);
        const edge = { e: p.fy - k.row * TS, w: (k.row + 1) * TS - p.fy, s: (k.col + 1) * TS - p.fx, n: p.fx - k.col * TS }[k.face];
        const reach = { e: p.y - k.row * TS, w: (k.row + 1) * TS - p.y, s: (k.col + 1) * TS - p.x, n: p.x - k.col * TS }[k.face];
        expect(reach, name).toBeGreaterThanOrEqual(4);
        // The foot on the road's own pavement or verge, within three pixels of its edge, or just over it on a square's or a car park's paving.
        const foot = t.tile(Math.floor(p.fx / TS), Math.floor(p.fy / TS))!;
        if (edge > 0) expect(edge, name).toBeLessThan(3);
        else expect(['plaza', 'lot'], name).toContain(styleOf(foot));
        expect(['road', 'car'], name).toContain(foot.mat);
        // Not at a level crossing: the road it lines runs on ahead and behind (across: either side) without meeting a rail line.
        const [dc, dr] = ALONG.has(k.face) ? [1, 0] : [0, 1];
        for (const s of [1, -1]) expect(RAIL.has(t.tile(k.col + dc * s, k.row + dr * s)?.mat ?? 'ground'), name).toBe(false);
        // Not in a junction: every tile across the road from this kerb to the far one runs straight on.
        const [ax, ay] = { e: [0, 1], w: [0, -1], s: [-1, 0], n: [1, 0] }[k.face] as [number, number];
        for (let i = 0; i < 6; i++) {
          const x = t.tile(k.col + ax * i, k.row + ay * i);
          if (!x || (x.mat !== 'road' && x.mat !== 'car') || (i > 0 && styleOf(x) !== styleOf(t.tile(k.col, k.row)) && !STREETS.has(styleOf(x) ?? ''))) break;
          const on = ALONG.has(k.face) ? LINK.fwd | LINK.back : LINK.left | LINK.right;
          expect(x.links! & on, `${name}: tile ${i} across`).toBe(on);
        }
      }
    }
  });

  it('keeps one even pace along a street: every post on one lattice the whole battle long (so a chunk’s edge never shows), the sides taking turns where both have room (neither a wall, water, or a rail line)', () => {
    let pairs = 0;
    let turns = 0;
    for (const { t, posts } of PLACED) {
      const along = posts.filter((p) => ALONG.has(p.face));
      const across = posts.filter((p) => !ALONG.has(p.face));
      expect(new Set(along.map((p) => (((p.fx - SPACING / 2) % SPACING) + SPACING) % SPACING)).size, `${t.seed}`).toBeLessThanOrEqual(1);
      expect(new Set(across.map((p) => (((p.fy - SPACING / 2) % SPACING) + SPACING) % SPACING)).size, `${t.seed}`).toBeLessThanOrEqual(1);
      // Two posts a spacing apart on one road (their heads in the same run of road across): on opposite kerbs.
      const byCol = new Map<number, Post[]>();
      for (const p of along) byCol.set(kerbOf(p).col, [...(byCol.get(kerbOf(p).col) ?? []), p]);
      for (const p of along) {
        for (const q of byCol.get(kerbOf(p).col + SPACING / TS) ?? []) {
          if (Math.abs(q.y - p.y) > TS * 2 || oneSided(t, p) || oneSided(t, q)) continue;
          pairs++;
          if (q.face !== p.face) turns++;
        }
      }
    }
    expect(pairs).toBeGreaterThan(500);
    expect(turns / pairs).toBeGreaterThan(0.95);
  });

  it('on a street with room on one side only, stands on that side at every place of the pace; with room on neither, none', () => {
    const lane = (beside: [MaterialId, MaterialId]) => {
      // A two-row street along the field, rows 9 and 10, with `beside` along its two sides.
      const tile = (col: number, row: number): Tile | undefined => {
        if (row < 0 || row >= FIELD || col < 0 || col >= 3 * CHUNK) return undefined;
        const road = row === 9 || row === 10;
        const mat: MaterialId = road ? 'road' : row === 8 ? beside[0] : row === 11 ? beside[1] : 'ground';
        return { mat, state: 'intact', hp: 1, variant: 0, ...(road ? { art: { kind: 'road', style: 'street' }, links: LINK.fwd | LINK.back | (row === 9 ? LINK.right : LINK.left) } : {}) } as Tile;
      };
      return placeChunk(7, FIELD, 'temperate', 1, tile);
    };
    const both = lane(['building', 'building']);
    expect(both.posts).toHaveLength(CHUNK / (SPACING / TS));
    expect(new Set(both.posts.map((p) => p.face))).toEqual(new Set(['e', 'w']));
    const one = lane(['building', 'water']);
    expect(one.posts).toHaveLength(CHUNK / (SPACING / TS));
    expect(one.posts.every((p) => p.face === 'e')).toBe(true);
    const gaps = one.posts.map((p) => p.fx).sort((a, b) => a - b);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]! - gaps[i - 1]!).toBe(SPACING);
    const none = lane(['wall', 'water']);
    expect(none.posts).toHaveLength(0);
    expect(none.crowded).toBe(CHUNK / (SPACING / TS));
  });

  it('places the same posts in the same places whatever order the ground arrives in: ahead to behind, behind to ahead, shuffled', () => {
    const facts = (lamps: readonly Post[]) => lamps.map((p) => `${p.key} ${p.x} ${p.y} ${p.alight} ${p.look}`).sort();
    for (const [biome, approach, seed] of [['temperate', 'urban', 5], ['industrial', null, 3], ['wasteland', 'urban', 2]] as const) {
      const want = facts(postsOn(ground(seed, { biome, approach })));
      const n = CHUNKS;
      const orders = [Array.from({ length: n }, (_, i) => n - 1 - i), Array.from({ length: n }, (_, i) => i), [7, 2, 11, 0, 13, 5, 9, 1, 12, 3, 8, 6, 10, 4]];
      for (const order of orders) {
        const t = new Terrain(seed, FIELD, { biome, approach });
        const posts = new StreetPosts(t);
        for (const ci of order) {
          t.ensure(ci * CHUNK * TS, ci * CHUNK * TS);
          posts.step(still(order[0]! * CHUNK * TS));
        }
        expect(facts(posts.lamps), `${biome} ${seed} ${order.join(',')}`).toEqual(want);
      }
    }
  });
});

describe('the count, by country (printed: `npx vitest run tests/render/streetPosts.test.ts -t count --reporter=default --silent=false`)', () => {
  it('counts posts a chunk, the alight, those left out for want of room, and any paved road or works outside a settlement where only settlements are lit', () => {
    const rows = [`  ${'country'.padEnd(22)}${'posts/chunk'.padStart(12)}${'alight'.padStart(8)}${'share'.padStart(7)}${'no room'.padStart(9)}${'paved tiles'.padStart(13)}${'works tiles'.padStart(13)}`];
    for (const biome of BIOME_IDS) {
      for (const approach of APPROACHES) {
        let [posts, alight, crowded, paved, works, chunks] = [0, 0, 0, 0, 0, 0];
        for (const p of PLACED) {
          if (p.biome !== biome || p.approach !== approach) continue;
          const tile = (c: number, r: number) => p.t.tile(c, r);
          for (let ci = 0; ci < CHUNKS; ci++) {
            const placed = placeChunk(p.t.seed, FIELD, biome, ci, tile);
            posts += placed.posts.length;
            alight += placed.posts.filter((q) => q.alight === 'flicker').length;
            crowded += placed.crowded;
            chunks++;
            for (let c = ci * CHUNK; c < (ci + 1) * CHUNK; c++) {
              for (let r = 0; r < FIELD; r++) {
                const x = p.t.tile(c, r)!;
                if (styleOf(x) === 'paved') paved++;
                if (x.mat === 'road' && !x.art && nearWorks(p.t, c, r)) works++;
              }
            }
          }
        }
        rows.push(`  ${`${biome} ${approach ?? 'country'}`.padEnd(22)}${(posts / chunks).toFixed(1).padStart(12)}${String(alight).padStart(8)}${(alight / Math.max(1, posts)).toFixed(3).padStart(7)}${String(crowded).padStart(9)}${String(paved).padStart(13)}${String(works).padStart(13)}`);
        // Where only settlements are lit, the country roads are tracks: no asphalt outside a town.
        if (COUNTRY[biome].roads === 'streets') expect(paved, `${biome} ${approach}`).toBe(0);
      }
    }
    console.log([`Lamp posts over seeds ${SEEDS.join(', ')}, chunks 0 to ${CHUNKS - 1} of each (a chunk is ${CHUNK * TS} px of the field):`, ...rows].join('\n'));
  });
});

describe('how lamp posts fall', () => {
  const city = (hull: 'class2' | 'strider' | 'skimmer' = 'class2', addons: 'trailer'[] = [], pursuit = false) => {
    const w = createWorld({
      seed: 5,
      frameWidth: 480,
      fieldRows: FIELD,
      recipe: { biome: 'temperate', approach: 'urban' },
      behemoth: newRun(5, hull, addons).behemoth,
      ...(pursuit ? { objective: { mode: 'pursuit' as const, strength: 'normal' as const, monolith: { battery: 0, bays: 0, rocket: 0 } } } : {}),
    });
    w.encounter.off = true;
    w.terrain.ensure(0, CHUNKS * CHUNK * TS - 1);
    const posts = new StreetPosts(w.terrain);
    posts.step(w);
    return { w, posts };
  };
  /** A standing post well ahead of the hull, and the others. */
  const ahead = (posts: StreetPosts, w: World, n = 0) => posts.lamps.filter((p) => p.standing && p.fx > w.behemoth.x + 600).sort((a, b) => a.fx - b.fx || a.fy - b.fy)[n]!;

  it('is felled when the hull drives over it, lies flat for the rest of the battle, and counts once', () => {
    const { w, posts } = city();
    const p = ahead(posts, w);
    const before = posts.version;
    const under = posts.lamps.filter((q) => q.standing && (pointInBox(hullBox({ ...w.behemoth, x: p.fx, y: p.fy }), q.fx, q.fy) || pointInBox(hullBox({ ...w.behemoth, x: p.fx, y: p.fy }), q.x, q.y)));
    Object.assign(w.behemoth, { x: p.fx, y: p.fy });
    posts.step(w);
    expect(p.standing).toBe(false);
    expect(p.fell).not.toBeNull();
    expect(postFrame(p)).toContain('.down.');
    expect(posts.version).toBe(before + under.length);
    Object.assign(w.behemoth, { x: p.fx + 800 });
    for (let i = 0; i < 5; i++) posts.step(w);
    expect(p.standing).toBe(false);
    expect(posts.version).toBe(before + under.length);
  });

  it('is felled by the trailer in tow passing over it', () => {
    const { w, posts } = city('class2', ['trailer']);
    const t = hitched(w.behemoth)!;
    const p = ahead(posts, w);
    Object.assign(w.behemoth, { x: p.fx + 900 });
    Object.assign(t, { x: p.fx, y: p.fy });
    posts.step(w);
    expect(p.standing).toBe(false);
  });

  it('under a hull on legs, falls only where a foot comes down on it; a skimmer fells what it rides over', () => {
    const { w, posts } = city('strider');
    const b = w.behemoth;
    const p = ahead(posts, w);
    Object.assign(b, { x: p.fx, y: p.fy });
    expect(pointInBox(hullBox(b), p.fx, p.fy)).toBe(true);
    expect(feet(b).some((f) => pointInBox(f.box, p.fx, p.fy) || pointInBox(f.box, p.x, p.y))).toBe(false);
    posts.step(w);
    expect(p.standing).toBe(true);
    const foot = feet(b)[0]!.box;
    Object.assign(b, { x: b.x + p.fx - foot.x, y: b.y + p.fy - foot.y });
    posts.step(w);
    expect(p.standing).toBe(false);

    const sk = city('skimmer');
    const q = ahead(sk.posts, sk.w);
    Object.assign(sk.w.behemoth, { x: q.fx, y: q.fy });
    sk.posts.step(sk.w);
    expect(q.standing).toBe(false);
  });

  it('is felled as the Monolith’s body covers it, lying ahead of the prow, so none stands under the body', () => {
    const { w, posts } = city('class2', [], true);
    const m = w.monolith!;
    const p = ahead(posts, w, 3);
    m.x = Math.max(p.fx, p.x) + 1;
    posts.step(w);
    expect(p.standing).toBe(false);
    expect(posts.lamps.filter((q) => q.standing && (q.fx < m.x || q.x < m.x))).toEqual([]);
  });

  it('is felled by a blast that reaches it as a blast reaches a tile (the middle of the tile its foot stands on, within the radius); one just outside stands', () => {
    for (const type of ['explosion', 'detonation'] as const) {
      const { w, posts } = city();
      const p = ahead(posts, w);
      const q = ahead(posts, w, 8);
      const mid = (v: number) => (Math.floor(v / TS) + 0.5) * TS;
      const blast = (x: number, y: number, radius: number): SimEvent => (type === 'explosion' ? { type, x, y, radius } : { type, x, y, radius, kills: 0 });
      // Right on the edge of reach: in; half a pixel more: out.
      w.events.push(blast(mid(p.fx) + 10, mid(p.fy), 10), blast(mid(q.fx) - 10.5, mid(q.fy), 10));
      const others = posts.lamps.filter((o) => o !== p && o !== q && o.standing && [[mid(p.fx) + 10, mid(p.fy)], [mid(q.fx) - 10.5, mid(q.fy)]].some(([x, y]) => Math.hypot(mid(o.fx) - x!, mid(o.fy) - y!) <= 10));
      const before = posts.version;
      posts.step(w);
      expect(p.standing, type).toBe(false);
      expect(q.standing, type).toBe(true);
      // Lies away from it (the blast was on its +x side: it falls toward -x, screen down, unless that is off its road).
      expect(p.fell, type).not.toBeNull();
      expect(posts.version, type).toBe(before + 1 + others.length);
      // The same events read again (a frame's list grows until the frame ends) fell nothing more.
      posts.step(w);
      expect(posts.version, type).toBe(before + 1 + others.length);
    }
  });

  it('fells the same posts, lying the same ways, when the same battle is played twice, one sim step a frame or several', { timeout: 30_000 }, () => {
    const play = (perFrame: number) => {
      const w = createWorld({ seed: 2, frameWidth: 480, fieldRows: FIELD, recipe: { biome: 'temperate', approach: 'urban' }, behemoth: newRun(2).behemoth });
      const posts = new StreetPosts(w.terrain);
      posts.step(w);
      for (let i = 0; i < 2400; i++) {
        stepWorld(w, botCommand(w, 'standard'));
        posts.step(w);
        if ((i + 1) % perFrame === 0) w.events.length = 0;
      }
      return posts.lamps.filter((p) => !p.standing).map((p) => `${p.key} ${p.fell}${p.arm}`).sort();
    };
    const once = play(1);
    expect(once.length).toBeGreaterThan(0);
    expect(play(1)).toEqual(once);
    expect(play(3)).toEqual(once);
  });

  it('on the title’s attract battle, lies flat where the hull passed in the run-ahead, dark from the first frame, the same on every showing', () => {
    // The title's fourth clip: a desert town by night, run ahead 6 s, on a field as wide as the screen.
    const show = () => {
      const clip = demoClip(3, 1003);
      const w = createDemoWorld(clip, RESOLUTION.height, Math.ceil(RESOLUTION.width / TS));
      const posts = new StreetPosts(w.terrain);
      prerollDemo(w, clip, posts);
      return { w, posts, clip };
    };
    const { w, posts, clip } = show();
    expect([clip.biome, clip.condition]).toEqual(['desert', 'night']);
    const down = posts.lamps.filter((p) => !p.standing);
    expect(down.length).toBeGreaterThan(0);
    for (const p of down) expect(postFrame(p)).toContain('.down.');
    const felled = (ps: StreetPosts) => ps.lamps.filter((p) => !p.standing).map((p) => `${p.key} ${p.fell}${p.arm}`).sort();
    expect(felled(show().posts)).toEqual(felled(posts));
    // The light's first frame: no felled lamp a full light or a pool, so none eases out on screen.
    const lights = new StreetLights({ w: RESOLUTION.width, h: RESOLUTION.height });
    const b = w.behemoth;
    const full = lights.step(1 / 60, posts, true, viewX(b.x, b.y), viewY(b.x), w.monolith, w.terrain.rows * TS, w.seed, w.time);
    lights.settle(0, Math.floor(viewY(b.x) - RESOLUTION.height), () => 0);
    const dark = new Set(down.map((p) => p.key));
    expect(full.length).toBeGreaterThan(0);
    expect(full.filter((l) => dark.has(l.key))).toEqual([]);
    expect(lights.pools!.size).toBe(posts.lamps.filter((p) => p.standing && p.alight !== 'dead').length);
  });
});

describe('what the posts view draws', () => {
  it('names a frame of LIT_POSTS for every way a post can stand or lie', () => {
    // (render/lit/terrain/posts.ts holds them: tests/render/litProof.test.ts finds each in the family.)
    expect(LIT_POSTS).toBe('lit_posts');
    const base = { key: 'street:0:0:e', x: 0.5, y: 0.5, z: 1, alight: 'steady', chunk: 0, fx: 0.5, fy: 0.5 } as const;
    for (const look of POST_LOOKS) {
      for (const face of FACES) {
        expect(postFrame({ ...base, look, face, standing: true, fell: null, arm: null })).toBe(`${look}.${face}`);
      }
    }
  });
});
