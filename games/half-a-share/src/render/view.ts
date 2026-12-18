// The view (SPEC 12.1, 12.2): the Deep filling the window, following the hireling, lit by the sim's own light. Each
// frame it draws the unlit scene, what glows, and the air over the part of the level in view, and hands them to the
// light layer with the lights, the field, and what the hireling has in sight. The fight's moments (SPEC 9.7, 10.5): a
// blow told is drawn for a moment as a lunge and a flinch, and the wick's work and the moths' embers (render/cast.ts)
// are drawn with their light given to the layer. What hangs from the roof (render/overhead.ts) is laid over all of it,
// see-through a little over whoever is beneath. It reads the state and changes nothing.

import type { LightField, LightGrid } from '@html-games/light';
import { type Agreement, checkAgreement, createLightLayer, flickerOf, type LayerFrame, type LayerLight, type Wake } from '@html-games/light/webgl';
import { CRYSTAL } from '../content/flames.ts';
import { CRYSTAL_RAYS, EXPOSURE, FIGHT_LOOK, FLAME_LOOK, FLAMES, GLOWS, MOTES, OVERHEAD, RINGS, SEE } from '../content/light.ts';
import { KIND, KINDS } from '../content/deep.ts';
import { lightGrid } from '../sim/deep/light.ts';
import { crystalLight, fieldOf, flames, seen, sightOf } from '../sim/light.ts';
import { creatureOf } from '../sim/creatures.ts';
import type { Event, GameState } from '../sim/state.ts';
import { AIR_PER, drawAir, kick, makeAir, settle, smoke } from './air.ts';
import { creatureAt, drawBodies, drawnAt, flamesAt, type Nudge, shownBodies } from './bodies.ts';
import { castLayerLights, castMarks, drawCastGlow, drawRing } from './cast.ts';
import { dipOf, drawCrystal, drawDay, drawFlame, drawWorms } from './glow.ts';
import { ART, bakeGround } from './ground.ts';
import { bakeOverhead, layOverhead } from './overhead.ts';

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
  /** These events were told at this time (ms, the frames' clock): a blow among them is drawn for a moment. */
  told(events: readonly Event[], now: number): void;
  draw(alpha: number, now: number): void;
  /** The tile under a point of the canvas (CSS pixels from its corner). */
  tileAt(x: number, y: number): { x: number; y: number };
  /** The middle of a tile as last drawn (CSS pixels from the canvas's corner). */
  pointOf(x: number, y: number): { x: number; y: number };
  /** Over the head of a body as it was last drawn (CSS pixels from the canvas's corner), or null if it wasn't drawn. */
  placeOf(body: number): { x: number; y: number } | null;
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
  /** The field the view last worked out (`turned`), the one it draws by. */
  lightNow(): { field: LightField };
  /** The lights the last frame handed the layer (flicker and all), and the grid they were worked on: what lights the faces. */
  frameLights(): { grid: LightGrid; lights: readonly LayerLight[] };
  /**
   * How it is drawn: how solid what hangs overhead is over someone beneath it (0 to 1), and less motion (flames burn
   * steady, rings and wings still). The page's settings; until told, the drawing's own overhead and the machine's ask.
   */
  look(overhead: number, calm: boolean): void;
  /**
   * Keep the hireling at this point of the canvas (CSS pixels from its corner), clear of what lies over the view; null,
   * its middle. Whole canvas pixels, so the camera's following is as before.
   */
  keepAt(at: { x: number; y: number } | null): void;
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
  const roof = bakeOverhead(l);
  // How solid it is over someone beneath: the page's setting (ui/settings.ts), or the drawing's own number.
  let solid: number = OVERHEAD.solid;
  const hangs = sheet();
  /** What hangs overhead in view, and which of its pixels have someone beneath. */
  let overhead = new ImageData(1, 1);
  let under = new Uint8Array(1);
  // Someone who asks for less motion (their machine, or the page's setting) gets flames that burn steady.
  let calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Where the hireling is kept on the canvas, CSS pixels from its corner; null, the middle. */
  let keep: { x: number; y: number } | null = null;
  const me = () => s.bodies[s.hireling.body]!;

  let field: LightField = fieldOf(s);
  let sight = sightOf(s, s.hireling.body);
  /** The page's pixels an art pixel, and the canvas's. */
  let scale = 3;
  let fine = 3;
  /** The page's pixels a canvas pixel. */
  let per = 1;
  let camera: { x: number; y: number } | null = null;
  let last = 0;
  let held = false;
  let frame: LayerFrame | null = null;
  /** The bodies the last frame drew, and where (tiles). */
  let placed: { id: number; x: number; y: number }[] = [];
  let stepped = me().moved;
  /** The light the crystal holds (the sim's), 0 to 1, eased from turn to turn. */
  let drunk = 0;
  /** Each body's last step, and when the page saw it: the rings it makes stepping into water. */
  const strides: { moved: number; at: number }[] = [];
  /** The air each flame felt as last drawn, by its item: a flame eases to the air it is in (`FLAME_LOOK.ease`). */
  const airs = new Map<number, { x: number; y: number }>();
  /** The blows told lately: who struck whom, whether it landed, the turn it was told on, and when (ms). */
  let blows: { by: number; target: number; hit: boolean; turn: number; at: number }[] = [];
  const seenAt = (x: number, y: number) => x >= 0 && y >= 0 && x < l.w && y < l.h && seen(field, sight, y * l.w + x);

  /** Each body's lunge or flinch now: a blow is drawn over `FIGHT_LOOK.ms` from when it was told; held, those of this turn at their height. */
  const nudgesAt = (now: number): Nudge[] => {
    const out: Nudge[] = [];
    const add = (body: number, x: number, y: number) => {
      const n = out.find((o) => o.body === body);
      if (n) {
        n.x += x;
        n.y += y;
      } else out.push({ body, x, y });
    };
    for (const b of blows) {
      const k = held ? (b.turn === s.turn ? 0.5 : -1) : (now - b.at) / FIGHT_LOOK.ms;
      if (k < 0 || k > 1) continue;
      const p = Math.sin(Math.PI * k);
      const a = s.bodies[b.by]!;
      const to = s.bodies[b.target]!;
      let dx = to.x - a.x;
      let dy = to.y - a.y;
      if (dx === 0 && dy === 0) [dx, dy] = [a.fx, a.fy];
      const n = Math.hypot(dx, dy) || 1;
      add(a.id, (dx / n) * FIGHT_LOOK.lunge * p, (dy / n) * FIGHT_LOOK.lunge * p);
      if (b.hit) add(to.id, (dx / n) * FIGHT_LOOK.flinch * p, (dy / n) * FIGHT_LOOK.flinch * p);
    }
    return out;
  };

  // What doesn't move: the day, the crystal's rest, the glow-worms (soft: many, and faint).
  const fixed: LayerLight[] = [
    // The mouth is two tiles high, and the day comes in from beyond it.
    { x: l.mouth.x + 0.1, y: l.mouth.y + 0.98, z: 1.2, size: 0.5, halo: 0, ...GLOWS.day },
    { x: l.crystalFront.x + 0.5, y: l.crystalFront.y + 0.5, ...GLOWS.crystal, soft: true },
  ];
  /** Shallow water a body can stand in. */
  const shallow = (x: number, y: number) => {
    const k = KINDS[l.kind[y * l.w + x]!]!;
    return k.walk && k.water > 0;
  };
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
    per = n;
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
    for (const g of [scene, glow, hangs]) {
      g.canvas.width = across;
      g.canvas.height = down;
    }
    overhead = new ImageData(across, down);
    under = new Uint8Array(across * down);
    haze.canvas.width = across / coarse;
    haze.canvas.height = down / coarse;
  };
  fit();

  return {
    turned() {
      field = fieldOf(s);
      sight = sightOf(s, s.hireling.body);
    },
    told(events, now) {
      blows = blows.filter((b) => now - b.at < FIGHT_LOOK.ms || b.turn >= s.turn - 1);
      for (const e of events) if (e.kind === 'struck' || e.kind === 'missed') blows.push({ by: e.body, target: e.target, hit: e.kind === 'struck', turn: s.turn, at: now });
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
      // Where they are kept is a whole canvas pixel, so moving it moves nothing else.
      const from = (body: number, eye: number, mid: number) => Math.round((Math.round(body * ART) - (body - eye) * ART) * fine - mid) / fine;
      const fx0 = from(at.x, camera.x, keep ? Math.round(keep.x / per) : canvas.width / 2);
      const fy0 = from(at.y, camera.y, keep ? Math.round(keep.y / per) : canvas.height / 2);
      // The pictures start on the art pixel the view's corner is in.
      const v = { x0: Math.floor(fx0), y0: Math.floor(fy0), per: ART };
      const corner = { x: v.x0 / ART, y: v.y0 / ART };

      scene.fillStyle = '#000';
      scene.fillRect(0, 0, scene.canvas.width, scene.canvas.height);
      scene.drawImage(ground.picture, -v.x0, -v.y0);
      // Only who the hireling can see: their figures, shadows, and rings.
      const shown = shownBodies(s, field, sight, alpha);
      const fires = flamesAt(s, alpha, t, calm || held);
      const ease = held ? 1 : 1 - Math.exp(-gap / FLAME_LOOK.ease);
      for (const f of fires) {
        const was = airs.get(f.id) ?? f.air;
        f.air = { x: was.x + (f.air.x - was.x) * ease, y: was.y + (f.air.y - was.y) * ease };
        airs.set(f.id, f.air);
      }
      const nudges = nudgesAt(now);
      const marks = castMarks(s, shown, fires, nudges, alpha, t, calm || held);
      const placeAt = (id: number) => {
        const c = creatureOf(s, id);
        return c ? creatureAt(s, s.bodies[id]!, c, fires, alpha, t, calm || held) : drawnAt(s, s.bodies[id]!, alpha);
      };
      placed = shown.map((b) => ({ id: b.id, ...placeAt(b.id) }));
      drawRing(scene, marks, v, seenAt);
      under.fill(0);
      drawBodies(scene, s, shown, v, alpha, t, nudges, fires, calm || held, under);
      layOverhead(roof, overhead, v.x0, v.y0, seenAt, under, solid);
      hangs.putImageData(overhead, 0, 0);

      if (held) settle(air, fires, t);
      else smoke(air, fires, t);
      if (me().moved !== stepped) {
        stepped = me().moved;
        const under = l.kind[me().py * l.w + me().px];
        if (under === KIND.gallery || under === KIND.rubble) kick(air, me().px + 0.5, me().py + 0.5, t);
      }
      drawAir(haze, air, corner.x, corner.y, t);

      const given = s.crystal / CRYSTAL.most;
      drunk = held ? given : drunk + (given - drunk) * (1 - Math.exp(-gap / 900));
      glow.clearRect(0, 0, glow.canvas.width, glow.canvas.height);
      drawDay(glow, l, v);
      drawWorms(glow, l, field, v, t);
      drawCrystal(glow, l, v, t, drunk);
      for (const f of fires) drawFlame(glow, f, v, t, held || calm);
      drawCastGlow(glow, marks, v, seenAt, t, held ? 0 : alpha);

      const lights: LayerLight[] = [...fixed];
      const stored = crystalLight(s);
      if (stored) lights.push({ x: stored.x + 0.5, y: stored.y + 0.5, power: stored.power, radius: stored.radius, color: GLOWS.held.color, soft: true });
      for (const f of flames(s)) {
        // A shut lantern still burns, and gives nothing.
        if (f.power <= 0) continue;
        const fire = fires.find((o) => o.id === f.item)!;
        const look = FLAMES[f.kind];
        const beat = flickerOf(f.item, t, held || calm ? 0 : look.wild * (fire.shaken ? 1.6 : 1));
        // Its light comes from between the hand and the tile the sim counts it on, so their shadows keep together.
        const on = s.items[f.item]!.at;
        const home = on.on === 'floor' ? fire : drawnAt(s, s.bodies[on.body]!, alpha);
        const x = home.x + (fire.x - home.x) * 0.5;
        const y = home.y + (fire.y - home.y) * 0.5;
        const z = on.on === 'floor' ? look.set : on.on === 'hook' ? FLAME_LOOK.hook.z : look.held * FLAME_LOOK.raised[f.trim.height];
        const together = fire.holder !== null && fires.some((o) => o !== fire && o.holder === fire.holder && o.hood !== 'dark') ? FLAME_LOOK.together : 1;
        const flicker = beat.k * (1 - 0.6 * dipOf(fire, t, held || calm)) * together;
        lights.push({ x: x + beat.dx, y: y + beat.dy, z, size: look.size, color: look.color, power: f.power, radius: f.radius, beam: f.beam, sharp: !!f.beam, flicker });
      }
      lights.push(...castLayerLights(s));
      // Rings round each body standing in shallow water: strongest just after a step in.
      const wakes: Wake[] = [];
      for (const b of s.bodies) {
        const last = strides[b.id];
        if (!last || last.moved !== b.moved) strides[b.id] = { moved: b.moved, at: last ? now : now - 5000 };
        if (b.dead || !shallow(b.x, b.y) || !shown.includes(b) || creatureOf(s, b.id)?.kind === 'moth') continue;
        wakes.push({ ...drawnAt(s, b, alpha), since: held || calm ? RINGS.still : now - strides[b.id]!.at });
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
        // A moth is too small to shade a flame it flutters at; the tapper flat and low.
        bodies: shown
          .filter((b) => !b.down && creatureOf(s, b.id)?.kind !== 'moth')
          .map((b) => (creatureOf(s, b.id) ? { ...drawnAt(s, b, alpha), r: 0.2, stops: 0.4 } : { ...drawnAt(s, b, alpha), r: 0.24, stops: 0.6 })),
        wakes,
        overhead: { picture: hangs.canvas, z: OVERHEAD.z },
        time: t,
        ease: held ? 0 : EASE,
      };
      layer.render(scene.canvas, frame);
    },
    tileAt(x, y) {
      const c = frame?.view ?? { x: 0, y: 0 };
      return { x: Math.floor(c.x + x / (ART * scale)), y: Math.floor(c.y + y / (ART * scale)) };
    },
    pointOf(x, y) {
      const c = frame?.view ?? { x: 0, y: 0 };
      return { x: (x + 0.5 - c.x) * ART * scale, y: (y + 0.5 - c.y) * ART * scale };
    },
    placeOf(body) {
      const p = placed.find((b) => b.id === body);
      if (!p || !frame) return null;
      const per = ART * scale;
      return { x: (p.x - frame.view.x) * per, y: (p.y - 0.45 - frame.view.y) * per };
    },
    seenAt,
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
    lightNow: () => ({ field }),
    frameLights: () => ({ grid, lights: frame?.lights ?? fixed }),
    look(overhead, still) {
      solid = overhead;
      calm = still;
    },
    keepAt(at) {
      keep = at;
    },
  };
}
