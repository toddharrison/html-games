// The light layer: WebGL2 on a canvas of its own. Each frame it takes the scene the game drew in Canvas 2D, the grid,
// the lights, and the sim's field, and draws the scene lit: each light added into two float targets (what falls on the
// ground, and what doesn't take its colour: shine, dust, cloud, glow) with its soft shadows, the rays its crystals
// throw, then one composite that applies the sim's lit and seen tiles, the bounce, water, the air, and what glows.

import { type Bounce, inBeam, type LightField } from '../field.ts';
import type { LightGrid } from '../grid.ts';
import { FLOOR, type LayerLight, nearWater, SHADE, type ShareCache, tileLight, TILE_FLOATS } from './prep.ts';
import type { Relief } from './relief.ts';
import { distanceAt, keepClear, rockField, type RockField } from './rock.ts';
import { BLUR, COMPOSITE, LIGHT, PRISM, VERTEX } from './shaders.ts';

export interface Body {
  /** Centre, in tiles. */
  x: number;
  y: number;
  /** Radius, in tiles. */
  r: number;
  /** The share of a light it stops, 0 to 1 (default 0.6). */
  stops?: number;
}

/** A crystal that throws the light that reaches it back in split rays. It stands clear of the rock, at its face. */
export interface Prism {
  x: number;
  y: number;
  /** How far its rays reach, in tiles. */
  reach: number;
  /** Linear colour, 0 to 1 each, of what it lets through. */
  color: readonly [number, number, number];
  /** Its own number: each has its own fan of rays. */
  seed: number;
}

/** A body standing in water: rings spread from it over the water, and only the water (drawn only). */
export interface Wake {
  /** Where it stands, in tiles. */
  x: number;
  y: number;
  /** Milliseconds since it stepped in: the first ring is the strongest, then a faint one now and then. Hold it still for a still ring. */
  since: number;
}

/**
 * What hangs over everything on the floor, from a roof: a mine's timbers, straws of stone. It is drawn over the
 * scene, its air, and what glows, only where the sim says lit (as the scene is), and lit from below by the same
 * lights: a flame under it lights only its lower edges, those turned to the flame, so it shows as a dark shape rimmed
 * with light; it throws no shadow, and the bodies' shading and what stands on the floor don't reach it.
 */
export interface Overhead {
  /**
   * Drawn by the game over the picture's area on nothing: its colour, and in alpha how solid it is (the game may make
   * it less so, say over someone beneath it). Its shape, for the light on its edges, is wherever alpha is above zero.
   */
  picture: HTMLCanvasElement | OffscreenCanvas | ImageBitmap;
  /** How high it hangs over the floor, in tiles (as a light's `z`). */
  z: number;
}

/** A rectangle of the world, in tiles. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayerFrame {
  grid: LightGrid;
  lights: readonly LayerLight[];
  /** The sim's field for this turn: the layer never draws lit what it calls dark, nor dark what it calls lit. */
  field: LightField;
  /** The sim's threshold for a tile to be seen. */
  see: number;
  /** Light units that draw the scene at its own colour. */
  exposure: number;
  /** The tile at the canvas's top-left corner, and pixels a tile. */
  view: { x: number; y: number; ppt: number };
  /** What part of the world the scene, `emissive`, and `air` show (default: the view). They may be any resolution. */
  picture?: Area;
  /** The rock's outline (`rockField` of the grid's opaque tiles, roughened to the game's taste). Default: rounded only. */
  rock?: RockField;
  /** The ground's slopes, standing heights, and gloss (`makeRelief`). Without it, the ground is flat and dry. */
  relief?: Relief | null;
  /** Per tile, non-zero where the viewer can see it (the sim's own sight). Without it, all that is lit is in sight. */
  sight?: ArrayLike<number> | null;
  /** Where the viewer stands, in tiles: the edge of their sight drawn finer than `sight`'s tiles. */
  eye?: { x: number; y: number } | null;
  /**
   * What glows of itself, drawn by the game over the picture's area on black (flames, glow-worms, a crystal): added on
   * top, even in the dark, with a glow round it, wherever it is in sight. The game puts each glow in the sim's field as
   * a weak source too, so the tiles round it are lit by its rules as well.
   */
  emissive?: TexImageSource | null;
  /**
   * The air, drawn by the game over the picture's area on nothing, as coarse as a few pixels a tile: mist, smoke, dust
   * thrown up, a bad gas. Its colour is what it scatters, its alpha how thick it is. It takes the light's colour and
   * shadows, dims what is behind it, and is torn into wisps that drift.
   */
  air?: TexImageSource | null;
  /** What hangs overhead, drawn over all the rest. */
  overhead?: Overhead | null;
  /** Motes of dust in the light: 0 none, 1 thick with them. */
  dust?: number;
  prisms?: readonly Prism[];
  /** Bodies that shade light partly. At most 16. */
  bodies?: readonly Body[];
  /** Bodies standing in water, with the rings round them. At most 8. */
  wakes?: readonly Wake[];
  /** Milliseconds: ripples, drifting air and dust, and easing. */
  time: number;
  /** Milliseconds over which the tiles' light eases from one turn's to the next (default 0: at once). */
  ease?: number;
  /** The bounce the sim's field used (default BOUNCE), so the drawn glow matches it. */
  bounce?: Bounce;
  /** The share of the sim's own brightness kept as a floor where it says lit. Default 0.3. */
  floor?: number;
  /** The colour of that least light. Default a cold grey. */
  shade?: readonly [number, number, number];
  /** How strong the glow round the emissive picture is. Default 1. */
  bloom?: number;
}

export interface LightLayer {
  /** Draw `scene` (the game's Canvas 2D picture of `frame.picture`) lit. */
  render(scene: TexImageSource, frame: LayerFrame): void;
  /** The drawn colour (0–255 RGB) at each of these canvas pixels, read back after the last render. */
  probe(points: readonly (readonly [number, number])[]): [number, number, number][];
  /** Whether the light sums in floating point (false: an 8-bit target, scaled). */
  readonly float: boolean;
  dispose(): void;
}

interface Program {
  p: WebGLProgram;
  /** Where a uniform is, or null if the program has none by that name (setting it then does nothing). */
  u(name: string): WebGLUniformLocation | null;
}

export function compile(gl: WebGL2RenderingContext, fs: string): Program {
  const make = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`light shader: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, make(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`light program: ${gl.getProgramInfoLog(p)}`);
  const at = new Map<string, WebGLUniformLocation | null>();
  return {
    p,
    u(name) {
      let l = at.get(name);
      if (l === undefined) at.set(name, (l = gl.getUniformLocation(p, name)));
      return l;
    },
  };
}

/** The fall of a light as the shader draws it (shaders.ts `fallAt`), for the light reaching a crystal. */
function fallAt(d: number, radius: number): number {
  const rd = Math.max(radius - 0.5, 0.5);
  const f = Math.max(0, 1 - (d * d) / (rd * rd));
  return f * f * (0.55 + 1.1 / (1 + d * d * 0.4));
}

/** How much of the way between two points is clear of rock, 0 to 1. */
function clearWay(r: RockField, ax: number, ay: number, bx: number, by: number): number {
  const d = Math.hypot(bx - ax, by - ay);
  let least = 1;
  for (let t = 0.05; t < d; ) {
    const h = distanceAt(r, ax + ((bx - ax) * t) / d, ay + ((by - ay) * t) / d);
    least = Math.min(least, h / 0.08);
    if (least <= 0) return 0;
    t += Math.max(0.05, h * 0.9);
  }
  return least;
}

/** Uniform units for the textures every world pass reads. */
const ROCK = 0;
const RELIEF = 1;
const AIR = 2;
const HIGH = 3;

/** A light layer on `canvas`, or null where WebGL2 isn't to be had (the game says so; there is no fallback). */
export function createLightLayer(canvas: HTMLCanvasElement): LightLayer | null {
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const float = !!gl.getExtension('EXT_color_buffer_float');
  const SCALE = float ? 1 : 0.2;

  const lightProg = compile(gl, LIGHT);
  const prismProg = compile(gl, PRISM);
  const blurProg = compile(gl, BLUR);
  const compProg = compile(gl, COMPOSITE);
  const quad = gl.createBuffer()!;
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const textures: WebGLTexture[] = [];
  const texture = (linear: boolean): WebGLTexture => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    const f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    textures.push(t);
    return t;
  };
  const sceneTex = texture(false);
  const glowTex = texture(false);
  const airTex = texture(true);
  const rockTex = texture(true);
  const reliefTex = texture(true);
  const tileATex = texture(true);
  const tileBTex = texture(true);
  const wetTex = texture(true);
  const litTex = texture(false);
  const overTex = texture(false);
  const highTex = texture(false);
  const highLitTex = texture(false);
  const bloomTex = [texture(true), texture(true)] as const;
  const lightFbo = gl.createFramebuffer()!;
  const bloomFbo = [gl.createFramebuffer()!, gl.createFramebuffer()!] as const;
  let targetW = 0;
  let targetH = 0;
  let bloomW = 0;
  let bloomH = 0;

  // What lasts is uploaded only when it changes (by identity of what the game passes).
  let lastGrid: LightGrid | null = null;
  let ownRock: RockField | null = null;
  let lastRock: RockField | null = null;
  let lastRelief: Relief | null | undefined;
  let cache: ShareCache = new Map();
  let eased: Float32Array | null = null;
  let lastTime = 0;

  const bindAt = (unit: number, t: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
  };
  /** Point the active unit away from the textures a pass reads, then upload. */
  const upload = (t: WebGLTexture, put: () => void, align = 1) => {
    bindAt(0, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, align);
    put();
  };
  const uploadPicture = (t: WebGLTexture, src: TexImageSource | null | undefined) =>
    upload(t, () => {
      // Premultiplied: a canvas's faint edges carry their full colour with a small alpha.
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }, 4);
  const sized = (t: WebGLTexture, w: number, h: number, half: boolean) => {
    bindAt(0, t);
    if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  };

  return {
    float,
    render(scene, f) {
      const W = canvas.width;
      const H = canvas.height;
      const g = f.grid;
      const n = g.w * g.h;
      const ppt = f.view.ppt;
      const pic = f.picture ?? { x: f.view.x, y: f.view.y, w: W / ppt, h: H / ppt };
      if (targetW !== W || targetH !== H) {
        sized(litTex, W, H, float);
        sized(overTex, W, H, float);
        sized(highLitTex, W, H, float);
        gl.bindFramebuffer(gl.FRAMEBUFFER, lightFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, litTex, 0);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, overTex, 0);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, highLitTex, 0);
        targetW = W;
        targetH = H;
      }
      if (lastGrid !== g) {
        lastGrid = g;
        cache = new Map();
        ownRock = null;
        eased = null;
        lastRelief = undefined;
      }
      const rock = f.rock ?? (ownRock ??= rockField(g.w, g.h, g.opaque));
      if (lastRock !== rock) {
        upload(rockTex, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, rock.w, rock.h, 0, gl.RED, gl.FLOAT, rock.d), 4);
        lastRock = rock;
      }
      const relief = f.relief ?? null;
      if (lastRelief !== relief) {
        if (relief) upload(reliefTex, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, relief.w, relief.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, relief.data), 4);
        upload(wetTex, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, g.w, g.h, 0, gl.RED, gl.UNSIGNED_BYTE, nearWater(g.w, g.h, relief)));
        lastRelief = relief;
      }

      // The tiles' own light, eased from the last turn's.
      const options = { see: f.see, exposure: f.exposure, floor: f.floor ?? FLOOR, shade: f.shade ?? SHADE, sight: f.sight ?? null, cache };
      const now = tileLight(g, f.field, f.lights, f.bounce ? { ...options, bounce: f.bounce } : options);
      const gap = f.time - lastTime;
      lastTime = f.time;
      if (!eased || !f.ease || gap < 0 || gap > 500) eased = now;
      else {
        const k = 1 - Math.exp(-gap / f.ease);
        for (let i = 0; i < now.length; i++) eased[i] = eased[i]! + (now[i]! - eased[i]!) * k;
      }
      const a = new Float32Array(n * 4);
      const b = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < 4; c++) {
          a[i * 4 + c] = eased[i * TILE_FLOATS + c]!;
          b[i * 4 + c] = eased[i * TILE_FLOATS + 4 + c]!;
        }
      }
      upload(tileATex, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, g.w, g.h, 0, gl.RGBA, gl.FLOAT, a), 4);
      upload(tileBTex, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, g.w, g.h, 0, gl.RGBA, gl.FLOAT, b), 4);
      uploadPicture(sceneTex, scene);
      uploadPicture(glowTex, f.emissive);
      uploadPicture(airTex, f.air);
      uploadPicture(highTex, f.overhead?.picture);

      const wakes = (f.wakes ?? []).slice(0, 8);
      const wakeData = new Float32Array(24);
      wakes.forEach((w, i) => wakeData.set([w.x, w.y, w.since], i * 3));
      const world = (q: Program) => {
        gl.useProgram(q.p);
        gl.uniform3f(q.u('uView'), f.view.x, f.view.y, ppt);
        gl.uniform1f(q.u('uCanvasH'), H);
        gl.uniform2f(q.u('uGrid'), g.w, g.h);
        gl.uniform1f(q.u('uTime'), f.time % 3.6e6);
        gl.uniform4f(q.u('uPicture'), pic.x, pic.y, pic.w, pic.h);
        gl.uniform1f(q.u('uRockStep'), 1 / rock.per);
        gl.uniform1i(q.u('uHasRelief'), relief ? 1 : 0);
        gl.uniform1i(q.u('uHasAir'), f.air ? 1 : 0);
        gl.uniform1i(q.u('uRock'), ROCK);
        gl.uniform1i(q.u('uRelief'), RELIEF);
        gl.uniform1i(q.u('uAir'), AIR);
        gl.uniform1i(q.u('uHigh'), HIGH);
        gl.uniform1i(q.u('uHasHigh'), f.overhead ? 1 : 0);
        gl.uniform1f(q.u('uHighZ'), f.overhead?.z ?? 0);
        gl.uniform3fv(q.u('uWakes[0]'), wakeData);
        gl.uniform1i(q.u('uWakeCount'), wakes.length);
        bindAt(ROCK, rockTex);
        bindAt(RELIEF, reliefTex);
        bindAt(AIR, airTex);
        bindAt(HIGH, highTex);
      };
      /** Draw only where a circle in the world can reach; false if that is off the canvas. */
      const within = (x: number, y: number, r: number): boolean => {
        const x0 = Math.max(0, Math.floor((x - r - f.view.x) * ppt));
        const x1 = Math.min(W, Math.ceil((x + r - f.view.x) * ppt));
        const y0 = Math.max(0, Math.floor((y - r - f.view.y) * ppt));
        const y1 = Math.min(H, Math.ceil((y + r - f.view.y) * ppt));
        if (x1 <= x0 || y1 <= y0) return false;
        gl.scissor(x0, H - y1, x1 - x0, y1 - y0);
        return true;
      };

      // The lights, added up.
      gl.bindVertexArray(vao);
      gl.bindFramebuffer(gl.FRAMEBUFFER, lightFbo);
      // The light on what hangs overhead only when there is something there.
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, f.overhead ? gl.COLOR_ATTACHMENT2 : gl.NONE]);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.enable(gl.SCISSOR_TEST);
      world(lightProg);
      const bodies = (f.bodies ?? []).slice(0, 16);
      const bodyData = new Float32Array(64);
      bodies.forEach((o, i) => bodyData.set([o.x, o.y, o.r, o.stops ?? 0.6], i * 4));
      gl.uniform4fv(lightProg.u('uBodies[0]'), bodyData);
      gl.uniform1i(lightProg.u('uBodyCount'), bodies.length);
      gl.uniform1f(lightProg.u('uDust'), f.dust ?? 0);
      gl.uniform1f(lightProg.u('uScale'), SCALE);
      const traced: { l: LayerLight; x: number; y: number; k: number }[] = [];
      for (const l of f.lights) {
        if (l.soft || l.power <= 0 || l.radius <= 0) continue;
        // A flame held against a wall is never in it.
        const [x, y] = keepClear(rock, l.x, l.y, 0.12);
        const k = (l.power * (l.flicker ?? 1)) / f.exposure;
        traced.push({ l, x, y, k });
        if (!within(x, y, l.radius)) continue;
        gl.uniform3f(lightProg.u('uLight'), x, y, l.z ?? 0.9);
        gl.uniform1f(lightProg.u('uSize'), l.size ?? 0.1);
        gl.uniform1f(lightProg.u('uRadius'), l.radius);
        gl.uniform3f(lightProg.u('uColor'), l.color[0], l.color[1], l.color[2]);
        gl.uniform1f(lightProg.u('uPower'), k);
        gl.uniform1f(lightProg.u('uHalo'), l.halo ?? 1);
        if (l.beam) {
          const m = Math.hypot(l.beam.dx, l.beam.dy) || 1;
          gl.uniform4f(lightProg.u('uBeam'), l.beam.dx / m, l.beam.dy / m, l.beam.num / l.beam.den, 1);
        } else gl.uniform4f(lightProg.u('uBeam'), 1, 0, 0, 0);
        gl.uniform1f(lightProg.u('uBeamEdge'), l.sharp ? 0.85 : 0.35);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      // The crystals' rays.
      if (f.prisms?.length) {
        world(prismProg);
        gl.uniform1f(prismProg.u('uScale'), SCALE);
        for (const q of f.prisms) {
          const [px, py] = keepClear(rock, q.x, q.y, 0.08);
          if (!within(px, py, q.reach)) continue;
          for (const { l, x, y, k } of traced) {
            const d = Math.hypot(x - px, y - py);
            if (!inBeam({ ...l, x, y }, px, py)) continue;
            const got = fallAt(d, l.radius) * k;
            if (got < 0.01) continue;
            const through = got * clearWay(rock, px, py, x, y);
            if (through < 0.01) continue;
            gl.uniform4f(prismProg.u('uPrism'), px, py, q.reach, q.seed);
            gl.uniform2f(prismProg.u('uFrom'), x - px, y - py);
            gl.uniform3f(prismProg.u('uColor'), q.color[0] * l.color[0] * through, q.color[1] * l.color[1] * through, q.color[2] * l.color[2] * through);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          }
        }
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);

      // The glow round what glows, at a few samples a tile.
      if (f.emissive) {
        const bw = Math.max(1, Math.round(pic.w * 8));
        const bh = Math.max(1, Math.round(pic.h * 8));
        if (bw !== bloomW || bh !== bloomH) {
          for (const i of [0, 1] as const) {
            sized(bloomTex[i], bw, bh, false);
            gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbo[i]);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bloomTex[i], 0);
          }
          bloomW = bw;
          bloomH = bh;
        }
        gl.useProgram(blurProg.p);
        gl.viewport(0, 0, bw, bh);
        gl.uniform1i(blurProg.u('uFromTex'), 0);
        for (const i of [0, 1] as const) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbo[i]);
          bindAt(0, i === 0 ? glowTex : bloomTex[0]);
          gl.uniform2f(blurProg.u('uStep'), i === 0 ? 0.7 / bw : 0, i === 0 ? 0 : 0.7 / bh);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }

      // The composite, to the canvas.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      world(compProg);
      gl.uniform1f(compProg.u('uUnscale'), 1 / SCALE);
      gl.uniform1i(compProg.u('uHasGlow'), f.emissive ? 1 : 0);
      gl.uniform1f(compProg.u('uBloomK'), f.bloom ?? 1);
      if (f.eye) {
        const [ex, ey] = keepClear(rock, f.eye.x, f.eye.y, 0.12);
        gl.uniform3f(compProg.u('uEye'), ex, ey, 1);
      } else gl.uniform3f(compProg.u('uEye'), 0, 0, 0);
      const reads: [string, WebGLTexture][] = [
        ['uScene', sceneTex], ['uLit', litTex], ['uOver', overTex], ['uHighLit', highLitTex], ['uTileA', tileATex], ['uTileB', tileBTex], ['uWet', wetTex], ['uGlow', glowTex], ['uBloom', bloomTex[1]],
      ];
      reads.forEach(([name, t], i) => {
        bindAt(HIGH + 1 + i, t);
        gl.uniform1i(compProg.u(name), HIGH + 1 + i);
      });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    probe(points) {
      const W = canvas.width;
      const H = canvas.height;
      const px = new Uint8Array(W * H * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return points.map(([x, y]) => {
        const i = ((H - 1 - Math.floor(y)) * W + Math.floor(x)) * 4;
        return [px[i] ?? 0, px[i + 1] ?? 0, px[i + 2] ?? 0];
      });
    },
    dispose() {
      for (const t of textures) gl.deleteTexture(t);
      for (const b of [lightFbo, ...bloomFbo]) gl.deleteFramebuffer(b);
      for (const q of [lightProg, prismProg, blurProg, compProg]) gl.deleteProgram(q.p);
      gl.deleteBuffer(quad);
      gl.deleteVertexArray(vao);
    },
  };
}

export interface Agreement {
  checked: number;
  /** Tiles where the drawing and the sim disagree. */
  mismatches: [number, number][];
}

/**
 * Does the drawing agree with the sim? Draws `frame` over a white scene, with nothing that glows of itself and what
 * hangs overhead white too, and looks at the centre of every whole tile on the canvas: it must show light exactly
 * where the field is at least `see` and the tile is in sight. The next render puts the real picture back.
 */
export function checkAgreement(layer: LightLayer, canvas: HTMLCanvasElement, frame: LayerFrame): Agreement {
  const white = document.createElement('canvas');
  white.width = white.height = 1;
  const c = white.getContext('2d')!;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, 1, 1);
  let overhead = frame.overhead ?? null;
  if (overhead) {
    const high = document.createElement('canvas');
    high.width = overhead.picture.width;
    high.height = overhead.picture.height;
    const h = high.getContext('2d')!;
    h.drawImage(overhead.picture, 0, 0);
    h.globalCompositeOperation = 'source-in';
    h.fillStyle = '#fff';
    h.fillRect(0, 0, high.width, high.height);
    overhead = { ...overhead, picture: high };
  }
  layer.render(white, { ...frame, emissive: null, overhead, ease: 0 });
  const { x: vx, y: vy, ppt } = frame.view;
  const points: [number, number][] = [];
  const tiles: [number, number][] = [];
  for (let y = Math.max(0, Math.ceil(vy)); y < Math.min(frame.grid.h, Math.floor(vy + canvas.height / ppt)); y++) {
    for (let x = Math.max(0, Math.ceil(vx)); x < Math.min(frame.grid.w, Math.floor(vx + canvas.width / ppt)); x++) {
      points.push([(x + 0.5 - vx) * ppt, (y + 0.5 - vy) * ppt]);
      tiles.push([x, y]);
    }
  }
  const mismatches = layer
    .probe(points)
    .map((rgb, k) => {
      const [x, y] = tiles[k]!;
      const i = y * frame.grid.w + x;
      const simLit = frame.field.total[i]! >= frame.see && frame.field.total[i]! > 0 && (!frame.sight || frame.sight[i] !== 0);
      return simLit !== rgb[0] + rgb[1] + rgb[2] >= 6 ? tiles[k]! : null;
    })
    .filter((t) => t !== null);
  return { checked: points.length, mismatches };
}
