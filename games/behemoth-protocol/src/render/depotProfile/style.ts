import type Phaser from 'phaser';
import type { ArmorKind } from '../../content/upgrades';
import { hex } from '../palette';
import { damageLevel } from '../../sim/damageLevel';
import { linePixels, type Box, type Mask } from './raster';

/**
 * The profile's colors and its pen. The display is dark blue-black with a faint grid; the machine's
 * structure is cyan line art with a teal halo (the glow: two flat bands, never a blur); each part
 * is filled and edged in its state's color, a healthy one in the structure's own cyan.
 */

/** A part's state at a glance: healthy, worn, critical (the HUD's red and critical both), or destroyed. */
export type Level = 'ok' | 'worn' | 'critical' | 'destroyed';

export function levelOf(frac: number): Level {
  const d = damageLevel(frac);
  return d === 'ok' ? 'ok' : d === 'amber' ? 'worn' : d === 'destroyed' ? 'destroyed' : 'critical';
}

/** A state's bands: its edge, a middle tone for detail, its fill, and the halo round it. */
interface Tone {
  line: string;
  mid: string;
  fill: string;
  halo: string;
}

export const TONES: Record<Level, Tone> = {
  ok: { line: '#5ff2ff', mid: '#2a8f9c', fill: '#0d3038', halo: '#17606c' },
  worn: { line: '#ffc24a', mid: '#a8761e', fill: '#3d2a0c', halo: '#4a3410' },
  critical: { line: '#ff5a3c', mid: '#b02e1c', fill: '#4a140d', halo: '#521a10' },
  destroyed: { line: '#5c6873', mid: '#333c44', fill: '#13181c', halo: '#0c1013' },
};

/** A critical part's edge flashes to this and back. */
const CRITICAL_FLASH = '#ffd0c4';

export const DIAG = {
  /** The display. */
  bg: '#070d12',
  grid: '#0e1a22',
  gridMajor: '#13242e',
  corner: '#2a6f7a',
  /** The machine's structure: cyan lines with a teal glow, over a dark hull. */
  line: '#5ff2ff',
  glow: '#17606c',
  hull: '#0a171d',
  rib: '#1b4f58',
  /** Leaders and tags. */
  leader: '#2f8f9c',
  tag: '#4fb8c4',
  /** Empty mounts and bays: a dashed outline. */
  empty: '#2f7f8a',
  /** Picked, under the pointer, and a fit for the item for sale. */
  select: '#ffffff',
  hover: '#c9d6e0',
  fits: '#e0ffff',
  /** Detail lit on any state: grade pips, a lens. */
  bright: '#e8fdff',
  /** The scan line's bands. */
  scan: '#bff8ff',
} as const;

/** `a` modulo `n`, never below 0 (the profile's pixels run negative). */
const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** Whether a pixel is one of a sparse scatter, the same every frame (one in about `n`). */
const speck = (x: number, y: number, n: number): boolean => (((x * 73856093) ^ (y * 19349663)) >>> 0) % n === 0;

/** Draws whole-pixel rectangles at an origin. */
export class Pen {
  constructor(
    private readonly g: Phaser.GameObjects.Graphics,
    private readonly ox: number,
    private readonly oy: number,
  ) {}

  runs(boxes: readonly Box[], color: string): void {
    this.g.fillStyle(hex(color), 1);
    for (const b of boxes) this.g.fillRect(this.ox + b.x, this.oy + b.y, b.w, b.h);
  }

  rect(x: number, y: number, w: number, h: number, color: string, alpha = 1): void {
    if (w > 0 && h > 0) this.g.fillStyle(hex(color), alpha).fillRect(this.ox + x, this.oy + y, w, h);
  }

  /**
   * A part filled with its state's color: the halo, the fill, the edge. A destroyed part is dark,
   * striped like a dead screen, and edged grey; a critical one's edge flashes. Returns the shape,
   * for the outline of a part picked or under the pointer.
   */
  part(m: Mask, level: Level, time: number): Mask {
    const t = TONES[level];
    this.runs(m.halo(), t.halo);
    this.runs(m.fill(), t.fill);
    if (level === 'destroyed') {
      this.runs(
        m.inner().flatMap((b) => Array.from({ length: b.h }, (_, j) => ({ x: b.x, y: b.y + j, w: b.w, h: 1 })).filter((r) => r.y % 2 === 0)),
        t.mid,
      );
    }
    this.runs(m.edge(), level === 'critical' && Math.floor(time * 2.5) % 2 === 1 ? CRITICAL_FLASH : t.line);
    return m;
  }

  /**
   * An armor plate in its kind's look (SPEC §5.7), in the display's manner: drawn as `part` draws it
   * (composite, and a lost plate of any kind, are just that), then a kind's face over its inside in
   * the state's tones, the edge and the halo untouched. Face-hardened: a plain slab darker than
   * composite's. Reactive: staggered bricks 3 by 2 with a pixel's gap. Ablative: a pale coat with soot
   * trailing aft (to the left) from the leading edge on every third row, and a few pits.
   */
  armor(m: Mask, level: Level, time: number, kind: ArmorKind | undefined): Mask {
    this.part(m, level, time);
    if (!kind || level === 'destroyed') return m;
    const t = TONES[level];
    // Its inside's pixels, and each row's leading (rightmost) one.
    const pixels: [number, number][] = [];
    const lead = new Map<number, number>();
    for (const b of m.inner()) {
      for (let y = b.y; y < b.y + b.h; y++) {
        for (let x = b.x; x < b.x + b.w; x++) pixels.push([x, y]);
        lead.set(y, Math.max(lead.get(y) ?? -Infinity, b.x + b.w - 1));
      }
    }
    const paint = (color: string, on: (x: number, y: number) => boolean, alpha = 1) => {
      this.g.fillStyle(hex(color), alpha);
      for (const [x, y] of pixels) if (on(x, y)) this.g.fillRect(this.ox + x, this.oy + y, 1, 1);
    };
    if (kind === 'faceHardened') {
      paint(DIAG.bg, () => true);
      paint(t.fill, () => true, 0.5);
    } else if (kind === 'reactive') {
      paint(t.mid, (x, y) => mod(y, 3) < 2 && mod(x + 2 * Math.floor(y / 3), 4) < 3);
    } else {
      paint(t.mid, () => true);
      paint(t.fill, (x, y) => (mod(y, 3) === 0 && x > lead.get(y)! - 2 - mod(y, 4)) || speck(x, y, 29));
    }
    return m;
  }

  /** Structure: the glow, a dark body if it's solid, and the cyan edge. */
  structure(m: Mask, body: string | null, edge: string = DIAG.line): void {
    this.runs(m.halo(), DIAG.glow);
    if (body) this.runs(m.inner(), body);
    this.runs(m.edge(), edge);
  }

  /** A rectangle's outline in dashes (empty mounts, empty bays, a fit), shifted by `phase` pixels so it can march. */
  dashed(b: Box, color: string, phase = 0, on = 2, off = 2): void {
    const period = on + off;
    const lit = (i: number) => (((i + phase) % period) + period) % period < on;
    this.g.fillStyle(hex(color), 1);
    // Round the edge clockwise, so the dashes run on round the corners.
    const pts: [number, number][] = [];
    for (let x = b.x; x < b.x + b.w; x++) pts.push([x, b.y]);
    for (let y = b.y + 1; y < b.y + b.h; y++) pts.push([b.x + b.w - 1, y]);
    for (let x = b.x + b.w - 2; x >= b.x; x--) pts.push([x, b.y + b.h - 1]);
    for (let y = b.y + b.h - 2; y > b.y; y--) pts.push([b.x, y]);
    pts.forEach(([x, y], i) => {
      if (lit(i)) this.g.fillRect(this.ox + x, this.oy + y, 1, 1);
    });
  }

  /**
   * A stepped line in dashes, by a pattern of lit and dark runs (the default is a drafting
   * centerline: long, gap, dot, gap), shifted by `phase` pixels so it can march.
   */
  dashLine(x0: number, y0: number, x1: number, y1: number, color: string, phase = 0, pattern: readonly number[] = [5, 2, 1, 2]): void {
    const period = pattern.reduce((a, b) => a + b, 0);
    this.g.fillStyle(hex(color), 1);
    let i = 0;
    linePixels(x0, y0, x1, y1, (x, y) => {
      let k = (((i++ - phase) % period) + period) % period;
      let lit = true;
      for (const run of pattern) {
        if (k < run) break;
        k -= run;
        lit = !lit;
      }
      if (lit) this.g.fillRect(this.ox + x, this.oy + y, 1, 1);
    });
  }

  /** Corner brackets round a box, `arm` pixels long. */
  brackets(b: Box, color: string, arm = 4): void {
    const a = Math.min(arm, Math.floor(b.w / 2), Math.floor(b.h / 2));
    const r = b.x + b.w - 1;
    const d = b.y + b.h - 1;
    for (const [x, y, sx, sy] of [
      [b.x, b.y, 1, 1],
      [r, b.y, -1, 1],
      [b.x, d, 1, -1],
      [r, d, -1, -1],
    ] as const) {
      this.rect(sx > 0 ? x : x - a + 1, y, a, 1, color);
      this.rect(x, sy > 0 ? y : y - a + 1, 1, a, color);
    }
  }
}
