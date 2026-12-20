// The face desk's content (SPEC 12.8, stage 2; the page is face-desk.html, its entry src/faceDesk.ts): the game's
// faces on `@html-games/faces/desk`, drawn, moved, and lit as the game draws them. Its parts, colours, and measures are
// content/faces's `FACES`, read as the page opens; its people are the three and a person from a seed. Each state a
// face can be in is a choice of four (the mood; in a fight, speaking, or struck; a hurt by grade, open or bound;
// standing, down, out cold, or dead). The light is the game's: a torch, a lantern, or a candle held at carried
// height, the pale's cold light, or none, put anywhere round the face in a room of the game's floor walled in its
// rock, the face looking out at the viewer, lit by `lightFace` as the page lights a face, with the game's own light
// numbers. A light is held steady (no flicker).

import type { DeskLight, FaceDeskContent, Look } from '@html-games/faces/desk';
import { type LightGrid, lightField } from '@html-games/light';
import type { LayerLight, ShareCache, SpriteLighting } from '@html-games/light/webgl';
import { GRADE, type Grade } from '../content/body.ts';
import { KINDS as TILES } from '../content/deep.ts';
import { PALE } from '../content/draw.ts';
import { FACES, personFrom, THREE } from '../content/faces/index.ts';
import { CAST_LOOK, EXPOSURE, FACE_LIGHT, FLAME_LOOK, FLAMES, SEE } from '../content/light.ts';
import { type Face, facePixels, faceRelief } from '../render/faces.ts';
import { lightFace } from './pictures.ts';

/** A struck face, moving, is struck again this often (ms), so the flinch comes round. */
const STRIKE_EVERY = 1600;

const NONE = { open: 0, bound: 0, bleeds: false } as const;
const HURTS = ['graze', 'wound', 'grave'] as const;

/** The face for a look: its id 1 while it moves or is struck (its own time to blink and glance), 2 held still. */
function faceFor(look: Look, struck: number): Face {
  const { mood, doing, hurt, body } = look.state;
  const [grade, how] = (hurt ?? 'none').split(' ') as [keyof typeof GRADE | 'none', 'open' | 'bound' | undefined];
  const g: Grade | 0 = grade === 'none' ? 0 : GRADE[grade];
  return {
    id: look.still && doing !== 'struck' ? 2 : 1,
    who: 'aldith',
    look: look.recipe,
    up: false,
    mood: mood === 'well' || mood === 'sour' ? mood : 'plain',
    seeing: 'well',
    marks: { head: NONE, leftArm: NONE, rightArm: NONE, body: g ? (how === 'bound' ? { open: 0, bound: g, bleeds: false } : { open: g, bound: 0, bleeds: true }) : NONE, leftLeg: NONE, rightLeg: NONE },
    pain: g,
    fight: doing === 'fight',
    struck,
    down: body === 'down' || body === 'cold' || body === 'dead',
    cold: body === 'cold',
    dead: body === 'dead',
    speaks: doing === 'speaks',
  };
}

const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.every((v, i) => v === b[i]);
/** Held still and struck: the first frame time from 1 s on at which the face, moving, is as it is at rest (no blink, no glance). */
const restAt = new WeakMap<object, number>();

/**
 * The face, and the frame time and calm `facePixels` is to draw it at: as the game draws it at `t`, moving; held still,
 * calm; held still and struck, the flinch's first frame at a time it is otherwise at rest (struck once, as `facePixels`
 * sees a count go up).
 */
function drawn(look: Look): { f: Face; t: number; calm: boolean } {
  if (look.state.doing !== 'struck') return { f: faceFor(look, 0), t: look.t, calm: look.still };
  if (!look.still) return { f: faceFor(look, 1 + Math.floor(look.t / STRIKE_EVERY)), t: look.t, calm: false };
  const rest = faceFor(look, 0);
  let t = restAt.get(look.recipe);
  if (t === undefined) {
    const at = facePixels(rest, 0, true);
    for (t = 1000; t < 120000 && !same(facePixels(rest, t, false), at); t += 20);
    restAt.set(look.recipe, t);
  }
  facePixels(rest, t, false);
  return { f: faceFor(look, 1), t, calm: false };
}

// The room a face is lit in: open floor walled in rock, the face in its middle looking south, out at the viewer.
const SIDE = 23;
const MID = 11;
const tile = (i: number) => TILES.find((k) => k.name === (i % SIDE === 0 || i < SIDE || i % SIDE === SIDE - 1 || i >= SIDE * (SIDE - 1) ? 'rock' : 'floor'))!;
const grid: LightGrid = {
  w: SIDE,
  h: SIDE,
  opaque: Uint8Array.from({ length: SIDE * SIDE }, (_, i) => (tile(i).opaque ? 1 : 0)),
  reflect: Uint8Array.from({ length: SIDE * SIDE }, (_, i) => tile(i).reflect),
};
const stand = { x: MID, y: MID, dx: 0, dy: 1 };
const cache: ShareCache = new Map();

/** Each kind of light: its light for the layer, where it is set (its position filled in by `worldOf`). */
const SOURCES: Record<string, Omit<LayerLight, 'x' | 'y'>> = {
  torch: { z: FLAMES.torch.held * FLAME_LOOK.raised.carried, size: FLAMES.torch.size, color: FLAMES.torch.color, power: FLAMES.torch.power, radius: FLAMES.torch.radius, flicker: 1 },
  lantern: { z: FLAMES.lantern.held * FLAME_LOOK.raised.carried, size: FLAMES.lantern.size, color: FLAMES.lantern.color, power: FLAMES.lantern.power, radius: FLAMES.lantern.radius, flicker: 1 },
  candle: { z: FLAMES.candle.held * FLAME_LOOK.raised.carried, size: FLAMES.candle.size, color: FLAMES.candle.color, power: FLAMES.candle.power, radius: FLAMES.candle.radius, flicker: 1 },
  // As render/cast.ts hands the layer the pale's light: no flame to see, no halo.
  pale: { z: CAST_LOOK.pale.z, size: 0.05, halo: 0, color: CAST_LOOK.pale.color, power: PALE.light.power, radius: PALE.light.radius },
};

let world: { key: string; lit: SpriteLighting } | null = null;
/** The room lit by `light`: the sim's field from its tile, the layer's light where it is. */
function worldOf(light: DeskLight): SpriteLighting {
  const kind = SOURCES[light.kind];
  const turn = (light.around * Math.PI) / 180;
  const x = MID + 0.5 + light.far * Math.sin(turn);
  const y = MID + 0.5 + light.far * Math.cos(turn);
  const key = `${light.kind} ${x} ${y}`;
  if (world?.key !== key) {
    const lights: LayerLight[] = kind ? [{ ...kind, x, y }] : [];
    const sources = kind ? [{ x: Math.floor(x), y: Math.floor(y), power: kind.power, radius: kind.radius }] : [];
    world = { key, lit: { grid, field: lightField(grid, sources), lights, see: SEE, exposure: EXPOSURE, glint: FACE_LIGHT.glint, cache } };
  }
  return world.lit;
}

const titled = (w: string) => w[0]!.toUpperCase() + w.slice(1);

/** Half a Share's faces on the face desk. */
export const FACE_DESK: FaceDeskContent = {
  slug: 'half-a-share',
  title: 'Half a Share',
  set: FACES,
  // As the game plays a face at 1280 × 800 (ui/screen.ts `layoutOf`), on the strips' dark.
  played: 3,
  ground: '#000',
  people: Object.entries(THREE).map(([id, recipe]) => ({ id, label: titled(id), recipe })),
  personFrom,
  states: [
    { id: 'mood', label: 'mood', options: [{ id: 'plain', label: 'no opinion' }, { id: 'well', label: 'thinks well of you' }, { id: 'sour', label: 'has had enough' }] },
    { id: 'doing', label: 'doing', options: [{ id: 'nothing', label: 'nothing' }, { id: 'fight', label: 'in a fight' }, { id: 'speaks', label: 'speaking (an order)' }, { id: 'struck', label: 'struck (the flinch)' }] },
    { id: 'hurt', label: 'hurt', options: [{ id: 'none', label: 'not hurt' }, ...(['open', 'bound'] as const).flatMap((how) => HURTS.map((g) => ({ id: `${g} ${how}`, label: `a ${g}, ${how}` })))] },
    { id: 'body', label: 'body', options: [{ id: 'standing', label: 'standing' }, { id: 'down', label: 'down' }, { id: 'cold', label: 'out cold' }, { id: 'dead', label: 'dead' }] },
  ],
  lights: [
    { id: 'torch', label: 'torch' },
    { id: 'lantern', label: 'lantern' },
    { id: 'candle', label: 'candle' },
    { id: 'pale', label: 'the pale' },
    { id: 'dark', label: 'none (dark)' },
  ],
  far: { least: 0.5, most: 9, step: 0.5, start: 2, unit: 'tiles' },
  paint(look) {
    const { f, t, calm } = drawn(look);
    return facePixels(f, t, calm);
  },
  lit(look, light) {
    const { f, t, calm } = drawn(look);
    return lightFace(f, faceRelief(f), t, calm, stand, worldOf(light));
  },
  height: (look) => faceRelief(drawn(look).f).height,
};
