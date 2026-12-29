import { describe, expect, it } from 'vitest';
import { BIOMES } from '../../src/content/biomes';
import { sectorLine } from '../../src/scenes/depotHeader';
import { openDepot } from '../../src/sim/depot';
import { enterMapNode, newRun, type RunState } from '../../src/sim/run';
import { reachable } from '../../src/sim/sectorMap';
import { charsIn, textWidth } from '../../src/render/text/textLayout';

/**
 * The depot header's sector line (src/scenes/depotHeader.ts `sectorLine`; docs/features/10-depot.md):
 * the sector it names and the biome beside it are the same sector's. A practice depot (`?depot=N`)
 * stands in sector 1 and names a stock drawn for another sector after them.
 */

/** A practice depot as BootScene opens one: the run's opening battle entered, then the depot after `depot` battles, its stock for `?sector` or ⌈N/2⌉. */
function practice(depot: number, sector: number | null = null): { run: RunState; stock: number } {
  let run = enterMapNode(newRun(7), reachable(newRun(7).map, null)[0]!);
  const stock = sector !== null ? sector - 1 : Math.floor((depot - 1) / 2);
  run = { ...run, battle: depot, next: 'depot', depot: openDepot({ ...run, battle: depot }, run.behemoth, depot, stock) };
  return { run, stock };
}

/** The sector a line names first, and the biome beside it. */
function named(line: string): { sector: number; biome: string } {
  const m = /^Sector (\d+): ([^ ]+(?: [a-z]+)?)/.exec(line)!;
  return { sector: Number(m[1]), biome: m[2]! };
}

describe('the depot header’s sector line', () => {
  it('for a practice depot names the sector it stands in with that sector’s biome, and the sector its stock is for after them', () => {
    for (const [depot, sector, stockFor] of [
      [1, null, null],
      [3, null, 2],
      [7, null, 4],
      [3, 5, 5],
    ] as const) {
      const { run, stock } = practice(depot, sector);
      const line = sectorLine(run, stock);
      const n = named(line);
      // The run stands in sector 1, the map's first: the sector named and its biome agree.
      expect(n.sector).toBe(1);
      expect(n.biome).toBe(BIOMES[run.map.sectors[n.sector - 1]!.biome].name);
      if (stockFor === null) expect(line).toBe(`Sector 1: ${n.biome}`);
      else expect(line).toBe(`Sector 1: ${n.biome}   Stock for sector ${stockFor}`);
    }
    // Past the map's end (3 sectors) too.
    expect(practice(7).run.map.sectors.length).toBeLessThan(4);
  });

  it('for a depot of the run reads as before: its sector, its biome, and its caches', () => {
    const { run } = practice(1);
    const deeper: RunState = { ...run, at: { sector: 1, node: 0 }, depot: { ...run.depot!, total: run.depot!.total + 2 } };
    expect(sectorLine(deeper)).toBe(`Sector 2: ${BIOMES[run.map.sectors[1]!.biome].name}   Supply caches: +2 actions`);
  });

  it('is never longer than a depot of the run’s line can be, and fits the header at the smallest screen', () => {
    const longestBiome = Object.values(BIOMES).reduce((a, b) => (b.name.length > a.length ? b.name : a), '');
    const run = `Sector 9: ${longestBiome}   Supply caches: +9 actions`;
    const practiceLongest = `Sector 1: ${longestBiome}   Stock for sector 99`;
    expect(textWidth(practiceLongest)).toBeLessThan(textWidth(run));
    // The header's line is the screen's width less 26 px; the smallest screen `?res` gives is 480 wide.
    expect(practiceLongest.length).toBeLessThanOrEqual(charsIn(480 - 26));
  });
});
