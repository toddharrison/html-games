import type { OpenLight, Rgb } from '@html-games/light/webgl';
import { LIGHT } from '../../content/tuning';
import { viewX, viewY } from '../../viewTransform';
import type { SearchLamps } from './searchLamps';

const RAD = Math.PI / 180;

/** A searchlight as the battle's light offers it: its light, its claim on a shadow, and whether a wall carries it (asked whether the Monolith covers it, as any unit's lamp is). */
export interface SearchOffer {
  key: string;
  light: OpenLight;
  cast: number;
  wall: boolean;
}

/**
 * The searchlights' light (`LIGHT.search`; SPEC §11.5 "Searchlights"; render/light/searchLamps.ts moves
 * them): each a spotlight that throws shadows, at its lamp's place and height, along its beam, at
 * its lamp's level of its strength. Only those whose beam could reach the view's rectangle `view`
 * (view coordinates) are offered, so a lamp under the frame's foot is lit as soon as its light could
 * fall on what the screen shows, before the lamp itself is on it. Their claim on a shadow comes after
 * every claim of the battle's first group (the explosions, the flashes, the test lights, the laser
 * tower's beam, the hull's spotlights: `1 + 1 / (1 + strength)`, under 2) and before what burns (2),
 * one that holds the hull before one that wanders.
 */
export function searchLights(s: SearchLamps | null, view: { x: number; y: number; w: number; h: number }): SearchOffer[] {
  const out: SearchOffer[] = [];
  const S = LIGHT.search;
  const color: Rgb = [S.color[0]!, S.color[1]!, S.color[2]!];
  for (const l of s?.lamps ?? []) {
    if (l.level <= 0) continue;
    const own = l.on === 'mono' ? S.mono : S.wall;
    const [x, y] = [viewX(l.x, l.y), viewY(l.x)];
    const dx = Math.max(view.x - x, 0, x - (view.x + view.w));
    const dy = Math.max(view.y - y, 0, y - (view.y + view.h));
    if (Math.hypot(dx, dy) >= own.reach) continue;
    out.push({
      key: l.key,
      light: { x, y, z: l.z, color: [...color], strength: own.strength * l.level, add: S.add, reach: own.reach, shadows: true, spot: { bearing: l.aim, spread: own.spread * RAD, edge: own.edge * RAD } },
      cast: 2 - (l.held ? 2e-9 : 1e-9),
      wall: l.on === 'wall',
    });
  }
  return out;
}
