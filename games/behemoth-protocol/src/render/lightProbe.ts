import type { OpenFrame, OpenLayer } from '@html-games/light/webgl';
import { TRIES } from './lightChoice';

/**
 * What the start's light check reads and times in the browser (render/lightChoice.ts chooses from
 * it; render/lightSwitch.ts `checkLight` runs it): each graphics context's renderer by its name,
 * and the light worked over a battle's frame and waited for, as the performance report's tour times
 * it in battle (src/perf/tour.ts, "worked once and waited for"; it is handed `rendererOf`).
 */

/** A context's renderer as the browser names it (null where it won't say). */
export function rendererOf(gl: WebGLRenderingContext | WebGL2RenderingContext): string | null {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return typeof name === 'string' && name && name !== 'WebKit WebGL' ? name : null;
}

/** The renderer Phaser's context (WebGL1, made after the check) would name: a context of that kind on a canvas of its own, named and given up at once. Null without one. */
export function gameRenderer(): string | null {
  const gl = document.createElement('canvas').getContext('webgl');
  if (!gl) return null;
  const name = rendererOf(gl);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

const pixel = new Uint8Array(4);

/** The light worked once over `frame` and waited for, by one pixel read back (`gl.finish` does not wait in Chromium), ms. */
function workedOnce(layer: OpenLayer, gl: WebGL2RenderingContext, frame: OpenFrame): number {
  const t = performance.now();
  layer.render(frame);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  return performance.now() - t;
}

/** The check: `frame` worked once untimed (the shader's link, its first upload, the graphics starting), then `TRIES` times timed; the middle, ms. */
export function probeLight(layer: OpenLayer, gl: WebGL2RenderingContext, frame: OpenFrame): number {
  workedOnce(layer, gl, frame);
  const times = Array.from({ length: TRIES }, () => workedOnce(layer, gl, frame)).sort((a, b) => a - b);
  return times[TRIES >> 1]!;
}
