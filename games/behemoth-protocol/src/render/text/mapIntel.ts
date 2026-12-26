import { APPROACHES } from '../../content/approaches';
import { BIOMES, type BiomeId } from '../../content/biomes';
import { DOCTRINES } from '../../content/doctrines';
import type { BattleIntel } from '../../sim/sectorMap';

/**
 * The words of a battle node's intel on the sector map (SPEC §3.1), for the map screen's panel and
 * for what is printed of it in Node. Pure: no Phaser.
 */

/** The map's intel panel: its width at the screen's right edge, and the gap its text keeps from the edge. A value is set in 4 more. */
export const INTEL_W = 160;
export const INTEL_MARGIN = 4;

/** The ground line's value: the approach, or the biome's own mix; `?` while fogged. A river battle's ends `, along a river`, fogged or not (SPEC §W2). */
export function groundLine(intel: BattleIntel, biome: BiomeId, fogged: boolean): string {
  const ground = fogged ? '?' : intel.approach ? APPROACHES[intel.approach].name : `${BIOMES[biome].name} mix`;
  return intel.river ? `${ground}, along a river` : ground;
}

/** The defenders line's value: the doctrine and what it fields; `?` while fogged. A river battle's ends `, with boats`, fogged or not (SPEC §W2). */
export function defendersLine(intel: BattleIntel, fogged: boolean): string {
  const d = DOCTRINES[intel.doctrine];
  const defenders = fogged ? '?' : `${d.name}: ${d.intel.toLowerCase()}`;
  return intel.river ? `${defenders}, with boats` : defenders;
}
