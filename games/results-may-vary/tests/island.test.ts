// The placeholder island (SPEC 5.1, 5.2, 5.8's "the start fits"): the same seed gives the same island; SPEC 5.1's
// sizes and the site's guarantees (sim/island/site.ts) over fixed seeds; the order of the processes shows in the
// rock; and generation rolls no stream but the island's and the wildlife's.

import { hashValue } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { CELL, CELL_KINDS, solidKind } from '../src/content/cells.ts';
import { TEXT } from '../src/content/text/index.ts';
import { makeIsland } from '../src/sim/island/index.ts';
import { STREAMS, streamsFor } from '../src/sim/rng.ts';
import { kindAt, type World } from '../src/sim/world.ts';

const island = (seed: string): World => makeIsland(seed, streamsFor(seed));
const SEEDS = Array.from({ length: 25 }, (_, i) => `island-${i + 1}`);
const WORLDS = SEEDS.map(island);

/** Each column's top solid cell. */
function tops(w: World): number[] {
  const out: number[] = [];
  for (let x = 0; x < w.w; x++) {
    let y = 0;
    while (y < w.h - 1 && !solidKind(kindAt(w, x, y))) y++;
    out.push(y);
  }
  return out;
}

describe('the same seed gives the same island', () => {
  it('cell for cell, and two seeds give two islands', () => {
    expect(hashValue(island('same-1'))).toBe(hashValue(island('same-1')));
    expect(hashValue(island('same-1').cells)).not.toBe(hashValue(island('same-2').cells));
  });

  it('rolls no stream but the island and the wildlife', () => {
    const rng = streamsFor('streams-1');
    const before = streamsFor('streams-1');
    makeIsland('streams-1', rng);
    for (const name of STREAMS) {
      if (name === 'island' || name === 'wildlife') expect(rng[name], name).not.toEqual(before[name]);
      else expect(rng[name], name).toEqual(before[name]);
    }
  });
});

describe("SPEC 5.1's sizes", () => {
  SEEDS.forEach((seed, i) => {
    it(seed, () => {
      const w = WORLDS[i]!;
      expect([w.w, w.h, w.seaRow]).toEqual([192, 108, 52]);
      const top = tops(w);
      const land = top.map((y, x) => (y <= w.seaRow ? x : -1)).filter((x) => x >= 0);
      const west = land[0]!;
      const east = land[land.length - 1]!;
      expect(east - west + 1, 'width at the sea line').toBeGreaterThanOrEqual(110);
      expect(east - west + 1, 'width at the sea line').toBeLessThanOrEqual(150);
      for (let x = 0; x < 12; x++) {
        expect(kindAt(w, x, w.seaRow), `open sea at ${x}`).toBe(CELL.sea);
        expect(kindAt(w, w.w - 1 - x, w.seaRow), `open sea at ${w.w - 1 - x}`).toBe(CELL.sea);
      }
      const summit = w.seaRow - Math.min(...top);
      expect(summit).toBeGreaterThanOrEqual(30);
      expect(summit).toBeLessThanOrEqual(40);
      // The magma body: its box's size, its top under the sea line, under the vent.
      const m = w.site.magma;
      expect(2 * m.rx + 1).toBeGreaterThanOrEqual(30);
      expect(2 * m.rx + 1).toBeLessThanOrEqual(50);
      expect(2 * m.ry + 1).toBeGreaterThanOrEqual(10);
      expect(2 * m.ry + 1).toBeLessThanOrEqual(16);
      expect(m.cy - m.ry - w.seaRow).toBeGreaterThanOrEqual(36);
      expect(m.cy - m.ry - w.seaRow).toBeLessThanOrEqual(44);
      expect(Math.abs(w.site.vent - m.cx)).toBeLessThanOrEqual(m.rx);
      expect(kindAt(w, m.cx, m.cy)).toBe(CELL.magma);
      expect(w.site.surface).toEqual(top);
    });
  });
});

describe("the site's guarantees (sim/island/site.ts)", () => {
  SEEDS.forEach((seed, i) => {
    it(seed, () => {
      const w = WORLDS[i]!;
      const { tube, cave, surface } = w.site;
      const open = (x: number, y: number) => !solidKind(kindAt(w, x, y));
      const rock = (x: number, y: number) => solidKind(kindAt(w, x, y)) && kindAt(w, x, y) !== CELL.magma;
      expect(tube.w).toBeGreaterThanOrEqual(20);
      expect(tube.w).toBeLessThanOrEqual(40);
      expect([2, 3]).toContain(tube.h);
      const floor = tube.y + tube.h;
      expect(w.seaRow - floor, 'floor over the sea line').toBeGreaterThanOrEqual(4);
      for (let x = tube.x; x < tube.x + tube.w; x++) {
        for (let y = tube.y; y < floor; y++) expect(kindAt(w, x, y), `tube open at ${x},${y}`).toBe(CELL.air);
        expect(rock(x, floor), `floor at ${x}`).toBe(true);
        expect(rock(x, tube.y - 1) && rock(x, tube.y - 2), `roof at ${x}`).toBe(true);
        expect(tube.y - surface[x]!, `cover at ${x}`).toBeGreaterThanOrEqual(3);
        expect(tube.y - surface[x]!, `cover at ${x}`).toBeLessThanOrEqual(25);
      }
      for (let x = tube.x - 10; x < tube.x + tube.w + 10; x++) for (let y = floor; y < floor + 8; y++) expect(rock(x, y), `under the tube at ${x},${y}`).toBe(true);
      expect(cave.w).toBeGreaterThanOrEqual(5);
      expect(cave.h).toBeGreaterThanOrEqual(3);
      for (let x = cave.x; x < cave.x + cave.w; x++) {
        for (let y = cave.y; y < cave.y + cave.h; y++) expect(open(x, y), `cave open at ${x},${y}`).toBe(true);
        expect(rock(x, cave.y - 1), `cave roof at ${x}`).toBe(true);
      }
      // Above the water at the sea line, so its floor (the water) is lower than the tube's.
      expect(cave.y + cave.h).toBe(w.seaRow);
      expect(w.seaRow).toBeGreaterThan(floor);
      const mouthEast = kindAt(w, cave.x + cave.w, w.seaRow) === CELL.sea && open(cave.x + cave.w, w.seaRow - 1);
      const mouthWest = kindAt(w, cave.x - 1, w.seaRow) === CELL.sea && open(cave.x - 1, w.seaRow - 1);
      expect(mouthEast || mouthWest, 'the cave opens on the sea').toBe(true);
      const landward = mouthEast ? cave.x : cave.x + cave.w - 1;
      expect(Math.min(Math.abs(landward - tube.x), Math.abs(landward - (tube.x + tube.w - 1)))).toBeLessThanOrEqual(30);
    });
  });
});

describe('the order of the processes shows in the rock (SPEC 5.2)', () => {
  it('pillow basalt at the bottom, under everything but the magma', () => {
    for (const w of WORLDS) {
      for (let x = 0; x < w.w; x++) expect([CELL.pillowBasalt, CELL.magma]).toContain(kindAt(w, x, w.h - 1));
      // The magma body lies in the old seafloor: pillow basalt or dikes round it, never the later pile.
      const m = w.site.magma;
      for (let x = m.cx - m.rx - 1; x <= m.cx + m.rx + 1; x++) expect([CELL.pillowBasalt, CELL.dike, CELL.magma]).toContain(kindAt(w, x, m.cy + m.ry + 1));
    }
  });

  it('the magma body fills its box, fed from below, its roof uneven, and the dikes leave from its high points', () => {
    for (const w of WORLDS) {
      const m = w.site.magma;
      const top = m.cy - m.ry;
      const bottom = m.cy + m.ry;
      const melt = (x: number, y: number) => kindAt(w, x, y) === CELL.magma;
      // Edge to edge and top to bottom of the box, nothing above it or beside it; only the feeder below it.
      const span = (x: number) => Array.from({ length: bottom - top + 1 }, (_, i) => top + i).some((y) => melt(x, y));
      expect(span(m.cx - m.rx) && span(m.cx + m.rx), 'reaches both sides').toBe(true);
      expect(Array.from({ length: 2 * m.rx + 1 }, (_, i) => m.cx - m.rx + i).some((x) => melt(x, top)), 'reaches the top').toBe(true);
      for (let y = 0; y < top; y++) for (let x = 0; x < w.w; x++) expect(melt(x, y), `magma above the box at ${x},${y}`).toBe(false);
      for (let y = top; y <= bottom; y++) expect(melt(m.cx - m.rx - 1, y) || melt(m.cx + m.rx + 1, y), `magma beside the box at row ${y}`).toBe(false);
      expect(Array.from({ length: 2 * m.rx + 1 }, (_, i) => m.cx - m.rx + i).some((x) => melt(x, w.h - 1)), 'a feeder from below').toBe(true);
      // The roof: each column's first melt. Not an ellipse's: somewhere it rises again going out from the vent.
      const roof = (x: number) => {
        let y = top;
        while (y <= bottom && !melt(x, y)) y++;
        return y;
      };
      let again = false;
      for (const side of [-1, 1]) for (let d = 1; d <= m.rx; d++) if (roof(w.site.vent + side * d) < roof(w.site.vent + side * (d - 1))) again = true;
      expect(again, 'the roof rises again away from the vent').toBe(true);
      // Every dike's foot is on a high point of the roof: within a row of the highest roof 4 columns either way.
      let feet = 0;
      for (let y = 0; y < w.h - 1; y++) {
        for (let x = 0; x < w.w; x++) {
          if (kindAt(w, x, y) !== CELL.dike || !melt(x, y + 1)) continue;
          feet++;
          const near = Math.min(...[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((d) => roof(x + d)));
          expect(roof(x), `dike foot at ${x}`).toBeLessThanOrEqual(near + 1);
        }
      }
      expect(feet).toBeGreaterThan(0);
    }
  });

  it('the magma body under the vent, with the vent’s dike rising from it to the crater floor', () => {
    for (const w of WORLDS) {
      const { vent, magma, surface } = w.site;
      let y = surface[vent]!;
      expect(kindAt(w, vent, y), 'a dike at the crater floor').toBe(CELL.dike);
      while (kindAt(w, vent, y) === CELL.dike) y++;
      expect(kindAt(w, vent, y), 'the dike reaches the magma').toBe(CELL.magma);
      expect(y).toBeLessThanOrEqual(magma.cy);
    }
  });

  it('every dike rises from the magma body: each dike cell has dike or magma below it, or leans a column', () => {
    for (const w of WORLDS) {
      for (let y = 0; y < w.h - 1; y++) {
        for (let x = 0; x < w.w; x++) {
          if (kindAt(w, x, y) !== CELL.dike) continue;
          const below = [x - 1, x, x + 1].map((xx) => kindAt(w, xx, y + 1));
          // A dike passes through rock only, so where it crossed a tube or a cave it may stand over air.
          expect(below.some((k) => k === CELL.dike || k === CELL.magma || k === CELL.air), `dike at ${x},${y}`).toBe(true);
        }
      }
    }
  });

  it('the crater at the summit: a bowl at the vent lower than the rims either side', () => {
    for (const w of WORLDS) {
      const { vent, surface, fumaroles } = w.site;
      const rimW = Math.min(...surface.slice(vent - 12, vent));
      const rimE = Math.min(...surface.slice(vent + 1, vent + 13));
      expect(surface[vent]!).toBeGreaterThan(rimW);
      expect(surface[vent]!).toBeGreaterThan(rimE);
      expect(Math.min(rimW, rimE)).toBeLessThanOrEqual(Math.min(...surface) + 8);
      expect(fumaroles!.length).toBeGreaterThan(0);
      for (const f of fumaroles!) expect(kindAt(w, f.x, f.y + 1)).toBe(CELL.dike);
    }
  });

  it('coral only near the sea line, and sand at the shore', () => {
    for (const w of WORLDS) {
      for (let y = 0; y < w.h; y++) {
        for (let x = 0; x < w.w; x++) {
          if (kindAt(w, x, y) !== CELL.coral) continue;
          expect(y - w.seaRow, `coral at ${x},${y}`).toBeGreaterThan(0);
          expect(y - w.seaRow, `coral at ${x},${y}`).toBeLessThanOrEqual(6);
        }
      }
      const top = tops(w);
      const land = top.map((y, x) => (y < w.seaRow ? x : -1)).filter((x) => x >= 0);
      // Sand within a few columns of one shore or the other.
      const sandy = (from: number, step: number) => {
        for (let i = 0; i < 10; i++) {
          const x = from + step * i;
          if (kindAt(w, x, top[x]!) === CELL.sand) return true;
        }
        return false;
      };
      expect(sandy(land[0]!, 1) || sandy(land[land.length - 1]!, -1), 'sand at a shore').toBe(true);
    }
  });

  it('coral grows off some shores', () => {
    const withReef = WORLDS.filter((w) => w.cells.includes(CELL.coral)).length;
    expect(withReef).toBeGreaterThan(WORLDS.length / 2);
  });
});

describe('the names for hover (SPEC 19.3)', () => {
  it('every solid kind has its rock name, and the sea its own', () => {
    for (const [code, name] of CELL_KINDS.entries()) if (solidKind(code)) expect(TEXT[`island.rock.${name}`], name).toBeTruthy();
    expect(TEXT['island.sea']).toBe('sea water');
    expect(TEXT['island.rock.basalt']).toBe('basalt');
    expect(TEXT['island.rock.pillowBasalt']).toBe('pillow basalt');
  });
});
