import Phaser from 'phaser';
import { createOpenLayer, LONGEST_SHADOW, type OpenFrame, type OpenLayer, type OpenLight } from '@html-games/light/webgl';
import { sunFromUrl, type BattleLayout, type LightLook, type TimeOfDay } from '../../config';
import { BIOME_IDS } from '../../content/biomes';
import { LIGHT } from '../../content/tuning';
import { sightRadius } from '../../sim/conditions';
import type { World } from '../../sim/world';
import { viewX, viewY } from '../../viewTransform';
import { hashSeed } from '../../sim/rng';
import { LIT_ROCKS, litOverlays, litSheet, makeLitSet, type LitPicture } from '../lit';
import { HEIGHTS } from '../lit/heights';
import { LOOKS } from '../looks';
import { levelsOf, place, within, type Affine, type HeightField } from './heights';
import { BattleLights, beamLines, headlights, lampLights, sunOf, testLights, timeOfDay } from './lights';
import { ADDED_DEPTH, LIGHT_DEPTH, litDepth } from './order';

/**
 * The dynamic light pilot (SPEC §11.5; docs/features/12-rendering.md "The light pilot"), behind
 * `?light` and loaded only then (main.ts). Phaser goes on drawing the colours on its own canvas,
 * as ever; the shared light package's open layer works the light in a WebGL2 context of its own,
 * on a canvas that is never shown. Each frame a battle:
 *
 * 1. builds one picture of heights for the field, a game pixel a pixel: every lit picture on
 *    screen placed where, and turned as, Phaser draws its colours (render/light/heights.ts);
 * 2. hands it to the layer with the sun and the battle's lights, and gets two pictures back on
 *    the one canvas: the light alone above, and below it what the lights add of their own colour;
 * 3. copies that into a Phaser texture and lays the two over everything lit, each with one blend:
 *    the light as `2 × light × colour`, then the added colour added on, both under everything
 *    light must not touch (render/light/order.ts).
 *
 * Both pictures are fixed to the ground: their corner is a whole game pixel of the world and moves
 * by whole game pixels, while Phaser draws them at the camera's own screen-pixel scroll.
 */

/** Game pixels of light past the view on every side: a shaking camera shows no unlit edge, and the corner can sit a pixel off the view's. */
const PAD = 8;
/** The Phaser texture the light picture is copied into each frame. */
const TEXTURE = 'light_picture';

/** A lit picture standing in the world: its heights (and undersides, where it has open air beneath) as levels of `top`, made when first drawn. */
interface Standing {
  pic: LitPicture;
  overlay: boolean;
  w: number;
  h: number;
  levels: Uint8Array;
  unders?: Uint8Array;
  top: number;
}

function standing(pic: LitPicture, overlay: boolean): Standing {
  const unders = pic.under && levelsOf(pic.under, LIGHT.top);
  return { pic, overlay, w: pic.w, h: pic.h, levels: levelsOf(pic.height, LIGHT.top), ...(unders ? { unders } : {}), top: LIGHT.top };
}

/** What of a Phaser game object the light reads: where it is drawn, and what with. */
interface Thing {
  type: string;
  depth?: number;
  blendMode?: number | string;
  visible?: boolean;
  alpha?: number;
  scrollFactorX?: number;
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  setDepth?(depth: number): unknown;
  setTexture?(key: string, frame: string): unknown;
  setFlipY?(flip: boolean): unknown;
  list?: Thing[];
  frame?: Phaser.Textures.Frame;
  flipX?: boolean;
  flipY?: boolean;
  displayOriginX?: number;
  displayOriginY?: number;
}

/** The pilot for this page: the light layer, the look, and the lit pictures. One, made before the game is. */
export class LightPilot {
  private readonly set = makeLitSet();
  private readonly swapped = new WeakSet<Phaser.Textures.Texture>();
  private readonly standing = new WeakMap<Phaser.Textures.Frame, Standing>();
  private blends: { light: number; added: number } | null = null;

  constructor(
    /** The layer's own canvas (never shown), which holds the light picture after each frame. */
    readonly canvas: HTMLCanvasElement,
    readonly layer: OpenLayer,
    /** Soft, or one of the two kept to compare it with: switched live by the dev console. */
    public look: LightLook,
  ) {}

  /** A battle's light, for the scene that draws it. */
  battle(scene: Phaser.Scene, layout: BattleLayout, world: World): BattleLight {
    return new BattleLight(this, scene, layout, world);
  }

  /**
   * Puts the lit pictures in place of the old ones, under the old keys and frames, for every
   * texture that has been made and not yet done: the boot's, and the two terrain sheets of each
   * biome and look, which are made with the first battle that needs them (and whose lit frames are
   * made then, all at once: `litSheet`). A picture no family has redrawn stays as it is, and lies
   * flat under the light.
   */
  swap(textures: Phaser.Textures.TextureManager): void {
    for (const [key, frames] of this.set) this.put(textures, key, frames, litOverlays().has(key));
    for (const biome of BIOME_IDS) {
      for (const look of LOOKS[biome]) {
        // As `lookSheets` names them (render/tileArt.ts).
        for (const part of ['tiles', 'clumps'] as const) {
          const key = `${part}_${biome}_${look.id}`;
          if (textures.exists(key) && !this.swapped.has(textures.get(key))) this.put(textures, key, litSheet(biome, look)[part], false);
        }
      }
    }
    this.rocks(textures);
  }

  /** Lit pictures over the frames of one texture that has been made, each where the old frame of its name and size is. */
  private put(textures: Phaser.Textures.TextureManager, key: string, frames: ReadonlyMap<string, LitPicture>, overlay: boolean): void {
    if (!textures.exists(key)) return;
    const tex = textures.get(key);
    if (this.swapped.has(tex) || !(tex instanceof Phaser.Textures.CanvasTexture)) return;
    this.swapped.add(tex);
    for (const [name, pic] of frames) {
      if (!tex.has(name)) continue;
      const frame = tex.get(name);
      if (frame.cutWidth !== pic.w || frame.cutHeight !== pic.h) continue;
      tex.getContext().putImageData(new ImageData(pic.rgba as Uint8ClampedArray<ArrayBuffer>, pic.w, pic.h), frame.cutX, frame.cutY);
      this.standing.set(frame, standing(pic, overlay));
    }
    tex.refresh();
  }

  /** The outcrop's stones as a sheet of their own, made once: one frame a picture, side by side. */
  private rocks(textures: Phaser.Textures.TextureManager): void {
    const frames = this.set.get(LIT_ROCKS);
    if (!frames || textures.exists(LIT_ROCKS)) return;
    const pics = [...frames];
    const tex = textures.createCanvas(LIT_ROCKS, pics.reduce((w, [, pic]) => w + pic.w, 0), Math.max(...pics.map(([, pic]) => pic.h)))!;
    let x = 0;
    for (const [name, pic] of pics) {
      tex.getContext().putImageData(new ImageData(pic.rgba as Uint8ClampedArray<ArrayBuffer>, pic.w, pic.h), x, 0);
      this.standing.set(tex.add(name, 0, x, 0, pic.w, pic.h)!, standing(pic, false));
      x += pic.w;
    }
    tex.refresh();
  }

  /**
   * A rock tile's picture, as the terrain made it (one of the old sheet's two frames, where that
   * frame is a lit one), given one of the outcrop's stones by where it stands, and turned over or
   * not: the stones lean no way, so either way up is right, and an outcrop of many tiles shows no
   * repeat. Once for each: it is then no longer the old frame. The stones' sheet is in one look's
   * colours (the temperate spring's), whichever look the tile's own sheet is in.
   */
  vary(o: Thing): void {
    // A sheet's numbered frames are named by numbers: only a terrain overlay sheet's names are read.
    const frame = o.frame;
    if (!frame?.texture.key.startsWith('clumps_') || !frame.name.startsWith('boulder') || !this.standing.has(frame)) return;
    const n = this.set.get(LIT_ROCKS)?.size ?? 0;
    if (n === 0 || !o.setTexture || !o.setFlipY) return;
    const h = hashSeed(o.x, o.y, 0x70c);
    o.setTexture(LIT_ROCKS, String(h % n));
    o.setFlipY(((h >>> 8) & 1) === 1);
  }

  /** The heights standing in a frame of a texture, as levels of `LIGHT.top` (made again if that has been changed); undefined for an old picture. */
  heightsOf(frame: Phaser.Textures.Frame): Standing | undefined {
    const s = this.standing.get(frame);
    if (s && s.top !== LIGHT.top) Object.assign(s, standing(s.pic, s.overlay));
    return s;
  }

  /**
   * The two blends that lay the light over the colours, added to Phaser's own once: the light
   * picture's, `2 × light × colour` (the light package's "2× multiply": 128 leaves a colour as
   * painted, 255 doubles it), and the added colour's, a plain sum (Phaser's own ADD weighs what it
   * adds by the alpha already on the canvas, which is not that).
   */
  blendModes(renderer: Phaser.Renderer.WebGL.WebGLRenderer): { light: number; added: number } {
    if (!this.blends) {
      const gl = renderer.gl;
      // Phaser 4.2.1's `addBlendMode` returns one less than the place it put the mode in.
      const add = (src: number, dst: number): number => (renderer.addBlendMode([src, dst], gl.FUNC_ADD), renderer.blendModes.length - 1);
      this.blends = { light: add(gl.DST_COLOR, gl.SRC_COLOR), added: add(gl.ONE, gl.ONE) };
    }
    return this.blends;
  }
}

/** The pilot, or null where there is no WebGL2: the game then draws as it always has, old pictures and all. */
export function makeLight(look: LightLook): LightPilot | null {
  const canvas = document.createElement('canvas');
  const layer = createOpenLayer(canvas);
  return layer && new LightPilot(canvas, layer, look);
}

/** One battle under the light: its time of day, its lights, its picture of heights, and the light picture over the field. */
export class BattleLight {
  /** The explosions and flashes alight; the effects add to them (render/effects.ts). */
  readonly lights = new BattleLights();
  /** Where the sun stands: `?sun=`, or night in a night battle, or drawn from the battle's seed. Switched live by the dev console. */
  time: TimeOfDay;
  /** The dev console's eight test lights, riding round the hull. */
  tests = false;
  /** The Behemoth's spotlights and the vehicles' headlights, lit by night; the dev console puts them out. */
  lamps = true;
  /** The look, for the page (the dev console switches it live). */
  get look(): LightLook {
    return this.pilot.look;
  }
  set look(look: LightLook) {
    this.pilot.look = look;
  }
  /** The picture of heights, and the same bytes as the levels are placed into. */
  private readonly heights: ImageData;
  private readonly field: HeightField;
  /** What the layer was last handed (for the measuring script). */
  last: OpenFrame | null = null;
  /** The light picture over the field, and over it the colour the lights add. */
  private images: Phaser.GameObjects.Image[] = [];
  private texture: Phaser.Textures.Texture | null = null;

  constructor(
    readonly pilot: LightPilot,
    private readonly scene: Phaser.Scene,
    private readonly layout: BattleLayout,
    world: World,
  ) {
    this.time = sunFromUrl() ?? (world.condition?.id === 'night' ? 'night' : timeOfDay(world.seed));
    const edge = 2 * (PAD + LONGEST_SHADOW);
    // A pixel more down the screen: the corner sits on a whole game pixel, up to a pixel above the view's.
    this.heights = new ImageData(layout.fieldW + edge, layout.height + 1 + edge);
    this.field = { w: this.heights.width, h: this.heights.height, data: new Uint32Array(this.heights.data.buffer) };
    // The last battle's light picture, if this is not the first.
    if (scene.textures.exists(TEXTURE)) scene.textures.remove(TEXTURE);
  }

  /** How far past the view, along the field, things must be drawn for their shadows to reach into it. */
  readonly reach = PAD + LONGEST_SHADOW;

  /** Once a frame, after every view has drawn: `dt` seconds on for the lights, then the frame's light. */
  update(dt: number, world: World): void {
    this.lights.step(dt);
    const cam = this.scene.cameras.main;
    // The lit view's corner on a whole game pixel of the world, and the height picture's, a shadow's length further out.
    const x = Math.floor(cam.scrollX + this.layout.fieldX) - PAD;
    const y = Math.floor(cam.scrollY) - PAD;
    this.build(x - LONGEST_SHADOW, y - LONGEST_SHADOW);
    this.light(x - LONGEST_SHADOW, y - LONGEST_SHADOW, world);
    this.show(x, y);
  }

  /** The picture of heights with its corner at (x0, y0), from everything lit that Phaser is about to draw; and the drawing order put right for the light. */
  private build(x0: number, y0: number): void {
    this.field.data.fill(0);
    const world: Affine = [1, 0, 0, 1, -x0, -y0];
    for (const o of this.scene.children.list as unknown as Thing[]) {
      if (typeof o.depth !== 'number') continue;
      const depth = litDepth({ type: o.type, depth: o.depth, glows: o.blendMode === Phaser.BlendModes.ADD });
      if (depth !== o.depth) o.setDepth?.(depth);
      this.pilot.vary(o);
      if (depth < LIGHT_DEPTH && o.scrollFactorX === 1) this.stand(o, world);
    }
  }

  /** Places what `o` stands in the field: its own picture's heights, or a container's parts in the order they are drawn. */
  private stand(o: Thing, parent: Affine): void {
    // What isn't drawn throws no shadow (a unit out of sight must not be given away by one), and a glow is no surface.
    if (o.visible === false || (o.alpha ?? 1) < 0.5 || o.blendMode === Phaser.BlendModes.ADD) return;
    if (o.list) {
      const m = within(parent, o.x, o.y, o.rotation, o.scaleX, o.scaleY);
      for (const part of o.list) this.stand(part, m);
      return;
    }
    const s = o.frame && this.pilot.heightsOf(o.frame);
    if (!s) return;
    // As Phaser places an image: about its origin, a flipped one mirrored in place.
    const m = within(parent, o.x, o.y, o.rotation, o.scaleX * (o.flipX ? -1 : 1), o.scaleY * (o.flipY ? -1 : 1));
    const ox = o.displayOriginX ?? 0;
    const oy = o.displayOriginY ?? 0;
    const sink = s.overlay ? Math.ceil((HEIGHTS.behemoth.dent / LIGHT.top) * 255) + 1 : undefined;
    place(this.field, s, within(m, o.flipX ? ox - s.w : -ox, o.flipY ? oy - s.h : -oy, 0, 1, 1), sink);
  }

  /** The height, in game pixels, of what stands at a point of the view (0 off the picture). */
  private heightAt(x0: number, y0: number, x: number, y: number): number {
    const i = Math.floor(x - x0);
    const j = Math.floor(y - y0);
    if (i < 0 || j < 0 || i >= this.field.w || j >= this.field.h) return 0;
    return ((this.field.data[j * this.field.w + i]! & 0xff) / 255) * LIGHT.top;
  }

  /** The layer works the light for the height picture at (x0, y0). */
  private light(x0: number, y0: number, world: World): void {
    const b = world.behemoth;
    const placed: OpenLight[] = [...this.lights.lights(), ...(this.tests ? testLights(viewX(b.x, b.y), viewY(b.x)) : [])];
    // Each light's own height is over whatever it stands on (a flash over its barrel), or that would shade it all.
    for (const l of placed) l.z += this.heightAt(x0, y0, l.x, l.y);
    const lines = beamLines(world.lanes);
    if (this.lamps && this.time === 'night') {
      // The hull's spotlights and the vehicles' headlights, by night: each already stands clear of what carries it.
      const sight = sightRadius(world);
      placed.push(...lampLights(b, sight));
      // The headlights throw shadows only while the cap has room after everything else that does.
      placed.push(...headlights(world.enemies, b, sight, LIGHT.casters - [...placed, ...lines].filter((l) => l.shadows).length));
    }
    this.last = {
      heights: this.heights,
      area: { x: x0, y: y0, w: this.field.w, h: this.field.h },
      top: LIGHT.top,
      margin: LONGEST_SHADOW,
      sun: sunOf(this.time),
      lights: placed,
      lines,
      casters: LIGHT.casters,
      least: LIGHT.least,
      steps: LIGHT.steps,
      shadow: LIGHT.shadow,
      look: this.look,
      added: true,
    };
    this.pilot.layer.render(this.last);
  }

  /** The layer's canvas into Phaser, and its two halves laid over the field with their corner at (x, y) of the world. */
  private show(x: number, y: number): void {
    const { canvas } = this.pilot;
    const { scene } = this;
    const renderer = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    const gl = renderer.gl;
    // The layer sizes its canvas (three times finer in the smooth look): a new size is a new texture.
    if (!this.texture || this.texture.source[0]!.width !== canvas.width || this.texture.source[0]!.height !== canvas.height) {
      if (scene.textures.exists(TEXTURE)) scene.textures.remove(TEXTURE);
      this.texture = scene.textures.create(TEXTURE, canvas, canvas.width, canvas.height)!;
      const half = canvas.height / 2;
      const blends = this.pilot.blendModes(renderer);
      // The light in the canvas's upper half, what the lights add in its lower: the added colour drawn straight after the light, under every mark.
      const halves = [
        { frame: 'light', top: 0, depth: LIGHT_DEPTH, blend: blends.light },
        { frame: 'added', top: half, depth: ADDED_DEPTH, blend: blends.added },
      ];
      halves.forEach(({ frame, top, depth, blend }, i) => {
        this.texture!.add(frame, 0, 0, top, canvas.width, half);
        this.images[i] ??= scene.add.image(0, 0, TEXTURE, frame).setOrigin(0, 0).setDepth(depth).setBlendMode(blend);
        this.images[i]!.setTexture(TEXTURE, frame);
      });
    }
    const source = this.texture.source[0]!;
    // Straight onto the texture, with the filter the look wants (a canvas texture's own refresh sets it back to nearest every time).
    const filter = this.look === 'smooth' ? gl.LINEAR : gl.NEAREST;
    source.glTexture!.update(canvas, canvas.width, canvas.height, source.flipY, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, filter, filter, gl.RGBA);
    // The same ground whatever the look: the picture covers the field less the shadows' margin.
    for (const image of this.images) image.setPosition(x, y).setDisplaySize(this.field.w - 2 * LONGEST_SHADOW, this.field.h - 2 * LONGEST_SHADOW);
  }
}
