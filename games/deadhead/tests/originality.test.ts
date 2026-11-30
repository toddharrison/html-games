// The originality rule (SPEC 3.4): no name, coined term, or signature device from the works the game is
// closest to appears in the game's source and data, its text table, package.json, or index.html. The
// README may name the inspirations as inspirations. Add any term found later to the list below.
//
// Generated names join this test when the name generator exists (M1a, SPEC 5.6): a sample of seeds'
// names is checked against the same list.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TEXT } from '../src/content/text/text.ts';

const root = resolve(import.meta.dirname, '..');

/** Whole words or phrases, case-insensitive. Phrases match across any run of whitespace. */
const BANNED = [
  // Firefly and Serenity.
  'firefly', 'serenity', 'browncoat', 'browncoats', 'reaver', 'reavers', 'the alliance', 'independents',
  "'verse", 'the black', 'gorram', 'blue sun', 'companion', 'companions', 'Reynolds', 'Washburne', 'Kaylee',
  'Jayne', 'Cobb', 'Inara', 'Serra', 'Tam', 'Shepherd Book', 'Badger', 'Niska', 'Miranda', 'Persephone',
  'Whitefall', 'Ariel', 'Sihnon', 'Londinium',
  // Star Wars.
  'jedi', 'sith', 'the force', 'wookiee', 'hutt', 'tatooine', 'corellia', 'millennium falcon', 'kessel',
  'hyperdrive', 'lightsaber', 'blaster', 'blasters', 'droid', 'droids', 'the empire', 'the rebellion',
  // Traveller, FTL, and Elite.
  'free trader', 'beowulf', 'imperium', 'jump drive', 'zhodani', 'vargr', 'kestrel', 'mantis', 'zoltan',
  'cobra mk', 'thargoid', 'thargoids',
];

/** A term as a whole-word pattern. A leading apostrophe counts as part of the word. */
function pattern(term: string): RegExp {
  const body = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  const start = term.startsWith("'") ? "(?<![\\w'])" : '\\b';
  return new RegExp(`${start}${body}\\b`, 'i');
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|css|html|json)$/.test(p) ? [p] : [];
  });
}

describe('originality (SPEC 3.4)', () => {
  const targets = [...files(join(root, 'src')), join(root, 'package.json'), join(root, 'index.html')];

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
});
