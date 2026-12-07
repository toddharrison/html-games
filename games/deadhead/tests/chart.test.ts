// The chart looked at closer (SPEC 18.3; the user, 2026-12-05): the view's zoom and slide, and what is under a
// point besides a system: a lane, a named piece of sky.

import { describe, expect, it } from 'vitest';
import { CHART_LAYERS, laneAt, portLabel, portPositions, regionAt, sectorFrame, SHOW_ALL, starGlare, systemAt, systemFrame, WHOLE } from '../src/render/map.ts';
import { TEXT } from '../src/content/text/text.ts';
import { newGame } from '../src/sim/newGame.ts';
import { PINS } from '../src/tools/pins.ts';

// Each test makes a game (a second or two here; the CI runner is up to five times slower): a minute each.
describe('the chart\'s view (SPEC 18.3)', { timeout: 60_000 }, () => {
  it('whole, it is the sheet as it was; zoomed, the middle stays put and the rest spreads; slid, everything moves', () => {
    const whole = sectorFrame(1000, 700);
    expect(whole).toMatchObject({ scale: 1, ox: 0, oy: 0, size: 1 });
    expect(sectorFrame(1000, 700, WHOLE)).toEqual(whole);
    const near = sectorFrame(1000, 700, { k: 4, x: 0, y: 0 });
    expect(near.ox + 500 * near.scale).toBe(500);
    expect(near.oy + 350 * near.scale).toBe(350);
    expect(near.scale).toBe(4);
    // Marks grow slower than the ground, so a closer look has room in it.
    expect(near.size).toBe(2);
    const slid = sectorFrame(1000, 700, { k: 4, x: 30, y: -20 });
    expect(slid.ox - near.ox).toBe(30);
    expect(slid.oy - near.oy).toBe(-20);
    expect(systemFrame(800, 600, { k: 2, x: 10, y: 5 })).toMatchObject({ cx: 410, cy: 305, scale: (600 / 2600) * 2 });
  });

  it('finds a system, a lane away from its ends, and nothing in the empty dark, at any zoom', () => {
    const s = newGame('chart-1').sector;
    for (const v of [WHOLE, { k: 3, x: 40, y: -25 }]) {
      const f = sectorFrame(1200, 800, v);
      const l = s.lanes.find((x) => x.charted >= 0)!;
      const a = s.systems[l.a]!;
      const b = s.systems[l.b]!;
      const at = (x: number, y: number) => [f.ox + x * f.scale, f.oy + y * f.scale] as const;
      const [mx, my] = at((a.x + b.x) / 2, (a.y + b.y) / 2);
      expect(laneAt(s, f, mx, my)).toBe(l.id);
      const [ax, ay] = at(a.x, a.y);
      expect(systemAt(s, f, ax, ay)).toBe(a.id);
      // At a lane's end the click is the system's.
      expect(laneAt(s, f, ax, ay)).toBe(-1);
      expect(laneAt(s, f, -500, -500)).toBe(-1);
    }
  });

  it('finds a piece of sky only once it has a name', () => {
    const s = newGame('chart-2').sector;
    const f = sectorFrame(1200, 800);
    const g = s.sky?.regions.find((x) => x.blobs.length > 0);
    if (!g) return;
    const o = g.blobs[0]!;
    const px = f.ox + o.x * f.scale;
    const py = f.oy + o.y * f.scale;
    const was = g.charted;
    g.charted = -1;
    expect(regionAt(s, f, px, py)).not.toBe(g.id);
    g.charted = 0;
    // The smallest named region there: this one, or one lying inside it.
    const hit = regionAt(s, f, px, py);
    expect(hit).toBeGreaterThanOrEqual(0);
    expect(s.sky!.regions[hit]!.charted).toBeGreaterThanOrEqual(0);
    g.charted = was;
  });

  it('every layer can be left off, and has its word', () => {
    for (const layer of CHART_LAYERS) {
      expect(SHOW_ALL[layer]).toBe(true);
      expect(TEXT[`map.layer.${layer}`], layer).toBeTruthy();
    }
    for (const k of ['map.whole', 'map.show', 'map.note.close', 'map.hoverLane', 'map.lane.head', 'map.lane.days', 'map.lane.crosses', 'map.lane.quiet', 'map.region.kind', 'map.hull.head', 'map.body.air', 'map.body.unsurveyed']) expect(TEXT[k], k).toBeTruthy();
    for (const why of ['scorched', 'thawed', 'locked', 'irradiated', 'molten', 'young', 'dead', 'frozen', 'cold']) expect(TEXT[`map.body.why.${why}`], why).toBeTruthy();
  });
});

describe('the worlds on the chart (SPEC 18.3, 5.10.3)', { timeout: 60_000 }, () => {
  it('every body is one kind to the eye, with a word for it, and a giant is drawn larger than a moon', async () => {
    const { looksKey, ringed, worldKind, worldRadius } = await import('../src/render/worlds.ts');
    const seen: Record<string, number> = {};
    for (const seed of ['chart-1', 'sky-20']) {
      const s = newGame(seed).sector;
      for (const b of s.bodies) {
        const k = worldKind(b);
        seen[k] = (seen[k] ?? 0) + 1;
        expect(TEXT[looksKey(b)], looksKey(b)).toBeTypeOf('string');
        // Rock that is not a world or a moon is the sky's to draw; a world or a moon never is.
        expect(k === 'rocks').toBe(b.kind !== 'world' && b.kind !== 'moon');
        if (b.quality === 'fair' && b.kind === 'world' && !b.why) expect(k).toBe('green');
        if (ringed(b)) expect(k).toBe('gas');
        if (b.kind === 'moon') expect(worldRadius(b)).toBeLessThan(7);
        if (k === 'gas') expect(worldRadius(b)).toBeGreaterThan(7);
      }
    }
    // Two sectors show most of what a sky can hold.
    expect(Object.keys(seen).length).toBeGreaterThanOrEqual(5);
  });
});

describe('a port\'s name in the system view (SPEC 18.3)', { timeout: 60_000 }, () => {
  /** Whether a name of `width` written as `portLabel` says lies across a disc. */
  const across = (at: ReturnType<typeof portLabel>, width: number, g: { x: number; y: number; r: number }) => {
    const x0 = at.align === 'left' ? at.x : at.align === 'right' ? at.x - width : at.x - width / 2;
    const dx = g.x - Math.max(x0, Math.min(g.x, x0 + width));
    const dy = g.y - Math.max(at.y - 9, Math.min(g.y, at.y + 3));
    return dx * dx + dy * dy <= g.r * g.r;
  };

  it('goes to the right of the mark, to the left when a star is there, below when one is on both sides', () => {
    const star = { x: 100, y: 100, r: 12 };
    expect(portLabel(300, 100, 80, [star])).toEqual({ x: 310, y: 104, align: 'left' });
    // A mark just left of the star: the name would start on it.
    expect(portLabel(88, 100, 80, [star])).toEqual({ x: 78, y: 104, align: 'right' });
    // A second star to the left as well: under both.
    const below = portLabel(88, 100, 80, [star, { x: 40, y: 100, r: 12 }]);
    expect(below.align).toBe('center');
    expect(below.y).toBeGreaterThan(112);
  });

  it('is written across no star in any system of a sector, at any zoom', () => {
    const sec = newGame(PINS.scene).sector;
    for (const view of [WHOLE, { k: 2, x: 0, y: 0 }, { k: 6, x: 0, y: 0 }]) {
      for (const sys of sec.systems) {
        const f = systemFrame(940, 480, view);
        const glare = starGlare(sec, sys.id, f);
        for (const q of portPositions(sec, sys.id, f)) {
          const width = sec.places[q.place]!.names.at(-1)!.name.length * 7;
          const at = portLabel(q.x, q.y, width, glare);
          for (const g of glare) expect(across(at, width, g), `${sec.places[q.place]!.names.at(-1)!.name}`).toBe(false);
        }
      }
    }
  });
});
