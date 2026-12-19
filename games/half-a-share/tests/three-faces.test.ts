// The three faces held to their pictures (SPEC 12.8, "The three of M0"): Aldith's, Bram's, and Ivaine's faces as
// render/faces.ts draws them now, after the face-maker's rounds, recorded into tests/fixtures/three-faces/fixture.json.gz
// by record.ts there, over the cases in cases.ts there (what they are, and why they are enough, is written at its top).
// No pixel of theirs moves unless a round changes them on purpose; such a round takes the record again at its end
// (cases.ts's `COMMIT` says which), so this test holds them as they now stand. It makes the same calls in the same
// order and compares what the code gives with what was recorded: the paint in every state still and through time, the
// catchlights on each side, and the relief (height, gloss, glint, metal). Exact, but for the relief's heights (where
// they are compared, below, is why). Nothing here records: the fixture is written only by record.ts, which refuses
// while it is there.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { FACE_ART } from '../src/render/faces.ts';
import { type Case, CASES, COMMIT, take, WHO } from './fixtures/three-faces/cases.ts';

const W = FACE_ART.w;

interface Fixture {
  commit: string;
  cases: number;
  key: string;
  palette: string[];
  paint: string[];
  height: string[];
  gloss: string[];
  glint: string[];
  metal: string[];
  catches: number[][][];
  taken: Record<'paint' | 'height' | 'gloss' | 'glint' | 'metal' | 'catches', number[]>;
}

const fixture: Fixture = JSON.parse(gunzipSync(readFileSync(join(import.meta.dirname, 'fixtures/three-faces/fixture.json.gz'))).toString('utf8'));

const raw = (b64: string) => {
  const b = Buffer.from(b64, 'base64');
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
/** Each table's entries decoded once, when first asked for. */
function decoded<T>(entries: readonly string[], decode: (s: string) => T): (i: number) => T {
  const done: T[] = [];
  return (i) => (done[i] ??= decode(entries[i]!));
}
const colours = fixture.palette.map((hex) => [0, 2, 4, 6].map((k) => parseInt(hex.slice(k, k + 2), 16)));
const recorded = {
  paint: decoded(fixture.paint, (s) => {
    const index = new Uint8Array(raw(s));
    const rgba = new Uint8ClampedArray(index.length * 4);
    index.forEach((c, i) => rgba.set(colours[c]!, i * 4));
    return rgba;
  }),
  height: decoded(fixture.height, (s) => new Float32Array(raw(s))),
  gloss: decoded(fixture.gloss, (s) => new Float32Array(raw(s))),
  glint: decoded(fixture.glint, (s) => new Uint8Array(raw(s))),
  metal: decoded(fixture.metal, (s) => new Float32Array(raw(s))),
};

/** How two pictures differ: pixels whose values differ by more than `near` (`per` values a pixel), the first few with what was and is, and the largest difference in any value. */
function differ(was: ArrayLike<number>, is: ArrayLike<number>, per: number, near = 0): { count: number; places: string[]; largest: number } {
  if (was.length !== is.length) return { count: Math.max(was.length, is.length) / per, places: [`${was.length / per} pixels were, ${is.length / per} are`], largest: Number.POSITIVE_INFINITY };
  let count = 0;
  let largest = 0;
  const places: string[] = [];
  for (let p = 0; p < was.length / per; p++) {
    let off = false;
    for (let c = 0; c < per; c++) {
      const d = Math.abs(was[p * per + c]! - is[p * per + c]!);
      largest = Math.max(largest, d);
      if (d > near) off = true;
    }
    if (!off) continue;
    count++;
    const show = (a: ArrayLike<number>) => (per === 1 ? String(a[p]) : `[${Array.from({ length: per }, (_, c) => a[p * per + c]).join(', ')}]`);
    if (places.length < 4) places.push(`(${p % W}, ${Math.floor(p / W)}) was ${show(was)}, is ${show(is)}`);
  }
  return { count, places, largest };
}

const when = (c: Case) => (c.run ? `at ${c.t.toFixed(2)} ms${c.calm ? ', calm' : ''}` : 'still');
const line = (c: Case, plane: string, d: { count: number; places: string[] }, of: number) => `${c.who}, ${c.state}, ${when(c)}: ${plane}: ${d.count} of ${of} differ; ${d.places.join('; ')}`;

describe('the three faces as last recorded', () => {
  it('the record is of the commit and round cases.ts names, over these very cases', () => {
    expect(fixture.commit).toBe(COMMIT);
    expect(fixture.cases).toBe(CASES.length);
    expect(createHash('sha256').update(JSON.stringify(CASES)).digest('hex')).toBe(fixture.key);
  });

  it('every face, in every state, still and through time, is as recorded: the paint, the catchlights, and the relief', { timeout: 120000 }, () => {
    const faults: string[] = [];
    let largest = 0;
    CASES.forEach((c, i) => {
      // The very calls the recorder made, in its order: the flinch is remembered between them.
      const got = take(c);
      const paint = differ(recorded.paint(fixture.taken.paint[i]!), got.paint, 4);
      if (paint.count) faults.push(line(c, 'paint', paint, W * W));
      const was = fixture.catches[fixture.taken.catches[i]!]!;
      const sides = ['left', 'middle', 'right'].flatMap((side, k) => (JSON.stringify(was[k]) === JSON.stringify(got.catches[k]) ? [] : [`${side} was ${JSON.stringify(was[k])}, is ${JSON.stringify(got.catches[k])}`]));
      if (sides.length) faults.push(`${c.who}, ${c.state}, ${when(c)}: catchlight: ${sides.join('; ')}`);
      if (!c.relief) return;
      const relief = got.relief!;
      // The heights to within 1e-5, not to the last bit (the director's call, 2026-12-18): the deploy's runner is x64
      // and this Mac arm64, and the project has seen them differ in the last bit of a power or a sum. The heights are
      // 32-bit floats, so a last-bit difference in the arithmetic behind one can land as a whole step of a 32-bit
      // float, about 1e-6 at these sizes (up to about 10): hence 1e-5 and not smaller. Nothing that small reaches a
      // pixel, and a real change to a height is thousands of times more; a test that failed the deploy with nothing
      // moved would be worse than a tolerance nothing visible can hide under. Everything else is exact.
      const height = differ(recorded.height(fixture.taken.height[i]!), relief.height, 1, 1e-5);
      largest = Math.max(largest, height.largest);
      if (height.count) faults.push(`${line(c, 'height', height, W * W)} (the largest difference found: ${height.largest})`);
      for (const plane of ['gloss', 'glint', 'metal'] as const) {
        const d = differ(recorded[plane](fixture.taken[plane][i]!), relief[plane], 1);
        if (d.count) faults.push(line(c, plane, d, W * W));
      }
    });
    const shown = faults.slice(0, 30).join('\n') + (faults.length > 30 ? `\n... and ${faults.length - 30} more` : '');
    expect(shown, `the largest difference in a height: ${largest}`).toBe('');
  });

  it('the record holds, for each of them, a blink, a glance each way, both of the speaker\'s mouths, a whole flinch, and a new run', () => {
    const outline = (i: number) => {
      const p = recorded.paint(fixture.taken.paint[i]!);
      return Array.from({ length: W * W }, (_, k) => p[k * 4 + 3]).join();
    };
    const catches = (i: number) => fixture.catches[fixture.taken.catches[i]!]!;
    const framesOf = (who: string, run: string) => CASES.flatMap((c, i) => (c.who === who && c.run === run ? [i] : []));
    for (const who of WHO) {
      const plain = framesOf(who, 'plain');
      const [rest, still] = [outline(plain[0]!), catches(plain[0]!)];
      expect(still.map((s) => s.length), `${who} at rest has both eyes open`).toEqual([2, 2, 2]);
      const shifted = (by: number) => plain.some((i) => JSON.stringify(catches(i)[0]) === JSON.stringify(still[0]!.map((p) => p + by)));
      // A blink: both eyes shut, the head where it is (a flinch shuts them too, but knocks the head aside).
      expect(plain.some((i) => !CASES[i]!.calm && catches(i)[1]!.length === 0 && outline(i) === rest), `${who} blinks`).toBe(true);
      // A glance: the iris a pixel to the picture's left, and to its right.
      expect(shifted(-1), `${who} glances left`).toBe(true);
      expect(shifted(1), `${who} glances right`).toBe(true);
      // Speaking, eyes open and the head at rest: the mouth open and half shut, two pictures.
      const speaks = framesOf(who, 'speaks');
      const open = speaks.filter((i) => catches(i)[1]!.length === 2 && outline(i) === outline(speaks[0]!));
      expect(new Set(open.map((i) => fixture.taken.paint[i])).size, `${who}'s two mouths`).toBe(2);
      // A flinch whole: at rest on the frame before a wound, knocked aside from the frame it is taken, and at rest
      // again after; and a count of wounds gone down (a new run), with a whole flinch at the next wound after it.
      const wholeFrom = (k: number) => {
        if (outline(plain[k - 1]!) !== rest || outline(plain[k]!) === rest) return false;
        const back = plain.findIndex((i, j) => j > k && outline(i) === rest);
        return back > k + 1;
      };
      const rises = plain.flatMap((i, k) => (k > 0 && CASES[i]!.face.struck > CASES[plain[k - 1]!]!.face.struck && !CASES[i]!.calm ? [k] : []));
      expect(rises.filter(wholeFrom).length, `${who} flinches whole`).toBeGreaterThan(0);
      const drop = plain.findIndex((i, k) => k > 0 && CASES[i]!.face.struck < CASES[plain[k - 1]!]!.face.struck);
      expect(drop, `${who}'s count goes down`).toBeGreaterThan(0);
      expect(outline(plain[drop]!), `${who} doesn't flinch at a count gone down`).toBe(rest);
      const next = rises.find((k) => k > drop);
      expect(next !== undefined && wholeFrom(next), `${who} flinches whole at the first wound of a new run`).toBe(true);
    }
  });

  it('the comparer bites: one value changed is found, at its place', () => {
    const paint = recorded.paint(fixture.taken.paint[0]!);
    const off = paint.slice();
    off[(5 * W + 7) * 4 + 1]! ^= 1;
    const d = differ(paint, off, 4);
    expect(d.count).toBe(1);
    expect(d.places[0]).toMatch(/^\(7, 5\) was \[.*\], is \[.*\]$/);
    const height = recorded.height(fixture.taken.height[0]!);
    const raised = height.slice();
    raised[9 * W + 16]! += 0.01;
    const h = differ(height, raised, 1, 1e-5);
    expect([h.count, h.places[0]?.startsWith('(16, 9) was ')]).toEqual([1, true]);
    // A height a last bit off is within the tolerance; nothing else has one.
    const bit = height.slice();
    bit[9 * W + 16] = height[9 * W + 16]! * (1 + 2 ** -23);
    expect(differ(height, bit, 1, 1e-5).count).toBe(0);
    expect(differ(height, bit, 1).count).toBe(1);
  });
});
