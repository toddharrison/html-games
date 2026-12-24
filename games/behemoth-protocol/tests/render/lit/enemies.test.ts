import { describe, expect, it, vi } from 'vitest';
import { LOOKS } from '../../../src/render/looks';
import { litPicture, litSheet, type LitPicture } from '../../../src/render/lit';
import { FAMILY } from '../../../src/render/lit/enemies';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf } from '../../../src/render/lit/old';
import { ENEMY_ART, LASER_TOWER } from '../../../src/render/oldPictures/placeholder';

/** The light tank, the infantry squad, the command jeep, and the heavy laser tower as lit pictures (render/lit/enemies.ts): what is particular to them. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/**
 * Stage 1's pictures, each pinned as it was when the families were cut apart: the user passed them.
 * Redraw one on purpose and its line here is recorded again (the failure prints the new value).
 */
const STAGE1: Record<string, string> = {
  lt_body: 'e076b95c',
  lt_wreck: '045511a2',
  lt_turret: '0aa8a34a',
  inf_1: '1054e377',
  inf_2: 'cd581d84',
  inf_3: '6fa0e687',
  inf_4: 'f5eb9004',
  jeep_body: 'ce1957ec',
  jeep_lit: '572a99da',
  jeep_wreck: '194c44a7',
  laser_body: '1e012322',
  laser_wreck: '132e9c12',
  laser_turret: 'ebfbdc8d',
};

/** The four enemy kinds in the family. */
const KINDS = ['lightTank', 'infantry', 'commandJeep', 'laserTower'] as const;

const pin = (p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under);
const top = (pic: LitPicture) => pic.height.reduce((a, b) => Math.max(a, b), 0);

describe('the four enemy kinds as lit pictures', () => {
  it('holds stage 1’s pictures and no others, each byte for byte what it was', () => {
    expect(FAMILY.pictures!().map(([key]) => key).sort()).toEqual(Object.keys(STAGE1).sort());
    expect(Object.fromEntries(Object.keys(STAGE1).map((key) => [key, pin(litPicture(key)!)]))).toEqual(STAGE1);
    expect(FAMILY.pending).toEqual([]);
  });

  it('holds every texture the four kinds use, but no pylon and no painted shadow: those two are exempt, each with its reason', () => {
    for (const kind of KINDS) {
      const art = ENEMY_ART[kind];
      const want = [art.body, art.turret?.key, art.wreck, art.blink?.lit].filter((k): k is string => !!k);
      if (art.squad) for (let n = 1; n <= art.squad.soldiers; n++) want.push(`${art.squad.prefix}${n}`);
      for (const k of want) expect(litPicture(k), `${kind}: ${k}`).toBeDefined();
    }
    const tall = ENEMY_ART.laserTower.tall!;
    for (const key of [tall.column, tall.shadow]) {
      expect(litPicture(key), key).toBeUndefined();
      expect(FAMILY.exempt[key], key).toBeTruthy();
    }
  });

  it('stands the laser tower’s head higher than everything else stage 1 drew', () => {
    const head = top(litPicture('laser_turret')!);
    expect(head).toBeCloseTo(LASER_TOWER.lift, 0);
    for (const key of Object.keys(STAGE1)) if (key !== 'laser_turret') expect(top(litPicture(key)!), key).toBeLessThan(head);
    // The Class II's tallest parts, and the temperate ground's: a pine, a house.
    for (const key of ['bh_turret', 'bh_barrel', 'wpn_autocannon']) expect(top(litPicture(key)!), key).toBeLessThan(head);
    const spring = litSheet('temperate', LOOKS.temperate.find((l) => l.id === 'spring')!);
    for (const name of ['t.conifer.0', 't.conifer.1', 't.broadleaf.0']) expect(top(spring.clumps.get(name)!), name).toBeLessThan(head);
    expect(top(spring.tiles.get('s.house.0.0.0')!)).toBeLessThan(head);
  });

  it('draws the laser tower from above: its head centred on its pivot, not lifted', () => {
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

  it("stands the laser tower's head on an open mast: four legs apart, each thick enough to throw a shadow that reads, up to the head's underside", () => {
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

  it("says where the head's underside is: open air under every pixel of it, and under nothing else of the four kinds", () => {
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
    for (const key of Object.keys(STAGE1)) if (key !== 'laser_turret') expect(litPicture(key)!.under, key).toBeUndefined();
  });

  it('stands the light tank, the soldier, and the jeep half as tall again as life', () => {
    expect(top(litPicture('lt_turret')!)).toBeCloseTo(7.5, 1);
    expect(top(litPicture('lt_body')!)).toBeCloseTo(4.5, 0);
    expect(top(litPicture('inf_4')!)).toBeCloseTo(5.4, 5);
    // The jeep's whip aerial, and under it its windscreen (all that is left standing of a wreck).
    expect(top(litPicture('jeep_body')!)).toBeCloseTo(9.75, 5);
    expect(top(litPicture('jeep_wreck')!)).toBeLessThan(4.8);
    expect(top(litPicture('jeep_wreck')!)).toBeGreaterThan(3);
    expect(HEIGHTS.laserTower.head).toBe(LASER_TOWER.lift);
  });
});
