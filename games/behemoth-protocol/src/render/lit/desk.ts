import type { DeskContent, DeskEntry, DeskFamily, DeskLamp } from '@html-games/light/desk';
import type { BiomeId } from '../../content/biomes';
import { CHASSIS, type ChassisId } from '../../content/chassis';
import { ARMOR_KINDS, type ArmorKind } from '../../content/upgrades';
import { LIGHT } from '../../content/tuning';
import { hashSeed } from '../../sim/rng';
import { sunOf } from '../light/lights';
import { lookPalette, type Look } from '../looks';
import { BH, ENEMY_ART, TURRET_BARREL } from '../oldPictures/placeholder';
import { CLUMP, TILE } from '../views/tileFrames';
import { armorKeys, armorSet, hullPlates } from './armor';
import { FAMILIES } from './families';
import { BASE_FRAME, type LitFamily } from './family';
import { litPicture, litSheet, rockChoice, rocksFor, rockSheet, stepSheet, stepsFor } from './index';
import { rockSteps } from './terrain/rock';
import { rgbaOf, type LitPicture } from './picture';

/**
 * What Behemoth hands the light package's picture desk (`@html-games/light/desk`; pictures.html,
 * src/pictureDesk.ts; FEATURES §1 "The picture desk"): the registry's families in its order, their
 * pictures, and the light's numbers read from `LIGHT`, so the desk lights a picture as a battle
 * does. Pure: the page opens the desk on it.
 *
 * A picture is named as the proof's patterns name it: a boot key (`bh_hull`), a key and its frame
 * (`bh_tread#2`), or a terrain sheet's frame (`tiles#s.house.0.0.0`, `clumps#t.birch.1`); one on a
 * family's own sheet by that sheet's key and its frame (`lit_cutting_temperate_spring#cut.floor.track.0`).
 */

/** The lamp the user drags: one of the hull's spotlights, or a vehicle's headlight. */
export type DeskLampKind = 'spotlight' | 'headlight';

/** A family with more pictures than this is split, by what its pictures are, into parts the desk lists one under another. */
const SPLIT_OVER = 60;

/**
 * What a picture is, for splitting a large family: its key or frame name up to its first number,
 * without a trailing number (`s.house.0.1.0.d` is `s.house`, `forest_flattened2` is
 * `forest_flattened`, `inf_3` is `inf_`); on a family's own sheet (`lit_…#frame`) its frame's, to
 * its second part at most (`cut.wall.shoulder.lo.w.0.1` is `cut.wall`, `dry_slab0` is `dry_slab`).
 */
function kindOf(name: string): string {
  // A frame named by numbers alone (the boulders' `<height>.<n>`), or by a letter and numbers (the steps' bands' `s03.0`), goes by its sheet's key, as a boot key's frame does.
  const own = /^lit_[^#]*#(?=\D\D)/.exec(name);
  const bare = own ? name.slice(own[0].length) : name.replace(/^(tiles|clumps)#/, '').replace(/#.*$/, '');
  const parts = bare.split('.');
  const first = parts.findIndex((s) => /^\d+$/.test(s));
  return (first < 0 ? parts : parts.slice(0, Math.max(1, first))).slice(0, own ? 2 : undefined).join('.').replace(/(.)\d+$/, '$1');
}

/** A family's pictures under boot keys, on the biome and look's two sheets, and on its own sheets. */
function entriesOf(family: LitFamily, biome: BiomeId, look: Look): DeskEntry[] {
  const entries: DeskEntry[] = [];
  for (const [key, pictures] of family.pictures?.() ?? []) {
    const frames: [string, LitPicture][] = pictures instanceof Map ? [...pictures] : Array.isArray(pictures) ? pictures.map((p, i) => [String(i), p]) : [[BASE_FRAME, pictures as LitPicture]];
    for (const [frame, picture] of frames) entries.push({ name: frame === BASE_FRAME ? key : `${key}#${frame}`, picture });
  }
  if (family.sheets) {
    const frames = family.sheets(biome, look, lookPalette(biome, look));
    for (const part of ['tiles', 'clumps'] as const) for (const [name, picture] of frames[part] ?? []) entries.push({ name: `${part}#${name}`, picture });
  }
  // Its own sheets' pictures for the biome and look (the dry wrecks, a cutting's pieces).
  for (const { key, frames } of family.own?.(biome, look) ?? []) for (const [name, picture] of frames) entries.push({ name: `${key}#${name}`, picture });
  return entries;
}

/**
 * The families as the desk lists them, in the registry's order under their titles. A family with
 * nothing lit (here, for a terrain family) is listed with no pictures and says so;
 * one with more than `SPLIT_OVER` pictures is listed in parts by what they are (`kindOf`), each
 * "<title>: <kind>"; the composed entries lead their family's list.
 */
export function deskFamilies(families: readonly LitFamily[], biome: BiomeId, look: Look): DeskFamily[] {
  return families.flatMap((family): DeskFamily[] => {
    const entries = [...(COMPOSED[family.id]?.(biome, look) ?? []), ...entriesOf(family, biome, look)];
    if (!entries.length) {
      const where = family.sheets || family.own ? ` in ${biome} ${look.id}` : '';
      return [{ name: `${family.title}: nothing lit${where}`, pictures: [] }];
    }
    if (entries.length <= SPLIT_OVER) return [{ name: family.title, pictures: entries }];
    const kinds = new Map<string, DeskEntry[]>();
    for (const e of entries) {
      const k = kindOf(e.name);
      kinds.set(k, [...(kinds.get(k) ?? []), e]);
    }
    return [...kinds].map(([k, pictures]) => ({ name: `${family.title}: ${k}`, pictures }));
  });
}

// ── Composed: things whose pictures only read together ─────────────────────────────────────────

/** A picture laid at (x, y), its top-left corner, in a frame shared by its fellows (any sign); turned over top to bottom if `flipY`, left to right if `flipX`. */
interface Part {
  readonly pic: LitPicture;
  readonly x: number;
  readonly y: number;
  readonly flipY?: boolean;
  readonly flipX?: boolean;
}

/** The rectangle that holds every part: its corner in the parts' frame, and its size. */
function boundsOf(parts: readonly Part[]): { x0: number; y0: number; w: number; h: number } {
  const x0 = Math.min(...parts.map((p) => Math.round(p.x)));
  const y0 = Math.min(...parts.map((p) => Math.round(p.y)));
  return { x0, y0, w: Math.max(...parts.map((p) => Math.round(p.x) + p.pic.w)) - x0, h: Math.max(...parts.map((p) => Math.round(p.y) + p.pic.h)) - y0 };
}

/** Each part's pixels that show, handed over in turn, the first part first: where in the part, and where in `bounds`. */
function lay(parts: readonly Part[], { x0, y0, w }: ReturnType<typeof boundsOf>, each: (pic: LitPicture, src: number, dst: number) => void): void {
  for (const p of parts) {
    for (let j = 0; j < p.pic.h; j++) {
      for (let i = 0; i < p.pic.w; i++) {
        const src = (p.flipY ? p.pic.h - 1 - j : j) * p.pic.w + (p.flipX ? p.pic.w - 1 - i : i);
        if (p.pic.rgba[src * 4 + 3] !== 0) each(p.pic, src, (Math.round(p.y) - y0 + j) * w + Math.round(p.x) - x0 + i);
      }
    }
  }
}

/**
 * Lit parts laid as a battle lays them: the colour of what is drawn last; the height of the
 * tallest. Open air under a part's top is kept where what stands beneath is lower than its
 * underside (the tower's head over its pad) and filled where it is not (the head on its legs).
 * The desk's picture carries no height for what stands under open air, so it is taken as the
 * ground: a little more light passes under the head over the pad than in a battle.
 */
function composeLit(parts: readonly Part[]): LitPicture {
  const b = boundsOf(parts);
  const n = b.w * b.h;
  const [rgba, height, under] = [new Uint8ClampedArray(n * 4), new Float32Array(n), new Float32Array(n)];
  lay(parts, b, (pic, src, dst) => {
    rgba.set(pic.rgba.subarray(src * 4, src * 4 + 4), dst * 4);
    const [h, u] = [pic.height[src]!, pic.under?.[src] ?? 0];
    if (h >= height[dst]!) {
      under[dst] = u > height[dst]! ? u : 0;
      height[dst] = h;
    } else if (h >= under[dst]!) under[dst] = 0;
  });
  return { w: b.w, h: b.h, rgba, height, ...(under.some((u) => u > 0) ? { under } : {}) };
}

/** A picture laid with its pivot (`ox`, `oy`: shares of its width and height, as Phaser's origin) at (x, y); nothing if there is no such picture. */
function at(pic: LitPicture | undefined, x: number, y: number, ox = 0.5, oy = 0.5, more: Partial<Part> = {}): Part[] {
  return pic ? [{ pic, x: x - ox * pic.w, y: y - oy * pic.h, ...more }] : [];
}

/**
 * The stock Class II as its view lays it (render/hulls/class2.ts, render/hulls/gunRig.ts): the two
 * tread pods (the right one turned over), the hull, the main turret on its pivot, and the stock
 * main gun's barrel out of it, the turret facing ahead. The plates are cut from the hull and lie
 * on it pixel for pixel, so they are left out; the other mounts are not laid.
 */
function stockHull(): DeskEntry[] {
  const composed = stockParts(litPicture);
  return composed ? [{ name: 'the stock Class II (composed)', picture: composeLit(composed) }] : [];
}

/** The stock Class II's parts, each as `get` gives it (null where one is missing); `plates`, laid on the hull, are a kind of armor's. */
function stockParts(get: (key: string, frame?: string) => LitPicture | undefined, plates: readonly LitPicture[] = []): Part[] | null {
  const c = CHASSIS.class2;
  const ring = c.turrets[0]!;
  const slot = c.hardpoints.find((h) => h.id === ring.slot)!;
  const barrel = TURRET_BARREL[c.loadout[slot.id as keyof typeof c.loadout] ?? '']?.key ?? 'bh_barrel';
  const parts: Part[] = [
    ...at(get('bh_tread', '0'), 0, -BH.treadOffset),
    ...at(get('bh_tread', '0'), 0, BH.treadOffset, 0.5, 0.5, { flipY: true }),
    ...at(get('bh_hull'), 0, 0),
    ...plates.flatMap((pic) => at(pic, 0, 0)),
    ...at(get(barrel), BH.barrelRoot + slot.mount.x, slot.mount.y, 0, 0.5),
    ...at(get('bh_turret'), ring.pivot.x, ring.pivot.y),
  ];
  return parts.length < 5 + plates.length ? null : parts;
}

/** The heavy laser tower, its head on its pad as its view lays it (render/views/unitViews.ts), facing ahead. */
function laserTower(): DeskEntry[] {
  const art = ENEMY_ART.laserTower;
  const head = art.turret!;
  const [body, top] = [litPicture(art.body), litPicture(head.key)];
  if (!body || !top) return [];
  return [{ name: 'the laser tower (composed)', picture: composeLit([...at(body, 0, 0), ...at(top, 0, 0, head.pivotX / head.w)]) }];
}

/**
 * Rock at its heights (render/views/rockHeights.ts), a stretch of a field laid by hand with the
 * heights the rule gives such masses, each digit a tile's level (`HEIGHTS.rock.levels`, 0 the
 * lowest): each mass at a stature of its own and broken up and down round it from tile to tile,
 * a middling one (mostly 3.4 to 6.2), a tall one (mostly 6.2 to 11), and a low one (2.3 to 4.6);
 * a small outcrop; and a wall along the field's edge on the left, tall and broken. Laid as the terrain view lays them: the gravel
 * tile, and over it the boulder its place and height are given (`rockChoice`), jittered and turned
 * as a battle does, and over the boulders the bands of the steps of two heights or more (`rockSteps`).
 * Then the look's boulders at every height but the middle one, and its steps' bands, which are made for
 * a battle in the look and listed nowhere else (the middle boulders are `lit_rocks`').
 */
export const MASSES = [
  '53.....132..',
  '45....3142..',
  '535...2413..',
  '34.....21...',
  '54..........',
  '43....534...',
  '55...35345..',
  '34...45535..',
  '53....345...',
  '45..........',
  '35..021...2.',
  '54..102.....',
];

function rockMasses(biome: BiomeId, look: Look): DeskEntry[] {
  const sheet = `${biome}_${look.id}`;
  const lit = litSheet(biome, look);
  const others = rocksFor(biome, look);
  const base = lit.tiles.get('rock_base');
  if (!base) return [];
  const parts: Part[] = [];
  MASSES.forEach((line, y) =>
    [...line].forEach((c, x) => {
      if (c !== '.') parts.push({ pic: base, x: x * TILE, y: y * TILE });
    }),
  );
  MASSES.forEach((line, y) =>
    [...line].forEach((c, x) => {
      if (c === '.') return;
      // As the terrain view's overlay: its tile (col, row) is (−y − 1, x), jittered and flipped by a hash of it.
      const h = hashSeed(-y - 1, x, 0xc1);
      const [px, py] = [Math.round((x + 0.5) * TILE) - CLUMP / 2 + (h & 3) - 2, Math.round((y + 0.5) * TILE) - CLUMP / 2 + ((h >> 2) & 3) - 2];
      const chosen = rockChoice(sheet, x, y, Number(c));
      const pic = chosen.key === rockSheet(sheet) ? others.get(chosen.frame) : litPicture(chosen.key, chosen.frame);
      if (pic) parts.push({ pic, x: px, y: py, flipX: ((h >> 4) & 1) === 1, flipY: chosen.flipY });
    }),
  );
  const bands = stepsFor(biome, look);
  const levelAt = (x: number, y: number) => {
    const c = MASSES[y]?.[x];
    return c === undefined || c === '.' ? -1 : Number(c);
  };
  MASSES.forEach((line, y) =>
    [...line].forEach((c, x) => {
      if (c === '.') return;
      // As the terrain view's steps, over the boulders: the tile beside it at (col + dc, row + dr) is a line up for each dc, a place along for each dr.
      for (const b of rockSteps(sheet, -y - 1, x, Number(c), (dc, dr) => levelAt(x + dr, y - dc))) {
        const pic = bands.get(b.frame);
        if (pic) parts.push({ pic, x: x * TILE + b.x, y: y * TILE + b.y, flipX: b.flipX, flipY: b.flipY });
      }
    }),
  );
  const boulders = [...others].map(([frame, picture]): DeskEntry => ({ name: `${rockSheet(sheet)}#${frame}`, picture }));
  const steps = [...bands].map(([frame, picture]): DeskEntry => ({ name: `${stepSheet(sheet)}#${frame}`, picture }));
  return [{ name: 'rock at its heights (composed)', picture: composeLit(parts) }, ...boulders, ...steps];
}

/**
 * By family id, the entries that lead it: things composed, and pictures made for a battle that no
 * family lists. Wanted and not made yet: a hull with all its stock mounts, the enemy's other
 * turreted kinds on their bodies, a building of several tiles.
 */
const COMPOSED: Readonly<Record<string, (biome: BiomeId, look: Look) => DeskEntry[]>> = { behemoth: stockHull, enemies: laserTower, rock: rockMasses };

// ── The kinds of armor ───────────────────────────────────────────────────────────────────────────

const KIND_NAMES: Record<ArmorKind, string> = { faceHardened: 'face-hardened', reactive: 'reactive', ablative: 'ablative' };

/**
 * Each hull's plates in each kind of armor (render/lit/armor.ts; docs/features/14-hull-art.md "Kinds of
 * armor on the plates"), a group a hull after the families: the hull in the four armors composed
 * (its plates laid on its body, its flank rows dressed; the Class II's stock hull as `stockHull` lays
 * it, on the kind's pods), then each kind's plates and wear frames and its side pieces' (pods, legs,
 * skirts, flank rows) and their wear, named `<kind>: <key>#<frame>`, made when the group is first opened.
 * Composite's own are in the hull's family.
 */
export function armorFamilies(): DeskFamily[] {
  return (Object.keys(CHASSIS) as ChassisId[]).map((chassis): DeskFamily => ({
    name: `Kinds of armor: ${CHASSIS[chassis].name}`,
    pictures: () => {
      const h = hullPlates(chassis);
      const platesIn = (kind?: ArmorKind) =>
        [...armorKeys(chassis)].filter((key) => key.includes('_plate_')).map((key) => (kind ? armorSet(chassis, kind).lit.get(key)!.get(BASE_FRAME)! : litPicture(key)!));
      const composed = [undefined, ...ARMOR_KINDS].map((kind): DeskEntry => {
        const plates = platesIn(kind);
        // The kind's side pieces where it has them (the pods, the body's flank rows), composite's for the rest.
        const get = (key: string, frame?: string) => (kind && armorSet(chassis, kind).lit.get(key)?.get(frame ?? BASE_FRAME)) || litPicture(key, frame);
        const body = h.sides.find((s) => s.pictures === h.body);
        const stock = chassis === 'class2' ? stockParts(get, plates) : null;
        const picture = composeLit(stock ?? [body ? get(body.key)! : h.body, ...plates].map((pic) => ({ pic, x: 0, y: 0 })));
        return { name: `${CHASSIS[chassis].name} in ${kind ? KIND_NAMES[kind] : 'composite'} armor (composed)`, picture };
      });
      const pictures = ARMOR_KINDS.flatMap((kind) =>
        [...armorSet(chassis, kind).lit].flatMap(([key, frames]) => [...frames].map(([frame, picture]): DeskEntry => ({ name: `${KIND_NAMES[kind]}: ${frame === BASE_FRAME ? key : `${key}#${frame}`}`, picture }))),
      );
      return [...composed, ...pictures];
    },
  }));
}

// ── The desk ─────────────────────────────────────────────────────────────────────────────────────

/** The lamp's numbers, from `LIGHT`: the hull's prow spotlight's, or the first headlit vehicle's. It lights all round (the desk's lamp is not a beam). */
function lampOf(kind: DeskLampKind): DeskLamp {
  const rgb = (c: readonly number[]) => [c[0]!, c[1]!, c[2]!] as const;
  if (kind === 'spotlight') {
    const l = LIGHT.lamps;
    return { z: l.prow.z, color: rgb(l.color), strength: l.strength, add: l.add, reach: l.prow.reach, shadows: true };
  }
  const l = LIGHT.headlights;
  return { z: Object.values(l.kinds)[0]!.z, color: rgb(l.color), strength: l.strength, add: l.add, reach: l.reach, shadows: true };
}

/**
 * Everything the desk is handed for a biome and look (the terrain's frames and the ground's tone
 * are that look's), a lamp, and `scale`, the whole screen pixels a game pixel is on this screen.
 */
export function pictureDesk(biome: BiomeId, look: Look, lamp: DeskLampKind, scale: number): DeskContent {
  const ground = rgbaOf(look.tones[0][0]);
  return {
    title: 'Behemoth Protocol',
    families: [...deskFamilies(FAMILIES, biome, look), ...armorFamilies()],
    top: LIGHT.top,
    times: Object.fromEntries((Object.keys(LIGHT.sun) as (keyof typeof LIGHT.sun)[]).map((t) => [t, sunOf(t)])),
    least: LIGHT.least,
    shadow: LIGHT.shadow,
    steps: LIGHT.steps,
    // The game's look.
    look: 'soft',
    lamp: lampOf(lamp),
    ground: [ground[0], ground[1], ground[2]],
    scale,
  };
}
