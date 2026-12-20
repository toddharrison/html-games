// The face desk's model on the tests' own made-up set (made-up.ts): the controls come from the set, the fit rule is
// shown and can be overridden, what isn't whole is said, a recipe goes to the address and to text and back, a ramp's
// step changes the face and its text, a seed gives its person and a row of a dozen, one taken from the row is marked
// and the row left as it is. Nothing here is any game's.

import { makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { DOZEN, type FaceDeskContent, FaceDesk, fromAddress, type Look, nextSeeds, PAINT, readRamp, readRecipe, recipeText, RELIEF, toAddress } from '../src/desk/index.ts';
import { faceOf, type FaceSet, headOf, pickPerson, pixelsOf, type Recipe } from '../src/index.ts';
import { reliefOf } from '../src/relief/index.ts';
import { narrow, round, SEAMED, SHAPE } from './made-up.ts';

/** A game's content for the desk over `set` (its ramps its own copy, as the desk changes them in place). */
function contentOf(base: FaceSet = SEAMED): FaceDeskContent {
  const set: FaceSet = { ...base, ramps: JSON.parse(JSON.stringify(base.ramps)) };
  const written = (look: Look) => faceOf(headOf(set, look.recipe), [['eyes', look.state.eyes ?? 'open']]);
  return {
    slug: 'made-up',
    title: 'Made up',
    set,
    played: 2,
    ground: '#000',
    people: [
      { id: 'roundling', label: 'Roundling', recipe: round },
      { id: 'narrowling', label: 'Narrowling', recipe: narrow },
    ],
    personFrom: (seed) => pickPerson(set, makeRng(seed, 'person'), [1, 2]),
    states: [{ id: 'eyes', label: 'eyes', options: [{ id: 'open', label: 'open' }, { id: 'shut', label: 'shut' }] }],
    lights: [{ id: 'lamp', label: 'a lamp' }],
    far: { least: 1, most: 5, step: 1, start: 2, unit: 'steps' },
    paint: (look) => pixelsOf(written(look)),
    // Lit: the paint, darker the further round and away the lamp is.
    lit: (look, light) => pixelsOf(written(look)).map((v, i) => (i % 4 === 3 ? v : v * (1 - Math.abs(light.around) / 360) / light.far)),
    height: (look) => reliefOf(written(look), SHAPE).height,
  };
}

const ids = (choices: { id: string }[]) => choices.map((c) => c.id);
const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.length === b.length && a.every((v, i) => v === b[i]);

describe('the controls come from the set', () => {
  it('one for each kind, the marks, each colour, and each of the build\'s measures', () => {
    const desk = new FaceDesk(contentOf());
    const c = desk.controls();
    expect(c.parts.map((p) => p.kind)).toEqual(['build', 'nose', 'hat', 'eyes']);
    expect(c.parts.map((p) => ids(p.choices))).toEqual([['round', 'narrow'], ['snub', 'long'], ['cap', 'hood', 'brim'], ['small', 'big']]);
    expect([c.marks.kind, ids(c.marks.choices)]).toEqual(['spots', ['nick', 'mole']]);
    expect(c.colours.map((x) => [x.colour, ids(x.choices)])).toEqual([['skin', ['pale', 'brown']], ['hair', ['red', 'black']], ['eyes', ['blue', 'hazel']]]);
    expect(c.measures.map((m) => [m.name, m.range, m.pick, m.value])).toEqual([
      ['eyes apart', [-1, 1], [-1, 0], 0],
      ['eyes lower', [-1, 1], [0, 1], 0],
      ['nose lower', [0, 1], undefined, 0],
    ]);
    // What is on: the face's own.
    expect(c.parts.map((p) => p.choices.find((x) => x.on)?.id)).toEqual(['round', 'snub', 'cap', 'small']);
    expect(desk.controls().measures).toEqual(c.measures);
    desk.choose('build', 'narrow');
    expect(desk.controls().measures).toEqual([]);
  });

  it('a part, a ramp, or a measure added to the set appears with nothing else changed', () => {
    const before = new FaceDesk(contentOf()).controls();
    const round0 = SEAMED.parts.build!.round!;
    const more: FaceSet = {
      ...SEAMED,
      parts: {
        ...SEAMED.parts,
        build: { ...SEAMED.parts.build, round: { ...round0, measures: { ...round0.measures, 'mouth higher': { range: [-2, 0], moves: { nose: [0, -1] } } } } },
        nose: { ...SEAMED.parts.nose, hooked: { fits: ['round'], shape: [] } },
      },
      ramps: { ...SEAMED.ramps, eyes: { ...SEAMED.ramps.eyes, grey: { i: [90, 90, 90] } } },
    };
    const after = new FaceDesk(contentOf(more)).controls();
    expect(ids(after.parts[1]!.choices)).toEqual([...ids(before.parts[1]!.choices), 'hooked']);
    expect(ids(after.colours[2]!.choices)).toEqual([...ids(before.colours[2]!.choices), 'grey']);
    expect(after.measures.map((m) => m.name)).toEqual([...before.measures.map((m) => m.name), 'mouth higher']);
    expect({ ...after, parts: [after.parts[0], after.parts[2], after.parts[3]], colours: after.colours.slice(0, 2), measures: after.measures.slice(0, 3) }).toEqual({
      ...before,
      parts: [before.parts[0], before.parts[2], before.parts[3]],
      colours: before.colours.slice(0, 2),
    });
  });
});

describe('the fit rule, seen', () => {
  it('marks each choice allowed or refused for the build chosen, in the rule\'s words', () => {
    const desk = new FaceDesk(contentOf());
    const refusedOf = (kind: string) => Object.fromEntries((kind === 'spots' ? desk.controls().marks.choices : desk.controls().parts.find((p) => p.kind === kind)!.choices).map((x) => [x.id, x.refused]));
    expect(refusedOf('hat')).toEqual({ cap: [], hood: [], brim: [] });
    // The snub nose keeps apart from the mole; the nick fits only the narrow head.
    expect(refusedOf('spots')).toEqual({ nick: ["spots nick doesn't fit round: nick fits narrow"], mole: ["nose snub doesn't go with spots mole"] });
    desk.person('narrowling');
    expect(refusedOf('hat')).toEqual({ cap: ["hat cap doesn't fit narrow: cap fits crown round, narrow's crown is narrow"], hood: [], brim: [] });
    expect(refusedOf('nose')).toEqual({ snub: ["nose snub doesn't fit narrow: snub fits round"], long: [] });
    expect(desk.verdict()).toEqual({ refused: [], faults: [] });
  });

  it('a refused choice can be chosen: the face is drawn and the page has the refusal\'s words', () => {
    const desk = new FaceDesk(contentOf());
    desk.person('narrowling');
    const before = desk.picture(0);
    desk.choose('hat', 'cap');
    expect(desk.recipe.parts.hat).toBe('cap');
    expect(desk.controls().parts.find((p) => p.kind === 'hat')!.choices.find((x) => x.id === 'cap')).toMatchObject({ on: true, refused: ["hat cap doesn't fit narrow: cap fits crown round, narrow's crown is narrow"] });
    expect(desk.verdict().refused).toEqual(["hat cap doesn't fit narrow: cap fits crown round, narrow's crown is narrow"]);
    expect(same(desk.picture(0), before)).toBe(false);
    desk.person('roundling');
    desk.mark('mole', true);
    expect(desk.recipe.marks).toEqual(['mole']);
    expect(desk.verdict().refused).toEqual(["nose snub doesn't go with spots mole"]);
  });

  it('a face that isn\'t whole says its faults', () => {
    const desk = new FaceDesk(contentOf());
    desk.choose('nose', null);
    expect(desk.recipe.parts).toEqual({ build: 'round', hat: 'cap', eyes: 'small' });
    expect(desk.verdict().faults).toEqual(headOf(desk.content.set, desk.recipe).faults);
    expect(desk.verdict().faults.length).toBeGreaterThan(0);
    desk.choose('nose', 'snub');
    expect(desk.verdict().faults).toEqual([]);
  });

  it('a new build keeps the measures it has, at 0 where unset, and none it hasn\'t', () => {
    const desk = new FaceDesk(contentOf());
    desk.measure('eyes apart', 1);
    expect(desk.recipe.measures).toEqual({ 'eyes apart': 1 });
    desk.choose('build', 'narrow');
    expect(desk.recipe.measures).toBeUndefined();
    desk.choose('build', 'round');
    expect(desk.recipe.measures).toEqual({ 'eyes apart': 0, 'eyes lower': 0, 'nose lower': 0 });
  });
});

describe('a recipe out and in', () => {
  const content = contentOf();
  const many: Recipe[] = [
    round,
    narrow,
    { ...round, measures: { 'eyes apart': -1, 'eyes lower': 1, 'nose lower': 0 } },
    { ...round, measures: {} },
    { ...round, measures: { 'eyes apart': 0.5 } },
    { parts: { build: 'round', 'odd kind': 'a&b=c #d' }, marks: ['nick', 'mole', 'x y'], colours: { 'skin tone': 'p.q' } },
    ...Array.from({ length: 60 }, (_, k) => content.personFrom(String(k))),
  ];

  it('to the address and back, and to the text and back, the same recipe', () => {
    for (const r of many) {
      expect(fromAddress(toAddress(r)), toAddress(r)).toEqual(r);
      expect(fromAddress(`#${toAddress(r)}`)).toEqual(r);
      expect(JSON.stringify(fromAddress(toAddress(r)))).toBe(JSON.stringify(r));
      expect(readRecipe(recipeText(r))).toEqual(r);
      expect(readRecipe(`http://localhost/face-desk.html#${toAddress(r)}`)).toEqual(r);
    }
  });

  it('through the desk: its address and its text give the same face back', () => {
    const desk = new FaceDesk(content);
    desk.person('narrowling');
    desk.measure('eyes apart', 1);
    const [address, text, recipe] = [desk.address(), desk.text(), desk.recipe];
    desk.person('roundling');
    expect(desk.goTo(address)).toBe(true);
    expect(desk.recipe).toEqual(recipe);
    desk.person('roundling');
    expect(desk.paste(text)).toBeNull();
    expect(desk.recipe).toEqual(recipe);
  });

  it('says what is wrong with text that isn\'t a recipe, and changes nothing', () => {
    const desk = new FaceDesk(content);
    for (const bad of ['', 'nonsense', '{', '{"parts":{}}', '{"parts":{"build":1},"marks":[],"colours":{}}', '{"parts":{},"marks":"x","colours":{}}', '{"parts":{},"marks":[],"colours":{},"measures":{"a":"1"}}']) {
      expect(desk.paste(bad), bad).toMatch(/^not a recipe/);
      expect(desk.recipe).toEqual(round);
    }
    expect(desk.goTo('#nothing=here')).toBe(false);
  });
});

describe('colours tried on the desk', () => {
  it('a ramp step changed changes the face\'s pixels, and the ramp\'s text parses back to the same steps', () => {
    const content = contentOf();
    const desk = new FaceDesk(content);
    desk.view = PAINT;
    const before = desk.picture(0);
    const was = desk.recipe;
    desk.setStep('skin', 'mid', [10, 200, 30]);
    expect(desk.recipe).not.toBe(was);
    expect(desk.recipe).toEqual(was);
    expect(content.set.ramps.skin!.pale!.mid).toEqual([10, 200, 30]);
    expect(same(desk.picture(0), before)).toBe(false);
    expect(desk.ramp('skin')).toEqual({ id: 'pale', steps: { mid: [10, 200, 30], dark: [160, 120, 100] }, changed: ['mid'] });
    const text = desk.rampText('skin');
    expect(text).toBe('{ "mid": [10, 200, 30], "dark": [160, 120, 100] }');
    expect(readRamp(text)).toEqual(desk.ramp('skin')!.steps);
    // The game's own fractions are copied out whole.
    expect(desk.rampText('hair')).toBe('{ "h": [170, 70, 40] }');
    desk.putBack('skin');
    expect(same(desk.picture(0), before)).toBe(true);
    expect(desk.ramp('skin')!.changed).toEqual([]);
  });

  it('a ramp pasted as text; what is kept goes back on a fresh desk; bad text changes nothing', () => {
    const content = contentOf();
    const desk = new FaceDesk(content);
    expect(desk.pasteRamp('skin', '{ "mid": [1, 2, 3], "dark": [4, 5, 6] }')).toBeNull();
    expect(desk.ramp('skin')!.steps).toEqual({ mid: [1, 2, 3], dark: [4, 5, 6] });
    for (const bad of ['{', '{}', '{ "mid": [1, 2] }', '{ "mid": [1, 2, 300] }', '{ "mid": [1.5, 2, 3] }']) expect(desk.pasteRamp('skin', bad), bad).toMatch(/^not a ramp/);
    expect(desk.ramp('skin')!.steps).toEqual({ mid: [1, 2, 3], dark: [4, 5, 6] });
    const kept = JSON.parse(JSON.stringify(desk.edits()));
    expect(kept).toEqual({ skin: { pale: { mid: [1, 2, 3], dark: [4, 5, 6] } } });
    const fresh = contentOf();
    const again = new FaceDesk(fresh);
    again.takeEdits({ ...kept, gone: { x: { a: [1, 1, 1] } }, hair: { red: { h: 'red' } } });
    expect(fresh.set.ramps.skin!.pale).toEqual({ mid: [1, 2, 3], dark: [4, 5, 6] });
    expect(fresh.set.ramps.hair!.red).toEqual(SEAMED.ramps.hair!.red);
    expect(again.edits()).toEqual(kept);
  });
});

describe('people', () => {
  it('a seed gives that seed\'s recipe, and a row of a dozen: that seed\'s person first, then the next eleven', () => {
    const content = contentOf();
    const desk = new FaceDesk(content);
    desk.fromSeed('41');
    expect(desk.recipe).toEqual(content.personFrom('41'));
    expect(desk.who()).toBe('the person from seed "41"');
    const dozen = desk.dozen();
    expect(dozen.map((p) => p.seed)).toEqual(['41', '42', '43', '44', '45', '46', '47', '48', '49', '50', '51', '52']);
    expect(dozen.length).toBe(DOZEN);
    for (const p of dozen) {
      expect(p.recipe).toEqual(content.personFrom(p.seed));
      expect(same(p.rgba, content.paint({ recipe: p.recipe, state: { eyes: 'open' }, t: 0, still: true }))).toBe(true);
    }
    expect(desk.shown()).toEqual({ person: null, seed: '41' });
    expect(nextSeeds('cave9', 3)).toEqual(['cave10', 'cave11', 'cave12']);
    expect(nextSeeds('cave', 2)).toEqual(['cave1', 'cave2']);
    expect(nextSeeds('99999999999999999999', 1)).toEqual(['100000000000000000000']);
  });

  it('a person taken from the row is on the desk and marked; the row and the seed stay as they were', () => {
    const content = contentOf();
    const desk = new FaceDesk(content);
    desk.fromSeed('41');
    const row = desk.dozen();
    const seeds = row.map((p) => p.seed);
    desk.fromRow('45');
    expect(desk.recipe).toEqual(content.personFrom('45'));
    expect(desk.seed).toBe('41');
    expect(desk.dozen()).toBe(row);
    expect(desk.dozen().map((p) => p.seed)).toEqual(seeds);
    expect(desk.shown()).toEqual({ person: null, seed: '45' });
    expect(desk.who()).toBe('the person from seed "45"');
    // Another from the row moves the mark; the first of the row is the seed's own again.
    desk.fromRow('41');
    expect(desk.shown().seed).toBe('41');
    desk.fromRow('50');
    expect([desk.shown().seed, desk.dozen().map((p) => p.seed)]).toEqual(['50', seeds]);
    // A control changed: no longer theirs, no mark; the row is unchanged.
    const other = Object.keys(content.set.ramps.skin!).find((r) => r !== desk.recipe.colours.skin)!;
    const was = desk.recipe.colours.skin!;
    desk.colour('skin', other);
    expect(desk.shown()).toEqual({ person: null, seed: null });
    expect(desk.who()).toBe('a face of the desk\'s own (none of the people, nor seed "50"\'s person)');
    expect(desk.dozen().map((p) => p.seed)).toEqual(seeds);
    // Put back as it was: theirs again.
    desk.colour('skin', was);
    expect(desk.shown().seed).toBe('50');
    // One of the game's people, a link, or pasted text: the row stays; a typed seed makes a new row.
    desk.person('narrowling');
    expect([desk.shown(), desk.dozen().map((p) => p.seed)]).toEqual([{ person: 'narrowling', seed: null }, seeds]);
    desk.goTo(toAddress(content.personFrom('47')));
    expect(desk.dozen().map((p) => p.seed)).toEqual(seeds);
    desk.fromSeed('7');
    expect([desk.shown().seed, desk.dozen()[0]!.seed, desk.dozen()[11]!.seed]).toEqual(['7', '7', '18']);
  });

  it('the game\'s people a click each; whose face it is, in words', () => {
    const desk = new FaceDesk(contentOf());
    expect([desk.recipe, desk.who(), desk.shown().person]).toEqual([round, 'Roundling', 'roundling']);
    desk.person('narrowling');
    expect([desk.recipe, desk.who(), desk.shown().person]).toEqual([narrow, 'Narrowling', 'narrowling']);
    desk.colour('skin', 'pale');
    expect(desk.who()).toBe('a face of the desk\'s own (none of the people, nor seed "1"\'s person)');
    expect(desk.shown()).toEqual({ person: null, seed: null });
  });
});

describe('the views', () => {
  it('the paint, a light moved, the relief alone, and the state', () => {
    const content = contentOf();
    const desk = new FaceDesk(content);
    expect(desk.view).toBe('lamp');
    const lit = desk.picture(0);
    desk.around = 90;
    expect(same(desk.picture(0), lit)).toBe(false);
    desk.view = PAINT;
    const paint = desk.picture(0);
    expect(same(paint, content.paint({ recipe: desk.recipe, state: desk.state, t: 0, still: false }))).toBe(true);
    desk.state = { eyes: 'shut' };
    expect(same(desk.picture(0), paint)).toBe(false);
    desk.view = RELIEF;
    const relief = desk.picture(0);
    const height = content.height({ recipe: desk.recipe, state: desk.state, t: 0, still: false });
    height.forEach((v, i) => {
      expect(relief[i * 4 + 3]).toBe(v > 0 ? 255 : 0);
      if (v > 0) expect(relief[i * 4]).toBe(relief[i * 4 + 1]);
    });
    // Nearer is lighter.
    const top = height.indexOf(Math.max(...height));
    const low = height.findIndex((v) => v > 0 && v === Math.min(...height.filter((x) => x > 0)));
    expect([relief[top * 4], relief[low * 4]]).toEqual([255, 40]);
  });
});
