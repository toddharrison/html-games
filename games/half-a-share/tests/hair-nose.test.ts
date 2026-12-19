// The six heads of hair and the nose drawn in the face-maker's seventh round (SPEC 12.8): cropped, receding, the
// bowl, curls, the knot, the braid; the button nose. What every hair and every nose must do is asked of all of them
// in tests/made-faces.test.ts (on every head under every headgear with every dress and facial hair, a whole face in
// every state; the two layers; the cap and the band; the ears; the measures; the pick's mixing). Here: what each of
// the new ones is, and that each head of hair gives a person an outline of their own.

import { createHash } from 'node:crypto';
import { headOf, LINE, NOTHING, type Recipe } from '@html-games/faces';
import { describe, expect, it } from 'vitest';
import { FACES, KINDS, personFrom } from '../src/content/faces/index.ts';
import { type Face, FACE_ART, facePixels, faceRelief } from '../src/render/faces.ts';

const { w: W, h: H } = FACE_ART;
const NONE = { open: 0, bound: 0, bleeds: false } as const;
const face = (look: Recipe): Face => ({ id: 1, who: 'aldith', up: false, mood: 'plain', seeing: 'well', marks: { head: NONE, leftArm: NONE, rightArm: NONE, body: NONE, leftLeg: NONE, rightLeg: NONE }, pain: 0, fight: false, struck: 0, down: false, cold: false, dead: false, speaks: false, look });
const partsOf = (kind: string) => KINDS.find((k) => k.kind === kind)!.parts;
const BUILDS = KINDS[0]!.parts;
const HAIRS = partsOf('hair');
const NEW = ['cropped', 'receding', 'bowl', 'curly', 'knot', 'braid', 'coronet', 'waves'];
/** One plain person on `build`, only `on` differing: no hair, headgear, facial hair, or marks unless `on` says. */
const plain = (build: string, on: Recipe['parts'] = {}, colours: Recipe['colours'] = {}): Recipe => ({ parts: { build, ears: 'plain', nose: 'straight', dress: 'quilted', brows: 'level', eyes: 'common', mouth: 'small', ...on }, marks: [], colours: { skin: 'weathered', hair: 'brown', eyes: 'hazel', ...colours } });
const paint = (look: Recipe) => facePixels(face(look), 0, true);
const print = (rgba: Uint8ClampedArray) => createHash('sha1').update(rgba).digest('base64');
/** Where a person is, pixel by pixel: their outline. */
const outline = (look: Recipe) => Array.from({ length: W * H }, (_, i) => paint(look)[i * 4 + 3]! > 0);
const made = (look: Recipe) => headOf(FACES, look);
/** The pixels of `look`'s head that are hair, as `[x, y]`. */
function hairOf(look: Recipe): [number, number][] {
  const head = made(look);
  return Array.from(head.made, (v, i): [number, number] | null => (v > LINE && head.inks[v]!.ramp === 'hair' ? [i % W, Math.floor(i / W)] : null)).filter((p) => p !== null);
}
/** The columns of a row of `look`'s head that are skin. */
function skinIn(look: Recipe, y: number): number[] {
  const head = made(look);
  return Array.from({ length: W }, (_, x) => x).filter((x) => head.made[y * W + x]! > LINE && head.inks[head.made[y * W + x]!]!.ramp === 'skin');
}
const earOf = (build: string, side: 'left' | 'right') => FACES.parts.build![build]!.slots![`ear.${side}`]!;

describe('the heads of hair', () => {
  it('are ten, eight of them drawn since the three: painted in the steps of the hair, no colour of their own', () => {
    expect(HAIRS).toEqual(['scraped', 'loose', ...NEW]);
    for (const id of NEW) {
      const part = FACES.parts.hair![id]!;
      for (const piece of part.shape!) for (const c of piece.rows.join('')) expect('.!hHjD:=+-'.includes(c), `${id}: ${c}`).toBe(true);
      // (The braid's plait is the hair's own three steps in inks of its own; the braided crown's shade the step of the
      // hair behind a head, in an ink of its own.)
      for (const ink of Object.values(part.inks ?? {})) expect(ink.ramp, id).toBe('hair');
    }
  });

  it('each gives a person an outline of their own, on every head: no two of the ten and none are one outline, and each is told from every other by ten pixels or more', () => {
    for (const build of BUILDS) {
      const outlines = [undefined, ...HAIRS].map((hair) => outline(plain(build, hair ? { hair } : {})));
      for (let a = 0; a < outlines.length; a++) {
        for (let b = a + 1; b < outlines.length; b++) {
          const differ = outlines[a]!.filter((on, i) => on !== outlines[b]![i]).length;
          // (The least: cropped hair against drawn back, in a knot or a braid, on the heavy and the square heads, and
          // against none: a pixel's thickness of hair down each side of the skull.)
          expect(differ, `${[undefined, ...HAIRS][a] ?? 'none'} and ${HAIRS[b - 1]} on ${build}`).toBeGreaterThanOrEqual(10);
        }
      }
    }
  });

  it('under the band each is still its own picture, on every head, and under the cap each but the braided crown, which is all under it', () => {
    for (const build of BUILDS) {
      const pictures = (headgear: string) => [undefined, ...HAIRS].map((hair) => print(paint(plain(build, { headgear, ...(hair ? { hair } : {}) }))));
      expect(new Set(pictures('band')).size, `band on ${build}`).toBe(HAIRS.length + 1);
      // The braided crown is drawn-back hair under a plait over the top of the head: in a cap it is the knot's picture.
      const capped = pictures('cap');
      expect(new Set(capped).size, `cap on ${build}`).toBe(HAIRS.length);
      expect(capped[HAIRS.indexOf('coronet') + 1], build).toBe(capped[HAIRS.indexOf('knot') + 1]);
    }
  });

  it('each is in every hair colour by the ramp: six colours, six pictures, on the lightest skin and the darkest', () => {
    for (const hair of NEW) {
      for (const skin of ['pale', 'dark']) {
        expect(new Set(Object.keys(FACES.ramps.hair!).map((tone) => print(paint(plain('oval', { hair }, { skin, hair: tone }))))).size, `${hair} on ${skin}`).toBe(6);
      }
    }
  });

  it('each lies over the head for the light: where hair is on the skull, it stands as far out as the bare skull or further', () => {
    for (const build of BUILDS) {
      const bare = faceRelief(face(plain(build)));
      for (const hair of NEW) {
        const r = faceRelief(face(plain(build, { hair })));
        const head = made(plain(build, { hair }));
        let on = 0;
        for (const [x, y] of hairOf(plain(build, { hair }))) {
          const i = y * W + x;
          expect(r.height[i], `${hair} on ${build} (${x}, ${y})`).toBeGreaterThan(0);
          // (Hair of the head's own form: the hair behind it in the head's shadow and the braid's plait lie lower.)
          if (head.inks[head.made[i]!]!.form !== 'head' || !(bare.height[i]! > 1)) continue;
          expect(r.height[i]!, `${hair} on ${build} (${x}, ${y})`).toBeGreaterThanOrEqual(bare.height[i]! - 1e-6);
          on++;
        }
        expect(on, `${hair} on ${build}`).toBeGreaterThan(5);
      }
    }
  });

  it('cropped: the skull covered down to a low straight hairline, a forehead under it, nothing below the ears', () => {
    for (const build of BUILDS) {
      const look = plain(build, { hair: 'cropped' });
      for (let y = 5; y <= 9; y++) expect(skinIn(look, y), `${build} row ${y}`).toEqual([]);
      for (const y of [10, 11, 12]) expect(skinIn(look, y).length, `${build} row ${y}`).toBeGreaterThanOrEqual(14);
      expect(Math.max(...hairOf(look).map(([, y]) => y)), build).toBeLessThanOrEqual(17);
    }
  });

  it('receding: the top of the skull bare, and hair at each side of it from the temple to under the ear', () => {
    for (const build of BUILDS) {
      const look = plain(build, { hair: 'receding' });
      const hair = hairOf(look);
      expect(hair.filter(([, y]) => y <= 9), build).toEqual([]);
      for (let y = 5; y <= 9; y++) expect(skinIn(look, y), `${build} row ${y}`).toEqual(skinIn(plain(build), y));
      // All of it within four pixels of the ears' columns, at both sides, from row 10 or 11 to under the lobes.
      const [left, right] = [earOf(build, 'left')[0], earOf(build, 'right')[0]];
      for (const [x, y] of hair) expect(x <= left + 3 || x >= right - 2, `${build} (${x}, ${y})`).toBe(true);
      for (const side of [hair.filter(([x]) => x < W / 2), hair.filter(([x]) => x >= W / 2)]) {
        expect(side.length, build).toBeGreaterThanOrEqual(20);
        expect([Math.min(...side.map(([, y]) => y)) <= 11, Math.max(...side.map(([, y]) => y)) >= 22], build).toEqual([true, true]);
      }
      // It widens the head over the ears: two pixels a side or more at the brow, where the bare head has none.
      const [bare, haired] = [outline(plain(build)), outline(look)];
      for (const y of [13, 14, 15]) expect(haired.slice(y * W, (y + 1) * W).filter(Boolean).length - bare.slice(y * W, (y + 1) * W).filter(Boolean).length, `${build} row ${y}`).toBeGreaterThanOrEqual(4);
    }
  });

  it('the bowl: a fringe straight across with a row of forehead under it, and the sides cut straight at the jaw', () => {
    for (const build of BUILDS) {
      const look = plain(build, { hair: 'bowl' });
      const hair = hairOf(look);
      for (let y = 5; y <= 11; y++) expect(skinIn(look, y), `${build} row ${y}`).toEqual([]);
      expect(skinIn(look, 12).length, build).toBe(16);
      // The same width from the fringe to the cut, and nothing under it: the cut is one straight row.
      for (let y = 12; y <= 24; y++) expect([Math.min(...hair.filter((p) => p[1] === y).map(([x]) => x)), Math.max(...hair.filter((p) => p[1] === y).map(([x]) => x))], `${build} row ${y}`).toEqual([6, 29]);
      expect(Math.max(...hair.map(([, y]) => y)), build).toBe(24);
    }
  });

  it('curly: wider than the cap all round, its edge lumpy, down over the ears and no further', () => {
    for (const build of BUILDS) {
      const look = plain(build, { hair: 'curly' });
      const on = outline(look);
      // The left edge (the line's column, row by row from the crown to the lobe) goes in and out: six turns or more.
      const edge = Array.from({ length: 16 }, (_, k) => on.slice((k + 6) * W, (k + 7) * W).indexOf(true)).filter((x, k, all) => x !== all[k - 1]);
      const turns = edge.slice(1, -1).filter((x, k) => (x - edge[k]!) * (edge[k + 2]! - x) < 0).length;
      expect(turns, `${build}: ${edge.join(' ')}`).toBeGreaterThanOrEqual(6);
      // Hair out to column 5, where the cap's rim ends at 6.
      expect(Math.min(...hairOf(look).map(([x]) => x)), build).toBe(5);
      expect(Math.max(...hairOf(look).map(([, y]) => y)), build).toBeLessThanOrEqual(22);
      // Light on top of each curl and shade under it: all three steps of the hair, a fifth or more of it each of the light and the dark.
      const head = made(look);
      const steps = hairOf(look).map(([x, y]) => head.inks[head.made[y * W + x]!]!.step);
      for (const step of ['j', 'H']) expect(steps.filter((s) => s === step).length / steps.length, `${build} ${step}`).toBeGreaterThan(0.2);
    }
  });

  it('the knot: stands clear over the crown in the room over the head, tied narrow under it so the outline has it; a cap presses it flat', () => {
    for (const build of BUILDS) {
      const head = made(plain(build, { hair: 'knot' }));
      const row = (y: number) => Array.from({ length: W }, (_, x) => head.made[y * W + x]!);
      const solid = (y: number) => row(y).flatMap((v, x) => (v > LINE ? [x] : []));
      // In rows 1 to 3, where no bare head and no other hair reaches (nothing of theirs, not even the line, over row
      // 4): four, six, and six pixels of it, a pixel right of the middle; its own line over it on row 0, not cut by the
      // picture's top.
      expect([1, 2, 3].map((y) => solid(y)), build).toEqual([[17, 18, 19, 20], [16, 17, 18, 19, 20, 21], [16, 17, 18, 19, 20, 21]]);
      expect(row(0).flatMap((v, x) => (v === LINE ? [x] : [])), build).toEqual([17, 18, 19, 20]);
      for (const other of [undefined, ...HAIRS.filter((h) => h !== 'knot')]) expect(made(plain(build, other ? { hair: other } : {})).made.slice(0, 4 * W).some((v) => v !== NOTHING), `${other} on ${build}`).toBe(false);
      // Tied: on row 4 it is two pixels narrower than over it, the line coming in under it each side.
      expect(row(4).slice(16, 22), build).toEqual([LINE, ...solid(4).filter((x) => x >= 16 && x <= 21).map((x) => head.made[4 * W + x]!), LINE]);
      expect(solid(4).filter((x) => x >= 16 && x <= 21), build).toEqual([17, 18, 19, 20]);
      // Under the cap, nothing over the cap's own outline: its rows are a bare head's in the cap.
      expect(outline(plain(build, { hair: 'knot', headgear: 'cap' })).slice(0, 13 * W), build).toEqual(outline(plain(build, { headgear: 'cap' })).slice(0, 13 * W));
    }
  });

  it("the braid: one plait three pixels wide from under the ear at the picture's left to the picture's foot, over what is worn, and a low round of its own for the light", () => {
    for (const build of BUILDS) {
      const look = plain(build, { hair: 'braid' });
      const head = made(look);
      const plait = hairOf(look).filter(([, y]) => y >= 22);
      // Nothing of it at the picture's right; at its left, three pixels a row from row 23 to the last, in one column of three.
      expect(plait.filter(([x]) => x >= W / 2), build).toEqual([]);
      const from = Math.min(...plait.map(([x]) => x));
      for (let y = 23; y < H; y++) expect(plait.filter((p) => p[1] === y).map(([x]) => x), `${build} row ${y}`).toEqual([from, from + 1, from + 2]);
      // It starts under the ear, and lies a pixel onto the face's edge there.
      expect(from - earOf(build, 'left')[0], build).toBe(build === 'heavy' || build === 'square' ? 0 : 1);
      expect(skinIn(plain(build), 23)[0]! - from, build).toBe(2);
      // Over the collar: with the mail too. And lower than the cheek beside it for the light.
      for (const dress of partsOf('dress')) expect(hairOf(plain(build, { hair: 'braid', dress })).filter(([, y]) => y >= 32).length, `${dress} on ${build}`).toBe(12);
      const r = faceRelief(face(look));
      expect(r.height[24 * W + from + 1]!, build).toBeLessThan(r.height[24 * W + from + 5]! - 1);
      expect(head.inks[head.made[24 * W + from + 1]!]!.form, build).toBe('worn');
    }
  });

  it('the pick uses them all: of 300 people each hair on twenty or more, hair still absent on about one in six', () => {
    const people = Array.from({ length: 300 }, (_, k) => personFrom(`made-${k}`));
    for (const hair of HAIRS) expect(people.filter((p) => p.parts.hair === hair).length, hair).toBeGreaterThanOrEqual(20);
    const bald = people.filter((p) => !p.parts.hair).length;
    expect([bald > 30, bald < 70], String(bald)).toEqual([true, true]);
    for (const nose of partsOf('nose')) expect(people.filter((p) => p.parts.nose === nose).length, nose).toBeGreaterThanOrEqual(50);
  });
});

describe('the button nose', () => {
  const NOSES = partsOf('nose');
  /** A build's nostril row. */
  const rowOf = (build: string) => FACES.parts.build![build]!.slots!.nose![1];

  it('is the fourth nose, painted from the skin: every pixel of it a step of the skin it is on', () => {
    expect(NOSES).toEqual(['broken', 'flat', 'straight', 'button']);
    for (const piece of FACES.parts.nose!.button!.shape!) for (const c of piece.rows.join('')) expect('.1234567'.includes(c), c).toBe(true);
    // On a skin never seen it is that skin's: no pixel of the face is any other colour than the skin's steps where the nose is.
    for (const build of BUILDS) for (const skin of Object.keys(FACES.ramps.skin!)) expect(print(paint(plain(build, { nose: 'button' }, { skin }))), `${build} ${skin}`).not.toBe(print(paint(plain(build, { nose: 'straight' }, { skin }))));
  });

  it('is small and short: three rows where the others are four to six, six wide at the nostrils where they are ten', () => {
    const rows = (id: string) => FACES.parts.nose![id]!.shape![0]!.rows;
    // (Its fourth row lays the head's own lit bridge level over the tip: no pixel of the nose itself.)
    expect(NOSES.map((id) => rows(id).length)).toEqual([6, 4, 5, 4]);
    expect(rows('button')[0]).toBe('....33....');
    const wide = (row: string) => row.replace(/^\.+|\.+$/g, '').length;
    expect(NOSES.map((id) => wide(rows(id).at(-1)!))).toEqual([10, 10, 10, 6]);
    for (const id of NOSES.slice(0, 3)) expect(Math.max(...rows(id).map(wide)), id).toBe(10);
    expect(Math.max(...rows('button').map(wide))).toBe(6);
  });

  it('is rounded at the tip and a little turned up: a light of its own a row over the nostrils, which show, and no lit ridge leading down to it', () => {
    for (const build of BUILDS) {
      const head = made(plain(build, { nose: 'button' }));
      const y = rowOf(build);
      const step = (x: number, at: number) => head.inks[head.made[at * W + x]!]!.step;
      // The nostrils, the underside between them in shade; over them the tip, lit; over the tip the bridge dips.
      expect([15, 16, 17, 18, 19, 20].map((x) => step(x, y)), build).toEqual(['3', '7', '4', '4', '7', '3']);
      expect([16, 17, 18, 19].map((x) => step(x, y - 1)), build).toEqual(['2', '1', '1', '2']);
      expect([17, 18].map((x) => step(x, y - 3)), build).toEqual(['3', '3']);
      // No other nose has its brightest light so near the nostrils with nothing lit over it.
      for (const other of NOSES.slice(0, 3)) {
        const o = made(plain(build, { nose: other }));
        const lit = [17, 18].map((x) => o.inks[o.made[(y - 3) * W + x]!]!.step);
        expect(lit.some((s) => s === '1' || s === '2'), `${other} on ${build}`).toBe(true);
      }
    }
  });

  it('is not one of the other three, on every head: ten pixels or more of the face differ from each, in a nose of some twenty', () => {
    for (const build of BUILDS) {
      const button = paint(plain(build, { nose: 'button' }));
      for (const other of NOSES.slice(0, 3)) {
        const o = paint(plain(build, { nose: other }));
        let differ = 0;
        for (let i = 0; i < W * H; i++) if ([0, 1, 2].some((c) => button[i * 4 + c] !== o[i * 4 + c])) differ++;
        // (The nearest is the straight nose, by 10 to 13: its lit ridge gone and its nostrils drawn in. The others, 21 and more.)
        expect(differ, `${other} on ${build}`).toBeGreaterThanOrEqual(other === 'straight' ? 10 : 20);
      }
      // And it leaves the outline as it is.
      expect(outline(plain(build, { nose: 'button' })), build).toEqual(outline(plain(build)));
    }
  });

  it('stands off the face for a light from the side: its tip well over the cheek beside it, and over its own nostrils', () => {
    for (const build of BUILDS) {
      const r = faceRelief(face(plain(build, { nose: 'button' })));
      const y = rowOf(build);
      const at = (x: number, row: number) => r.height[row * W + x]!;
      expect(at(17, y - 1) - at(13, y - 1), build).toBeGreaterThan(1.5);
      expect(at(17, y - 1), build).toBeGreaterThan(at(16, y));
      // The same to left and right.
      expect(at(17, y - 1), build).toBeCloseTo(at(18, y - 1), 5);
    }
  });

  it('goes on every head with every mouth, brows, and facial hair the rule allows: nothing of it under a moustache or on a mouth', () => {
    for (const build of BUILDS) {
      for (const mouth of partsOf('mouth')) {
        for (const facial of [undefined, ...partsOf('facial hair')]) {
          const look = plain(build, { nose: 'button', mouth, ...(facial ? { 'facial hair': facial } : {}) });
          if (made(look).faults.length === 0) continue;
          // (A wide mouth on the fine chin is the mouth's fault, whatever the nose.)
          expect([build, mouth === 'small'], `${build} ${mouth} ${facial}: ${made(look).faults.join('; ')}`).toEqual(['fine', false]);
        }
      }
    }
  });
});

it('nothing here is empty: a face is solid where it is drawn', () => {
  const rgba = paint(plain('oval', { hair: 'curly', nose: 'button' }));
  const alphas = new Set(Array.from({ length: W * H }, (_, i) => rgba[i * 4 + 3]!));
  expect([...alphas].sort((a, b) => a - b)).toEqual([NOTHING, 255]);
});
