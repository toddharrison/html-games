import { describe, expect, it, vi } from 'vitest';
import { fitReadout, type ReadoutRow } from '../../src/render/hud';

/** The battle HUD's component readout on a crowded hull (render/hud.ts `fitReadout`). */

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

const part = (name: string, health: number, section: string): ReadoutRow => ({ name, value: health > 0 ? `${Math.round(health * 100)}%` : 'OFF', health, section });

/** A big hull's rows: five core parts, eight weapons, a trailer with a sentinel bay (its drones row after it). */
function big(weapon: (i: number) => number = () => 1): ReadoutRow[] {
  const rows = [
    ...['Reactor', 'Treads', 'Sensors', 'Fire ctrl', 'Magazine'].map((n) => part(n, 1, 'Core')),
    ...Array.from({ length: 8 }, (_, i) => part(`Gun ${i + 1}`, weapon(i), 'Weapons')),
    part('Trailer', 1, 'Trailer'),
    part('Sentinels', 1, 'Trailer'),
  ];
  rows.push({ name: ' drones', value: '2/2', health: null, section: 'Trailer', of: rows.length - 1, alone: 'Sentinels' });
  return rows;
}

describe("the HUD's component readout", () => {
  it('shows every row as it is when they fit', () => {
    const rows = big();
    expect(fitReadout(rows, rows.length)).toEqual(rows.map((r) => [r.name, r.value]));
  });

  it("folds a section's whole parts into one row when crowded, the biggest section first and only as many as it takes; a damaged part keeps its own row", () => {
    const rows = big((i) => (i === 3 ? 0.4 : 1));
    expect(fitReadout(rows, 11)).toEqual([
      ...['Reactor', 'Treads', 'Sensors', 'Fire ctrl', 'Magazine'].map((n) => [n, '100%']),
      ['Weapons x7', '100%'],
      ['Gun 4', '40%'],
      ['Trailer', '100%'],
      ['Sentinels', '100%'],
      [' drones', '2/2'],
    ]);
    expect(fitReadout(rows, 6)).toEqual([
      ['Core x5', '100%'],
      ['Weapons x7', '100%'],
      ['Gun 4', '40%'],
      ['Trailer', '100%'],
      ['Sentinels', '100%'],
      [' drones', '2/2'],
    ]);
  });

  it("names a drone bay's drones row after the bay once the bay's own row is folded", () => {
    expect(fitReadout(big(), 4)).toEqual([
      ['Core x5', '100%'],
      ['Weapons x8', '100%'],
      ['Trailer x2', '100%'],
      ['Sentinels', '2/2'],
    ]);
  });

  it('folds a level of damage at a time when even that is too long, the worst parts last', () => {
    const health = [1, 0.9, 0.5, 0.5, 0.2, 0.2, 0.1, 0];
    const rows = big((i) => health[i]!);
    // Whole and green parts folded (the weapons' worst of them shown), the amber and worse kept.
    expect(fitReadout(rows, 10)).toEqual([
      ['Core x5', '100%'],
      ['Weapons x2', '90%'],
      ['Gun 3', '50%'],
      ['Gun 4', '50%'],
      ['Gun 5', '20%'],
      ['Gun 6', '20%'],
      ['Gun 7', '10%'],
      ['Gun 8', 'OFF'],
      ['Trailer x2', '100%'],
      ['Sentinels', '2/2'],
    ]);
    expect(fitReadout(rows, 6)).toEqual([
      ['Core x5', '100%'],
      ['Weapons x6', '20%'],
      ['Gun 7', '10%'],
      ['Gun 8', 'OFF'],
      ['Trailer x2', '100%'],
      ['Sentinels', '2/2'],
    ]);
  });

  it('cuts what still does not fit, saying how many more', () => {
    expect(fitReadout(big(), 3)).toEqual([
      ['Core x5', '100%'],
      ['Weapons x8', '100%'],
      ['+2 more', ''],
    ]);
  });
});
