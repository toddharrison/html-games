import Phaser from 'phaser';
import type { BiomeId } from '../../content/biomes';
import { Rng } from '../../sim/rng';
import { HALL_STYLES, ROAD_STYLES, STRUCTURES, structuresOf, TREE_IDS } from '../../content/structures';
import { lookPalette, type Look, type Pal } from '../looks';
import { canvasTexture, type Painter } from '../painter';
import { SHORE } from '../views/ground';
import { cutCorner, SOFT_FRAMES, softFrame } from '../views/softEdges';
import { PAL } from '../palette';
import { damageTile, drawCar, drawFootbridge, drawHall, drawRoad, drawStructure, drawTree, drawWall } from './structureArt';
import { BEND_W, BENDS, type BendKind, CLUMP, CLUMP_FRAMES, CRATER_SIZES, CRATER_VARIANTS, frameName, TILE, TILE_FRAMES, TRENCH_VARIANTS, trenchPart, type ClumpFrame, type TileFrame, type TrenchPart } from '../views/tileFrames';

/**
 * Procedural placeholder terrain (SPEC §11.1): a tile sheet and a raised-overlay sheet per biome and
 * look (SPEC §4.6), drawn from the same recipes in the biome's palette with the look's colors on
 * top. Real art replaces these textures later under the same keys and frame names.
 */

export { CLUMP, TILE, tileFrame, tileOverlay } from '../views/tileFrames';

/**
 * The tile and overlay sheets for a biome in a look (render/looks.ts), drawn the first time a battle
 * needs them. Returns their texture keys.
 */
export function lookSheets(scene: Phaser.Scene, biome: BiomeId, look: Look): { tiles: string; clumps: string } {
  const tiles = `tiles_${biome}_${look.id}`;
  const clumps = `clumps_${biome}_${look.id}`;
  if (scene.textures.exists(tiles) && scene.textures.exists(clumps)) return { tiles, clumps };
  const pal = lookPalette(biome, look);
  packSheet(scene, tiles, tilePieces(biome, pal));
  packSheet(scene, clumps, clumpPieces(biome, pal));
  return { tiles, clumps };
}

/** An image on a sheet and the frames cut from it (offsets inside the image). */
interface Piece {
  w: number;
  h: number;
  draw: (p: Painter) => void;
  frames: [name: string, x: number, y: number, w: number, h: number][];
}

const single = (name: string, size: number, draw: (p: Painter) => void): Piece => ({ w: size, h: size, draw, frames: [[name, 0, 0, size, size]] });

/** Shelf-packs pieces (tallest first) onto one canvas texture and adds their frames. */
function packSheet(scene: Phaser.Scene, key: string, pieces: Piece[], width = 512): void {
  const order = [...pieces].sort((a, b) => b.h - a.h);
  const at = new Map<Piece, [number, number]>();
  let x = 0;
  let y = 0;
  let shelf = 0;
  for (const pc of order) {
    if (x + pc.w > width) {
      x = 0;
      y += shelf;
      shelf = 0;
    }
    at.set(pc, [x, y]);
    x += pc.w;
    shelf = Math.max(shelf, pc.h);
  }
  const tex = canvasTexture(scene, key, width, y + shelf, (p) => {
    for (const pc of order) {
      [p.ox, p.oy] = at.get(pc)!;
      pc.draw(p);
    }
    p.ox = p.oy = 0;
  });
  for (const pc of order) {
    const [px, py] = at.get(pc)!;
    for (const [name, fx, fy, fw, fh] of pc.frames) tex.add(name, 0, px + fx, py + fy, fw, fh);
  }
}

/** Every tile frame a biome's battles can use. */
function tilePieces(biome: BiomeId, pal: Pal): Piece[] {
  const out: Piece[] = TILE_FRAMES.map((name, i) => single(name, TILE, (p) => drawTile(p, name, new Rng(1000 + i * 77), pal)));
  // Water, woods, and hedges with corners rounded off (render/views/softEdges.ts): the same art, cut.
  for (const name of SOFT_FRAMES) {
    const i = TILE_FRAMES.indexOf(name);
    for (let mask = 1; mask < 16; mask++) {
      out.push(
        single(softFrame(name, mask), TILE, (p) => {
          drawTile(p, name, new Rng(1000 + i * 77), pal);
          for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) if (cutCorner(mask, x, y, TILE) >= 0) p.clear(x, y, 1, 1);
        }),
      );
    }
  }
  ROAD_STYLES.forEach((style, si) => {
    for (let links = 0; links < 16; links++) {
      for (let v = 0; v < 2; v++) out.push(single(frameName.road(style, links, v), TILE, (p) => drawRoad(p, style, links, v, new Rng(5000 + si * 101 + links * 7 + v), pal)));
    }
  });
  for (let links = 0; links < 16; links++) {
    for (const d of [false, true]) out.push(single(frameName.wall(links, d), TILE, (p) => drawWall(p, links, d, new Rng(6000 + links), pal)));
  }
  for (const s of [false, true]) {
    for (const d of [false, true]) out.push(single(frameName.footbridge(s, d), TILE, (p) => drawFootbridge(p, s, d, new Rng(6500 + (s ? 1 : 0)), pal)));
  }
  // Craters, drawn whole and cut into tiles like structures.
  for (const size of CRATER_SIZES) {
    for (let v = 0; v < CRATER_VARIANTS[size]; v++) {
      const frames: Piece['frames'] = [];
      for (let dc = 0; dc < size; dc++) for (let dr = 0; dr < size; dr++) frames.push([frameName.crater(size, v, dc, dr), dr * TILE, (size - 1 - dc) * TILE, TILE, TILE]);
      out.push({ w: size * TILE, h: size * TILE, frames, draw: (p) => crater(p, size, new Rng(6600 + size * 11 + v), pal) });
    }
  }
  for (const light of [false, true]) {
    for (let edges = 0; edges < 4; edges++) {
      for (const d of [false, true]) out.push(single(frameName.bridge(light, edges, d), TILE, (p) => deck(p, new Rng(6900 + (light ? 1 : 0)), pal, light, d, edges)));
    }
  }
  for (let edges = 0; edges < 4; edges++) {
    for (const rails of [false, true]) {
      for (const d of [false, true]) {
        out.push(
          single(frameName.railBridge(edges, rails, d), TILE, (p) => {
            deck(p, new Rng(6950), pal, false, d, edges);
            if (rails) hardRails(p);
          }),
        );
      }
    }
  }
  // Structures, drawn whole and cut into tiles (screen x is the row, y counts down from the front).
  structuresOf(biome).forEach((id, ii) => {
    const def = STRUCTURES[id];
    const w = def.rows * TILE;
    const h = def.cols * TILE;
    for (let style = 0; style < def.styles; style++) {
      for (const d of [false, true]) {
        const seed = 7000 + ii * 131 + style * 17;
        const frames: Piece['frames'] = [];
        for (let dc = 0; dc < def.cols; dc++) {
          for (let dr = 0; dr < def.rows; dr++) frames.push([frameName.structure(id, style, dc, dr, d), dr * TILE, (def.cols - 1 - dc) * TILE, TILE, TILE]);
        }
        out.push({
          w,
          h,
          frames,
          draw: (p) => {
            drawStructure(p, id, style, w, h, new Rng(seed), pal, biome);
            if (!d) return;
            const rng = new Rng(seed + 1);
            for (let ty = 0; ty < h; ty += TILE) for (let tx = 0; tx < w; tx += TILE) damageTile(p, rng, pal, tx, ty);
          },
        });
      }
    }
  });
  for (let style = 0; style < HALL_STYLES; style++) {
    for (const d of [false, true]) {
      const frames: Piece['frames'] = [];
      for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) frames.push([frameName.hall(style, x, y, d), x * TILE, y * TILE, TILE, TILE]);
      out.push({
        w: 3 * TILE,
        h: 3 * TILE,
        frames,
        draw: (p) => {
          drawHall(p, style, new Rng(8000 + style), pal);
          if (!d) return;
          const rng = new Rng(8100 + style);
          for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) damageTile(p, rng, pal, x * TILE, y * TILE);
        },
      });
    }
  }
  // A road bridge's wreck (the river's section 3), last of all: the sheet is packed in this order, and a frame put in
  // among the others would move every one after it (and what some of them paint past their edges with it).
  for (let v = 0; v < 4; v++) out.push(single(frameName.sunkDeck(v), TILE, (p) => sunkBridge(p, new Rng(6980 + v), pal, 'deck', v)));
  for (let v = 0; v < 4; v++) out.push(single(frameName.sunkSlab(v), TILE, (p) => sunkBridge(p, new Rng(6990 + v), pal, 'slab', v)));
  // A trench's pieces (SPEC §4.5 "Trenches"), after those for the same reason.
  for (let links = 0; links < 16; links++) {
    for (let v = 0; v < TRENCH_VARIANTS; v++) out.push(single(frameName.trench(links, v), TILE, (p) => trench(p, links, v, new Rng(7700 + links * 7 + v), pal)));
  }
  return out;
}

/** Every overlay frame: the old clumps, tree species, and cars. */
function clumpPieces(biome: BiomeId, pal: Pal): Piece[] {
  const out: Piece[] = CLUMP_FRAMES.map((name, i) => single(name, CLUMP, (p) => drawClump(p, name, new Rng(3000 + i * 31), pal, biome)));
  TREE_IDS.forEach((species, si) => {
    for (let v = 0; v < 2; v++) out.push(single(frameName.tree(species, v), CLUMP, (p) => drawTree(p, species, v, new Rng(3500 + si * 13 + v), pal, biome)));
  });
  for (const o of ['v', 'h'] as const) {
    for (let v = 0; v < 4; v++) {
      for (let state = 0; state < 4; state++) out.push(single(frameName.car(o === 'v', v, state), CLUMP, (p) => drawCar(p, o === 'v', v, state, new Rng(3900 + v * 5 + state), pal)));
    }
  }
  BENDS.forEach(([kind, into, out_], i) => {
    out.push({ w: BEND_W, h: TILE, frames: [[frameName.bend(kind, into, out_), 0, 0, BEND_W, TILE]], draw: (p) => drawBend(p, kind, into, out_, new Rng(4200 + i * 7), pal) });
  });
  return out;
}

/**
 * A track or a one-tile road through a tile where it steps sideways (`frameName.bend`): its center
 * comes in at the bottom edge and goes out at the top, each at the tile's middle or at the corner
 * it shares with the next tile along, so the curve runs on unbroken into that tile's own overlay.
 * Coming in straight it leaves the middle slowly; passing corner to corner it's a straight diagonal.
 */
function drawBend(p: Painter, kind: BendKind, into: number, out: number, rng: Rng, pal: Pal): void {
  for (let y = 0; y < TILE; y++) {
    // 0 at the bottom edge (behind), 1 at the top (ahead).
    const t = (TILE - 0.5 - y) / TILE;
    const x0 = Math.round(BEND_W / 2 + (TILE / 2) * (into * (1 - t) ** 2 + out * t * t)) - TILE / 2;
    if (kind === 'ballast') {
      // The gravel between the two tracks, bending with them.
      p.rect(x0, y, TILE, 1, pal.gravel);
      for (let k = 0; k < 2; k++) p.px(x0 + rng.int(0, 15), y, rng.chance(0.3) ? pal.stone : pal.stoneDark);
    } else if (kind === 'track') {
      // The main line's bed: ballast, pale sleepers close together, two rails.
      p.rect(x0, y, TILE, 1, pal.gravel);
      if (y % 3 < 2) p.rect(x0 + 1, y, 14, 1, pal.stone);
      else if (rng.chance(0.6)) p.px(x0 + rng.int(0, 15), y, pal.stoneDark);
      for (const x of [3, 11]) {
        p.rect(x0 + x, y, 2, 1, PAL.railSteel);
        p.px(x0 + x + 1, y, PAL.outline);
      }
    } else {
      // A street: pavement and a curb down each side, a dashed line down the middle.
      p.rect(x0, y, TILE, 1, pal.asphalt);
      if (rng.chance(0.5)) p.px(x0 + rng.int(4, 11), y, rng.chance(0.7) ? pal.asphaltHi : pal.hole);
      p.rect(x0, y, 3, 1, pal.rubble);
      p.px(x0 + 3, y, pal.concreteHi);
      p.rect(x0 + TILE - 3, y, 3, 1, pal.rubble);
      p.px(x0 + TILE - 4, y, pal.concreteHi);
      if (y % 8 >= 2 && y % 8 < 5) p.px(x0 + 7, y, pal.paintDim);
    }
  }
}

function drawClump(p: Painter, name: ClumpFrame, rng: Rng, pal: Pal, biome: BiomeId): void {
  const c = CLUMP / 2;
  if (name.startsWith('boulder')) {
    boulder(p, rng, c, pal, biome);
    return;
  }
  if (name.startsWith('tank')) {
    fuelTank(p, rng, c, name === 'tank_damaged');
    return;
  }
  if (name.startsWith('derrick')) {
    derrick(p, rng, c, name === 'derrick_damaged');
    return;
  }
  const hedge = name.startsWith('hedge');
  const spots: [number, number, number][] =
    name === 'clump_damaged'
      ? [
          [c - 3, c - 2, 4],
          [c + 4, c + 3, 3.5],
        ]
      : hedge
        ? // A dense, low bank: smaller bushes packed edge to edge.
          [
            [c - 5, c - 3, 3.5],
            [c, c - 4, 3.5],
            [c + 5, c - 3, 3.5],
            [c - 5, c + 3, 3.5],
            [c, c + 2, 4],
            [c + 5, c + 3, 3.5],
          ]
        : [
            [c - 4, c - 4, 5],
            [c + 4, c - 3, 5],
            [c - 3, c + 4, 5],
            [c + 4, c + 4, 4.5],
            [c, c, 5.5],
          ];
  // Shadows first (offset down-right), then canopies, so clumps read as raised.
  for (const [x, y, r] of spots) p.disc(x + 1.5, y + 1.5, r, 'rgba(10,20,8,0.45)');
  for (const [x, y, r] of spots) {
    const jx = rng.range(-1, 1);
    const jy = rng.range(-1, 1);
    const base = hedge ? pal.canopyLight : pal.canopy;
    const light = hedge ? pal.canopyHi : pal.canopyLight;
    p.disc(x + jx, y + jy, r, base, light, pal.canopyShadow);
    p.px(Math.round(x + jx - r / 2), Math.round(y + jy - r / 2), pal.canopyHi);
  }
  if (name === 'clump_damaged') p.speckle(rng, 4, 4, 14, 14, 6, pal.ash);
  // Snow lies on the arctic's trees.
  if (biome === 'arctic' && name !== 'clump_damaged') p.speckle(rng, 3, 3, 16, 12, 10, pal.grassLight);
}

/** A craggy lump of rock: overlapping slabs with a drop shadow, lit from the upper left. */
function boulder(p: Painter, rng: Rng, c: number, pal: Pal, biome: BiomeId): void {
  const slabs: [number, number, number][] = [
    [c - 3, c - 3, 7],
    [c + 3, c - 3, 6.5],
    [c - 3, c + 3, 6.5],
    [c + 3, c + 3, 6.5],
    [c, c, 7.5],
  ];
  for (const [x, y, r] of slabs) p.disc(x + 2, y + 2, r, 'rgba(12,12,10,0.5)');
  for (const [x, y, r] of slabs) {
    const jx = rng.range(-1, 1);
    const jy = rng.range(-1, 1);
    p.disc(x + jx, y + jy, r, pal.stone, pal.stoneHi, pal.stoneDark);
  }
  // Cracks and lichen (snow caps in the arctic).
  for (let i = 0; i < 3; i++) {
    const x = rng.int(c - 6, c + 3);
    const y = rng.int(c - 6, c + 5);
    p.rect(x, y, rng.int(2, 4), 1, pal.stoneDark);
    p.px(x, y + 1, pal.stoneDark);
  }
  p.speckle(rng, c - 6, c - 6, 12, 12, 5, pal.stoneHi);
  if (biome === 'arctic') p.speckle(rng, c - 7, c - 7, 10, 8, 14, pal.grassLight);
  else p.speckle(rng, c - 5, c - 5, 10, 10, 3, pal.grassDark);
}

/** A storage tank seen from above: a round lid with a rim, lit from the upper left, on a shadow. */
function fuelTank(p: Painter, rng: Rng, c: number, holed: boolean): void {
  p.disc(c + 1.5, c + 1.5, 8.5, 'rgba(10,10,8,0.5)');
  p.disc(c, c, 8.5, PAL.tankShade, PAL.tankWhite, PAL.steelDark);
  p.disc(c, c, 6, PAL.tankWhite, PAL.tankHi);
  // Hazard band and the vent hatch.
  p.rect(c - 6, c - 1, 12, 2, PAL.rust);
  p.disc(c - 2, c - 3, 1.5, PAL.tankShade);
  if (holed) {
    p.disc(c + 3, c + 2, 2.5, PAL.hole);
    p.speckle(rng, c - 5, c - 5, 10, 10, 8, PAL.ash);
    p.px(c + 4, c + 1, PAL.ember);
  }
}

/**
 * An oil derrick from above: a lattice tower (a square with X bracing) leaning a long shadow, and
 * the pumpjack's walking beam beside it.
 */
function derrick(p: Painter, rng: Rng, c: number, bent: boolean): void {
  // Shadow, then the tower's legs and bracing.
  p.rect(c - 4, c - 2, 13, 12, 'rgba(10,10,8,0.4)');
  const s = 7;
  p.rect(c - s, c - s, 2 * s, 1, PAL.girderHi);
  p.rect(c - s, c - s, 1, 2 * s, PAL.girderHi);
  p.rect(c - s, c + s - 1, 2 * s, 1, PAL.girder);
  p.rect(c + s - 1, c - s, 1, 2 * s, PAL.girder);
  for (let i = -s + 1; i < s - 1; i++) {
    p.px(c + i, c + i, PAL.girderHi);
    p.px(c + i, c - i - 1, PAL.girder);
  }
  // Crown block, and the pumpjack's beam and head off to one side.
  p.rect(c - 1, c - 1, 2, 2, PAL.steelDark);
  p.rect(c + s, c + 1, 3, 2, PAL.rust);
  p.rect(c + s + 2, c, 2, 4, PAL.rustHi);
  if (bent) {
    p.speckle(rng, c - 6, c - 6, 12, 12, 10, PAL.ash);
    p.rect(c - s, c - 2, 4, 1, PAL.hole);
    p.px(c + 2, c + 3, PAL.ember);
  }
}

/** A burnt-out vehicle from above: hull, a turret ring with no turret, scorch around it. */
function wreck(p: Painter, rng: Rng, pal: Pal, kind: 0 | 1, damaged: boolean): void {
  // A ragged scorch round it, so it stands out on ash or sand, see-through beyond on the ground
  // painted under it (user's playtest, Dec 6, 2026: "in the blasted lands i still see a box around it").
  scorch(p, rng, 6.5, [pal.ash, pal.hole, pal.ash], [pal.ash, pal.hole]);
  // Hull at a skew-free angle (art is screen-relative), with a drop shadow.
  const [x, y, w, h] = kind === 0 ? [2, 3, 11, 9] : [3, 2, 9, 11];
  p.rect(x + 1, y + 1, w, h, 'rgba(10,10,8,0.5)');
  p.rect(x, y, w, h, PAL.wreck);
  p.rect(x, y, w, 1, PAL.wreckHi);
  p.rect(x, y, 1, h, PAL.wreckHi);
  p.rect(x + w - 1, y, 1, h, PAL.wreckDark);
  // Track runs along two sides.
  if (kind === 0) {
    p.rect(x, y, w, 2, PAL.wreckDark);
    p.rect(x, y + h - 2, w, 2, PAL.wreckDark);
  } else {
    p.rect(x, y, 2, h, PAL.wreckDark);
    p.rect(x + w - 2, y, 2, h, PAL.wreckDark);
  }
  p.disc(x + w / 2, y + h / 2, 2.5, PAL.wreckDark, undefined, pal.hole);
  p.speckle(rng, x, y, w, h, 6, PAL.rust);
  if (damaged) {
    p.rect(rng.int(x, x + w - 4), rng.int(y, y + h - 3), 4, 3, pal.hole);
    p.speckle(rng, x, y, w, h, 6, pal.hole);
  }
}

function roof(p: Painter, rng: Rng, pal: Pal, kind: 0 | 1): void {
  const base = kind === 0 ? pal.roofA : pal.roofB;
  const hi = kind === 0 ? pal.roofAHi : pal.roofBHi;
  const dark = kind === 0 ? pal.roofADark : pal.roofBDark;
  p.rect(0, 0, TILE, TILE, pal.pavement);
  // Drop shadow to the lower right.
  p.rect(2, 14, 14, 2, pal.outline);
  p.rect(14, 2, 2, 14, pal.outline);
  p.rect(1, 1, 13, 13, pal.outline);
  p.rect(2, 2, 11, 5, base);
  p.rect(2, 8, 11, 5, dark);
  if (kind === 0) {
    // Pitched roof: lit ridge, tile courses.
    p.rect(2, 7, 11, 1, hi);
    for (let x = 3; x < 13; x += 3) p.px(x, 4, dark);
    p.rect(rng.int(3, 9), 3, 2, 2, pal.wall); // chimney
  } else {
    // Flat concrete roof: parapet highlight, AC unit, hatch.
    p.rect(2, 2, 11, 1, hi);
    p.rect(2, 7, 11, 1, base);
    p.rect(rng.int(3, 8), rng.int(3, 4), 3, 2, hi);
    p.rect(rng.int(4, 9), rng.int(9, 10), 2, 2, pal.hole);
  }
}

/** Rubble and dirt (wrecked buildings, walls, bunkers). */
function rubble(p: Painter, rng: Rng, pal: Pal): void {
  p.rect(0, 0, TILE, TILE, pal.dirtDark);
  p.speckle(rng, 0, 0, TILE, TILE, 10, pal.dirt);
  for (let i = 0; i < 14; i++) {
    const s = rng.int(1, 2);
    p.rect(rng.int(1, 13), rng.int(1, 13), s, s, rng.pick([pal.rubble, pal.rubbleDark, pal.roofADark, pal.wall]));
  }
}

/**
 * A round crater `size` tiles across (SPEC §4.5), drawn whole and cut into tiles: a lip of
 * thrown-out earth, a wall, and a dark floor that deepens to the middle, with a ragged outline. Lit
 * from the upper left: the near wall is in shadow and the far wall catches the light, and the lip
 * the other way round. A bigger crater has a wider lip and wall.
 */
function crater(p: Painter, size: number, rng: Rng, pal: Pal): void {
  const w = size * TILE;
  const c = w / 2;
  // A single shell hole comes in a few sizes; the bigger craters fill their block.
  const reach = size === 1 ? c - rng.range(1, 2.6) : c - 1;
  const lip = 1 + size * 0.5;
  const wall = lip + 1 + size * 0.5;
  // The outline wobbles: a few lobes, different for each variant.
  const [a3, a5] = [rng.range(0, 6.28), rng.range(0, 6.28)];
  for (let y = 0; y < w; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const angle = Math.atan2(dy, dx);
      const r = reach * (0.93 + 0.05 * Math.sin(3 * angle + a3) + 0.03 * Math.sin(5 * angle + a5));
      const d = r - Math.hypot(dx, dy);
      const roll = rng.next();
      if (d < 0) {
        // Outside: the ground, with dirt thrown out over it.
        if (d > -2.5 && roll < 0.3) p.px(x, y, pal.dirt);
        continue;
      }
      // The far side of the hole from the light.
      const far = dx + dy > 0;
      let color: string;
      if (d < lip) color = far ? (roll < 0.2 ? pal.hole : pal.dirtDark) : roll < 0.18 ? pal.rubble : pal.dirt;
      else if (d < wall) color = far ? (roll < 0.15 ? pal.rubble : pal.dirt) : pal.hole;
      else if (d < wall + 2 && far) color = pal.dirtDark;
      else if (size > 1 && d > r * 0.62) color = roll < 0.06 ? pal.ash : pal.hole;
      else color = roll < 0.05 ? pal.ash : (x + y) & 1 ? pal.hole : pal.dirtDark;
      p.px(x, y, color);
    }
  }
}

/**
 * A piece of a trench (`frameName.trench`, its shape `trenchPart`): a ditch zigzagging across the
 * field, its floor dark and its far wall in shadow, the bank of spoil thrown up on the near side (the
 * side the hull comes from, down the screen) lit along its inner face and crest and shaded down its
 * outer slope, a low parados along the far side, earth flung round it, and the ground's own colour
 * (snow, sand, ash) lying back over the spoil here and there. Some pieces have a duckboard down the
 * floor or two sandbags on the crest. Over the painted ground, which shows round it.
 */
function trench(p: Painter, links: number, v: number, rng: Rng, pal: Pal): void {
  const colour: Record<TrenchPart, (roll: number) => string> = {
    floor: (r) => (r < 0.3 ? pal.hole : pal.dirtDark),
    shade: (r) => (r < 0.25 ? pal.dirtDark : pal.hole),
    face: (r) => (r < 0.2 ? pal.rubble : pal.dirt),
    crest: (r) => (r < 0.15 ? pal.rubble : pal.dirt),
    slope: (r) => (r < 0.2 ? pal.rubbleDark : pal.dirtDark),
    lip: (r) => (r < 0.25 ? pal.rubble : pal.dirt),
    fleck: () => pal.dirt,
    board: () => PAL.plank,
    gap: () => PAL.plankDark,
    bag: () => PAL.sand,
    seam: () => PAL.sandDark,
  };
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const [roll, dust] = [rng.next(), rng.next()];
      const at = trenchPart(links, v, x, y, roll);
      if (!at) continue;
      // A sandbag's lower half, away from the light, in its shade.
      const below = at.part === 'bag' && trenchPart(links, v, x, y + 1, 0)?.part !== 'bag';
      const spoil = at.part === 'crest' || at.part === 'slope' || at.part === 'lip';
      p.px(x, y, below ? PAL.sandDark : spoil && dust < 0.15 ? pal.grassLight : colour[at.part](roll));
    }
  }
}

/**
 * A bridge's wreckage in the river it fell into (user's playtest, Dec 6, 2026: "bridge wreckage
 * should show in the river"), over the water painted under it. A rail bridge leaves a slab of its
 * deck tipped into the water and a bent girder (`girder`); a footbridge, planks broken and adrift
 * (`plank`). A road bridge's wreck shuts the channel to boats, and is drawn so (the river's section
 * 3): a girder road bridge leaves its deck in great slabs tipped and jammed against each other from
 * side to side of the tile, its girders bent across them (`slab`); a light road bridge, whole lengths
 * of its deck with their planks still across them, jammed and tipped, and its posts (`deck`). Each
 * piece throws dark water on its downstream side and churns foam where it breaks the surface.
 */
function sunkBridge(p: Painter, rng: Rng, pal: Pal, kind: 'girder' | 'plank' | 'slab' | 'deck', v: number): void {
  // A road bridge's wreck is drawn wholly inside its tile; the older kinds paint past it, as they always have.
  const inTile = (x: number, y: number) => x >= 0 && y >= 0 && x < TILE && y < TILE;
  const clipped = {
    rect: (x: number, y: number, w: number, h: number, color: string) => {
      const [x0, y0, x1, y1] = [Math.max(0, x), Math.max(0, y), Math.min(TILE, x + w), Math.min(TILE, y + h)];
      if (x1 > x0 && y1 > y0) p.rect(x0, y0, x1 - x0, y1 - y0, color);
    },
    px: (x: number, y: number, color: string) => void (inTile(x, y) && p.px(x, y, color)),
  };
  const q = kind === 'girder' || kind === 'plank' ? p : clipped;
  // A slab skewed a pixel every few rows, so it reads as tipped, not laid flat.
  const slab = (x0: number, y0: number, w: number, h: number, skew: number) => {
    for (let y = 0; y < h; y++) {
      const x = x0 + Math.round(skew * y);
      q.rect(x + 1, y0 + y + 1, w, 1, pal.waterDeep);
      q.rect(x, y0 + y, w, 1, y % 4 === 3 ? PAL.girder : PAL.deck);
    }
    q.rect(x0, y0, w, 1, PAL.outline);
    p.speckle(rng, x0, y0, w, h, 4, PAL.girderHi);
  };
  const foam = (x: number, y: number, n: number) => {
    for (let i = 0; i < n; i++) q.px(x + rng.int(-2, 2), y + rng.int(-1, 1), rng.chance(0.6) ? PAL.foam : '#ffffff');
  };
  // A bent girder, broken off short and half under: a dark beam with its lit flange.
  const beam = (x0: number, y0: number, len: number, bend: number) => {
    for (let y = 0; y < len; y++) {
      const x = x0 + Math.round(Math.sin(y * 0.35) * bend);
      q.rect(x + 1, y0 + y + 1, 2, 1, pal.waterDeep);
      q.rect(x, y0 + y, 2, 1, PAL.girder);
      q.px(x, y0 + y, PAL.girderHi);
    }
    foam(x0 + 1, y0 + len, 3);
  };
  // A broken plank adrift, lying across the current or turned along it.
  const plank = (x: number, y: number, len: number, along: boolean) => {
    const [w, h] = along ? [2, len] : [len, 2];
    q.rect(x + 1, y + 1, w, h, pal.waterDeep);
    q.rect(x, y, w, h, PAL.plank);
    if (along) q.rect(x + 1, y, 1, h, PAL.plankDark);
    else q.rect(x, y + 1, w, 1, PAL.plankDark);
    q.px(along ? x : x + w - 1, along ? y + h - 1 : y, pal.trunk);
    foam(along ? x + 1 : x + (rng.chance(0.5) ? 0 : w - 1), along ? y + h : y + 2, 2);
  };
  // A length of a light bridge's deck come down whole, its planks still across it, skewed a pixel
  // every few rows as it lies tipped, broken off ragged at both ends of every plank.
  const raft = (x0: number, y0: number, w: number, h: number, skew: number) => {
    for (let y = 0; y < h; y++) {
      const x = x0 + Math.round(skew * y) + rng.int(0, 1);
      const len = w - rng.int(0, 2);
      q.rect(x + 1, y0 + y + 1, len, 1, pal.waterDeep);
      q.rect(x, y0 + y, len, 1, y % 3 === 2 ? PAL.plankDark : PAL.plank);
    }
    q.rect(x0 + 1, y0, w - 2, 1, PAL.outline);
    foam(x0 + rng.int(0, w - 1), y0 + h, 3);
    foam(x0 + Math.round(skew * h) + w, y0 + rng.int(1, h - 1), 2);
  };
  const post = (x: number, y: number) => {
    q.rect(x + 1, y + 1, 2, 2, pal.waterDeep);
    q.rect(x, y, 2, 2, pal.trunk);
    foam(x + 1, y + 2, 2);
  };
  if (kind === 'slab') {
    // Two great slabs a tile, tipped against each other, a girder bent over them, foam where they meet.
    if (v === 0) {
      slab(0, 1, 15, 8, 0.15);
      slab(1, 9, 14, 7, -0.2);
      beam(12, 0, 15, 1.2);
    } else if (v === 1) {
      slab(0, 0, 9, 15, 0.1);
      slab(8, 2, 8, 13, -0.1);
      beam(6, 1, 14, 1);
    } else if (v === 2) {
      slab(1, 0, 14, 7, -0.15);
      slab(0, 7, 15, 9, 0.12);
      beam(2, 1, 13, 1.4);
    } else {
      slab(0, 1, 16, 12, 0.08);
      beam(3, 0, 15, -1);
      beam(11, 2, 13, 1);
    }
    foam(rng.int(2, 13), rng.int(6, 10), 5);
  } else if (kind === 'deck') {
    if (v === 0) {
      raft(0, 1, 14, 10, 0.2);
      plank(2, 12, 6, false);
      post(11, 12);
    } else if (v === 1) {
      raft(0, 1, 9, 9, -0.2);
      raft(7, 5, 9, 10, 0.25);
    } else if (v === 2) {
      raft(1, 0, 13, 7, 0.15);
      raft(2, 8, 12, 7, -0.15);
      post(13, 9);
    } else {
      raft(0, 1, 15, 8, 0.12);
      raft(4, 10, 11, 5, -0.3);
      post(1, 11);
    }
  } else if (kind === 'girder') {
    if (v === 0) {
      slab(3, 3, 7, 9, 0.35);
      beam(12, 1, 12, 1.2);
    } else if (v === 1) {
      slab(6, 2, 6, 8, -0.4);
      beam(1, 4, 10, 1);
    } else if (v === 2) {
      // Only the girders show: the deck's gone under.
      beam(3, 0, 14, 1.4);
      beam(10, 3, 9, -1);
    } else {
      slab(2, 7, 9, 6, 0.25);
      foam(9, 3, 4);
    }
    foam(rng.int(4, 10), rng.int(11, 14), 5);
  } else {
    const n = [3, 2, 2, 4][v]!;
    for (let i = 0; i < n; i++) {
      const along = rng.chance(0.3);
      const len = rng.int(4, 7);
      const x = along ? rng.int(1, TILE - 3) : rng.int(1, TILE - len - 1);
      const y = along ? rng.int(1, TILE - len - 2) : 1 + Math.round((i + rng.range(0, 0.7)) * ((TILE - 4) / n));
      plank(x, y, len, along);
    }
    // A post stub where a light bridge stood.
    if (v === 2) {
      p.rect(rng.int(3, 11), rng.int(3, 11), 2, 2, pal.trunk);
      foam(7, 9, 3);
    }
  }
}

/**
 * Bridge deck: planks or plates across the span (screen-horizontal). `edges` (1 left, 2 right) are
 * the sides where the span ends over the water: a girder with its flange and rivets on a girder
 * bridge, a kerb and a handrail on its posts on a light one, and the shadow each throws on the deck.
 */
function deck(p: Painter, rng: Rng, pal: Pal, light: boolean, damaged: boolean, edges: number): void {
  const base = light ? PAL.plank : PAL.deck;
  const seam = light ? PAL.plankDark : PAL.girder;
  p.rect(0, 0, TILE, TILE, base);
  for (let y = 1; y < TILE; y += light ? 3 : 4) p.rect(0, y, TILE, 1, seam);
  if (!light) {
    p.speckle(rng, 0, 0, TILE, TILE, 10, PAL.girderHi);
    p.rect(0, 0, TILE, 1, PAL.girderHi);
  }
  if (damaged) {
    p.rect(rng.int(2, 7), rng.int(2, 7), 5, 4, pal.waterDeep);
    p.speckle(rng, 0, 0, TILE, TILE, 10, pal.hole);
    p.rect(rng.int(8, 12), rng.int(9, 12), 3, 2, pal.waterDeep);
  }
  for (const [bit, side] of [
    [1, 0],
    [2, 1],
  ] as const) {
    if (!(edges & bit)) continue;
    // Columns counted in from the edge: `at(0)` is the outermost.
    const at = (i: number) => (side === 0 ? i : TILE - 1 - i);
    if (light) {
      p.rect(at(0), 0, 1, TILE, PAL.outline);
      p.rect(at(1), 0, 1, TILE, PAL.plankDark);
      p.rect(at(2), 0, 1, TILE, pal.trunk);
      // Posts under the rail, and the rail's shadow on the planks (it falls to the right).
      for (let y = 2; y < TILE; y += 4) p.rect(at(1), y, 1, 2, PAL.outline);
      if (side === 0) p.rect(at(3), 0, 1, TILE, PAL.plankDark);
    } else {
      p.rect(at(0), 0, 1, TILE, PAL.outline);
      p.rect(at(1), 0, 1, TILE, PAL.girderHi);
      p.rect(at(2), 0, 2, TILE, PAL.girder);
      if (side === 1) p.rect(at(3), 0, 1, TILE, PAL.girder);
      p.rect(at(4), 0, 1, TILE, PAL.outline);
      // Stiffeners across the girder and a rivet between each pair; its shadow on the deck.
      for (let y = 1; y < TILE; y += 4) {
        p.rect(Math.min(at(1), at(3)), y, 3, 1, PAL.steelDark);
        p.px(at(2), y + 2, PAL.girderHi);
      }
      if (side === 0) p.rect(at(5), 0, 1, TILE, PAL.girder);
    }
  }
}

/**
 * An armored train's rails on a straight tile (SPEC §4.4): heavier than a branch line's, screen-vertical.
 */
function hardRails(p: Painter): void {
  for (const x of [3, 11]) {
    p.rect(x, 0, 2, TILE, PAL.railSteel);
    p.rect(x + 1, 0, 1, TILE, PAL.outline);
  }
}

/**
 * A ragged blot centered on the tile, see-through round it: solid out to about `r` (wobbling by
 * angle), then flecks thinning out to the tile's edge. `core` colors the blot, `flecks` the spatter.
 */
function scorch(p: Painter, rng: Rng, r: number, core: readonly string[], flecks: readonly string[]): void {
  const c = TILE / 2;
  const [a, b] = [rng.range(0, Math.PI * 2), rng.range(0, Math.PI * 2)];
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const dx = x + 0.5 - c;
      const dy = y + 0.5 - c;
      const d = Math.sqrt(dx * dx + dy * dy);
      const th = Math.atan2(dy, dx);
      const edge = r + 1.2 * Math.sin(3 * th + a) + 0.8 * Math.sin(5 * th + b);
      if (d < edge) p.px(x, y, rng.chance(0.6) ? core[0]! : rng.pick(core));
      else if (d < c && rng.chance(0.45 * (1 - (d - edge) / (c - edge)))) p.px(x, y, rng.pick(flecks));
    }
  }
}

/**
 * Trees run over (user's playtest, Dec 6, 2026: "trees that are run over should leave tree wreckage
 * on the ground"): two or three trunks pushed over the way the hull drove (screen-up, give or take),
 * each with its crown crushed flat at the top and a splintered stump at the foot, over ground churned
 * by the treads. See-through round it, over the painted ground. Driven over again it does nothing
 * (flattened forest is no obstacle).
 */
function fallenTrees(p: Painter, rng: Rng, pal: Pal): void {
  p.speckle(rng, 1, 1, TILE - 2, TILE - 2, 10, pal.dirtDark);
  const inTile = (x: number, y: number) => x >= 0 && y >= 0 && x < TILE && y < TILE;
  // Two trunks, now and then three, each lying well over (so it reads as down, not standing): its
  // crown whole inside the tile, its foot wherever that puts it (clipped at the tile's edge).
  const n = rng.chance(0.3) ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const a = rng.sign() * rng.range(0.5, 1.2);
    const len = rng.range(8, 12);
    const sx = Math.sin(a);
    const cy = -Math.cos(a);
    const tx = rng.range(4, TILE - 4);
    const ty = ((i + rng.range(0.15, 0.85)) / n) * (TILE - 8) + 3.5;
    const x0 = tx - sx * len;
    const y0 = ty - cy * len;
    // Its shadow on the ground, then the trunk over it.
    for (let t = 0; t <= len; t += 0.5) {
      const x = Math.round(x0 + sx * t);
      const y = Math.round(y0 + cy * t) + 1;
      if (inTile(x, y)) p.px(x, y, pal.canopyShadow);
    }
    // The crown crushed flat at its top: a rounded, ragged mat of leaves.
    const rx = rng.range(2.4, 3.2);
    const ry = rng.range(2, 2.6);
    for (let y = -3; y <= 3; y++) {
      for (let x = -4; x <= 4; x++) {
        const d = Math.hypot((x + 0.5 - (tx % 1)) / rx, (y + 0.5 - (ty % 1)) / ry);
        if (d > 1 + rng.range(-0.3, 0.05)) continue;
        const px = Math.floor(tx) + x;
        const py = Math.floor(ty) + y;
        if (!inTile(px, py)) continue;
        p.px(px, py, d > 0.7 ? pal.canopyShadow : rng.chance(0.3) ? pal.canopyLight : pal.canopy);
      }
    }
    for (let t = 0; t <= len - 2; t += 0.5) {
      const x = Math.round(x0 + sx * t);
      const y = Math.round(y0 + cy * t);
      if (inTile(x, y)) p.px(x, y, pal.trunk);
    }
    // The splintered stump end: pale cut wood.
    const fx = Math.round(x0);
    const fy = Math.round(y0);
    if (inTile(fx, fy)) p.px(fx, fy, pal.ashLight);
  }
}

function drawTile(p: Painter, name: TileFrame, rng: Rng, pal: Pal): void {
  switch (name) {
    case 'clear':
      break;
    case 'road0':
    case 'road1':
      p.rect(0, 0, TILE, TILE, pal.pavement);
      p.speckle(rng, 0, 0, TILE, TILE, 10, pal.rubbleDark);
      p.speckle(rng, 0, 0, TILE, TILE, 4, pal.rubble);
      if (name === 'road1') {
        p.rect(rng.int(3, 9), rng.int(3, 9), 3, 3, pal.rubbleDark); // manhole / patch
        p.rect(rng.int(1, 8), rng.int(10, 13), 5, 1, pal.hole); // crack
      }
      break;
    case 'forest_floor':
      p.rect(0, 0, TILE, TILE, pal.grassDark);
      p.speckle(rng, 0, 0, TILE, TILE, 30, pal.canopyShadow);
      p.speckle(rng, 0, 0, TILE, TILE, 6, pal.trunk);
      break;
    case 'forest_floor_burnt':
    case 'forest_floor_burnt1':
      // A burning wood's floor: a ragged dark scorch under the burning trees, see-through round it
      // so a burnt wood isn't a grid of dark squares (user's playtest, Dec 6, 2026).
      scorch(p, rng, 6.5, [pal.canopyShadow, pal.grassDark, pal.ash], [pal.ash, pal.canopyShadow]);
      p.rect(9, 3, 4, 1, pal.trunk);
      p.rect(3, 12, 1, 3, pal.trunk);
      break;
    case 'forest_destroyed':
    case 'forest_destroyed1':
      // Blown-up trees: a ragged blot of ash and charred earth fading into the ground, stumps, embers.
      scorch(p, rng, 5.5, [pal.ash, pal.ashLight, pal.dirtDark], [pal.ash, pal.dirtDark]);
      for (let i = 0; i < 3; i++) {
        const x = rng.int(4, 10);
        const y = rng.int(4, 10);
        p.px(x, y, pal.hole);
        p.px(x + 1, y, pal.trunk);
      }
      p.px(rng.int(5, 10), rng.int(5, 10), pal.ember);
      if (rng.chance(0.5)) p.px(rng.int(5, 10), rng.int(5, 10), pal.ember);
      break;
    case 'forest_flattened':
    case 'forest_flattened1':
    case 'forest_flattened2':
    case 'forest_flattened3':
      fallenTrees(p, rng, pal);
      break;
    case 'building_intact0':
    case 'building_intact1':
      roof(p, rng, pal, name.endsWith('0') ? 0 : 1);
      break;
    case 'building_damaged0':
    case 'building_damaged1': {
      roof(p, rng, pal, name.endsWith('0') ? 0 : 1);
      // Blown-out corner and shell holes.
      p.rect(9, 1, 6, 5, pal.rubbleDark);
      p.speckle(rng, 9, 1, 6, 5, 6, pal.rubble);
      p.rect(4, 9, 3, 2, pal.hole);
      p.px(5, 8, pal.hole);
      p.speckle(rng, 2, 2, 11, 11, 8, pal.hole);
      break;
    }
    case 'building_destroyed':
      rubble(p, rng, pal);
      // Broken wall stub.
      p.rect(1, 1, 6, 1, pal.wall);
      p.rect(1, 1, 1, 5, pal.wall);
      break;
    case 'rock_base':
      p.rect(0, 0, TILE, TILE, pal.gravel);
      p.speckle(rng, 0, 0, TILE, TILE, 20, pal.stoneDark);
      p.speckle(rng, 0, 0, TILE, TILE, 6, pal.dirtDark);
      break;
    case 'rock_rubble':
      p.rect(0, 0, TILE, TILE, pal.dirtDark);
      p.speckle(rng, 0, 0, TILE, TILE, 10, pal.gravel);
      for (let i = 0; i < 9; i++) {
        const x = rng.int(1, 12);
        const y = rng.int(1, 12);
        const s = rng.int(2, 3);
        p.rect(x, y, s, s, pal.stone);
        p.px(x, y, pal.stoneHi);
        p.px(x + s - 1, y + s - 1, pal.stoneDark);
      }
      break;
    case 'water0':
    case 'water1': {
      // Deep channel: the water is painted in the ground layer (render/views/ground.ts) so its shore can
      // wander; the tile is short ripple streaks running across the current (screen-horizontal),
      // kept `SHORE.max` in from the edges so they never land on the bank.
      const m = SHORE.max;
      for (let i = 0; i < 3; i++) {
        const w = rng.int(3, 4);
        const x = rng.int(m, TILE - m - w);
        const y = m + ((rng.int(0, 2) * 3 + (name === 'water1' ? 1 : 0)) % (TILE - 2 * m));
        p.rect(x, y, w, 1, pal.waterLight);
      }
      break;
    }
    case 'shallows0':
    case 'shallows1': {
      // Shallows: glints over the silty water painted in the ground layer, and now and then foam.
      const m = SHORE.max;
      for (let i = 0; i < 2; i++) {
        const x = rng.int(m, TILE - m - 3);
        const y = m + ((rng.int(0, 2) * 3 + (name === 'shallows1' ? 1 : 0)) % (TILE - 2 * m));
        p.rect(x, y, 3, 1, pal.shallowLight);
      }
      if (name === 'shallows1') p.px(rng.int(m, TILE - m - 1), rng.int(m, TILE - m - 1), pal.foam);
      break;
    }
    case 'building_flattened':
      p.rect(0, 0, TILE, TILE, pal.dirt);
      p.speckle(rng, 0, 0, TILE, TILE, 16, pal.rubbleDark);
      p.speckle(rng, 0, 0, TILE, TILE, 8, pal.rubble);
      p.speckle(rng, 0, 0, TILE, TILE, 8, pal.dirtDark);
      break;

    // ── Common features ─────────────────────────────────────────────────────────────────────
    case 'tankTrap_intact':
    case 'tankTrap_damaged': {
      // Three concrete pyramids, lit from the upper left, with shadows down-right, on open ground.
      const teeth: [number, number][] = name === 'tankTrap_intact' ? [[4, 4], [11, 6], [6, 11]] : [[4, 4], [10, 10]];
      for (const [x, y] of teeth) {
        p.rect(x - 1, y + 1, 6, 5, 'rgba(10,10,8,0.45)');
        p.rect(x - 2, y - 2, 5, 5, PAL.concrete);
        p.rect(x - 2, y - 2, 5, 1, PAL.concreteHi);
        p.rect(x - 2, y - 2, 1, 5, PAL.concreteHi);
        p.px(x, y, PAL.concreteHi);
        p.rect(x + 2, y - 1, 1, 4, PAL.concreteDark);
        p.rect(x - 1, y + 2, 4, 1, PAL.concreteDark);
      }
      if (name === 'tankTrap_damaged') p.speckle(rng, 6, 2, 8, 8, 7, PAL.concreteDark);
      break;
    }
    case 'tankTrap_down':
      for (let i = 0; i < 7; i++) p.rect(rng.int(1, 13), rng.int(1, 13), rng.int(1, 2), rng.int(1, 2), rng.pick([PAL.concrete, PAL.concreteDark]));
      break;
    case 'wall_intact':
    case 'wall_damaged':
      // A thick concrete wall: blocks along the tile with a lit top edge and a shadow below, on the
      // ground painted under it.
      p.rect(0, 3, TILE, 10, PAL.concrete);
      p.rect(0, 3, TILE, 2, PAL.concreteHi);
      p.rect(0, 13, TILE, 2, 'rgba(10,10,8,0.5)');
      for (let x = 3; x < TILE; x += 5) p.rect(x, 5, 1, 8, PAL.concreteDark);
      if (name === 'wall_damaged') {
        p.rect(rng.int(2, 9), 3, 5, 4, pal.rubbleDark);
        p.speckle(rng, 0, 3, TILE, 10, 10, PAL.concreteDark);
        p.rect(rng.int(1, 12), rng.int(7, 10), 2, 2, pal.hole);
      }
      break;
    // A bunker is dug into the open ground, painted under it (user's playtest, Dec 6, 2026: "bunkers
    // have the same problem", the square boxes round thin trees; walls too): a ragged berm of dug
    // earth, see-through round it, and no paved apron.
    case 'bunker_intact':
    case 'bunker_damaged':
      // A domed pillbox with a dark firing slit facing forward (screen-up).
      scorch(p, rng, 6.5, [pal.dirtDark, pal.dirt], [pal.dirt, pal.dirtDark]);
      p.disc(9, 9, 7, 'rgba(10,10,8,0.5)');
      p.disc(8, 8, 7, PAL.concrete, PAL.concreteHi, PAL.concreteDark);
      p.disc(8, 8, 4, PAL.concreteDark, PAL.concrete);
      p.rect(4, 2, 8, 2, pal.hole);
      if (name === 'bunker_damaged') {
        p.speckle(rng, 3, 3, 10, 10, 10, pal.hole);
        p.rect(10, 9, 3, 3, pal.rubbleDark);
      }
      break;
    case 'bunker_destroyed':
    case 'wall_destroyed':
      // Blown open: a ragged blot of churned earth with slabs of concrete tipped in it (a bunker's
      // pit dark in the middle), on the ground painted under it.
      scorch(p, rng, 6, [pal.dirtDark, pal.rubbleDark, pal.dirt], [pal.dirt, pal.rubbleDark]);
      if (name === 'bunker_destroyed') p.disc(8, 8, 3, pal.hole);
      for (let i = 0; i < 5; i++) {
        const a = rng.range(0, Math.PI * 2);
        const d = rng.range(3, 5.5);
        p.rect(Math.round(8 + Math.cos(a) * d) - 1, Math.round(8 + Math.sin(a) * d) - 1, rng.int(2, 3), 2, rng.pick([PAL.concrete, PAL.concreteDark, PAL.concreteHi]));
      }
      break;
    case 'bunker_flattened':
    case 'wall_flattened':
      // Crushed into the ground: a low blot of earth and concrete chips.
      scorch(p, rng, 5, [pal.dirt, pal.dirtDark], [pal.dirt, pal.rubbleDark]);
      p.speckle(rng, 4, 4, 8, 8, 8, PAL.concreteDark);
      p.speckle(rng, 4, 4, 8, 8, 4, PAL.concrete);
      break;
    case 'mine':
      // A swept mine: the mine's lid showing through the ground and a warning tick beside it.
      p.disc(8, 8, 3.5, PAL.mineBody, PAL.mineHi);
      p.px(8, 8, PAL.mineHi);
      p.rect(2, 2, 2, 1, pal.warn);
      p.rect(2, 2, 1, 2, pal.warn);
      p.rect(12, 12, 2, 1, pal.warn);
      p.rect(13, 11, 1, 2, pal.warn);
      break;

    // ── Temperate ───────────────────────────────────────────────────────────────────────────
    case 'hedge_floor':
      p.rect(0, 0, TILE, TILE, pal.grassDark);
      p.speckle(rng, 0, 0, TILE, TILE, 24, pal.canopyShadow);
      p.speckle(rng, 0, 0, TILE, TILE, 6, pal.dirt);
      break;
    case 'lawn':
      // Mown grass: the biome's lawn, in faint mowing stripes.
      p.rect(0, 0, TILE, TILE, pal.lawn);
      for (let x = 0; x < TILE; x += 8) p.rect(x, 0, 4, TILE, pal.lawnHi);
      p.speckle(rng, 0, 0, TILE, TILE, 10, pal.lawnDark);
      p.speckle(rng, 0, 0, TILE, TILE, 6, pal.lawn);
      break;
    case 'farm0':
    case 'farm1': {
      // Plowed rows of crops (screen-horizontal furrows), wheat or greens.
      const crop = name === 'farm0' ? PAL.cropA : PAL.cropB;
      p.rect(0, 0, TILE, TILE, pal.dirt);
      for (let y = 0; y < TILE; y += 4) {
        p.rect(0, y, TILE, 2, crop);
        p.speckle(rng, 0, y, TILE, 2, 4, PAL.cropDark);
      }
      p.speckle(rng, 0, 0, TILE, TILE, 4, pal.dirtDark);
      break;
    }
    case 'farm_flattened':
      p.rect(0, 0, TILE, TILE, pal.dirt);
      p.speckle(rng, 0, 0, TILE, TILE, 18, PAL.cropDark);
      p.speckle(rng, 0, 0, TILE, TILE, 10, pal.dirtDark);
      break;

    // ── Arctic ──────────────────────────────────────────────────────────────────────────────
    case 'ice0':
    case 'ice1':
      // Solid ice: pale blue with long glints and a few frozen-in bubbles.
      p.rect(0, 0, TILE, TILE, PAL.ice);
      p.speckle(rng, 0, 0, TILE, TILE, 10, PAL.iceDark);
      p.rect(rng.int(0, 6), rng.int(2, 6), rng.int(5, 9), 1, PAL.iceHi);
      if (name === 'ice1') p.rect(rng.int(4, 9), rng.int(9, 13), rng.int(4, 6), 1, PAL.iceHi);
      break;
    case 'thinIce_intact':
    case 'thinIce_damaged':
      // Thin ice: darker (the water shows through), webbed with cracks once it's stressed.
      p.rect(0, 0, TILE, TILE, PAL.thinIce);
      p.speckle(rng, 0, 0, TILE, TILE, 14, PAL.iceDark);
      p.rect(rng.int(1, 8), rng.int(2, 12), rng.int(4, 6), 1, PAL.iceHi);
      if (name === 'thinIce_damaged') {
        let x = rng.int(2, 6);
        let y = rng.int(2, 6);
        for (let i = 0; i < 10; i++) {
          p.px(x, y, PAL.iceCrack);
          x = Math.min(15, x + rng.int(0, 1));
          y = Math.min(15, y + rng.int(0, 2));
        }
        p.rect(rng.int(3, 11), rng.int(3, 11), 2, 2, pal.waterDeep);
      }
      break;

    // ── Industrial ──────────────────────────────────────────────────────────────────────────
    case 'factory_intact0':
    case 'factory_intact1':
    case 'factory_damaged':
      // Factory hall roof: sawtooth skylight rows (screen-horizontal), corrugated, grimy.
      p.rect(0, 0, TILE, TILE, PAL.rust);
      for (let y = 0; y < TILE; y += 4) {
        p.rect(0, y, TILE, 1, PAL.rustHi);
        p.rect(0, y + 2, TILE, 1, name === 'factory_intact1' ? PAL.steelDark : PAL.girder);
      }
      p.speckle(rng, 0, 0, TILE, TILE, 10, PAL.concreteDark);
      if (name === 'factory_damaged') {
        p.rect(rng.int(1, 8), rng.int(1, 8), 6, 5, pal.hole);
        p.rect(rng.int(1, 8), rng.int(1, 8), 6, 1, PAL.girderHi);
        p.speckle(rng, 0, 0, TILE, TILE, 8, pal.hole);
      }
      break;
    case 'factory_destroyed':
      rubble(p, rng, pal);
      // Twisted roof girders.
      p.rect(1, 4, 12, 1, PAL.girderHi);
      p.rect(4, 2, 1, 11, PAL.girder);
      p.rect(9, 7, 6, 1, PAL.rust);
      break;
    case 'tank_pad':
      p.rect(0, 0, TILE, TILE, PAL.concreteDark);
      p.speckle(rng, 0, 0, TILE, TILE, 12, PAL.concrete);
      p.speckle(rng, 0, 0, TILE, TILE, 6, pal.hole);
      break;
    // ── Desert ──────────────────────────────────────────────────────────────────────────────
    case 'wadi0':
    case 'wadi1':
      // A dry bed: darker packed sand, pebbles, a few cracks where water last stood.
      p.rect(0, 0, TILE, TILE, pal.dirt);
      p.speckle(rng, 0, 0, TILE, TILE, 14, pal.dirtDark);
      p.speckle(rng, 0, 0, TILE, TILE, 8, pal.stone);
      p.speckle(rng, 0, 0, TILE, TILE, 3, pal.stoneHi);
      if (name === 'wadi1') {
        p.rect(rng.int(1, 8), rng.int(2, 6), 5, 1, pal.dirtDark);
        p.rect(rng.int(3, 10), rng.int(9, 13), 4, 1, pal.dirtDark);
      }
      break;
    case 'derrick_pad':
      p.rect(0, 0, TILE, TILE, pal.dirtDark);
      p.speckle(rng, 0, 0, TILE, TILE, 12, pal.dirt);
      // An oil stain around the wellhead.
      p.disc(8, 9, 4, pal.hole);
      p.speckle(rng, 3, 4, 10, 10, 6, pal.ash);
      break;

    // ── Blasted wasteland ───────────────────────────────────────────────────────────────────
    case 'wreck_intact0':
    case 'wreck_intact1':
      wreck(p, rng, pal, name === 'wreck_intact0' ? 0 : 1, false);
      break;
    case 'wreck_damaged':
      wreck(p, rng, pal, 0, true);
      break;
    case 'wreck_destroyed':
      // Cut apart: scrap plates and a track run in a ragged blot of dirt.
      scorch(p, rng, 6, [pal.dirtDark, pal.ash], [pal.ash, pal.dirtDark]);
      for (let i = 0; i < 6; i++) p.rect(rng.int(3, 11), rng.int(3, 11), rng.int(2, 3), rng.int(1, 2), rng.pick([PAL.wreck, PAL.wreckHi, PAL.rust]));
      p.rect(3, 11, 9, 2, PAL.wreckDark);
      break;
    case 'wreck_flattened':
      // Crushed flat: scrap pressed into the earth.
      scorch(p, rng, 5, [pal.dirt, pal.dirtDark], [pal.dirt, pal.ash]);
      p.speckle(rng, 4, 4, 8, 8, 8, PAL.wreckDark);
      p.speckle(rng, 4, 4, 8, 8, 4, PAL.rust);
      break;
    case 'sunk_girder0':
    case 'sunk_girder1':
    case 'sunk_girder2':
    case 'sunk_girder3':
    case 'sunk_plank0':
    case 'sunk_plank1':
    case 'sunk_plank2':
    case 'sunk_plank3':
      sunkBridge(p, rng, pal, name.startsWith('sunk_girder') ? 'girder' : 'plank', Number(name.at(-1)));
      break;
    case 'glass0':
    case 'glass1':
      // Fused glass: near-black green with long, sharp glints.
      p.rect(0, 0, TILE, TILE, PAL.glass);
      p.speckle(rng, 0, 0, TILE, TILE, 12, PAL.glassDark);
      p.rect(rng.int(0, 6), rng.int(1, 6), rng.int(4, 8), 1, PAL.glassHi);
      if (name === 'glass1') p.px(rng.int(2, 13), rng.int(8, 13), PAL.glassHi);
      p.speckle(rng, 0, 0, TILE, TILE, 3, pal.ash);
      break;

    case 'track':
      // Hardened main line: pale concrete sleepers close together on a deep ballast bed. Where it
      // steps sideways it's drawn by `drawBend` instead.
      p.rect(0, 0, TILE, TILE, pal.gravel);
      p.speckle(rng, 0, 0, TILE, TILE, 18, pal.stoneDark);
      for (let y = 0; y < TILE; y += 3) p.rect(1, y, 14, 2, pal.stone);
      hardRails(p);
      break;
    case 'ballast':
      // The gravel between the main line's two tracks: the same bed, raked level.
      p.rect(0, 0, TILE, TILE, pal.gravel);
      p.speckle(rng, 0, 0, TILE, TILE, 22, pal.stoneDark);
      p.speckle(rng, 0, 0, TILE, TILE, 9, pal.stone);
      p.speckle(rng, 0, 0, TILE, TILE, 2, pal.stoneHi);
      break;
    case 'tunnel_in':
    case 'tunnel_out':
    case 'tunnel_cap': {
      // A tunnel portal: a concrete headwall over the line. Its top and wings are slab; over each
      // track, the dark of the tunnel fills most of the tile under a hazard-striped lintel, the
      // rails running into it. Ahead is up the screen: the way in opens at the tile's bottom edge,
      // the way out at its top.
      p.rect(0, 0, TILE, TILE, PAL.concreteDark);
      p.speckle(rng, 0, 0, TILE, TILE, 14, PAL.concrete);
      p.rect(0, 0, TILE, 1, PAL.concreteHi);
      p.rect(0, TILE - 1, TILE, 1, PAL.outline);
      if (name === 'tunnel_cap') {
        p.rect(0, 7, TILE, 1, PAL.outline);
        p.rect(7, 0, 1, TILE, PAL.outline);
        break;
      }
      const into = name === 'tunnel_in';
      p.rect(1, into ? 4 : 0, 14, 12, pal.hole);
      for (const x of [3, 11]) p.rect(x, into ? TILE - 4 : 0, 2, 4, PAL.railSteel);
      for (let x = 0; x < TILE; x += 2) p.rect(x, into ? 2 : 12, 2, 2, x % 4 === 0 ? PAL.warn : PAL.outline);
      for (const x of [0, TILE - 1]) p.px(x, into ? 1 : 14, PAL.amberHot);
      break;
    }
    case 'rail':
    case 'rail_torn':
    case 'rail_across':
    case 'rail_across_torn': {
      // Two rails on wooden sleepers over ballast: running with the travel (screen-vertical), or
      // across the field (`_across`: the same tile, turned a quarter).
      const across = name === 'rail_across' || name === 'rail_across_torn';
      const bar = (a: number, b: number, la: number, lb: number, color: string) => (across ? p.rect(b, a, lb, la, color) : p.rect(a, b, la, lb, color));
      p.rect(0, 0, TILE, TILE, pal.gravel);
      p.speckle(rng, 0, 0, TILE, TILE, 14, pal.stoneDark);
      for (let y = 1; y < TILE; y += 4) bar(2, y, 12, 2, PAL.sleeper);
      if (name === 'rail' || name === 'rail_across') {
        bar(4, 0, 1, TILE, PAL.railSteel);
        bar(11, 0, 1, TILE, PAL.railSteel);
      } else {
        // Torn up: bent rail ends and scattered sleepers.
        bar(4, 0, 1, 6, PAL.railSteel);
        bar(5, 6, 1, 3, PAL.railSteel);
        bar(11, 9, 1, 7, PAL.railSteel);
        bar(10, 6, 1, 3, PAL.railSteel);
        p.speckle(rng, 0, 0, TILE, TILE, 8, pal.dirtDark);
      }
      break;
    }
  }
}
