// A face put together from a made-up set of parts, nine pixels by ten: the head, its line, what it shows, its pixels,
// its relief, the wholeness check, the pick, the measures, the fit by seam, and the layers (parts behind and in front,
// a cut, a tint, a kind a face is whole without, a measure a part keeps within), and a part drawn once for each seam,
// what an ink takes of what is shown on it, and a colour between two of a person's. Nothing here is any game's.

import { makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { faceOf, type FaceSet, fits, headOf, LINE, NOTHING, pickPerson, pixelsOf, type Recipe, refused } from '../src/index.ts';
import { reliefOf } from '../src/relief/index.ts';
import { GROWN, H, LAYERED, narrow, round, SEAMED, SET, SHAPE, W } from './made-up.ts';

/** A head as rows of characters: `.` nothing, `#` the line, else the first character of the set that is that ink. */
const rowsOf = (head: { inks: readonly unknown[] }, cells: Uint8Array) =>
  Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x) => {
      const v = cells[y * W + x]!;
      return v === NOTHING ? '.' : v === LINE ? '#' : Object.keys(SET.inks).find((c) => SET.inks[c] === head.inks[v])!;
    }).join(''),
  );
const at = (x: number, y: number) => y * W + x;
const pixel = (rgba: Uint8ClampedArray, x: number, y: number) => [...rgba.subarray(at(x, y) * 4, at(x, y) * 4 + 4)];

describe('a head from a recipe', () => {
  it('is the set\'s size, the parts laid down in the order of their kinds, each where the build says', () => {
    const head = headOf(SET, round);
    expect([head.w, head.h, head.made.length, head.swell.length]).toEqual([W, H, W * H, W * H]);
    expect(head.faults).toEqual([]);
    expect(rowsOf(head, head.made)).toEqual([
      '..hhhhh#.',
      '#hsssssh#',
      '#sssssss#',
      '#sssssss#',
      '#sssnsss#',
      '#sssssss#',
      '.#sssss#.',
      '.##sss##.',
      '#ccc#ccc#',
      'ccccccccc',
    ]);
  });

  it('nothing is scaled: a part is its own rows, pixel for pixel, on whichever build it goes', () => {
    for (const [build, tip] of [['round', [4, 4]], ['narrow', [4, 5]]] as const) {
      const head = headOf(SET, { parts: { build, nose: 'long', hat: 'hood', eyes: 'small' }, marks: build === 'narrow' ? ['nick'] : [], colours: narrow.colours });
      const nose = head.inks.indexOf(SET.inks.n!);
      // Two pixels, one over the other, ending at the build's own place for a nose; and no other pixel of it anywhere.
      expect([...head.made].flatMap((v, i) => (v === nose ? [i] : []))).toEqual([at(tip[0], tip[1] - 1), at(tip[0], tip[1])]);
      expect(head.faults).toEqual([]);
    }
  });

  it('the line is worked out last, round the outside of the whole: every empty pixel beside a solid one, and no other', () => {
    for (const recipe of [round, narrow]) {
      const { made } = headOf(SET, recipe);
      const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && made[at(x, y)]! > LINE;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (made[at(x, y)]! > LINE) continue;
          const beside = solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1);
          // But for the one pixel the cap keeps clear.
          const kept = recipe === round && x === 1 && y === 0;
          expect(made[at(x, y)], `${x},${y}`).toBe(beside && !kept ? LINE : NOTHING);
        }
      }
    }
    // No part's rows hold a line: the set has no ink for one but the set's own.
    expect(Object.values(SET.inks)).not.toContain(SET.line);
  });

  it('the line follows the parts: another hat, another outline', () => {
    const bare = headOf(SET, { ...round, parts: { build: 'round', nose: 'snub', eyes: 'small' } });
    const capped = headOf(SET, round);
    expect(rowsOf(bare, bare.made)[0]).toBe('..#####..');
    expect(rowsOf(capped, capped.made)[0]).toBe('..hhhhh#.');
  });

  it('through JSON and back, a recipe gives the same face', () => {
    for (const recipe of [round, narrow]) {
      const again = JSON.parse(JSON.stringify(recipe)) as Recipe;
      const [a, b] = [headOf(SET, recipe), headOf(SET, again)];
      expect([...b.made]).toEqual([...a.made]);
      expect([...pixelsOf(faceOf(b, [['eyes', 'open']]))]).toEqual([...pixelsOf(faceOf(a, [['eyes', 'open']]))]);
    }
  });
});

describe('what a face shows', () => {
  const head = headOf(SET, round);

  it('is set onto the head and changes only its own pixels; the outline never moves', () => {
    const rest = faceOf(head, []);
    const open = faceOf(head, [['eyes', 'open']]);
    const shut = faceOf(head, [['eyes', 'shut']]);
    expect(rowsOf(head, open.top)[3]).toBe('#swisiws#');
    expect(rowsOf(head, shut.top)[3]).toBe('#sllslls#');
    for (const face of [open, shut]) {
      const changed = [...face.top].flatMap((v, i) => (v !== rest.top[i] ? [i] : []));
      expect(changed).toEqual([at(2, 3), at(3, 3), at(5, 3), at(6, 3)]);
      // What the head is made of is as it was.
      expect([...face.made]).toEqual([...head.made]);
    }
    expect([...head.made]).toEqual([...rest.top]);
  });

  it('never goes past the head: what falls on the line or on nothing is not drawn', () => {
    const bled = faceOf(head, [['build', 'blood']]);
    // Three across from the picture's edge: the first lands on the line.
    expect(rowsOf(head, bled.top)[2]).toBe('#rrsssss#');
  });

  it('a later one lies over an earlier; a name the part hasn\'t is passed over', () => {
    const face = faceOf(head, [['eyes', 'shut'], ['eyes', 'open'], ['eyes', 'winking'], ['ears', 'open']]);
    expect(rowsOf(head, face.top)[3]).toBe('#swisiws#');
  });

  it('moved, the whole face goes that many pixels, and what leaves the picture is lost', () => {
    const still = faceOf(head, [['eyes', 'open']]);
    const moved = faceOf(head, [['eyes', 'open']], 1, 2);
    for (const plane of ['made', 'top', 'swell'] as const) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) expect(moved[plane][at(x, y)], `${plane} ${x},${y}`).toBe(x < 1 || y < 2 ? 0 : still[plane][at(x - 1, y - 2)]);
    }
    expect([...faceOf(head, [], -1, 0).top.subarray(0, W)]).toEqual([...head.made.subarray(1, W), 0]);
  });
});

describe("a face's pixels", () => {
  it('are solid where the face is and clear elsewhere, in the person\'s colours, the line in its own', () => {
    const head = headOf(SET, round);
    const rgba = pixelsOf(faceOf(head, [['eyes', 'open']]));
    expect(rgba.length).toBe(W * H * 4);
    head.made.forEach((v, i) => expect(rgba[i * 4 + 3]).toBe(v === NOTHING ? 0 : 255));
    // Skin (a fraction rounded only here), the nose's own colour, hair, an iris, the line.
    expect(pixel(rgba, 1, 2)).toEqual([221, 180, 150, 255]);
    expect(pixel(rgba, 4, 4)).toEqual([200, 150, 120, 255]);
    expect(pixel(rgba, 3, 0)).toEqual([170, 70, 40, 255]);
    expect(pixel(rgba, 3, 3)).toEqual([70, 90, 160, 255]);
    expect(pixel(rgba, 0, 2)).toEqual([10, 10, 10, 255]);
    expect(pixel(rgba, 0, 0)).toEqual([0, 0, 0, 0]);
  });

  it('the colours are the recipe\'s: the same parts in other colours differ only where a ramp paints', () => {
    const other: Recipe = { ...round, colours: { skin: 'brown', hair: 'black', eyes: 'hazel' } };
    const [a, b] = [round, other].map((r) => ({ head: headOf(SET, r), rgba: pixelsOf(faceOf(headOf(SET, r), [['eyes', 'open']])) }));
    expect([...b!.head.made]).toEqual([...a!.head.made]);
    expect(pixel(b!.rgba, 1, 2)).toEqual([150, 100, 70, 255]);
    expect(pixel(b!.rgba, 3, 0)).toEqual([40, 36, 36, 255]);
    expect(pixel(b!.rgba, 3, 3)).toEqual([110, 90, 50, 255]);
    // The nose and the coat are their own colour on everyone.
    for (const [x, y] of [[4, 4], [1, 8]] as const) expect(pixel(b!.rgba, x, y)).toEqual(pixel(a!.rgba, x, y));
  });

  it('a palette in place of the person\'s own paints each ink as it says', () => {
    const face = faceOf(headOf(SET, round), []);
    const grey = pixelsOf(face, face.rgb.map(() => [9, 9, 9]));
    face.top.forEach((v, i) => expect([...grey.subarray(i * 4, i * 4 + 4)]).toEqual(v === NOTHING ? [0, 0, 0, 0] : [9, 9, 9, 255]));
  });
});

describe("a face's relief", () => {
  const head = headOf(SET, round);
  const face = faceOf(head, [['eyes', 'open']]);
  const r = reliefOf(face, SHAPE);

  it('is the face\'s size, with a height wherever the face has a pixel and none anywhere else', () => {
    for (const plane of [r.height, r.gloss, r.glint, r.metal]) expect(plane.length).toBe(W * H);
    face.top.forEach((v, i) => {
      if (v === NOTHING) expect([r.height[i], r.gloss[i], r.glint[i], r.metal[i]]).toEqual([0, 0, 0, 0]);
      else expect(r.height[i]).toBeGreaterThanOrEqual(Math.fround(SHAPE.least));
    });
  });

  it('the head rounds up from its own edge, its swells stand on it, what is lifted stands proud, the line is lowest', () => {
    const z = (x: number, y: number) => r.height[at(x, y)]!;
    // From the cheek's edge in to the middle of the face.
    expect(z(2, 5)).toBeGreaterThan(z(1, 5));
    expect(z(3, 5)).toBeGreaterThan(z(2, 5));
    // The nose's swell of four steps, eased: a quarter of it under itself, an eighth beside, none far off.
    const flat = reliefOf(face, { ...SHAPE, step: 0 }).height;
    expect(z(4, 4) - flat[at(4, 4)]!).toBeCloseTo(0.5, 5);
    expect(z(4, 5) - flat[at(4, 5)]!).toBeCloseTo(0.25, 5);
    expect(z(4, 7)).toBe(flat[at(4, 7)]);
    // The cap over the brow under it; the line under everything; the coat flat.
    expect(z(4, 0)).toBeGreaterThan(z(1, 2));
    expect(z(0, 2)).toBe(Math.fround(SHAPE.line));
    expect(Math.min(...[...r.height].filter((v) => v > 0))).toBe(Math.fround(SHAPE.line));
    expect(z(1, 9)).toBe(0.5);
  });

  it('gloss, glint, and metal are of what shows, and what is set in stands out of what it lies on', () => {
    expect(r.gloss[at(2, 3)]).toBe(Math.fround(0.9));
    expect([r.glint[at(2, 3)], r.glint[at(3, 3)], r.glint[at(2, 4)]]).toEqual([1, 0, 0]);
    expect(r.gloss[at(2, 4)]).toBe(Math.fround(0.1));
    const bled = reliefOf(faceOf(head, [['build', 'blood']]), SHAPE);
    const rest = reliefOf(faceOf(head, []), SHAPE);
    expect(bled.metal[at(1, 2)]).toBe(Math.fround(0.8));
    expect(bled.height[at(1, 2)]! - rest.height[at(1, 2)]!).toBeCloseTo(0.5, 5);
    // Everywhere else the two are one shape.
    bled.height.forEach((v, i) => {
      if (i !== at(1, 2) && i !== at(2, 2)) expect(v).toBe(rest.height[i]);
    });
  });

  it('moves with the face', () => {
    const moved = reliefOf(faceOf(head, [['eyes', 'open']], 0, 1), SHAPE);
    expect([moved.glint[at(2, 4)], moved.glint[at(2, 3)]]).toEqual([1, 0]);
    expect(moved.height[at(4, 1)]).toBeGreaterThan(0);
    expect([...moved.height.subarray(0, W)].every((v) => v === 0)).toBe(true);
  });
});

describe('the wholeness check', () => {
  const faultsOf = (parts: Recipe['parts'], marks: string[] = [], colours: Recipe['colours'] = { skin: 'pale', hair: 'black', eyes: 'blue' }) => headOf(SET, { parts, marks, colours }).faults;

  it('passes the faces the parts were made for', () => {
    expect(headOf(SET, round).faults).toEqual([]);
    expect(headOf(SET, narrow).faults).toEqual([]);
  });

  it('finds a hole: a place a part left for another that nothing fills', () => {
    // A one-pixel nose in a two-pixel place; a cap on a head too narrow for it; a build without the mark it needs.
    expect(faultsOf({ build: 'narrow', nose: 'snub', hat: 'hood', eyes: 'small' }, ['nick'])).toEqual(['a hole nothing fills: 1 pixel, the first at (4, 4)']);
    expect(faultsOf({ build: 'narrow', nose: 'long', hat: 'cap', eyes: 'small' }, ['nick'])).toEqual(['a hole nothing fills: 2 pixels, the first at (2, 1)']);
    expect(faultsOf({ build: 'narrow', nose: 'long', hat: 'hood', eyes: 'small' })).toEqual(['spots: without nick, which a part of this face needs', 'a hole nothing fills: 1 pixel, the first at (2, 6)']);
    // A longer nose over a shorter place is no hole.
    expect(faultsOf({ build: 'round', nose: 'long', hat: 'hood', eyes: 'small' })).toEqual([]);
  });

  it('finds a part off its head: a feature that lands on anything but flesh', () => {
    expect(faultsOf({ build: 'narrow', nose: 'long', hat: 'hood', eyes: 'big' }, ['nick'])).toEqual(['eyes: off the flesh when open (2 pixels)']);
    // And one the build has no place for, or that runs off the picture.
    const noPlace: FaceSet = { ...SET, parts: { ...SET.parts, build: { flat: { shape: SET.parts.build!.round!.shape!.map((p) => ({ ...p, rows: p.rows.map((r) => r.replace('_', 's')) })) } } } };
    expect(headOf(noPlace, { ...round, parts: { build: 'flat', eyes: 'small' } }).faults).toEqual(['eyes: nowhere on this build for it']);
    const off: FaceSet = { ...SET, parts: { ...SET.parts, hat: { tall: { fits: ['round'], shape: [{ at: [2, -1], rows: ['hhh', 'hhh'] }] } } } };
    expect(headOf(off, { ...round, parts: { ...round.parts, hat: 'tall' } }).faults).toEqual(['hat: runs off the picture']);
  });

  it('finds a kind left out, a part or colour that isn\'t there, and a colour without a step a part is painted in', () => {
    expect(faultsOf({ build: 'round', hat: 'cap', eyes: 'small' })).toEqual(['no nose', 'a hole nothing fills: 1 pixel, the first at (4, 4)']);
    expect(faultsOf({ build: 'round', nose: 'hooked', eyes: 'small' })[0]).toBe('no such nose: hooked');
    expect(faultsOf({ build: 'square' })[0]).toBe('no such build: square');
    expect(faultsOf({ build: 'round', nose: 'snub', hat: 'hood', eyes: 'small' }, [], round.colours)).toEqual(['hat: the hair colour red has no step deep']);
    expect(faultsOf({ build: 'round', nose: 'snub', hat: 'cap', eyes: 'small' }, [], { skin: 'pale', hair: 'red', eyes: 'violet' })).toEqual(['eyes: the eyes colour violet has no step i']);
  });

  it('never throws: a face that cannot be whole is drawn as it comes out', () => {
    for (const recipe of [
      { parts: {}, marks: [], colours: {} },
      { parts: { build: 'square', nose: 'snub' }, marks: ['mole'], colours: {} },
      { parts: { build: 'narrow', nose: 'snub', hat: 'cap', eyes: 'big' }, marks: ['freckle'], colours: { skin: 'pale' } },
    ] as Recipe[]) {
      const head = headOf(SET, recipe);
      expect(head.faults.length).toBeGreaterThan(0);
      const face = faceOf(head, [['eyes', 'open'], ['build', 'blood']], 1, 1);
      expect(pixelsOf(face).length).toBe(W * H * 4);
      expect(reliefOf(face, SHAPE).height.length).toBe(W * H);
    }
  });
});

describe('a person from a roll', () => {
  const person = (seed: string, mark: readonly [number, number] = [1, 3]) => pickPerson(SET, makeRng(seed, 'person'), mark);
  const seeds = Array.from({ length: 400 }, (_, k) => `seed-${k}`);

  it('the same seed gives the same recipe, and another seed can give another', () => {
    for (const seed of seeds.slice(0, 40)) expect(person(seed)).toEqual(person(seed));
    expect(new Set(seeds.map((s) => JSON.stringify(person(s)))).size).toBeGreaterThan(10);
  });

  it('a build fits itself; any other part the builds it lists', () => {
    expect([fits(SET, 'build', 'round', 'round'), fits(SET, 'build', 'round', 'narrow')]).toEqual([true, false]);
    expect([fits(SET, 'nose', 'snub', 'round'), fits(SET, 'nose', 'snub', 'narrow'), fits(SET, 'nose', 'hooked', 'round'), fits(SET, 'tail', 'long', 'round')]).toEqual([true, false, false, false]);
  });

  it('never takes a part that does not fit the build, has one of every kind that offers one, and is a whole face', () => {
    const seen = { builds: new Set<string>(), noses: new Set<string>(), hats: new Set<string>() };
    for (const seed of seeds) {
      const p = person(seed);
      const build = p.parts.build!;
      for (const [kind, id] of Object.entries(p.parts)) expect(fits(SET, kind, id, build), `${seed}: ${kind} ${id} on ${build}`).toBe(true);
      for (const id of p.marks) expect(fits(SET, 'spots', id, build), `${seed}: ${id}`).toBe(true);
      expect(Object.keys(p.parts)).toEqual(['build', 'nose', 'hat', 'eyes']);
      expect(headOf(SET, p).faults, `${seed}: ${JSON.stringify(p)}`).toEqual([]);
      seen.builds.add(build);
      seen.noses.add(`${build} ${p.parts.nose}`);
      seen.hats.add(`${build} ${p.parts.hat}`);
    }
    // Both builds, and every part where it fits: the pick mixes.
    expect([...seen.builds].sort()).toEqual(['narrow', 'round']);
    expect([...seen.noses].sort()).toEqual(['narrow long', 'round long', 'round snub']);
    expect([...seen.hats].sort()).toEqual(['narrow hood', 'round cap', 'round hood']);
  });

  it('the marks a part needs are always there; another that fits, as often as the odds say', () => {
    const people = seeds.map((s) => person(s));
    for (const p of people) expect(p.marks.includes('nick')).toBe(p.parts.build === 'narrow');
    const moles = people.filter((p) => p.marks.includes('mole')).length;
    expect(moles).toBeGreaterThan(seeds.length / 5);
    expect(moles).toBeLessThan(seeds.length / 2);
    expect(seeds.every((s) => !person(s, [0, 1]).marks.includes('mole'))).toBe(true);
    expect(seeds.every((s) => person(s, [1, 1]).marks.includes('mole'))).toBe(true);
    // In the set's order, whatever the roll.
    for (const p of seeds.map((s) => person(s, [1, 1]))) expect(p.marks).toEqual(p.parts.build === 'narrow' ? ['nick', 'mole'] : ['mole']);
  });

  it('colours are picked apart from the shapes, and only a ramp with every step the parts are painted in', () => {
    const people = seeds.map((s) => person(s));
    for (const p of people) if (p.parts.hat === 'hood') expect(p.colours.hair).toBe('black');
    const capped = people.filter((p) => p.parts.hat === 'cap');
    expect(new Set(capped.map((p) => p.colours.hair))).toEqual(new Set(['red', 'black']));
    expect(new Set(people.map((p) => p.colours.skin))).toEqual(new Set(['pale', 'brown']));
    expect(new Set(people.map((p) => p.colours.eyes))).toEqual(new Set(['blue', 'hazel']));
    // One head in two colours: the same parts on both.
    const pair = capped.find((p) => capped.some((q) => q.colours.hair !== p.colours.hair && JSON.stringify(q.parts) === JSON.stringify(p.parts)));
    expect(pair).toBeDefined();
  });

  it('a part no colour could paint is passed over', () => {
    const noBlack: FaceSet = { ...SET, ramps: { ...SET.ramps, hair: { red: SET.ramps.hair!.red! } } };
    for (const seed of seeds.slice(0, 100)) {
      const p = pickPerson(noBlack, makeRng(seed, 'person'), [1, 3]);
      expect(p.parts.hat).not.toBe('hood');
      expect(p.colours.hair).toBe('red');
    }
  });

  it('a set without seams, measures, or parts that keep apart gives the very recipes it gave before them', () => {
    // Pinned from the pick as it was before the format grew.
    const before = [{"parts":{"build":"round","nose":"snub","hat":"cap","eyes":"big"},"marks":["mole"],"colours":{"skin":"pale","hair":"black","eyes":"hazel"}},{"parts":{"build":"round","nose":"long","hat":"cap","eyes":"big"},"marks":["mole"],"colours":{"skin":"brown","hair":"red","eyes":"hazel"}},{"parts":{"build":"narrow","nose":"long","hat":"hood","eyes":"small"},"marks":["nick"],"colours":{"skin":"brown","hair":"black","eyes":"hazel"}},{"parts":{"build":"round","nose":"snub","hat":"cap","eyes":"small"},"marks":[],"colours":{"skin":"pale","hair":"red","eyes":"blue"}},{"parts":{"build":"narrow","nose":"long","hat":"hood","eyes":"small"},"marks":["nick","mole"],"colours":{"skin":"pale","hair":"black","eyes":"hazel"}},{"parts":{"build":"narrow","nose":"long","hat":"hood","eyes":"small"},"marks":["nick","mole"],"colours":{"skin":"brown","hair":"black","eyes":"blue"}}];
    expect(['a', 'b', 'c', 'seed-7', 'seed-19', 'seed-123'].map((s) => JSON.stringify(person(s)))).toEqual(before.map((p) => JSON.stringify(p)));
  });

  it('rolls only the stream it is handed, the same number of times for the same person', () => {
    const [a, b] = [makeRng('one', 'person'), makeRng('one', 'person')];
    pickPerson(SET, a, [1, 3]);
    pickPerson(SET, b, [1, 3]);
    expect(a).toEqual(b);
    expect(a.n).toBeGreaterThan(0);
  });
});

describe('measures', () => {
  const moved = (measures: Recipe['measures'], recipe: Recipe = round) => headOf(SEAMED, { ...recipe, measures });
  const open = (head: ReturnType<typeof headOf>) => rowsOf(head, faceOf(head, [['eyes', 'open']]).top);
  const rest = headOf(SET, round);

  it('at nought, or with none at all, the head is the one the set made before it had measures', () => {
    for (const measures of [undefined, {}, { 'eyes apart': 0, 'eyes lower': 0, 'nose lower': 0 }] as Recipe['measures'][]) expect(moved(measures)).toEqual(rest);
    expect(headOf(SEAMED, narrow)).toEqual(headOf(SET, narrow));
  });

  it('move the features set by their slots by whole pixels a step, and nothing else; the slots say where they went', () => {
    const apart = moved({ 'eyes apart': 1 });
    expect(apart.slots).toEqual({ 'eye.l': [1, 3], 'eye.r': [6, 3], nose: [4, 4] });
    expect(open(apart)).toEqual(open(rest).map((row, y) => (y === 3 ? '#wisssiw#' : row)));
    expect(rowsOf(apart, faceOf(apart, [['eyes', 'shut']]).top)[3]).toBe('#llsssll#');
    // What the head is made of, its swells, and what else it shows are as they were.
    expect([[...apart.made], [...apart.swell], apart.shows.build]).toEqual([[...rest.made], [...rest.swell], rest.shows.build]);
    expect(apart.faults).toEqual([]);
    // Two measures at once, each at the other end of its range.
    const both = moved({ 'eyes apart': -1, 'eyes lower': 1 });
    expect(both.slots).toEqual({ 'eye.l': [3, 4], 'eye.r': [4, 4], nose: [4, 4] });
    expect(open(both)).toEqual(open(rest).map((row, y) => (y === 3 ? '#sssssss#' : y === 4 ? '#sswiwss#' : row)));
    expect([both.faults, refused(SEAMED, { ...round, measures: { 'eyes apart': -1, 'eyes lower': 1 } })]).toEqual([[], []]);
    expect(open(moved({ 'eyes lower': -1 }))[2]).toBe('#swisiws#');
  });

  it('a part set by a moved slot goes with it, shape and swell, and is drawn as it comes out', () => {
    const lower = moved({ 'nose lower': 1 });
    const nose = lower.inks.indexOf(SET.inks.n!);
    expect([...lower.made].flatMap((v, i) => (v === nose ? [i] : []))).toEqual([at(4, 5)]);
    expect([lower.swell[at(4, 5)], lower.swell[at(4, 4)]]).toEqual([4, 0]);
    // The build's place for a nose doesn't move: a measure that empties it is the game's to keep out of the pick.
    expect(lower.faults).toEqual(['a hole nothing fills: 1 pixel, the first at (4, 4)']);
  });

  it('outside its range a value is refused and still drawn', () => {
    const recipe = { ...round, measures: { 'eyes apart': 2 } };
    const head = headOf(SEAMED, recipe);
    expect(refused(SEAMED, recipe)).toEqual(["eyes apart: 2 is outside round's -1 to 1"]);
    expect(open(head)[3]).toBe('#isssssi#');
    expect(head.faults).toEqual(['eyes: off the flesh when open (2 pixels)', 'eyes: off the flesh when shut (2 pixels)']);
  });

  it('a measure the build lacks, or a value that is not a whole number, is a fault, and moves nothing', () => {
    expect(moved({ 'ears out': 1 }).faults).toEqual(['no such measure on this build: ears out']);
    expect(moved({ 'eyes apart': 1 }, narrow).faults).toEqual(['no such measure on this build: eyes apart']);
    const half = moved({ 'eyes apart': 0.5 });
    expect(half.faults).toEqual(['eyes apart: 0.5 is not a whole number']);
    expect([half.slots, half.shows]).toEqual([rest.slots, rest.shows]);
  });

  it('through JSON and back, a recipe with measures gives the same face', () => {
    const recipe: Recipe = { ...round, measures: { 'eyes apart': -1, 'eyes lower': 1 } };
    const again = JSON.parse(JSON.stringify(recipe)) as Recipe;
    expect(headOf(SEAMED, again)).toEqual(headOf(SEAMED, recipe));
  });
});

describe('fit by seam, and what keeps apart', () => {
  // Beside the two builds: one with no seams, one on a narrow crown with a thin jaw; a hat fitting a list and a seam, one fitting nothing.
  const MORE: FaceSet = {
    ...SEAMED,
    parts: {
      ...SEAMED.parts,
      build: { ...SEAMED.parts.build, bald: SET.parts.build!.round!, slim: { ...SET.parts.build!.narrow!, seams: { crown: 'narrow', jaw: 'thin' } } },
      hat: { ...SEAMED.parts.hat, either: { fits: ['bald'], fitsSeams: { crown: ['narrow'] }, shape: [] }, bare: { shape: [] } },
    },
  };

  it('a build fits itself; any other part the builds it lists, or a build with one of the values it lists on every seam it names', () => {
    const on = (kind: string, id: string) => ['round', 'narrow', 'bald', 'slim'].filter((b) => fits(MORE, kind, id, b));
    expect(['round', 'narrow', 'bald', 'slim'].map((b) => fits(MORE, 'build', b, b))).toEqual([true, true, true, true]);
    expect(fits(MORE, 'build', 'round', 'narrow')).toBe(false);
    // By list; by one seam; by two; by either; by neither; a part that isn't there.
    expect(on('nose', 'snub')).toEqual(['round']);
    expect(on('hat', 'cap')).toEqual(['round']);
    expect(on('hat', 'brim')).toEqual(['round', 'narrow']);
    expect(on('hat', 'either')).toEqual(['narrow', 'bald', 'slim']);
    expect(on('hat', 'bare')).toEqual([]);
    expect(on('hat', 'tall')).toEqual([]);
  });

  it('a kind is missing from a face when a part of it fits by seam', () => {
    const brimOnly: FaceSet = { ...SEAMED, parts: { ...SEAMED.parts, hat: { brim: SEAMED.parts.hat!.brim! } } };
    expect(headOf(brimOnly, { ...narrow, parts: { build: 'narrow', nose: 'long', eyes: 'small' } }).faults).toEqual(['no hat']);
  });

  it('says in words each part or mark the build does not fit, and why', () => {
    const on = (parts: Recipe['parts'], marks: string[] = []) => refused(MORE, { parts, marks, colours: round.colours });
    expect(on({ build: 'narrow', nose: 'snub', hat: 'cap', eyes: 'big' }, ['nick'])).toEqual([
      "nose snub doesn't fit narrow: snub fits round",
      "hat cap doesn't fit narrow: cap fits crown round, narrow's crown is narrow",
      "eyes big doesn't fit narrow: big fits round",
    ]);
    expect(on({ build: 'round', nose: 'long' }, ['nick'])).toEqual(["spots nick doesn't fit round: nick fits narrow"]);
    expect(on({ build: 'bald', hat: 'cap' })).toEqual(["hat cap doesn't fit bald: cap fits crown round, bald names no crown"]);
    expect(on({ build: 'slim', hat: 'brim' })).toEqual(["hat brim doesn't fit slim: brim fits jaw wide, slim's jaw is thin"]);
    expect(on({ build: 'round', hat: 'either' })).toEqual(["hat either doesn't fit round: either fits bald; either fits crown narrow, round's crown is round"]);
    expect(on({ build: 'round', hat: 'bare' })).toEqual(["hat bare doesn't fit round: bare names nothing it fits"]);
  });

  it('two that never go together are refused, whichever of them says so, marks included', () => {
    expect(refused(SEAMED, { ...round, marks: ['mole'] })).toEqual(["nose snub doesn't go with spots mole"]);
    expect(refused(SEAMED, { ...round, parts: { ...round.parts, nose: 'long', eyes: 'big' }, marks: ['mole'] })).toEqual(["spots mole doesn't go with eyes big"]);
    expect(refused(SEAMED, { ...round, parts: { ...round.parts, eyes: 'big' }, marks: ['mole'] })).toEqual(["nose snub doesn't go with spots mole", "spots mole doesn't go with eyes big"]);
    // A refused face is still drawn as it comes out: the rule isn't the wholeness check.
    expect(headOf(SEAMED, { ...round, marks: ['mole'] }).faults).toEqual([]);
  });

  it('is empty for a face the rule allows, and never throws on a recipe naming what isn\'t there', () => {
    expect([refused(SEAMED, round), refused(SEAMED, narrow), refused(SET, round), refused(SET, { ...round, marks: ['mole'] })]).toEqual([[], [], [], []]);
    for (const recipe of [
      { parts: {}, marks: [], colours: {} },
      { parts: { build: 'square', nose: 'snub' }, marks: ['freckle'], colours: {}, measures: { 'eyes apart': 9 } },
      { parts: { build: 'round', nose: 'hooked', hat: 'cap' }, marks: ['freckle'], colours: {}, measures: { 'ears out': 3, 'eyes apart': 0.5 } },
    ] as Recipe[]) {
      expect(refused(SEAMED, recipe)).toEqual([]);
      expect(headOf(SEAMED, recipe).faults.length).toBeGreaterThan(0);
    }
  });
});

describe('a person from a roll, by seam, apart, and with measures', () => {
  const seeds = Array.from({ length: 400 }, (_, k) => `seed-${k}`);
  const person = (seed: string) => pickPerson(SEAMED, makeRng(seed, 'person'), [1, 2]);

  it('takes only what the rule allows, every measure inside its pick, and is a whole face', () => {
    const seen = new Set<string>();
    for (const seed of seeds) {
      const p = person(seed);
      const build = p.parts.build!;
      expect(refused(SEAMED, p), seed).toEqual([]);
      expect(headOf(SEAMED, p).faults, `${seed}: ${JSON.stringify(p)}`).toEqual([]);
      if (build === 'round') {
        expect(Object.keys(p.measures!)).toEqual(['eyes apart', 'eyes lower', 'nose lower']);
        expect([-1, 0]).toContain(p.measures!['eyes apart']);
        expect([0, 1]).toContain(p.measures!['eyes lower']);
        expect(p.measures!['nose lower']).toBe(0);
      } else expect(p.measures).toBeUndefined();
      seen.add(`${build} ${p.parts.hat}`);
      for (const [name, v] of Object.entries(p.measures ?? {})) seen.add(`${name} ${v}`);
      if (p.marks.includes('mole')) seen.add(`mole ${p.parts.nose} ${p.parts.eyes}`);
    }
    // The brim by seam on both crowns, the cap on its own; each end of each pick; a mole only beside a nose and eyes it goes with.
    expect([...seen].sort()).toEqual([
      'eyes apart -1', 'eyes apart 0', 'eyes lower 0', 'eyes lower 1',
      'mole long small',
      'narrow brim', 'narrow hood',
      'nose lower 0',
      'round brim', 'round cap', 'round hood',
    ]);
  });

  it('never takes a part that keeps apart from one already taken, or from a mark it or the build needs', () => {
    // The nick the narrow head needs keeps from the hood; the brim needs a mole, which the snub nose and big eyes keep from; the hood keeps from the snub.
    const PAIRS: FaceSet = {
      ...SEAMED,
      parts: {
        ...SEAMED.parts,
        spots: { ...SEAMED.parts.spots, nick: { ...SEAMED.parts.spots!.nick!, notWith: { hat: ['hood'] } } },
        hat: { ...SEAMED.parts.hat, hood: { ...SEAMED.parts.hat!.hood!, notWith: { nose: ['snub'] } }, brim: { ...SEAMED.parts.hat!.brim!, needs: ['mole'] } },
      },
    };
    const seen = new Set<string>();
    for (const seed of seeds) {
      const p = pickPerson(PAIRS, makeRng(seed, 'person'), [1, 2]);
      expect([refused(PAIRS, p), headOf(PAIRS, p).faults], `${seed}: ${JSON.stringify(p)}`).toEqual([[], []]);
      seen.add(`${p.parts.build} ${p.parts.nose} ${p.parts.hat} ${p.parts.eyes}${p.marks.includes('mole') ? ' mole' : ''}`);
    }
    expect([...seen].sort()).toEqual([
      'narrow long brim small mole',
      'round long brim small mole',
      'round long cap big', 'round long cap small', 'round long cap small mole',
      'round long hood big', 'round long hood small', 'round long hood small mole',
      'round snub cap big', 'round snub cap small',
    ]);
  });

  it('the same stream, the same person, rolled the same number of times', () => {
    for (const seed of seeds.slice(0, 40)) {
      const [a, b] = [makeRng(seed, 'person'), makeRng(seed, 'person')];
      expect(pickPerson(SEAMED, a, [1, 2])).toEqual(pickPerson(SEAMED, b, [1, 2]));
      expect(a).toEqual(b);
    }
  });
});

describe('layers', () => {
  const maned = (build: string): Recipe => ({ parts: { build, nose: 'long', hat: 'mane', eyes: 'small' }, marks: build === 'narrow' ? ['nick'] : [], colours: round.colours });
  const hairIn = (recipe: Recipe, y: number, set = LAYERED) => {
    const head = headOf(set, recipe);
    return rowsOf(head, head.made)[y]!;
  };

  it('a piece in a lower layer lies behind the head, whatever its kind; one in the head\'s own layer lies over it', () => {
    const head = headOf(LAYERED, maned('round'));
    expect(head.faults).toEqual([]);
    // The mane behind shows only where the head isn't; its fringe, in front, covers the head's top row.
    expect(rowsOf(head, head.made).slice(0, 5)).toEqual(['#########', 'hhhhhhhhh', 'hsssssssh', 'hsssnsssh', '#sssnsss#']);
    // The order the pieces are written in a part doesn't matter: only their layers.
    const turned: FaceSet = { ...LAYERED, parts: { ...LAYERED.parts, hat: { mane: { ...LAYERED.parts.hat!.mane!, shape: [...LAYERED.parts.hat!.mane!.shape!].reverse() } } } };
    expect([...headOf(turned, maned('round')).made]).toEqual([...head.made]);
  });

  it('what is behind is painted whole, so a narrower head shows more of it and none leaves a hole', () => {
    expect([hairIn(maned('round'), 2), hairIn(maned('narrow'), 2)]).toEqual(['hsssssssh', 'hhssssshh']);
    expect(headOf(LAYERED, maned('narrow')).faults).toEqual([]);
  });

  it('with no layers named, every piece is in the one layer and a later kind lies over an earlier, as before', () => {
    // The same part with its back piece moved to the front: it covers the head, as any hat's shape does.
    const flat: FaceSet = { ...LAYERED, parts: { ...LAYERED.parts, hat: { mane: { ...LAYERED.parts.hat!.mane!, shape: LAYERED.parts.hat!.mane!.shape!.map(({ layer: _, ...piece }) => piece) } } } };
    expect(hairIn(maned('round'), 2, flat)).toBe('hhhhhhhhh');
    // Layers may be any whole numbers: only their order counts. And a layer over 0 lies over every kind's shape.
    const far: FaceSet = { ...LAYERED, parts: { ...LAYERED.parts, hat: { mane: { ...LAYERED.parts.hat!.mane!, shape: LAYERED.parts.hat!.mane!.shape!.map((piece) => ({ ...piece, layer: piece.layer ? -40 : 7 })) } } } };
    expect([...headOf(far, maned('round')).made]).toEqual([...headOf(LAYERED, maned('round')).made]);
    const nose: FaceSet = { ...LAYERED, parts: { ...LAYERED.parts, nose: { long: { ...LAYERED.parts.nose!.long!, shape: [{ slot: 'nose', at: [0, -3], rows: ['n', 'n', 'n', 'n'], layer: 1 }] } } } };
    expect([hairIn(maned('round'), 1, nose), hairIn(maned('round'), 1)]).toEqual(['hhhhnhhhh', 'hhhhhhhhh']);
  });

  it('the line is worked out last, round the whole: it follows what is behind as it follows the head', () => {
    for (const build of ['round', 'narrow']) {
      const { made } = headOf(LAYERED, maned(build));
      const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && made[at(x, y)]! > LINE;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (made[at(x, y)]! > LINE) continue;
          expect(made[at(x, y)], `${build} ${x},${y}`).toBe(solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1) ? LINE : NOTHING);
        }
      }
    }
  });

  it('a cut takes away what was laid there before it, and the line is drawn where that leaves an edge', () => {
    // The mane's front piece cut at the two ends of its last row behind: nothing of the mane is left there.
    const cut: FaceSet = { ...LAYERED, parts: { ...LAYERED.parts, hat: { mane: { ...LAYERED.parts.hat!.mane!, shape: [...LAYERED.parts.hat!.mane!.shape!, { at: [0, 3], rows: ['!.......!'] }] } } } };
    expect([hairIn(maned('round'), 3), hairIn(maned('round'), 3, cut)]).toEqual(['hsssnsssh', '#sssnsss#']);
    // It cuts only what is further back or of an earlier kind: the eyes, set on after, are still there; a later layer paints over it.
    const head = headOf(cut, maned('round'));
    expect(pixel(pixelsOf(faceOf(head, [['eyes', 'open']])), 2, 3)).toEqual([240, 240, 230, 255]);
    // A place left for another part, or kept clear of the line, is cut with the rest: no hole is said, and the line comes back.
    const clean: FaceSet = { ...SET, parts: { ...SET.parts, hat: { cap: { fits: ['round'], shape: [...SET.parts.hat!.cap!.shape!, { at: [0, 0], rows: ['.!.......', '..!...!..'] }] } } } };
    const capped = headOf(clean, round);
    expect(capped.faults).toEqual([]);
    expect(rowsOf(capped, capped.made).slice(0, 2)).toEqual(['.#hhhhh#.', '#h#sss#h#']);
    const slim: Recipe = { ...round, parts: { ...round.parts, build: 'narrow', nose: 'long' }, marks: ['nick'] };
    expect(headOf(SET, slim).faults).toEqual(['a hole nothing fills: 2 pixels, the first at (2, 1)']);
    expect(headOf(clean, slim).faults).toEqual([]);
  });

  it('a piece that pares cuts its own layer only: what lies further back shows where the head is pared, and nothing is left where nothing lay behind', () => {
    // The round head's cheeks pared a pixel each side on two rows: on the first the mane hangs behind, on the second nothing does.
    const paring = { at: [0, 3] as const, rows: ['.!.....!.', '.........', '.!.....!.'] };
    const set = (piece: object): FaceSet => ({ ...LAYERED, kinds: ['build', 'pare', 'nose', 'spots', 'hat', 'eyes'], without: { ...LAYERED.without, pare: [1, 2] }, parts: { ...LAYERED.parts, pare: { cheeks: { fits: ['round', 'narrow'], shape: [piece as never] } } } });
    const pared = (hat: boolean): Recipe => ({ ...maned('round'), parts: { build: 'round', pare: 'cheeks', nose: 'long', eyes: 'small', ...(hat ? { hat: 'mane' } : {}) } });
    expect([hairIn(maned('round'), 3), hairIn(maned('round'), 5)]).toEqual(['hsssnsssh', '#sssssss#']);
    // Paring: the mane behind shows in the cheek's place; under it, where nothing is behind, the line comes in.
    expect([hairIn(pared(true), 3, set({ ...paring, pares: true })), hairIn(pared(true), 5, set({ ...paring, pares: true }))]).toEqual(['hhssnsshh', '.#sssss#.']);
    expect(headOf(set({ ...paring, pares: true }), pared(true)).faults).toEqual([]);
    // A plain cut takes the mane behind with it.
    expect(hairIn(pared(true), 3, set(paring))).toBe('h#ssnss#h');
    // With nothing behind, the two are the same head.
    expect([...headOf(set({ ...paring, pares: true }), pared(false)).made]).toEqual([...headOf(set(paring), pared(false)).made]);
    // What its own layer laid there before it is taken away with the head: a paring after a plain cut leaves nothing.
    const both = set({ ...paring, pares: true });
    both.parts.pare!.cheeks = { fits: ['round', 'narrow'], shape: [paring, { ...paring, pares: true }] };
    expect(hairIn(pared(true), 3, both)).toBe('h#ssnss#h');
  });

  it('a piece laid onto what is there lies only where something was laid before it: over nothing it leaves nothing, so the outline is as it was', () => {
    const band = { at: [0, 2] as const, rows: ['ccccccccc'], onto: true };
    const banded: FaceSet = {
      ...LAYERED,
      parts: { ...LAYERED.parts, hat: { ...LAYERED.parts.hat, band: { fitsSeams: { crown: ['round', 'narrow'] }, shape: [band] }, wrapped: { ...LAYERED.parts.hat!.mane!, shape: [...LAYERED.parts.hat!.mane!.shape!, band] } } },
    };
    const worn = (build: string, hat: string) => ({ ...maned(build), parts: { ...maned(build).parts, hat } });
    // On a bare head it is the head's width; over a mane, the mane's; on a narrower head, narrower.
    expect([hairIn(worn('round', 'band'), 2, banded), hairIn(worn('round', 'wrapped'), 2, banded), hairIn(worn('narrow', 'band'), 2, banded)]).toEqual(['#ccccccc#', 'ccccccccc', '.#ccccc#.']);
    for (const [build, hat, under] of [['round', 'band', undefined], ['narrow', 'band', undefined], ['round', 'wrapped', 'mane'], ['narrow', 'wrapped', 'mane']] as const) {
      const head = headOf(banded, worn(build, hat));
      expect(head.faults, `${hat} on ${build}`).toEqual([]);
      // The same outline as the head without it.
      const bare = headOf(banded, under ? worn(build, under) : { ...maned(build), parts: { build, nose: 'long', eyes: 'small' } });
      expect([...head.made].map((v) => v > NOTHING), `${hat} on ${build}`).toEqual([...bare.made].map((v) => v > NOTHING));
    }
  });

  it('a tint paints a step of the person\'s own colour times its three numbers, so it follows any ramp, at most 255', () => {
    const blushed = (skin: string) => {
      const head = headOf(LAYERED, { ...maned('round'), marks: ['blush'], colours: { ...round.colours, skin } });
      expect(head.faults).toEqual([]);
      return head.rgb[head.inks.indexOf(LAYERED.inks.b!)];
    };
    expect([blushed('pale'), blushed('brown')]).toEqual([[220.6, 90, 75], [150, 50, 35]]);
    const bright: FaceSet = { ...LAYERED, inks: { ...LAYERED.inks, b: { ...LAYERED.inks.b!, tint: [2, 1, 0] } } };
    const head = headOf(bright, { ...maned('round'), marks: ['blush'] });
    expect(head.rgb[head.inks.indexOf(bright.inks.b!)]).toEqual([255, 180, 0]);
    // A ramp without the step is a fault, as for any ink.
    expect(headOf({ ...LAYERED, ramps: { ...LAYERED.ramps, skin: { pale: { dark: [1, 2, 3] } } } }, { ...maned('round'), marks: ['blush'] }).faults).toContain('spots: the skin colour pale has no step mid');
  });

  it('a kind a face is whole without: leaving it out is no fault, and the pick leaves it out as often as the set says', () => {
    const bare: Recipe = { parts: { build: 'round', nose: 'snub', eyes: 'small' }, marks: [], colours: round.colours };
    expect(headOf(SEAMED, bare).faults).toEqual(['no hat']);
    expect(headOf(LAYERED, bare).faults).toEqual([]);
    expect(headOf(LAYERED, { ...bare, parts: { build: 'round', hat: 'cap', eyes: 'small' } }).faults).toContain('no nose');
    const hatless = (odds: readonly [number, number]) => Array.from({ length: 400 }, (_, k) => pickPerson({ ...LAYERED, without: { hat: odds } }, makeRng(`seed-${k}`, 'person'), [1, 2])).filter((p) => !('hat' in p.parts)).length;
    expect([hatless([0, 1]), hatless([1, 1])]).toEqual([0, 400]);
    expect(hatless([1, 2])).toBeGreaterThan(160);
    expect(hatless([1, 2])).toBeLessThan(240);
    // Everyone picked is still a whole face the rule allows, hat or none.
    for (let k = 0; k < 400; k++) {
      const p = pickPerson(LAYERED, makeRng(`seed-${k}`, 'person'), [1, 2]);
      expect([refused(LAYERED, p), headOf(LAYERED, p).faults], `seed-${k}: ${JSON.stringify(p)}`).toEqual([[], []]);
    }
    // A set that names no such kind rolls as it always did (the recipes pinned above hold that); one that does rolls once more for it.
    const [a, b] = [makeRng('seed-1', 'person'), makeRng('seed-1', 'person')];
    pickPerson(SEAMED, a, [1, 2]);
    pickPerson({ ...SEAMED, without: {} }, b, [1, 2]);
    expect(a).toEqual(b);
  });

  it('a part keeps a measure within its own least and most: past it the rule refuses the face, and the pick never goes', () => {
    const low = { ...maned('round'), measures: { 'eyes lower': 1 } };
    expect(refused(LAYERED, low)).toEqual(["eyes lower: 1 is outside hat mane's 0 to 0"]);
    expect(refused(LAYERED, { ...low, measures: { 'eyes lower': -1, 'eyes apart': 1 } })).toEqual(["eyes lower: -1 is outside hat mane's 0 to 0"]);
    expect(refused(LAYERED, { ...low, measures: {} })).toEqual([]);
    expect(refused(LAYERED, { ...low, parts: { ...low.parts, hat: 'cap' } })).toEqual([]);
    // It is drawn all the same; and a build without that measure is not held to it.
    expect(headOf(LAYERED, low).slots['eye.l']).toEqual([2, 4]);
    expect(refused(LAYERED, maned('narrow'))).toEqual([]);
    const seen = new Set<string>();
    for (let k = 0; k < 400; k++) {
      const p = pickPerson(LAYERED, makeRng(`seed-${k}`, 'person'), [1, 2]);
      if (p.parts.build === 'round') seen.add(`${p.parts.hat === 'mane' ? 'mane' : 'other'} ${p.measures!['eyes lower']}`);
    }
    expect([...seen].sort()).toEqual(['mane 0', 'other 0', 'other 1']);
    // Where a part leaves a measure's pick nothing, it stays at nought.
    const none: FaceSet = { ...LAYERED, parts: { ...LAYERED.parts, hat: { mane: { ...LAYERED.parts.hat!.mane!, within: { 'eyes apart': [1, 1] } } } }, without: {} };
    for (let k = 0; k < 40; k++) {
      const p = pickPerson(none, makeRng(`seed-${k}`, 'person'), [1, 2]);
      if (p.parts.build === 'round') expect(p.measures!['eyes apart']).toBe(0);
    }
  });
});

describe('a part drawn for each seam, what an ink takes, and a colour between two', () => {
  const marked = (build: string, mark: string, colours = round.colours): Recipe => ({ parts: { build, nose: 'long', eyes: 'small' }, marks: build === 'narrow' ? ['nick', mark] : [mark], colours });
  const rowOf = (head: ReturnType<typeof headOf>, cells: Uint8Array, y: number) =>
    Array.from({ length: W }, (_, x) => {
      const v = cells[y * W + x]!;
      return v === NOTHING ? '.' : v === LINE ? '#' : Object.keys(GROWN.inks).find((c) => GROWN.inks[c] === head.inks[v])!;
    }).join('');

  it('a piece drawn for one value of a seam is laid on a build with that value and left out on any other, in a shape, a swell, and what is shown; that is no fault', () => {
    const [wide, slim] = [headOf(GROWN, marked('round', 'fringe')), headOf(GROWN, marked('narrow', 'fringe'))];
    expect([wide.faults, slim.faults]).toEqual([[], []]);
    // Each head wears its own piece, the width it was drawn: neither runs past its head, and neither is missing.
    expect([rowOf(wide, wide.made, 2), rowOf(slim, slim.made, 2)]).toEqual(['#ddddddd#', '.#ddddd#.']);
    // The swell is the narrow crown's alone; what is shown, the round one's alone.
    expect([wide.swell[at(4, 2)], slim.swell[at(4, 2)]]).toEqual([0, 3]);
    expect([wide.shows.spots!.blood!.at, slim.shows.spots!.blood!.at]).toEqual([[at(4, 2)], []]);
    // A build that names no such seam takes none of them (and the rule, which fits by the same seam, refuses the part).
    const bare = headOf({ ...GROWN, parts: { ...GROWN.parts, build: SET.parts.build! } }, marked('round', 'fringe'));
    expect([bare.faults, rowOf(bare, bare.made, 2)]).toEqual([[], '#sssssss#']);
    // A set with no such piece is laid as it always was.
    expect([...headOf(GROWN, round).made]).toEqual([...headOf(LAYERED, round).made]);
  });

  it('what is shown on an ink that takes it another way is set as that ink says: as another ink, or not at all; anything it does not name, as it is', () => {
    const [veiled, plain] = [headOf(GROWN, marked('round', 'veil')), headOf(GROWN, { ...marked('round', 'veil'), marks: [] })];
    expect(veiled.faults).toEqual([]);
    expect(rowOf(veiled, veiled.made, 3)).toBe('#svvnsss#');
    // The left eye is under the veil: its white is shown as a lash, its iris not at all; the right eye is as ever.
    const [open, bare] = [faceOf(veiled, [['eyes', 'open']]), faceOf(plain, [['eyes', 'open']])];
    expect([rowOf(veiled, open.top, 3), rowOf(plain, bare.top, 3)]).toEqual(['#slvniws#', '#swiniws#']);
    // What it doesn't name is set over it as over anything (the shut eye's lashes), and blood elsewhere is untouched.
    expect(rowOf(veiled, faceOf(veiled, [['eyes', 'shut']]).top, 3)).toBe('#sllnlls#');
    expect(rowOf(veiled, faceOf(veiled, [['build', 'blood']]).top, 2)).toBe(rowOf(plain, faceOf(plain, [['build', 'blood']]).top, 2));
    // The outline is what it was: nothing shown moves it.
    expect([...open.top].map((v) => v > NOTHING)).toEqual([...veiled.made].map((v) => v > NOTHING));
  });

  it("an ink may go part of the way to a step of another of the person's colours, after its tint; the pick gives it only a ramp with that step", () => {
    const shaded = (skin: string, hair: string) => {
      const head = headOf(GROWN, marked('round', 'shade', { skin, hair, eyes: 'blue' }));
      return { faults: head.faults, rgb: head.rgb[head.inks.indexOf(GROWN.inks.g!)] };
    };
    // Pale skin's mid step [220.6, 180, 150], its red halved, then half way to black hair's deep [20, 18, 18].
    expect(shaded('pale', 'black')).toEqual({ faults: [], rgb: [(110.3 + 20) / 2, (180 + 18) / 2, (150 + 18) / 2] });
    expect(shaded('brown', 'black').rgb).toEqual([(75 + 20) / 2, (100 + 18) / 2, (70 + 18) / 2]);
    // Hair without that step: a fault, as for any ink, and the pixel is left as it was.
    expect(shaded('pale', 'red')).toEqual({ faults: ['spots: the hair colour red has no step deep'], rgb: undefined });
    // Everyone picked with the shade has black hair, and some are picked with it.
    let seen = 0;
    for (let k = 0; k < 300; k++) {
      const p = pickPerson(GROWN, makeRng(`seed-${k}`, 'person'), [1, 2]);
      expect(headOf(GROWN, p).faults, `seed-${k}: ${JSON.stringify(p)}`).toEqual([]);
      if (!p.marks.includes('shade')) continue;
      seen++;
      expect(p.colours.hair, `seed-${k}`).toBe('black');
    }
    expect(seen).toBeGreaterThan(40);
  });
});
