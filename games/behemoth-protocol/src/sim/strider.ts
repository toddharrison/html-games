import type { ObstacleClass } from '../content/obstacles';
import { STRUCTURES } from '../content/structures';
import { hoverable, MATERIALS } from '../content/terrain';
import { LEGS } from '../content/tuning';
import { component, hullToWorld, type BehemothState } from './behemoth';
import { orientedBox, type Box, type Rect } from './math';
import type { Terrain, Tile, Underfoot } from './terrain';

/**
 * A hull on legs (SPEC §5.5, the Strider): what its legs and its height change, keyed on
 * `drive.kind === 'legs'`. It steps over everything up to the medium class, rock, and soft ground;
 * only a foot crushes, and only what's small (`footCrushes`); it wades deep water at cruise with no
 * wear (`legGround`); and it stands tall, so its fire and fire at it pass low cover
 * (`Terrain.lineBlocked`'s `over`).
 */

/** A hull on legs: it steps over things and stands tall. */
export function legged(b: BehemothState): boolean {
  return b.chassis.drive.kind === 'legs';
}

/** A working leg's foot: its pad (`LEGS.footPad` square, turned with the hull) round its first anchor. */
export interface Foot {
  id: string;
  box: Box;
}

/** Where the working legs' feet are now. A lost leg has none: it's folded up off the ground. */
export function feet(b: BehemothState): Foot[] {
  const half = LEGS.footPad / 2;
  return b.chassis.drive.sets
    .filter((set) => (component(b, set.id)?.hp ?? 0) > 0)
    .map((set) => {
      const at = hullToWorld(b, set.anchors[0]!);
      return { id: set.id, box: orientedBox(at.x, at.y, half, half, b.heading) };
    });
}

/**
 * Whether a legged hull passes over a tile untouched: anything short of the heavy class (rubble,
 * wrecks, craters, tank traps, small buildings, rock), unless it's a large building still standing
 * (`MaterialDef.tall`, `StructureDef.tall`), which it shoulders through as any hull does.
 */
export function stepsOver(t: Tile): boolean {
  const cls = MATERIALS[t.mat].obstacle[t.state];
  if (cls === 'heavy') return false;
  const standing = t.state === 'intact' || t.state === 'damaged';
  return !(standing && (MATERIALS[t.mat].tall || (t.art?.kind === 'structure' && STRUCTURES[t.art.id].tall)));
}

/** What a foot comes down on and crushes, a tile or a unit: troops, mines, trees and hedges, cars, light vehicles. */
export function footCrushes(cls: ObstacleClass): boolean {
  return cls === 'soft' || cls === 'trivial' || cls === 'light';
}

/**
 * What a legged hull has under it (SPEC §5.5): water, shallow or deep, holds it to cruise with no
 * wear (it wades); drifts and dunes cost it nothing; ice still takes its grip, as `Terrain.groundAt`
 * has it. The HUD's tag is WADE in water, else the ice's when there's no water.
 */
export function legGround(t: Terrain, fp: Rect): Underfoot {
  const ground = t.groundAt(fp);
  const area = (fp.x1 - fp.x0) * (fp.y1 - fp.y0);
  let water = 0;
  const ts = t.tileSize;
  for (let c = Math.floor(fp.x0 / ts); c * ts < fp.x1; c++) {
    for (let r = Math.max(0, Math.floor(fp.y0 / ts)); r < t.rows && r * ts < fp.y1; r++) {
      const tile = t.tile(c, r);
      if (!tile || !MATERIALS[tile.mat].wading || !hoverable(tile.mat)) continue;
      const ox = Math.min(fp.x1, (c + 1) * ts) - Math.max(fp.x0, c * ts);
      const oy = Math.min(fp.y1, (r + 1) * ts) - Math.max(fp.y0, r * ts);
      water += (ox * oy) / area;
    }
  }
  // `groundAt`'s tag is a wading one (a drift's, a dune's) when it capped the speed: the legs ignore those.
  const label = water > 0.05 ? WADE : ground.cruise + ground.min > 0.05 ? null : ground.label;
  return { cruise: water, min: 0, wear: 0, shallows: water, waterWear: 0, grip: ground.grip, label };
}

/** The HUD's tag for a legged hull in water, as shallows read for any hull. */
const WADE = MATERIALS.shallows.wading!.label;
