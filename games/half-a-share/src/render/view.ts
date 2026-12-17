// The view (SPEC 12.1, 12.2): the Deep filling the window, following the hireling, lit by the sim's own light. Each
// frame it draws the unlit scene, what glows, and the air over the part of the level in view, and hands them to the
// light layer with the lights, the field, and what the hireling has in sight. It reads the state and changes nothing.

import type { LightField, LightGrid } from '@html-games/light';
import { type Agreement, checkAgreement, createLightLayer, flickerOf, type LayerFrame, type LayerLight } from '@html-games/light/webgl';
import { CRYSTAL_RAYS, EXPOSURE, FLAMES, GLOWS, MOTES, SEE } from '../content/light.ts';
import { KIND } from '../content/deep.ts';
import { lightGrid } from '../sim/deep/light.ts';
import { fieldOf, flames, seen, sightOf } from '../sim/light.ts';
import type { GameState } from '../sim/state.ts';
import { AIR_PER, drawAir, kick, makeAir, settle, smoke } from './air.ts';
import { drawBodies, drawnAt, flamesAt } from './bodies.ts';
import { drawCrystal, drawDay, drawFlame, drawWorms } from './glow.ts';
import { ART, bakeGround } from './ground.ts';

/** Tiles the window shows at most, across and down: past these, each is drawn bigger. */
const MOST = { across: 30, down: 17 };
/** Past this many pixels the light is drawn at a half or a third the size and scaled up: a big window on a small machine. */
const PIXELS = 2.4e6;
/** How long the view takes to catch up with the hireling, and the tiles' light with a turn's change (ms). */
const FOLLOW = 160;
const EASE = 90;

export interface View {
  /** The state changed: work its light out again. */
  turned(): void;
  draw(alpha: number, now: number): void;
  /** The tile under a point of the canvas (CSS pixels from its corner). */
  tileAt(x: number, y: number): { x: number; y: number };
  /** Can the hireling see this tile now? */
  seenAt(x: number, y: number): boolean;
  /** Fit the canvas to its box on the page. */
  fit(): void;
  /** Hold the flames, the water, and the air at one moment (for pictures). */
  hold(on: boolean): void;
  /** Where the hireling was last drawn, and the view's corner, in tiles (for checks of how a step looks). */
  drawn(): { x: number; y: number; viewX: number; viewY: number };
  /** Does the drawing agree with the sim's light, at every tile in view? */
  check(): Agreement;
}

/** The view on `canvas`, or null where there is no WebGL2 to draw the light. */
export function createView(canvas: HTMLCanvasElement, s: GameState): View | null {
  const layer = createLightLayer(canvas);
  if (!layer) return null;
  const l = s.level;
  const grid: LightGrid = lightGrid(l);
  const ground = bakeGround(l);
  const air = makeAir(l, ground);
  const sheet = () => document.createElement('canvas').getContext('2d')!;
  const scene = sheet();
  const glow = sheet();
  const haze = sheet();
  // Someone who asks their machine for less motion gets flames that burn steady.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const me = () => s.bodies[s.hireling.body]!;

  let field: LightField = fieldOf(s);
  let sight = sightOf(s, s.hireling.body);
  /** The page's pixels an art pixel, and the canvas's. */
  let scale = 3;
  let fine = 3;
  let camera: { x: number; y: number } | null = null;
  let last = 0;
  let held = false;
  let frame: LayerFrame | null = null;
  let stepped = me().moved;
  /** The light at the crystal, 0 to 1, as it drinks it: it brightens as a flame comes near. */
  let drunk = 0;

  // What doesn't move: the day, the crystal's rest, the glow-worms (soft: many, and faint).
  const fixed: LayerLight[] = [
    // The mouth is two tiles high, and the day comes in from beyond it.
    { x: l.mouth.x + 0.1, y: l.mouth.y + 0.98, z: 1.2, size: 0.5, halo: 0, ...GLOWS.day },
    { x: l.crystalFront.x + 0.5, y: l.crystalFront.y + 0.5, ...GLOWS.crystal, soft: true },
  ];
  l.glow.forEach((n, i) => {
    if (n > 0) fixed.push({ x: (i % l.w) + 0.5, y: Math.floor(i / l.w) + 0.5, power: GLOWS.worm.power * n, radius: GLOWS.worm.radius, color: GLOWS.worm.color, soft: true });
  });
  const prism = {
    x: (l.crystal.x + l.crystalFront.x) / 2 + 0.5,
    y: (l.crystal.y + l.crystalFront.y) / 2 + 0.5,
    reach: CRYSTAL_RAYS.reach,
    color: CRYSTAL_RAYS.color,
    seed: 1,
  };

  const fit = () => {
    const box = canvas.parentElement!.getBoundingClientRect();
    const top = canvas.offsetTop;
    const wide = Math.max(64, Math.floor(box.width));
    const high = Math.max(64, Math.floor(box.height - top));
    scale = Math.max(2, Math.ceil(Math.max(wide / MOST.across, high / MOST.down) / ART));
    const times = [1, 2, 3].filter((n) => scale % n === 0 && scale / n >= 2);
    const n = times.find((k) => (wide * high) / (k * k) <= PIXELS) ?? times[times.length - 1]!;
    fine = scale / n;
    const w = Math.ceil(wide / n);
    const h = Math.ceil(high / n);
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${w * n}px`;
    canvas.style.height = `${h * n}px`;
    // Whole pixels of air, so the pictures cover the same ground.
    const coarse = ART / AIR_PER;
    const across = Math.ceil((wide / scale + 1) / coarse) * coarse;
    const down = Math.ceil((high / scale + 1) / coarse) * coarse;
    for (const g of [scene, glow]) {
      g.canvas.width = across;
      g.canvas.height = down;
    }
    haze.canvas.width = across / coarse;
    haze.canvas.height = down / coarse;
  };
  fit();

  return {
    turned() {
      field = fieldOf(s);
      sight = sightOf(s, s.hireling.body);
    },
    draw(alpha, now) {
      const t = held ? 4000 : now;
      const at = drawnAt(s, me(), alpha);
      const gap = Math.min(200, Math.max(0, now - last));
      last = now;
      const k = held || !camera ? 1 : 1 - Math.exp(-gap / FOLLOW);
      camera = camera ? { x: camera.x + (at.x - camera.x) * k, y: camera.y + (at.y - camera.y) * k } : { ...at };
      // Bodies are drawn on whole art pixels, so the view moves with the hireling's own: they stay still on the screen
      // as the ground goes by. How far it trails them is in the canvas's finer pixels, so it settles without a jerk.
      const from = (body: number, eye: number, size: number) => Math.round((Math.round(body * ART) - (body - eye) * ART) * fine - size / 2) / fine;
      const fx0 = from(at.x, camera.x, canvas.width);
      const fy0 = from(at.y, camera.y, canvas.height);
      // The pictures start on the art pixel the view's corner is in.
      const v = { x0: Math.floor(fx0), y0: Math.floor(fy0), per: ART };
      const corner = { x: v.x0 / ART, y: v.y0 / ART };

      scene.fillStyle = '#000';
      scene.fillRect(0, 0, scene.canvas.width, scene.canvas.height);
      scene.drawImage(ground.picture, -v.x0, -v.y0);
      drawBodies(scene, s, v, alpha, t);

      const fires = flamesAt(s, alpha);
      if (held) settle(air, fires, t);
      else smoke(air, fires, t);
      if (me().moved !== stepped) {
        stepped = me().moved;
        const under = l.kind[me().py * l.w + me().px];
        if (under === KIND.gallery || under === KIND.rubble) kick(air, me().px + 0.5, me().py + 0.5, t);
      }
      drawAir(haze, air, corner.x, corner.y, t);

      const near = l.crystalFront.y * l.w + l.crystalFront.x;
      const given = Math.min(1, field.direct[near]! / EXPOSURE);
      drunk = held ? given : drunk + (given - drunk) * (1 - Math.exp(-gap / 900));
      glow.clearRect(0, 0, glow.canvas.width, glow.canvas.height);
      drawDay(glow, l, v);
      drawWorms(glow, l, field, v, t);
      drawCrystal(glow, l, v, t, drunk);
      for (const f of fires) drawFlame(glow, f, v, t);

      const lights: LayerLight[] = [...fixed];
      for (const f of flames(s)) {
        const fire = fires.find((o) => o.id === f.item)!;
        const look = FLAMES[f.kind];
        const beat = flickerOf(f.item, t, held || calm ? 0 : look.wild);
        // Its light comes from between the hand and the tile the sim counts it on, so their shadows keep together.
        const on = s.items[f.item]!.at;
        const home = on.on === 'floor' ? fire : drawnAt(s, s.bodies[on.body]!, alpha);
        const x = home.x + (fire.x - home.x) * 0.5;
        const y = home.y + (fire.y - home.y) * 0.5;
        lights.push({ x: x + beat.dx, y: y + beat.dy, z: on.on === 'floor' ? look.set : look.held, size: look.size, color: look.color, power: f.power, radius: f.radius, flicker: beat.k });
      }
      frame = {
        grid,
        lights,
        field,
        see: SEE,
        exposure: EXPOSURE,
        view: { x: fx0 / ART, y: fy0 / ART, ppt: ART * fine },
        picture: { ...corner, w: scene.canvas.width / ART, h: scene.canvas.height / ART },
        rock: ground.rock,
        relief: ground.relief,
        sight,
        eye: at,
        emissive: glow.canvas,
        air: haze.canvas,
        dust: MOTES,
        prisms: [prism],
        bodies: s.bodies.filter((b) => !b.down).map((b) => ({ ...drawnAt(s, b, alpha), r: 0.24, stops: 0.6 })),
        time: t,
        ease: held ? 0 : EASE,
      };
      layer.render(scene.canvas, frame);
    },
    tileAt(x, y) {
      const c = frame?.view ?? { x: 0, y: 0 };
      return { x: Math.floor(c.x + x / (ART * scale)), y: Math.floor(c.y + y / (ART * scale)) };
    },
    seenAt(x, y) {
      const i = y * l.w + x;
      return x >= 0 && y >= 0 && x < l.w && y < l.h && seen(field, sight, i);
    },
    fit,
    hold(on) {
      held = on;
    },
    drawn() {
      return { ...(frame?.eye ?? { x: 0, y: 0 }), viewX: frame?.view.x ?? 0, viewY: frame?.view.y ?? 0 };
    },
    check() {
      return frame ? checkAgreement(layer, canvas, frame) : { checked: 0, mismatches: [] };
    },
  };
}
