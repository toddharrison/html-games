// The open layer: WebGL2 on a canvas of its own, for a scene with no tiles and no sim field (an outdoor battlefield
// seen from above). Each frame it takes a picture of heights over a rectangle of the world, a sun, lights placed
// anywhere, and lights along a line, and draws into its canvas either the light alone (to lay over the game's own
// colours with one blend, in another context) or, given the colours, the scene lit. One pass: every light is summed
// at each pixel with its shadow traced through the heights (shaders in open-shaders.ts; what is pure in open.ts).

import { compile } from './layer.ts';
import { lightSize, MAX_LIGHTS, MAX_LINES, type OpenScene, shadowCasters, spotCone } from './open.ts';
import { OPEN } from './open-shaders.ts';

/** A picture the layer reads: anything with a size that WebGL can upload. */
export type OpenPicture = HTMLCanvasElement | OffscreenCanvas | ImageBitmap | ImageData;

/**
 * The stepped look (a value a texel, in steps, hard shadows); the soft look (a value a texel, no steps, soft-edged
 * shadows); or the smooth one (as soft, `SMOOTH_FINE` values a texel each way).
 */
export type OpenLook = 'stepped' | 'soft' | 'smooth';

/** Pixels of the light picture a texel of the height picture in the smooth look (the stepped and soft looks' is 1). */
export const SMOOTH_FINE = 3;

export interface OpenFrame extends OpenScene {
  /**
   * How high each point stands, 0 the ground and 255 `top`, read as stored (no colour conversion, alpha ignored): red
   * the top; green the underside of the thing on top and blue the top of what stands under it, with open air between
   * where green is over blue (`stackHeight`). Red alone, or grey (all three alike), is solid to the ground. Over
   * `area`, a pixel a texel.
   */
  heights: OpenPicture;
  /**
   * Finer heights (default false): the height picture's alpha is the finer part of the top, 256ths of a level added
   * to red, so the top is 16 bits of `top` and a gentle slope has no steps for a low light to catch. Green and blue
   * are as they were. Hand such a picture over as an `ImageData`, whose bytes are uploaded as they stand (a canvas
   * holds its colours multiplied by its alpha, which would spoil the three). Stamp with `stackHeight`'s `fine`.
   * Left out, the alpha is ignored and every look draws what it drew.
   */
  fine?: boolean;
  /**
   * The colours over the same rectangle (best at the heights' size). Given, the canvas holds the scene lit; left out,
   * the light alone, encoded as `encodeLight` (see `OpenLayer`).
   */
  colors?: OpenPicture | null;
  look: OpenLook;
}

export interface OpenLayer {
  /**
   * Draw a frame into the canvas, which the layer sizes: `lightSize` of the heights, times `SMOOTH_FINE` in the smooth
   * look, and twice as tall when `added` asks for the added light below. It covers `area` less `margin` all round.
   *
   * Without colours it holds the light alone: each channel is the light over `LIGHT_MAX` (128 is a surface's own
   * colour, 255 twice it), alpha 255. A game lays it over its colour picture of the same part of the world with one
   * ordinary blend, "2× multiply": `result = 2 × light × colour`, which is `blendFunc(DST_COLOR, SRC_COLOR)` with
   * `FUNC_ADD` in WebGL (or multiply, then the same added once more). With `added`, the canvas's lower half holds
   * what the lights lay over the surface (`OpenLight.add`), 0 to 1 as is: the game draws it next, over the same
   * rectangle, with an ordinary add, `blendFunc(ONE, ONE)`. The canvas is drawn with `preserveDrawingBuffer`, so a game
   * may upload it as a texture any time after `render`.
   *
   * With colours it holds the scene lit, the added light in it: `min(colour × light + added, 1)`.
   */
  render(frame: OpenFrame): void;
  /** The canvas's pixels after the last render: RGBA, the top row first (as `lightHeights` gives). */
  read(): Uint8Array;
  dispose(): void;
}

/** An open layer on `canvas`, or null where WebGL2 isn't to be had (the game says so; there is no fallback). */
export function createOpenLayer(canvas: HTMLCanvasElement): OpenLayer | null {
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const prog = compile(gl, OPEN);
  const quad = gl.createBuffer()!;
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const texture = (): WebGLTexture => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const heightTex = texture();
  // The soft look's heights: in the corner of a texture a power of two each way, the rest the ground.
  const softTex = texture();
  let softFor = '';
  // The smooth look reads the same heights filtered, through a sampler of their own on another unit.
  const smooth = gl.createSampler()!;
  gl.samplerParameteri(smooth, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.samplerParameteri(smooth, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.samplerParameteri(smooth, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.samplerParameteri(smooth, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const colorTex = texture();
  // With the added light asked for, the pass draws into these two, which are then copied into the canvas's halves.
  const targets = [texture(), texture()] as const;
  const fbo = gl.createFramebuffer()!;
  let targetW = 0;
  let targetH = 0;
  // Something to stand in the colours' place when there are none (never read then, but bound).
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
  const upload = (unit: number, t: WebGLTexture, src: OpenPicture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
  };
  const lightAt = new Float32Array(MAX_LIGHTS * 4);
  const lightColor = new Float32Array(MAX_LIGHTS * 4);
  const lightAdd = new Float32Array(MAX_LIGHTS * 4);
  const lightSpot = new Float32Array(MAX_LIGHTS * 4);
  const lineAdd = new Float32Array(MAX_LINES * 4);
  const lineEnds = new Float32Array(MAX_LINES * 4);
  const lineMore = new Float32Array(MAX_LINES * 4);
  const lineColor = new Float32Array(MAX_LINES * 3);

  return {
    render(f) {
      const fine = f.look === 'smooth' ? SMOOTH_FINE : 1;
      const hw = f.heights.width;
      const margin = f.margin ?? 0;
      const [lw, lh] = lightSize(hw, f.heights.height, margin);
      const split = !!f.added && !f.colors;
      const w = lw * fine;
      const h = lh * fine;
      if (canvas.width !== w || canvas.height !== (split ? 2 * h : h)) {
        canvas.width = w;
        canvas.height = split ? 2 * h : h;
      }
      const s = f.area.w / hw;
      const soft = f.look === 'soft';
      const pot = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));
      const softW = pot(hw);
      const softH = pot(f.heights.height);
      if (soft) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, softTex);
        const size = `${hw} ${f.heights.height}`;
        if (softFor !== size) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, softW, softH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          softFor = size;
        }
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, f.heights);
      } else upload(0, heightTex, f.heights);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, soft ? softTex : heightTex);
      gl.bindSampler(2, smooth);
      if (f.colors) upload(1, colorTex, f.colors);
      else {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, colorTex);
      }

      const lights = (f.lights ?? []).slice(0, MAX_LIGHTS);
      const lines = (f.lines ?? []).slice(0, MAX_LINES);
      const throws = shadowCasters([...lights, ...lines], f.casters);
      lights.forEach((l, i) => {
        lightAt.set([l.x / s, l.y / s, l.z / s, l.reach / s], i * 4);
        lightColor.set([l.color[0] * l.strength, l.color[1] * l.strength, l.color[2] * l.strength, throws[i] ? 1 : 0], i * 4);
        lightAdd.set([l.color[0], l.color[1], l.color[2], (l.add ?? 0) * l.strength], i * 4);
        lightSpot.set(l.spot ? spotCone(l.spot) : [0, 0, -2, -2], i * 4);
      });
      lines.forEach((l, i) => {
        lineEnds.set([l.x0 / s, l.y0 / s, l.x1 / s, l.y1 / s], i * 4);
        lineMore.set([l.z / s, l.reach / s, throws[lights.length + i] ? 1 : 0, 0], i * 4);
        lineColor.set([l.color[0] * l.strength, l.color[1] * l.strength, l.color[2] * l.strength], i * 3);
        lineAdd.set([l.color[0], l.color[1], l.color[2], (l.add ?? 0) * l.strength], i * 4);
      });
      const sun = f.sun;
      const ce = Math.cos(sun.elevation);
      const toSun = [Math.sin(sun.bearing) * ce, -Math.cos(sun.bearing) * ce, Math.sin(sun.elevation)] as const;
      const flat = Math.hypot(toSun[0], toSun[1]) || 1;

      gl.useProgram(prog.p);
      const u = prog.u;
      gl.uniform1i(u('uHeights'), 0);
      gl.uniform1i(u('uColors'), 1);
      gl.uniform1i(u('uHeightsSmooth'), 2);
      gl.uniform2i(u('uPicSize'), hw, f.heights.height);
      gl.uniform2f(u('uSoftSize'), softW, softH);
      gl.uniform1f(u('uFiner'), f.fine ? 1 / 256 : 0);
      gl.uniform1i(u('uHasColors'), f.colors ? 1 : 0);
      gl.uniform1i(u('uSmooth'), f.look === 'stepped' ? 0 : 1);
      gl.uniform1f(u('uFine'), fine);
      gl.uniform2i(u('uOrigin'), Math.round(f.area.x / s), Math.round(f.area.y / s));
      gl.uniform1i(u('uMargin'), margin);
      gl.uniform1f(u('uOutH'), h);
      gl.uniform1f(u('uTop'), f.top / s);
      gl.uniform3f(u('uToSun'), toSun[0], toSun[1], toSun[2]);
      gl.uniform2f(u('uSunFlat'), toSun[0] / flat, toSun[1] / flat);
      gl.uniform1f(u('uSunRise'), sun.elevation > 0 ? Math.tan(sun.elevation) : 0);
      gl.uniform1i(u('uSunUp'), sun.elevation > 0 ? 1 : 0);
      gl.uniform3f(u('uSunColor'), sun.color[0] * sun.strength, sun.color[1] * sun.strength, sun.color[2] * sun.strength);
      gl.uniform3f(u('uSky'), sun.sky[0], sun.sky[1], sun.sky[2]);
      gl.uniform4fv(u('uLights[0]'), lightAt);
      gl.uniform4fv(u('uLightColor[0]'), lightColor);
      gl.uniform4fv(u('uLightAdd[0]'), lightAdd);
      gl.uniform4fv(u('uLightSpot[0]'), lightSpot);
      gl.uniform1i(u('uLightCount'), lights.length);
      gl.uniform4fv(u('uLineEnds[0]'), lineEnds);
      gl.uniform4fv(u('uLineMore[0]'), lineMore);
      gl.uniform3fv(u('uLineColor[0]'), lineColor);
      gl.uniform4fv(u('uLineAdd[0]'), lineAdd);
      gl.uniform1i(u('uLineCount'), lines.length);
      gl.uniform1f(u('uLeast'), f.least);
      gl.uniform1f(u('uSteps'), f.steps);
      gl.uniform1f(u('uShadow'), f.shadow);

      gl.bindVertexArray(vao);
      gl.viewport(0, 0, w, h);
      if (!split) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return;
      }
      // The light and the added light at once, then each copied into its half: the light above, the added below.
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      if (targetW !== w || targetH !== h) {
        targets.forEach((t, i) => {
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
        });
        targetW = w;
        targetH = h;
      }
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      // GL's rows run from the bottom: the canvas's upper half is the higher rows.
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.blitFramebuffer(0, 0, w, h, 0, h, w, 2 * h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.readBuffer(gl.COLOR_ATTACHMENT1);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    read() {
      const W = canvas.width;
      const H = canvas.height;
      const px = new Uint8Array(W * H * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      // GL's rows run from the bottom.
      const out = new Uint8Array(px.length);
      for (let y = 0; y < H; y++) out.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
      return out;
    },
    dispose() {
      for (const t of [heightTex, softTex, colorTex, ...targets]) gl.deleteTexture(t);
      gl.deleteFramebuffer(fbo);
      gl.deleteSampler(smooth);
      gl.deleteProgram(prog.p);
      gl.deleteBuffer(quad);
      gl.deleteVertexArray(vao);
    },
  };
}
