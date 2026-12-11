// The originality rule (SPEC 3.5): no word, term, or name from the works the game must stay clear of appears in
// its source and data, its text table, package.json, or index.html, and no generated name is a banned one. The
// lists live in src/content/deny.ts, the one file allowed to spell them out, which the name generator reads too.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { denied, deniedIn, denyPattern } from '../src/content/deny.ts';
import { TEXT } from '../src/content/text/index.ts';
import { reviewsFor } from '../src/sim/grant.ts';
import { applicantName } from '../src/sim/names.ts';

const root = resolve(import.meta.dirname, '..');
const DENY_FILE = join(root, 'src/content/deny.ts');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|css|html|json)$/.test(p) ? [p] : [];
  });
}

describe('originality (SPEC 3.5)', () => {
  const targets = [...files(join(root, 'src')).filter((f) => f !== DENY_FILE), join(root, 'package.json'), join(root, 'index.html')];

  it('looks at the source, the content, package.json, and index.html', () => {
    expect(targets.some((f) => f.includes('/src/content/'))).toBe(true);
    expect(targets.length).toBeGreaterThan(20);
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
    const works = ['Evil Genius', 'Dungeon Keeper', 'Oxygen Not Included', 'Fallout', 'Impossible Creatures', 'Spore', 'Jurassic', 'Moreau', 'Frankenstein', 'The Fly', 'Despicable', 'Phineas', 'Austin Powers', 'Bond', 'Pinky', 'Awful Green'];
    for (const w of works) expect(new RegExp(`\\b${w}\\b`, 'i').test(`${pkg.title} ${pkg.description}`), w).toBe(false);
  });

  it('a sample of generated applicants’ names', () => {
    for (let i = 0; i < 300; i++) {
      const name = applicantName(`orig-${i}`);
      expect(name.trim().length, `seed orig-${i}`).toBeGreaterThan(0);
      expect(deniedIn(name, true), `seed orig-${i}: ${name}`).toEqual([]);
    }
  });

  it("a sample of generated reviewers' names", () => {
    for (let i = 0; i < 300; i++) {
      for (const r of reviewsFor(`orig-${i}`)) {
        expect(r.name.trim().length, `seed orig-${i}`).toBeGreaterThan(0);
        expect(deniedIn(r.name, true), `seed orig-${i}: ${r.name}`).toEqual([]);
      }
    }
  });

  it('matches whole words and phrases, names only as names, and the ending but its exceptions', () => {
    expect(denyPattern('imp').test('an impact')).toBe(false);
    expect(denyPattern('imp').test('the imp sat')).toBe(true);
    expect(denyPattern('o.w.c.a.').test('filed with the O.W.C.A. today')).toBe(true);
    expect(denyPattern('dr. no').test('Dr. Nolan')).toBe(false);
    expect(denyPattern('evil genius').test('an evil\n  genius')).toBe(true);
    expect(denied('the grant application')).toBe(false);
    expect(denied('Professor Grant', true)).toBe(true);
    expect(denied('the shrinkinator')).toBe(true);
    expect(denied('the coordinator and the denominator')).toBe(false);
  });
});
