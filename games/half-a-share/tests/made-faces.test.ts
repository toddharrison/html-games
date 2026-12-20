// Faces made from parts (SPEC 12.8): the three's recipes, the bare heads, a head with no hair, the layers (hair
// behind and in front, every hair, headgear, and dress on every head), headgear over any hair or none, facial hair in
// degrees (stubble, a moustache, a beard, each on every head in the person's hair colour), the fit rule (by list, by seam, what never
// goes together, and what a part keeps a measure within), the measures, the colours and what is painted from a skin,
// a person from a seed, and what is asked of every made face: that it is whole, in a person's proportions, and does
// all the three's do. The three's own pixels are held by tests/three-faces.test.ts; the measures here are the ones tests/strips.test.ts takes of the three
// (tests/face-measures.ts), and the bounds are its bounds.

import { createHash } from 'node:crypto';
import { headOf, LINE, NOTHING, type Recipe, refused } from '@html-games/faces';
import { describe, expect, it } from 'vitest';
import type { Grade } from '../src/content/body.ts';
import { FIGURES } from '../src/content/faces/colours.ts';
import { FACES, fitOf, KINDS, KNOCK, OWN, personFrom, THREE, tryOn } from '../src/content/faces/index.ts';
import { FACE_LIGHT, STRIP_LOOK } from '../src/content/light.ts';
import { FILE } from '../src/content/party.ts';
import { EDGE, LOOKS, SKIN } from '../src/render/bodies.ts';
import { catchlights, type Face, FACE_ART, facePixels, faceRelief, faultsOf } from '../src/render/faces.ts';
import { eyesIn, skinIn } from './face-measures.ts';

const { w: W, h: H } = FACE_ART;
const NONE = { open: 0, bound: 0, bleeds: false } as const;
/** A face of `look`, at rest unless `over` says. */
const face = (look: Recipe, over: Partial<Face> = {}): Face => ({
  id: 1,
  who: 'aldith',
  look,
  up: false,
  mood: 'plain',
  seeing: 'well',
  marks: { head: NONE, leftArm: NONE, rightArm: NONE, body: NONE, leftLeg: NONE, rightLeg: NONE },
  pain: 0,
  fight: false,
  struck: 0,
  down: false,
  cold: false,
  dead: false,
  speaks: false,
  ...over,
});
/** A face hurt somewhere (not the head): its worst wound of that grade, open or bound. */
const hurtAt = (g: Grade, bound = false): Partial<Face> => ({ pain: g, marks: { ...face(THREE.aldith).marks, body: bound ? { open: 0, bound: g, bleeds: false } : { open: g, bound: 0, bleeds: true } } });
const opaque = (rgba: Uint8ClampedArray) => Array.from({ length: rgba.length / 4 }, (_, i) => rgba[i * 4 + 3]!);
const partsOf = (kind: string) => KINDS.find((k) => k.kind === kind)!.parts;
const BUILDS = KINDS[0]!.parts;
/** The heads of hair that fall down the side of the head, over the ears. */
const COVERS = ['loose', 'bowl', 'curly', 'waves'];
const buildOf = (id: string) => FACES.parts.build![id]!;
/** The build's own person (one of the three, or the plain person of a head drawn since), and the same person with no marks: the bare head in its own hair and dress. */
const ownOf = (build: string) => OWN[build]!;
const bareOf = (build: string, more: Partial<Recipe> = {}): Recipe => ({ ...ownOf(build), marks: [], ...more });
/** `parts` without its hair or headgear. */
const hairless = ({ hair: _, headgear: __, ...parts }: Recipe['parts']): Recipe['parts'] => parts;
/** `parts` with `facial` for its facial hair, or with none. */
const shaven = ({ 'facial hair': _, ...parts }: Recipe['parts'], facial?: string): Recipe['parts'] => (facial ? { ...parts, 'facial hair': facial } : parts);
/** The bare head of `build` with nothing on it: no marks, no hair or headgear, its own ears and dress. */
const baldOf = (build: string, more: Partial<Recipe> = {}): Recipe => bareOf(build, { parts: hairless(ownOf(build).parts), ...more });
/** A picture as a short string, to tell pictures apart by. */
const print = (rgba: Uint8ClampedArray) => createHash('sha1').update(rgba).digest('base64');
/** The pixel of a picture at a place, as its colour. */
const colourAt = (rgba: Uint8ClampedArray, x: number, y: number) => [...rgba.slice((y * W + x) * 4, (y * W + x) * 4 + 3)];
const lightOf = (c: readonly number[]) => c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11;
/** Every state a face has, still. */
const STATES: Partial<Face>[] = [{ mood: 'well' }, { mood: 'plain' }, { mood: 'sour' }, { fight: true }, { speaks: true }, { fight: true, speaks: true }, hurtAt(1), hurtAt(2), hurtAt(3), hurtAt(1, true), hurtAt(2, true), hurtAt(3, true), { ...hurtAt(3), mood: 'sour' }, { down: true }, { cold: true, down: true }, { dead: true, down: true }];

/**
 * What keeps `look` from being a whole face the rule allows, in every state: its faults (which cover every picture a
 * part can show), what the rule refuses, and any state whose picture isn't solid or changes the outline.
 */
function wrong(look: Recipe): string[] {
  const out = [...faultsOf(look), ...refused(FACES, look)];
  const rest = opaque(facePixels(face(look), 0, true));
  for (const st of STATES) {
    const f = face(look, st);
    const solid = opaque(facePixels(f, 0, true));
    if (solid.some((a) => a !== 0 && a !== 255)) out.push(`${JSON.stringify(st)}: not solid`);
    if (!st.down && solid.some((a, i) => a !== rest[i])) out.push(`${JSON.stringify(st)}: another outline`);
    if (faceRelief(f).height.some((v, i) => (solid[i] ? !(v > 0) : v !== 0))) out.push(`${JSON.stringify(st)}: the relief isn't the picture's shape`);
  }
  return out;
}

/**
 * How many people the pick can make on each build in one set of colours (every measure anywhere in its pick), and how
 * many of them with every measure at nought (pinned). Too many to draw each, so they are looked at in lots (the count
 * test): with no marks, every top (a hair or none under a headgear or none) with everything that meets one, and
 * every nose with everything that meets one.
 */
const COUNT = { lean: 18653184, heavy: 66502656, fine: 4055040, oval: 18653184, square: 66502656 };
const COUNT_AT_NOUGHT = 17943552;
const COUNT_TOPS = 8316;
const COUNT_FEATURES = 3328;
const COUNT_CASTS = 1216;

/** The least the brow stands over the eye under the soft cast, in pixels (under a head's own cast it is over 1). */
const SOFT_BROW = 0.15;

/** Three hundred people from seeds. */
const SEEDS = Array.from({ length: 300 }, (_, k) => `made-${k}`);
const PEOPLE = SEEDS.map((seed) => ({ seed, look: personFrom(seed) }));

/** Every list of one value from each of `lists`. */
const each = <T>(lists: readonly (readonly T[])[]): T[][] => lists.reduce<T[][]>((all, list) => all.flatMap((some) => list.map((v) => [...some, v])), [[]]);
const span = ([from, to]: readonly [number, number]) => Array.from({ length: to - from + 1 }, (_, k) => from + k);

/** What the pick may take of `kind` on `build`: each part that fits, and none (undefined) of a kind a face is whole without. */
const ableOn = (build: string, kind: string): (string | undefined)[] => [...partsOf(kind).filter((p) => fitOf(kind, p, build)), ...(FACES.without?.[kind] ? [undefined] : [])];

/**
 * Every shape the pick can make on `build` in one set of colours, its measures left at nought: one part of each kind
 * that fits (or none, of a kind a face is whole without) and any of the marks that fit (with `marked` false, none),
 * kept when the rule refuses nothing in it (which drops what never goes together). The pick makes each of them with
 * every measure anywhere in its `pick` that the parts allow. `only` holds a kind to the parts it lists (undefined:
 * none of that kind).
 */
function shapesOn(build: string, colours: Recipe['colours'], only: Record<string, readonly (string | undefined)[]> = {}, marked = true): Recipe[] {
  const kinds = KINDS.slice(1).filter((k) => k.kind !== FACES.marks);
  const able = kinds.map(({ kind }) => only[kind] ?? ableOn(build, kind)).map((list) => (list.length ? list : [undefined]));
  const marks = marked ? partsOf('marks').filter((m) => fitOf('marks', m, build)).reduce<string[][]>((all, m) => all.flatMap((some) => [some, [...some, m]]), [[]]) : [[]];
  const measures = Object.fromEntries(Object.keys(buildOf(build).measures ?? {}).map((name) => [name, 0]));
  const out: Recipe[] = [];
  for (const ids of each(able)) {
    const parts: Recipe['parts'] = { build };
    ids.forEach((id, k) => id !== undefined && (parts[kinds[k]!.kind] = id));
    for (const some of marks) if (!refused(FACES, { parts, marks: some, colours }).length) out.push({ parts, marks: some, colours, measures });
  }
  return out;
}

describe('the three, as recipes', () => {
  it('name a part of every kind they have, their marks, and their colours, all of which exist; each is a whole face the rule allows', () => {
    expect([FACES.w, FACES.h]).toEqual([W, H]);
    expect(KINDS[0]!.kind).toBe('build');
    expect(KINDS.map((k) => k.kind).sort()).toEqual(['brows', 'build', 'cast', 'dress', 'ears', 'eyes', 'facial hair', 'hair', 'headgear', 'marks', 'mouth', 'nose']);
    for (const who of FILE) {
      const r = THREE[who];
      for (const [kind, id] of Object.entries(r.parts)) expect(partsOf(kind), `${who}'s ${kind}`).toContain(id);
      // One of every kind but hair, headgear, and facial hair, which each has or not.
      expect(Object.keys(shaven(hairless(r.parts))).sort(), who).toEqual(['brows', 'build', 'dress', 'ears', 'eyes', 'mouth', 'nose']);
      for (const id of r.marks) expect(partsOf('marks'), `${who}'s mark`).toContain(id);
      for (const [colour, id] of Object.entries(r.colours)) expect(Object.keys(FACES.ramps[colour]!), `${who}'s ${colour}`).toContain(id);
      expect(Object.keys(r.colours).sort()).toEqual(['eyes', 'hair', 'skin']);
      expect(wrong(r), who).toEqual([]);
    }
    expect(FILE.map((who) => THREE[who].marks)).toEqual([['scar'], ['wart'], ['burn', 'mole']]);
    // Bram's stubble is his facial hair; the other two are clean.
    expect(FILE.map((who) => THREE[who].parts['facial hair'])).toEqual([undefined, 'stubble', undefined]);
    // Each their own build, dress, nose, brows, and mouth; the one pair of eyes; Bram's ears his own. Aldith her hair
    // and nothing on it, Bram his cap and no hair under it, Ivaine her hair and her band over it.
    expect(FILE.map((who) => THREE[who].parts.ears)).toEqual(['plain', 'bitten', 'plain']);
    expect(FILE.map((who) => [THREE[who].parts.hair, THREE[who].parts.headgear])).toEqual([['scraped', undefined], [undefined, 'cap'], ['loose', 'band']]);
    for (const kind of ['build', 'dress', 'nose', 'brows', 'mouth']) expect(new Set(FILE.map((who) => THREE[who].parts[kind])).size, kind).toBe(3);
    expect(new Set(FILE.map((who) => THREE[who].parts.eyes)).size).toBe(1);
  });

  it('a face with no look is its own of the three; with one, the look is the person and who is not read', () => {
    for (const who of FILE) {
      const { look: _, ...plain } = face(THREE[who], { who });
      expect([...facePixels(plain, 0, true)], who).toEqual([...facePixels(face(THREE[who], { who: 'bram' }), 0, true)]);
      expect([...faceRelief(plain).height], who).toEqual([...faceRelief(face(THREE[who], { who: 'ivaine' })).height]);
    }
  });

  it('are at nought: their recipes set no measure, and every measure written at 0 is the same face in every state', () => {
    for (const who of FILE) {
      const r = THREE[who];
      expect(r.measures, who).toBeUndefined();
      const nought = { ...r, measures: Object.fromEntries(Object.keys(buildOf(r.parts.build!).measures ?? {}).map((name) => [name, 0])) };
      expect(Object.keys(nought.measures).length, who).toBeGreaterThan(0);
      for (const st of STATES) {
        expect([...facePixels(face(nought, st), 0, true)], `${who} ${JSON.stringify(st)}`).toEqual([...facePixels(face(r, st), 0, true)]);
        expect([...faceRelief(face(nought, st)).height], `${who} ${JSON.stringify(st)}`).toEqual([...faceRelief(face(r, st)).height]);
      }
    }
  });

  it("the figures in the Deep are drawn in the colours the faces are painted from (render/bodies.ts takes content's)", () => {
    expect(FIGURES.skin).toEqual(SKIN);
    expect(FIGURES.edge).toEqual(EDGE);
    for (const who of FILE) expect(FIGURES.coat[who], who).toEqual(LOOKS[who].coat);
    expect(FIGURES.hair.aldith).toEqual([LOOKS.aldith.head(0.04, 0), LOOKS.aldith.head(-0.07, 0)]);
    expect(FIGURES.hair.ivaine).toEqual([LOOKS.ivaine.head(0.04, 0), LOOKS.ivaine.head(-0.06, 0)]);
    expect(FIGURES.steel).toEqual([LOOKS.bram.head(-0.03, 0), LOOKS.bram.head(0.04, 0)]);
  });
});

describe('a bare head', () => {
  it('is one whole piece of skin: no build leaves a place for another part to fill, and no row of it has a gap', () => {
    for (const build of BUILDS) {
      for (const piece of buildOf(build).shape!) for (const row of piece.rows) expect(row.includes('_'), `${build}: ${row}`).toBe(false);
      expect(buildOf(build).needs, build).toBeUndefined();
      // The build alone, drawn as it comes out (it lacks every other kind): its skin, row by row.
      const head = headOf(FACES, { parts: { build }, marks: [], colours: { skin: 'weathered' } });
      for (let y = 0; y < H; y++) {
        const xs = Array.from({ length: W }, (_, x) => x).filter((x) => head.made[y * W + x]! > LINE);
        if (xs.length) expect(xs.at(-1)! - xs[0]! + 1, `${build} row ${y}`).toBe(xs.length);
      }
    }
  });

  it('with no marks is a whole face in every state, on every build; and so with any one mark the rule allows', () => {
    for (const build of BUILDS) {
      expect(wrong(bareOf(build)), build).toEqual([]);
      for (const mark of partsOf('marks')) {
        const look = bareOf(build, { marks: [mark] });
        if (fitOf('marks', mark, build) && !refused(FACES, look).length) expect(wrong(look), `${mark} on ${build}`).toEqual([]);
      }
    }
    // No head keeps another person's marks: each of the three's is gone from a bare head, pixel for pixel elsewhere.
    // (A head drawn since the three never had any: its own person is plain.)
    for (const build of BUILDS.filter((b) => !ownOf(b).marks.length)) expect(facePixels(face(bareOf(build)), 0, true), build).toEqual(facePixels(face(ownOf(build)), 0, true));
    for (const build of FILE.map((who) => THREE[who].parts.build!)) {
      const [own, bare] = [facePixels(face(ownOf(build)), 0, true), facePixels(face(bareOf(build)), 0, true)];
      const changed = opaque(own).filter((_, i) => [0, 1, 2, 3].some((c) => own[i * 4 + c] !== bare[i * 4 + c])).length;
      expect(changed, build).toBeGreaterThan(0);
      expect(changed, build).toBeLessThan(20);
      expect(opaque(bare), build).toEqual(opaque(own));
    }
  });

  it('takes every nose, brows, eyes, and mouth the rule allows on it, each a whole face in every state', { timeout: 20000 }, () => {
    let tried = 0;
    for (const build of BUILDS) {
      for (const kind of ['nose', 'brows', 'eyes', 'mouth', 'ears']) {
        for (const part of partsOf(kind)) {
          if (!fitOf(kind, part, build)) continue;
          expect(wrong(bareOf(build, { parts: { ...ownOf(build).parts, [kind]: part } })), `${kind} ${part} on ${build}`).toEqual([]);
          tried++;
        }
      }
    }
    // Every nose (four), every brows (four), both pairs of eyes, and the plain ears on all five; the small and the
    // bowed mouths on all and the wide mouths on all but the fine head; the bitten ears on the two heads with the
    // side they were drawn against.
    expect(tried).toBe(20 + 20 + 10 + (2 * 5 + 4 * 2) + 5 + 2);
  });

  it('the thick brows are two pixels thick in every state, on every head, plainly heavier than the level and the slight, and stand proud', () => {
    const STATE_OF: Record<string, Partial<Face>> = { plain: {}, well: { mood: 'well' }, sour: { mood: 'sour' }, fight: { fight: true }, flinch: {} };
    for (const build of BUILDS) {
      /** The brow pixels of `brows` on `build`'s bare head in a state (the flinch drawn as a struck face would show it). */
      const browOf = (brows: string, state: string) => {
        const head = headOf(FACES, bareOf(build, { parts: { ...ownOf(build).parts, brows } }));
        const show = head.shows.brows![state]!;
        return show.at.filter((_, k) => head.inks[show.ink[k]!]!.step === 'b' || head.inks[show.ink[k]!]!.step === 'B');
      };
      for (const state of Object.keys(STATE_OF)) {
        const thick = browOf('thick', state);
        // Two rows deep across most of each brow: columns with brow in two rows.
        const columns = new Set(thick.map((i) => i % W).filter((x) => thick.filter((i) => i % W === x).length >= 2));
        expect(columns.size, `${build} ${state}`).toBeGreaterThanOrEqual(8);
        for (const other of ['level', 'slight']) expect(thick.length, `${build} ${state} beside ${other}`).toBeGreaterThanOrEqual(browOf(other, state).length + 5);
      }
      // At rest they are three different pictures.
      const rest = ['thick', 'level', 'slight'].map((brows) => print(facePixels(face(bareOf(build, { parts: { ...ownOf(build).parts, brows } })), 0, true)));
      expect(new Set(rest).size, build).toBe(3);
      // And in the relief: the thick brow stands out of the skin.
      const brow = browOf('thick', 'plain')[0]!;
      const height = (brows: string) => faceRelief(face(bareOf(build, { parts: { ...ownOf(build).parts, brows } }))).height[brow]!;
      expect(height('thick'), build).toBeGreaterThan(height('level'));
    }
  });

  it("the gap in Aldith's brow is her scar's: on any head with the scar, in every state, and on no head without it", () => {
    for (const build of BUILDS) {
      for (const brows of partsOf('brows')) {
        for (const st of [{}, { mood: 'well' }, { mood: 'sour' }, { fight: true }, { cold: true }] as Partial<Face>[]) {
          const parts = { ...ownOf(build).parts, brows };
          const [plain, scarred] = [bareOf(build, { parts }), bareOf(build, { parts, marks: ['scar'] })].map((look) => facePixels(face(look, st), 0, true));
          // Where the scar crosses the brows' three rows, a head without it shows brow or skin and one with it the scar.
          const [x, y] = [buildOf(build).slots!.brows![0] + 13, buildOf(build).slots!.brows![1]];
          const at = (p: Uint8ClampedArray, row: number) => [...p.slice(((y + row) * W + x) * 4, ((y + row) * W + x) * 4 + 3)].join();
          const seam = at(scarred!, 0);
          for (const row of [0, 1, 2]) {
            expect(at(scarred!, row), `${build} ${brows} ${JSON.stringify(st)} row ${row}`).toBe(seam);
            expect(at(plain!, row), `${build} ${brows} ${JSON.stringify(st)} row ${row}`).not.toBe(seam);
          }
        }
      }
    }
  });
});

describe('the heads', () => {
  /** The head's own skin (no ears, no neck) in each row of `build`'s bare head: its first and last column, or nothing. */
  const skinOf = (build: string) => {
    const head = headOf(FACES, { parts: { build }, marks: [], colours: { skin: 'weathered' } });
    return Array.from({ length: H }, (_, y) => {
      const xs = Array.from({ length: W }, (_, x) => x).filter((x) => head.made[y * W + x]! > LINE && head.inks[head.made[y * W + x]!]!.form === 'head');
      return xs.length ? ([xs[0]!, xs.at(-1)!] as const) : undefined;
    });
  };
  const wideOf = (build: string) => skinOf(build).map((row) => (row ? row[1] - row[0] + 1 : 0));
  /** The last row of the chin. */
  const chinOf = (build: string) => Math.max(...wideOf(build).map((n, y) => (n > 0 ? y : -1)));
  /** Every sinking step the build's own swells have under its eyes (the sockets go with the brows, in a piece of their own). */
  const hollowsOf = (build: string) => buildOf(build).swells!.filter((piece) => !piece.slot).flatMap((piece) => [...piece.rows.join('')]).filter((c) => c >= 'a' && c <= 'f').length;

  it('the three, and the heads drawn since: each a build with its own person, a way a blow knocks it, and a place for everything a head carries', () => {
    expect(BUILDS).toEqual(['lean', 'heavy', 'fine', 'oval', 'square']);
    expect(Object.keys(OWN)).toEqual(BUILDS);
    expect(Object.keys(KNOCK)).toEqual(BUILDS);
    for (const build of BUILDS) {
      const part = buildOf(build);
      expect(OWN[build]!.parts.build, build).toBe(build);
      expect(wrong(OWN[build]!), build).toEqual([]);
      // Where its features sit, its ears, the side a cap's linen goes down, and the eye a hurt shows on: one of its two.
      expect(Object.keys(part.slots!).sort(), build).toEqual(['brows', 'cheek.left', 'cheek.right', 'ear.left', 'ear.right', 'eye.left', 'eye.right', 'eye.sore', 'mouth', 'nose', 'side']);
      const sore = part.slots!['eye.sore']![0] < W / 2 ? -1 : 1;
      expect([String(part.slots!['eye.left']), String(part.slots!['eye.right'])], build).toContain(String(part.slots!['eye.sore']));
      // A blow knocks it away from that side; the cap's linen goes down that side; blood by grade and the brow's linen with its stains.
      expect(KNOCK[build], build).toBe(-sore);
      expect(part.slots!.side![0] < W / 2 ? -1 : 1, build).toBe(sore);
      expect(Object.keys(part.shows!).sort(), build).toEqual(['band', 'blood1', 'blood2', 'blood3', 'stain1', 'stain2', 'stain3']);
      // Blood runs down the side the hurt shows on, more by each grade, on the head itself.
      const head = headOf(FACES, baldOf(build));
      const blood = [1, 2, 3].map((g) => head.shows.build![`blood${g}`]!.at);
      for (const at of blood) expect(at.length, build).toBeGreaterThanOrEqual(5);
      expect(blood.flat().length, build).toBeGreaterThanOrEqual(25);
      for (const g of [0, 1]) expect(blood[g]!.every((i) => (i % W < W / 2 ? -1 : 1) === sore), `${build} blood${g + 1}`).toBe(true);
      // The stain of a bound wound is on that side of the brow.
      for (const g of [1, 2, 3]) expect(head.shows.build![`stain${g}`]!.at.every((i) => (i % W < W / 2 ? -1 : 1) === sore), `${build} stain${g}`).toBe(true);
      // The two seams a part can be drawn for: where the skull meets hair and hats, where the jaw meets a beard.
      expect(Object.keys(part.seams!), build).toEqual(['crown', 'jaw']);
    }
    // Each is its own outline: no two builds' bare heads are the same shape.
    expect(new Set(BUILDS.map((b) => JSON.stringify(skinOf(b)))).size).toBe(BUILDS.length);
  });

  it('the oval head is the ordinary one: between the fine and the lean in width, soft, its jaw and chin rounded', () => {
    const [fine, oval, lean] = ['fine', 'oval', 'lean'].map(wideOf);
    // At the eyes and at the cheek, half way between them: 16, 18, 20.
    const eyes = eyesIn(face(baldOf('oval'))).y;
    for (const y of [eyes - 1, eyes, eyes + 3]) expect([fine![y], oval![y], lean![y]], `row ${y}`).toEqual([16, 18, 20]);
    // One width from the temple to the cheek, where the fine head steps in under its skull.
    expect(new Set(oval!.slice(8, eyes + 4))).toEqual(new Set([18]));
    expect(new Set(fine!.slice(8, eyes + 4)).size).toBe(2);
    // Nowhere wider than the lean head, nowhere narrower than the fine one down to the fine chin's last row.
    for (let y = 5; y <= chinOf('fine'); y++) {
      expect(oval![y]!, `row ${y}`).toBeLessThanOrEqual(lean![y]!);
      expect(oval![y]!, `row ${y}`).toBeGreaterThanOrEqual(fine![y]!);
    }
    // Its face is shorter than the lean head's and longer than the fine one's.
    expect([chinOf('fine'), chinOf('oval'), chinOf('lean')]).toEqual([30, 31, 32]);
    // Rounded: under the cheek it never widens, it holds its width to the lower lip, and the chin's last row turns in
    // two pixels a side under the row over it (the lean chin's turns in one, and is wider).
    const mouth = buildOf('oval').slots!.mouth![1];
    for (let y = eyes + 4; y <= chinOf('oval'); y++) expect(oval![y]!, `row ${y}`).toBeLessThanOrEqual(oval![y - 1]!);
    expect(oval![mouth + 2]).toBe(oval![eyes + 4]);
    expect([oval![chinOf('oval') - 1]! - oval![chinOf('oval')]!, lean![chinOf('lean') - 1]! - lean![chinOf('lean')]!]).toEqual([4, 2]);
    expect(oval![chinOf('oval')]!).toBeLessThan(lean![chinOf('lean')]!);
    // Soft: no hollow under the cheekbone (the lean head has them), and its cheekbones stand no higher than the lean head's.
    expect([hollowsOf('oval'), hollowsOf('lean') > 10]).toEqual([0, true]);
    // The same to left and right, row by row.
    for (const row of skinOf('oval')) if (row) expect(row[0] + row[1]).toBe(W - 1);
    // It takes every part there is but the ears bitten for the heavy head's side.
    expect(KINDS.slice(1).flatMap(({ kind, parts }) => parts.filter((p) => !fitOf(kind, p, 'oval')).map((p) => `${kind} ${p}`))).toEqual(['ears bitten']);
  });

  it("the square head is the heavy head's width on the heavy head's skull, over a jaw with corners, a broad chin, and a thick neck", () => {
    const [heavy, square] = ['heavy', 'square'].map(wideOf);
    // The neck's width in the picture's last row.
    const bare = (build: string): Recipe => ({ parts: { build }, marks: [], colours: { skin: 'weathered' } });
    const neckOf = (build: string) => headOf(FACES, bare(build)).made.slice((H - 1) * W).filter((v) => v > LINE).length;
    // The same skull and the same face down to where the heavy jaw starts to round, column for column: one crown, so
    // every hair and hat that sits on the heavy head sits on it. Another jaw.
    const rounds = heavy!.findIndex((n, y) => y > 9 && n < 22);
    expect(rounds).toBe(28);
    expect(skinOf('square').slice(0, rounds)).toEqual(skinOf('heavy').slice(0, rounds));
    expect([buildOf('square').seams!.crown, buildOf('square').seams!.jaw]).toEqual([buildOf('heavy').seams!.crown, 'cornered']);
    expect(buildOf('heavy').seams!.jaw).toBe('wide');
    // From there the heavy jaw rounds in to a chin; the square one runs straight down three rows more to a corner,
    // turns in two pixels a side in one row, and stops: a flat chin half as wide again as the heavy one's foot, a row
    // shorter, so the neck shows under it.
    expect(heavy!.slice(rounds, 33)).toEqual([20, 20, 18, 16, 12]);
    expect(square!.slice(rounds, 33)).toEqual([22, 22, 22, 18, 0]);
    expect([chinOf('heavy'), chinOf('square')]).toEqual([32, 31]);
    // A thick neck: the heavy head's is 10 wide, the lean one's 8.
    expect([neckOf('lean'), neckOf('heavy'), neckOf('square')]).toEqual([8, 10, 14]);
    // Hard: the front of the face is one flat plane that turns to the side at an edge. Three pixels in from the
    // cheek's edge it already stands within a step of the middle of the face; a round head is still climbing there.
    const fall = (build: string) => {
      const y = buildOf(build).slots!.mouth![1] - 2;
      const { height } = faceRelief(face(bare(build)));
      return height[y * W + W / 2]! - height[y * W + skinOf(build)[y]![0] + 2]!;
    };
    expect(fall('square')).toBeLessThanOrEqual(1);
    for (const build of ['lean', 'heavy', 'fine', 'oval']) expect(fall(build), build).toBeGreaterThan(1.5);
    // A low heavy brow: its shelf one bar at one height right across, where the heavy head's dips over the bridge.
    const shelf = (build: string) => new Set(buildOf(build).swells!.find((piece) => piece.slot === 'brows')!.rows[1]!).size;
    expect([shelf('square'), shelf('heavy')]).toEqual([1, 2]);
    // Its eyes sit a pixel closer each side than the heavy head's, and a step of `eyes apart` is where those sit.
    const eyes = (build: string) => [buildOf(build).slots!['eye.left']![0], buildOf(build).slots!['eye.right']![0]];
    expect([eyes('heavy'), eyes('square')]).toEqual([[10, 21], [11, 20]]);
    expect(buildOf('square').measures!['eyes apart']!.range).toEqual([-1, 1]);
    // The same to left and right, row by row.
    for (const row of skinOf('square')) if (row) expect(row[0] + row[1]).toBe(W - 1);
    // It takes every part there is, the ears bitten for the heavy head's side with them.
    expect(KINDS.slice(1).flatMap(({ kind, parts }) => parts.filter((p) => !fitOf(kind, p, 'square')).map((p) => `${kind} ${p}`))).toEqual([]);
  });
});

describe('a head with no hair', () => {
  it('is a whole face in every state, with nothing refused: no hair is no fault', () => {
    expect(FACES.without).toEqual({ cast: [1, 2], 'facial hair': [6, 10], hair: [1, 6], headgear: [3, 4] });
    for (const build of BUILDS) {
      expect([baldOf(build).parts.hair, baldOf(build).parts.headgear], build).toEqual([undefined, undefined]);
      expect(wrong(baldOf(build)), build).toEqual([]);
      expect(wrong({ ...ownOf(build), parts: hairless(ownOf(build).parts) }), `${build}, marks and all`).toEqual([]);
    }
    // Only hair: a face with no mouth, ears, or dress is not whole.
    for (const kind of ['mouth', 'ears', 'dress']) {
      const { [kind]: _, ...parts } = ownOf('lean').parts;
      expect(faultsOf({ ...ownOf('lean'), parts }), kind).toEqual([`no ${kind}`]);
    }
  });

  it('has a skull drawn to its top and rounded: from the first row under the line (the line on row 4, under the room over the head), widening row by row, twelve rows or more over the eyes', () => {
    for (const build of BUILDS) {
      const head = headOf(FACES, { parts: { build }, marks: [], colours: { skin: 'weathered' } });
      const wide = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => x).filter((x) => head.made[y * W + x]! > LINE).length);
      const top = wide.findIndex((n) => n > 0);
      expect(top, build).toBe(5);
      const widest = Math.max(...wide);
      // Rounded: the top row under half the head's width, each of the next three wider than the last, the full width by the fifth.
      expect(wide[top]!, build).toBeLessThan(widest / 2);
      for (let y = top + 1; y <= top + 3; y++) expect(wide[y]!, `${build} row ${y}`).toBeGreaterThan(wide[y - 1]!);
      expect(wide[top + 4]!, build).toBeGreaterThanOrEqual(widest - 2);
      // (Before the skulls were drawn the heads began at the hairline or the cap's rim: 8, 4, and 7 rows over the eyes.)
      expect(eyesIn(face(baldOf(build))).y - top, build).toBeGreaterThanOrEqual(12);
      // And it is the same to left and right.
      for (let y = top; y < top + 5; y++) {
        const xs = Array.from({ length: W }, (_, x) => x).filter((x) => head.made[y * W + x]! > LINE);
        expect(xs[0]! + xs.at(-1)!, `${build} row ${y}`).toBe(W - 1);
      }
    }
  });

  it('lights as a round head: its relief falls away to the crown and to each side of the skull', () => {
    for (const build of BUILDS) {
      const r = faceRelief(face(baldOf(build)));
      const at = (x: number, y: number) => r.height[y * W + x]!;
      const rowOf = (y: number) => Array.from({ length: W }, (_, x) => x).filter((x) => r.gloss[y * W + x]! > 0);
      // Up the middle of the skull, each row lower than the one under it.
      for (let y = 5; y < 10; y++) expect(at(18, y), `${build} row ${y}`).toBeLessThan(at(18, y + 1) - 0.2);
      expect(at(18, 10) - at(18, 5), build).toBeGreaterThan(3);
      // Across it, the middle stands well over each edge, the two edges alike.
      for (const y of [7, 8, 9]) {
        const xs = rowOf(y);
        expect(at(18, y) - at(xs[0]!, y), `${build} row ${y}`).toBeGreaterThan(2);
        expect(at(xs[0]!, y), `${build} row ${y}`).toBeCloseTo(at(xs.at(-1)!, y), 5);
      }
    }
  });

  it('shows its ears, two pixels a side at the eyes; hair that falls down the side of the head covers them (loose, the bowl, curls), hair cut short or drawn back, the cap, and the band do not', () => {
    for (const build of BUILDS) {
      const { ears: _, ...earless } = hairless(ownOf(build).parts);
      const row = eyesIn(face(baldOf(build))).y + 1;
      const [bare, eared] = [skinIn(face(bareOf(build, { parts: earless })), row), skinIn(face(bareOf(build, { parts: { ...earless, ears: 'plain' } })), row)];
      expect([bare.from - eared.from, eared.to - bare.to], build).toEqual([2, 2]);
      const shown = (on: Recipe['parts'], ears: boolean) => print(facePixels(face(bareOf(build, { parts: { ...earless, ...on, ...(ears ? { ears: 'plain' } : {}) } })), 0, true));
      for (const on of [...partsOf('hair').filter((hair) => !COVERS.includes(hair)).map((hair) => ({ hair })), { headgear: 'cap' }, { headgear: 'band' }] as Recipe['parts'][]) expect(shown(on, true), `${build}, ${JSON.stringify(on)}`).not.toBe(shown(on, false));
      // Hair down the side of the head covers them, and lets none stand out past it (the heavy head's would, by a pixel).
      for (const hair of COVERS) expect(shown({ hair }, true), `${build}, ${hair}`).toBe(shown({ hair }, false));
    }
  });

  it('bound, it wears the linen round its brow, stained by the worst wound bound', () => {
    for (const build of BUILDS) {
      const pictures = [{}, hurtAt(1, true), hurtAt(2, true), hurtAt(3, true)].map((st) => facePixels(face(baldOf(build), st), 0, true));
      expect(new Set(pictures.map(print)).size, build).toBe(4);
      // The linen lies across the skull above the brows, the head's whole width.
      const brow = buildOf(build).slots!.brows![1];
      const changed = opaque(pictures[0]!).map((_, k) => [0, 1, 2].some((c) => pictures[0]![k * 4 + c] !== pictures[1]![k * 4 + c]));
      const rows = [...new Set(changed.flatMap((c, k) => (c ? [Math.floor(k / W)] : [])))];
      expect(rows.length, build).toBe(3);
      expect(Math.max(...rows), build).toBeLessThan(brow);
      expect(changed.filter(Boolean).length, build).toBeGreaterThan(50);
    }
  });
});

/** Every hair and none, each with every headgear and none: the head's parts it names. */
const ON_HEAD = [...partsOf('hair'), undefined].flatMap((hair) => [...partsOf('headgear'), undefined].map((headgear) => ({ ...(hair ? { hair } : {}), ...(headgear ? { headgear } : {}) })));
const onHead = (on: Recipe['parts']) => [on.hair ?? 'no hair', on.headgear ?? 'no headgear'].join(' under ');

describe('layers', () => {
  /** Every head with every hair or none under every headgear or none, every dress, and every ears that fit, nothing else changed. */
  const looks = () =>
    BUILDS.flatMap((build) =>
      ON_HEAD.flatMap((on) =>
        partsOf('dress').flatMap((dress) =>
          partsOf('ears').filter((ears) => fitOf('ears', ears, build)).map((ears) => ({ build, on, dress, ears, look: bareOf(build, { parts: { ...hairless(ownOf(build).parts), ...on, dress, ears } }) })),
        ),
      ),
    );

  it('every hair, headgear, and dress goes on every head, alone and together, as a whole face in every state the rule allows', { timeout: 120000 }, () => {
    const all = looks();
    expect(ON_HEAD.length).toBe(11 * 3);
    // (Thirty-three tops, three dresses, and the ears that fit: one pair on each head, two on the heavy and the square.)
    expect(all.length).toBe(33 * 3 * (BUILDS.length + 2));
    for (const { build, on, dress, ears, look } of all) expect(wrong(look), `${onHead(on)}, ${dress}, ${ears} ears on ${build}`).toEqual([]);
    // Each is its own picture, but that hair down the side of the head covers the heavy and the square heads' ears,
    // plain or bitten (under each of the four such, in each of the three dresses, under each headgear and none).
    // And the braided crown, which is all under a cap, is there the knot's picture (in each dress, with each pair of ears).
    expect(new Set(all.map(({ look }) => print(facePixels(face(look), 0, true)))).size).toBe(all.length - COVERS.length * 9 * 2 - 3 * (BUILDS.length + 2));
  });

  it('the dark line is worked out last, round the whole: between anything painted and nothing there is always the line', () => {
    for (const { build, on, dress, look } of looks().filter((l) => l.ears === 'plain')) {
      const head = headOf(FACES, look);
      const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? LINE : head.made[y * W + x]!);
      let bare = 0;
      let loose = 0;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const sides = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)];
          if (at(x, y) > LINE && sides.includes(0)) bare++;
          if (at(x, y) === LINE && !sides.some((v) => v > LINE)) loose++;
        }
      }
      expect([bare, loose], `${onHead(on)}, ${dress} on ${build}`).toEqual([0, 0]);
    }
  });

  it('hair is one part in two layers: behind the head, painted whole, and in front of it', () => {
    for (const id of partsOf('hair')) {
      const pieces = FACES.parts.hair![id]!.shape!;
      // (In front is layer 1: over a beard, which is over the face. A cut drawn for each crown has a piece of each for each.)
      expect([...new Set(pieces.map((p) => p.layer ?? 0))].sort(), id).toEqual([-1, 1]);
      if (id === 'scraped' || id === 'loose') expect(pieces.map((p) => p.layer ?? 0).sort(), id).toEqual(id === 'scraped' ? [-1, 1, 1] : [-1, 1]);
      // Painted whole: what lies behind has no place left for a head and no gap in a row.
      for (const piece of pieces.filter((p) => (p.layer ?? 0) < 0)) for (const row of piece.rows) expect(/^\.*[^._~]+\.*$/.test(row), `${id}: ${row}`).toBe(true);
    }
    // No part leaves a place for a head any more: a head covers what it covers.
    for (const kind of ['hair', 'headgear', 'dress']) for (const id of partsOf(kind)) for (const piece of FACES.parts[kind]![id]!.shape!) expect(piece.rows.join('').includes('_'), `${kind} ${id}`).toBe(false);
    /** How many pixels of hair show in a row of `build`'s head in `hair`, and how many of them are the hair behind the jaw. */
    const hairIn = (build: string, hair: string, rows: number[]) => {
      const head = headOf(FACES, bareOf(build, { parts: { ...ownOf(build).parts, hair } }));
      const inks = rows.flatMap((y) => Array.from({ length: W }, (_, x) => head.made[y * W + x]!).filter((v) => v > LINE).map((v) => head.inks[v]!));
      return { hair: inks.filter((ink) => ink.ramp === 'hair').length, back: inks.filter((ink) => ink.step === 'D').length };
    };
    // Scraped back: the hair at the back of the head shows a pixel each side of the lean head it was drawn on, three
    // each side of the narrower fine one, and not at all behind the heavy one.
    expect(['lean', 'fine', 'heavy'].map((b) => hairIn(b, 'scraped', [14]).hair)).toEqual([2, 6, 0]);
    // Loose: what hangs behind the jaw and neck shows most behind the small chin it was drawn round, less behind a
    // squarer one, and hardly behind the widest.
    const behind = ['fine', 'lean', 'heavy'].map((b) => hairIn(b, 'loose', [23, 24, 25, 26, 27, 28, 29, 30, 31]).back);
    expect(behind).toEqual([51, 13, 1]);
    // In front, it falls over the sides of a wider head: less skin shows at the eyes than on the head bare.
    for (const build of ['lean', 'heavy']) {
      const y = eyesIn(face(baldOf(build))).y + 1;
      const skin = (look: Recipe) => faceRelief(face(look)).gloss.slice(y * W, (y + 1) * W).filter((v) => v > 0).length;
      expect(skin(bareOf(build, { parts: { ...ownOf(build).parts, hair: 'loose' } })), build).toBeLessThan(skin(baldOf(build)) - 4);
    }
  });

  it('the mail stands behind the jaw as well as in front of the chest: a narrower jaw shows more of it', () => {
    const pieces = FACES.parts.dress!.mail!.shape!;
    expect(pieces.map((p) => p.layer ?? 0)).toEqual([-1, 0]);
    const steel = (build: string) => faceRelief(face(baldOf(build, { parts: { ...hairless(ownOf(build).parts), dress: 'mail' } }))).metal.slice(31 * W, 34 * W).filter((v) => v > 0).length;
    expect(steel('fine')).toBeGreaterThan(steel('lean'));
    expect(steel('lean')).toBeGreaterThan(steel('heavy'));
  });
});

describe('headgear', () => {
  /** The bare head of `build` with `on` (a hair, a headgear, both, or neither) on it. */
  const wearing = (build: string, on: Recipe['parts']) => baldOf(build, { parts: { ...hairless(ownOf(build).parts), ...on } });
  const madeOf = (look: Recipe) => headOf(FACES, look);
  const rows = (made: Uint8Array, from: number, to: number) => Array.from(made.slice(from * W, to * W));
  const isHair = (head: ReturnType<typeof headOf>, v: number) => head.inks[v]!.ramp === 'hair';

  it('is a kind of its own, worn over any hair or none, one at a time: the cap and the band', () => {
    expect(partsOf('headgear')).toEqual(['cap', 'band']);
    expect(partsOf('hair')).toEqual(['scraped', 'loose', 'cropped', 'receding', 'bowl', 'curly', 'knot', 'braid', 'coronet', 'waves']);
    // A recipe names one part of a kind: a cap and a band are never worn together.
    for (const id of partsOf('headgear')) expect(FACES.parts.headgear![id]!.shape!.length, id).toBeGreaterThan(0);
  });

  it('the cap hides the hair over the crown, and what hangs below its rim is as it is with no cap', () => {
    const RIM = 12;
    for (const build of BUILDS) {
      for (const hair of partsOf('hair')) {
        const [capped, bare] = [madeOf(wearing(build, { hair, headgear: 'cap' })), madeOf(wearing(build, { hair }))];
        expect(capped.faults, `${hair} on ${build}`).toEqual([]);
        // Nothing of the hair over the rim's foot: not through the cap, not beside it, not above it.
        expect(rows(capped.made, 0, RIM + 1).filter((v) => v > LINE && isHair(capped, v)).length, `${hair} on ${build}`).toBe(0);
        // (Curls and a knot stand out past it over the crown: it presses them down, cutting what is beside and above it.)
        // Under it the same pixels as with no cap (the hair at the temples, behind the head, the braids), and some hair shows.
        expect(rows(capped.made, RIM + 2, H).map((v) => capped.inks[v]), `${hair} on ${build}`).toEqual(rows(bare.made, RIM + 2, H).map((v) => bare.inks[v]));
        expect(rows(capped.made, RIM + 1, H).filter((v) => v > LINE && isHair(capped, v)).length, `${hair} on ${build}`).toBeGreaterThan(5);
      }
    }
  });

  it('the band lies onto what is there: the width of the hair or the head it is tied round, never moving the outline', () => {
    for (const build of BUILDS) {
      for (const hair of [...partsOf('hair'), undefined]) {
        const on: Recipe['parts'] = hair ? { hair } : {};
        const [banded, bare] = [madeOf(wearing(build, { ...on, headgear: 'band' })), madeOf(wearing(build, on))];
        expect(banded.faults, `${hair} on ${build}`).toEqual([]);
        expect(Array.from(banded.made, (v) => v > NOTHING), `${hair} on ${build}`).toEqual(Array.from(bare.made, (v) => v > NOTHING));
        // Its two rows cover all there is in them; nothing else changes.
        for (let y = 0; y < H; y++) {
          const xs = Array.from({ length: W }, (_, x) => y * W + x).filter((i) => bare.made[i]! > LINE);
          const linen = xs.filter((i) => banded.inks[banded.made[i]!]!.rgb === FACES.inks.f!.rgb || banded.inks[banded.made[i]!]!.rgb === FACES.inks.F!.rgb);
          expect(linen.length, `${hair} on ${build}, row ${y}`).toBe(y === 8 || y === 9 ? xs.length : 0);
        }
      }
    }
    // Over her loose hair it is as wide as it was drawn: 24 pixels, the hair's whole width.
    expect(Array.from(madeOf(THREE.ivaine).made.slice(8 * W, 9 * W)).filter((v) => v > LINE).length).toBe(24);
  });

  it('bound, the band comes off for the linen round the brow; the cap stays, its linen down the side of the head from under it', () => {
    const bound = [hurtAt(1, true), hurtAt(2, true), hurtAt(3, true)];
    for (const build of BUILDS) {
      for (const hair of [...partsOf('hair'), undefined]) {
        const on: Recipe['parts'] = hair ? { hair } : {};
        for (const st of bound) {
          const [banded, bare, capped] = [{ ...on, headgear: 'band' }, on, { ...on, headgear: 'cap' }].map((parts) => facePixels(face(wearing(build, parts), st), 0, true));
          expect(print(banded!), `${hair} on ${build}`).toBe(print(bare!));
          const steel = [...faceRelief(face(wearing(build, { ...on, headgear: 'cap' }), st)).metal].filter((v) => v > 0).length;
          expect(steel, `${hair} on ${build}`).toBeGreaterThan(100);
          expect(print(capped!), `${hair} on ${build}`).not.toBe(print(bare!));
        }
        // At rest the band is on.
        expect(print(facePixels(face(wearing(build, { ...on, headgear: 'band' })), 0, true))).not.toBe(print(facePixels(face(wearing(build, on)), 0, true)));
      }
    }
  });
});

describe('facial hair', () => {
  const DEGREES = partsOf('facial hair');
  const HAIRY = ['moustache', 'beard'];
  /** `build`'s bare head, no hair or headgear and no marks, with `facial` (or clean), and `more` over its own parts and colours. */
  const grown = (build: string, facial: string | undefined, more: Recipe['parts'] = {}, colours: Recipe['colours'] = {}): Recipe =>
    baldOf(build, { parts: shaven({ ...hairless(ownOf(build).parts), ...more }, facial), colours: { ...ownOf(build).colours, ...colours } });
  const mouthsOn = (build: string) => partsOf('mouth').filter((m) => fitOf('mouth', m, build));
  /** The pixels facial hair changes on a face at rest: where `look` differs from the same person clean. */
  const grownAt = (look: Recipe) => {
    const [a, b] = [facePixels(face(look), 0, true), facePixels(face({ ...look, parts: shaven(look.parts) }), 0, true)];
    return opaque(a).flatMap((_, i) => ([0, 1, 2, 3].some((c) => a[i * 4 + c] !== b[i * 4 + c]) ? [i] : []));
  };
  const inkAt = (head: ReturnType<typeof headOf>, i: number) => head.inks[head.made[i]!]!;
  /** Pixels of `p` and `q` that differ in the rows of the mouth and under it. */
  const mouthChanged = (look: Recipe, p: Uint8ClampedArray, q: Uint8ClampedArray) => {
    const from = eyesIn(face(look)).y + 5;
    return opaque(p).filter((_, k) => Math.floor(k / W) >= from && [0, 1, 2].some((c) => p[k * 4 + c] !== q[k * 4 + c])).length;
  };

  it('is a kind of its own, in degrees: clean (none), stubble, a moustache, a beard; a recipe names one or none', () => {
    expect(DEGREES).toEqual(['stubble', 'moustache', 'beard']);
    expect(partsOf('marks')).not.toContain('stubble');
    for (const build of BUILDS) {
      // Clean is no fault; each degree is its own picture, and no two are alike.
      expect(wrong(grown(build, undefined)), build).toEqual([]);
      const pictures = [undefined, ...DEGREES].map((d) => print(facePixels(face(grown(build, d)), 0, true)));
      expect(new Set(pictures).size, build).toBe(4);
    }
    // Bram keeps his stubble, as his facial hair: it is drawn on his jaw as it was, with bristle in it.
    expect(THREE.bram.parts['facial hair']).toBe('stubble');
    expect(grownAt(THREE.bram).length).toBeGreaterThan(110);
  });

  it('each degree goes on every head: with every mouth that fits, under every hair and headgear and none, with every dress under every hair, a whole face in every state the rule allows', { timeout: 60000 }, () => {
    let looked = 0;
    for (const build of BUILDS) {
      for (const degree of DEGREES) {
        expect(fitOf('facial hair', degree, build), `${degree} on ${build}`).toBe(true);
        // Every mouth under it; every hair and none under every headgear and none; every dress under every hair and
        // none (a braid or loose hair hangs over a beard and over what is worn). Not every mouth with every hair: no
        // hair reaches a mouth.
        const looks = [
          ...mouthsOn(build).map((mouth) => grown(build, degree, { mouth })),
          ...ON_HEAD.map((on) => grown(build, degree, on)),
          ...partsOf('dress').flatMap((dress) => [undefined, ...partsOf('hair')].map((hair) => grown(build, degree, { dress, ...(hair ? { hair } : {}) }))),
        ];
        for (const look of looks) {
          expect(wrong(look), `${degree} on ${build}: ${JSON.stringify(look.parts)}`).toEqual([]);
          looked++;
        }
      }
    }
    // (Three degrees on each head; four mouths on each but the fine head, which has two; 27 tops; 3 dresses under 9.)
    expect(looked).toBe(4 * 3 * (4 + 33 + 33) + 3 * (2 + 33 + 33));
  });

  it("stubble and a moustache lie on the face and leave its outline; a beard fills out the chin and hangs below it, to the picture's foot on the lean and heavy heads", () => {
    for (const build of BUILDS) {
      const clean = opaque(facePixels(face(grown(build, undefined)), 0, true));
      for (const degree of ['stubble', 'moustache']) expect(opaque(facePixels(face(grown(build, degree)), 0, true)), `${degree} on ${build}`).toEqual(clean);
      // A beard: nothing of the head is lost, and it is wider than the bare chin by a pixel or two a side.
      const head = headOf(FACES, grown(build, 'beard'));
      const bare = headOf(FACES, grown(build, undefined));
      expect(clean.every((a, i) => !a || head.made[i]! > NOTHING), build).toBe(true);
      const hairIn = (y: number) => Array.from({ length: W }, (_, x) => y * W + x).filter((i) => head.made[i]! > LINE && inkAt(head, i).ramp === 'hair');
      const skinIn = (y: number) => Array.from({ length: W }, (_, x) => y * W + x).filter((i) => bare.made[i]! > LINE && bare.inks[bare.made[i]!]!.form === 'head');
      // The last row of the bare chin: the beard is there, wider than it, and goes on below.
      const chin = Math.max(...Array.from({ length: H }, (_, y) => y).filter((y) => skinIn(y).length));
      expect(hairIn(chin).length, build).toBeGreaterThan(skinIn(chin).length);
      expect(hairIn(chin).length, build).toBeLessThanOrEqual(skinIn(chin).length + 6);
      const foot = Math.max(...Array.from({ length: H }, (_, y) => y).filter((y) => hairIn(y).length));
      expect(foot - chin, build).toBeGreaterThanOrEqual(3);
      expect(foot, build).toBe(build === 'fine' ? H - 3 : H - 1);
      // It stops under the cheekbone: two rows over the nostrils there is none of it but a pixel at each edge.
      const nose = buildOf(build).slots!.nose![1];
      expect(Array.from({ length: nose - 2 }, (_, y) => hairIn(y).length).reduce((n, v) => n + v, 0), build).toBeLessThanOrEqual(2);
    }
  });

  it("a moustache and a beard are the person's hair: painted from the hair's ramp in its steps, every hair colour a different beard on every skin", () => {
    for (const build of BUILDS) {
      for (const degree of HAIRY) {
        const head = headOf(FACES, grown(build, degree));
        // (Where a beard stands past the chin the line moves out with it: the line is no pixel of the beard.)
        const at = grownAt(grown(build, degree)).filter((i) => head.made[i]! > LINE);
        expect(at.length, `${degree} on ${build}`).toBeGreaterThan(degree === 'beard' ? 90 : 12);
        // Every pixel of it is a step of the hair, but the lips' place a beard leaves bare (skin).
        const steps = new Set(at.map((i) => `${inkAt(head, i).ramp} ${inkAt(head, i).step}`));
        expect([...steps].filter((step) => step !== 'skin 4').sort(), `${degree} on ${build}`).toEqual(degree === 'beard' ? ['hair D', 'hair H', 'hair h', 'hair j'] : ['hair H', 'hair h', 'hair j']);
        expect(steps.has('skin 4') && degree !== 'beard', `${degree} on ${build}`).toBe(false);
        // Painted in steps, the form in the paint: no step is most of it.
        const hair = at.filter((i) => inkAt(head, i).ramp === 'hair');
        for (const step of ['j', 'h', 'H']) expect(hair.filter((i) => inkAt(head, i).step === step).length / hair.length, `${degree} on ${build}, ${step}`).toBeLessThan(0.6);
        for (const skin of Object.keys(FACES.ramps.skin!)) {
          const seen = new Set(Object.keys(FACES.ramps.hair!).map((hair) => print(facePixels(face(grown(build, degree, {}, { skin, hair })), 0, true))));
          expect(seen.size, `${degree} on ${build}, ${skin}`).toBe(6);
        }
      }
      // In the colour itself: a beard's pixels are that hair's own colours, whatever the skin.
      for (const skin of ['pale', 'dark']) {
        for (const [hair, ramp] of Object.entries(FACES.ramps.hair!)) {
          const look = grown(build, 'beard', {}, { skin, hair });
          const [head, rgba] = [headOf(FACES, look), facePixels(face(look), 0, true)];
          // (A step of it, not always the step drawn: the mouth's creases are taken as the hair's deepest.)
          for (const i of grownAt(look).filter((k) => inkAt(head, k).ramp === 'hair')) {
            const [r, g, b] = colourAt(rgba, i % W, Math.floor(i / W));
            expect(Object.values(ramp).some((step) => Math.abs(step[0]! - r!) + Math.abs(step[1]! - g!) + Math.abs(step[2]! - b!) <= 1.5), `${hair} on ${skin}`).toBe(true);
          }
        }
      }
    }
  });

  it("stubble is a shadow on the skin that reads on every skin in every hair colour, and leans to the hair's colour", () => {
    for (const build of BUILDS) {
      for (const skin of Object.keys(FACES.ramps.skin!)) {
        const tones: Record<string, number[]> = {};
        for (const hair of Object.keys(FACES.ramps.hair!)) {
          const look = grown(build, 'stubble', {}, { skin, hair });
          const [on, off] = [facePixels(face(look), 0, true), facePixels(face({ ...look, parts: shaven(look.parts) }), 0, true)];
          const at = grownAt(look);
          expect(at.length, `${build} ${skin} ${hair}`).toBeGreaterThan(50);
          // How far it stands off the shaven jaw, a pixel with another, against that jaw's own lightness (the least
          // here is 0.32; the old tint alone stood 0.15 off a dark skin).
          const off3 = (i: number) => Math.hypot(...[0, 1, 2].map((c) => on[i * 4 + c]! - off[i * 4 + c]!)) / lightOf([...off.slice(i * 4, i * 4 + 3)]);
          expect(at.reduce((n, i) => n + off3(i), 0) / at.length, `${build} ${skin} ${hair}`).toBeGreaterThan(0.28);
          tones[hair] = [0, 1, 2].map((c) => at.reduce((n, i) => n + on[i * 4 + c]!, 0) / at.length);
        }
        // With the hair: black the darkest stubble, fair lighter than brown, red the reddest, grey the least red.
        const lit = (hair: string) => lightOf(tones[hair]!);
        expect(lit('black'), `${build} ${skin}`).toBeLessThan(lit('brown') - 4);
        expect(lit('brown'), `${build} ${skin}`).toBeLessThan(lit('fair') - 4);
        const red = (hair: string) => tones[hair]![0]! / tones[hair]![2]!;
        expect(red('red'), `${build} ${skin}`).toBe(Math.max(...Object.keys(tones).map(red)));
        expect(red('grey'), `${build} ${skin}`).toBeLessThan(red('brown'));
      }
    }
    // It is painted from the skin it is on: every ink of it is a step of the person's skin, taken toward their hair.
    for (const c of 'uUPI') expect([FACES.inks[c]!.ramp, FACES.inks[c]!.toward?.ramp], c).toEqual(['skin', 'hair']);
  });

  it('the mouth reads through or under it: three moods, a fight, speaking, and bared teeth, with every mouth on every head', () => {
    const teeth = [FACES.inks.t!.rgb!, FACES.inks.T!.rgb!].map((c) => c.join());
    let id = 5000;
    for (const build of BUILDS) {
      for (const degree of DEGREES) {
        for (const mouth of mouthsOn(build)) {
          const look = grown(build, degree, { mouth });
          const what = `${degree} with ${mouth} on ${build}`;
          const shown = (st: Partial<Face>) => facePixels(face(look, st), 0, true);
          const [plain, well, sour, fight, speak] = [{}, { mood: 'well' }, { mood: 'sour' }, { fight: true }, { speaks: true }].map((st) => shown(st as Partial<Face>));
          for (const [p, q, pair] of [[well, plain, 'well and plain'], [plain, sour, 'plain and sour'], [well, sour, 'well and sour']] as const) expect(mouthChanged(look, p!, q!), `${what}: ${pair}`).toBeGreaterThanOrEqual(6);
          expect(mouthChanged(look, fight!, plain!), `${what}: a fight`).toBeGreaterThanOrEqual(4);
          expect(mouthChanged(look, speak!, plain!), `${what}: speaking`).toBeGreaterThanOrEqual(8);
          // Struck: the teeth are bared, a dozen pixels of them or more.
          const f = face(look, { id: id++ });
          facePixels(f, 1000, false);
          const struck = facePixels({ ...f, struck: 1 }, 1016, false);
          const bared = opaque(struck).filter((_, k) => teeth.includes([...struck.slice(k * 4, k * 4 + 3)].join())).length;
          expect(bared, `${what}: the flinch`).toBeGreaterThanOrEqual(12);
          // The lips at rest: both show (the upper lip under a moustache, in the place a beard leaves it). The
          // bowed mouth is four pixels of lip over four, in its own inks, the lower lip lit in its middle (`X`).
          const head = headOf(FACES, look);
          const lips = head.shows.mouth!.plain!;
          const own = FACES.parts.mouth![mouth]!.inks ?? {};
          const [upper, lower] = [['L'], ['l', 'X']].map((cs) => lips.ink.filter((v) => cs.some((c) => head.inks[v] === (own[c] ?? FACES.inks[c]))).length);
          expect(upper, `${what}: the upper lip`).toBeGreaterThanOrEqual(mouth === 'bowed' ? 4 : 6);
          expect(lower, `${what}: the lower lip`).toBeGreaterThanOrEqual(4);
        }
      }
    }
  });

  it("a moustache keeps its place while the mouth works under it: nothing the mouth shows, speaking, set, or struck, changes its rows; a smile lifts its ends, a frown is cut into a beard", () => {
    for (const build of BUILDS) {
      for (const degree of HAIRY) {
        for (const mouth of mouthsOn(build)) {
          const look = grown(build, degree, { mouth });
          const head = headOf(FACES, look);
          const y = head.slots.mouth![1];
          // The rows of the moustache: from the nostrils' row to the row over the upper lip.
          const rows = (top: Uint8Array) => [...top.slice((y - 1) * W, (y + 1) * W)].filter((v, k) => head.inks[head.made[(y - 1) * W + k]!]!.ramp === 'hair' || head.inks[v]!.ramp === 'hair').join();
          const shown = (name: string) => {
            const top = head.made.slice();
            for (const kind of ['mouth', 'facial hair']) head.shows[kind]?.[name]?.at.forEach((i, k) => (top[i] = head.shows[kind]![name]!.ink[k]!));
            return top;
          };
          for (const name of ['plain', 'sour', 'fight', 'speak', 'half', 'flinch', 'slack']) expect(rows(shown(name)), `${degree} with ${mouth} on ${build}: ${name}`).toBe(rows(head.made));
          expect(rows(shown('well')), `${degree} with ${mouth} on ${build}: well`).not.toBe(rows(head.made));
          expect(Object.keys(head.shows['facial hair'] ?? {}).sort(), degree).toEqual(degree === 'beard' ? ['sour', 'well'] : ['well']);
        }
      }
    }
  });

  it('it lives with the rest of the face: blood runs over a beard, the linen and a sore eye show as they do, pallor and death take it too', () => {
    for (const build of BUILDS) {
      const look = grown(build, 'beard');
      const at = new Set(grownAt(look));
      const shown = (st: Partial<Face>) => facePixels(face(look, st), 0, true);
      const rest = shown({});
      const differs = (p: Uint8ClampedArray, i: number) => [0, 1, 2].some((c) => p[i * 4 + c] !== rest[i * 4 + c]);
      // A grave wound: blood on the beard itself.
      const blood = FACES.inks.r!.rgb!.map((v) => Math.round(v)).join();
      const grave = shown({ ...hurtAt(3), pain: 0 });
      expect([...at].filter((i) => [...grave.slice(i * 4, i * 4 + 3)].join() === blood).length, build).toBeGreaterThanOrEqual(1);
      // Bound, hurt, pale: each its own picture, and the beard keeps its colour when the skin goes pale.
      const pictures = [hurtAt(1), hurtAt(2), hurtAt(3), hurtAt(1, true), hurtAt(3, true), { cold: true }, { dead: true }].map((st) => shown(st as Partial<Face>));
      expect(new Set([rest, ...pictures].map(print)).size, build).toBe(8);
      const pale = shown({ pain: 3 });
      const hair = [...at].filter((i) => inkAt(headOf(FACES, look), i).ramp === 'hair' && !differs(grave, i));
      expect(hair.length, build).toBeGreaterThan(80);
      expect(hair.filter((i) => differs(pale, i)).length, build).toBe(0);
      // Dead, it is grey with the rest.
      const dead = shown({ dead: true });
      const spread = (p: Uint8ClampedArray, i: number) => Math.max(...p.slice(i * 4, i * 4 + 3)) - Math.min(...p.slice(i * 4, i * 4 + 3));
      for (const i of hair.slice(0, 20)) expect(spread(dead, i + STRIP_LOOK.sunk * W) <= spread(rest, i), build).toBe(true);
    }
  });

  it('lies in front of the face: over the marks and what is worn, under the hair that falls over it; stubble lies under a mark', () => {
    for (const build of BUILDS) {
      // Under the hair in front: every pixel of loose hair and of braids is as it is on a clean face.
      for (const hair of partsOf('hair')) {
        for (const degree of DEGREES) {
          const [on, off] = [headOf(FACES, grown(build, degree, { hair })), headOf(FACES, grown(build, undefined, { hair }))];
          // (The hair in front: what hangs behind the head is behind a beard too.)
          const locks = Array.from(off.made, (v, i) => (v > LINE && off.inks[v]!.ramp === 'hair' && off.inks[v]!.form === 'head' ? i : -1)).filter((i) => i >= 0);
          // (The least: what is left of receding hair on the fine head, 44 pixels.)
          expect(locks.length, `${hair} on ${build}`).toBeGreaterThan(40);
          for (const i of locks) expect(on.inks[on.made[i]!], `${degree} under ${hair} on ${build}, (${i % W}, ${Math.floor(i / W)})`).toBe(off.inks[off.made[i]!]);
        }
      }
      // Over what is worn: where a beard reaches a collar or the mail, the beard shows.
      for (const dress of partsOf('dress')) {
        const [on, off] = [headOf(FACES, grown(build, 'beard', { dress })), headOf(FACES, grown(build, undefined, { dress }))];
        const worn = Array.from(off.made, (v, i) => (v > LINE && off.inks[v]!.form === 'worn' ? i : -1)).filter((i) => i >= 0);
        const covered = worn.filter((i) => on.inks[on.made[i]!]!.ramp === 'hair');
        if (build !== 'fine') expect(covered.length, `${dress} on ${build}`).toBeGreaterThan(4);
        expect(worn.length - covered.length, `${dress} on ${build}`).toBeGreaterThan(50);
      }
      // A mark under stubble shows whole; under a beard, what the beard covers is covered.
      for (const mark of partsOf('marks')) {
        const parts: Recipe['parts'] = mark === 'mole' ? { mouth: 'small' } : {};
        const marked = (degree?: string) => headOf(FACES, { ...grown(build, degree, parts), marks: [mark] });
        const own = (head: ReturnType<typeof headOf>) => Array.from(head.made, (v, i) => (v > LINE && Object.values(FACES.parts.marks![mark]!.inks ?? {}).concat([...'zZVM'].map((c) => FACES.inks[c]!)).includes(head.inks[v]!) ? i : -1)).filter((i) => i >= 0);
        expect(own(marked('stubble')), `${mark} under stubble on ${build}`).toEqual(own(marked()));
        expect(own(marked('beard')).length, `${mark} under a beard on ${build}`).toBeLessThanOrEqual(own(marked()).length);
      }
    }
  });

  it('has a body of its own for a light from the side: a beard and a moustache stand off the skin, and not level', () => {
    for (const build of BUILDS) {
      for (const degree of HAIRY) {
        const look = grown(build, degree);
        const [on, off] = [faceRelief(face(look)).height, faceRelief(face({ ...look, parts: shaven(look.parts) })).height];
        const head = headOf(FACES, look);
        // Where it lies on the face (a beard below the chin has no skin to stand off).
        const at = grownAt(look).filter((i) => inkAt(head, i).ramp === 'hair' && off[i]! > 3);
        const rise = at.map((i) => on[i]! - off[i]!);
        const mean = rise.reduce((n, v) => n + v, 0) / rise.length;
        expect(mean, `${degree} on ${build}`).toBeGreaterThan(0.4);
        // (Under a pixel and a half: the most is the lean head's beard, which also rounds the chin out.)
        expect(mean, `${degree} on ${build}`).toBeLessThan(1.5);
        expect(Math.max(...rise) - Math.min(...rise), `${degree} on ${build}`).toBeGreaterThan(0.15);
      }
      // Stubble is paint: the jaw's shape is the shaven jaw's.
      const [on, off] = [faceRelief(face(grown(build, 'stubble'))).height, faceRelief(face(grown(build, undefined))).height];
      expect([...on], build).toEqual([...off]);
    }
  });
});

describe('age, as marks', () => {
  const AGE = ['sunken cheeks', 'age lines'];
  const SETS = [[AGE[0]!], [AGE[1]!], AGE];
  /** `build`'s bare head, clean-shaven, no hair or headgear, with `marks` alone, and `more` over its own parts and colours. */
  const aged = (build: string, marks: string[], more: Recipe['parts'] = {}, colours: Recipe['colours'] = {}): Recipe =>
    baldOf(build, { marks, parts: shaven({ ...hairless(ownOf(build).parts), ...more }, more['facial hair']), colours: { ...ownOf(build).colours, ...colours } });
  const shown = (look: Recipe, st: Partial<Face> = {}) => facePixels(face(look, st), 0, true);
  const differ = (p: Uint8ClampedArray, q: Uint8ClampedArray) => opaque(p).flatMap((_, i) => ([0, 1, 2, 3].some((c) => p[i * 4 + c] !== q[i * 4 + c]) ? [i] : []));
  const stepAt = (head: ReturnType<typeof headOf>, i: number) => Number(head.inks[head.made[i]!]!.step);

  it('sunken cheeks and age lines are marks, laid before the others; each goes on every head, alone and together, a whole face in every state with every mouth, and each its own picture', () => {
    expect(partsOf('marks').slice(0, 2)).toEqual(AGE);
    for (const build of BUILDS) {
      for (const mark of AGE) expect(fitOf('marks', mark, build), `${mark} on ${build}`).toBe(true);
      for (const mouth of partsOf('mouth').filter((m) => fitOf('mouth', m, build))) {
        for (const marks of SETS) expect(wrong(aged(build, marks, { mouth })), `${marks} on ${build}, ${mouth}`).toEqual([]);
        expect(new Set([[], ...SETS].map((marks) => print(shown(aged(build, marks, { mouth }))))).size, `${build}, ${mouth}`).toBe(4);
      }
    }
  });

  it('neither moves the outline, wherever the measures put the brows, the eyes, and the mouth', () => {
    for (const build of BUILDS) {
      const bare = opaque(shown(aged(build, [])));
      for (const [name, { range }] of Object.entries(buildOf(build).measures!)) {
        for (const v of span(range)) expect(opaque(shown({ ...aged(build, AGE), measures: { [name]: v } })), `${build}, ${name} ${v}`).toEqual(bare);
      }
    }
  });

  it('each is painted from the skin, a step or two of its own shade deeper than the skin it lies on, and reads on every skin', () => {
    for (const build of BUILDS) {
      const bare = headOf(FACES, aged(build, []));
      for (const mark of AGE) {
        const head = headOf(FACES, aged(build, [mark]));
        const at = Array.from(head.made, (v, i) => (head.inks[v] !== bare.inks[bare.made[i]!] ? i : -1)).filter((i) => i >= 0);
        expect(at.length, `${mark} on ${build}`).toBeGreaterThanOrEqual(mark === 'age lines' ? 24 : 16);
        for (const i of at) {
          const [ink, under] = [head.inks[head.made[i]!]!, bare.inks[bare.made[i]!]!];
          expect([ink.ramp, ink.tint, under.ramp], `${mark} on ${build}, (${i % W}, ${Math.floor(i / W)})`).toEqual(['skin', undefined, 'skin']);
          expect([1, 2], `${mark} on ${build}, (${i % W}, ${Math.floor(i / W)})`).toContain(stepAt(head, i) - stepAt(bare, i));
        }
        // On every skin it shows (under the brows and the eyes a pixel or two of it may not), each pixel of it darker than the skin was.
        for (const skin of Object.keys(FACES.ramps.skin!)) {
          const [on, off] = [shown(aged(build, [mark], {}, { skin })), shown(aged(build, [], {}, { skin }))];
          const seen = differ(on, off);
          expect(seen.length, `${mark} on ${build}, ${skin}`).toBeGreaterThanOrEqual(at.length - 2);
          for (const i of seen) expect(lightOf(colourAt(on, i % W, Math.floor(i / W))), `${mark} on ${build}, ${skin}`).toBeLessThan(lightOf(colourAt(off, i % W, Math.floor(i / W))));
        }
      }
    }
  });

  it('each is in the relief: a line a fine crease set into the skin, a sunken cheek a hollow each side under the cheekbone', () => {
    for (const build of BUILDS) {
      const off = faceRelief(face(aged(build, []))).height;
      // A line: its own pixels and no other, each set in by the crease's depth.
      const lined = faceRelief(face(aged(build, ['age lines']))).height;
      const creased = [...lined].flatMap((v, i) => (v !== off[i] ? [i] : []));
      expect(creased.length, build).toBeGreaterThanOrEqual(22);
      for (const i of creased) expect(off[i]! - lined[i]!, build).toBeCloseTo(-FACES.inks['%']!.proud!, 4);
      // A hollow: nothing stands higher for it; each side of the face it sinks by most of a pixel at its deepest, eased at its edge.
      const sunk = faceRelief(face(aged(build, ['sunken cheeks']))).height;
      const fall = [...sunk].map((v, i) => off[i]! - v);
      expect(Math.min(...fall), build).toBeGreaterThanOrEqual(0);
      for (const side of [0, 1]) {
        const here = fall.filter((_, i) => (i % W < W / 2 ? 0 : 1) === side);
        expect(Math.max(...here), `${build}, side ${side}`).toBeGreaterThan(0.6);
        expect(Math.max(...here), `${build}, side ${side}`).toBeLessThan(2);
        expect(here.filter((v) => v > 0.05).length, `${build}, side ${side}`).toBeGreaterThanOrEqual(12);
        expect(new Set(here.filter((v) => v > 0.05).map((v) => Math.round(v * 100))).size, `${build}, side ${side}`).toBeGreaterThan(3);
      }
      // Above the eyes nothing of the hollow.
      expect(fall.slice(0, eyesIn(face(aged(build, []))).y * W).every((v) => v === 0), build).toBe(true);
    }
  });

  it('they live with the face: what the mouth shows lies over a line, the skin of both goes pale with a grave wound, and under facial hair or headgear what is covered is covered and the rest shows', () => {
    for (const build of BUILDS) {
      const [old, young] = [aged(build, AGE), aged(build, [])];
      // Every pixel a mood, a fight, or speaking changes about the mouth is the same on the lined face.
      const from = eyesIn(face(young)).y + 5;
      for (const st of [{ mood: 'well' }, { mood: 'sour' }, { fight: true }, { speaks: true }] as Partial<Face>[]) {
        const [p, q] = [shown(old, st), shown(young, st)];
        const moved = differ(q, shown(young)).filter((i) => Math.floor(i / W) >= from);
        expect(moved.length, `${build}, ${JSON.stringify(st)}`).toBeGreaterThan(3);
        for (const i of moved) expect(colourAt(p, i % W, Math.floor(i / W)), `${build}, ${JSON.stringify(st)}`).toEqual(colourAt(q, i % W, Math.floor(i / W)));
      }
      // Pale: every pixel of the marks pales with the skin round it.
      const at = differ(shown(old), shown(young));
      const pale = shown(old, { pain: 3 });
      for (const i of at) expect(colourAt(pale, i % W, Math.floor(i / W)), build).not.toEqual(colourAt(shown(old), i % W, Math.floor(i / W)));
      // Under a beard or a moustache no pixel of the hair is changed; under each degree, a cap, and a band, each mark still shows somewhere.
      for (const degree of partsOf('facial hair')) {
        const [on, off] = [aged(build, AGE, { 'facial hair': degree }), aged(build, [], { 'facial hair': degree })];
        const head = headOf(FACES, on);
        for (const i of differ(shown(on), shown(off))) if (degree !== 'stubble') expect(head.inks[head.made[i]!]!.ramp, `${degree} on ${build}`).toBe('skin');
        for (const mark of AGE) expect(differ(shown(aged(build, [mark], { 'facial hair': degree })), shown(off)).length, `${mark} under ${degree} on ${build}`).toBeGreaterThan(5);
      }
      for (const headgear of partsOf('headgear')) {
        for (const mark of AGE) expect(differ(shown(aged(build, [mark], { headgear })), shown(aged(build, [], { headgear }))).length, `${mark} under ${headgear} on ${build}`).toBeGreaterThan(5);
      }
    }
  });

  it('the pick puts each on about one person in five, like any mark, and apart from the hair: lined and grey, lined and not, grey and not lined all come up', () => {
    for (const mark of AGE) {
      const n = PEOPLE.filter(({ look }) => look.marks.includes(mark)).length;
      expect(n, mark).toBeGreaterThan(35);
      expect(n, mark).toBeLessThan(90);
    }
    const lined = (look: Recipe) => look.marks.includes('age lines');
    const grey = (look: Recipe) => look.colours.hair === 'grey';
    for (const [a, b] of [[true, true], [true, false], [false, true]]) expect(PEOPLE.filter(({ look }) => lined(look) === a && grey(look) === b).length, `${a} ${b}`).toBeGreaterThan(3);
  });
});

describe('the fit rule', () => {
  it('what fits what: every part on every build, pinned', () => {
    const fit = Object.fromEntries(KINDS.slice(1).flatMap(({ kind, parts }) => parts.map((p) => [`${kind} ${p}`, BUILDS.filter((b) => fitOf(kind, p, b)).join(' ')])));
    const all = 'lean heavy fine oval square';
    expect(fit).toEqual({
      // Every head has a place for ears; the bitten pair is kept to the head it was drawn on.
      'ears bitten': 'heavy square',
      'ears plain': all,
      // Any nose on any head: the head's own bridge shows above a shorter one.
      'nose broken': all,
      'nose flat': all,
      'nose straight': all,
      'nose button': all,
      // A mark lies on the skin of any head.
      // The marks of age, drawn for each jaw.
      'marks sunken cheeks': all,
      'marks age lines': all,
      'marks scar': all,
      'marks wart': all,
      'marks burn': all,
      'marks mole': all,
      // Dress, hair, and headgear lie in layers behind and in front of a whole head: each goes on every head.
      'dress quilted': all,
      'dress mail': all,
      'dress open': all,
      // Facial hair is drawn for each jaw: each degree goes on every head.
      'facial hair stubble': all,
      'facial hair moustache': all,
      'facial hair beard': all,
      'hair scraped': all,
      'hair loose': all,
      'hair cropped': all,
      'hair receding': all,
      'hair bowl': all,
      'hair curly': all,
      'hair knot': all,
      'hair braid': all,
      'hair coronet': all,
      'hair waves': all,
      'headgear cap': all,
      'headgear band': all,
      // Brows and eyes sit the same on every head.
      'brows level': all,
      'brows thick': all,
      'brows slight': all,
      'brows arched': all,
      'eyes common': all,
      'eyes lashed': all,
      // A wide mouth runs off a small chin.
      'mouth thin': 'lean heavy oval square',
      'mouth full': 'lean heavy oval square',
      'mouth small': all,
      'mouth bowed': all,
      // The soft cast is drawn for each head, and there is one for every head.
      'cast soft': all,
    });
  });

  it('the seams, pinned: what each build names, what each part fits, what never goes together, and what a part keeps a measure within', () => {
    expect(Object.fromEntries(BUILDS.map((b) => [b, buildOf(b).seams]))).toEqual({
      // (The lean head's jaw was named `square` until the seventh round: not the square head, whose jaw is `cornered`.)
      lean: { crown: 'round', jaw: 'long' },
      heavy: { crown: 'broad', jaw: 'wide' },
      fine: { crown: 'narrow', jaw: 'slight' },
      oval: { crown: 'medium', jaw: 'rounded' },
      // (The square head is on the heavy head's skull: one crown.)
      square: { crown: 'broad', jaw: 'cornered' },
    });
    const named = (field: 'fitsSeams' | 'notWith' | 'within') => Object.fromEntries(KINDS.slice(1).flatMap(({ kind, parts }) => parts.flatMap((p) => (FACES.parts[kind]![p]![field] ? [[`${kind} ${p}`, FACES.parts[kind]![p]![field]]] : []))));
    const sorted = (o: Record<string, Record<string, readonly string[]>>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([seam, values]) => [seam, [...values].sort()]))]));
    expect(sorted(named('fitsSeams') as Record<string, Record<string, string[]>>)).toEqual({
      ...Object.fromEntries(partsOf('hair').map((id) => [`hair ${id}`, { crown: ['broad', 'medium', 'narrow', 'round'] }])),
      'headgear cap': { crown: ['broad', 'medium', 'narrow', 'round'] },
      'headgear band': { crown: ['broad', 'medium', 'narrow', 'round'] },
      'dress quilted': { jaw: ['cornered', 'long', 'rounded', 'slight', 'wide'] },
      'dress mail': { jaw: ['cornered', 'long', 'rounded', 'slight', 'wide'] },
      'dress open': { jaw: ['cornered', 'long', 'rounded', 'slight', 'wide'] },
      'facial hair stubble': { jaw: ['cornered', 'long', 'rounded', 'slight', 'wide'] },
      'facial hair moustache': { jaw: ['cornered', 'long', 'rounded', 'slight', 'wide'] },
      'facial hair beard': { jaw: ['cornered', 'long', 'rounded', 'slight', 'wide'] },
      'cast soft': { jaw: ['cornered', 'long', 'rounded', 'slight', 'wide'] },
    });
    // The wart and the scar, on one cheek; the mole and a wide mouth, whose corner covers it when it turns down, or
    // a beard or a moustache, which hides it or hangs beside it.
    // (Stubble goes with every mouth now: a cheek lifted in a smile is lit stubble, not bare skin.)
    // Age lines and the mole, which sits where the line by the mouth ends.
    expect(named('notWith')).toEqual({
      'marks age lines': { marks: ['mole'] },
      'marks wart': { marks: ['scar'] },
      'marks mole': { mouth: ['thin', 'full'], 'facial hair': ['moustache', 'beard'] },
    });
    // The cap's rim lies a row over where the brows rest: under it they go no higher. A moustache, alone or a
    // beard's, sits on the row over the upper lip: under it the mouth goes no higher.
    // The soft cast takes the jaw in under the mouth: with it the mouth goes no lower (a wide mouth's corners would
    // turn down past the jaw).
    expect(named('within')).toEqual({ 'cast soft': { 'mouth high': [0, 1] }, 'headgear cap': { 'eyes high': [-1, 0] }, 'facial hair moustache': { 'mouth high': [0, 1] }, 'facial hair beard': { 'mouth high': [0, 1] } });
    // Every part of a kind that fits by seam names only seams and values some build has.
    for (const fitsSeams of Object.values(named('fitsSeams')) as Record<string, string[]>[]) {
      for (const [seam, values] of Object.entries(fitsSeams)) for (const v of values) expect(BUILDS.map((b) => buildOf(b).seams![seam]), `${seam} ${v}`).toContain(v);
    }
  });

  it('says what it refuses, in words', () => {
    expect(refused(FACES, tryOn('fine', 'mouth', 'full'))).toEqual(["mouth full doesn't fit fine: full fits lean or heavy or oval or square", "marks mole doesn't go with mouth full"]);
    expect(refused(FACES, tryOn('lean', 'ears', 'bitten'))).toEqual(["ears bitten doesn't fit lean: bitten fits heavy or square"]);
    // What never goes together: Aldith's scar and the wart; the mole and a wide mouth. Stubble and any mouth do.
    expect(refused(FACES, tryOn('heavy', 'mouth', 'thin'))).toEqual([]);
    expect(refused(FACES, tryOn('lean', 'marks', 'wart'))).toEqual(["marks scar doesn't go with marks wart"]);
    expect(refused(FACES, tryOn('heavy', 'marks', 'mole'))).toEqual(["marks mole doesn't go with mouth full"]);
    // The old stubble mark is gone: a recipe that still names it is told so (a fault, not a refusal).
    expect([refused(FACES, bareOf('heavy', { marks: ['stubble'] })), faultsOf(bareOf('heavy', { marks: ['stubble'] }))]).toEqual([[], ['no such marks: stubble']]);
    // A measure past what the build allows, or past what the cap keeps it within.
    expect(refused(FACES, { ...THREE.aldith, measures: { 'mouth high': 1 } })).toEqual(["mouth high: 1 is outside lean's -1 to 0"]);
    expect(refused(FACES, { ...THREE.bram, measures: { 'eyes high': 1, 'eyes apart': 1 } })).toEqual(["eyes apart: 1 is outside heavy's -1 to 0", "eyes high: 1 is outside headgear cap's -1 to 0"]);
    expect(refused(FACES, { ...tryOn('lean', 'headgear', 'cap'), measures: { 'eyes high': 1 } })).toEqual(["eyes high: 1 is outside headgear cap's -1 to 0"]);
    expect(refused(FACES, { ...THREE.bram, parts: hairless(THREE.bram.parts), measures: { 'eyes high': 1 } })).toEqual([]);
    // The mouth a row up under a moustache or a beard; stubble keeps nothing in.
    expect(refused(FACES, { ...tryOn('lean', 'facial hair', 'moustache'), measures: { 'mouth high': -1 } })).toEqual(["mouth high: -1 is outside facial hair moustache's 0 to 1"]);
    expect(refused(FACES, { ...tryOn('heavy', 'facial hair', 'beard'), measures: { 'mouth high': -1 } })).toEqual(["mouth high: -1 is outside facial hair beard's 0 to 1"]);
    expect(refused(FACES, { ...THREE.bram, measures: { 'mouth high': -1 } })).toEqual([]);
    // Hair, headgear, and dress on another head: nothing is refused any more.
    for (const build of BUILDS) for (const kind of ['hair', 'headgear', 'dress']) for (const part of partsOf(kind)) expect(refused(FACES, bareOf(build, { parts: { ...ownOf(build).parts, [kind]: part } })), `${kind} ${part} on ${build}`).toEqual([]);
    for (const who of FILE) expect(refused(FACES, THREE[who]), who).toEqual([]);
  });

  it('what it still refuses sits wrong on that head: how', () => {
    const said = (look: Recipe) => faultsOf(look).join('; ');
    // A wide mouth on the small chin: its corners run off the flesh.
    expect(said(bareOf('fine', { parts: { ...THREE.ivaine.parts, mouth: 'thin' } }))).toMatch(/^mouth: off the flesh when /);
    expect(said(bareOf('fine', { parts: { ...THREE.ivaine.parts, mouth: 'full' } }))).toMatch(/^mouth: off the flesh when /);
    // The cap with the brows a row up: they rise into its rim.
    expect(said({ ...bareOf('lean', { parts: { ...THREE.aldith.parts, headgear: 'cap' } }), measures: { 'eyes high': 1 } })).toMatch(/^brows: off the flesh when well/);
    // The bitten ears on another head draw whole: the rule keeps them off by the part's own word (they are one person's).
    expect(said(tryOn('lean', 'ears', 'bitten'))).toBe('');
  });
});

describe('the measures', () => {
  it('each build names its own, pinned: the range a recipe may set, the range the pick draws from, and the slots each moves', () => {
    const table = Object.fromEntries(BUILDS.map((b) => [b, Object.fromEntries(Object.entries(buildOf(b).measures!).map(([name, m]) => [name, `${m.range.join(' to ')}, picked ${m.pick!.join(' to ')}, moves ${Object.keys(m.moves).join(' ')}`]))]));
    const eyes = 'eye.left eye.right eye.sore';
    expect(table).toEqual({
      lean: { 'eyes apart': `-1 to 1, picked 0 to 1, moves ${eyes}`, 'eyes high': `-1 to 1, picked -1 to 1, moves brows ${eyes}`, 'mouth high': '-1 to 0, picked -1 to 0, moves mouth' },
      // (The heavy head's eyes are set wide already; its brows go a row up now that it has a skull over them.)
      heavy: { 'eyes apart': `-1 to 0, picked -1 to 0, moves ${eyes}`, 'eyes high': `-1 to 1, picked -1 to 1, moves brows ${eyes}`, 'mouth high': '-1 to 1, picked -1 to 1, moves mouth' },
      // (The fine head's eyes go no further apart: a pixel out they reach the edge of so narrow a face.)
      fine: { 'eyes apart': `-1 to 0, picked 0 to 0, moves ${eyes}`, 'eyes high': `-1 to 1, picked -1 to 1, moves brows ${eyes}` },
      // (The oval head's are the lean head's: its eyes sit where the lean head's do, and its mouth is as near its nose.)
      oval: { 'eyes apart': `-1 to 1, picked 0 to 1, moves ${eyes}`, 'eyes high': `-1 to 1, picked -1 to 1, moves brows ${eyes}`, 'mouth high': '-1 to 0, picked -1 to 0, moves mouth' },
      // (The square head's eyes sit closer than the heavy head's, and go a step out to where those are; its mouth has the heavy head's room.)
      square: { 'eyes apart': `-1 to 1, picked 0 to 1, moves ${eyes}`, 'eyes high': `-1 to 1, picked -1 to 1, moves brows ${eyes}`, 'mouth high': '-1 to 1, picked -1 to 1, moves mouth' },
    });
    for (const build of BUILDS) {
      for (const [name, m] of Object.entries(buildOf(build).measures!)) {
        expect(m.range[0] <= 0 && m.range[1] >= 0 && m.pick![0] >= m.range[0] && m.pick![1] <= m.range[1], `${build} ${name}`).toBe(true);
        // The eye a hurt shows on goes with its own eye.
        const sore = (['eye.left', 'eye.right'] as const).find((slot) => String(buildOf(build).slots![slot]) === String(buildOf(build).slots!['eye.sore']))!;
        if (m.moves['eye.sore']) expect(m.moves['eye.sore'], `${build} ${name}`).toEqual(m.moves[sore]);
      }
    }
  });

  it('each at each end of its range, alone and all together: with every nose and mouth the rule allows, and under every hair and headgear or none, a whole face in every state', { timeout: 240000 }, () => {
    let looked = 0;
    for (const build of BUILDS) {
      const measures = Object.entries(buildOf(build).measures!);
      const alone = measures.flatMap(([name, m]) => m.range.filter((v) => v !== 0).map((v) => ({ [name]: v })));
      const together = each(measures.map(([, m]) => [...new Set(m.range)])).map((ends) => Object.fromEntries(measures.map(([name], k) => [name, ends[k]!])));
      const bare = hairless(ownOf(build).parts);
      for (const set of [...alone, ...together]) {
        // A moved mouth meets the nose, and moved brows and eyes meet what is on the head; no hair or headgear
        // reaches a nose or a mouth. So: every nose with every mouth on the head with nothing on it, and every hair
        // and headgear or none on the head's own nose and mouth. (Through the sixth round, every nose and mouth
        // under every top: four times the faces now that there are eight heads of hair, for nothing more found.)
        const looks = [
          ...each([ableOn(build, 'nose'), ableOn(build, 'mouth')]).map(([nose, mouth]) => ({ what: `${nose} ${mouth}`, look: bareOf(build, { parts: { ...bare, nose: nose!, mouth: mouth! }, measures: set }) })),
          ...ON_HEAD.map((on) => ({ what: onHead(on), look: bareOf(build, { parts: { ...bare, ...on }, measures: set }) })),
        ];
        for (const { what, look } of looks) {
          // What a part keeps a measure within, the rule refuses (the cap, with the brows a row up).
          if (refused(FACES, look).length) continue;
          expect(wrong(look), `${build} ${what} ${JSON.stringify(set)}`).toEqual([]);
          looked++;
        }
        // And on the build's own person, marks and all.
        const own = { ...ownOf(build), measures: set };
        if (!refused(FACES, own).length) expect(wrong(own), `${build}'s own ${JSON.stringify(set)}`).toEqual([]);
      }
    }
    expect(looked).toBeGreaterThan(1800);
  });

  it('move the eyes and the mouth by whole pixels and nothing else: the outline, the nose, and the hair stay', () => {
    for (const build of BUILDS) {
      const rest = face(bareOf(build));
      const { y, xs } = eyesIn(rest);
      for (const [name, m] of Object.entries(buildOf(build).measures!)) {
        for (const v of m.range.filter((end) => end !== 0)) {
          const moved = face(bareOf(build, { measures: { [name]: v } }));
          expect(opaque(facePixels(moved, 0, true)), `${build} ${name} ${v}`).toEqual(opaque(facePixels(rest, 0, true)));
          const eyes = eyesIn(moved);
          if (name === 'eyes high') expect([eyes.y, eyes.xs], `${build} ${v}`).toEqual([y - v, xs]);
          else if (name === 'eyes apart') expect([eyes.y, eyes.xs], `${build} ${v}`).toEqual([y, xs.map((x) => (x < W / 2 ? x - v : x + v))]);
          else expect([eyes.y, eyes.xs], `${build} ${name} ${v}`).toEqual([y, xs]);
          // Where each open eye catches the light goes with it.
          expect(catchlights(moved, 0, true, 0).length, `${build} ${name} ${v}`).toBe(2);
        }
      }
    }
  });
});

describe('the colours', () => {
  /** Every step of `colour` that some part is painted in. */
  const stepsOf = (colour: string) => {
    const steps = new Set<string>();
    for (const parts of Object.values(FACES.parts)) {
      for (const part of Object.values(parts)) {
        for (const piece of [...(part.shape ?? []), ...Object.values(part.shows ?? {}).flat()]) {
          for (const c of piece.rows.join('')) {
            const ink = part.inks?.[c] ?? FACES.inks[c];
            if (ink?.ramp === colour) steps.add(ink.step!);
          }
        }
      }
    }
    return [...steps].sort();
  };

  it('the ramps, pinned by name: five skins pale to dark, six hair colours, six eye colours', () => {
    expect(Object.fromEntries(Object.entries(FACES.ramps).map(([colour, ramps]) => [colour, Object.keys(ramps)]))).toEqual({
      skin: ['pale', 'weathered', 'olive', 'brown', 'dark'],
      hair: ['black', 'dark', 'brown', 'red', 'fair', 'grey'],
      eyes: ['grey', 'blue', 'green', 'hazel', 'brown', 'dark'],
    });
    // The three keep theirs.
    expect(FILE.map((who) => Object.values(THREE[who].colours).join(' '))).toEqual(['weathered dark grey', 'weathered brown brown', 'weathered fair green']);
  });

  it('every ramp has every step any part is painted in, a colour a step, each 0 to 255; a new ramp in whole numbers', () => {
    // A skin is its seven steps and nothing else: what lies on skin is painted from them.
    expect(stepsOf('skin')).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(stepsOf('hair')).toEqual(['B', 'D', 'H', 'b', 'h', 'j']);
    expect(stepsOf('eyes')).toEqual(['i']);
    const worked = ['skin weathered', 'hair dark', 'hair fair'];
    for (const [colour, ramps] of Object.entries(FACES.ramps)) {
      for (const [id, ramp] of Object.entries(ramps)) {
        expect(Object.keys(ramp).sort(), `${colour} ${id}`).toEqual(stepsOf(colour));
        for (const [step, c] of Object.entries(ramp)) {
          expect(c.length === 3 && c.every((v) => v >= 0 && v <= 255), `${colour} ${id} ${step}`).toBe(true);
          if (!worked.includes(`${colour} ${id}`)) expect(c.every((v) => Number.isInteger(v)), `${colour} ${id} ${step}`).toBe(true);
        }
      }
      // A skin's seven steps run from light to dark; so do a head of hair's.
      const sum = (c: readonly number[]) => c[0]! + c[1]! + c[2]!;
      for (const [id, ramp] of Object.entries(ramps)) {
        const order = colour === 'skin' ? ['1', '2', '3', '4', '5', '6', '7'] : colour === 'hair' ? ['j', 'h', 'H', 'D'] : [];
        for (let k = 1; k < order.length; k++) expect(sum(ramp[order[k]!]!), `${colour} ${id} ${order[k]}`).toBeLessThan(sum(ramp[order[k - 1]!]!));
      }
    }
    // The skins run from pale to dark, in their order.
    const mid = Object.values(FACES.ramps.skin!).map((ramp) => ramp['3']!.reduce((n, v) => n + v, 0));
    for (let k = 1; k < mid.length; k++) expect(mid[k]!).toBeLessThan(mid[k - 1]!);
  });

  it('every skin, hair, and eye colour on every build, marks and all, is a whole face in every state, and each a different picture', { timeout: 60000 }, () => {
    for (const build of BUILDS) {
      const marks = ['wart', 'burn'];
      // (Under Bram's own cap and Ivaine's own hair, with the plain or the bitten ears each has, stubbled.)
      const parts = { ...ownOf(build).parts, brows: 'thick', 'facial hair': 'stubble' };
      const seen = new Set<string>();
      for (const [colour, ramps] of Object.entries(FACES.ramps)) {
        for (const id of Object.keys(ramps)) {
          const look = bareOf(build, { parts, marks, colours: { ...ownOf(build).colours, [colour]: id } });
          expect(wrong(look), `${colour} ${id} on ${build}`).toEqual([]);
          // In a fight, struck hard: both steps of the brow, the bruised lid, and the marks all show.
          seen.add(facePixels(face(look, { ...hurtAt(2), fight: true }), 0, true).join());
        }
      }
      // The build's own colours come up three times, once a colour.
      expect(seen.size, build).toBe(5 + 6 + 6 - 2);
    }
  });

  /** A skin of the tests' own, unlike any the game has: seven steps of green. */
  const GREEN = Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((step, k) => [step, [70 - k * 6, 200 - k * 22, 90 - k * 8]]));

  it('nothing on a face assumes a skin: no colour that lies on skin is a fixed one, and each is painted from the skin it is on', () => {
    // Every ink of the marks, the lips, the lids, and the bruise of a sore eye is a step of the person's skin.
    const onSkin: [string, string, string][] = [...partsOf('marks').map((m) => ['marks', m, ''] as [string, string, string]), ['mouth', 'thin', 'Ll'], ['mouth', 'full', 'Ll'], ['mouth', 'small', 'Ll'], ['eyes', 'common', 'eE3456']];
    for (const [kind, id, only] of onSkin) {
      const part = FACES.parts[kind]![id]!;
      const chars = new Set([...(part.shape ?? []), ...Object.values(part.shows ?? {}).flat()].flatMap((piece) => [...piece.rows.join('')]).filter((c) => !'._~'.includes(c) && (!only || only.includes(c))));
      expect(chars.size, `${kind} ${id}`).toBeGreaterThan(0);
      for (const c of chars) expect((part.inks?.[c] ?? FACES.inks[c])!.ramp, `${kind} ${id} ${c}`).toBe('skin');
    }
    // So a skin the game never had paints every one of them: on a green skin, nothing a mark, a lip, or a sore eye
    // paints is redder than it is green.
    const set = { ...FACES, ramps: { ...FACES.ramps, skin: { ...FACES.ramps.skin, green: GREEN } } };
    for (const build of BUILDS) {
      const marks = partsOf('marks').filter((m) => m !== 'wart' && !refused(FACES, bareOf(build, { marks: [m] })).length);
      const look = bareOf(build, { marks, colours: { ...ownOf(build).colours, skin: 'green' } });
      const head = headOf(set, look);
      expect(head.faults, build).toEqual([]);
      const skins = head.inks.flatMap((ink, k) => (k > LINE && ink.ramp === 'skin' ? [head.rgb[k]!] : []));
      expect(skins.length, build).toBeGreaterThan(12);
      for (const c of skins) expect(c[1]! > c[0]! && c[1]! > c[2]!, `${build} ${c}`).toBe(true);
    }
  });

  it('on every skin a scar, a burn, a mole, a wart, stubble, the lips, and a bruised eye each stand off the skin the same way', () => {
    const redder = (c: readonly number[]) => c[0]! / c[1]!;
    const bluer = (c: readonly number[]) => c[2]! / c[0]!;
    const stood: Record<string, number[]> = {};
    for (const skin of Object.keys(FACES.ramps.skin!)) {
      // Every mark at once on the heavy head (the rule refuses the wart with the scar; it is drawn all the same).
      const head = headOf(FACES, { ...THREE.bram, marks: [...partsOf('marks')], colours: { ...THREE.bram.colours, skin } });
      const of = (c: string) => head.rgb[head.inks.indexOf(FACES.inks[c]!)]!;
      for (const c of 'zZuUVMLleE') expect(head.inks.includes(FACES.inks[c]!), `${skin} ${c}`).toBe(true);
      const cheek = of('3');
      // A scar (and a burn's shine): lighter than the cheek it crosses, and paler. A burn's raw skin: redder.
      expect(lightOf(of('z')) / lightOf(cheek), skin).toBeGreaterThan(1.08);
      expect(lightOf(of('z')) / lightOf(cheek), skin).toBeLessThan(1.3);
      expect(bluer(of('z')), skin).toBeGreaterThan(bluer(cheek) * 1.1);
      expect(redder(of('Z')), skin).toBeGreaterThan(redder(cheek) * 1.15);
      // A wart and a mole: darker than the cheek, and browner.
      expect(lightOf(of('V')) / lightOf(cheek), skin).toBeLessThan(0.75);
      expect(lightOf(of('M')) / lightOf(cheek), skin).toBeLessThan(0.5);
      // Stubble (Bram's, with his brown hair): darker than the shaven jaw under it (the same step of skin), and cooler.
      for (const [c, step] of [['u', '4'], ['U', '5']] as const) {
        expect(lightOf(of(c)), `${skin} ${c}`).toBeLessThan(lightOf(of(step)) * 0.9);
        expect(bluer(of(c)), `${skin} ${c}`).toBeGreaterThan(bluer(of(step)) * 1.05);
      }
      // The lips: redder than the skin. A bruised lid: bluer than the socket's shade, and no lighter.
      for (const c of 'Ll') expect(redder(of(c)), `${skin} ${c}`).toBeGreaterThan(redder(cheek) * 1.2);
      for (const c of 'eE') {
        expect(bluer(of(c)), `${skin} ${c}`).toBeGreaterThan(bluer(of('5')) * 1.1);
        expect(lightOf(of(c)), `${skin} ${c}`).toBeLessThan(lightOf(of('5')) * 1.02);
      }
      for (const c of 'zZuUVMLleE') (stood[c] ??= []).push(lightOf(of(c)) / lightOf(cheek));
    }
    // And by about as much on every skin: no mark is a light patch on a dark skin or a dark one on a light.
    for (const [c, ratios] of Object.entries(stood)) expect(Math.max(...ratios) / Math.min(...ratios), c).toBeLessThan(1.2);
  });

  it('the pallor of blood lost drains each skin toward its own grey: no skin is repainted as another, and a dark one stays dark', () => {
    const spread = (c: number[]) => Math.max(...c) - Math.min(...c);
    const mids: number[] = [];
    for (const skin of Object.keys(FACES.ramps.skin!)) {
      for (const build of BUILDS) {
        const look = baldOf(build, { colours: { ...ownOf(build).colours, skin } });
        // The middle of the forehead, bare skin in both: unhurt, and with a grave wound bound (pale, no blood on it).
        const [x, y] = [18, 8];
        const [was, is] = [colourAt(facePixels(face(look), 0, true), x, y), colourAt(facePixels(face(look, { pain: 3 }), 0, true), x, y)];
        expect(spread(is), `${skin} ${build}`).toBeLessThan(spread(was) * 0.75);
        expect(lightOf(is) / lightOf(was), `${skin} ${build}`).toBeGreaterThan(0.98);
        expect(lightOf(is) / lightOf(was), `${skin} ${build}`).toBeLessThan(1.12);
        if (build === 'lean') mids.push(lightOf(is));
      }
    }
    // Pale, the skins are still in their order, pale to dark.
    for (let k = 1; k < mids.length; k++) expect(mids[k]!).toBeLessThan(mids[k - 1]! - 10);
  });
});

describe('a person from a seed', () => {
  it('the same seed gives the same recipe, plain data that gives the same face through JSON and back', () => {
    for (const { seed, look } of PEOPLE.slice(0, 60)) {
      expect(personFrom(seed), seed).toEqual(look);
      const again = JSON.parse(JSON.stringify(look)) as Recipe;
      expect(again).toEqual(look);
      expect([...facePixels(face(again), 0, true)], seed).toEqual([...facePixels(face(look), 0, true)]);
    }
  });

  it('is someone the rule allows: parts that fit, one of every kind that has one (but hair, which one in six goes without, headgear, which three in four do, and facial hair, which six in ten do), nothing that never goes together, each measure inside its pick', () => {
    for (const { seed, look } of PEOPLE) {
      const build = look.parts.build!;
      expect(refused(FACES, look), `${seed}: ${JSON.stringify(look)}`).toEqual([]);
      for (const { kind, parts } of KINDS) if (kind !== 'marks' && !FACES.without?.[kind]) expect(kind in look.parts, `${seed}: ${kind}`).toBe(parts.some((p) => fitOf(kind, p, build)));
      expect(Object.keys(look.measures!), seed).toEqual(Object.keys(buildOf(build).measures!));
      for (const [name, v] of Object.entries(look.measures!)) {
        const [least, most] = buildOf(build).measures![name]!.pick!;
        expect(Number.isInteger(v) && v >= least && v <= most, `${seed}: ${name} ${v}`).toBe(true);
      }
    }
    // About one in six has no hair (of 300: 50, give or take), and about one in four wears headgear (75), the cap
    // and the band alike, chosen apart from the hair.
    const bald = PEOPLE.filter(({ look }) => !('hair' in look.parts)).length;
    expect(bald).toBeGreaterThan(30);
    expect(bald).toBeLessThan(70);
    const wearing = (id: string) => PEOPLE.filter(({ look }) => look.parts.headgear === id).length;
    expect(wearing('cap') + wearing('band')).toBeGreaterThan(50);
    expect(wearing('cap') + wearing('band')).toBeLessThan(100);
    for (const id of ['cap', 'band']) expect(wearing(id), id).toBeGreaterThan(20);
    expect(PEOPLE.filter(({ look }) => look.parts.headgear && !look.parts.hair).length).toBeGreaterThan(3);
    // About six in ten are clean-shaven (of 300: 180, give or take); the rest stubble, a moustache, or a beard,
    // alike (40 each), chosen apart from everything else.
    const grown = (id: string) => PEOPLE.filter(({ look }) => look.parts['facial hair'] === id).length;
    const clean = PEOPLE.filter(({ look }) => !('facial hair' in look.parts)).length;
    expect(clean).toBeGreaterThan(150);
    expect(clean).toBeLessThan(210);
    for (const id of partsOf('facial hair')) expect(grown(id), id).toBeGreaterThan(22);
    expect(clean + partsOf('facial hair').reduce((n, id) => n + grown(id), 0)).toBe(PEOPLE.length);
  });

  it('how many different people the pick can make, counted', { timeout: 240000 }, () => {
    const colours = { skin: 'weathered', hair: 'dark', eyes: 'grey' };
    // Hair and noses are tied to nothing by the rule: no part of either says what it never goes with or keeps a
    // measure within, and nothing names one. So the shapes are gone through with one nose and no hair, and each
    // stands for as many as there are noses, and hairs and none, that fit the build (the count was gone through one
    // by one until there were eight heads of hair: four times the shapes).
    // The eyes likewise: two pairs of one size in one place.
    const FREE = ['nose', 'hair', 'eyes'];
    for (const { kind, parts } of KINDS.slice(1)) {
      for (const id of parts) {
        const part = FACES.parts[kind]![id]!;
        if (FREE.includes(kind)) expect([part.notWith, part.within, part.needs], `${kind} ${id}`).toEqual([undefined, undefined, undefined]);
        for (const free of FREE) expect(part.notWith?.[free], `${kind} ${id}`).toBeUndefined();
      }
    }
    const each1 = (b: string) => FREE.reduce((n, kind) => n * ableOn(b, kind).length, 1);
    expect(BUILDS.map(each1)).toEqual(BUILDS.map(() => 4 * 11 * 2));
    const shapes = Object.fromEntries(BUILDS.map((b) => [b, shapesOn(b, colours, { nose: [ownOf(b).parts.nose], hair: [undefined], eyes: [ownOf(b).parts.eyes] })]));
    // Each shape with every measure anywhere in its pick that the parts on it allow (the cap, a moustache).
    const within = (look: Recipe, name: string) => [...Object.entries(look.parts), ...look.marks.map((m) => ['marks', m] as const)].flatMap(([kind, id]) => FACES.parts[kind]![id]!.within?.[name] ?? []);
    const steps = (look: Recipe) =>
      Object.entries(buildOf(look.parts.build!).measures ?? {}).reduce((n, [name, m]) => {
        const kept = within(look, name);
        return n * span(m.pick ?? [0, 0]).filter((v) => kept.every((end, k) => (k % 2 ? v <= end : v >= end))).length;
      }, 1);
    expect(Object.fromEntries(BUILDS.map((b) => [b, each1(b) * shapes[b]!.reduce((n, look) => n + steps(look), 0)]))).toEqual(COUNT);
    expect(BUILDS.reduce((n, b) => n + each1(b) * shapes[b]!.length, 0)).toBe(COUNT_AT_NOUGHT);
    // The three are among them; and so is everyone picked: a shape the rule allows, each measure inside its pick.
    const among = (r: Recipe) => {
      const kinds = KINDS.slice(1).filter((k) => k.kind !== FACES.marks);
      const whole = kinds.every(({ kind, parts }) => (kind in r.parts ? fitOf(kind, r.parts[kind]!, r.parts.build!) : !!FACES.without?.[kind] || !parts.some((p) => fitOf(kind, p, r.parts.build!))));
      const inPick = Object.entries(buildOf(r.parts.build!).measures ?? {}).every(([name, m]) => span(m.pick ?? [0, 0]).includes(r.measures?.[name] ?? 0));
      return whole && inPick && r.marks.every((m) => fitOf('marks', m, r.parts.build!)) && !refused(FACES, { ...r, measures: {} }).length;
    };
    for (const who of FILE) expect(among(THREE[who]), who).toBe(true);
    for (const { seed, look } of PEOPLE) expect(among(look), `${seed}: ${JSON.stringify(look)}`).toBe(true);
    expect(among({ ...THREE.aldith, marks: ['scar', 'wart'] })).toBe(false);
    expect(among({ ...THREE.aldith, measures: { 'mouth high': 1 } })).toBe(false);

    // With every measure at nought each is a whole face. Looked at in lots, since they are too many to draw all
    // (1,936,224), each lot every way to put together the parts that meet each other, the rest the build's own
    // person's. With no marks: the tops (every hair and none under every headgear and none, with every pair of
    // ears, every facial hair and none, every dress, and every brows: what hair lies over, under, or beside), and
    // the features (every nose with every mouth, facial hair and none, brows, dress, and ears, on a head with
    // nothing on it). In each lot every one is a different picture, at rest and when it frowns, but that under hair
    // that covers the ears the heavy and the square heads' two pairs are one picture.
    // (Since the ninth round the lots are kept to what meets: the tops in the three's brows and with no cast, the
    // features in the build's own dress and with no cast; and a third lot, the casts, on each head a cast is drawn
    // for: each cast with every hair and none, facial hair and none, and dress, which lie at the jaw and the neck
    // it takes in; and each cast with every mouth, facial hair and none, eyes, and brows, which lie on its paint.)
    const own = (b: string, kinds: string[]) => Object.fromEntries(kinds.map((kind) => [kind, [ownOf(b).parts[kind]]]));
    const tops = BUILDS.flatMap((b) => shapesOn(b, colours, { ...own(b, ['nose', 'eyes', 'mouth']), cast: [undefined], brows: ['level', 'thick', 'slight'] }, false));
    const features = BUILDS.flatMap((b) => shapesOn(b, colours, { ...own(b, ['dress']), cast: [undefined], hair: [undefined], headgear: [undefined] }, false));
    const cast = (b: string) => partsOf('cast').filter((c) => fitOf('cast', c, b));
    // (The second with the build's own eyes, mouth, and brows left out: the first has those.)
    const casts = BUILDS.filter((b) => cast(b).length).flatMap((b) => [
      ...shapesOn(b, colours, { ...own(b, ['nose', 'brows', 'ears', 'eyes', 'mouth']), cast: cast(b), headgear: [undefined] }, false),
      ...shapesOn(b, colours, { ...own(b, ['nose', 'ears', 'dress']), cast: cast(b), hair: [undefined], headgear: [undefined] }, false).filter((look) => ['eyes', 'mouth', 'brows'].some((kind) => look.parts[kind] !== ownOf(b).parts[kind])),
    ]);
    expect([tops.length, features.length, casts.length]).toEqual([COUNT_TOPS, COUNT_FEATURES, COUNT_CASTS]);
    // (The casts are in each build's own ears alone: no two pairs to be one picture there.)
    for (const [lot, ears] of [[tops, true], [features, true], [casts, false]] as const) {
      for (const look of lot) expect(faultsOf(look), JSON.stringify(look)).toEqual([]);
      // (And the braided crown in a cap is the knot's picture in one.)
      const twins = lot.filter((look) => (ears && COVERS.includes(look.parts.hair ?? '') && look.parts.ears === 'bitten') || (look.parts.hair === 'coronet' && look.parts.headgear === 'cap')).length;
      expect(new Set(lot.map((look) => print(facePixels(face(look, { mood: 'sour' }), 0, true)))).size).toBe(lot.length - twins);
      expect(new Set(lot.map((look) => print(facePixels(face(look), 0, true)))).size).toBe(lot.length - twins);
    }
    expect(tops.filter((look) => COVERS.includes(look.parts.hair ?? '') && look.parts.ears === 'bitten').length).toBe(COVERS.length * 3 * 4 * 3 * 3 * 2);
    // With marks, on each head in its own nose, brows, ears, and dress: every set of marks under every top (its own
    // mouth, clean-shaven), and every set of marks with every facial hair and mouth (its own top). Every one is a
    // different picture: whatever is on the head, each mark still shows somewhere.
    for (const build of BUILDS) {
      const kept = own(build, ['nose', 'brows', 'ears', 'dress', 'eyes']);
      const lots = [shapesOn(build, colours, { ...kept, mouth: [ownOf(build).parts.mouth], 'facial hair': [undefined] }), shapesOn(build, colours, { ...kept, hair: [ownOf(build).parts.hair], headgear: [ownOf(build).parts.headgear] })];
      for (const marked of lots) {
        // (The least: the fine head, which has one mouth: 120.)
        expect(marked.length, build).toBeGreaterThan(100);
        for (const look of marked) expect(faultsOf(look), JSON.stringify(look)).toEqual([]);
        // (But the braided crown in a cap, which is the knot's picture in one.)
        expect(new Set(marked.map((look) => print(facePixels(face(look), 0, true)))).size, build).toBe(marked.length - marked.filter((look) => look.parts.hair === 'coronet' && look.parts.headgear === 'cap').length);
      }
    }
    // Every set of colours is a different picture on each build (a skin, a hair colour, an eye colour: 5 × 6 × 6).
    const sets = each([Object.keys(FACES.ramps.skin!), Object.keys(FACES.ramps.hair!), Object.keys(FACES.ramps.eyes!)]);
    expect(sets.length).toBe(180);
    for (const build of BUILDS) expect(new Set(sets.map(([skin, hair, eyes]) => print(facePixels(face(bareOf(build, { colours: { skin: skin!, hair: hair!, eyes: eyes! } })), 0, true)))).size, build).toBe(180);
  });

  it('mixes: nobody is one of the three, and parts, marks, and colours go where they did not come from', { timeout: 60000 }, () => {
    const three = FILE.map((who) => JSON.stringify(THREE[who]));
    const looks = PEOPLE.map((p) => p.look);
    expect(new Set(looks.map((l) => JSON.stringify(l))).size).toBe(looks.length);
    expect(looks.filter((l) => three.includes(JSON.stringify({ ...l, measures: undefined }))).length).toBe(0);
    // (Which things meet which is asked of a crowd of 2,000 more: with eight heads of hair, 300 people are too few to
    // show every one with every other thing.)
    const crowd = [...looks, ...Array.from({ length: 2000 }, (_, k) => personFrom(`crowd-${k}`))];
    const seen = (what: (l: Recipe) => string | undefined) => new Set(crowd.map((l) => `${l.parts.build} ${what(l)}`));
    // Any nose and any brows on any head; each mouth where it fits; every dress, every hair, and every headgear on
    // every head, and every head with none, each headgear over each hair and none; both pairs of ears on the heavy head.
    const heads = BUILDS.length;
    expect(seen((l) => l.parts.nose).size).toBe(4 * heads);
    expect(seen((l) => l.parts.brows).size).toBe(4 * heads);
    expect(seen((l) => l.parts.eyes).size).toBe(2 * heads);
    expect([...seen((l) => l.parts.mouth)].sort()).toEqual(BUILDS.flatMap((b) => partsOf('mouth').filter((m) => fitOf('mouth', m, b)).map((m) => `${b} ${m}`)).sort());
    expect(seen((l) => l.parts.mouth).size).toBe(4 * 4 + 2);
    // The soft cast and none on every head it is drawn for, with every facial hair and none (the pick ties nothing
    // to anything: SPEC 12.8).
    expect([...seen((l) => l.parts.cast)].sort()).toEqual(BUILDS.flatMap((b) => [`${b} undefined`, ...partsOf('cast').filter((c) => fitOf('cast', c, b)).map((c) => `${b} ${c}`)]).sort());
    expect(new Set(crowd.map((l) => `${l.parts.cast} ${l.parts['facial hair']}`)).size).toBe(2 * 4);
    expect(seen((l) => l.parts.dress).size).toBe(3 * heads);
    expect(seen((l) => l.parts.hair).size).toBe(11 * heads);
    expect(seen((l) => l.parts.headgear).size).toBe(3 * heads);
    expect(new Set(crowd.map((l) => `${l.parts.hair} ${l.parts.headgear}`)).size).toBe(33);
    // Every nose under every hair and none.
    expect(new Set(crowd.map((l) => `${l.parts.nose} ${l.parts.hair}`)).size).toBe(4 * 11);
    // Every degree of facial hair and none on every head, with every hair and none, and in every hair colour.
    expect(seen((l) => l.parts['facial hair']).size).toBe(4 * heads);
    expect(new Set(crowd.map((l) => `${l.parts['facial hair']} ${l.parts.hair}`)).size).toBe(4 * 11);
    expect(new Set(crowd.filter((l) => l.parts['facial hair']).map((l) => `${l.parts['facial hair']} ${l.colours.hair}`)).size).toBe(18);
    // Every hair in every hair colour.
    expect(new Set(crowd.filter((l) => l.parts.hair).map((l) => `${l.parts.hair} ${l.colours.hair}`)).size).toBe(10 * 6);
    expect([...seen((l) => l.parts.ears)].sort()).toEqual(['fine plain', 'heavy bitten', 'heavy plain', 'lean plain', 'oval plain', 'square bitten', 'square plain']);
    // Every skin and every hair colour on every head; every eye colour.
    expect(seen((l) => l.colours.skin).size).toBe(5 * heads);
    expect(seen((l) => l.colours.hair).size).toBe(6 * heads);
    expect(new Set(looks.map((l) => l.colours.eyes)).size).toBe(6);
    // Marks: people with none, on every build; no head keeps its own (a lean head without the scar, a heavy one
    // without the wart, a fine one without burn or mole), and each mark goes where it wasn't drawn.
    for (const build of BUILDS) {
      const on = looks.filter((l) => l.parts.build === build);
      // (Of 300 people about 60 are on each of the five heads, about one in four of them with no marks.)
      expect(on.length, build).toBeGreaterThan(40);
      expect(on.filter((l) => l.marks.length === 0).length, build).toBeGreaterThan(8);
      for (const mark of ownOf(build).marks) expect(on.filter((l) => !l.marks.includes(mark)).length, `${build} without ${mark}`).toBeGreaterThan(30);
    }
    expect([...new Set(looks.flatMap((l) => l.marks.map((m) => `${l.parts.build} ${m}`)))].sort()).toEqual(
      BUILDS.flatMap((build) => partsOf('marks').map((mark) => `${build} ${mark}`)).sort(),
    );
    // Every measure at every step of its pick.
    for (const build of BUILDS) {
      for (const [name, m] of Object.entries(buildOf(build).measures!)) {
        expect([...new Set(looks.filter((l) => l.parts.build === build).map((l) => l.measures![name]!))].sort((a, b) => a - b), `${build} ${name}`).toEqual(span(m.pick!));
      }
    }
  });
});

describe('every person picked is a whole face', () => {
  it('nothing keeps it from being whole; solid, and filling its square from the room over the head to the bottom and most of its width', () => {
    for (const { seed, look } of PEOPLE) {
      expect(faultsOf(look), `${seed}: ${JSON.stringify(look)}`).toEqual([]);
      const solid = opaque(facePixels(face(look), 0, true));
      expect(new Set(solid), seed).toEqual(new Set([0, 255]));
      const rows = solid.map((a, i) => (a > 0 ? Math.floor(i / W) : -1)).filter((y) => y >= 0);
      const cols = solid.map((a, i) => (a > 0 ? i % W : -1)).filter((x) => x >= 0);
      // From the line over the skull on row 4 (a knot stands in the room over it to its own line on row 0, but under
      // the cap) to the picture's foot; across, the collar and its line (32 columns), with room at each side.
      expect([Math.min(...rows), Math.max(...rows)], seed).toEqual([look.parts.hair === 'knot' && look.parts.headgear !== 'cap' ? 0 : 4, H - 1]);
      expect(Math.max(...cols) - Math.min(...cols), seed).toBeGreaterThanOrEqual(31);
      expect(new Set(opaque(facePixels(face(look, { up: true }), 0, true))), seed).toEqual(new Set([0]));
    }
  });

  it("is a head in a person's proportions, by the three's own measures and bounds", { timeout: 20000 }, () => {
    for (const { seed, look } of PEOPLE) {
      // The head itself, whatever hair lies over its sides: hair and headgear go on a whole head.
      const f = face({ ...look, parts: hairless(look.parts) });
      const { y, xs } = eyesIn(f);
      const gap = xs.findIndex((x, k) => k > 0 && x > xs[k - 1]! + 1);
      const [left, right] = [xs.slice(0, gap), xs.slice(gap)];
      expect(left.length, seed).toBe(right.length);
      const eye = left.length;
      const between = right[0]! - left.at(-1)! - 1;
      const at = skinIn(f, y);
      // An eye is about a fifth of the face across (a sixth in a broad one, ears counted), an eye or an eye and a half from the other.
      expect(eye / at.wide, seed).toBeGreaterThanOrEqual(0.15);
      expect(eye / at.wide, seed).toBeLessThanOrEqual(0.25);
      expect(between / eye, seed).toBeGreaterThanOrEqual(1);
      expect(between / eye, seed).toBeLessThanOrEqual(1.5);
      // The eyes sit evenly in the face.
      expect(Math.abs(left[0]! - at.from - (at.to - right.at(-1)!)), seed).toBeLessThanOrEqual(1);
      // At the mouth (nine rows under the eyes where the build set them) the face is narrower than at the eyes, and still most of it.
      const jaw = skinIn(f, y + (look.measures?.['eyes high'] ?? 0) + 9).wide / at.wide;
      expect(jaw, seed).toBeLessThan(0.9);
      // (The least: the fine head with its ears showing, 12 of 20. Before every head had ears to show, over 0.6.)
      expect(jaw, seed).toBeGreaterThanOrEqual(0.6);
      // The face is nowhere wider below the eyes than it is at them.
      const widest = Math.max(...[y - 2, y - 1, y].map((row) => skinIn(f, row).wide));
      for (let row = y + 1; row <= y + 9; row++) expect(skinIn(f, row).wide, `${seed} row ${row}`).toBeLessThanOrEqual(widest);
    }
  });

  it('each mood, a fight, the order, each hurt, a binding, sleep, and death are each a different face, in the same outline', { timeout: 20000 }, () => {
    const states: Partial<Face>[] = [{ mood: 'well' }, { mood: 'plain' }, { mood: 'sour' }, { fight: true }, { speaks: true }, { fight: true, speaks: true }, hurtAt(1), hurtAt(2), hurtAt(3), hurtAt(1, true), hurtAt(2, true), hurtAt(3, true), { ...hurtAt(3), mood: 'sour' }, { cold: true }, { dead: true }];
    for (const { seed, look } of PEOPLE) {
      const pictures = states.map((st) => facePixels(face(look, st), 0, true));
      expect(new Set(pictures.map((p) => p.join())).size, `${seed}: ${JSON.stringify(look)}`).toBe(states.length);
      // Everything is set into the head or lies on it: its outline is the same (the dead sit lower).
      for (const p of pictures.slice(0, -1)) expect(opaque(p), seed).toEqual(opaque(pictures[0]!));
      // A fight is over the mood, and sleep over both; down, the face sits lower.
      const shown = (st: Partial<Face>) => facePixels(face(look, st), 0, true).join();
      expect(shown({ fight: true, mood: 'well' }), seed).toBe(shown({ fight: true, mood: 'sour' }));
      expect(shown({ cold: true, fight: true, mood: 'well', speaks: true }), seed).toBe(shown({ cold: true, mood: 'sour' }));
      const top = (st: Partial<Face>) => Math.floor(opaque(facePixels(face(look, st), 0, true)).findIndex((a) => a > 0) / W);
      expect(top({ down: true }) - top({}), seed).toBe(STRIP_LOOK.sunk);
    }
  });

  it('the three moods are three faces by brow and by mouth both, with the eyes still open', { timeout: 20000 }, () => {
    for (const { seed, look } of PEOPLE) {
      const { y } = eyesIn(face(look));
      const [well, plain, sour] = (['well', 'plain', 'sour'] as const).map((mood) => facePixels(face(look, { mood }), 0, true));
      const changed = (p: Uint8ClampedArray, q: Uint8ClampedArray, rows: (row: number) => boolean) => opaque(p).filter((_, k) => rows(Math.floor(k / W)) && [0, 1, 2].some((c) => p[k * 4 + c] !== q[k * 4 + c])).length;
      for (const [p, q, pair] of [[well, plain, 'well and plain'], [plain, sour, 'plain and sour'], [well, sour, 'well and sour']] as const) {
        expect(changed(p!, q!, (row) => row < y - 2), `${seed}: ${pair}, the brows`).toBeGreaterThanOrEqual(12);
        expect(changed(p!, q!, (row) => row > y + 4), `${seed}: ${pair}, the mouth`).toBeGreaterThanOrEqual(6);
      }
      for (const mood of ['well', 'plain', 'sour'] as const) expect(faceRelief(face(look, { mood })).glint.filter((v) => v).length, `${seed} ${mood}`).toBe(2);
    }
  });

  it('it lives as the three do: calm it is still, otherwise it blinks and glances, the speaker speaks, and a blow knocks it aside for a moment', { timeout: 60000 }, () => {
    const times = Array.from({ length: 700 }, (_, k) => k * 100);
    let id = 900;
    for (const { seed, look } of PEOPLE.slice(0, 12)) {
      const frames = (f: Face, calm: boolean) => new Set(times.map((t) => facePixels(f, t, calm).join())).size;
      expect(frames(face(look), true), seed).toBe(1);
      // Ahead, a blink, to the left, to the right; in a fight only the blink; the speaker's two mouths, each with a blink.
      expect(frames(face(look), false), seed).toBe(4);
      expect(frames(face(look, { fight: true }), false), seed).toBe(2);
      expect(frames(face(look, { speaks: true }), false), seed).toBe(4);
      expect(frames(face(look, { dead: true, down: true }), false), seed).toBe(1);
      // Struck: knocked a pixel aside for the flinch's time, then back.
      const rest = opaque(facePixels(face(look), 0, true));
      const f = face(look, { id: id++ });
      expect(opaque(facePixels(f, 1000, false)), seed).toEqual(rest);
      const knocked = opaque(facePixels({ ...f, struck: 1 }, 1016, false));
      expect(knocked.filter((a, i) => a !== rest[i]).length, seed).toBeGreaterThan(20);
      expect(opaque(facePixels({ ...f, struck: 1 }, 1016 + STRIP_LOOK.flinch - 1, false)), seed).toEqual(knocked);
      expect(opaque(facePixels({ ...f, struck: 1 }, 1016 + STRIP_LOOK.flinch, false)), seed).toEqual(rest);
    }
  });
});

describe("a made face's shape for the light", () => {
  const states: Partial<Face>[] = [{}, { mood: 'sour' }, { fight: true }, { speaks: true }, { down: true }, { cold: true, down: true }, { dead: true, down: true }, hurtAt(3), hurtAt(2, true)];
  const awake: Partial<Face>[] = [{}, { mood: 'well' }, { mood: 'sour' }, { fight: true }, { speaks: true }, { pain: 1 }, { pain: 2 }, { down: true }];

  it('is the size of the face, with a height wherever the face has a pixel and none anywhere else', { timeout: 20000 }, () => {
    for (const { seed, look } of PEOPLE) {
      for (const st of states) {
        const f = face(look, st);
        const r = faceRelief(f);
        const solid = opaque(facePixels(f, 0, true));
        for (const a of [r.height, r.gloss, r.glint, r.metal]) expect(a.length).toBe(W * H);
        const wrong = solid.findIndex((a, i) => (a === 0 ? r.height[i] !== 0 || r.gloss[i] !== 0 || r.glint[i] !== 0 : !(r.height[i]! > 0)));
        expect(wrong, `${seed} ${JSON.stringify(st)}`).toBe(-1);
      }
      const gone = faceRelief(face(look, { up: true }));
      expect(Math.max(...gone.height, ...gone.gloss, ...gone.glint), seed).toBe(0);
    }
  });

  it('each open eye catches the light at one pixel and has one catchlight on its iris, at the left, middle, or right as the light is', { timeout: 60000 }, () => {
    for (const { seed, look } of PEOPLE) {
      const lit = (st: Partial<Face>) => [...faceRelief(face(look, st)).glint].map((v, i) => (v ? i % W : -1)).filter((x) => x >= 0);
      for (const st of awake) {
        const xs = lit(st);
        expect(xs.length, `${seed} ${JSON.stringify(st)}`).toBe(2);
        expect(xs.some((x) => x < W / 2) && xs.some((x) => x >= W / 2), seed).toBe(true);
        const f = face(look, st);
        const rgba = facePixels(f, 0, true);
        const glint = faceRelief(f).glint;
        const [l, m, r] = ([-1, 0, 1] as const).map((side) => catchlights(f, 0, true, side));
        const ink = (p: number) => rgba[p * 4]! + rgba[p * 4 + 1]! + rgba[p * 4 + 2]!;
        for (const spots of [l!, m!, r!]) {
          expect(spots.length, `${seed} ${JSON.stringify(st)}`).toBe(2);
          expect(spots[0]! % W, seed).toBeLessThan(W / 2);
          expect(spots[1]! % W, seed).toBeGreaterThanOrEqual(W / 2);
          for (const p of spots) expect([glint[p], ink(p)], seed).toEqual([0, ink(spots[0]!)]);
        }
        // Left of right in each eye; the middle toward the nose.
        for (const e of [0, 1]) expect(l![e]!, seed).toBeLessThan(r![e]!);
        expect([m![0], m![1]], seed).toEqual([r![0], l![1]]);
      }
      // One with the other swollen shut; none out cold, dead, or gone up.
      expect(lit({ pain: 3 }).length, seed).toBe(1);
      expect(catchlights(face(look, { pain: 3 }), 0, true, 0).length, seed).toBe(1);
      for (const st of [{ cold: true, down: true }, { dead: true, down: true }, { up: true }] as Partial<Face>[]) {
        expect(lit(st), `${seed} ${JSON.stringify(st)}`).toEqual([]);
        expect(catchlights(face(look, st), 0, true, 0), `${seed} ${JSON.stringify(st)}`).toEqual([]);
      }
    }
  });

  it('the head rounds away to its edge, the nose stands off it and the sockets lie under the brow; the eyes are wettest', () => {
    for (const { seed, look } of PEOPLE) {
      const r = faceRelief(face(look));
      const at = (x: number, y: number) => r.height[y * W + x]!;
      const eye = [...r.glint].indexOf(1);
      const [ex, ey] = [eye % W, Math.floor(eye / W)];
      // Across the face three rows under where the build set the eyes (the head's own form: a measure moves the eyes, not
      // the cheeks): the nose over the cheek beside it, the cheek over the head's edge.
      const set = [...faceRelief(face({ ...look, measures: {} })).glint].indexOf(1);
      const [sx, sy] = [set % W, Math.floor(set / W)];
      const row = Array.from({ length: W }, (_, x) => at(x, sy + 3));
      const first = row.findIndex((v) => v > 1);
      const nose = Math.max(...row);
      const cheek = at(sx + 1, sy + 3);
      expect(row.indexOf(nose), seed).toBeGreaterThan(12);
      expect(row.indexOf(nose), seed).toBeLessThan(19);
      // (The least: the oval head under the loose hair with the button nose, where this row crosses the head's own
      // low bridge above so short a nose and the hair makes the cheek stand further in from the head's edge: 1.05.
      // With the three's noses the least was 1.38, the lean head under the loose hair with the flat nose; before
      // the hair went on every head, over 1.5. Since the ninth round the least is the lean head under the loose hair
      // with the button nose, whose nose sits a row lower still: 0.79 (0.97 in the soft cast), and 0.77 under the waves.)
      expect(nose - cheek, seed).toBeGreaterThan(0.7);
      // (The least: the fine head with the eyes a row down, the hollow under them come to this row: 1.89.)
      expect(cheek - row[first]!, seed).toBeGreaterThan(1.75);
      // The eye lies under the brow over it; the eyes are the wettest thing on the face.
      // (Under the soft cast the brow's shelf is low and the socket shallow: SOFT_BROW.)
      expect(at(ex, ey - 3) - at(ex, ey), seed).toBeGreaterThan(look.parts.cast === 'soft' ? SOFT_BROW : 1);
      expect(r.gloss[eye], seed).toBe(Math.max(...r.gloss));
    }
  });

  it('what is steel is marked metal: a cap and mail on whoever wears them, and nothing on anyone else', { timeout: 20000 }, () => {
    const worn = { cap: 0, mail: 0, both: 0, neither: 0 };
    for (const { seed, look } of PEOPLE) {
      const [cap, mail] = [look.parts.headgear === 'cap', look.parts.dress === 'mail'];
      worn[cap && mail ? 'both' : cap ? 'cap' : mail ? 'mail' : 'neither']++;
      for (const st of states) {
        const marked = [...faceRelief(face(look, st)).metal].filter((v) => v > 0);
        if (!cap && !mail) expect(marked, `${seed} ${JSON.stringify(st)}`).toEqual([]);
        else {
          // (A beard lies over the mail at the throat: the least mail showing is 29 pixels.)
          expect(marked.length, seed).toBeGreaterThan(cap ? 100 : 25);
          expect(marked.every((v) => v === Math.fround(FACE_LIGHT.steel)), seed).toBe(true);
        }
      }
    }
    for (const [what, n] of Object.entries(worn)) expect(n, what).toBeGreaterThan(3);
  });
});

describe('a part tried on a build, for looking at', () => {
  it("is that build's own person with the one part changed, or the one mark added", () => {
    for (const build of BUILDS) {
      const own = OWN[build]!;
      for (const { kind, parts } of KINDS.slice(1)) {
        for (const part of parts) {
          const tried = tryOn(build, kind, part);
          expect(tried.colours).toEqual(own.colours);
          if (kind === 'marks') {
            expect(tried.parts).toEqual(own.parts);
            expect([...tried.marks].sort()).toEqual([...new Set([...own.marks, part])].sort());
          } else {
            expect(tried.parts).toEqual({ ...own.parts, [kind]: part });
            expect(tried.marks).toEqual(own.marks);
          }
          // Their own part tried on is themselves.
          if (own.parts[kind] === part || own.marks.includes(part)) expect(JSON.stringify(tried)).toBe(JSON.stringify(own));
        }
      }
    }
  });

  it('never throws, allowed or not; and what the rule refuses nothing in is a whole face', () => {
    for (const build of BUILDS) {
      for (const { kind, parts } of KINDS.slice(1)) {
        for (const part of parts) {
          const look = tryOn(build, kind, part);
          for (const st of [{}, { mood: 'sour' }, { fight: true }, hurtAt(3), hurtAt(2, true), { dead: true, down: true }] as Partial<Face>[]) {
            const f = face(look, st);
            expect(facePixels(f, 0, true).length).toBe(W * H * 4);
            expect(faceRelief(f).height.length).toBe(W * H);
            expect(catchlights(f, 0, true, 0).length).toBeLessThanOrEqual(2);
          }
          if (!refused(FACES, look).length) expect(faultsOf(look), `${kind} ${part} on ${build}`).toEqual([]);
        }
      }
    }
    // A recipe naming nothing that exists draws as it comes out, and says why it is no face.
    const nobody = { parts: { build: 'gaunt', nose: 'hooked' }, marks: ['tattoo'], colours: { skin: 'green' } };
    expect(facePixels(face(nobody), 0, true).every((v) => v === 0)).toBe(true);
    expect(faceRelief(face(nobody, { down: true })).height.every((v) => v === 0)).toBe(true);
    expect(catchlights(face(nobody), 0, true, 1)).toEqual([]);
    expect(faultsOf(nobody).length).toBeGreaterThan(0);
    // A measure the build hasn't, or one that isn't whole, moves nothing and is said.
    expect(faultsOf({ ...THREE.ivaine, measures: { 'mouth high': 1 } })).toEqual(['no such measure on this build: mouth high']);
    expect(faultsOf({ ...THREE.aldith, measures: { 'eyes apart': 0.5 } })).toEqual(['eyes apart: 0.5 is not a whole number']);
  });
});
