import type Phaser from 'phaser';
import type { BiomeId } from '../../content/biomes';
import { HALL_STYLES, ROAD_STYLES, STRUCTURES, structuresOf, TREE_IDS } from '../../content/structures';
import type { Look } from '../looks';
import { canvasTexture } from '../painter';
import { SOFT_FRAMES, softFrame } from '../views/softEdges';
import { BEND_W, BENDS, CLUMP, CLUMP_FRAMES, CRATER_SIZES, CRATER_VARIANTS, frameName, TILE, TILE_FRAMES, TRENCH_VARIANTS } from '../views/tileFrames';

/**
 * The terrain's two sheets (SPEC §4.6): a tile sheet and a raised-overlay sheet per biome and look,
 * each frame where it has always been on its sheet, holding nothing until the light pilot puts the
 * lit pictures in (render/lit/, `LightPilot.swap`; the see-through tile `clear` stays clear).
 */

export { CLUMP, TILE, tileFrame, tileOverlay } from '../views/tileFrames';

/**
 * The tile and overlay sheets for a biome in a look (render/looks.ts), made the first time a battle
 * needs them. Returns their texture keys.
 */
export function lookSheets(scene: Phaser.Scene, biome: BiomeId, look: Look): { tiles: string; clumps: string } {
  const tiles = `tiles_${biome}_${look.id}`;
  const clumps = `clumps_${biome}_${look.id}`;
  if (scene.textures.exists(tiles) && scene.textures.exists(clumps)) return { tiles, clumps };
  packSheet(scene, tiles, tilePieces(biome));
  packSheet(scene, clumps, clumpPieces());
  return { tiles, clumps };
}

/** A piece of a sheet and the frames cut from it (offsets inside the piece). */
interface Piece {
  w: number;
  h: number;
  frames: [name: string, x: number, y: number, w: number, h: number][];
}

const single = (name: string, size: number): Piece => ({ w: size, h: size, frames: [[name, 0, 0, size, size]] });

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
  const tex = canvasTexture(scene, key, width, y + shelf, () => {});
  for (const pc of order) {
    const [px, py] = at.get(pc)!;
    for (const [name, fx, fy, fw, fh] of pc.frames) tex.add(name, 0, px + fx, py + fy, fw, fh);
  }
}

/** Every tile frame a biome's battles can use, in the order the sheet has always been packed in: a frame put in among the others would move every one after it. */
function tilePieces(biome: BiomeId): Piece[] {
  const out: Piece[] = TILE_FRAMES.map((name) => single(name, TILE));
  // Water, woods, and hedges with corners rounded off (render/views/softEdges.ts).
  for (const name of SOFT_FRAMES) for (let mask = 1; mask < 16; mask++) out.push(single(softFrame(name, mask), TILE));
  for (const style of ROAD_STYLES) for (let links = 0; links < 16; links++) for (let v = 0; v < 2; v++) out.push(single(frameName.road(style, links, v), TILE));
  for (let links = 0; links < 16; links++) for (const d of [false, true]) out.push(single(frameName.wall(links, d), TILE));
  for (const s of [false, true]) for (const d of [false, true]) out.push(single(frameName.footbridge(s, d), TILE));
  // Craters, whole and cut into tiles like structures.
  for (const size of CRATER_SIZES) {
    for (let v = 0; v < CRATER_VARIANTS[size]; v++) {
      const frames: Piece['frames'] = [];
      for (let dc = 0; dc < size; dc++) for (let dr = 0; dr < size; dr++) frames.push([frameName.crater(size, v, dc, dr), dr * TILE, (size - 1 - dc) * TILE, TILE, TILE]);
      out.push({ w: size * TILE, h: size * TILE, frames });
    }
  }
  for (const light of [false, true]) for (let edges = 0; edges < 4; edges++) for (const d of [false, true]) out.push(single(frameName.bridge(light, edges, d), TILE));
  for (let edges = 0; edges < 4; edges++) for (const rails of [false, true]) for (const d of [false, true]) out.push(single(frameName.railBridge(edges, rails, d), TILE));
  // Structures, whole and cut into tiles (screen x is the row, y counts down from the front).
  for (const id of structuresOf(biome)) {
    const def = STRUCTURES[id];
    for (let style = 0; style < def.styles; style++) {
      for (const d of [false, true]) {
        const frames: Piece['frames'] = [];
        for (let dc = 0; dc < def.cols; dc++) for (let dr = 0; dr < def.rows; dr++) frames.push([frameName.structure(id, style, dc, dr, d), dr * TILE, (def.cols - 1 - dc) * TILE, TILE, TILE]);
        out.push({ w: def.rows * TILE, h: def.cols * TILE, frames });
      }
    }
  }
  for (let style = 0; style < HALL_STYLES; style++) {
    for (const d of [false, true]) {
      const frames: Piece['frames'] = [];
      for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) frames.push([frameName.hall(style, x, y, d), x * TILE, y * TILE, TILE, TILE]);
      out.push({ w: 3 * TILE, h: 3 * TILE, frames });
    }
  }
  // A road bridge's wreck (the river's section 3), then a trench's pieces (SPEC §4.5 "Trenches"), last of all.
  for (let v = 0; v < 4; v++) out.push(single(frameName.sunkDeck(v), TILE));
  for (let v = 0; v < 4; v++) out.push(single(frameName.sunkSlab(v), TILE));
  for (let links = 0; links < 16; links++) for (let v = 0; v < TRENCH_VARIANTS; v++) out.push(single(frameName.trench(links, v), TILE));
  return out;
}

/** Every overlay frame: the clumps, tree species, cars, and a track's or road's bends. */
function clumpPieces(): Piece[] {
  const out: Piece[] = CLUMP_FRAMES.map((name) => single(name, CLUMP));
  for (const species of TREE_IDS) for (let v = 0; v < 2; v++) out.push(single(frameName.tree(species, v), CLUMP));
  for (const o of ['v', 'h'] as const) for (let v = 0; v < 4; v++) for (let state = 0; state < 4; state++) out.push(single(frameName.car(o === 'v', v, state), CLUMP));
  for (const [kind, into, out_] of BENDS) out.push({ w: BEND_W, h: TILE, frames: [[frameName.bend(kind, into, out_), 0, 0, BEND_W, TILE]] });
  return out;
}
