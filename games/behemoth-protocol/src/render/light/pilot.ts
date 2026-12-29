import Phaser from 'phaser';
import { createRateClock } from '@html-games/light/machine';
import { createOpenLayer, LONGEST_SHADOW, MAX_LIGHTS, type OpenFrame, type OpenLayer, type OpenLight, type OpenLine } from '@html-games/light/webgl';
import { battleLayout, PERF_SEED, RESOLUTION, type BattleLayout, type LampKind, type LampLever, type LightLook, type LightRate, type TimeOfDay } from '../../config';
import { lightQuality, lightRate, noteHandOver, outsideKey, rateSource, setLitSky } from './lightSwitch';
import { BIOME_IDS, type BiomeId } from '../../content/biomes';
import type { ChassisId } from '../../content/chassis';
import type { ArmorKind } from '../../content/upgrades';
import { stormy } from '../../content/conditions';
import { CONCEALMENT, LIGHT } from '../../content/tuning';
import { sightRadius } from '../../sim/conditions';
import type { World } from '../../sim/world';
import { viewX, viewY } from '../../viewTransform';
import { hashSeed } from '../../sim/rng';
import { BASE_FRAME, LIT_POSTS, LIT_ROCKS, litOverlays, litOwnSheets, litSheet, makeLitSet, MIDDLE, rockChoice, rocksFor, rockSheet, stepSheet, stepsFor, type LitPicture, type LitSheet } from '../lit';
import { lightOnce, pictureOnce, setOnce, sheetOnce } from '../lit/once';
import { armorKeys, armorSet } from '../lit/armor';
import { HEIGHTS } from '../lit/heights';
import { LOOKS, type Look } from '../looks';
import { TILE } from '../views/tileFrames';
import { deckUnder, FULL, LEVEL, levelsOf, markOf, meetsGroundOf, place, Still, within, type Affine, type Footing, type HeightField, type HeightPicture, type Placing } from './heights';
import { beamLights, flamesOf, NOTHING_DRAWN, reactorLight, type Drawn } from './drawn';
import { Fade, type Offer } from './fade';
import { FireLights } from './fires';
import { Lamps, underMonolith, type LampSky } from './lamps';
import { BattleLights, beamLines, keyedHeadlights, lampLights, overcast, sunOf, testLights, timeOfDay, trafficLights } from './lights';
import { ADDED_DEPTH, LIGHT_DEPTH, litDepth } from './order';
import type { Pools } from './pools';
import { rateLine, SKIP } from './rate';
import { searchLights } from './searchlights';
import { StreetLights } from './streets';
import { BuildingLights } from './windows';
import { STORM } from '../effects/weatherView';

/**
 * The dynamic light (SPEC §11.5; docs/features/12-light-pilot.md "The light pilot"), on by default
 * and made at the page's start at every quality (main.ts, render/light/lightSwitch.ts): it holds the lit
 * pictures, and the same pictures lit once by a fixed light (render/lit/once.ts), which are what
 * quality off draws, with no light worked a frame, and what the screens outside the battle show.
 * At full and low, Phaser goes on drawing the colours on its own canvas, as ever; the shared light
 * package's open layer works the light in a WebGL2 context of its own, on a canvas that is never
 * shown. Each frame a battle:
 *
 * 1. builds one picture of heights for the field, a game pixel a pixel: the ground and what the
 *    terrain stands on it, kept from the frame before and brought up to date where it changed, and
 *    then every lit picture that moves, placed where, and turned as, Phaser draws its colours, on
 *    the ground under it (render/light/heights.ts);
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
/** The lit families' own sheets, which the pilot makes in a grid of its own (`own`): the boulders, the lamp posts. */
const OWN_SHEETS: readonly string[] = [LIT_ROCKS, LIT_POSTS];
/** The boot's textures whose numbered frames lie side by side (`unmade`); every other's lie one under another. */
const ACROSS: ReadonlySet<string> = new Set(['drone', 'drone_hunter', 'drone_sentinel', 'sk_fan', 'sk_skirt', 'st_hatch', 'st_leg']);

/** A lit picture standing in the world: its heights (and undersides, where it has open air beneath) as levels of `top`, made when first drawn. */
interface Standing extends HeightPicture {
  pic: LitPicture;
  overlay: boolean;
  top: number;
}

function standing(pic: LitPicture, overlay: boolean): Standing {
  const levels = levelsOf(pic.height, LIGHT.top);
  const unders = pic.under && levelsOf(pic.under, LIGHT.top);
  return { pic, overlay, w: pic.w, h: pic.h, levels, ...(unders ? { unders } : {}), mark: markOf(levels, unders), top: LIGHT.top };
}

/** What the terrain has said of a picture it draws that never moves (`LightPilot.still`, `ground`). */
interface Declared {
  /** Things stand on it (a road, a deck, the painted ground; 'deck': a bridge's deck, which a thing partly on stands on at its plates' height, over what is beside it too); or it stands on the ground itself (a tree, a house). */
  floor: Floor;
  /** The painted ground's own heights, in game pixels, a row `width` long at a time. */
  heights?: Float32Array;
  width?: number;
  /** Those heights as levels of the top they were made for. */
  made?: { top: number; pic: HeightPicture };
}

/** What the terrain says a still picture is to what stands on it (`LightPilot.still`). */
type Floor = boolean | 'deck' | 'over';

/** What of a Phaser game object the light reads: where it is drawn, and what with. */
export interface Thing {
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
  /** A tile sprite's area, and how its picture is tiled across it. */
  width?: number;
  height?: number;
  tilePositionX?: number;
  tilePositionY?: number;
  tileScaleX?: number;
  tileScaleY?: number;
  tileRotation?: number;
}

/** The pilot for this page: the light layer (none at off), the look, and the lit pictures, as they are and lit once. One, made before the game is. */
export class LightPilot {
  private readonly set = makeLitSet();
  /** The same pictures lit once by the fixed light (`LIGHT.once`): what a battle at off draws, and the screens outside the battle at every quality. */
  private readonly once = setOnce(this.set, litOverlays());
  /** A biome and look's two terrain sheets lit once, made when a battle at off first needs them. */
  private readonly onceSheets = new Map<string, LitSheet>();
  /** A biome and look's boulders at their other heights (`rocksFor`), its steps' bands (`stepsFor`), and the families' own sheets (`litOwnSheets`: the dry wrecks, a cutting's pieces) lit once, by the key of their texture, made when a battle at off first needs them. */
  private readonly onceLooks = new Map<string, ReadonlyMap<string, LitPicture>>();
  /** Which pictures a texture holds now: the lit ones, for the light to work over (true), or lit once (false). */
  private readonly holds = new WeakMap<Phaser.Textures.Texture, boolean>();
  /** The battle hull and the kind of armor its plates are drawn in (`dress`); null: every hull's plates composite's. */
  private armor: { chassis: ChassisId; kind: ArmorKind } | null = null;
  /** Which kind's plates a texture holds now (undefined: composite's, or not a plate). */
  private readonly wears = new WeakMap<Phaser.Textures.Texture, ArmorKind>();
  /** Whether a layer was asked for and the browser has no WebGL2 to make one with. */
  private refused = false;
  private readonly standing = new WeakMap<Phaser.Textures.Frame, Standing>();
  private readonly stills = new WeakMap<object, Declared>();
  private readonly riding = new WeakMap<object, number>();
  private readonly covering = new WeakSet<object>();
  private readonly floating = new WeakSet<object>();
  private readonly beneath = new WeakMap<object, Thing>();
  private blends: { light: number; added: number } | null = null;

  constructor(
    /** The layer's own canvas (never shown), which holds the light picture after each frame. */
    readonly canvas: HTMLCanvasElement,
    /** The light layer: null at off until the dev console's lever asks for the light, and for good without WebGL2. */
    public layer: OpenLayer | null,
    /** Soft, the game's, or one of the two kept to compare it with: switched live by the dev console. */
    public look: LightLook = 'soft',
  ) {}

  /** Makes the light layer if there is none (the lever from off on a page that began at off): false where the browser has no WebGL2. */
  openLayer(): boolean {
    if (!this.layer && !this.refused) {
      this.layer = createOpenLayer(this.canvas);
      this.refused = !this.layer;
    }
    return !!this.layer;
  }

  /** The rate a battle's light is handed over at (`lightRate`, render/light/lightSwitch.ts), for the performance report, which imports no value from the game's modules. */
  rate(): LightRate {
    return lightRate();
  }

  /** The rate and where it comes from in a line (`rateLine`, render/light/rate.ts), for the performance report. */
  rateLine(): string {
    return rateLine(rateSource(), LIGHT.slowHandOver);
  }

  /** A battle's light, for the scene that draws it, with what the page asks of it (`asked`); it keeps the battle hull's plates in its armor's look (`dress`). */
  battle(scene: Phaser.Scene, layout: BattleLayout, world: World, asked: LightAsk = {}): BattleLight {
    return new BattleLight(this, scene, layout, world, asked, (b) => this.dress(scene.textures, b.chassis.id, b.upgrades.armorFit?.kind));
  }

  /**
   * Puts the lit pictures in their textures, under their keys and frames, for every texture that
   * has been made: the boot's (`unmade`), and the two terrain sheets of each biome and look,
   * which are made with the first battle that needs them (and whose lit frames are made then, all
   * at once: `litSheet`, with the look's boulders at their other heights on a sheet of their own,
   * `rockSheet`, and its steps' bands on another, `stepSheet`). With the light worked (full, low) they are the lit pictures; at off, the
   * same lit once (a biome and look's sheets lit once when a battle at off first needs them). Said
   * again when the quality changes (the dev console's lever), it puts the other set in where a
   * texture holds the wrong one; else it does nothing to a texture already done. The copies of the
   * boot's textures kept for the screens outside the battle (`keepOutside`, made first at boot) hold
   * the pictures lit once at every quality. A texture no lit picture is named for (the map's icons,
   * the boats, the effects: render/lit/exempt.ts) stays as it was painted.
   */
  swap(textures: Phaser.Textures.TextureManager): void {
    const worked = lightQuality() !== 'off';
    this.unmade(textures);
    for (const [key, frames] of this.set) {
      const outside = outsideKey(textures, key);
      if (outside !== key) this.put(textures, outside, frames, this.once.get(key)!, false, false);
      this.boot(textures, key, worked);
    }
    for (const biome of BIOME_IDS) {
      for (const look of LOOKS[biome]) {
        // As `lookSheets` names them (render/oldPictures/tileArt.ts).
        for (const part of ['tiles', 'clumps'] as const) {
          const key = `${part}_${biome}_${look.id}`;
          if (textures.exists(key) && this.holds.get(textures.get(key)) !== worked) this.put(textures, key, litSheet(biome, look)[part], (worked ? litSheet(biome, look) : this.sheetOnce(biome, look))[part], worked, false);
        }
        if (!textures.exists(`clumps_${biome}_${look.id}`)) continue;
        // The rock's by hand; every other family's from its own list (`LitFamily.own`: the dry wrecks, a cutting's pieces).
        for (const { key, frames, edges } of [
          { key: rockSheet(`${biome}_${look.id}`), frames: rocksFor(biome, look), edges: 'clear' as const },
          { key: stepSheet(`${biome}_${look.id}`), frames: stepsFor(biome, look), edges: 'clear' as const },
          ...litOwnSheets(biome, look),
        ])
          this.own(textures, key, frames, worked ? frames : this.lookOnce(key, frames, edges), worked);
      }
    }
    for (const key of OWN_SHEETS) this.own(textures, key, this.set.get(key)!, worked ? this.set.get(key)! : this.once.get(key)!, worked);
  }

  /**
   * The boot's textures (`bootKeys`), where none has been made, at their sizes and holding nothing
   * yet: one picture's at its size; numbered frames ('0', '1', …, all of a size) one under another,
   * or side by side (`ACROSS`), the texture just big enough to hold them. The boot asks before it
   * copies them for the screens outside the battle (`keepOutside`), and `swap` asks first, so it
   * finds every one to fill.
   */
  unmade(textures: Phaser.Textures.TextureManager): void {
    for (const key of this.bootKeys()) {
      if (textures.exists(key)) continue;
      const frames = this.set.get(key)!;
      const lone = frames.get(BASE_FRAME);
      if (lone) {
        textures.createCanvas(key, lone.w, lone.h);
        continue;
      }
      const { w, h } = frames.get('0')!;
      const across = ACROSS.has(key);
      const tex = textures.createCanvas(key, across ? frames.size * w : w, across ? h : frames.size * h)!;
      for (let f = 0; f < frames.size; f++) tex.add(String(f), 0, across ? f * w : 0, across ? 0 : f * h, w, h);
    }
  }

  /**
   * The battle hull's plates in the look of its armor (`kind`; undefined: composite), from a battle's
   * first frame and each frame after (`BattleLight.update`), so the dev console's *Armor* row shows
   * within the frame: its plate, side-piece (pods, legs, skirts, flank rows), and wear textures take
   * the kind's pictures (lit, or lit once at off),
   * and their heights stand there. Every other hull's plates go back to composite's, so no battle
   * shows the kind of one before. The copies for the screens outside the battle stay composite's.
   * Nothing is done when nothing has changed.
   */
  dress(textures: Phaser.Textures.TextureManager, chassis: ChassisId, kind: ArmorKind | undefined): void {
    const was = this.armor;
    if (was?.chassis === chassis && was.kind === kind) return;
    if (!was && !kind) return;
    this.armor = kind ? { chassis, kind } : null;
    const worked = lightQuality() !== 'off';
    for (const key of new Set([...(was ? armorKeys(was.chassis) : []), ...(kind ? armorKeys(chassis) : [])])) this.boot(textures, key, worked);
  }

  /** A boot texture's pictures put in, as `swap` puts them: the battle hull's plates in its armor's kind (`dress`). */
  private boot(textures: Phaser.Textures.TextureManager, key: string, worked: boolean): void {
    const kind = this.armor && armorKeys(this.armor.chassis).has(key) ? this.armor.kind : undefined;
    const dressed = kind && armorSet(this.armor!.chassis, kind);
    const lit = dressed ? dressed.lit.get(key)! : this.set.get(key)!;
    const once = dressed ? dressed.once.get(key)! : this.once.get(key)!;
    this.put(textures, key, lit, worked ? lit : once, worked, litOverlays().has(key), kind);
  }

  /** A look's own sheet (its boulders at their other heights, its steps' bands, a family's own: the dry wrecks, a cutting's pieces) lit once, made the first time it is asked for, and kept. */
  private lookOnce(key: string, frames: ReadonlyMap<string, LitPicture>, edges: 'clear' | 'repeat'): ReadonlyMap<string, LitPicture> {
    let once = this.onceLooks.get(key);
    if (!once) this.onceLooks.set(key, (once = new Map([...frames].map(([name, pic]) => [name, pictureOnce(pic, edges)]))));
    return once;
  }

  /** A biome and look's two terrain sheets lit once, made the first time they are asked for, and kept. */
  private sheetOnce(biome: BiomeId, look: Look): LitSheet {
    const id = `${biome}_${look.id}`;
    let sheet = this.onceSheets.get(id);
    if (!sheet) this.onceSheets.set(id, (sheet = sheetOnce(litSheet(biome, look))));
    return sheet;
  }

  /** A chunk of painted ground's colours lit once (`GroundPainter`'s pixels and heights, a row `width` long at a time), as a battle at off draws it: it joins the chunks beside it. */
  groundOnce(pixels: Uint8ClampedArray, heights: Float32Array, width: number): Uint8ClampedArray {
    return lightOnce(pixels, heights, width, heights.length / width, 'repeat');
  }

  /** The boot's textures whose pictures `swap` takes (the terrain's sheets, made with a battle, are not among them). */
  bootKeys(): string[] {
    return [...this.set.keys()].filter((key) => !OWN_SHEETS.includes(key));
  }

  /**
   * Lit pictures (`lit`) into the frames of one texture that has been made, each where the frame of
   * its name and size is, in the colours of `shown` (the same pictures, or the same lit once:
   * `worked` says which, and if the texture holds those already nothing is done). What stands there
   * is the lit picture's heights either way. A hull's plate or wear holds the pictures of a kind of
   * armor (`kind`), and is put again when that changes.
   */
  private put(textures: Phaser.Textures.TextureManager, key: string, lit: ReadonlyMap<string, LitPicture>, shown: ReadonlyMap<string, LitPicture>, worked: boolean, overlay: boolean, kind?: ArmorKind): void {
    if (!textures.exists(key)) return;
    const tex = textures.get(key);
    if ((this.holds.get(tex) === worked && this.wears.get(tex) === kind) || !(tex instanceof Phaser.Textures.CanvasTexture)) return;
    this.holds.set(tex, worked);
    if (kind) this.wears.set(tex, kind);
    else this.wears.delete(tex);
    for (const [name, pic] of lit) {
      if (!tex.has(name)) continue;
      const frame = tex.get(name);
      if (frame.cutWidth !== pic.w || frame.cutHeight !== pic.h) continue;
      tex.getContext().putImageData(new ImageData(shown.get(name)!.rgba as Uint8ClampedArray<ArrayBuffer>, pic.w, pic.h), frame.cutX, frame.cutY);
      this.standing.set(frame, standing(pic, overlay));
    }
    tex.refresh();
  }

  /**
   * A sheet of the lit pictures' own, laid out here (`OWN_SHEETS`: the outcrop's boulders,
   * every biome's and look's; the lamp posts; and a look's boulders at their other heights), made
   * once (one frame a picture, in rows), holding the lit ones (`worked`) or the same lit once (`shown`).
   */
  private own(textures: Phaser.Textures.TextureManager, key: string, frames: ReadonlyMap<string, LitPicture>, shown: ReadonlyMap<string, LitPicture>, worked: boolean): void {
    if (!textures.exists(key)) {
      const pics = [...frames];
      const [w, h] = [Math.max(...pics.map(([, pic]) => pic.w)), Math.max(...pics.map(([, pic]) => pic.h))];
      const across = Math.ceil(Math.sqrt(pics.length));
      const tex = textures.createCanvas(key, across * w, Math.ceil(pics.length / across) * h)!;
      pics.forEach(([name, pic], k) => tex.add(name, 0, (k % across) * w, Math.floor(k / across) * h, pic.w, pic.h));
    }
    this.put(textures, key, frames, shown, worked, false);
  }

  /**
   * A rock tile's picture, as the terrain made it (one of the overlay sheet's two boulder frames),
   * given one of its look's boulders by where it stands, at the height it is drawn at (`level`,
   * render/views/rockHeights.ts), and turned over or not (`rockChoice`). The
   * terrain view says it as it makes the tile's overlay, at every quality; a frame's build says it
   * of everything it orders, and finds nothing to do for a boulder already given its picture (it is
   * then no longer on that frame). Where the terrain's sheet holds no pictures yet (no swap yet),
   * nothing is done.
   */
  vary(o: Thing, level = MIDDLE): void {
    // A sheet's numbered frames are named by numbers: only a terrain overlay sheet's names are read.
    const frame = o.frame;
    const key = frame?.texture.key;
    if (!key?.startsWith('clumps_') || !frame!.name.startsWith('boulder') || !this.standing.has(frame!) || !o.setTexture || !o.setFlipY) return;
    // The tile's place on the grid: the terrain's jitter and its overlay's corner are well within half a tile.
    const [tx, ty] = [Math.round(o.x / TILE), Math.round(o.y / TILE)];
    const chosen = rockChoice(key.slice('clumps_'.length), tx, ty, level);
    o.setTexture(chosen.key, chosen.frame);
    o.setFlipY(chosen.flipY);
  }

  /** The heights standing in a frame of a texture, as levels of `LIGHT.top` (made again if that has been changed); undefined for a picture the light leaves alone (render/lit/exempt.ts). */
  heightsOf(frame: Phaser.Textures.Frame): Standing | undefined {
    const s = this.standing.get(frame);
    if (s && s.top !== LIGHT.top) Object.assign(s, standing(s.pic, s.overlay));
    return s;
  }

  /**
   * The terrain says that a picture it draws never moves, so its heights are worked once and kept
   * until it changes (its frame, its place, whether it is shown) or goes. `floor`: things stand on
   * it (a road, a bridge's deck, fallen trees: its heights lie on the painted ground and are ground
   * too); else it stands on the ground itself (a tree, a house, a wall). 'deck': a bridge's deck
   * (over water, a dry bed, ice, or a rail cutting), a floor that a unit any part of which is on it
   * stands on at its plates' height, over what is beside it too, with nothing of the deck shading
   * it (`Footing.decked`, `Placing.deck`). 'over': an
   * overpass's deck, standing with open air under it, lifting nothing and no bridge's deck to the
   * rule above: what moves and is drawn under it stands in its open air, what is drawn over it (the
   * hull, the trailer) covers it where the two meet (`Placing.overpass`). Say it again when that changes.
   */
  still(o: object, floor: Floor): void {
    const said = this.stills.get(o);
    if (said) said.floor = floor;
    else this.stills.set(o, { floor });
  }

  /** The terrain gives the painted ground's own heights for the picture that shows them: one a pixel, in game pixels above the lowest the ground goes, a row `width` long at a time. */
  ground(o: object, heights: Float32Array, width: number): void {
    this.stills.set(o, { floor: true, heights, width });
  }

  /**
   * A view says that something it draws rides `px` game pixels higher than its picture's heights say
   * (lower, if under 0): troops on a carrier's deck, a gun on a hull whose deck is not the one its
   * picture was drawn for. A container's parts ride with it, each by its own besides. It holds
   * until said again; 0 takes it back.
   */
  rides(o: object, px: number): void {
    if (px) this.riding.set(o, px);
    else this.riding.delete(o);
  }

  /**
   * A view says that `o` covers whatever it is drawn over (the Monolith over the ground it razes,
   * the units under its prow, and a hull it has caught): where it has a pixel, its heights are the
   * only ones there, and they stand over the lowest the ground goes, not on the ground under it, so
   * nothing under it lifts it or shows through it (its view says how high its foot is, with
   * `rides`). What is drawn over it stands on it as ever. Once, when it is made; a container's parts
   * cover with it.
   */
  covers(o: object): void {
    this.covering.add(o);
  }

  /** Whether `o` covers what it is drawn over. */
  coversOf(o: object): boolean {
    return this.covering.has(o);
  }

  /**
   * A view says that `o` floats (a boat, its wake, a boat going down): it passes under a bridge's
   * deck and is never on one, so it stands on the water where it is, not on the deck over it
   * (`FieldBuild.deckOf`). Once, when it is made.
   */
  afloat(o: object): void {
    this.floating.add(o);
  }

  /** Whether `o` floats. */
  afloatOf(o: object): boolean {
    return this.floating.has(o);
  }

  /**
   * A view says that `o` is drawn under `over`, another part of the same container (a barrel under
   * its turret): where `over` is drawn, `o` is not seen and stands nothing, so it throws no shadow and
   * shades nothing from there; past it, `o` stands as ever. Once, when it is made.
   */
  drawnUnder(o: object, over: object): void {
    this.beneath.set(o, over as Thing);
  }

  /** What `o` is drawn under, if a view said so. */
  drawnUnderOf(o: object): Thing | undefined {
    return this.beneath.get(o);
  }

  /** What the terrain said of `o`, if it is a picture that never moves. */
  stillOf(o: object): Declared | undefined {
    return this.stills.get(o);
  }

  /** How much higher than its picture says `o` rides, in game pixels. */
  rideOf(o: object): number {
    return this.riding.get(o) ?? 0;
  }

  /** The painted ground's heights as a picture of levels of `LIGHT.top` (made again if that has been changed). */
  groundOf(said: Declared): HeightPicture | undefined {
    if (!said.heights || !said.width) return undefined;
    if (said.made?.top !== LIGHT.top) said.made = { top: LIGHT.top, pic: { w: said.width, h: said.heights.length / said.width, levels: levelsOf(said.heights, LIGHT.top) } };
    return said.made.pic;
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

/**
 * The pilot, in the soft look, with the light layer where the light is to be worked (`worked`: the
 * page is at full or low) and the browser has WebGL2 to make it with; without one the page is at
 * off, and draws the pictures lit once with no light worked a frame.
 */
export function makeLight(worked: boolean): LightPilot {
  const pilot = new LightPilot(document.createElement('canvas'), null);
  if (worked) pilot.openLayer();
  return pilot;
}

/** The picture of heights a battle's light is handed, in game pixels: the field's view, `PAD` and a shadow's length further out on every side. */
function fieldSize(layout: BattleLayout): { w: number; h: number } {
  const edge = 2 * (PAD + LONGEST_SHADOW);
  // A pixel more down the screen: the corner sits on a whole game pixel, up to a pixel above the view's.
  return { w: layout.fieldW + edge, h: layout.height + 1 + edge };
}

/**
 * The start's light check's frame (render/light/lightChoice.ts; FEATURES §12 "The light chosen at the
 * start"): a battle's at full, of the size, look, and margin a battle's light is handed at the
 * page's resolution (`fieldSize`, as `light()` hands it), under the sun of the performance report's
 * battle (`PERF_SCENE`: a clear morning), with five lights of the kinds it hands ten seconds in
 * (two blasts and two fires throwing shadows, the reactor's glow), over ground made up to stand as
 * a temperate field's does: low and rolling, with trees, houses, and the hull on about a tenth of
 * it. The same every visit: no dice, the battle's seed hash.
 */
export function probeFrame(): OpenFrame {
  const { w, h } = fieldSize(battleLayout(RESOLUTION, TILE));
  const heights = new ImageData(w, h);
  const data = new Uint32Array(heights.data.buffer);
  const stand = (i: number, px: number) => {
    const v = Math.round((Math.min(px, LIGHT.top) / LIGHT.top) * FULL);
    // The whole level in red, the finer part in alpha (`fine`): solid to the ground.
    if (v > ((data[i]! & 0xff) * LEVEL + (data[i]! >>> 24))) data[i] = (((v % LEVEL) << 24) | Math.floor(v / LEVEL)) >>> 0;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) stand(y * w + x, 0.8 + 0.6 * Math.sin(x / 37) * Math.cos(y / 53) + 0.2 * Math.sin((x + y) / 11));
  const box = (x0: number, y0: number, bw: number, bh: number, px: number) => {
    for (let y = Math.max(0, y0); y < Math.min(h, y0 + bh); y++) for (let x = Math.max(0, x0); x < Math.min(w, x0 + bw); x++) stand(y * w + x, px);
  };
  // A tree in about one in four squares of 24, a house in one in twelve.
  const CELL = 24;
  for (let cy = 0; cy * CELL < h; cy++) {
    for (let cx = 0; cx * CELL < w; cx++) {
      const r = hashSeed(cx, cy, 0x11c);
      const [ox, oy] = [cx * CELL + (r % 13), cy * CELL + ((r >>> 4) % 13)];
      if (r % 100 < 25) {
        const radius = 4 + ((r >>> 8) % 3);
        const tall = 9 + ((r >>> 12) % 6);
        for (let y = -radius; y <= radius; y++) {
          for (let x = -radius; x <= radius; x++) {
            const d = Math.hypot(x, y) / radius;
            if (d <= 1 && ox + x >= 0 && ox + x < w && oy + y >= 0 && oy + y < h) stand((oy + y) * w + ox + x, tall * (1 - 0.4 * d * d));
          }
        }
      } else if (r % 100 < 33) box(ox, oy, 10 + ((r >>> 8) % 5), 12 + ((r >>> 12) % 5), 11 + ((r >>> 16) % 6));
    }
  }
  // The hull, where a battle's camera holds it, the reactor's glow over it.
  const [hx, hy] = [Math.round(w / 2), Math.round(h * 0.63)];
  box(hx - 18, hy - 28, 36, 56, 22);
  box(hx - 8, hy - 10, 16, 20, 28);
  const glow = (dx: number, dy: number, z: number, reach: number, strength: number, add: number, color: [number, number, number], shadows: boolean): OpenLight => ({ x: hx + dx, y: hy + dy, z, reach, strength, add, color, shadows });
  return {
    heights,
    fine: true,
    area: { x: 0, y: 0, w, h },
    top: LIGHT.top,
    margin: LONGEST_SHADOW,
    sun: sunOf(timeOfDay(PERF_SEED)),
    lights: [
      glow(84, 21, 12, 55, 0.5, 0.8, [1, 0.52, 0.2], true),
      glow(77, 18, 8, 45, 0.5, 0.8, [1, 0.52, 0.2], true),
      glow(0, 0, 30, 22, 0.24, 0.8, [0.37, 0.95, 1], false),
      glow(48, 5, 12, 32, 0.15, 0.6, [0.97, 0.54, 0.18], true),
      glow(-96, 133, 9, 32, 0.17, 0.6, [0.96, 0.54, 0.18], true),
    ],
    lines: [],
    casters: LIGHT.casters,
    least: LIGHT.least,
    steps: LIGHT.steps,
    shadow: LIGHT.shadow,
    look: 'soft',
    added: true,
  };
}

/** What the pilot tells a frame's build of a thing Phaser draws. */
type Reader = Pick<LightPilot, 'heightsOf' | 'vary' | 'stillOf' | 'rideOf' | 'groundOf' | 'coversOf' | 'drawnUnderOf' | 'afloatOf'>;

/** What a still picture was when its heights were last set: while it is the same, nothing is worked. */
interface Kept {
  frame: Phaser.Textures.Frame | undefined;
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  flipX: boolean | undefined;
  flipY: boolean | undefined;
  alpha: number;
  floor: Floor;
  heights: Float32Array | undefined;
  turn: number;
}

/**
 * How much of `o` Phaser draws as a surface, 0 to 1: its alpha, and none where it isn't drawn (a
 * unit out of sight must not be given away by a shadow) or is a glow (no surface).
 */
const drawnAlpha = (o: Thing): number => (o.visible === false || o.blendMode === Phaser.BlendModes.ADD ? 0 : Math.max(0, Math.min(1, o.alpha ?? 1)));

/**
 * A picture drawn at `alpha` stands that share of its height (and its undersides that share of
 * theirs), so what it throws rises and falls with how much of it is drawn: a unit fading into
 * sight comes up from flat, its shadow with it, and never switches on at once. At 1 it is as it is.
 */
function standingAt(s: HeightPicture, alpha: number): HeightPicture {
  if (alpha >= 1) return s;
  const scale = (list: Uint16Array) => list.map((v) => Math.round(v * alpha));
  return { w: s.w, h: s.h, levels: scale(s.levels), ...(s.unders ? { unders: scale(s.unders) } : {}) };
}

/** A picture's pixels (or a tile sprite's area, `w` × `h`) to its parent's, as Phaser places an image: about its origin, a flipped one mirrored in place. */
function placing(parent: Affine, o: Thing, w: number, h: number): Affine {
  const m = within(parent, o.x, o.y, o.rotation, o.scaleX * (o.flipX ? -1 : 1), o.scaleY * (o.flipY ? -1 : 1));
  const ox = o.displayOriginX ?? 0;
  const oy = o.displayOriginY ?? 0;
  return within(m, o.flipX ? ox - w : -ox, o.flipY ? oy - h : -oy, 0, 1, 1);
}

/**
 * A tile sprite's area to its picture's pixels, as Phaser's tiling reads its texture: turned back by
 * `tileRotation`, shrunk by `tileScale`, and moved on by `tilePosition` (the picture repeats, so it is
 * read wrapped).
 */
function tiling(o: Thing): Affine {
  const turn = o.tileRotation ?? 0;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [sx, sy] = [o.tileScaleX ?? 1, o.tileScaleY ?? 1];
  return [cos / sx, -sin / sy, sin / sx, cos / sy, o.tilePositionX ?? 0, o.tilePositionY ?? 0];
}

const WORLD: Affine = [1, 0, 0, 1, 0, 0];

/**
 * How much the light of the lowest sun (or the moon) comes down for each pixel it crosses, in 256ths
 * of a level: what a part of a deck may stand over a thing beside it, a pixel between them, and not
 * shade it (`Placing.deck`).
 */
function lowestLight(): number {
  return (Math.min(...(Object.keys(LIGHT.sun) as TimeOfDay[]).map((time) => Math.tan(sunOf(time).elevation))) / LIGHT.top) * FULL;
}

/**
 * A battle's picture of heights, frame by frame (render/light/heights.ts). What the terrain said
 * never moves (`LightPilot.still`, `ground`) is held in `still` and worked only when it changes:
 * each frame such a picture costs a look at whether it is as it was. Everything else lit is placed
 * afresh, on the ground under it.
 */
export class FieldBuild {
  readonly still: Still;
  /** The ground under the field as last built, for what stands on it. */
  footing: Footing | null = null;
  /** Pictures that move, placed in the last frame (what a frame's own work is counted by). */
  moved = 0;
  private top = LIGHT.top;
  private turn = 0;
  private readonly kept = new Map<Thing, Kept>();
  private readonly movers: Thing[] = [];
  /** The depth an overpass's deck is drawn at (the terrain view's), once one is said: what moves is placed under it or over it by its own depth. */
  private overDepth = 0;

  constructor(
    private readonly lit: Reader,
    readonly field: HeightField,
  ) {
    this.still = new Still(field.w, field.h);
  }

  /** The field with its corner at (x0, y0) of the world, from `list` (a scene's display list, in any order); and the drawing order put right for the light. */
  build(list: readonly Thing[], x0: number, y0: number): void {
    if (this.top !== LIGHT.top) {
      // Every level is of another top: all of it again.
      this.top = LIGHT.top;
      this.still.clear();
      this.kept.clear();
    }
    this.turn++;
    this.movers.length = 0;
    let seen = 0;
    let covers = false;
    for (const o of list) {
      if (typeof o.depth !== 'number') continue;
      const depth = this.ordered(o);
      if (!(depth < LIGHT_DEPTH && o.scrollFactorX === 1)) continue;
      const said = this.lit.stillOf(o);
      if (!said) {
        this.movers.push(o);
        covers ||= this.lit.coversOf(o);
      } else {
        this.keep(o, said);
        seen++;
      }
    }
    // What was still and is no longer drawn (a tile's picture gone with its column, a tree knocked flat) stands no more.
    if (seen !== this.kept.size) {
      for (const [o, k] of this.kept) {
        if (k.turn === this.turn) continue;
        this.still.set(o, undefined);
        this.kept.delete(o);
      }
    }
    const on = (this.footing = this.still.frame(this.field, x0, y0));
    this.moved = 0;
    const world: Affine = [1, 0, 0, 1, -x0, -y0];
    // What covers takes only what was placed before it: so all of it goes in the order it is drawn (a stable sort, and a frame with nothing covering is placed as it comes).
    if (covers) this.movers.sort((a, b) => a.depth! - b.depth!);
    // Only where a bridge's deck is in the window is anything asked whether it is on one.
    const decks = !!on.decks?.includes(1);
    const fall = decks ? lowestLight() : 0;
    for (const o of this.movers) {
      const top = decks ? this.deckOf(o, world, on, 1) : 0;
      this.stand(o, world, 0, on, false, 1, top > 0 ? { top, fall } : undefined, on.over ? (o.depth! > this.overDepth ? 'over' : 'under') : undefined);
    }
  }

  /**
   * Whether `o` is on a bridge's deck, any part of it drawn (`deckUnder`): the top of the tallest of
   * the decks round it, 0 if it is on none; all its parts are on it together (`Placing.deck`).
   * Something that covers stands over the lowest the ground goes, on no deck; something afloat
   * passes under a deck, never on it; something that meets the ground narrower than it is drawn (a
   * hull, `meetsGround`) is on a deck only by what of it lies within that (`band`, the field's columns).
   */
  private deckOf(o: Thing, parent: Affine, on: Footing, alpha: number, band?: readonly [number, number]): number {
    alpha *= drawnAlpha(o);
    if (alpha <= 0 || this.lit.coversOf(o) || this.lit.afloatOf(o)) return 0;
    const half = meetsGroundOf(o);
    if (half !== undefined) {
      const x = parent[0] * o.x + parent[2] * o.y + parent[4];
      band = [x - half, x + half];
    }
    if (o.list) {
      const m = within(parent, o.x, o.y, o.rotation, o.scaleX, o.scaleY);
      return o.list.reduce((top, part) => Math.max(top, this.deckOf(part, m, on, alpha, band)), 0);
    }
    const pic = o.type !== 'TileSprite' && o.frame && this.lit.heightsOf(o.frame);
    return pic ? deckUnder(pic, placing(parent, o, pic.w, pic.h), on, band) : 0;
  }

  /** The drawing order put right for the light, with nothing placed: what a frame the light is not worked still does (render/light/rate.ts). */
  order(list: readonly Thing[]): void {
    for (const o of list) if (typeof o.depth === 'number') this.ordered(o);
  }

  /** One thing drawn at its depth with the light on (render/light/order.ts), and a boulder still on the overlay sheet's frame given its own picture (`vary`; the terrain view has given every rock tile's as it made it): its depth. */
  private ordered(o: Thing): number {
    const depth = litDepth({ type: o.type, depth: o.depth!, glows: o.blendMode === Phaser.BlendModes.ADD });
    if (depth !== o.depth) o.setDepth?.(depth);
    this.lit.vary(o);
    return depth;
  }

  /** A still picture: set again only if it is not as it was when last looked at. */
  private keep(o: Thing, said: NonNullable<ReturnType<Reader['stillOf']>>): void {
    const k = this.kept.get(o);
    const alpha = drawnAlpha(o);
    if (k && k.frame === o.frame && k.x === o.x && k.y === o.y && k.rotation === o.rotation && k.scaleX === o.scaleX && k.scaleY === o.scaleY && k.flipX === o.flipX && k.flipY === o.flipY && k.alpha === alpha && k.floor === said.floor && k.heights === said.heights) {
      k.turn = this.turn;
      return;
    }
    // The painted ground is the ground whatever its alpha; a thing on it stands as much of its height as is drawn.
    const pic = alpha <= 0 ? undefined : said.heights ? this.lit.groundOf(said) : o.frame && this.lit.heightsOf(o.frame);
    const s = pic && !said.heights ? standingAt(pic, alpha) : pic;
    if (said.floor === 'over') this.overDepth = o.depth!;
    this.still.set(o, s ? { pic: s, m: placing(WORLD, o, s.w, s.h), kind: said.heights ? 'ground' : said.floor === 'deck' ? 'deck' : said.floor === 'over' ? 'over' : said.floor ? 'floor' : 'standing' } : undefined);
    this.kept.set(o, { frame: o.frame, x: o.x, y: o.y, rotation: o.rotation, scaleX: o.scaleX, scaleY: o.scaleY, flipX: o.flipX, flipY: o.flipY, alpha, floor: said.floor, heights: said.heights, turn: this.turn });
  }

  /**
   * Places what `o` stands in the field: its own picture's heights (tiled across a tile sprite's
   * area), or a container's parts in the order they are drawn, each `ride` game pixels higher than
   * its picture says; covering what is under it if it or its container `covers`; nothing where the
   * part it is drawn under (`drawnUnder`) is drawn. Drawn at an alpha (its own times its
   * container's, `alpha`), it stands that share of its height and its ride. On a deck (`deck`, from
   * `deckOf`), it stands on the deck's level, over what is beside the deck too, clear of the deck's
   * own shadow. Where an overpass's deck stands, it is placed under it or over it as it is drawn
   * (`overpass`, by its depth against the deck's).
   */
  private stand(o: Thing, parent: Affine, ride: number, on: Footing, covers: boolean, alpha: number, deck: Placing['deck'], overpass?: 'under' | 'over'): void {
    alpha *= drawnAlpha(o);
    if (alpha <= 0) return;
    ride += this.lit.rideOf(o);
    covers ||= this.lit.coversOf(o);
    if (o.list) {
      const m = within(parent, o.x, o.y, o.rotation, o.scaleX, o.scaleY);
      for (const part of o.list) this.stand(part, m, ride, on, covers, alpha, deck, overpass);
      return;
    }
    const pic = o.frame && this.lit.heightsOf(o.frame);
    if (!pic) return;
    const s = alpha < 1 ? { ...standingAt(pic, alpha), overlay: pic.overlay } : pic;
    this.moved++;
    const tile = o.type === 'TileSprite' ? { w: o.width!, h: o.height!, at: tiling(o) } : undefined;
    const over = this.lit.drawnUnderOf(o);
    const hider = over?.frame && drawnAlpha(over) > 0 ? this.lit.heightsOf(over.frame) : undefined;
    place(this.field, s, placing(parent, o, tile ? tile.w : s.w, tile ? tile.h : s.h), {
      ...(hider ? { behind: { pic: hider, m: placing(parent, over!, hider.w, hider.h) } } : {}),
      on: covers ? undefined : on,
      ...(deck ? { deck } : {}),
      ...(overpass ? { overpass } : {}),
      cover: covers,
      tile,
      ride: Math.round(((ride * alpha) / LIGHT.top) * FULL),
      // A wear sheet's dent is lower than its plate: kept, unless what is there stands more than a dent and a level over it.
      ...(s.overlay ? { sink: Math.ceil((HEIGHTS.behemoth.dent / LIGHT.top) * FULL) + LEVEL } : {}),
    });
  }
}

/**
 * What the page asks of a battle's light (`?lamps=`, `?sun=`), handed in by the scene that makes it
 * from the page's setup: nothing here reads the address. Left out, as an address without them.
 */
export interface LightAsk {
  /** Kinds of lamp set on or off from the start; a kind not named is as the battle has it. */
  lamps?: Readonly<Partial<Record<LampKind, LampLever>>>;
  /** The time of day; null: the battle's own. */
  sun?: TimeOfDay | null;
}

/** One battle under the light: its time of day, its lights, its picture of heights, and the light picture over the field. */
export class BattleLight {
  /** The explosions and flashes alight; the effects add to them (render/effects/effects.ts). */
  readonly lights = new BattleLights();
  /** What burns (fire and plasma), read off the world each frame the light is worked (render/light/fires.ts). */
  readonly fires = new FireLights();
  /** The one path every light and line goes through to the layer, so none pops (render/light/fade.ts). */
  readonly fade = new Fade();
  /**
   * The traffic's headlights' own fade, after the first: they are handed only into the room every
   * other light leaves, so with them or without them every other light is handed exactly the same.
   */
  readonly traffic = new Fade();
  /**
   * The streetlights' full lights' own fade, between the two: they are handed only into the room
   * every other light but the traffic leaves, so with them or without them every light before them
   * is handed exactly the same, and the traffic is left what they leave.
   */
  readonly street = new Fade();
  /** The streetlights: the lamps of the battle's posts, their cheap pools, and the full lights nearest the hull (render/light/streets.ts). */
  readonly streets: StreetLights;
  /** The lit buildings: their cheap pools, never a full light (render/light/windows.ts). */
  readonly windows: BuildingLights;
  /** Where the sun stands: `?sun=`, or night in a night battle, or drawn from the battle's seed. Switched live by the dev console. */
  time: TimeOfDay;
  /** The dev console's eight test lights, riding round the hull. */
  tests = false;
  /** The lamps' levers, one a kind, and the one answer to "are they on?" (render/light/lamps.ts): `?lamps=` at the start (a copy of what is handed in: the levers are this battle's), the dev console live. */
  readonly lamps: Lamps;
  /** The look, for the page (the dev console switches it live). */
  get look(): LightLook {
    return this.pilot.look;
  }
  set look(look: LightLook) {
    this.pilot.look = look;
  }
  /** The picture of heights, the same bytes as the levels are placed into, and what places them. */
  private readonly heights: ImageData;
  private readonly field: HeightField;
  private readonly builder: FieldBuild;
  /**
   * How the light shows the weather now (`overcast`, render/light/lights.ts): how far it is lit as a
   * storm, and how hard the squall it shows blows (the sim's, 0 to 1). Each follows the battle's by
   * no more than a frame's share of `LIGHT.storm.ease`, so the dev console switching the weather
   * eases the light in and out; the squall's own ramp is slower than that, and is followed exactly.
   * Null before the first frame worked (it starts where the battle is).
   */
  private weather: { storm: number; squall: number } | null = null;
  /** What the layer was last handed (for the measuring script). */
  last: OpenFrame | null = null;
  /** The names of what it was last handed, in the same order (for the tests and the table). */
  lastKeys: { lights: string[]; lines: string[] } = { lights: [], lines: [] };
  /** The light picture over the field, and over it the colour the lights add. */
  private images: Phaser.GameObjects.Image[] = [];
  private texture: Phaser.Textures.Texture | null = null;
  /** Each kind's pools (the streetlights', the lit buildings') as a canvas (its upper half their light, its lower what they add), and the light picture with them laid in: made when a pool is first lit. */
  private readonly poolCanvases = new Map<Pools, { canvas: HTMLCanvasElement; image: ImageData }>();
  private mixed: HTMLCanvasElement | null = null;
  /** Which frames work the light and which show it, at the page's rate (render/light/rate.ts, the light package's clock). */
  private readonly clock = createRateClock();
  /** Hand-overs at every in the same frame since this battle's light began working (or came back from off): past `SKIP`, each is timed for the rate's choice. */
  private atEvery = 0;

  constructor(
    readonly pilot: LightPilot,
    private readonly scene: Phaser.Scene,
    private readonly layout: BattleLayout,
    world: World,
    asked: LightAsk = {},
    /** Puts the hull's plates in its armor's look (`LightPilot.dress`), from the first frame and each after; none for a light made without its pilot. */
    private readonly dress?: (b: World['behemoth']) => void,
  ) {
    this.dress?.(world.behemoth);
    this.lamps = new Lamps({ ...asked.lamps });
    this.time = asked.sun ?? (world.condition?.id === 'night' ? 'night' : timeOfDay(world.seed));
    const size = fieldSize(layout);
    this.heights = new ImageData(size.w, size.h);
    this.field = { w: this.heights.width, h: this.heights.height, data: new Uint32Array(this.heights.data.buffer) };
    this.builder = new FieldBuild(pilot, this.field);
    this.streets = new StreetLights({ w: this.field.w - 2 * LONGEST_SHADOW, h: this.field.h - 2 * LONGEST_SHADOW });
    this.windows = new BuildingLights({ w: this.field.w - 2 * LONGEST_SHADOW, h: this.field.h - 2 * LONGEST_SHADOW });
    // The last battle's light picture, if this is not the first.
    if (scene.textures.exists(TEXTURE)) scene.textures.remove(TEXTURE);
  }

  /** How far past the view, along the field, things must be drawn for their shadows to reach into it (none at off: nothing throws one). */
  get reach(): number {
    return lightQuality() !== 'off' ? PAD + LONGEST_SHADOW : 0;
  }

  /**
   * Once a frame, after every view has drawn (`drawn`: what they drew that the light follows), at
   * every quality: the hull's plates in its armor's look (`dress`, if its pilot gave it), `dt`
   * seconds on for the lights, then the frame's light, at the page's rate (`lightRate()`,
   * render/light/rate.ts): at every, the heights built, the light worked, and the picture shown, as
   * it always was; at late, the frame before's picture shown first, at its corner, then this
   * frame's built and worked and left for the next; at half, every other frame as at every, and on
   * those between only the drawing order put right, the picture left where it lies and the frame's
   * seconds kept for the next. At off nothing of the light is worked and its two pictures are
   * hidden: the lights only age, and what burns and what the fade held are forgotten (each is lit
   * afresh when the lever brings the light back), so none is left over.
   */
  update(dt: number, world: World, drawn: Drawn = NOTHING_DRAWN): void {
    this.dress?.(world.behemoth);
    this.lights.step(dt);
    if (lightQuality() === 'off') {
      for (const image of this.images) image.setVisible(false);
      this.fires.clear();
      this.fade.clear();
      this.traffic.clear();
      this.street.clear();
      this.streets.clear();
      this.windows.clear();
      this.weather = null;
      this.clock.forget();
      this.atEvery = 0;
      return;
    }
    const cam = this.scene.cameras.main;
    // The lit view's corner on a whole game pixel of the world, and the height picture's, a shadow's length further out.
    const x = Math.floor(cam.scrollX + this.layout.fieldX) - PAD;
    const y = Math.floor(cam.scrollY) - PAD;
    const list = this.scene.children.list as unknown as Thing[];
    const rate = lightRate();
    const step = this.clock.step(rate, this.look, { x, y }, dt);
    if (step.before) this.handOver(step.before.x, step.before.y);
    if (!step.work) {
      this.builder.order(list);
      return;
    }
    // The picture of heights from everything lit that Phaser is about to draw, and the drawing order put right for the light.
    this.builder.build(list, x - LONGEST_SHADOW, y - LONGEST_SHADOW);
    this.light(x - LONGEST_SHADOW, y - LONGEST_SHADOW, world, step.dt, drawn);
    if (step.show) this.handOver(x, y, rate === 'every' && ++this.atEvery > SKIP);
  }

  /**
   * `show`, timed for the dev console's readout (`handOverTime`, render/light/lightSwitch.ts) and, where
   * `timing`, for the rate chosen by itself: at night the pools' first draw of the light's canvas,
   * where the wait falls, is in it.
   */
  private handOver(x: number, y: number, timing = false): void {
    const t = performance.now();
    this.show(x, y);
    noteHandOver(performance.now() - t, timing);
  }

  /** The height, in game pixels, of what stands at a point of the view (0 off the picture). */
  private heightAt(x0: number, y0: number, x: number, y: number): number {
    const i = Math.floor(x - x0);
    const j = Math.floor(y - y0);
    if (i < 0 || j < 0 || i >= this.field.w || j >= this.field.h) return 0;
    const v = this.field.data[j * this.field.w + i]!;
    return (((v & 0xff) * LEVEL + (v >>> 24)) / FULL) * LIGHT.top;
  }

  /** The level, in game pixels, of the ground a thing at a point of the view stands on (0 off the picture). */
  private groundAt(x0: number, y0: number, x: number, y: number): number {
    const on = this.builder.footing;
    const i = Math.floor(x - x0);
    const j = Math.floor(y - y0);
    if (!on || i < 0 || j < 0 || i >= this.field.w || j >= this.field.h) return 0;
    return (on.level[(j + on.y) * on.w + i + on.x]! / FULL) * LIGHT.top;
  }

  /**
   * The layer works the light for the height picture at (x0, y0), `dt` seconds on, with what the
   * views drew this frame (`drawn`) (public for the tests: `last` is what it was handed).
   *
   * Every light and line goes through the fade (render/light/fade.ts), named, in this order, which
   * decides who has a place when there are more than the layer takes: (1) the detonation; (2) the
   * explosions and muzzle flashes, the strongest first; (3) where each beam lands, the strongest
   * first; (4) the test lights; (5) the hull's spotlights, then the searchlights, the Monolith's
   * and a Breach wall's whose beam could reach the view (render/light/searchlights.ts, moved by
   * render/light/searchLamps.ts), a held beam first; (6) the reactor's glow; (7) the EMP's
   * front; (8) what burns, the biggest first (render/light/fires.ts); (9) what section 3 left
   * unlit (the flames); (10) the headlights, nearest the hull first; (11) by night, a unit that gave
   * itself away by firing, while the sim shows it so (no shadow); (12) the streetlights' full lights,
   * the `LIGHT.street.full` lamps nearest the hull (render/light/streets.ts), handed after (1) to (11)
   * through a fade of their own (`street`) into the room those leave, so they change nothing before
   * them; (13) the traffic's headlights, the cars nearest the hull first (no shadow), handed after
   * all the rest through a fade of their own (`traffic`) into the room the rest leave, so they change
   * nothing else handed. Every other streetlight, and what a full one's place leaves of it, is a cheap
   * pool on the ground (render/light/pools.ts), laid into the light picture in `show`, never handed
   * to the layer. (1) and (2) are flashes (in
   * at full in their first frame, gone with their source, taking whatever of the 32 is free and
   * `LIGHT.fade.flashes` of them always); (3) to (11) share the other places in that order, (3),
   * (8), and (9) coming and going with their source as it eases itself (a beam's landing with its
   * picture, a fire with its own part), the rest eased in and out by the fade. The lines are the
   * beams, the strongest first: the laser tower's eased in and out, the others flashes.
   *
   * The shadows, in this order of claim: the detonation; then the explosions, the muzzle flashes,
   * the test lights, the laser tower's beam, and the hull's spotlights, the strongest first (as
   * the package ranked them before the fade); then the searchlights, a held beam first; then what
   * burns, the biggest first; then the other
   * beams, the strongest first; then the headlights, nearest first; then the streetlights' full
   * lights, nearest first, from what the cap leaves after all of those. The quality's number of them
   * (`LIGHT.casters`, low `LIGHT.lowCasters`) throw shadows; the reactor, the EMP, a beam's
   * landing, the flames, a unit given away by firing, the cheap pools, and the traffic's headlights
   * throw none.
   *
   * The lamps (5) (the searchlights a kind of their own), (10), (12), and (13) are each lit when
   * their kind's lamps are on (`Lamps.on`, render/light/lamps.ts: the one question, which the levers
   * and `?lamps=` answer), and each lamp only where the Monolith's body does not cover it
   * (`underMonolith`), but the Monolith's own searchlights, which stand on it. By night the least light handed is
   * `LIGHT.nightLeast`; the sky it is worked under is said to `setLitSky` (render/light/lightSwitch.ts).
   *
   * A lightning strike (`BattleLights.strikeLights`) is a flash offered straight after the detonation
   * and before the explosions, its claim on a shadow between theirs, and the legs it leapt along are
   * flashes among the lines, with no shadow. In a storm the sun, sky, and least light are the time
   * of day's under the storm's overcast (`overcast`, by `weather`), and what is handed is said to
   * `setLitSky` with it.
   */
  light(x0: number, y0: number, world: World, dt = 0, drawn: Drawn = NOTHING_DRAWN): void {
    const b = world.behemoth;
    // How many lights throw shadows at the page's quality: low keeps the look and the lights, and lets fewer throw them.
    const casters = lightQuality() === 'low' ? LIGHT.lowCasters : LIGHT.casters;
    const over = (l: OpenLight) => (l.z += this.heightAt(x0, y0, l.x, l.y));
    const ground = (l: OpenLight) => (l.z += this.groundAt(x0, y0, l.x, l.y));
    // A claim on a shadow by its strength, among the others of its order (the strongest first).
    const strongest = (order: number, l: { strength: number }) => order + 1 / (1 + l.strength);
    const lights: Offer<OpenLight>[] = [];
    const offer = (key: string, light: OpenLight, flash: boolean, cast?: number, own = false) => lights.push({ key, light, flash, own, ...(cast !== undefined ? { cast } : {}) });
    // The weather the light shows, and the one answer to whether a kind's lamps are on under it (render/light/lamps.ts).
    const weather = this.stormLight(world, dt);
    const sky: LampSky = { time: this.time, storm: weather.storm, squall: weather.squall };
    const lit = (kind: LampKind) => this.lamps.on(kind, sky);
    // A lamp is offered where the Monolith's body does not cover it: one going under eases out, one coming out eases in.
    const clear = (l: OpenLight) => !underMonolith(world.monolith, world.terrain.height, l.x, l.y);
    const lamp = (key: string, l: OpenLight, cast?: number) => {
      if (clear(l)) offer(key, (ground(l), l), false, cast);
    };

    const bang = this.lights.detonationLight();
    if (bang) offer(bang.key, (ground(bang.light), bang.light), true, 0);
    const strikes = this.lights.strikeLights();
    for (const k of strikes.lights) offer(k.key, (over(k.light), k.light), true, 0.5);
    for (const k of this.lights.keyed()) offer(k.key, (over(k.light), k.light), true, strongest(1, k.light));
    const beams = beamLights(drawn.beams);
    // Where a beam lands comes and goes with its picture, as a flash does, but takes a place that is not kept for flashes.
    for (const k of beams.ends.sort((a, c) => c.light.strength - a.light.strength)) offer(k.key, (over(k.light), k.light), false, undefined, true);
    if (this.tests) testLights(viewX(b.x, b.y), viewY(b.x)).forEach((l, i) => offer(`test:${i}`, (over(l), l), false, strongest(1, l)));
    // The hull's spotlights and the vehicles' headlights, when their kind's lamps are on: each stands clear of what carries it, over the ground that stands on.
    const sight = sightRadius(world);
    if (lit('hull')) lampLights(b, sight).forEach((l, i) => lamp(`lamp:${i}`, l, strongest(1, l)));
    // The searchlights whose beam could reach the view: a wall's asked whether the Monolith covers it, the Monolith's own standing on its body.
    if (lit('search')) {
      const view = { x: x0 + LONGEST_SHADOW, y: y0 + LONGEST_SHADOW, w: this.field.w - 2 * LONGEST_SHADOW, h: this.field.h - 2 * LONGEST_SHADOW };
      for (const k of searchLights(drawn.search, view)) {
        if (k.wall) lamp(k.key, k.light, k.cast);
        else offer(k.key, k.light, false, k.cast);
      }
    }
    const reactor = reactorLight(b, drawn.reactor, world.time);
    if (reactor) offer('reactor', (over(reactor), reactor), false);
    for (const k of this.lights.empLights()) offer(k.key, (ground(k.light), k.light), false);
    // What burns, standing over what it burns on, and what section 3 left unlit after it.
    const area = { x: x0, y: y0, w: this.field.w, h: this.field.h };
    for (const l of this.fires.lights(dt, world, area, (x, y) => this.heightAt(x0, y0, x, y), (x, y) => this.groundAt(x0, y0, x, y), Infinity, flamesOf(world, drawn))) offer(`fire:${l.key}`, l, false, l.shadows ? 2 : undefined, true);
    if (lit('enemy')) for (const k of keyedHeadlights(world.enemies, b, sight, Infinity)) lamp(k.key, k.light, 4);
    const night = this.time === 'night';
    if (night) {
      // A unit the sim shows because it fired: the veil's glow on it, as a small light going down with its exposure.
      const x = LIGHT.exposed;
      for (const e of world.enemies) {
        if (!e.alive || e.hidden || e.exposed <= 0) continue;
        const l: OpenLight = { x: viewX(e.x, e.y), y: viewY(e.x), z: x.z, color: [x.color[0]!, x.color[1]!, x.color[2]!], strength: x.strength * Math.min(1, e.exposed / CONCEALMENT.afterFire), add: x.add, reach: x.reach + e.def.radius, shadows: false };
        offer(`exposed:${e.id}`, (ground(l), l), false);
      }
    }
    // The lines: the laser tower's beam over the ground its tower stands on, and every other beam over the ground at its muzzle.
    const lines: Offer<OpenLine>[] = [];
    const up = (l: OpenLine) => (l.z += this.groundAt(x0, y0, l.x0, l.y0));
    for (const l of beamLines(world.lanes)) lines.push({ key: l.key, light: (up(l), l), cast: strongest(1, l) });
    for (const { key, line } of beams.lines) lines.push({ key, light: (up(line), line), flash: true, cast: strongest(3, line) });
    for (const l of strikes.lines) lines.push({ key: l.key, light: (up(l), l), flash: true });

    const handed = this.fade.hand(dt, lights, lines, casters);
    const flashes = new Set(lights.filter((o) => o.flash).map((o) => o.key));
    const held = handed.keys.lights.filter((k) => !flashes.has(k)).length;
    // Then the streetlights' full lights, the nearest the hull first, through their own fade: as many as the held places
    // leave of what the rest hold, less `LIGHT.street.spare`, with a shadow each (the nearest first) as far as the cap
    // leaves after the rest's, and handed only into what is left of the layer, so no light before them is handed any
    // differently for them. Every other lamp, and what a full one's place leaves of it, is its cheap pool (`streets.settle`).
    const street: Offer<OpenLight>[] = [];
    const lx = x0 + LONGEST_SHADOW;
    const ly = y0 + LONGEST_SHADOW;
    const near = this.streets.step(dt, drawn.street, lit('street'), viewX(b.x, b.y), viewY(b.x), world.monolith, world.terrain.height, world.seed, world.time);
    near.forEach((k, i) => clear(k.light) && street.push({ key: k.key, light: (ground(k.light), k.light), flash: false, own: false, cast: i }));
    const shading = [...handed.lights, ...handed.lines].filter((l) => l.shadows).length;
    const streetRoom = MAX_LIGHTS - LIGHT.fade.flashes - LIGHT.street.spare - held;
    const lamps = this.street.hand(dt, street.slice(0, Math.max(0, streetRoom)), [], Math.max(0, casters - shading));
    const streetFit = MAX_LIGHTS - handed.lights.length;
    handed.lights.push(...lamps.lights.slice(0, streetFit));
    handed.keys.lights.push(...lamps.keys.lights.slice(0, streetFit));
    handed.casters = Math.max(handed.casters, handed.lights.filter((l) => l.shadows).length + handed.lines.filter((l) => l.shadows).length);
    const fullKeys = new Set(lamps.keys.lights.slice(0, streetFit));
    this.streets.settle(lx, ly, (key) => (fullKeys.has(key) ? this.street.stateOf(key)!.place : 0));
    // The lit buildings: only ever cheap pools, in a picture of their own laid in beside the streetlights'; nothing handed, so nothing else is.
    this.windows.step(dt, drawn.buildings, lit('building'));
    this.windows.settle(lx, ly);
    // Last, the traffic's headlights, with no shadow, through their own fade, the nearest cars first: as many as the
    // held places leave of what the rest hold, less `LIGHT.traffic.spare`, so they ease out before a light that outranks
    // them needs their place; and handed only into what is left of the layer, so no other light is ever handed
    // differently for them (in a frame that leaves less, the furthest down give their place at once).
    const traffic: Offer<OpenLight>[] = [];
    if (lit('traffic')) for (const k of trafficLights(world.civilians, b)) if (clear(k.light)) traffic.push({ key: k.key, light: (ground(k.light), k.light) });
    const room = MAX_LIGHTS - LIGHT.fade.flashes - LIGHT.traffic.spare - held - fullKeys.size;
    // A car's pair together (but where the Monolith covers one of them).
    const cars = this.traffic.hand(dt, traffic.slice(0, Math.max(0, room - (room % 2))), [], 0);
    const fit = MAX_LIGHTS - handed.lights.length;
    handed.lights.push(...cars.lights.slice(0, fit));
    handed.keys.lights.push(...cars.keys.lights.slice(0, fit));
    this.lastKeys = handed.keys;
    // By night the least light is the night's, under the moon's own sky, so the moon's shadows stay its own; in a storm, under its overcast.
    const squall = weather.squall * weather.squall * (3 - 2 * weather.squall);
    const haze = STORM[world.terrain.recipe.biome].color;
    const { sun, least } = overcast(sunOf(this.time), night ? LIGHT.nightLeast : LIGHT.least, weather.storm, squall, [((haze >> 16) & 0xff) / 255, ((haze >> 8) & 0xff) / 255, (haze & 0xff) / 255]);
    setLitSky({ time: this.time, sun, least, storm: weather.storm, lights: handed.lights, lines: handed.lines, lamps: lit });
    this.last = {
      heights: this.heights,
      fine: true,
      area: { x: x0, y: y0, w: this.field.w, h: this.field.h },
      top: LIGHT.top,
      margin: LONGEST_SHADOW,
      sun,
      lights: handed.lights,
      lines: handed.lines,
      casters: handed.casters,
      least,
      steps: LIGHT.steps,
      shadow: LIGHT.shadow,
      look: this.look,
      added: true,
    };
    this.pilot.layer?.render(this.last);
  }

  /**
   * The light picture with its corner at (x, y) of the world and the cheap pools laid into it
   * (render/light/pools.ts): the streetlights', then the lit buildings' (each kind a picture of its
   * own), so they light the colours as a light does and never multiply what is lit: the layer's canvas
   * copied into a canvas of the same size, then each kind's pools' light added into its upper half and
   * what they add into its lower, at that kind's eased share (`shown`), with no shader and no Phaser
   * object of their own. Only the pools' rows that changed are put into their canvas (`Pools.take`),
   * and each kind is laid with two draws a half whatever the number of its pools (a ring of rows: two
   * pieces). The pools are worked a game pixel at a time, so in the smooth look they come in its finer
   * picture in game pixels, unsmoothed (smoothing would bleed one ring piece into the other). A kind
   * with no pool lit is not laid (with no buildings lit, the streetlights are laid exactly as before
   * them). Null where no pool of either kind is lit (by day as the battle has it, the levers off, no
   * posts and no lit building): the layer's canvas is laid as it was before the streetlights.
   */
  private pooled(x: number, y: number): HTMLCanvasElement | null {
    const kinds = ([
      [this.streets.pools, this.streets.shown],
      [this.windows.pools, this.windows.shown],
    ] as const).filter((k): k is readonly [Pools, number] => !!k[0] && k[0].size > 0 && k[1] > 0);
    if (!kinds.length) return null;
    const { canvas } = this.pilot;
    const [cw, ch] = [canvas.width, canvas.height];
    const half = ch / 2;
    const fine = cw / (this.field.w - 2 * LONGEST_SHADOW);
    const mixed = (this.mixed ??= document.createElement('canvas'));
    if (mixed.width !== cw || mixed.height !== ch) [mixed.width, mixed.height] = [cw, ch];
    const m = mixed.getContext('2d')!;
    m.globalCompositeOperation = 'copy';
    m.globalAlpha = 1;
    m.drawImage(canvas, 0, 0);
    for (const [pools, shown] of kinds) {
      let own = this.poolCanvases.get(pools);
      if (!own) {
        const c = document.createElement('canvas');
        [c.width, c.height] = [pools.w, 2 * pools.h];
        own = { canvas: c, image: new ImageData(pools.bytes as Uint8ClampedArray<ArrayBuffer>, pools.w, 2 * pools.h) };
        this.poolCanvases.set(pools, own);
        c.getContext('2d')!.putImageData(own.image, 0, 0);
        pools.take();
      }
      const { canvas: pc, image } = own;
      const p = pc.getContext('2d')!;
      for (const [a, b] of pools.take().rows) for (const at of [0, pools.h]) p.putImageData(image, 0, 0, 0, at + a, pools.w, b - a);
      m.globalCompositeOperation = 'lighter';
      m.globalAlpha = shown;
      m.imageSmoothingEnabled = false;
      // The ring's rows from the picture's top row down, then those from its first row.
      const top = pools.top;
      const pieces = [
        [top, pools.h - top, pools.y0],
        [0, top, pools.y0 + pools.h - top],
      ] as const;
      for (const [from, to] of [
        [0, 0],
        [pools.h, half],
      ] as const) {
        m.save();
        m.beginPath();
        m.rect(0, to, cw, half);
        m.clip();
        for (const [row, n, wy] of pieces) if (n > 0) m.drawImage(pc, 0, from + row, pools.w, n, (pools.x0 - x) * fine, to + (wy - y) * fine, pools.w * fine, n * fine);
        m.restore();
      }
    }
    return mixed;
  }

  /** `weather` `dt` seconds on toward the battle's: how far it is a storm (a storm or a thunderstorm), and its squall. */
  private stormLight(world: World, dt: number): { storm: number; squall: number } {
    const c = world.condition;
    const goal = { storm: c && stormy(c.id) ? 1 : 0, squall: c?.squall ?? 0 };
    const w = this.weather;
    if (!w) return (this.weather = goal);
    const step = dt / LIGHT.storm.ease;
    const toward = (v: number, to: number) => (to > v ? Math.min(to, v + step) : Math.max(to, v - step));
    w.storm = toward(w.storm, goal.storm);
    w.squall = toward(w.squall, goal.squall);
    return w;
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
    // Straight onto the texture, with the filter the look wants (a canvas texture's own refresh sets it back to nearest every time):
    // the layer's canvas as it is, or, while a streetlight's or a lit building's pool is lit, the same with the pools laid in.
    const filter = this.look === 'smooth' ? gl.LINEAR : gl.NEAREST;
    source.glTexture!.update(this.pooled(x, y) ?? canvas, canvas.width, canvas.height, source.flipY, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, filter, filter, gl.RGBA);
    // The same ground whatever the look: the picture covers the field less the shadows' margin.
    for (const image of this.images) image.setVisible(true).setPosition(x, y).setDisplaySize(this.field.w - 2 * LONGEST_SHADOW, this.field.h - 2 * LONGEST_SHADOW);
  }
}
