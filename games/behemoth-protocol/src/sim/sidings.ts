import { TERRAIN_GEN } from '../content/tuning';
import { spawnEnemy } from './enemies';
import { frameRight } from './frame';
import type { World } from './world';

/**
 * Gun cars standing on a city's rail lines (SPEC §4.6 "The city"; user's call, Nov 2026: "some rail
 * lines might have cars (gun cars) that aren't moving"). The terrain says where they stand
 * (`Terrain.parkedCars`, a district's `sidings`); each is put on the field as the armored train's
 * gun car, a chunk before its district comes into view, and fights from where it is. They're over
 * and above the battle's threat, and there are none in a battle with no defenders.
 */
export function stepSidings(w: World): void {
  if (w.encounter.off || w.lastStand) return;
  const chunk = TERRAIN_GEN.chunkCols * TERRAIN_GEN.tileSize;
  const upTo = Math.floor(frameRight(w.frame) / chunk) + 1;
  while (w.sidingsTo < upTo) {
    w.sidingsTo++;
    for (const s of w.terrain.parkedCars(w.sidingsTo)) {
      // Not where a river, a works, or a crater has taken the line.
      const t = w.terrain.tileAt(s.x, s.y);
      if (t && (t.mat !== 'rail' || t.state !== 'intact')) continue;
      const e = spawnEnemy(w, 'trainGunCar', s.x, s.y);
      e.heading = s.heading;
      e.vx = 0;
    }
  }
}
