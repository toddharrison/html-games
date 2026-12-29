import Phaser from 'phaser';
import type { Terrain, Tile } from '../../sim/terrain';
import { hashSeed } from '../../sim/rng';
import { MATERIALS } from '../../content/terrain';
import { TERRAIN_GEN } from '../../content/tuning';
import { GroundPainter, groundKey } from './ground';
import { RockHeights } from './rockHeights';
import { rockSteps, stepSheet } from '../lit/terrain/rock';
import { wreckSheet } from '../lit/terrain/roads';
import { cuttingSheet } from '../lit/terrain/cutting';
import { overpassSheet } from '../lit/terrain/overpass';
import { lightPilot, lightQuality } from '../light/lightSwitch';
import { lookFor, lookPalette, type Look, type Pal } from '../looks';
import { lookSheets } from '../oldPictures/tileArt';
import { CLUMP, dryWreck, TILE, tileFrame, tileOverlay } from './tileFrames';
import { cutLay, cuttingColumns } from './cuttingPieces';
import { DECK_DEPTH, overpassColumns, ovLay } from './overpassPieces';

/** A bend's overlay, and a bridge's wreck on dry ground, lie on the ground: over the tiles, under everything that stands on them. */
const BEND_DEPTH = 0.2;
/** A step's band lies over the boulders (0.5): the taller one's foot, where it comes over the lower tile, is the band's face. */
const STEP_DEPTH = 0.55;
/** A cutting's floor under a deck over it: over the painted ground, under the tiles. */
const UNDER_DEPTH = -0.25;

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
  /** A cutting's floor laid under a deck over it, created on demand. */
  unders: (Phaser.GameObjects.Image | null)[];
  underFrames: (string | null)[];
  /** An overpass's deck over its tile, at the deck's depth, created on demand. */
  decks: (Phaser.GameObjects.Image | null)[];
  deckFrames: (string | null)[];
  /** The bands of the steps a rock tile lies at the foot of (`rockSteps`), and what they are, to notice them change. */
  steps: Phaser.GameObjects.Image[][];
  stepKeys: string[];
}

/**
 * Whether a tile's pictures are ground that things stand on, their heights lying on
 * the painted ground (a road, a bridge's deck, water, a crater, trees knocked flat: whatever the
 * hull drives over as if nothing were there), or stand on the ground themselves (a tree, a house, a
 * wall, a boulder).
 */
const isFloor = (t: Tile): boolean => MATERIALS[t.mat].obstacle[t.state] === 'none';
/**
 * The materials that are a bridge's deck, standing: a unit with any part over a deck's open air (or
 * near its end, along its road) stands on the deck's level, all of it, and that level is carried flat
 * past the deck's side edges, so the part of its shadow past an edge falls from the deck's height,
 * further out than on level ground (render/light/pilot.ts `still`, render/light/heights.ts `Placing.deck`).
 */
const DECKS: ReadonlySet<Tile['mat']> = new Set(['bridge', 'lightBridge', 'railBridge', 'footbridge']);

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
  /** The pilot for this page (its lit pictures at every quality, and the light where it is worked). */
  private readonly light = lightPilot()!;
  /** How tall each tile of rock is drawn (a look only: render/views/rockHeights.ts). */
  private readonly rocks: RockHeights;

  /** The battle's look: its season or the like (SPEC §4.6 "Looks"). */
  readonly look: Look;
  private readonly pal: Pal;
  private readonly tiles: string;
  private readonly clumps: string;
  /** The look's sheet of a city's rail cuttings (render/lit/terrain/cutting.ts), and which columns are a cutting's. */
  private readonly cutting: string;
  private readonly cut: ReturnType<typeof cuttingColumns>;
  /** The look's sheet of a city's overpasses (render/lit/terrain/overpass.ts), and which columns are an overpass's. */
  private readonly overpass: string;
  private readonly ov: ReturnType<typeof overpassColumns>;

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
    this.cutting = cuttingSheet(`${terrain.recipe.biome}_${this.look.id}`);
    this.cut = cuttingColumns(this.tileAt, terrain.rows);
    this.overpass = overpassSheet(`${terrain.recipe.biome}_${this.look.id}`);
    this.ov = overpassColumns(this.tileAt, terrain.rows);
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
        column.unders.forEach((i) => i?.destroy());
        column.decks.forEach((i) => i?.destroy());
        column.steps.forEach((bands) => bands.forEach((i) => i.destroy()));
        this.columns.delete(col);
      }
    }

    // Columns whose steps may have changed: come into view, or beside a tile whose overlay changed.
    const stepsDue = new Set<number>();
    for (let col = c0; col <= c1; col++) {
      let column = this.columns.get(col);
      if (!column) {
        column = { imgs: [], frames: [], keys: [], overlays: [], overlayFrames: [], unders: [], underFrames: [], decks: [], deckFrames: [], steps: [], stepKeys: [] };
        for (let c = col - 1; c <= col + 1; c++) stepsDue.add(c);
        for (let row = 0; row < this.terrain.rows; row++) {
          // Sim tile (col, row) covers view x [row, row+1] and view y [-(col+1), -col] tiles.
          column.imgs.push(this.scene.add.image(row * TILE, -(col + 1) * TILE, this.tiles, 'clear').setOrigin(0, 0).setDepth(0).setVisible(false));
          column.frames.push('clear');
          column.overlays.push(null);
          column.overlayFrames.push(null);
          column.unders.push(null);
          column.underFrames.push(null);
          column.decks.push(null);
          column.deckFrames.push(null);
          column.steps.push([]);
          column.stepKeys.push('');
        }
        this.columns.set(col, column);
      }
      for (let row = 0; row < this.terrain.rows; row++) {
        const t = this.terrain.tile(col, row);
        // Each tile ripples on its own beat, so the river shimmers rather than blinking in unison.
        const shimmer = Math.floor(time * RIPPLE_RATE + (hashSeed(col, row, 0x3a7e) & 7) / 8) & 1;
        // Craters, trenches, bridges, roads, water, woods, hedges, a cutting, and an overpass are drawn by what's round them (a piece
        // of a big crater, a trench's run, a span's edges, a road's bend, rounded corners, a cutting's walls, an overpass's ramps and ends).
        const placed = t && (SOFT_MATS.has(t.mat) || t.mat === 'crater' || t.mat === 'trench' || t.mat === 'bridge' || t.mat === 'lightBridge' || t.mat === 'railBridge' || t.mat === 'tunnel' || t.mat === 'cutting' || t.mat === 'overpass' || t.mat === 'overpassRamp' || t.sunk === 'overpass' || (t.mat === 'road' && !t.art));
        const around = placed ? { seed: this.terrain.seed, col, row, tile: this.tileAt } : undefined;
        // A rail cutting's tile lays its piece from the look's cutting sheet, and an overpass's from its sheet, where the light pilot has made them (every battle, and the terrain preview).
        const lay = t && around && this.scene.textures.exists(this.cutting) ? cutLay(t, around, this.cut) : null;
        const ov = t && around && this.scene.textures.exists(this.overpass) ? ovLay(t, around, this.ov) : null;
        const frame = lay?.tile ?? ov?.tile ?? (t ? tileFrame(t, shimmer, around) : 'clear');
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
        const was = column.frames[row]!;
        if (was !== frame) {
          column.frames[row] = frame;
          // Open ground is the painted layer underneath: skip drawing its see-through tile. A cutting's piece and an overpass's are on their own sheets.
          const img = column.imgs[row]!;
          if (this.sheetOf(frame) === this.sheetOf(was)) img.setFrame(frame);
          else img.setTexture(this.sheetOf(frame), frame);
          img.setVisible(frame !== 'clear');
          // A bridge's deck (over water, a dry bed, ice, or a cutting): a unit partly on it stands on the deck's level, all of
          // it, and its shadow past the deck's side edge falls from the deck's height (`DECKS`). Under an
          // overpass's deck, the boulevard's road is a road, which things stand on, as any is (the deck is heavy to the hull).
          if (t) this.light.still(img, DECKS.has(t.mat) ? 'deck' : t.mat === 'overpass' || isFloor(t));
        }
        // A cutting's floor under a deck over it, seen through the deck's holes and under its rail.
        const under = lay?.under ?? null;
        if (column.underFrames[row] !== under) {
          column.underFrames[row] = under;
          column.unders[row]?.destroy();
          const made = under ? this.scene.add.image(row * TILE, -(col + 1) * TILE, this.cutting, under).setOrigin(0, 0).setDepth(UNDER_DEPTH) : null;
          if (made) this.light.still(made, true);
          column.unders[row] = made;
        }
        // An overpass's deck over its tile, drawn over the units under it: standing, with open air under it, never a floor or a
        // bridge's deck to the light (nothing under it is lifted onto it), and covered by what is drawn over it (the hull).
        const deck = ov?.over ?? null;
        if (column.deckFrames[row] !== deck) {
          column.deckFrames[row] = deck;
          column.decks[row]?.destroy();
          const made = deck ? this.scene.add.image(row * TILE, -(col + 1) * TILE, this.overpass, deck).setOrigin(0, 0).setDepth(DECK_DEPTH) : null;
          if (made) this.light.still(made, 'over');
          column.decks[row] = made;
        }
        // A bridge fallen onto dry or frozen ground lies over that ground's own frame; in a cutting, kept off its wall; at an overpass's end, inside the curb.
        const overlay = t ? (lay ? lay.over : ov ? ov.wreck : (tileOverlay(t, around) ?? dryWreck(t))) : null;
        if (column.overlayFrames[row] !== overlay) {
          column.overlayFrames[row] = overlay;
          column.overlays[row]?.destroy();
          const made = overlay ? this.makeOverlay(col, row, overlay) : null;
          // A boulder is given its look's own picture at the height its tile is drawn at, at every quality.
          if (made && overlay!.startsWith('boulder')) this.light.vary(made, this.rocks.levelAt(col, row));
          column.overlays[row] = made;
          // The abutment's broken end at a fallen overpass's end stands, whatever the rubble round it.
          if (t && made) this.light.still(made, !ov?.stands && isFloor(t));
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
   * look's bands (every battle, and the terrain preview, which is drawn as a battle at off).
   */
  private steps(col: number): void {
    const column = this.columns.get(col);
    const sheet = `${this.terrain.recipe.biome}_${this.look.id}`;
    if (!column || !this.scene.textures.exists(stepSheet(sheet))) return;
    for (let row = 0; row < this.terrain.rows; row++) {
      const bands = this.standing(col, row) ? rockSteps(sheet, col, row, this.rocks.levelAt(col, row), (dc, dr) => (this.standing(col + dc, row + dr) ? this.rocks.levelAt(col + dc, row + dr) : -1)) : [];
      const key = bands.map((b) => `${b.frame}${b.flipX}${b.flipY}`).join();
      if (column.stepKeys[row] === key) continue;
      column.stepKeys[row] = key;
      column.steps[row]!.forEach((i) => i.destroy());
      column.steps[row] = bands.map((b) => {
        const img = this.scene.add.image(row * TILE + b.x, -(col + 1) * TILE + b.y, b.key, b.frame).setOrigin(0, 0).setFlip(b.flipX, b.flipY).setDepth(STEP_DEPTH);
        this.light.still(img, false);
        return img;
      });
    }
  }


  /** A painter for chunk `ci`'s ground, with its heights. */
  private painter(ci: number): GroundPainter {
    return new GroundPainter(this.terrain, this.look, this.pal, ci, CHUNK, TILE);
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
    this.light.ground(img, painter.heights, painter.width);
  }

  /** A chunk's painted ground into its texture: as painted, or at off (`once`) lit once by the fixed light (`LightPilot.groundOnce`). */
  private colour(g: { key: string; painter: GroundPainter; once: boolean }, once: boolean): void {
    const { painter } = g;
    const tex = this.scene.textures.get(g.key) as Phaser.Textures.CanvasTexture;
    const pixels = once ? this.light.groundOnce(painter.pixels, painter.heights, painter.width) : painter.pixels;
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

  /** The texture a tile's frame is on: the look's cutting sheet, its overpass sheet, or its tile sheet. */
  private sheetOf(frame: string): string {
    return frame.startsWith('cut.') ? this.cutting : frame.startsWith('ov.') ? this.overpass : this.tiles;
  }

  private makeOverlay(col: number, row: number, frame: string): Phaser.GameObjects.Image | null {
    // A fallen span's wreck on a cutting's outer column, kept off its wall, or at an overpass's end, inside the curb: square on its tile, from the look's cutting or overpass sheet.
    if (frame.startsWith('cut.') || frame.startsWith('ov.')) return this.scene.add.image(row * TILE, -(col + 1) * TILE, this.sheetOf(frame), frame).setOrigin(0, 0).setDepth(BEND_DEPTH);
    // A bridge's wreck on dry ground: square on its tile, from the look's sheet of them, where the light pilot has made it (every battle, and the terrain preview).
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
