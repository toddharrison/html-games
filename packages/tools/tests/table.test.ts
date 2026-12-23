import { afterEach, expect, it, vi } from 'vitest';
import { printColumns, printTable } from '../src/index.mjs';

/** What `print` sends to `console.log`, a line each call, joined as the terminal shows it. */
function printed(print: () => void): string {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  print();
  return log.mock.calls.map((args) => args.join(' ')).join('\n') + '\n';
}
afterEach(() => vi.restoreAllMocks());

it('prints a markdown table, cells as they are, then a blank line', () => {
  const rows = [
    ['temperate', 0.5, '12 ms'],
    ['desert', 1, '-'],
  ];
  expect(printed(() => printTable(['biome', 'noon', 'cost'], rows))).toBe('| biome | noon | cost |\n|---|---|---|\n| temperate | 0.5 | 12 ms |\n| desert | 1 | - |\n\n');
});

it('prints a markdown table of no rows as its header and separator, then a blank line', () => {
  expect(printed(() => printTable(['a', 'b'], []))).toBe('| a | b |\n|---|---|\n\n');
});

it('prints a plain-text table, indented, each column as wide as its widest cell, two spaces between', () => {
  const rows = [
    ['a long scene name', 12, '0.250 ms'],
    ['short', 3, '1.5 ms'],
  ];
  expect(printed(() => printColumns(['scene', 'lights handed (most)', 'ms'], rows))).toBe(
    ['  scene              lights handed (most)  ms      ', '  a long scene name  12                    0.250 ms', '  short              3                     1.5 ms  '].join('\n') + '\n',
  );
});

it('prints a plain-text table of no rows as its header alone', () => {
  expect(printed(() => printColumns(['scene', 'ms'], []))).toBe('  scene  ms\n');
});
