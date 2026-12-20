import { describe, expect, it, vi } from 'vitest';
import { CHASSIS } from '../../src/content/chassis';
import { TREES, type TreeId } from '../../src/content/structures';
import { BASE_FRAME, LIT_ROCKS, LIT_SHEETS, LIT_TERRAIN, litKeys, litPicture, makeLitSet, type LitPicture } from '../../src/render/lit';
import { HEIGHTS } from '../../src/render/lit/heights';
import { BH, ENEMY_ART, INFANTRY, JEEP, LASER_TOWER, LT, MOUNT_ART, TURRET_BARREL } from '../../src/render/placeholder';
import { ARMOR_STAGES } from '../../src/render/statusFx';
import { CLUMP, frameName, sheetFrameNames, TILE } from '../../src/render/tileFrames';

/** The lit pictures (render/lit/): each a colour and a height, under the old picture's name and size, pure and repeatable. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

const set = makeLitSet();
const all = [...set].flatMap(([key, frames]) => [...frames].map(([frame, pic]) => ({ key, frame, pic })));

/** The four enemy kinds in the sample. */
const KINDS = ['lightTank', 'infantry', 'commandJeep', 'laserTower'] as const;

/** The old picture's size for a key (and frame), read from the old art's own measurements. */
function oldSize(key: string): readonly [number, number] {
  const sizes: Record<string, { w: number; h: number }> = {
    bh_hull: BH.hull,
    bh_tread: BH.tread,
    bh_tread_wreck: BH.tread,
    bh_wear_side: BH.tread,
    bh_turret: BH.turret,
    lt_body: LT.body,
    lt_wreck: LT.body,
    lt_turret: LT.turret,
    jeep_body: JEEP,
    jeep_lit: JEEP,
    jeep_wreck: JEEP,
    laser_body: { w: LASER_TOWER.body, h: LASER_TOWER.body },
    laser_wreck: { w: LASER_TOWER.body, h: LASER_TOWER.body },
    laser_turret: LASER_TOWER.turret,
  };
  for (const b of Object.values(TURRET_BARREL)) sizes[b!.key] = b!;
  for (const [id, art] of Object.entries(MOUNT_ART)) sizes[`wpn_${id}`] = art;
  for (let n = 1; n <= INFANTRY.soldiers; n++) sizes[`inf_${n}`] = { w: INFANTRY.size, h: INFANTRY.size };
  const base = key.replace(/_(stub|heat)$/, '');
  const s = key === LIT_SHEETS.tiles ? { w: TILE, h: TILE } : key === LIT_SHEETS.clumps || key === LIT_ROCKS ? { w: CLUMP, h: CLUMP } : key.startsWith('bh_plate_') || key.startsWith('bh_wear_front') || key === 'bh_wear_rear' ? BH.hull : sizes[base];
  if (!s) throw new Error(`no old size known for ${key}`);
  return [s.w, s.h];
}

const top = (pic: LitPicture) => pic.height.reduce((a, b) => Math.max(a, b), 0);

describe('lit pictures', () => {
  it('are each the old picture’s size, a colour and a height for every pixel', () => {
    expect(all.length).toBeGreaterThan(60);
    for (const { key, frame, pic } of all) {
      expect([pic.w, pic.h], `${key} ${frame}`).toEqual(oldSize(key));
      expect(pic.rgba.length, key).toBe(pic.w * pic.h * 4);
      expect(pic.height.length, key).toBe(pic.w * pic.h);
    }
  });

  it('stand 0 high wherever they are transparent, and nowhere below the ground', () => {
    for (const { key, frame, pic } of all) {
      let painted = 0;
      for (let i = 0; i < pic.w * pic.h; i++) {
        const z = pic.height[i]!;
        expect(Number.isFinite(z) && z >= 0, `${key} ${frame} pixel ${i}`).toBe(true);
        if (pic.rgba[i * 4 + 3] === 0) expect(z, `${key} ${frame} pixel ${i}`).toBe(0);
        else painted++;
      }
      expect(painted, `${key} ${frame} is empty`).toBeGreaterThan(0);
    }
  });

  it('are the same bytes made twice', () => {
    const again = makeLitSet();
    expect([...again.keys()]).toEqual([...set.keys()]);
    for (const { key, frame, pic } of all) {
      const twin = again.get(key)!.get(frame)!;
      expect(twin.rgba, `${key} ${frame}`).toEqual(pic.rgba);
      expect(new Uint8Array(twin.height.buffer), `${key} ${frame}`).toEqual(new Uint8Array(pic.height.buffer));
    }
  });

  it('hold every texture the four enemy kinds use, but no pylon and no painted shadow', () => {
    const keys = new Set(litKeys());
    for (const kind of KINDS) {
      const art = ENEMY_ART[kind];
      const want = [art.body, art.turret?.key, art.wreck, art.blink?.lit].filter((k): k is string => !!k);
      if (art.squad) for (let n = 1; n <= art.squad.soldiers; n++) want.push(`${art.squad.prefix}${n}`);
      for (const k of want) expect(keys.has(k), `${kind}: ${k}`).toBe(true);
    }
    const tall = ENEMY_ART.laserTower.tall!;
    expect(keys.has(tall.column)).toBe(false);
    expect(keys.has(tall.shadow)).toBe(false);
  });

  it('hold the stock Class II: hull, plates, wear, treads, turret, and the stock loadout, with stubs and heat', () => {
    const want = ['bh_hull', 'bh_plate_frontLeft', 'bh_plate_frontRight', 'bh_plate_rear', 'bh_tread', 'bh_tread_wreck', 'bh_turret', 'bh_turret_stub'];
    const { turret, ...mounts } = CHASSIS.class2.loadout;
    const barrel = TURRET_BARREL[turret!]!.key;
    want.push(barrel, `${barrel}_stub`, `${barrel}_heat`);
    for (const id of Object.values(mounts)) {
      want.push(`wpn_${id}`, `wpn_${id}_stub`);
      if (MOUNT_ART[id]!.heatFrom !== undefined) want.push(`wpn_${id}_heat`);
    }
    for (const k of want) expect(set.has(k), k).toBe(true);
  });

  it('keep every frame of a sheet under its old frame name', () => {
    for (let f = 0; f < BH.tread.frames; f++) expect(litPicture('bh_tread', f), `bh_tread ${f}`).toBeDefined();
    for (const key of ['bh_wear_side', 'bh_wear_frontLeft', 'bh_wear_frontRight', 'bh_wear_rear']) {
      expect([...set.get(key)!.keys()]).toEqual(Array.from({ length: ARMOR_STAGES }, (_, f) => String(f)));
    }
    // The terrain's frames are names the old sheets have.
    const old = sheetFrameNames(LIT_TERRAIN.biome);
    for (const name of set.get(LIT_SHEETS.tiles)!.keys()) expect(old.tiles.has(name), name).toBe(true);
    for (const name of set.get(LIT_SHEETS.clumps)!.keys()) expect(old.clumps.has(name), name).toBe(true);
    // Every species a temperate wood grows, both ways, and the clumps, rock, and damaged forms.
    const clumps = ['clump0', 'clump1', 'clump_damaged', 'boulder0', 'boulder1'];
    for (const species of Object.keys(TREES.temperate) as TreeId[]) for (let v = 0; v < 2; v++) clumps.push(frameName.tree(species, v));
    for (const name of clumps) expect(litPicture(LIT_SHEETS.clumps, name), name).toBeDefined();
    for (const name of ['forest_flattened', 'forest_flattened1', 'forest_flattened2', 'forest_flattened3', 'rock_rubble', frameName.structure('house', 3, 0, 0, true), frameName.structure('farmhouse', 1, 0, 0, false)]) {
      expect(litPicture(LIT_SHEETS.tiles, name), name).toBeDefined();
    }
  });

  it('give nothing for a picture not redrawn', () => {
    expect(litPicture('ht_body')).toBeUndefined();
    expect(litPicture('bh_tread', 99)).toBeUndefined();
    expect(litPicture('bh_hull', BASE_FRAME)).toBe(litPicture('bh_hull'));
  });

  it('stand the laser tower’s head higher than everything else', () => {
    const head = top(litPicture('laser_turret')!);
    expect(head).toBeCloseTo(LASER_TOWER.lift, 0);
    for (const { key, frame, pic } of all) if (key !== 'laser_turret') expect(top(pic), `${key} ${frame}`).toBeLessThan(head);
  });

  it('draw the laser tower from above: its head centred on its pivot, its mast in the base, not lifted', () => {
    const head = litPicture('laser_turret')!;
    // The head's crown is at its pivot, the tower's middle.
    let best = 0;
    let at = -1;
    for (let i = 0; i < head.w * head.h; i++) if (head.height[i]! > best) [best, at] = [head.height[i]!, i];
    expect(Math.abs((at % head.w) - LASER_TOWER.pivotX)).toBeLessThanOrEqual(1);
  });

  /** Where a picture stands at least `min` high, as the box round it: [left, top, right, bottom], and how many pixels. */
  const tall = (pic: LitPicture, min: number) => {
    const at = Array.from(pic.height).flatMap((h, i) => (h >= min ? [[i % pic.w, Math.floor(i / pic.w)] as const] : []));
    const [xs, ys] = [at.map(([x]) => x), at.map(([, y]) => y)];
    return { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], n: at.length };
  };

  it("stand the laser tower's head on an open mast: four legs apart, each thick enough to throw a shadow that reads, up to the head's underside", () => {
    const L = HEIGHTS.laserTower;
    const base = litPicture('laser_body')!;
    const head = litPicture('laser_turret')!;
    // The legs are all of the base that stands anywhere near the head, and they end where the head begins.
    const mast = tall(base, L.base + 3);
    expect(top(base)).toBe(L.under);
    expect(tall(base, L.under).n).toBe(mast.n);
    // Four of them, each three pixels square, with open ground between: light passes.
    const mid = LASER_TOWER.body / 2;
    const z = (x: number, y: number) => base.height[y * base.w + x]!;
    expect(mast.n).toBe(4 * 3 * 3);
    for (const [x, y] of [[mid, mast.box[1]!], [mid, mast.box[3]!], [mast.box[0]!, mid], [mast.box[2]!, mid], [mid, mid]] as const) expect(z(x, y), `${x},${y}`).toBeLessThan(L.under / 4);
    for (const [x, y] of [[mast.box[0]!, mast.box[1]!], [mast.box[2]!, mast.box[1]!], [mast.box[0]!, mast.box[3]!], [mast.box[2]!, mast.box[3]!]] as const) expect(z(x, y), `${x},${y}`).toBe(L.under);
    // Centred under the head's pivot; as far apart as the head's drum is wide, with more open ground between them than they are thick.
    expect((mast.box[0]! + mast.box[2]! + 1) / 2).toBe(mid);
    expect((mast.box[1]! + mast.box[3]! + 1) / 2).toBe(mid);
    const across = mast.box[2]! - mast.box[0]! + 1;
    expect(across).toBeLessThanOrEqual(head.h + 1);
    expect(across - 2 * 3).toBeGreaterThan(3);
    // The base stands on the ground: no open air under any of it.
    expect(base.under).toBeUndefined();
    expect(litPicture('laser_wreck')!.under).toBeUndefined();
    expect(top(litPicture('laser_wreck')!)).toBeLessThanOrEqual(L.stump);
  });

  it("say where the head's underside is: open air under every pixel of it, and under nothing else in the set but the hull's main gun", () => {
    const L = HEIGHTS.laserTower;
    const head = litPicture('laser_turret')!;
    expect(head.under).toBeDefined();
    for (let i = 0; i < head.w * head.h; i++) {
      const [h, u] = [head.height[i]!, head.under![i]!];
      if (h === 0) expect(u, `transparent ${i}`).toBe(0);
      else {
        expect(u, `pixel ${i}`).toBe(L.under);
        expect(h - u, `pixel ${i}`).toBeGreaterThanOrEqual(1);
      }
    }
    for (const { key, frame, pic } of all) if (key !== 'laser_turret' && !key.startsWith('bh_barrel')) expect(pic.under, `${key} ${frame}`).toBeUndefined();
  });

  it("carry the main gun's barrel clear of the deck: open air under all of it, a pixel or more of tube over that, and under its stub too", () => {
    const H = HEIGHTS.behemoth;
    const barrel = litPicture('bh_barrel')!;
    const stub = litPicture('bh_barrel_stub')!;
    expect(barrel.under).toBeDefined();
    expect(stub.under).toBeDefined();
    for (const pic of [barrel, stub]) {
      for (let i = 0; i < pic.w * pic.h; i++) {
        if (pic.height[i] === 0) continue;
        // The stub has slumped half a pixel: over the deck still, if no longer over its spine.
        expect(pic.under![i]!, `pixel ${i}`).toBeGreaterThan(pic === barrel ? H.spine : H.deck);
        expect(pic.under![i]!, `pixel ${i}`).toBeLessThanOrEqual(H.barrelUnder);
        expect(pic.height[i]! - pic.under![i]!, `pixel ${i}`).toBeGreaterThanOrEqual(1 - 1e-5);
      }
    }
    // Light passes under it wherever it stands out: over the spine, the deck's edge, the prow, and the ground.
    for (const below of [H.spine, H.deck, H.prow, 0]) expect(H.barrelUnder).toBeGreaterThan(below);
  });

  it('stand the light tank, the soldier, and the jeep half as tall again as life, and nothing else changed for it', () => {
    expect(top(litPicture('lt_turret')!)).toBeCloseTo(7.5, 1);
    expect(top(litPicture('lt_body')!)).toBeCloseTo(4.5, 0);
    expect(top(litPicture('inf_4')!)).toBeCloseTo(5.4, 5);
    // The jeep's whip aerial, and under it its windscreen (all that is left standing of a wreck).
    expect(top(litPicture('jeep_body')!)).toBeCloseTo(9.75, 5);
    expect(top(litPicture('jeep_wreck')!)).toBeLessThan(4.8);
    expect(top(litPicture('jeep_wreck')!)).toBeGreaterThan(3);
    // The hull, a wood, and a house stand as they did.
    expect(HEIGHTS.behemoth.turretTop).toBe(11.5);
    expect(HEIGHTS.trees.broadleaf).toBe(14);
    expect(HEIGHTS.building.ridge).toBe(11);
    expect(HEIGHTS.laserTower.head).toBe(LASER_TOWER.lift);
  });

  /** The colours a picture uses, each with how many pixels, most first. */
  const tones = (pic: LitPicture) => {
    const count = new Map<string, number>();
    for (let i = 0; i < pic.w * pic.h; i++) if (pic.rgba[i * 4 + 3]! > 0) count.set(pic.rgba.slice(i * 4, i * 4 + 3).join(','), (count.get(pic.rgba.slice(i * 4, i * 4 + 3).join(',')) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]);
  };
  /** How unlike the two halves of a picture are in brightness, either side of a line through its middle (down it, or across): 0 when alike. */
  const lean = (pic: LitPicture, across: boolean) => {
    const sum = [0, 0];
    const n = [0, 0];
    for (let y = 0; y < pic.h; y++) {
      for (let x = 0; x < pic.w; x++) {
        const i = (y * pic.w + x) * 4;
        if (pic.rgba[i + 3] === 0) continue;
        const side = (across ? x + y : x - y + pic.h) < (across ? (pic.w + pic.h) / 2 : pic.h) ? 0 : 1;
        sum[side]! += pic.rgba[i]! + pic.rgba[i + 1]! + pic.rgba[i + 2]!;
        n[side]!++;
      }
    }
    return Math.abs(sum[0]! / n[0]! - sum[1]! / n[1]!) / 3;
  };

  const rocks = [...set.get(LIT_ROCKS)!.values()];

  it('lay an outcrop from six stone pictures, the first two under the old sheet\'s two frames', () => {
    expect(rocks.length).toBe(6);
    expect(set.get(LIT_SHEETS.clumps)!.get('boulder0')).toBe(rocks[0]);
    expect(set.get(LIT_SHEETS.clumps)!.get('boulder1')).toBe(rocks[1]);
    // No two alike.
    expect(new Set(rocks.map((r) => r.rgba.join(','))).size).toBe(rocks.length);
  });

  it('keep a rock its own pattern: faces in three tones, each a fair share of it, and dark seams', () => {
    for (const [i, rock] of rocks.entries()) {
      const share = tones(rock).map(([, n]) => n / tones(rock).reduce((a, [, m]) => a + m, 0));
      // Three tones of stone and the seams: none of the four a speckle, none of them most of the rock.
      expect(share.length, `rock ${i}`).toBeGreaterThanOrEqual(4);
      expect(share[0]!, `rock ${i}`).toBeLessThan(0.6);
      expect(share[2]!, `rock ${i}`).toBeGreaterThan(0.1);
      expect(share[3]!, `rock ${i}`).toBeGreaterThan(0.03);
      // Big faces: a third of the rock or more lies in runs of one tone five pixels long or longer (of the old cobbled rock, a tenth).
      let [long, n] = [0, 0];
      for (let y = 0; y < rock.h; y++) {
        for (let x = 0, run = 0; x <= rock.w; x++) {
          const same = x > 0 && x < rock.w && rock.rgba[(y * rock.w + x) * 4 + 3]! > 0 && [0, 1, 2].every((c) => rock.rgba[(y * rock.w + x) * 4 + c] === rock.rgba[(y * rock.w + x - 1) * 4 + c]);
          if (same) run++;
          else {
            if (run + 1 >= 5) long += run + 1;
            run = 0;
          }
          if (x < rock.w && rock.rgba[(y * rock.w + x) * 4 + 3]! > 0) n++;
        }
      }
      expect(long / n, `rock ${i}`).toBeGreaterThan(0.35);
    }
  });

  it("cut a rock from flat faces that meet with no step: a low sun gives a face one tone and a ridge no rim of glare", () => {
    const R = HEIGHTS.rock;
    for (const [i, rock] of rocks.entries()) {
      const z = (x: number, y: number) => (x >= 0 && y >= 0 && x < rock.w && y < rock.h ? rock.height[y * rock.w + x]! : 0);
      let [flat, n] = [0, 0];
      for (let y = 0; y < rock.h; y++) {
        for (let x = 0; x < rock.w; x++) {
          if (z(x, y) === 0) continue;
          // Stone to stone, never more than the steepest face and a seam's cut apart.
          for (const [dx, dy] of [[1, 0], [0, 1]] as const) if (z(x + dx, y + dy) > 0) expect(Math.abs(z(x + dx, y + dy) - z(x, y)), `rock ${i} at ${x},${y}`).toBeLessThanOrEqual(R.slope[1] + R.seam + 1e-4);
          // Along a face the height changes by the same amount every pixel: so it does for near half the rock or more (the rest is ridges and seams).
          if (z(x - 1, y) === 0 || z(x + 1, y) === 0) continue;
          n++;
          if (Math.abs(z(x - 1, y) - 2 * z(x, y) + z(x + 1, y)) < 1e-4) flat++;
        }
      }
      expect(flat / n, `rock ${i}`).toBeGreaterThan(0.45);
      // Low and gentle: its foot at the edge height, its top not three pixels over that.
      expect(top(rock), `rock ${i}`).toBeLessThan(R.edge + 3);
      expect(top(rock), `rock ${i}`).toBeGreaterThan(R.edge + 1);
    }
  });

  it('keep crowns, crushed crowns, and roofs their own patterns too', () => {
    // A wood: leaves, pale tops, and the dark between crowns.
    for (const name of ['clump0', 'clump1', frameName.tree('broadleaf', 0), frameName.tree('conifer', 0), frameName.tree('birch', 0)]) {
      const wood = litPicture(LIT_SHEETS.clumps, name)!;
      expect(tones(wood).length, name).toBeGreaterThanOrEqual(3);
      expect(tones(wood)[2]![1], name).toBeGreaterThanOrEqual(4);
      expect(lean(wood, true), name).toBeLessThan(8);
    }
    expect(tones(litPicture(LIT_SHEETS.tiles, 'forest_flattened')!).length).toBeGreaterThanOrEqual(5);
    // A gabled roof: its tiles, the courses marked on them, and the capping along its ridge, which is its highest line.
    const roof = litPicture(LIT_SHEETS.tiles, frameName.structure('house', 0, 0, 0, false))!;
    const [tile, course, cap] = tones(roof).map(([c]) => c);
    expect(tones(roof)[2]![1]).toBeGreaterThanOrEqual(8);
    const capped = Array.from(roof.height).filter((_, i) => roof.rgba.slice(i * 4, i * 4 + 3).join(',') === cap);
    expect(Math.min(...capped)).toBeGreaterThan(HEIGHTS.building.ridge);
    expect([tile, course, cap].every((c) => c !== undefined)).toBe(true);
  });
});
