// The originality rule (SPEC 3): no term or name from the works the game must stay clear of appears in its source
// and data, its text table, package.json, or index.html. The lists live in src/content/deny.ts, the one file allowed
// to spell them out.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { denied, deniedIn, denyPattern } from '../src/content/deny.ts';
import { TEXT } from '../src/content/text/index.ts';

const root = resolve(import.meta.dirname, '..');
const DENY_FILE = join(root, 'src/content/deny.ts');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|css|html|json)$/.test(p) ? [p] : [];
  });
}

describe('originality (SPEC 3)', () => {
  const targets = [...files(join(root, 'src')).filter((f) => f !== DENY_FILE), join(root, 'package.json'), join(root, 'index.html')];

  it('looks at the source, the content, package.json, and index.html', () => {
    expect(targets.some((f) => f.includes('/src/content/'))).toBe(true);
    expect(targets.length).toBeGreaterThan(8);
  });

  for (const file of targets) {
    it(`${relative(root, file)} uses nothing from the works it must stay clear of`, () => {
      expect(deniedIn(readFileSync(file, 'utf8'))).toEqual([]);
    });
  }

  it('the text table, line by line', () => {
    for (const [key, line] of Object.entries(TEXT)) expect(deniedIn(line), `text "${key}"`).toEqual([]);
  });

  it("package.json's title and description name no inspiration", () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { title: string; description: string };
    const works = ['Hitchhiker', 'Adams', 'Darkest', 'Torchbearer', 'Dungeons', 'Souls', 'Rogue Legacy', 'Meshi'];
    for (const w of works) expect(new RegExp(`\\b${w}\\b`, 'i').test(`${pkg.title} ${pkg.description}`), w).toBe(false);
  });

  it('matches whole words and phrases, names only as names, and the guidebook title pattern', () => {
    expect(denyPattern('drow').test('they drowned')).toBe(false);
    expect(denyPattern('drow').test('a drow came')).toBe(true);
    expect(denyPattern('hit points').test('no hit\n  points here')).toBe(true);
    expect(denied('Arthur')).toBe(false);
    expect(denied('Arthur', true)).toBe(true);
    expect(denied("The Porter's Guide to the Underworld")).toBe(true);
    expect(denied("The Hireling's Companion")).toBe(false);
    expect(denied('the guide to the lower levels')).toBe(false);
  });
});
