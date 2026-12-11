// The text table (SPEC 19.4): one file an area, each key starting with its area and a dot, no key in two files,
// every area file merged, and no line exclaims.

import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AREAS, say, TEXT } from '../src/content/text/index.ts';

describe('the text table', () => {
  it('merges every area file in src/content/text/', () => {
    const files = readdirSync(resolve(import.meta.dirname, '../src/content/text'))
      .filter((f) => f.endsWith('.ts') && f !== 'index.ts')
      .map((f) => f.slice(0, -3))
      .sort();
    expect(Object.keys(AREAS).sort()).toEqual(files);
  });

  it('every key carries its file’s area', () => {
    for (const [area, table] of Object.entries(AREAS)) {
      for (const key of Object.keys(table)) expect(key.startsWith(`${area}.`), `${key} in ${area}.ts`).toBe(true);
    }
  });

  it('no key is in two area files', () => {
    const seen: Record<string, string> = {};
    for (const [area, table] of Object.entries(AREAS)) {
      for (const key of Object.keys(table)) {
        expect(seen[key], `${key} in ${seen[key]}.ts and ${area}.ts`).toBeUndefined();
        seen[key] = area;
      }
    }
    expect(Object.keys(TEXT).length).toBe(Object.keys(seen).length);
  });

  it('no line has an exclamation mark (SPEC 19.4)', () => {
    for (const [key, line] of Object.entries(TEXT)) expect(line.includes('!'), key).toBe(false);
  });

  it('say fills slots, leaves a missing one as written, and gives a missing key back', () => {
    expect(say('core.body.rat', { n: 7 })).toBe('Rat 7');
    expect(say('core.body.specimen')).toBe('Specimen {n}');
    expect(say('no.such.key')).toBe('no.such.key');
  });
});
