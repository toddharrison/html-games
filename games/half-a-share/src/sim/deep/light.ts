// The level as the light sees it: which tiles stop light and how much each throws back, and the glows that are
// lights of their own (SPEC 8.7: glow-worms, the crystal; and the daylight at the adit's mouth), as sources in the
// sim's field.

import type { LightGrid, LightSource } from '@html-games/light';
import { KINDS } from '../../content/deep.ts';
import { GLOWS } from '../../content/light.ts';
import type { Level } from './level.ts';

export function lightGrid(l: Level): LightGrid {
  return {
    w: l.w,
    h: l.h,
    opaque: l.kind.map((k) => (KINDS[k]!.opaque ? 1 : 0)),
    reflect: l.kind.map((k) => KINDS[k]!.reflect),
  };
}

/** The level's own glows as sources: each tile of glow-worms, by how many, the day at the mouth, the crystal's rest glow. */
export function glowSources(l: Level): LightSource[] {
  const out: LightSource[] = [];
  for (let i = 0; i < l.glow.length; i++) {
    const g = l.glow[i]!;
    if (g > 0) out.push({ x: i % l.w, y: Math.floor(i / l.w), power: GLOWS.worm.power * g, radius: GLOWS.worm.radius });
  }
  out.push({ x: l.mouth.x, y: l.mouth.y, power: GLOWS.day.power, radius: GLOWS.day.radius });
  out.push({ x: l.crystalFront.x, y: l.crystalFront.y, power: GLOWS.crystal.power, radius: GLOWS.crystal.radius });
  return out;
}
