import { BIOMES } from '../content/biomes';
import { DEPOT } from '../content/tuning';
import { currentBiome, type RunState } from '../sim/run';

/**
 * The depot header's line under the callsign: the sector the run stands in and its biome, then any
 * supply caches. A practice depot (`?depot=N`) stands in sector 1 whatever its stock was drawn for, so
 * a stock drawn for another sector (`stock`, 0 for sector 1: ⌈N/2⌉, or `?sector`) is named after it
 * ("Sector 1: Temperate   Stock for sector 4"). A practice depot has no caches, so the line is never
 * longer than a real depot's can be.
 */
export function sectorLine(run: RunState, stock?: number): string {
  const here = run.at?.sector ?? 0;
  // `total` leaves out actions bought, so they never read as a cache.
  const cache = (run.depot?.total ?? DEPOT.actions) - DEPOT.actions;
  const cacheNote = cache > 0 ? `   Supply ${cache === 1 ? 'cache' : 'caches'}: +${cache} ${cache === 1 ? 'action' : 'actions'}` : '';
  const stockNote = stock !== undefined && stock !== here ? `   Stock for sector ${stock + 1}` : '';
  return `Sector ${here + 1}: ${BIOMES[currentBiome(run)].name}${cacheNote}${stockNote}`;
}
