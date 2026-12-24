import type Phaser from 'phaser';
import { chooseRate, rendererFor, rendererOf, timeLight, type RateChoice } from '@html-games/light/machine';
import type { OpenFrame, OpenLight, OpenLine, Sun } from '@html-games/light/webgl';
import type { LampKind, LightCause, LightRate, LightRateCheck, Quality, TimeOfDay } from '../../config';
import { LIGHT } from '../../content/tuning';
import type { LightPilot } from './pilot';
import { chooseLight, TRIES, type LightChoice } from './lightChoice';
import { SAMPLES, type RateSource } from './rate';

/**
 * The page's light (SPEC §11.5; render/light/pilot.ts): the pilot, and the quality the page is at.
 * main.ts starts it before the game is made (`startLight`, then `checkLight`). There is a pilot at every quality: it
 * holds the lit pictures, as they are and lit once by a fixed light, and every view draws them
 * (`lightPilot`: the tower in plan, rides, stills). At full and low the pilot has a light layer and
 * a battle is lit by it each frame; at off, asked for or because the browser has no WebGL2, it has
 * none, the battle draws the pictures lit once, and nothing of the light is worked a frame; at off
 * because the start's check chose it (`checkLight`), the layer it was checked on is kept, unused,
 * for the lever. What must draw differently when the light is not worked asks `lightQuality()`.
 */
let pilot: LightPilot | null = null;
let asked: Quality = 'full';
/** What the start chose (`checkLight`), and whether the page is still at off by it (no lever since). */
let start: LightChoice | null = null;
let byItself = false;

/**
 * The page's light at `quality` (the page's setup's, full where none is asked for, until `checkLight`
 * chooses): the pilot's code is fetched (`load`) and made, with a light layer at full or low; where
 * one can't be made (no WebGL2) the page is at off, with no error.
 */
export async function startLight(quality: Quality, load: () => Promise<{ makeLight(worked: boolean): LightPilot }>): Promise<void> {
  pilot = (await load()).makeLight(quality !== 'off');
  asked = quality;
}

/**
 * The start's light check (render/light/lightChoice.ts; FEATURES §12 "The light chosen at the start"),
 * after `startLight` and before the game is made: with no quality asked for (`ask`), each graphics
 * context's renderer by its name (Phaser's by a throwaway WebGL1 context, `rendererFor`), then,
 * where neither is software, the light worked over a battle's frame (`frame`, the pilot's
 * `probeFrame`) and waited for, `TRIES` times (`timeLight`; both `@html-games/light/machine`'s);
 * off where they say so, which the page then starts at (`act`), and its first title says why.
 * `pretend` (`?lightcheck=`) stands in for what is found. Not acting (the performance report), the
 * page stays as it was and the check runs whatever decided, for its figure. Timed whole.
 */
export async function checkLight(ask: Quality | null, pretend: LightCause | null, act: boolean, frame: () => OpenFrame): Promise<LightChoice> {
  const t = performance.now();
  const layer = pilot?.layer ?? null;
  const gl = layer ? pilot!.canvas.getContext('webgl2') : null;
  const probe = () => {
    const f = frame();
    return timeLight(gl!, () => layer!.render(f), TRIES);
  };
  const choice = chooseLight(ask, pretend, () => ({ webgl2: !!gl, renderers: [rendererFor('webgl'), gl && rendererOf(gl)] }), probe, !act);
  start = { ...choice, took: performance.now() - t };
  if (act && choice.by !== 'asked' && choice.quality === 'off') {
    asked = 'off';
    byItself = true;
  }
  return start;
}

/** What the start's check chose (null before it, or on a page that never made it). */
export function lightStart(): LightChoice | null {
  return start;
}

/** The start's choice while the page is at off by it (the dev console's lever not used since): what the title tells; else null. */
export function offBy(): LightChoice | null {
  return byItself ? start : null;
}

/** The pilot for this page (null only before `startLight`): the lit pictures, and the light where it is worked. */
export function lightPilot(): LightPilot | null {
  return pilot;
}

/** The quality the page is at now: off without a light layer (asked for, or no WebGL2), else as asked, as the start's check chose, or as the dev console last set it. */
export function lightQuality(): Quality {
  return pilot?.layer ? asked : 'off';
}

/**
 * The sky a battle's light was last worked under: its time of day, its sun (or moon) and the least
 * light handed with it (in a storm, under its overcast), how far it was lit as a storm (`storm`, 0
 * clear to 1; left out, clear), the lights and lines handed with it (left out, none), and the
 * battle's one answer to whether a kind of lamp is on (render/light/lamps.ts `Lamps.on`, under that
 * sky and the levers), for a view that draws a lamp of its own beside the light (left out, none is).
 */
export interface LitSky {
  time: TimeOfDay;
  sun: Sun;
  least: number;
  storm?: number;
  lights?: readonly OpenLight[];
  lines?: readonly OpenLine[];
  lamps?: (kind: LampKind) => boolean;
}

let sky: LitSky | null = null;

/**
 * The sky the battle's light is worked under this frame (`BattleLight.light` keeps it current, so
 * the console's live switch of the time is followed), for what is drawn beside the light and must
 * follow it (the smoke, the effects by night and in a storm, a storm's motes); null where the light is not worked (off).
 */
export function litSky(): LitSky | null {
  return lightQuality() === 'off' ? null : sky;
}

/** Said by the battle's light each frame it is worked. */
export function setLitSky(now: LitSky): void {
  sky = now;
}

/**
 * The dev console's lever, live: full, low, or off. Off, or the light back from it, puts the other
 * set of pictures in the boot's textures and the terrain's sheets (`textures`; the painted ground
 * follows as the terrain view draws it). The light from a page that began at off makes the light
 * layer then; without WebGL2 the page stays at off. Gives the quality the page is at after it.
 */
export function setLightQuality(quality: Quality, textures: Phaser.Textures.TextureManager): Quality {
  if (!pilot || (quality !== 'off' && !pilot.openLayer())) return lightQuality();
  asked = quality;
  byItself = false;
  pilot.swap(textures);
  return lightQuality();
}

/**
 * How often a battle's light is worked and shown (render/light/rate.ts, on the light package's
 * `chooseRate`): asked for (`?lightrate=` at the start, `startLightRate`; the dev console's lever
 * live), obeyed with nothing timed; or, with none asked (null), chosen by itself once a visit
 * (`choice`) from the hand-overs timed at every (`timed`), and kept for every battle after. Nothing
 * at off.
 */
let rateAsked: LightRate | null = null;
let askedBy: 'address' | 'lever' = 'address';
let pretend: LightRateCheck | null = null;
let choice: RateChoice | null = null;
const timed: number[] = [];

/**
 * The page starts (main.ts, before the game is made): the rate its address asks for (`?lightrate=`;
 * null, chosen by itself) and what the timing of the hand-over is pretended to find
 * (`?lightratecheck=`; null, what it reads). Handed the page's setup's: nothing here reads the address.
 */
export function startLightRate(rate: LightRate | null, check: LightRateCheck | null): void {
  rateAsked = rate;
  askedBy = 'address';
  pretend = check;
}

/** The rate a battle's light is at: as asked, as chosen by itself, or every while it is being chosen. In force wherever the light is worked (not at off). */
export function lightRate(): LightRate {
  return rateAsked ?? choice?.rate ?? 'every';
}

/** The dev console's lever, live: a rate obeyed from the next frame, or null, the rate chosen by itself again (as chosen, or timed afresh where it was not yet). */
export function setLightRate(now: LightRate | null): void {
  rateAsked = now;
  askedBy = 'lever';
}

/** Where the rate comes from now, for the dev console's line and the performance report's (`rateLine`, render/light/rate.ts). */
export function rateSource(): RateSource {
  if (rateAsked) return askedBy === 'lever' ? { by: 'lever', rate: rateAsked } : { by: 'address', rate: rateAsked };
  return choice ? { by: 'chosen', ...choice } : { by: 'timing', rate: 'every', timed: timed.length };
}

/** How many of the light's last hand-overs the readout takes the middle of. */
export const HANDOVERS = 31;
const handovers: number[] = [];

/**
 * Said by the battle's light each time it hands its picture to Phaser: how long that took, ms, and
 * whether it is one the rate may be chosen by (`timing`: at every, past its battle's first frames).
 * With no rate asked and none chosen yet, the `SAMPLES`th of those makes the choice, for the visit.
 */
export function noteHandOver(ms: number, timing = false): void {
  if (handovers.push(ms) > HANDOVERS) handovers.shift();
  if (timing && !rateAsked && !choice && timed.push(ms) >= SAMPLES) choice = chooseRate(timed, LIGHT.slowHandOver, pretend);
}

/** How long the light's hand-over to Phaser is taking: the middle of the last `HANDOVERS`, ms (null before any). A readout for the dev console only. */
export function handOverTime(): number | null {
  if (!handovers.length) return null;
  const sorted = [...handovers].sort((a, b) => a - b);
  return sorted[sorted.length >> 1]!;
}

/** What a boot texture's copy for the screens outside the battle is named: its key and this. */
const OUTSIDE = '~outside';

/**
 * The screens outside the battle keep pictures of their own: before the light's pictures take
 * the boot textures `keys` (BootScene, the pilot's `bootKeys`), each is copied as it is, frames
 * and all, under its key and `OUTSIDE`, once, and the pilot's `swap` puts the pictures lit once in
 * the copy. A lit picture with no light on it reads flat, and the title's attract battle holds the
 * lit ones under the same keys while the service record is open.
 */
export function keepOutside(textures: Phaser.Textures.TextureManager, keys: readonly string[]): void {
  for (const key of keys) {
    if (!textures.exists(key) || textures.exists(key + OUTSIDE)) continue;
    const tex = textures.get(key);
    const source = tex.getSourceImage() as HTMLCanvasElement;
    const copy = textures.createCanvas(key + OUTSIDE, source.width, source.height)!;
    copy.getContext().drawImage(source, 0, 0);
    for (const name of tex.getFrameNames()) {
      const f = tex.get(name);
      copy.add(name, 0, f.cutX, f.cutY, f.cutWidth, f.cutHeight);
    }
    copy.refresh();
  }
}

/** The texture a screen outside the battle (the service record) draws for the boot texture `key`: the copy `keepOutside` made, its pictures lit once, or, where there is none (a texture the light leaves alone), the key itself. */
export function outsideKey(textures: Phaser.Textures.TextureManager, key: string): string {
  return textures.exists(key + OUTSIDE) ? key + OUTSIDE : key;
}
