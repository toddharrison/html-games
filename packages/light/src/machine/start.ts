// The light a page starts at, from what it finds of the machine (docs/FEATURES.md 8): each graphics context's renderer
// by its name, the test for one drawing in software, the light drawn once and waited for (timed), and the choice from
// those and the game's limit. The choice is pure and tested in Node; the reading needs a page.

/** Why a page starts with the light off by itself: a software renderer, a light too slow on this machine, or no WebGL2. */
export type Cause = 'software' | 'slow' | 'nowebgl2';

/** What the page found before its probe: whether the light has its WebGL2 context, and each context's renderer as the browser names it (null where it won't say). */
export interface Found {
  webgl2: boolean;
  renderers: readonly (string | null)[];
}

/**
 * The quality a page starts at, and why: asked for, or chosen, the probe passed (on) or one of the causes found
 * (off). `probe`: the probe's figure, ms (null: not run, or it threw). `pretend`: the cause was pretended.
 */
export interface Start<Q> {
  quality: Q;
  by: 'asked' | 'passed' | Cause;
  probe: number | null;
  pretend?: boolean;
}

/** What the game hands the choice: its qualities with the light on and off, the most the probe may read, and what it pretends. */
export interface StartRules<Q> {
  on: Q;
  off: Q;
  /** The most the probe may read for the light to start on, ms. */
  limit: number;
  /** A cause that stands in for what is found. */
  pretend?: Cause | null;
  /** Runs the probe wherever there is a light to run it on, whatever decided, so its figure is known (a report that acts on nothing). */
  always?: boolean;
}

/** A context's renderer as the browser names it (null where it won't say). */
export function rendererOf(gl: WebGLRenderingContext | WebGL2RenderingContext): string | null {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return typeof name === 'string' && name && name !== 'WebKit WebGL' ? name : null;
}

/** The renderer a context of `kind` would name, before the page makes one: a context of that kind on a canvas of its own, named and given up at once. Null without one. */
export function rendererFor(kind: 'webgl' | 'webgl2'): string | null {
  const gl = document.createElement('canvas').getContext(kind) as WebGLRenderingContext | WebGL2RenderingContext | null;
  if (!gl) return null;
  const name = rendererOf(gl);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

/**
 * Whether a renderer's name is a software renderer, drawing on the processor: SwiftShader (Chrome's own), Microsoft's
 * Basic Render Driver (Windows without a working driver), Mesa's llvmpipe, softpipe, and lavapipe, a software
 * rasterizer. Null when the browser gives no name.
 */
export function isSoftware(renderer: string | null): boolean | null {
  if (!renderer) return null;
  return /swiftshader|llvmpipe|softpipe|lavapipe|basic render driver|software (rasterizer|renderer|adapter)/i.test(renderer);
}

const pixel = new Uint8Array(4);

/** `draw` once and waited for, by one pixel read back (`gl.finish` does not wait in Chromium), ms. */
function drawnOnce(gl: WebGL2RenderingContext, draw: () => void): number {
  const t = performance.now();
  draw();
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  return performance.now() - t;
}

/**
 * The probe: the game's one draw of its light (`draw`, either layer's `render` of a frame) on `gl`, once untimed (the
 * shader's link, its first upload, the graphics starting), then `tries` times timed, each waited for; the middle, ms.
 */
export function timeLight(gl: WebGL2RenderingContext, draw: () => void, tries: number): number {
  drawnOnce(gl, draw);
  const times = Array.from({ length: tries }, () => drawnOnce(gl, draw)).sort((a, b) => a - b);
  return times[tries >> 1]!;
}

/**
 * The start's choice. Asked for (`ask`), it is that, and nothing is looked at or run. Else what the page finds
 * (`found`), or what `rules.pretend` stands in for it: no WebGL2, or a software renderer's name in any context, is off
 * without the probe; else the probe (`probe`, ms) over `rules.limit` is off, at or under it on, and a probe that throws
 * leaves on.
 */
export function chooseStart<Q>(ask: Q | null, found: () => Found, probe: () => number, rules: StartRules<Q>): Start<Q> {
  if (ask) return { quality: ask, by: 'asked', probe: null };
  const f = found();
  const decided = rules.pretend ?? (!f.webgl2 ? 'nowebgl2' : f.renderers.some(isSoftware) ? 'software' : null);
  let ms: number | null = null;
  if (f.webgl2 && (rules.always || !decided)) {
    try {
      ms = probe();
    } catch {
      // A probe that throws leaves the light on.
    }
  }
  const by = decided ?? (ms !== null && ms > rules.limit ? 'slow' : 'passed');
  return { quality: by === 'passed' ? rules.on : rules.off, by, probe: ms, ...(rules.pretend ? { pretend: true } : {}) };
}
