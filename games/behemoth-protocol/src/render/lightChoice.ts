import type { LightCause, Quality } from '../config';
import { LIGHT } from '../content/tuning';

/**
 * The light a page starts at when its address asks for none (SPEC §11.5 "Quality"; FEATURES §12
 * "The light chosen at the start"), and what the title says of it: the choice and the words, pure.
 * The page's start makes them (render/lightSwitch.ts `checkLight`, with render/lightProbe.ts) before
 * the game is made. A machine whose browser draws in software, by either graphics context's
 * renderer name, starts with the light off without waiting for the check's frame; one where the
 * light alone, worked once over a battle's frame and waited for, takes longer than `LIGHT.tooSlow`
 * starts with it off; so does a browser without WebGL2. Everywhere else, full. The step is full to
 * off, chosen afresh every visit, never stored; nothing steps down during play.
 */

/** The check's frame timed this many times after an untimed first (the shader's link, the graphics' start): the middle one counts. */
export const TRIES = 3;

/** What the page found before its check: whether the light has its WebGL2 context, and each context's renderer as the browser names it (null where it won't say). */
export interface Found {
  webgl2: boolean;
  game: string | null;
  light: string | null;
}

/**
 * The quality the page starts at, and why: asked for in the address; or chosen, the check passed
 * (full) or one of the causes found (off). `probe`: the check's figure, ms (null: not run, or it
 * failed). `pretend`: the cause was `?lightcheck=`'s. `took`: the whole check's time at the
 * start, ms, where the page timed it.
 */
export interface LightChoice {
  quality: Quality;
  by: 'asked' | 'passed' | LightCause;
  probe: number | null;
  pretend?: boolean;
  took?: number;
}

/**
 * Whether a renderer's name is a software renderer, drawing on the processor: SwiftShader (Chrome's own),
 * Microsoft's Basic Render Driver (Windows without a working driver), Mesa's llvmpipe, softpipe, and
 * lavapipe, a software rasterizer. Null when the browser gives no name.
 */
export function isSoftware(renderer: string | null): boolean | null {
  if (!renderer) return null;
  return /swiftshader|llvmpipe|softpipe|lavapipe|basic render driver|software (rasterizer|renderer|adapter)/i.test(renderer);
}

/**
 * The start's choice. Asked for (`ask`), it is that, and nothing is looked at or run. Else what the
 * page finds (`found`), or what `pretend` stands in for it: no WebGL2, or a software renderer's
 * name in either context, is off without the check's frame; else the check (`probe`, the middle of
 * its tries, ms) over `LIGHT.tooSlow` is off, at or under it full, and a check that fails leaves
 * full. `always` (the performance report, which acts on nothing) runs the check wherever there is a
 * light to run it on, so its figure is known whatever decided.
 */
export function chooseLight(ask: Quality | null, pretend: LightCause | null, found: () => Found, probe: () => number, always = false): LightChoice {
  if (ask) return { quality: ask, by: 'asked', probe: null };
  const f = found();
  const decided = pretend ?? (!f.webgl2 ? 'nowebgl2' : isSoftware(f.game) || isSoftware(f.light) ? 'software' : null);
  let ms: number | null = null;
  if (f.webgl2 && (always || !decided)) {
    try {
      ms = probe();
    } catch {
      // A check that fails leaves full.
    }
  }
  const by = decided ?? (ms !== null && ms > LIGHT.tooSlow ? 'slow' : 'passed');
  return { quality: by === 'passed' ? 'full' : 'off', by, probe: ms, ...(pretend ? { pretend: true } : {}) };
}

/** Each cause's words on the title: what happened, then where to look and how to force the light on, a line each. */
const NOTICES: Record<LightCause, string> = {
  software: 'Lighting and shadows are off: this browser is drawing without the graphics card.\nTurn on its hardware acceleration, or add ?quality=full to force them on.',
  slow: 'Lighting and shadows are off: they ran too slowly on this computer.\nAdd ?quality=full to the address to force them on.',
  nowebgl2: "Lighting and shadows are off: this browser can't draw them.\nAdd ?quality=full to the address to try them anyway.",
};

/** What the title says of the choice: why the light is off, where the start put it there by itself; null where it didn't (full, or asked for). */
export function noticeOf(choice: LightChoice): string | null {
  return choice.by === 'asked' || choice.by === 'passed' ? null : NOTICES[choice.by];
}

const STARTS: Record<Exclude<LightChoice['by'], 'asked'>, string> = {
  passed: 'full light',
  software: 'the light off, as the browser is drawing in software (by its renderer name, without waiting for the light check)',
  slow: 'the light off, as the light alone was too slow',
  nowebgl2: 'the light off, as this browser has no WebGL2',
};

/**
 * The choice in a line, for the performance report and the dev console: the quality the page
 * starts at with none asked for and why, the check's figure against the limit, and the check's
 * own time.
 */
export function startLine(choice: LightChoice): string {
  if (choice.by === 'asked') return `The light start: asked for in the address (?quality=${choice.quality}), so nothing was checked.`;
  const figure =
    choice.probe === null
      ? choice.by === 'nowebgl2'
        ? 'the light check could not run'
        : choice.by === 'passed'
          ? 'the light check failed'
          : 'the light check not run'
      : `the light alone worked once and waited for ${choice.probe.toFixed(2)} ms, ${choice.probe > LIGHT.tooSlow ? 'over' : 'at or under'} the limit of ${LIGHT.tooSlow} ms (the middle of ${TRIES})`;
  const took = choice.took === undefined ? '' : `; the check took ${Math.round(choice.took)} ms`;
  const pretend = choice.pretend ? ` (pretended by ?lightcheck=${choice.by})` : '';
  return `The light start, with no quality in the address: ${STARTS[choice.by]}${pretend}; ${figure}${took}.`;
}
