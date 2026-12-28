import Phaser from 'phaser';
import type { Terrain, Tile } from '../../sim/terrain';
import { hashSeed } from '../../sim/rng';
import { MATERIALS } from '../../content/terrain';
import { TERRAIN_GEN } from '../../content/tuning';
import { GroundPainter, groundKey } from './ground';
import { RockHeights } from './rockHeights';
import { rockSteps, stepSheet } from '../lit/terrain/rock';
import { wreckSheet } from '../lit/terrain/roads';
import { lightPilot, lightQuality } from '../light/lightSwitch';
import { lookFor, lookPalette, type Look, type Pal } from '../looks';
import { lookSheets } from '../oldPictures/tileArt';
import { CLUMP, dryWreck, TILE, tileFrame, tileOverlay } from './tileFrames';

/** A bend's overlay, and a bridge's wreck on dry ground, lie on the ground: over the tiles, under everything that stands on them. */
const BEND_DEPTH = 0.2;
/** A step's band lies over the boulders (0.5): the taller one's foot, where it comes over the lower tile, is the band's face. */
const STEP_DEPTH = 0.55;

const CHUNK = TERRAIN_GEN.chunkCols;
/** Ground columns painted per frame for the chunk coming up next (all of a chunk in view at once). */
const PAINT_BUDGET = 4;

/** Water frame flips per second. */
const RIPPLE_RATE = 1.4;
/** Materials drawn with rounded corners (render/views/softEdges.ts), so their frame depends on their neighbors. */
const SOFT_MATS = new Set(['ice', 'thinIce', 'forest', 'hedgerow']);

interface Column {
  imgs: Phaser.GameObjects.Image[];
  frames: string[];
  /** What the painted ground depends on at each tile (`groundKey`), to notice it change. */
  keys: string[];
  /** Tree clumps over forest tiles, created on demand. */
  overlays: (Phaser.GameObjects.Image | null)[];
  overlayFrames: (string | null)[];
  /** The bands of the steps a rock tile lies at the foot of (`rockSteps`), and what they are, to notice them change. */
  steps: Phaser.GameObjects.Image[][];
  stepKeys: string[];
}

/**
 * Under the light, whether a tile's pictures are ground that things stand on, their heights lying on
 * the painted ground (a road, a bridge's deck, water, a crater, trees knocked flat: whatever the
 * hull drives over as if nothing were there), or stand on the ground themselves (a tree, a house, a
 * wall, a boulder).
 */
const isFloor = (t: Tile): boolean => MATERIALS[t.mat].obstacle[t.state] === 'none';

/**
 * Renders the visible window of the tile grid with a pool of images, one sim column (a screen
 * row, in the vertical view) at a time, over the open ground painted a chunk at a time
 * (render/views/ground.ts). Tile art isn't rotated, so its lighting stays screen-relative.
 *
 * Under the dynamic light (SPEC §11.5) it tells the pilot that its pictures never move, so their
 * heights are worked once (`LightPilot.still`), and has the ground painted with its heights, which
 * it hands over with each chunk's picture (`LightPilot.ground`). At every quality it has the pilot
 * give each rock tile its look's own boulder at the height the tile is drawn at
 * (render/views/rockHeights.ts, `LightPilot.vary`), and lays the bands of the steps between rock
 * tiles two heights or more apart (`rockSteps`).
 */
export class TerrainView {
  private readonly columns = new Map<number, Column>();
  /** Painted ground under each chunk in view, its texture key, what painted it, and whether it is drawn lit once (at off). */
  private readonly grounds = new Map<number, { img: Phaser.GameObjects.Image; key: string; painter: GroundPainter; once: boolean }>();
  /** Chunks being painted ahead of the view, and the next column each needs. */
  private readonly painting = new Map<number, { painter: GroundPainter; next: number }>();
  /** Painted chunks whose tiles changed in a way their ground shows (a wood gone, a bridge down): repainted. */
  private readonly stale = new Set<number>();
  /** The pilot for this page (its lit pictures at every quality, and the light where it is worked); null only without one. */
  private readonly light = lightPilot();
  /** How tall each tile of rock is drawn (a look only: render/views/rockHeights.ts). */
  private readonly rocks: RockHeights;

  /** The battle's look: its season or the like (SPEC §4.6 "Looks"). */
  readonly look: Look;
  private readonly pal: Pal;
  private readonly tiles: string;
  private readonly clumps: string;

  /** The battle's sheet of raised overlays (trees, cars, …), for what else draws from it (civilian cars under way). */
  get overlaySheet(): string {
    return this.clumps;
  }

  /** @param wanted a look id to use instead of the seed's (the `?look=` playtest shortcut). */
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly terrain: Terrain,
    wanted?: string,
  ) {
    // Each biome and look has its own sheets (SPEC §4.6: the biome sets the tile palette).
    this.look = lookFor(terrain.recipe.biome, terrain.seed, wanted);
    this.pal = lookPalette(terrain.recipe.biome, this.look);
    this.rocks = new RockHeights(terrain.seed, terrain.rows, terrain.recipe);
    ({ tiles: this.tiles, clumps: this.clumps } = lookSheets(scene, terrain.recipe.biome, this.look));
    // Drop every chunk's ground with the scene (a retry or the next battle starts a new view).
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const ci of [...this.grounds.keys()]) this.dropGround(ci);
      this.painting.clear();
    });
  }

  private readonly tileAt = (col: number, row: number) => this.terrain.tile(col, row);

  /**
   * @param left trailing edge of the frame (sim x); @param length frame length along travel;
   * @param time seconds, for the water ripple.
   */
  update(left: number, length: number, time: number): void {
    const c0 = Math.floor(left / TILE) - 1;
    const c1 = Math.floor((left + length) / TILE) + 1;

    const k0 = Math.floor(c0 / CHUNK);
    const k1 = Math.floor(c1 / CHUNK);
    for (const ci of this.grounds.keys()) if (ci < k0 || ci > k1 + 1) this.dropGround(ci);
    for (const ci of this.painting.keys()) if (ci < k0) this.painting.delete(ci);
    // Chunks in view are painted now; the next one up a few columns a frame.
    // A stale chunk is repainted a few columns a frame behind its old ground, then swapped in.
    for (const ci of this.stale) {
      if (this.painting.has(ci)) continue;
      this.stale.delete(ci);
      if (this.grounds.has(ci)) this.painting.set(ci, { painter: this.painter(ci), next: 0 });
    }
    for (let ci = k0; ci <= k1 + 1; ci++) {
      const fresh = !this.grounds.has(ci);
      if (fresh || this.painting.has(ci)) this.paintGround(ci, fresh && ci <= k1 ? CHUNK : PAINT_BUDGET);
    }
    // The dev console's quality lever, to off or back: the painted ground in view in the other colours.
    const once = lightQuality() === 'off';
    for (const g of this.grounds.values()) if (g.once !== once) this.colour(g, once);

    for (const [col, column] of this.columns) {
      if (col < c0 || col > c1) {
        column.imgs.forEach((i) => i.destroy());
        column.overlays.forEach((i) => i?.destroy());
        column.steps.forEach((bands) => bands.forEach((i) => i.destroy()));
        this.columns.delete(col);
      }
    }

    // Columns whose steps may have changed: come into view, or beside a tile whose overlay changed.
    const stepsDue = new Set<number>();
    for (let col = c0; col <= c1; col++) {
      let column = this.columns.get(col);
      if (!column) {
        column = { imgs: [], frames: [], keys: [], overlays: [], overlayFrames: [], steps: [], stepKeys: [] };
        for (let c = col - 1; c <= col + 1; c++) stepsDue.add(c);
        for (let row = 0; row < this.terrain.rows; row++) {
          // Sim tile (col, row) covers view x [row, row+1] and view y [-(col+1), -col] tiles.
          column.imgs.push(this.scene.add.image(row * TILE, -(col + 1) * TILE, this.tiles, 'clear').setOrigin(0, 0).setDepth(0).setVisible(false));
          column.frames.push('clear');
          column.overlays.push(null);
          column.overlayFrames.push(null);
          column.steps.push([]);
          column.stepKeys.push('');
        }
        this.columns.set(col, column);
      }
      for (let row = 0; row < this.terrain.rows; row++) {
        const t = this.terrain.tile(col, row);
        // Each tile ripples on its own beat, so the river shimmers rather than blinking in unison.
        const shimmer = Math.floor(time * RIPPLE_RATE + (hashSeed(col, row, 0x3a7e) & 7) / 8) & 1;
        // Craters, trenches, bridges, roads, water, woods, and hedges are drawn by what's round them (a piece of a
        // big crater, a trench's run, a span's edges, a road's bend, rounded corners).
        const placed = t && (SOFT_MATS.has(t.mat) || t.mat === 'crater' || t.mat === 'trench' || t.mat === 'bridge' || t.mat === 'lightBridge' || t.mat === 'railBridge' || t.mat === 'tunnel' || (t.mat === 'road' && !t.art));
        const around = placed ? { seed: this.terrain.seed, col, row, tile: this.tileAt } : undefined;
        const frame = t ? tileFrame(t, shimmer, around) : 'clear';
        const key = groundKey(t);
        if (column.keys[row] !== key) {
          // Changed under a painted chunk (not just come into view): repaint it, and its neighbor
          // where the fringe crosses the seam.
          if (column.keys[row] !== undefined) {
            const ci = Math.floor(col / CHUNK);
            this.stale.add(ci);
            if (col - ci * CHUNK === 0) this.stale.add(ci - 1);
            if (col - ci * CHUNK === CHUNK - 1) this.stale.add(ci + 1);
          }
          column.keys[row] = key;
        }
        if (column.frames[row] !== frame) {
          column.frames[row] = frame;
          // Open ground is the painted layer underneath: skip drawing its see-through tile.
          column.imgs[row]!.setFrame(frame).setVisible(frame !== 'clear');
          if (t) this.light?.still(column.imgs[row]!, isFloor(t));
        }
        // A bridge fallen onto dry or frozen ground lies over that ground's own frame.
        const overlay = t ? (tileOverlay(t, around) ?? dryWreck(t)) : null;
        if (column.overlayFrames[row] !== overlay) {
          column.overlayFrames[row] = overlay;
          column.overlays[row]?.destroy();
          const made = overlay ? this.makeOverlay(col, row, overlay) : null;
          // A boulder is given its look's own picture at the height its tile is drawn at, at every quality.
          if (made && overlay!.startsWith('boulder')) this.light?.vary(made, this.rocks.levelAt(col, row));
          column.overlays[row] = made;
          if (t && made) this.light?.still(made, isFloor(t));
          for (let c = col - 1; c <= col + 1; c++) stepsDue.add(c);
        }
      }
    }
    for (const col of stepsDue) this.steps(col);
  }

  /** Whether a tile is rock standing whole (its boulder drawn), and so has a height a step is drawn by. */
  private standing(col: number, row: number): boolean {
    const t = this.terrain.tile(col, row);
    return t?.mat === 'rock' && !!tileOverlay(t)?.startsWith('boulder');
  }

  /**
   * The bands of the steps each rock tile of a column lies at the foot of (`rockSteps`): made, and
   * let go, as the rock round them stands or falls; at every quality, where the pilot has made the
   * look's bands (not in the terrain preview).
   */
  private steps(col: number): void {
    const column = this.columns.get(col);
    const sheet = `${this.terrain.recipe.biome}_${this.look.id}`;
    if (!column || !this.light || !this.scene.textures.exists(stepSheet(sheet))) return;
    for (let row = 0; row < this.terrain.rows; row++) {
      const bands = this.standing(col, row) ? rockSteps(sheet, col, row, this.rocks.levelAt(col, row), (dc, dr) => (this.standing(col + dc, row + dr) ? this.rocks.levelAt(col + dc, row + dr) : -1)) : [];
      const key = bands.map((b) => `${b.frame}${b.flipX}${b.flipY}`).join();
      if (column.stepKeys[row] === key) continue;
      column.stepKeys[row] = key;
      column.steps[row]!.forEach((i) => i.destroy());
      column.steps[row] = bands.map((b) => {
        const img = this.scene.add.image(row * TILE + b.x, -(col + 1) * TILE + b.y, b.key, b.frame).setOrigin(0, 0).setFlip(b.flipX, b.flipY).setDepth(STEP_DEPTH);
        this.light!.still(img, false);
        return img;
      });
    }
  }

  /** A painter for chunk `ci`'s ground: with its heights, under the light. */
  private painter(ci: number): GroundPainter {
    return new GroundPainter(this.terrain, this.look, this.pal, ci, CHUNK, TILE, { lit: !!this.light });
  }

  /**
   * Paint up to `budget` more columns of chunk `ci`'s open ground; once it's all painted, it becomes a
   * texture of its own under the tiles.
   */
  private paintGround(ci: number, budget: number): void {
    if (!this.terrain.tile(ci * CHUNK, 0)) return;
    let job = this.painting.get(ci);
    if (!job) {
      job = { painter: this.painter(ci), next: 0 };
      this.painting.set(ci, job);
    }
    // The top column's fringes come from the next chunk: it waits until the world has made it (by
    // then this chunk is still above the frame).
    const last = this.terrain.tile((ci + 1) * CHUNK, 0) ? CHUNK : CHUNK - 1;
    const end = Math.min(last, job.next + budget);
    for (; job.next < end; job.next++) job.painter.paintColumn(job.next);
    if (job.next < CHUNK) return;
    this.painting.delete(ci);

    const { painter } = job;
    const key = `ground_${ci}`;
    // A repaint replaces the chunk's old ground.
    this.dropGround(ci);
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    if (!this.scene.textures.createCanvas(key, painter.width, painter.height)) return;
    const img = this.scene.add
      .image(0, -(ci + 1) * CHUNK * TILE, key)
      .setOrigin(0, 0)
      .setDepth(-0.5);
    const g = { img, key, painter, once: false };
    this.colour(g, lightQuality() === 'off');
    this.grounds.set(ci, g);
    if (painter.heights) this.light?.ground(img, painter.heights, painter.width);
  }

  /** A chunk's painted ground into its texture: as painted, or at off (`once`) lit once by the fixed light (`LightPilot.groundOnce`). */
  private colour(g: { key: string; painter: GroundPainter; once: boolean }, once: boolean): void {
    const { painter } = g;
    const tex = this.scene.textures.get(g.key) as Phaser.Textures.CanvasTexture;
    const pixels = once && this.light && painter.heights ? this.light.groundOnce(painter.pixels, painter.heights, painter.width) : painter.pixels;
    tex.getContext().putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, painter.width, painter.height), 0, 0);
    tex.refresh();
    g.once = once;
  }

  private dropGround(ci: number): void {
    const g = this.grounds.get(ci);
    if (!g) return;
    g.img.destroy();
    this.scene.textures.remove(g.key);
    this.grounds.delete(ci);
  }

  private makeOverlay(col: number, row: number, frame: string): Phaser.GameObjects.Image | null {
    // A bridge's wreck on dry ground: square on its tile, from the look's sheet of them, where the light pilot has made it (not in the terrain preview).
    if (frame.startsWith('dry_')) {
      const key = wreckSheet(`${this.terrain.recipe.biome}_${this.look.id}`);
      return this.scene.textures.exists(key) ? this.scene.add.image(row * TILE, -(col + 1) * TILE, key, frame).setOrigin(0, 0).setDepth(BEND_DEPTH) : null;
    }
    // A bend's curve: the tile and half a tile either side of it.
    if (frame.startsWith('bend.')) {
      return this.scene.add
        .image(row * TILE - TILE / 2, -(col + 1) * TILE, this.clumps, frame)
        .setOrigin(0, 0)
        .setDepth(BEND_DEPTH);
    }
    // Jitter each clump a little so the forest edge is ragged rather than a grid. Offsets are whole
    // pixels and the top-left corner is placed directly: a half-pixel position makes the sprite
    // flicker between two pixels as the view scrolls.
    // Parked cars sit square in their bay.
    const h = frame.startsWith('c.') ? 0 : hashSeed(col, row, 0xc1);
    const jx = h ? (h & 3) - 2 : 0;
    const jy = h ? ((h >> 2) & 3) - 2 : 0;
    const flip = ((h >> 4) & 1) === 1;
    const half = Math.floor(CLUMP / 2);
    return this.scene.add
      .image(Math.round((row + 0.5) * TILE) - half + jx, Math.round(-(col + 0.5) * TILE) - half + jy, this.clumps, frame)
      .setOrigin(0, 0)
      .setFlipX(flip)
      .setDepth(0.5);
  }
}
