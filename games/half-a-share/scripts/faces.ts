// Contact sheets of the faces (SPEC 12.8), made in Node with no page, for looking people over by: the three as they
// are in every state; people from seeds at the size played and enlarged, painted and under a torch; every part tried
// on every build, kind by kind (and the build without, for a kind a face is whole without), marked by what the fit
// rule says; two made people in every state; each build bare, with every nose and each mark alone; every skin, hair,
// and eye colour on every build; every measure through its range; each build with no hair, painted, by a torch from
// each side, as relief, bound, and pale; every mark, stubble, a sore eye, pallor, and death on every skin; every
// headgear over every hair and none on every build, at rest, bound, hurt, and by a torch; facial hair, each degree on
// each bare head, painted, by a torch from each side, and as relief, and each in every hair colour on a light and a
// dark skin; a bearded and a moustached person in every state; and the marks of age, each and both on each bare
// head, painted, by a torch from each side, and as relief, and an old person in every state; and the heads side by
// side, narrowest to widest, one plain person on each, bare, lit, in every hair, hats, and a beard, at the size played
// and enlarged; every hair and none on every head, painted, by a torch from each side, and as relief, in every hair
// colour, and at the size played, painted and as outlines alone; and every nose on every head the same four ways; and
// the ninth round's: twelve women put together by hand, the new parts one at a time on a plain person on each head
// (and on Aldith and Ivaine), the soft cast and its relief, the new features on every skin, and two of the women in
// every state. Writes PNGs
// into renders/faces/ (or the folder given) with list.txt, which names every cell by its sheet, its number (drawn
// over it), its row, and its column. The same bytes every run. Sheets left from an earlier run (a number, `-`, and
// `.png`) are cleared first, so a kind gone leaves no sheet behind.
//
//   npm run faces -w half-a-share [-- <folder>]

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type Recipe, refused } from '@html-games/faces';
import { type Cell, layOut, listing, pngOf, type RGB } from '@html-games/faces/sheets';
import { type LightGrid, lightField } from '@html-games/light';
import type { LayerLight, ShareCache, SpriteLighting } from '@html-games/light/webgl';
import { GRADE, type Grade } from '../src/content/body.ts';
import { KINDS as TILES } from '../src/content/deep.ts';
import { FACES, KINDS, OWN, personFrom, THREE, tryOn } from '../src/content/faces/index.ts';
import { EXPOSURE, FACE_LIGHT, FLAME_LOOK, FLAMES, SEE } from '../src/content/light.ts';
import { FILE, type Who } from '../src/content/party.ts';
import { catchlights, type Face, FACE_ART, facePixels, faceRelief, faultsOf } from '../src/render/faces.ts';
import { lightFace } from '../src/ui/pictures.ts';

const root = resolve(import.meta.dirname, '..');
const out = resolve(process.argv[2] ?? resolve(root, 'renders/faces'));
mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) if (/^[1-9]\d*-.*\.png$/.test(f)) rmSync(resolve(out, f));

/** Art pixels to a screen pixel: as the game plays a face at 1280 × 800 (ui/screen.ts `layoutOf`), and enlarged. */
const PLAYED = 3;
const BIG = 6;
/** How long the moments (a blink, a glance each way) are looked for, and how finely (ms: finer than a blink). */
const LOOK = { for: 120000, step: 20 };
/** The frames: the fit rule allows it, refuses it, or it cannot be a whole face at all. */
const MARK: Record<'allowed' | 'refused' | 'broken', RGB> = { allowed: [70, 200, 90], refused: [220, 60, 50], broken: [120, 120, 255] };
const FRAMES = 'Framed green where the fit rule allows it, red where it refuses it, blue where it cannot be a whole face at all (shown as it comes out; what the rule refuses and what is wrong said below).';
const SEEDS = Array.from({ length: 30 }, (_, k) => String(k + 1));

const json = (r: Recipe) => JSON.stringify(r);
const name = (w: Who) => w[0]!.toUpperCase() + w.slice(1);
/** Which of the three `r` is the recipe of, if any. */
const ownerOf = (r: Recipe): Who | undefined => FILE.find((w) => json(THREE[w]) === json(r));

const list: string[] = [
  'Contact sheets of the faces (npm run faces -w half-a-share). On every sheet the cells are numbered in reading order, left to right',
  'and top to bottom, from 1; the number is drawn over each cell (on the seeds sheet, the person\'s number over each of their four).',
  'Painted: as facePixels gives it, the even light a face is painted under, before the light library.',
  `A build's own person: ${Object.entries(OWN).map(([build, r]) => `${build}, ${ownerOf(r) ? name(ownerOf(r)!) : 'a plain person, nobody'}`).join('; ')}.`,
];
/** Rows of cells numbered in reading order. */
const numbered = (rows: Cell[][]) => (rows.flat().forEach((c, i) => (c.label = String(i + 1))), rows);
function write(file: string, about: string[], rows: Cell[][]): void {
  const sheet = layOut(rows);
  writeFileSync(resolve(out, file), pngOf(sheet.picture));
  list.push('', `${file} (${sheet.picture.w} × ${sheet.picture.h}): ${about[0]}`, ...about.slice(1), ...listing(sheet));
  console.log(`${file}  ${sheet.picture.w} × ${sheet.picture.h}, ${sheet.cells.length} cells`);
}

const NONE = { open: 0, bound: 0, bleeds: false } as const;
let ids = 1000;
/** A face at rest: one of the three by `who` alone, or the person `look` (its `who` the one of the three it is the recipe of, else not read). */
function face(who: Who | Recipe, over: Partial<Face> = {}): Face {
  const look = typeof who === 'string' ? {} : { look: who };
  return {
    id: ids++,
    who: typeof who === 'string' ? who : (ownerOf(who) ?? 'aldith'),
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
    ...look,
    ...over,
  };
}
/** The worst wound `g`, in the body: open and bleeding, or bound. */
const hurt = (g: Grade, bound = false): Partial<Face> => ({ pain: g, marks: { ...face('aldith').marks, body: bound ? { open: 0, bound: g, bleeds: false } : { open: g, bound: 0, bleeds: true } } });
const still = (f: Face) => facePixels(f, 0, true);
const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => Buffer.from(a.buffer).equals(Buffer.from(b.buffer));
const picture = (rgba: Uint8ClampedArray) => ({ ...FACE_ART, rgba });
/** Across the picture, where the eyes' irises are: the sum of their catchlight pixels' columns at each side (a glance moves it). */
const irisAt = (f: Face, t: number, calm: boolean) => [-1, 1].flatMap((side) => catchlights(f, t, calm, side as -1 | 1)).reduce((n, p) => n + (p % FACE_ART.w), 0);

/**
 * The blink and the glance each way, found by frame time: the first frame of each in `LOOK.for` ms, as the page's
 * frames would come. A frame unlike the face at rest is a blink if no iris shows, else a glance, to the picture's
 * left or right by where the irises went. Null for one that never came in that time.
 */
function moments(f: Face): Record<'blink' | 'left' | 'right', { t: number; rgba: Uint8ClampedArray } | null> {
  const rest = still(f);
  const ahead = irisAt(f, 0, true);
  const found: ReturnType<typeof moments> = { blink: null, left: null, right: null };
  for (let t = 0; t < LOOK.for && !(found.blink && found.left && found.right); t += LOOK.step) {
    const rgba = facePixels(f, t, false);
    if (same(rgba, rest)) continue;
    const which = catchlights(f, t, false, 0).length === 0 ? 'blink' : irisAt(f, t, false) < ahead ? 'left' : 'right';
    found[which] ??= { t, rgba };
  }
  return found;
}

/** The two mouths of someone speaking: open (as calm draws it) and half shut, the first frame unlike it with the eyes open. */
function speaking(f: Face): { open: Uint8ClampedArray; half: { t: number; rgba: Uint8ClampedArray } | null } {
  const g = { ...f, speaks: true };
  const open = still(g);
  for (let t = 0; t < LOOK.for; t += LOOK.step) {
    const rgba = facePixels(g, t, false);
    if (!same(rgba, open) && catchlights(g, t, false, 0).length > 0) return { open, half: { t, rgba } };
  }
  return { open, half: null };
}

/** The flinch: drawn once at rest, then struck, at the first frame at rest (no blink or glance) from 1 s on. */
function flinch(f: Face): { t: number; rgba: Uint8ClampedArray } {
  const g = { ...f, id: ids++ };
  const rest = still(g);
  let t = 1000;
  while (!same(facePixels(g, t, false), rest)) t += LOOK.step;
  return { t, rgba: facePixels({ ...g, struck: g.struck + 1 }, t, false) };
}

/** Someone through every state, five a row, painted, `BIG` each. */
function states(who: Who | Recipe): Cell[][] {
  const at = (rgba: Uint8ClampedArray, note: string): Cell => ({ picture: picture(rgba), scale: BIG, note });
  const none = (what: string): Cell => at(new Uint8ClampedArray(FACE_ART.w * FACE_ART.h * 4), `${what}: never came in the first ${LOOK.for / 1000} s (left empty)`);
  const f = face(who);
  const m = moments(f);
  const say = speaking(f);
  const hit = flinch(f);
  const moment = (k: keyof typeof m, what: string) => (m[k] ? at(m[k].rgba, `${what} (frame time ${m[k].t} ms)`) : none(what));
  const cells: Cell[] = [
    at(still(f), 'no opinion (plain), at rest'),
    at(still(face(who, { mood: 'well' })), 'thinks well of the hireling'),
    at(still(face(who, { mood: 'sour' })), 'has had enough (sour)'),
    at(still(face(who, { fight: true })), 'in a fight'),
    at(hit.rgba, `struck: the flinch (struck at frame time ${hit.t} ms, drawn then)`),
    at(say.open, 'speaking: the mouth open'),
    say.half ? at(say.half.rgba, `speaking: the mouth half shut (frame time ${say.half.t} ms)`) : none('speaking: the mouth half shut'),
    moment('blink', 'the blink'),
    moment('left', "a glance to the picture's left"),
    moment('right', "a glance to the picture's right"),
    at(still(face(who, hurt(GRADE.graze))), 'hurt: a graze, open'),
    at(still(face(who, hurt(GRADE.wound))), 'hurt: a wound, open'),
    at(still(face(who, hurt(GRADE.grave))), 'hurt: a grave wound, open'),
    at(still(face(who, hurt(GRADE.graze, true))), 'bound: a graze'),
    at(still(face(who, hurt(GRADE.wound, true))), 'bound: a wound'),
    at(still(face(who, hurt(GRADE.grave, true))), 'bound: a grave wound'),
    at(still(face(who, { down: true })), 'down'),
    at(still(face(who, { down: true, cold: true })), 'out cold'),
    at(still(face(who, { down: true, dead: true })), 'dead'),
    at(still(face(who, { up: true })), 'gone up (nothing drawn)'),
  ];
  return numbered(Array.from({ length: cells.length / 5 }, (_, r) => cells.slice(r * 5, r * 5 + 5)));
}
const STATES = 'each state at ×6, painted; still (calm) but for the moments, found by frame time on the page\'s clock from 0 in 20 ms steps. Wounds are in the body, mood plain.';

// 1. The three as they are: by `who` alone, no recipe.
for (const who of FILE) write(`1-${who}.png`, [`${name(who)} as they are, drawn by who alone (no recipe): ${STATES}`], states(who));

// 2. People from seeds. The torch: an open room of the game's floor walled in its rock; they stand in its middle
// looking south, out at the viewer; a torch at carried height two tiles west of them, level with them (their right,
// the picture's left), steady; lit by `lightFace`, as the page lights a face, with the game's own light numbers.
const room = ['###########', ...Array.from({ length: 7 }, () => '#.........#'), '###########'];
const tile = (name: string) => TILES.find((k) => k.name === name)!;
const grid: LightGrid = {
  w: room[0]!.length,
  h: room.length,
  opaque: Uint8Array.from(room.join(''), (c) => (tile(c === '#' ? 'rock' : 'floor').opaque ? 1 : 0)),
  reflect: Uint8Array.from(room.join(''), (c) => tile(c === '#' ? 'rock' : 'floor').reflect),
};
const stand = { x: 5, y: 4, dx: 0, dy: 1 };
const torch = { x: 3, y: 4 };
const T = FLAMES.torch;
/** The room with the torch at `at`. */
function lit(at: { x: number; y: number }): SpriteLighting {
  const lights: LayerLight[] = [{ x: at.x + 0.5, y: at.y + 0.5, z: T.held * FLAME_LOOK.raised.carried, size: T.size, color: T.color, power: T.power, radius: T.radius, flicker: 1 }];
  const cache: ShareCache = new Map();
  return { grid, field: lightField(grid, [{ ...at, power: T.power, radius: T.radius }]), lights, see: SEE, exposure: EXPOSURE, glint: FACE_LIGHT.glint, cache };
}
const world = lit(torch);

const people = SEEDS.map((seed, k) => {
  const look = personFrom(seed);
  const f = face(look);
  return { n: k + 1, seed, look, painted: still(f), lit: lightFace(f, faceRelief(f), 0, true, stand, world) };
});
const seedRows: Cell[][] = [];
for (let k = 0; k < people.length; k += 3) {
  seedRows.push(
    people.slice(k, k + 3).flatMap((p) => {
      const cell = (rgba: Uint8ClampedArray, scale: number, how: string): Cell => ({ picture: picture(rgba), scale, label: String(p.n), note: `person ${p.n} (seed "${p.seed}"), ${how}, ×${scale}` });
      return [cell(p.painted, PLAYED, 'painted'), cell(p.lit, PLAYED, 'by the torch'), cell(p.painted, BIG, 'painted'), cell(p.lit, BIG, 'by the torch')];
    }),
  );
}
write(
  '2-seeds.png',
  [
    `${people.length} people from seeds, three a row; each four times: painted at the game's size (×${PLAYED}, as at 1280 × 800), by the torch at that size, then both enlarged (×${BIG}).`,
    'The torch: they stand mid-room in an open room of the game\'s floor and rock, facing the viewer; a torch held at carried height two tiles to',
    "their right (the picture's left), level with them, steady; lit by lightFace as the page lights a face (SEE, EXPOSURE, FACE_LIGHT, FLAMES.torch).",
    'Who each is, after the cells.',
  ],
  seedRows,
);
for (const p of people) {
  const owner = ownerOf(p.look);
  const faults = faultsOf(p.look);
  list.push(`person ${p.n}, seed "${p.seed}"${owner ? ` (${name(owner)}'s own recipe)` : ''}${faults.length ? ` (cannot be a whole face: ${faults.join('; ')})` : ''}: ${json(p.look)}`);
}

/** A cell of `look`, painted (at rest unless `over` says), framed by what the rule and the wholeness check say of it, both said in its note. */
function tried(what: string, look: Recipe, over: Partial<Face> = {}): Cell {
  const faults = faultsOf(look);
  const no = refused(FACES, look);
  return {
    picture: picture(still(face(look, over))),
    scale: BIG,
    mark: MARK[faults.length ? 'broken' : no.length ? 'refused' : 'allowed'],
    note: `${what}: ${no.length ? `the fit rule refuses it (${no.join('; ')})` : 'the fit rule allows it'}${faults.length ? `; it cannot be a whole face: ${faults.join('; ')}` : ''}`,
  };
}

/** `look` with no part of `kind`. */
const without = (look: Recipe, kind: string): Recipe => ({ ...look, parts: Object.fromEntries(Object.entries(look.parts).filter(([k]) => k !== kind)) });

// 3. Every part on every build, a sheet a kind: a row a part, a column a build, each on that build's own person
// (content/faces `OWN`: one of the three, their marks and all, so what never goes together shows too; or the plain
// person of a head drawn since the three).
const [builds, ...kinds] = KINDS;
for (const { kind, parts } of kinds) {
  write(
    `3-${kind.replaceAll(' ', '-')}.png`,
    [`every ${kind} part (a row each: ${[...parts, ...(FACES.without?.[kind] ? ['none'] : [])].join(', ')}) on every build (a column each: ${builds!.parts.join(', ')}), on that build's own person, painted at rest, ×${BIG}.`, FRAMES],
    numbered([
      ...parts.map((part) => builds!.parts.map((build) => tried(`${kind} "${part}" on build "${build}"`, tryOn(build, kind, part)))),
      // A kind a face is whole without: the last row is each build with none.
      ...(FACES.without?.[kind] ? [builds!.parts.map((build) => tried(`no ${kind} on build "${build}"`, without(tryOn(build, kind, parts[0]!), kind)))] : []),
    ]),
  );
}

// 4. Two made people, not the three, each through every state: the first two seeds, from "1" up, whose recipes are
// neither one of the three's nor each other's. Where there are not two, the first seeds' people stand in, said so.
const SCAN = 500;
const made: { seed: string; look: Recipe }[] = [];
for (let k = 1; k <= SCAN && made.length < 2; k++) {
  const look = personFrom(String(k));
  if (!ownerOf(look) && !made.some((m) => json(m.look) === json(look))) made.push({ seed: String(k), look });
}
const found = made.length;
for (let k = 1; made.length < 2; k++) if (!made.some((m) => m.seed === String(k))) made.push({ seed: String(k), look: personFrom(String(k)) });
made.forEach(({ seed, look }, i) => {
  const owner = ownerOf(look);
  const faults = faultsOf(look);
  write(
    `4-made-${i + 1}.png`,
    [
      `the person from seed "${seed}": ${STATES}`,
      i < found ? 'Not one of the three.' : `Only ${found} made ${found === 1 ? 'person' : 'people'} not one of the three in seeds 1 to ${SCAN}: this one is ${owner ? `${name(owner)}'s own recipe` : 'the same as another sheet\'s'}, standing in.`,
      ...(faults.length ? [`It cannot be a whole face: ${faults.join('; ')}.`] : []),
      `Recipe: ${json(look)}`,
    ],
    states(look),
  );
});

// 5. The bare heads: each build's own person with no marks; then every nose on it; then each mark alone.
/** `build`'s own person with no marks (the bare head in its own hair and dress), and with `more` over that. */
const bare = (build: string, more: Partial<Recipe> = {}): Recipe => ({ ...OWN[build]!, marks: [], ...more });
const [noses, marks] = [KINDS.find((k) => k.kind === 'nose')!.parts, KINDS.find((k) => k.kind === FACES.marks)!.parts];
write(
  '5-bare.png',
  [
    `each build (a row each: ${builds!.parts.join(', ')}) bare: its own person with no marks; then with every nose (${noses.join(', ')}); then with each mark alone (${marks.join(', ')}). Painted at rest, ×${BIG}.`,
    FRAMES,
  ],
  numbered(
    builds!.parts.map((build) => [
      tried(`build "${build}", no marks`, bare(build)),
      ...noses.map((nose) => tried(`build "${build}", no marks, nose "${nose}"`, bare(build, { parts: { ...bare(build).parts, nose } }))),
      ...marks.map((mark) => tried(`build "${build}", the one mark "${mark}"`, bare(build, { marks: [mark] }))),
    ]),
  ),
);

// 6. The colours: every ramp of each colour (a row each) on every build (a column each), bare, and beside it marked
// and hurt, so every step of the ramp shows.
for (const [colour, ramps] of Object.entries(FACES.ramps)) {
  // Every mark the rule allows together on the build with its own mouth, but the wart where the scar is, the later
  // of the set first (so age lines give way to a mole); a wound, in a fight.
  const marked = (build: string) => marks.filter((m) => m !== 'wart').reduceRight<string[]>((on, m) => (refused(FACES, bare(build, { marks: [m, ...on] })).length ? on : [m, ...on]), []);
  write(
    `6-${colour}.png`,
    [
      `every ${colour} colour (a row each: ${Object.keys(ramps).join(', ')}) on every build (${builds!.parts.join(', ')}): bare at rest, then with its marks (${builds!.parts.map((b) => `${b}: ${marked(b).join(', ')}`).join('; ')}), a wound open, in a fight. Painted, ×${BIG}.`,
      FRAMES,
    ],
    numbered(
      Object.keys(ramps).map((id) =>
        builds!.parts.flatMap((build) => {
          const colours = { ...bare(build).colours, [colour]: id };
          return [tried(`${colour} "${id}" on build "${build}", bare`, bare(build, { colours })), tried(`${colour} "${id}" on build "${build}", marked, a wound open, in a fight`, bare(build, { colours, marks: marked(build) }), { ...hurt(GRADE.wound), fight: true })];
        }),
      ),
    ),
  );
}

// 7. The measures: each of a build's (a row each), through its range and a step past each end, on the bare head.
write(
  '7-measures.png',
  [
    `every measure of every build (a row each), from a step under its range to a step over, on the bare head, the others at 0. Painted at rest, ×${BIG}. Past the range the rule refuses it (red).`,
    FRAMES,
  ],
  numbered(
    builds!.parts.flatMap((build) =>
      Object.entries(FACES.parts[builds!.kind]![build]!.measures ?? {}).map(([name, m]) =>
        Array.from({ length: m.range[1] - m.range[0] + 3 }, (_, k) => m.range[0] - 1 + k).map((v) => tried(`build "${build}", "${name}" at ${v} (range ${m.range[0]} to ${m.range[1]}, the pick's ${m.pick ? `${m.pick[0]} to ${m.pick[1]}` : '0'})`, bare(build, { measures: { [name]: v } }))),
      ),
    ),
  ),
);

// 8. A head with no hair: each build bare of hair and marks (a row each), painted; by the torch from each side; its
// relief alone; bound; with a grave wound, pale; and with each pair of ears.
/** A face's relief alone: each pixel grey by how far it stands out, the nearest white. */
function reliefOf(f: Face): Uint8ClampedArray {
  const { height } = faceRelief(f);
  const most = Math.max(...height);
  const rgba = new Uint8ClampedArray(height.length * 4);
  height.forEach((v, i) => v > 0 && rgba.set([(v / most) * 255, (v / most) * 255, (v / most) * 255, 255], i * 4));
  return rgba;
}
const east = lit({ x: stand.x + (stand.x - torch.x), y: torch.y });
const bald = (build: string, more: Partial<Recipe> = {}): Recipe => without(without(bare(build, more), 'hair'), 'headgear');
const ears = KINDS.find((k) => k.kind === 'ears')!.parts;
write(
  '8-bald.png',
  [
    `each build (a row each: ${builds!.parts.join(', ')}) with no hair or headgear and no marks: painted at rest; by the torch from the picture's left; by it from the picture's right; its relief alone (each pixel grey by how far it stands out, the nearest white); a wound bound (the linen round the brow); a grave wound, open (pale); then with each pair of ears (${ears.join(', ')}). ×${BIG}.`,
    'The torch: as on the seeds sheet, two tiles to one side of them, level with them, steady. ' + FRAMES,
  ],
  numbered(
    builds!.parts.map((build) => {
      const f = face(bald(build));
      const plain = (rgba: Uint8ClampedArray, note: string): Cell => ({ picture: picture(rgba), scale: BIG, note: `build "${build}", no hair: ${note}` });
      return [
        tried(`build "${build}", no hair`, bald(build)),
        plain(lightFace(f, faceRelief(f), 0, true, stand, world), "by the torch from the picture's left"),
        plain(lightFace(f, faceRelief(f), 0, true, stand, east), "by the torch from the picture's right"),
        plain(reliefOf(f), 'its relief alone'),
        tried(`build "${build}", no hair, a wound bound`, bald(build), hurt(GRADE.wound, true)),
        tried(`build "${build}", no hair, a grave wound open`, bald(build), hurt(GRADE.grave)),
        ...ears.map((id) => tried(`build "${build}", no hair, ears "${id}"`, bald(build, { parts: { ...bare(build).parts, ears: id } }))),
      ];
    }),
  ),
);

// 9. What lies on skin, on every skin (a row each): on a head with no hair, each mark alone on a build it fits;
// stubble; a sore eye; a grave wound bound (pale, no blood over it); dead.
const onSkin: { what: string; build: string; more?: Partial<Recipe>; over?: Partial<Face> }[] = [
  { what: 'no marks', build: 'lean' },
  ...marks.map((mark) => {
    // On the first build the rule allows it on alone; a mark no build takes alone goes on the first all the same.
    const build = builds!.parts.find((b) => !refused(FACES, bald(b, { marks: [mark] })).length) ?? builds!.parts[0]!;
    return { what: `the mark "${mark}"`, build, more: { marks: [mark] } };
  }),
  { what: 'stubble', build: 'heavy', more: { parts: { ...bare('heavy').parts, 'facial hair': 'stubble' } } },
  { what: 'a wound, bound: the eye swelling', build: 'fine', over: hurt(GRADE.wound, true) },
  { what: 'a grave wound, bound: the eye swollen shut, pale', build: 'heavy', over: hurt(GRADE.grave, true) },
  { what: 'dead', build: 'lean', over: { down: true, dead: true } },
];
write(
  '9-skins.png',
  [
    `what lies on skin, on every skin (a row each: ${Object.keys(FACES.ramps.skin!).join(', ')}), on heads with no hair: ${onSkin.map((c) => `${c.what} (${c.build})`).join('; ')}. Painted, ×${BIG}.`,
    'Every one of them is painted from the skin it is on: a step of that skin, tinted. ' + FRAMES,
  ],
  numbered(
    Object.keys(FACES.ramps.skin!).map((skin) =>
      onSkin.map(({ what, build, more, over }) => tried(`skin "${skin}", build "${build}", no hair, ${what}`, bald(build, { ...more, colours: { ...bare(build).colours, skin } }), over)),
    ),
  ),
);

// 10. Headgear over hair: every headgear over every hair and over none (a row each), on every build (a group of
// four columns each), on the build's own person, marks and all: at rest; a wound bound; a grave wound open (pale,
// the eye swollen shut); by the torch from the picture's left.
const [hairs, gear] = [KINDS.find((k) => k.kind === 'hair')!.parts, KINDS.find((k) => k.kind === 'headgear')!.parts];
const worn = (build: string, headgear: string, hair: string | undefined): Recipe => {
  const own = without(tryOn(build, 'headgear', headgear), 'hair');
  return hair ? { ...own, parts: { ...own.parts, hair } } : own;
};
write(
  '10-headgear.png',
  [
    `every headgear (${gear.join(', ')}) over every hair and none (${[...hairs, 'none'].join(', ')}; a row each, the first headgear's rows first) on every build (a group of four columns each: ${builds!.parts.join(', ')}), on that build's own person, marks and all: at rest; a wound bound; a grave wound open; by the torch from the picture's left. Painted but for the last, ×${BIG}.`,
    'The torch: as on the seeds sheet. ' + FRAMES,
  ],
  numbered(
    gear.flatMap((headgear) =>
      [...hairs, undefined].map((hair) =>
        builds!.parts.flatMap((build) => {
          const look = worn(build, headgear, hair);
          const what = `headgear "${headgear}" over ${hair ? `hair "${hair}"` : 'no hair'} on build "${build}"`;
          const f = face(look);
          return [
            tried(what, look),
            tried(`${what}, a wound bound`, look, hurt(GRADE.wound, true)),
            tried(`${what}, a grave wound open`, look, hurt(GRADE.grave)),
            { picture: picture(lightFace(f, faceRelief(f), 0, true, stand, world)), scale: BIG, note: `${what}: by the torch from the picture's left` },
          ];
        }),
      ),
    ),
  ),
);

// 11. Facial hair. Each degree and none (a pair of columns each) on each build's bare head, no hair, headgear, or
// marks (a row each): painted and by the torch from the picture's left; then by the torch from its right and its
// relief alone. Then, a sheet a degree, each build in every hair colour on the lightest skin and on the darkest.
const degrees = KINDS.find((k) => k.kind === 'facial hair')!.parts;
/** `build`'s bare head, no hair or headgear and no marks, with `degree` of facial hair or none, in `colours` over its own. */
const grown = (build: string, degree: string | undefined, colours: Recipe['colours'] = {}): Recipe => {
  const clean = without(bald(build), 'facial hair');
  return { ...clean, parts: degree ? { ...clean.parts, 'facial hair': degree } : clean.parts, colours: { ...clean.colours, ...colours } };
};
const HOW = { painted: 'painted at rest', left: "by the torch from the picture's left", right: "by the torch from the picture's right", relief: 'its relief alone (each pixel grey by how far it stands out, the nearest white)' };
/** Two sheets of the same people, a pair of columns each: painted and by the torch from the left (`file`), then by the torch from the right and the relief alone (`file`-relief). */
function inLight(file: string, about: string, people: { what: string; look: Recipe }[][]): void {
  for (const [to, views] of [[`${file}.png`, ['painted', 'left']], [`${file}-relief.png`, ['right', 'relief']]] as const) {
    write(
      to,
      [`${about}: ${views.map((v) => HOW[v]).join('; ')}. ×${BIG}.`, 'The torch: as on the seeds sheet, two tiles to one side of them, level with them, steady. ' + FRAMES],
      numbered(
        people.map((row) =>
          row.flatMap(({ what, look }) => {
            const f = face(look);
            return views.map((view): Cell => {
              if (view === 'painted') return tried(what, look);
              const rgba = view === 'relief' ? reliefOf(f) : lightFace(f, faceRelief(f), 0, true, stand, view === 'left' ? world : east);
              return { picture: picture(rgba), scale: BIG, note: `${what}: ${HOW[view]}` };
            });
          }),
        ),
      ),
    );
  }
}
inLight(
  '11-facial-hair',
  `facial hair in degrees (a pair of columns each: none, ${degrees.join(', ')}) on every build (a row each: ${builds!.parts.join(', ')}), on the bare head with no hair, headgear, or marks`,
  builds!.parts.map((build) => [undefined, ...degrees].map((degree) => ({ what: `${degree ?? 'no facial hair'} on build "${build}"`, look: grown(build, degree) }))),
);
const tones = Object.keys(FACES.ramps.hair!);
const skins = Object.keys(FACES.ramps.skin!);
const ends = [skins[0]!, skins.at(-1)!];
for (const degree of degrees) {
  write(
    `11-colours-${degree}.png`,
    [
      `facial hair "${degree}" on every build (a row each: ${builds!.parts.join(', ')}) in every hair colour (${tones.join(', ')}), on the lightest skin (${ends[0]}: the first six columns) and the darkest (${ends[1]}: the last six). The bare head, no hair, headgear, or marks. Painted at rest, ×${BIG}.`,
      FRAMES,
    ],
    numbered(builds!.parts.map((build) => ends.flatMap((skin) => tones.map((hair) => tried(`${degree} on build "${build}", skin "${skin}", hair "${hair}"`, grown(build, degree, { skin, hair })))))),
  );
}

// 12. A bearded and a moustached person, each through every state: Aldith's own recipe with a beard, and Bram's with
// a moustache in place of his stubble (each still has their marks).
for (const [file, who, degree] of [['12-bearded.png', 'aldith', 'beard'], ['12-moustached.png', 'bram', 'moustache']] as const) {
  const look: Recipe = { ...THREE[who], parts: { ...THREE[who].parts, 'facial hair': degree } };
  const faults = faultsOf(look);
  const no = refused(FACES, look);
  write(file, [`${name(who)}'s own recipe with facial hair "${degree}": ${STATES}`, ...(no.length ? [`The fit rule refuses it: ${no.join('; ')}.`] : []), ...(faults.length ? [`It cannot be a whole face: ${faults.join('; ')}.`] : []), `Recipe: ${json(look)}`], states(look));
}

// 13. Age. The marks of age (sunken cheeks, age lines), none, each, and both (a pair of columns each) on each
// build's bare head, clean-shaven (a row each), as the facial hair is shown; and an old person through every state:
// Aldith's own recipe with grey hair and both.
const AGE = ['sunken cheeks', 'age lines'];
inLight(
  '13-age',
  `the marks of age (a pair of columns each: none, ${AGE.join(', ')}, both) on every build (a row each: ${builds!.parts.join(', ')}), on the bare head with no hair, headgear, facial hair, or other marks`,
  builds!.parts.map((build) => [[], ...AGE.map((mark) => [mark]), AGE].map((marks) => ({ what: `${marks.join(' and ') || 'no marks'} on build "${build}"`, look: { ...grown(build, undefined), marks } }))),
);
{
  const look: Recipe = { ...THREE.aldith, marks: marks.filter((m) => AGE.includes(m) || THREE.aldith.marks.includes(m)), colours: { ...THREE.aldith.colours, hair: 'grey' } };
  const [faults, no] = [faultsOf(look), refused(FACES, look)];
  write('13-old.png', [`An old person, Aldith's own recipe with grey hair, sunken cheeks, and age lines: ${STATES}`, ...(no.length ? [`The fit rule refuses it: ${no.join('; ')}.`] : []), ...(faults.length ? [`It cannot be a whole face: ${faults.join('; ')}.`] : []), `Recipe: ${json(look)}`], states(look));
}

// 14. The heads beside each other, from the narrowest to the widest, one plain person on each (the same nose, brows,
// eyes, mouth, ears, collar, and colours: only the build differs): bare; by the torch from the picture's left; its
// relief alone; then in every hair, under the cap, under the cap over loose hair, in the band over scraped hair, and
// bearded. Each row twice: at the size the game plays a face, then enlarged.
const BY_WIDTH = ['fine', 'oval', 'lean', 'heavy', 'square'];
const heads = [...BY_WIDTH.filter((b) => builds!.parts.includes(b)), ...builds!.parts.filter((b) => !BY_WIDTH.includes(b))];
const plain = (build: string, on: Recipe['parts'] = {}): Recipe => ({ parts: { build, ears: 'plain', nose: 'straight', dress: 'quilted', brows: 'level', eyes: 'common', mouth: 'small', ...on }, marks: [], colours: { skin: 'weathered', hair: 'brown', eyes: 'hazel' } });
const WORN: [string, Recipe['parts']][] = [
  ...hairs.map((hair): [string, Recipe['parts']] => [`hair "${hair}"`, { hair }]),
  ['headgear "cap"', { headgear: 'cap' }],
  ['headgear "cap" over hair "loose"', { hair: 'loose', headgear: 'cap' }],
  ['headgear "band" over hair "scraped"', { hair: 'scraped', headgear: 'band' }],
  ['facial hair "beard", no hair', { 'facial hair': 'beard' }],
];
write(
  '14-heads.png',
  [
    `the heads beside each other, narrowest to widest (a row each: ${heads.join(', ')}), one plain person on each, only the build differing: no hair; by the torch from the picture's left; its relief alone; then ${WORN.map(([what]) => what).join('; ')}. The rows twice: at the game's size (×${PLAYED}), then enlarged (×${BIG}). Painted but for the second and third columns.`,
    `The person: ${json(plain('<build>'))}. The torch: as on the seeds sheet. ` + FRAMES,
  ],
  numbered(
    [PLAYED, BIG].flatMap((scale) =>
      heads.map((build) => {
        const f = face(plain(build));
        const shown = (rgba: Uint8ClampedArray, how: string): Cell => ({ picture: picture(rgba), scale, note: `build "${build}", no hair: ${how}, ×${scale}` });
        return [
          { ...tried(`build "${build}", no hair, ×${scale}`, plain(build)), scale },
          shown(lightFace(f, faceRelief(f), 0, true, stand, world), "by the torch from the picture's left"),
          shown(reliefOf(f), 'its relief alone'),
          ...WORN.map(([what, on]) => ({ ...tried(`build "${build}", ${what}, ×${scale}`, plain(build, on)), scale })),
        ];
      }),
    ),
  ),
);

// 15. The heads of hair. Every hair and none (a pair of columns each) on every head (a row each, narrowest to
// widest), on the plain person of sheet 14: painted and by the torch from the picture's left; then by the torch from
// its right and its relief alone. Then every hair in every hair colour, on the lightest skin and the darkest, on the
// oval head. Then every hair and none on every head at the size the game plays a face, painted, and the same as
// outlines alone: what tells one person from another across the room.
const tops = [undefined, ...hairs];
inLight(
  '15-hair',
  `every hair and none (a pair of columns each: none, ${hairs.join(', ')}) on every build (a row each: ${heads.join(', ')}), on one plain person (as on the heads sheet), no headgear`,
  heads.map((build) => tops.map((hair) => ({ what: `${hair ? `hair "${hair}"` : 'no hair'} on build "${build}"`, look: plain(build, hair ? { hair } : {}) }))),
);
write(
  '15-hair-colours.png',
  [
    `every hair (a row each: ${hairs.join(', ')}) in every hair colour (${tones.join(', ')}), on the lightest skin (${ends[0]}: the first six columns) and the darkest (${ends[1]}: the last six), on the oval head's plain person. Painted at rest, ×${BIG}.`,
    FRAMES,
  ],
  numbered(hairs.map((hair) => ends.flatMap((skin) => tones.map((tone) => tried(`hair "${hair}" in "${tone}" on skin "${skin}"`, { ...plain('oval', { hair }), colours: { ...plain('oval').colours, skin, hair: tone } }))))),
);
/** A face's outline alone: every pixel of it one flat light grey. */
function outlineOf(f: Face): Uint8ClampedArray {
  const rgba = still(f).slice();
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3]) rgba.set([226, 226, 226], i);
  return rgba;
}
write(
  '15-hair-played.png',
  [
    `every hair and none (a column each: none, ${hairs.join(', ')}) on every build (a row each: ${heads.join(', ')}) at the size the game plays a face (×${PLAYED}), on the plain person: painted; then the same rows as outlines alone (everything that is the person one flat grey).`,
  ],
  numbered(
    [false, true].flatMap((flat) =>
      heads.map((build) =>
        tops.map((hair): Cell => {
          const f = face(plain(build, hair ? { hair } : {}));
          return { picture: picture(flat ? outlineOf(f) : still(f)), scale: PLAYED, note: `${hair ? `hair "${hair}"` : 'no hair'} on build "${build}", ${flat ? 'its outline alone' : 'painted'}, ×${PLAYED}` };
        }),
      ),
    ),
  ),
);

// 16. The noses beside each other: every nose (a pair of columns each) on every head (a row each), on the plain
// person with no hair: painted and by the torch from the picture's left; then by the torch from its right and its
// relief alone.
inLight(
  '16-noses',
  `every nose (a pair of columns each: ${noses.join(', ')}) on every build (a row each: ${heads.join(', ')}), on one plain person (as on the heads sheet), no hair`,
  heads.map((build) => noses.map((nose) => ({ what: `nose "${nose}" on build "${build}"`, look: plain(build, { nose }) }))),
);

// 17. Women's faces (SPEC 12.8, "Women's faces"): people put together by hand from the parts drawn for them, not
// picked. First the page of them: each at the game's size and enlarged, painted and by the torch from each side.
// Then the parts' worth: one person on each head with the old parts, with the cast, the eyes, the brows, and the
// mouth changed one at a time, and with all four; and Aldith and Ivaine as they are beside themselves with the four.
// Then the cast alone on each bare head it is drawn for, as the hair is shown. Then the four on every skin, in three
// moods and by the torch. Then two of the women through every state.
const SOFT: Recipe['parts'] = { cast: 'soft', eyes: 'lashed', brows: 'arched', mouth: 'bowed' };
/** A woman made by hand: the four parts on `build`, with `on` over them (a part `undefined` is left off). */
const woman = (build: string, on: Record<string, string | undefined>, colours: Recipe['colours'], marks: string[] = [], measures?: Recipe['measures']): Recipe => {
  const parts = Object.fromEntries(Object.entries({ build, ears: 'plain', nose: 'straight', dress: 'quilted', ...SOFT, ...on }).filter(([, id]) => id !== undefined)) as Recipe['parts'];
  // The parts in the set's order, as a recipe from the desk has them.
  const look: Recipe = { parts: Object.fromEntries(KINDS.filter(({ kind }) => parts[kind] !== undefined).map(({ kind }) => [kind, parts[kind]!])), marks, colours };
  return measures ? { ...look, measures } : look;
};
const WOMEN: { name: string; look: Recipe }[] = [
  { name: 'Maren', look: woman('oval', { hair: 'knot', nose: 'button' }, { skin: 'pale', hair: 'red', eyes: 'green' }) },
  { name: 'Sefa', look: woman('fine', { hair: 'loose', dress: 'open' }, { skin: 'olive', hair: 'black', eyes: 'dark' }) },
  { name: 'Odile', look: woman('oval', { hair: 'braid', nose: 'button', dress: 'open' }, { skin: 'brown', hair: 'black', eyes: 'brown' }) },
  { name: 'Hild', look: woman('fine', { hair: 'knot', nose: 'button' }, { skin: 'weathered', hair: 'fair', eyes: 'blue' }, ['scar']) },
  { name: 'Wenna', look: woman('oval', { hair: 'loose', headgear: 'band' }, { skin: 'weathered', hair: 'brown', eyes: 'hazel' }) },
  { name: 'Ysolt', look: woman('fine', { hair: 'braid' }, { skin: 'dark', hair: 'black', eyes: 'dark' }) },
  { name: 'Gerda', look: woman('oval', { hair: 'scraped', dress: 'mail' }, { skin: 'weathered', hair: 'dark', eyes: 'grey' }, ['scar']) },
  { name: 'Aveline', look: woman('fine', { hair: 'curly', nose: 'button' }, { skin: 'pale', hair: 'brown', eyes: 'hazel' }, ['mole']) },
  { name: 'Brida', look: woman('oval', { hair: 'knot' }, { skin: 'weathered', hair: 'grey', eyes: 'blue' }, ['sunken cheeks', 'age lines']) },
  { name: 'Tamsin', look: woman('oval', { hair: 'bowl', nose: 'button' }, { skin: 'olive', hair: 'dark', eyes: 'green' }, ['burn']) },
  { name: 'Linnet', look: woman('fine', { nose: 'button', headgear: 'band', dress: 'open' }, { skin: 'brown', hair: 'black', eyes: 'dark' }) },
  { name: 'Rohese', look: woman('oval', { hair: 'cropped', nose: 'broken' }, { skin: 'pale', hair: 'fair', eyes: 'grey' }, ['wart']) },
];
/** `look` painted and by the torch from each side, at `scale`. */
const threeWays = (who: string, look: Recipe, scale: number, n?: number): Cell[] => {
  const f = face(look);
  const label = n === undefined ? {} : { label: String(n) };
  return [
    { ...tried(`${who}, painted, ×${scale}`, look), scale, ...label },
    { picture: picture(lightFace(f, faceRelief(f), 0, true, stand, world)), scale, ...label, note: `${who}, by the torch from the picture's left, ×${scale}` },
    { picture: picture(lightFace(f, faceRelief(f), 0, true, stand, east)), scale, ...label, note: `${who}, by the torch from the picture's right, ×${scale}` },
  ];
};
const womenRows: Cell[][] = [];
for (let k = 0; k < WOMEN.length; k += 2) womenRows.push(WOMEN.slice(k, k + 2).flatMap(({ name: who, look }, j) => [...threeWays(who, look, PLAYED, k + j + 1), ...threeWays(who, look, BIG, k + j + 1)]));
write(
  '17-women.png',
  [
    `${WOMEN.length} women put together by hand (recipes written for the sheet, not picked), two a row; each six times: painted, by the torch from the picture's left, and by it from the picture's right, at the game's size (×${PLAYED}), then the same three enlarged (×${BIG}). Each person's number is over each of their six.`,
    'The torch: as on the seeds sheet. ' + FRAMES + ' Who each is, after the cells.',
  ],
  womenRows,
);
WOMEN.forEach(({ name: who, look }, k) => list.push(`woman ${k + 1}, ${who}: ${json(look)}`, `  on the face desk: face-desk.html#${new URLSearchParams([...Object.entries(look.parts).map(([kind, id]) => [`part.${kind}`, id]), ...look.marks.map((m) => ['mark', m]), ...Object.entries(look.colours).map(([c, id]) => [`colour.${c}`, id]), ...Object.entries(look.measures ?? {}).map(([m, v]) => [`measure.${m}`, String(v)])]).toString()}`));

// The parts' worth. A plain person on each head the cast is drawn for, in loose hair, with the parts there were
// (the slight brows, the common eyes, the small mouth); then the cast, the eyes, the brows, and the mouth each
// changed alone; then all four. And Aldith and Ivaine: as they are, and with the four.
const casts = builds!.parts.filter((build) => !refused(FACES, { parts: { build, cast: 'soft' }, marks: [], colours: {} }).length);
const before = (build: string): Recipe => ({ parts: { build, ears: 'plain', nose: 'straight', dress: 'quilted', hair: 'loose', brows: 'slight', eyes: 'common', mouth: 'small' }, marks: [], colours: { skin: 'weathered', hair: 'brown', eyes: 'hazel' } });
const withParts = (look: Recipe, on: Recipe['parts']): Recipe => {
  const parts = { ...look.parts, ...on };
  return { ...look, parts: Object.fromEntries(KINDS.filter(({ kind }) => parts[kind] !== undefined).map(({ kind }) => [kind, parts[kind]!])) };
};
const WORTH: [string, Recipe['parts']][] = [['the parts there were', {}], ...Object.entries(SOFT).map(([kind, id]): [string, Recipe['parts']] => [`${kind} "${id}"`, { [kind]: id }]), ['all four', SOFT]];
const subjects: { who: string; looks: [string, Recipe][] }[] = [
  ...heads.filter((b) => casts.includes(b)).map((build) => ({ who: `a plain person on build "${build}", in loose hair`, looks: WORTH.map(([what, on]): [string, Recipe] => [what, withParts(before(build), on)]) })),
  ...(['aldith', 'ivaine'] as const).map((who) => ({ who: name(who), looks: [['as they are', THREE[who]], ...(casts.includes(THREE[who].parts.build!) ? [['with the four', withParts(THREE[who], SOFT)] as [string, Recipe]] : []), ['with the eyes, the brows, and the mouth (no cast)', withParts(THREE[who], { eyes: SOFT.eyes!, brows: SOFT.brows!, mouth: SOFT.mouth! })]] as [string, Recipe][] })),
];
write(
  '17-parts.png',
  [
    `what each part is worth. A row a person: ${subjects.map((s) => s.who).join('; ')}. A pair of columns each (painted; by the torch from the picture's left): for the plain people, ${WORTH.map(([what]) => what).join('; ')}; for Aldith and Ivaine, as they are, then with the new parts. The rows twice: at the game's size (×${PLAYED}), then enlarged (×${BIG}).`,
    `The plain person: ${json(before('<build>'))}. The torch: as on the seeds sheet. ` + FRAMES,
  ],
  numbered([PLAYED, BIG].flatMap((scale) => subjects.map(({ who, looks }) => looks.flatMap(([what, look]) => threeWays(`${who}, ${what}`, look, scale).slice(0, 2))))),
);

// The cast alone, on the bare head.
inLight(
  '17-cast',
  `the cast of a head (a pair of columns each: none, ${KINDS.find((k) => k.kind === 'cast')!.parts.join(', ')}) on every build it is drawn for (a row each: ${heads.filter((b) => casts.includes(b)).join(', ')}), on one plain person (as on the heads sheet), no hair`,
  heads.filter((b) => casts.includes(b)).map((build) => [undefined, ...KINDS.find((k) => k.kind === 'cast')!.parts].map((cast) => ({ what: `${cast ? `cast "${cast}"` : 'no cast'} on build "${build}"`, look: withParts(plain(build), cast ? { cast } : {}) }))),
);

// The four on every skin: a bare head and one in hair, in three moods, speaking, and by the torch from each side.
const onSkins = [woman('oval', { nose: 'button' }, {}), woman('fine', { hair: 'loose' }, {})];
write(
  '17-skins.png',
  [
    `the four parts (${Object.entries(SOFT).map(([kind, id]) => `${kind} "${id}"`).join(', ')}) on every skin (a row each: ${skins.join(', ')}), on two people (the oval head bare, the fine head in loose hair; six columns each): no opinion, thinks well, has had enough, speaking, by the torch from the picture's left, by it from the picture's right. Painted but for the last two of each six, ×${BIG}.`,
    'The lips, the lids, and the warmth of the cheek are painted from the skin they are on. The torch: as on the seeds sheet. ' + FRAMES,
  ],
  numbered(
    skins.map((skin) =>
      onSkins.flatMap((one) => {
        const look: Recipe = { ...one, colours: { skin, hair: skin === 'pale' ? 'fair' : skin === 'weathered' ? 'red' : 'black', eyes: skin === 'pale' ? 'blue' : 'brown' } };
        const who = `skin "${skin}", build "${look.parts.build}"`;
        return [tried(`${who}, no opinion`, look), tried(`${who}, thinks well`, look, { mood: 'well' }), tried(`${who}, has had enough`, look, { mood: 'sour' }), tried(`${who}, speaking`, look, { speaks: true }), ...threeWays(who, look, BIG).slice(1)];
      }),
    ),
  ),
);

// 18. Two of the women through every state.
for (const [i, k] of [0, 2].entries()) {
  const { name: who, look } = WOMEN[k]!;
  const [faults, no] = [faultsOf(look), refused(FACES, look)];
  write(`18-woman-${i + 1}.png`, [`${who}, one of the women of sheet 17: ${STATES}`, ...(no.length ? [`The fit rule refuses it: ${no.join('; ')}.`] : []), ...(faults.length ? [`It cannot be a whole face: ${faults.join('; ')}.`] : []), `Recipe: ${json(look)}`], states(look));
}

writeFileSync(resolve(out, 'list.txt'), `${list.join('\n')}\n`);
console.log(`list.txt; into ${out}`);
