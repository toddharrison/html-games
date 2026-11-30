// The originality rule (SPEC 3.4): no name, coined term, or signature device from the works the game is
// closest to appears in the game's source and data, its text table, package.json, or index.html. The
// README may name the inspirations as inspirations. Add any term found later to the list below.
//
// Generated names join it (SPEC 3.4, 5.6): a sample of seeds' names, every one a sector history gave, is
// checked against the same list. The list lives in src/content/deny.ts, which the name generator uses too.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DENY, denied, denyPattern } from '../src/content/deny.ts';
import { TEXT } from '../src/content/text/text.ts';
import { generateSector } from '../src/sim/sector/generate.ts';

const root = resolve(import.meta.dirname, '..');
/** The deny list itself is the one file allowed to spell the terms out. */
const DENY_FILE = join(root, 'src/content/deny.ts');

/** Whole words or phrases, case-insensitive (content/deny.ts). */
const BANNED = DENY;
const pattern = denyPattern;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|css|html|json)$/.test(p) ? [p] : [];
  });
}

describe('originality (SPEC 3.4)', () => {
  const targets = [...files(join(root, 'src')).filter((f) => f !== DENY_FILE), join(root, 'package.json'), join(root, 'index.html')];

  it('looks at the source, the data, package.json, and index.html', () => {
    expect(targets.length).toBeGreaterThan(3);
    expect(targets.some((f) => f.includes('/src/content/'))).toBe(true);
  });

  for (const file of targets) {
    it(`${relative(root, file)} uses nothing from the works it must stay clear of`, () => {
      const text = readFileSync(file, 'utf8');
      for (const term of BANNED) {
        expect(pattern(term).test(text), `"${term}" in ${relative(root, file)}`).toBe(false);
      }
    });
  }

  it('the text table, line by line', () => {
    for (const [key, line] of Object.entries(TEXT)) {
      for (const term of BANNED) expect(pattern(term).test(line), `"${term}" in text "${key}"`).toBe(false);
    }
  });

  it("package.json's title and description name no inspiration", () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { title: string; description: string };
    for (const name of ['Firefly', 'Serenity', 'Star Wars', 'Traveller', 'FTL', 'Elite']) {
      expect(new RegExp(`\\b${name}\\b`, 'i').test(`${pkg.title} ${pkg.description}`)).toBe(false);
    }
  });

  it('matches whole words and phrases only', () => {
    expect(pattern('the black').test('out into The  Black')).toBe(true);
    expect(pattern('Tam').test('a tamper seal')).toBe(false);
    expect(pattern("'verse").test("the whole 'verse")).toBe(true);
    expect(pattern("'verse").test('the universe')).toBe(false);
  });

  it('every name a sample of sectors generates', () => {
    for (const seed of ['orig-1', 'orig-2', 'orig-3', 'orig-4', 'orig-5']) {
      const s = generateSector(seed);
      const names = [
        ...s.people.map((p) => `${p.given} ${p.family}`), ...s.places.flatMap((p) => p.names.map((n) => n.name)),
        ...s.polities.flatMap((p) => p.names.map((n) => n.name)), ...s.orgs.flatMap((o) => o.names.map((n) => n.name)),
        ...s.ships.flatMap((x) => x.names.map((n) => n.name)), ...s.systems.map((y) => y.name), ...s.bodies.map((b) => b.name),
        ...s.cultures.map((c) => c.name),
      ];
      expect(names.length).toBeGreaterThan(200);
      for (const n of names) expect(denied(n), `${seed}: ${n}`).toBe(false);
      for (const p of s.polities) for (const n of p.names) expect(denied(n.name, true), `${seed}: ${n.name}`).toBe(false);
    }
  }, 10000);
});
