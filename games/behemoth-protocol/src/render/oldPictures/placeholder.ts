import Phaser from 'phaser';
import { ADDONS, type TrailerAddon } from '../../content/addons';
import type { EnemyId } from '../../content/enemies';
import { Rng } from '../../sim/rng';
import { canvasTexture, type Painter } from '../painter';
import { PAL } from '../palette';
import { ARMOR_STAGES } from '../effects/statusFx';
import { makeMapIcons } from './mapArt';
import { makeMonolith } from './monolithArt';

export { CLUMP, TILE } from './tileArt';

/**
 * Procedural placeholder pixel art (SPEC §11.1), generated once at boot. Real art replaces these
 * textures later under the same keys and frame names, with no code changes. Terrain tiles are in
 * tileArt.ts; each hull's own body is in render/hulls/.
 */

/** Behemoth part geometry (texture sizes), shared with the hulls' art and views. */
export const BH = {
  tread: { w: 64, h: 11, frames: 4 },
  /** Outboard tread pods (add-on): a little shorter and narrower than the built-in ones. */
  outerTread: { w: 58, h: 8 },
  /** Ram plow (add-on): a chevron blade over the nose; `x` is its center, forward of hull center. */
  plow: { w: 14, h: 42, x: 27 },
  /** Sponson housing (add-on), under its weapon. */
  sponson: { w: 12, h: 8 },
  /** Blowout panels (add-on): one hinged deck plate either side of the spine, over the magazine. */
  panel: { w: 7, h: 5 },
  /** The ECM suite's radome (add-on): a dome on a collar on the front-left deck, the point defense's mirror. */
  radome: { w: 8, h: 8 },
  /**
   * The tow hitch (with a trailer in tow): a steel A-plate off the hull's rear, between the treads,
   * from under the rear plate back to the pin at the hitch (the hull is shorter than its treads).
   */
  hitch: { w: 7, h: 11 },
  hull: { w: 56, h: 26 },
  turret: { w: 22, h: 18 },
  /** The dorsal ring's turret (add-on): the same shape, smaller. */
  turretDorsal: { w: 18, h: 14 },
  /** The twin turret (add-on): the main turret rebuilt wide enough for two guns side by side. */
  turretTwin: { w: 24, h: 24 },
  barrel: { w: 26, h: 6 },
  /** Lateral offset of each tread's center from the hull centerline. */
  treadOffset: 14.5,
  /** Barrel root, forward of the turret pivot. */
  barrelRoot: 3,
  /** Chevron facet seams across the hull (texture x at the spine). The outer two bound the plates. */
  seams: [18, 28, 38] as const,
  /** Length of barrel left on a destroyed turret, and where its heat glow starts. */
  barrelStub: 13,
  barrelHeatFrom: 6,
};

/**
 * Trailer part geometry (texture sizes), shared with its view. The body's length runs along the
 * tow (+x forward, like the hull); the tread pods sit either side of it.
 */
export const TR = {
  /** How wide the bed and a tread pod are across the tow; their lengths follow the trailer's (`trailerArt`). */
  body: { h: 18 },
  tread: { h: 5 },
  /** Lateral offset of each tread pod's center from the trailer's centerline. */
  treadOffset: 10.5,
  /** Tow bar, from the trailer's front to the hitch. */
  bar: { w: 9, h: 3 },
  /** A module in its bay, seen from above. */
  module: { w: 11, h: 12 },
};

/** A trailer's own textures, sized to its length: the bed (with a `_stub` for its wreck) and a tread pod's sheet. */
export function trailerArt(def: TrailerAddon): { body: string; tread: string; bodyW: number; treadW: number } {
  return { body: `tr_body_${def.id}`, tread: `tr_tread_${def.id}`, bodyW: def.length - 4, treadW: def.length - 2 };
}

/** Every trailer a Behemoth can tow. */
const TRAILERS = Object.values(ADDONS).filter((a): a is TrailerAddon => a.kind === 'trailer');

/** Drone texture size (square, per frame): repair drones, sentinels, hunters. */
export const DRONE = { size: 9 };

export function generatePlaceholderArt(scene: Phaser.Scene): void {
  makeMapIcons(scene);
  makeBehemoth(scene);
  makeTrailer(scene);
  makeMounts(scene);
  makeStatusArt(scene);
  makeLightTank(scene);
  makeHeavyTank(scene);
  makeHedgehog(scene);
  makeApc(scene);
  makeSiegeTank(scene);
  makeMobilePost(scene);
  makeMissileLauncher(scene);
  makeMobileRadar(scene);
  makeCommandJeep(scene);
  makeScorcher(scene);
  makeInfantry(scene);
  makeRiflemen(scene);
  makeWeaponsTeam(scene);
  makeSappers(scene);
  makeJumpTroops(scene);
  makeSkiTroops(scene);
  makeObjectiveUnits(scene);
  makePatrolBoat(scene);
  makeGunboat(scene);
  makeMonolith(scene);
  makeFx(scene);
}

// ---------------------------------------------------------------------------------------------
// The Behemoth's shared parts: independent component sprites (SPEC §11.2), all drawn facing +x.
// Each hull's own body is painted by its art (render/hulls/<hull>.ts, `HullArt.textures`).

/**
 * An armored tread pod sheet (`frames` frames of w×h). Drawn for the top (−y) side: the outer rows
 * show the moving links, the inner rows are a skirt plate. The bottom pod uses the same frames
 * flipped vertically.
 */
export function makeTreadSheet(scene: Phaser.Scene, key: string, w: number, h: number, frames: number): void {
  const treadTex = canvasTexture(scene, key, w, h * frames, (p) => {
    for (let f = 0; f < frames; f++) {
      p.oy = f * h;
      p.rect(0, 0, w, h, PAL.outline);
      p.rect(1, 1, w - 2, h - 2, PAL.tread);
      const link = (x: number, y0: number, y1: number) => {
        const phase = (((x - f) % 4) + 4) % 4;
        if (phase === 0) p.rect(x, y0, 1, y1 - y0, PAL.treadLinkHi);
        else if (phase === 1) p.rect(x, y0, 1, y1 - y0, PAL.treadLink);
      };
      for (let x = 1; x < w - 1; x++) link(x, 1, 4);
      // Skirt plate with panel seams, lit along its outer edge.
      p.rect(5, 4, w - 10, h - 5, PAL.steel);
      p.rect(5, 4, w - 10, 1, PAL.steelHi);
      p.rect(5, h - 2, w - 10, 1, PAL.steelDark);
      for (let x = 16; x < w - 8; x += 12) {
        p.rect(x, 5, 1, h - 7, PAL.steelDark);
        p.px(x + 1, 5, PAL.steelHi);
      }
      // Links wrap visibly around the sprocket and idler at each end.
      for (let x = 1; x < 5; x++) link(x, 4, h - 1);
      for (let x = w - 5; x < w - 1; x++) link(x, 4, h - 1);
      for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]] as const) p.clear(x, y, 1, 1);
    }
  });
  for (let f = 0; f < frames; f++) treadTex.add(f, 0, 0, f * h, w, h);
}

/**
 * A wrecked tread pod (`<key>_wreck`, one frame, drawn for the top side like the sheet): the track
 * has snapped and run off it, so the road wheels stand bare along most of its outer edge, with a
 * length of links still on at the front, hanging loose where it broke; the skirt is torn and scorched.
 */
export function makeTreadWreck(scene: Phaser.Scene, key: string, w: number, h: number): void {
  const rng = new Rng(w * 31 + h);
  canvasTexture(scene, `${key}_wreck`, w, h, (p) => {
    const keep = w - 22;
    p.rect(0, 4, w, h - 4, PAL.outline);
    p.rect(keep, 0, w - keep, h, PAL.outline);
    p.rect(keep, 1, w - keep - 1, h - 2, PAL.tread);
    const link = (x: number, y0: number, y1: number) => {
      const phase = x % 4;
      if (phase === 0) p.rect(x, y0, 1, y1 - y0, PAL.treadLinkHi);
      else if (phase === 1) p.rect(x, y0, 1, y1 - y0, PAL.treadLink);
    };
    // What's left of the track: on over the front idler, and a few links hanging off the break.
    for (let x = keep; x < w - 1; x++) link(x, 1, 4);
    for (let x = w - 5; x < w - 1; x++) link(x, 4, h - 1);
    for (const [x, y] of [[keep - 1, 2], [keep - 2, 3], [keep - 3, 3], [keep - 4, 4]] as const) {
      p.rect(x, y - 1, 1, 3, PAL.outline);
      p.px(x, y, x % 2 ? PAL.treadLink : PAL.treadLinkHi);
    }
    // Bare road wheels, seen edge-on from above, the ground showing between them.
    for (let x = 3; x + 5 < keep - 4; x += 8) {
      p.rect(x, 0, 5, 5, PAL.outline);
      p.rect(x + 1, 1, 3, 3, PAL.steelDark);
      p.px(x + 2, 2, PAL.steelMid);
      p.px(x + 1, 1, PAL.steel);
    }
    // The rear idler, stripped.
    p.rect(1, 4, 4, h - 5, PAL.steelDark);
    p.px(2, Math.floor(h / 2) + 1, PAL.steelMid);
    // The skirt plate: torn open near the back, bent, and scorched.
    p.rect(5, 4, w - 10, h - 5, PAL.steel);
    p.rect(5, 4, w - 10, 1, PAL.steelHi);
    p.rect(5, h - 2, w - 10, 1, PAL.steelDark);
    for (let x = 16; x < w - 8; x += 12) {
      p.rect(x, 5, 1, h - 7, PAL.steelDark);
      p.px(x + 1, 5, PAL.steelHi);
    }
    const tear = Math.floor(w * 0.3);
    for (let x = tear; x < tear + 9; x++) {
      const deep = Math.min(h - 2, 4 + Math.round(Math.min(x - tear, tear + 8 - x) * 0.9 + rng.next()));
      p.rect(x, 4, 1, deep - 4, PAL.outline);
      p.px(x, deep, PAL.steelHi);
    }
    p.px(tear + 4, 5, PAL.steelDark);
    p.speckle(rng, 5, 4, w - 10, h - 5, Math.round(w * 0.35), PAL.outline);
    p.speckle(rng, tear - 4, 4, 17, h - 5, 10, PAL.steelDark);
  });
}

/**
 * Thrown track (`bh_track_trail_a`/`_b`, `bh_track_curl_a`/`_b`: two shapes of each, so the sides
 * don't mirror each other): sizes, and where each meets its pod (texture pixel).
 */
export const THROWN = {
  /** The run that came off the back: trailing behind the pod and splaying out from the hull. */
  trail: { w: 28, h: 16, at: { x: 27, y: 12 } },
  /** The end sprung off the front idler, curling out to the side. */
  curl: { w: 10, h: 12, at: { x: 0, y: 9 } },
  /**
   * Shed while the hull drives on: the track runs off the wheels and is left lying on the ground
   * behind, `length` × the pod's length of it, a `bh_track_laid` section every `step` px, wandering
   * up to `wander` px either side of the way the sprocket went, broken apart at `breakAt` of the way.
   */
  shed: { length: 1.5, step: 3, wander: 1.5, breakAt: 0.45 },
};

/**
 * A length of track lying loose, along each of `runs` (polylines, pixel coordinates; the gaps
 * between runs are where it broke apart): an outlined band of links, a bar across it every few
 * pixels, as the pods draw them; plus single links scattered (`loose`).
 */
function paintChain(p: Painter, runs: [number, number][][], loose: [number, number][]): void {
  const samples: { x: number; y: number; nx: number; ny: number; s: number }[] = [];
  for (const run of runs) {
    let s = 0;
    for (let i = 0; i + 1 < run.length; i++) {
      const [ax, ay] = run[i]!;
      const [bx, by] = run[i + 1]!;
      const len = Math.hypot(bx - ax, by - ay);
      for (let d = 0; d < len; d += 0.25) {
        samples.push({ x: ax + ((bx - ax) * d) / len, y: ay + ((by - ay) * d) / len, nx: -(by - ay) / len, ny: (bx - ax) / len, s: s + d });
      }
      s += len;
    }
  }
  const stamp = (x: number, y: number, r: number, color: string) => {
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) if (dx * dx + dy * dy <= r * r) p.px(Math.round(x) + dx, Math.round(y) + dy, color);
  };
  for (const q of samples) stamp(q.x, q.y, 2, PAL.outline);
  for (const [x, y] of loose) p.rect(x - 1, y - 1, 4, 4, PAL.outline);
  for (const q of samples) stamp(q.x, q.y, 1, PAL.tread);
  for (const q of samples) {
    const phase = Math.floor(q.s) % 4;
    if (phase > 1) continue;
    for (const k of [-1, 0, 1]) p.px(Math.round(q.x + q.nx * k), Math.round(q.y + q.ny * k), phase === 0 ? PAL.treadLinkHi : PAL.treadLink);
  }
  for (const [x, y] of loose) {
    p.rect(x, y, 2, 2, PAL.tread);
    p.px(x, y, PAL.treadLinkHi);
  }
}

function makeThrownTrack(scene: Phaser.Scene): void {
  const { trail, curl } = THROWN;
  // a: a run trailing out behind, broken once; b: a shorter one, crumpled.
  canvasTexture(scene, 'bh_track_trail_a', trail.w, trail.h, (p) =>
    paintChain(
      p,
      [
        [[27, 12], [23, 13], [18, 12], [15, 11]],
        [[13, 10], [9, 9], [6, 8]],
      ],
      [[3, 7]],
    ),
  );
  canvasTexture(scene, 'bh_track_trail_b', trail.w, trail.h, (p) =>
    paintChain(
      p,
      [
        [[27, 12], [24, 13], [20, 13], [17, 11]],
        [[15, 10], [12, 9], [10, 9]],
      ],
      [[6, 10]],
    ),
  );
  // a: a short end sprung out; b: one lying flatter.
  canvasTexture(scene, 'bh_track_curl_a', curl.w, curl.h, (p) => paintChain(p, [[[0, 9], [4, 8], [7, 6], [7, 3]]], []));
  // A section of shed track lying flat on the ground (stamped along the way it came off; along +x).
  canvasTexture(scene, 'bh_track_laid', 4, 5, (p) => {
    p.rect(0, 0, 4, 5, PAL.outline);
    p.rect(0, 1, 4, 3, PAL.tread);
    p.rect(0, 1, 1, 3, PAL.treadLinkHi);
    p.rect(2, 1, 1, 3, PAL.treadLink);
  });
  canvasTexture(scene, 'bh_track_curl_b', curl.w, curl.h, (p) => paintChain(p, [[[0, 9], [4, 8], [8, 6]]], []));
}

function makeBehemoth(scene: Phaser.Scene): void {
  const { tread, outerTread, turret, barrel } = BH;
  makeTreadSheet(scene, 'bh_tread', tread.w, tread.h, tread.frames);
  makeTreadSheet(scene, 'bh_tread_outer', outerTread.w, outerTread.h, tread.frames);
  makeTreadWreck(scene, 'bh_tread', tread.w, tread.h);
  makeTreadWreck(scene, 'bh_tread_outer', outerTread.w, outerTread.h);
  makeThrownTrack(scene);

  // Ram plow (add-on): a thick chevron blade over the nose, lit on its leading edge, with a
  // seam and rivets along it.
  canvasTexture(scene, 'bh_plow', BH.plow.w, BH.plow.h, (p) => {
    const { w, h } = BH.plow;
    const cy = h / 2;
    const front = (y: number) => w - 0.5 - Math.abs(y + 0.5 - cy) * 0.45;
    const inside = (x: number, y: number) => x + 0.5 <= front(y) && x + 0.5 >= front(y) - 6;
    shape(p, w, h, inside, PAL.outline, (_x, y) => (y < cy ? PAL.steelMid : PAL.steel));
    for (let y = 1; y < h - 1; y++) {
      const fx = Math.floor(front(y)) - 1;
      if (inside(fx, y)) p.px(fx, y, y < cy ? PAL.steelGlint : PAL.steelHi);
      const seam = Math.floor(front(y) - 3.5);
      if (inside(seam, y)) p.px(seam, y, y % 6 === 2 ? PAL.steelHi : PAL.steelDark);
    }
  });

  // Tow hitch: a steel triangle, its base under the hull's rear plate (texture right) and the pin at
  // its point (texture left, the hitch), lit along its upper edge.
  canvasTexture(scene, 'bh_hitch', BH.hitch.w, BH.hitch.h, (p) => {
    const { w, h } = BH.hitch;
    const cy = (h - 1) / 2;
    const inside = (x: number, y: number) => Math.abs(y - cy) <= 1.5 + (x * (cy - 1.5)) / (w - 1);
    shape(p, w, h, inside, PAL.outline, (_x, y) => (y < cy ? PAL.steelMid : PAL.steel));
    for (let x = 2; x < w - 1; x++) {
      const top = Math.ceil(cy - 1.5 - (x * (cy - 1.5)) / (w - 1)) + 1;
      if (inside(x, top)) p.px(x, top, PAL.steelHi);
    }
    // The pin, and a rivet either side of the base.
    p.px(1, cy, PAL.steelGlint);
    p.px(w - 2, cy - 3, PAL.steelDark);
    p.px(w - 2, cy + 3, PAL.steelDark);
  });

  // Blowout panel (add-on): a riveted deck plate with a hinge line; blown off, an open, scorched hatch.
  canvasTexture(scene, 'bh_panel', BH.panel.w, BH.panel.h, (p) => {
    const { w, h } = BH.panel;
    p.rect(0, 0, w, h, PAL.outline);
    p.rect(1, 1, w - 2, h - 2, PAL.steelMid);
    p.rect(1, 1, w - 2, 1, PAL.steelHi);
    p.rect(1, h - 2, w - 2, 1, PAL.steelDark);
    p.px(1, 2, PAL.steelGlint);
    p.px(w - 2, 2, PAL.steelGlint);
  });
  canvasTexture(scene, 'bh_panel_open', BH.panel.w, BH.panel.h, (p) => {
    const { w, h } = BH.panel;
    p.rect(0, 0, w, h, PAL.outline);
    p.rect(1, 1, w - 2, h - 2, PAL.ash);
    p.px(2, 2, PAL.ember);
    p.px(w - 3, 2, PAL.ember);
  });
  // ECM radome: a pale dome on a dark collar, a cyan band round it lit while it works (dim when it's
  // off), and a sensor eye. `_stub`: the dome stove in and charred.
  const radome = (key: string, band: string, eye: string) =>
    canvasTexture(scene, key, BH.radome.w, BH.radome.h, (p) => {
      const c = BH.radome.w / 2;
      p.disc(c, c, 4, PAL.outline);
      p.disc(c, c, 3.2, band);
      p.disc(c, c, 2.3, PAL.steelHi, PAL.steelGlint, PAL.steelMid);
      p.px(c - 1, c - 1, PAL.white);
      p.px(c + 1, c, eye);
    });
  radome('bh_radome', PAL.glow, PAL.glowHot);
  radome('bh_radome_off', PAL.glowDim, PAL.steelDark);

  // Sponson housing (add-on): an armored box hung off the tread pod, under its weapon.
  canvasTexture(scene, 'bh_sponson', BH.sponson.w, BH.sponson.h, (p) => {
    const { w, h } = BH.sponson;
    p.rect(0, 0, w, h, PAL.outline);
    p.rect(1, 1, w - 2, h - 2, PAL.steel);
    p.rect(1, 1, w - 2, 1, PAL.steelHi);
    p.rect(1, h - 2, w - 2, 1, PAL.steelDark);
    p.rect(w - 3, 2, 1, h - 4, PAL.steelDark);
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]] as const) p.clear(x, y, 1, 1);
  });

  canvasTexture(scene, 'bh_glow', 9, 9, (p) => {
    p.disc(4.5, 4.5, 4.5, PAL.glowDim);
    p.disc(4.5, 4.5, 3.2, PAL.glow);
    p.disc(4.5, 4.5, 1.6, PAL.glowHot);
  });

  // Turrets: low, angular, with a glowing sensor slit at the front. The dorsal ring's is smaller.
  const drawTurret = (key: string, w: number, h: number) =>
    canvasTexture(scene, key, w, h, (p) => {
      const cy = h / 2;
      const nose = w - 9;
      const halfW = (x: number) => (x < 4 ? cy - 4 + x : x > nose ? cy - (x - nose) * 0.75 : cy);
      shape(p, w, h, (x, y) => Math.abs(y + 0.5 - cy) <= halfW(x + 0.5), PAL.outline, (_x, y) => (y < cy - 1 ? PAL.steelHi : y < cy + 1 ? PAL.steelMid : PAL.steel));
      // Facet line across the back and a recessed hatch.
      for (let y = 3; y < h - 3; y++) p.px(6, y, PAL.steelDark);
      p.rect(8, 4, 3, 2, PAL.steelDark);
      // Sensor slit.
      p.rect(w - 5, cy - 3, 1, 2, PAL.glow);
      p.rect(w - 5, cy + 1, 1, 2, PAL.glow);
    });
  drawTurret('bh_turret', turret.w, turret.h);
  drawTurret('bh_turret_dorsal', BH.turretDorsal.w, BH.turretDorsal.h);
  drawTurret('bh_turret_twin', BH.turretTwin.w, BH.turretTwin.h);

  // Titan cannon: the heavy cannon's barrel grown thick, with a fume extractor amidships,
  // reinforcing bands, and a slotted muzzle brake.
  canvasTexture(scene, 'bh_barrel_titan', 32, 8, (p) => {
    p.rect(0, 1, 28, 6, PAL.outline);
    p.rect(0, 2, 27, 4, PAL.steelMid);
    p.rect(0, 2, 27, 1, PAL.steelHi);
    p.rect(0, 5, 27, 1, PAL.steelDark);
    for (const x of [5, 21]) {
      p.rect(x, 1, 2, 6, PAL.outline);
      p.rect(x, 2, 1, 4, PAL.steelHi);
    }
    p.rect(11, 0, 7, 8, PAL.outline);
    p.rect(12, 1, 5, 6, PAL.steel);
    p.rect(12, 1, 5, 1, PAL.steelHi);
    p.rect(26, 0, 6, 8, PAL.outline);
    p.rect(27, 1, 4, 6, PAL.steelDark);
    p.rect(28, 1, 1, 6, PAL.outline);
    p.px(30, 3, PAL.glowDim);
    p.px(30, 4, PAL.glowDim);
  });

  // Heavy laser: a slim focusing tube with cooling fins and a glowing lens at the tip.
  canvasTexture(scene, 'bh_barrel_laser', 28, 6, (p) => {
    p.rect(0, 1, 26, 4, PAL.outline);
    p.rect(0, 2, 25, 2, PAL.steelMid);
    p.rect(0, 2, 25, 1, PAL.steelHi);
    for (const x of [5, 9, 13]) {
      p.rect(x, 0, 2, 6, PAL.outline);
      p.rect(x, 1, 1, 4, PAL.steelDark);
    }
    p.rect(24, 0, 4, 6, PAL.outline);
    p.rect(25, 1, 2, 4, PAL.steelDark);
    p.rect(26, 2, 2, 2, PAL.glow);
    p.px(27, 2, PAL.glowHot);
  });
  // Railgun: two long rails side by side, braced by coil clamps, a blue glow between their tips.
  canvasTexture(scene, 'bh_barrel_rail', 30, 7, (p) => {
    for (const y of [0, 4]) {
      p.rect(0, y, 30, 3, PAL.outline);
      p.rect(0, y + 1, 29, 1, PAL.steelHi);
    }
    p.rect(0, 3, 26, 1, PAL.steelDark);
    for (const x of [4, 11, 18]) {
      p.rect(x, 0, 3, 7, PAL.outline);
      p.rect(x + 1, 1, 1, 5, PAL.steelMid);
    }
    p.rect(26, 3, 4, 1, PAL.glow);
    p.px(29, 3, PAL.glowHot);
  });
  // Arc projector: an insulated emitter, ringed with coils, ending in a glowing ball.
  canvasTexture(scene, 'bh_barrel_arc', 24, 8, (p) => {
    p.rect(0, 2, 19, 4, PAL.outline);
    p.rect(0, 3, 18, 2, PAL.steelMid);
    for (const x of [3, 7, 11, 15]) {
      p.rect(x, 0, 2, 8, PAL.outline);
      p.rect(x, 1, 1, 6, PAL.amber);
    }
    p.disc(20.5, 4, 3.5, PAL.outline);
    p.disc(20.5, 4, 2.5, PAL.glowDim);
    p.disc(20.5, 4, 1.4, PAL.glow);
    p.px(20, 3, PAL.glowHot);
  });
  // Ballistic missile: the missile lying on its erector, a red warhead and fins at the back.
  canvasTexture(scene, 'bh_barrel_ballistic', 22, 10, (p) => {
    p.rect(0, 1, 18, 8, PAL.outline);
    p.rect(1, 2, 16, 6, PAL.steelDark);
    p.rect(2, 3, 18, 4, PAL.outline);
    p.rect(2, 4, 15, 2, PAL.tankWhite);
    p.rect(2, 4, 15, 1, PAL.white);
    p.rect(17, 3, 4, 4, PAL.outline);
    p.rect(17, 4, 3, 2, PAL.enemy);
    p.px(21, 4, PAL.outline);
    p.px(21, 5, PAL.outline);
    p.rect(2, 2, 2, 6, PAL.steel);
  });
  // Siege howitzer: a short, fat tube with a big slotted muzzle brake.
  canvasTexture(scene, 'bh_barrel_howitzer', 22, 8, (p) => {
    p.rect(0, 1, 17, 6, PAL.outline);
    p.rect(0, 2, 16, 4, PAL.steel);
    p.rect(0, 2, 16, 1, PAL.steelHi);
    p.rect(6, 1, 2, 6, PAL.steelDark);
    p.rect(16, 0, 6, 8, PAL.outline);
    p.rect(17, 1, 4, 6, PAL.steelMid);
    p.rect(18, 1, 1, 6, PAL.outline);
    p.px(20, 3, PAL.steelDark);
    p.px(20, 4, PAL.steelDark);
  });
  // Long barrel with coil rings and a slim muzzle.
  canvasTexture(scene, 'bh_barrel', barrel.w, barrel.h, (p) => {
    const w = barrel.w;
    p.rect(0, 1, w - 2, 4, PAL.outline);
    p.rect(0, 2, w - 3, 2, PAL.steelMid);
    p.rect(0, 2, w - 3, 1, PAL.steelHi);
    for (let x = 8; x < w - 6; x += 5) {
      p.rect(x, 0, 2, 6, PAL.outline);
      p.rect(x, 1, 1, 4, PAL.steelHi);
    }
    p.rect(w - 4, 0, 4, 6, PAL.outline);
    p.rect(w - 3, 1, 2, 4, PAL.steelDark);
    p.px(w - 2, 2, PAL.glowDim);
    p.px(w - 2, 3, PAL.glowDim);
  });
}

/**
 * Weapon mount sprites, keyed `wpn_<weaponId>`, drawn facing +x. `pivotX` is the mount pivot
 * (fraction of the width) the sprite rotates around.
 */
export const MOUNT_ART: Record<string, MountArt> = {
  autocannon: { w: 12, h: 6, pivotX: 2.5 / 12, stubKeep: 8, heatFrom: 6 },
  apGuns: { w: 9, h: 5, pivotX: 2 / 9, stubKeep: 5, heatFrom: 4 },
  missileRack: { w: 9, h: 16, pivotX: 0.5, stubHoles: 0.12 },
  pdLaser: { w: 6, h: 6, pivotX: 0.5 },
  rotaryGun: { w: 13, h: 7, pivotX: 2.5 / 13, stubKeep: 7, heatFrom: 7 },
  flakCannon: { w: 12, h: 7, pivotX: 2.5 / 12, stubKeep: 7, heatFrom: 7 },
  mortar: { w: 10, h: 8, pivotX: 0.4, stubHoles: 0.15 },
  bunkerBuster: { w: 11, h: 14, pivotX: 0.5, stubHoles: 0.12 },
  pdGuns: { w: 7, h: 5, pivotX: 0.4 },
  pulseLaser: { w: 8, h: 5, pivotX: 2.5 / 8 },
  beamLaser: { w: 14, h: 6, pivotX: 2.5 / 14, stubKeep: 8, heatFrom: 8 },
  plasmaThrower: { w: 13, h: 8, pivotX: 3.5 / 13, stubKeep: 8, heatFrom: 8 },
  swarmPod: { w: 11, h: 12, pivotX: 0.5, stubHoles: 0.15 },
  empEmitter: { w: 10, h: 10, pivotX: 0.5, stubHoles: 0.1 },
  flamethrower: { w: 14, h: 7, pivotX: 3.5 / 14, stubKeep: 9, heatFrom: 9 },
  coilgun: { w: 15, h: 6, pivotX: 2.5 / 15, stubKeep: 8, heatFrom: 9 },
  teslaCoil: { w: 8, h: 7, pivotX: 0.4, stubHoles: 0.1 },
  rocketArtillery: { w: 12, h: 13, pivotX: 0.5, stubHoles: 0.15 },
  thermobaric: { w: 13, h: 8, pivotX: 3.5 / 13, stubKeep: 8, heatFrom: 9 },
};

/** Turret texture per ring id (each has a `_stub` variant); rings not listed use the main one. */
export const TURRET_ART: Partial<Record<string, string>> = { main: 'bh_turret', dorsal: 'bh_turret_dorsal' };

/**
 * Turret barrels, keyed by the main gun on the turret (each has `_stub` and `_heat` variants).
 * The turret only takes L weapons, which are all main guns.
 */
export const TURRET_BARREL: Partial<Record<string, { key: string; w: number; h: number; stub: number; heatFrom: number }>> = {
  heavyCannon: { key: 'bh_barrel', w: BH.barrel.w, h: BH.barrel.h, stub: BH.barrelStub, heatFrom: BH.barrelHeatFrom },
  titanCannon: { key: 'bh_barrel_titan', w: 32, h: 8, stub: 14, heatFrom: 8 },
  siegeHowitzer: { key: 'bh_barrel_howitzer', w: 22, h: 8, stub: 10, heatFrom: 8 },
  heavyLaser: { key: 'bh_barrel_laser', w: 28, h: 6, stub: 12, heatFrom: 12 },
  railgun: { key: 'bh_barrel_rail', w: 30, h: 7, stub: 12, heatFrom: 14 },
  arcProjector: { key: 'bh_barrel_arc', w: 24, h: 8, stub: 10, heatFrom: 12 },
  ballisticMissile: { key: 'bh_barrel_ballistic', w: 22, h: 10, stub: 9, heatFrom: 22 },
};

interface MountArt {
  w: number;
  h: number;
  pivotX: number;
  /** A destroyed mount (`wpn_<id>_stub`) breaks off past this x; missing = charred whole. */
  stubKeep?: number;
  /** Share of a destroyed mount's pixels blown away. */
  stubHoles?: number;
  /** Barrel glows with heat (`wpn_<id>_heat`) from this x on; missing = doesn't glow. */
  heatFrom?: number;
}

/** Corners knocked off a w×h texture, for a rounded, chunky silhouette. */
export function roundCorners(p: Painter, w: number, h: number): void {
  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]] as const) p.clear(x, y, 1, 1);
}

function makeTrailer(scene: Phaser.Scene): void {
  for (const def of TRAILERS) {
    const art = trailerArt(def);
    makeTreadSheet(scene, art.tread, art.treadW, TR.tread.h, BH.tread.frames);

    // Body: a flat armored bed lit like the hull (upper half brighter), with a coupling at the
    // front and rib seams along it. A longer trailer is the same bed stretched.
    canvasTexture(scene, art.body, art.bodyW, TR.body.h, (p) => {
      const w = art.bodyW;
      const h = TR.body.h;
      const cy = h / 2;
      p.rect(0, 0, w, h, PAL.outline);
      p.rect(1, 1, w - 2, cy - 1, PAL.steelMid);
      p.rect(1, cy, w - 2, h - cy - 1, PAL.steel);
      p.rect(1, 1, w - 2, 1, PAL.steelHi);
      p.rect(1, h - 2, w - 2, 1, PAL.steelDark);
      // Front coupling plate and the rear bumper.
      p.rect(w - 3, 3, 2, h - 6, PAL.steelDark);
      p.rect(w - 3, 3, 1, h - 6, PAL.steelHi);
      p.rect(1, 2, 2, h - 4, PAL.steelDark);
      for (let x = 8; x < w - 6; x += 7) {
        p.rect(x, 2, 1, h - 4, PAL.steelDark);
        p.px(x + 1, 2, PAL.steelHi);
      }
      roundCorners(p, w, h);
    });
  }

  // Tow bar: an A-frame from the front of the bed to the hitch.
  canvasTexture(scene, 'tr_bar', TR.bar.w, TR.bar.h, (p) => {
    const { w, h } = TR.bar;
    p.rect(0, 0, w, h, PAL.outline);
    p.rect(0, 1, w - 1, 1, PAL.steelHi);
    p.rect(w - 2, 0, 2, h, PAL.steelDark);
  });

  const { w: mw, h: mh } = TR.module;
  const housing = (p: Painter) => {
    p.rect(0, 0, mw, mh, PAL.outline);
    p.rect(1, 1, mw - 2, mh - 2, PAL.steel);
    p.rect(1, 1, mw - 2, 1, PAL.steelHi);
    p.rect(1, mh - 2, mw - 2, 1, PAL.steelDark);
  };
  // An empty bay: a dark recess with deck plating.
  canvasTexture(scene, 'tr_empty', mw, mh, (p) => {
    p.rect(0, 0, mw, mh, PAL.outline);
    p.rect(1, 1, mw - 2, mh - 2, PAL.steelDark);
    for (let y = 2; y < mh - 2; y += 3) p.rect(2, y, mw - 4, 1, PAL.outline);
  });
  // Missile pod: a box of tubes, warheads facing forward.
  canvasTexture(scene, 'tr_missilePod', mw, mh, (p) => {
    housing(p);
    for (let y = 2; y < mh - 2; y += 3) {
      p.rect(2, y, mw - 4, 2, PAL.steelDark);
      p.px(mw - 3, y, PAL.amber);
      p.px(mw - 3, y + 1, PAL.ember);
    }
    roundCorners(p, mw, mh);
  });
  // Missile erector: one big white missile lying on its rail, a second beside it, red noses forward.
  canvasTexture(scene, 'tr_missileErector', mw, mh, (p) => {
    housing(p);
    const lane = Math.floor((mh - 4) / 2);
    for (const y of [2, 2 + lane]) {
      p.rect(2, y, mw - 4, lane - 1, PAL.outline);
      p.rect(3, y + 1, mw - 7, Math.max(1, lane - 3), PAL.tankWhite);
      p.rect(mw - 4, y + 1, 2, Math.max(1, lane - 3), PAL.enemy);
    }
    roundCorners(p, mw, mh);
  });
  // Ammo bunker: a squat armored crate with hazard striping and a loading hatch.
  canvasTexture(scene, 'tr_ammoBunker', mw, mh, (p) => {
    housing(p);
    for (let x = 1; x < mw - 1; x++) {
      const c = (x + 0) % 4 < 2 ? PAL.amber : PAL.steelDark;
      p.px(x, 2, c);
      p.px(x, mh - 3, c);
    }
    p.rect(3, 4, mw - 6, mh - 8, PAL.steelMid);
    p.rect(3, 4, mw - 6, 1, PAL.steelHi);
    p.rect(Math.floor(mw / 2), 4, 1, mh - 8, PAL.steelDark);
    roundCorners(p, mw, mh);
  });
  // Auxiliary generator: a glowing core between cooling fins.
  canvasTexture(scene, 'tr_auxGenerator', mw, mh, (p) => {
    housing(p);
    for (let x = 2; x < mw - 2; x += 2) {
      p.rect(x, 2, 1, 2, PAL.steelDark);
      p.rect(x, mh - 4, 1, 2, PAL.steelDark);
    }
    p.disc(mw / 2, mh / 2, 2.6, PAL.glowDim);
    p.disc(mw / 2, mh / 2, 1.4, PAL.glow);
    roundCorners(p, mw, mh);
  });
  // Drone bays: a launch deck with landing marks under a hatch, a drone parked on each pad, its
  // light the kind's (repair cyan, sentinel amber, hunter red). A sentinel bay has a tracking dish
  // between the pads; a hunter bay, its magazine rack along the rear edge.
  const droneDeck = (key: string, light: string, extra?: (p: Painter) => void) =>
    canvasTexture(scene, key, mw, mh, (p) => {
      housing(p);
      p.rect(2, 2, mw - 4, mh - 4, PAL.steelDark);
      for (const cy of [3, mh - 6]) {
        p.rect(3, cy + 1, mw - 6, 1, PAL.steelMid);
        p.rect(Math.floor(mw / 2) - 1, cy, 3, 3, PAL.steel);
        p.px(Math.floor(mw / 2), cy + 1, light);
      }
      extra?.(p);
      roundCorners(p, mw, mh);
    });
  droneDeck('tr_droneBay', PAL.glow);
  droneDeck('tr_sentinelBay', PAL.amber, (p) => {
    const cy = Math.floor(mh / 2) - 1;
    p.rect(Math.floor(mw / 2) - 1, cy, 3, 2, PAL.steelHi);
    p.px(Math.floor(mw / 2), cy, PAL.amberHot);
  });
  droneDeck('tr_hunterBay', PAL.bad, (p) => {
    // Rounds racked along the back of the deck.
    for (let y = 3; y < mh - 3; y += 2) p.px(2, y, PAL.amber);
  });
  // BFR cradle: two saddles on a launch rail the length of the bay and, while it's aboard, the
  // rocket lying in them, white with a red nose forward and its fins over the rear saddle.
  // `_empty`: the bare rail and saddles, scorched where it lit.
  const cradle = (key: string, aboard: boolean) =>
    canvasTexture(scene, key, mw, mh, (p) => {
      housing(p);
      const cy = Math.floor(mh / 2);
      p.rect(1, cy - 1, mw - 2, 2, PAL.steelDark);
      for (const x of [2, mw - 4]) {
        p.rect(x, 2, 2, mh - 4, PAL.outline);
        p.rect(x, 3, 1, mh - 6, PAL.steelHi);
      }
      if (!aboard) {
        p.rect(1, cy - 2, 2, 4, PAL.ash);
        p.px(1, cy - 1, PAL.ember);
        return roundCorners(p, mw, mh);
      }
      // Fins, the body, the nose.
      p.rect(1, cy - 3, 2, 6, PAL.outline);
      p.px(1, cy - 2, PAL.steelHi);
      p.px(1, cy + 1, PAL.steelHi);
      p.rect(1, cy - 2, mw - 2, 4, PAL.outline);
      p.rect(2, cy - 1, mw - 5, 2, PAL.tankWhite);
      p.rect(2, cy - 1, mw - 5, 1, PAL.white);
      p.rect(mw - 3, cy - 1, 2, 2, PAL.enemy);
      p.px(5, cy, PAL.enemy);
      roundCorners(p, mw, mh);
    });
  cradle('tr_bfrCradle', true);
  cradle('tr_bfrCradle_empty', false);
  // The drones (2 frames each: rotors spinning), one small machine in three trims, and a shadow on
  // whatever is below them. All three are the same X-frame with rotors at the tips and a light in
  // the middle; a sentinel's light is amber with a lens ring round the hub, a hunter's red with a
  // gun out the front (the texture faces +x, the way it flies).
  const ds = DRONE.size;
  const droneSheet = (key: string, light: string, trim: (put: (x: number, y: number, col: string) => void, c: number) => void) => {
    const sheet = canvasTexture(scene, key, ds * 2, ds, (p) => {
      const c = (ds - 1) / 2;
      const diag = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
      for (let f = 0; f < 2; f++) {
        p.ox = f * ds;
        // Pixels first, then a dark outline round them, so it reads over the hull as well as the ground.
        const px = new Map<string, string>();
        const put = (x: number, y: number, col: string) => px.set(`${x},${y}`, col);
        for (let i = 1; i < c - 1; i++) for (const [sx, sy] of diag) put(c + sx * i, c + sy * i, PAL.steelMid);
        // Rotor blurs at the tips, swept one way then the other.
        for (const [sx, sy] of diag) {
          const rx = c + sx * (c - 1);
          const ry = c + sy * (c - 1);
          const sweep = f === 0 ? [[-1, 0], [0, 0], [1, 0]] : [[0, -1], [0, 0], [0, 1]];
          for (const [dx, dy] of sweep) put(rx + dx!, ry + dy!, dx === 0 && dy === 0 ? PAL.steelHi : PAL.glowDim);
        }
        for (let y = c - 1; y <= c + 1; y++) for (let x = c - 1; x <= c + 1; x++) put(x, y, PAL.steelHi);
        put(c, c, light);
        trim(put, c);
        for (const key of px.keys()) {
          const [x, y] = key.split(',').map(Number) as [number, number];
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const n = `${x + dx},${y + dy}`;
            if (!px.has(n) && x + dx >= 0 && y + dy >= 0 && x + dx < ds && y + dy < ds) p.px(x + dx, y + dy, PAL.outline);
          }
        }
        for (const [key, col] of px) {
          const [x, y] = key.split(',').map(Number) as [number, number];
          p.px(x, y, col);
        }
      }
    });
    for (let f = 0; f < 2; f++) sheet.add(f, 0, f * ds, 0, ds, ds);
  };
  droneSheet('drone', PAL.glow, () => {});
  droneSheet('drone_sentinel', PAL.amber, (put, c) => {
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) put(c + dx, c + dy, PAL.amber);
  });
  droneSheet('drone_hunter', PAL.bad, (put, c) => {
    put(c + 2, c, PAL.steelMid);
    put(c + 3, c, PAL.steelHi);
  });
  canvasTexture(scene, 'drone_shadow', 5, 5, (p) => p.disc(2.5, 2.5, 2.2, PAL.outline));
  // A jettisoned trailer's warning light.
  canvasTexture(scene, 'tr_light', 2, 2, (p) => p.rect(0, 0, 2, 2, PAL.bad));
}

function makeMounts(scene: Phaser.Scene): void {
  // Autocannon: a squat armored mount with one thick barrel.
  canvasTexture(scene, 'wpn_autocannon', 12, 6, (p) => {
    p.rect(5, 1, 7, 4, PAL.outline);
    p.rect(5, 2, 6, 2, PAL.steelMid);
    p.rect(5, 2, 6, 1, PAL.steelHi);
    p.rect(0, 0, 6, 6, PAL.outline);
    p.rect(1, 1, 4, 4, PAL.steel);
    p.rect(1, 1, 4, 1, PAL.steelHi);
    p.px(4, 3, PAL.glow);
  });
  // AP guns: a small ball mount with twin thin barrels.
  canvasTexture(scene, 'wpn_apGuns', 9, 5, (p) => {
    p.rect(3, 0, 6, 2, PAL.outline);
    p.rect(3, 3, 6, 2, PAL.outline);
    p.rect(3, 0, 5, 1, PAL.steelHi);
    p.rect(3, 4, 5, 1, PAL.steelMid);
    p.rect(0, 0, 4, 5, PAL.outline);
    p.rect(1, 1, 2, 3, PAL.steelMid);
    p.px(1, 1, PAL.steelHi);
  });
  // Missile rack: two armored pods of tubes either side of the spine, warheads showing.
  canvasTexture(scene, 'wpn_missileRack', 9, 16, (p) => {
    for (const y0 of [0, 10]) {
      p.rect(0, y0, 9, 6, PAL.outline);
      p.rect(1, y0 + 1, 7, 4, PAL.steelDark);
      for (const y of [y0 + 1, y0 + 3]) {
        p.rect(1, y, 6, 2, PAL.steel);
        p.rect(6, y, 2, 2, PAL.amber);
        p.px(7, y, PAL.amberHot);
      }
    }
    p.rect(3, 6, 3, 4, PAL.steelDark);
  });
  // Rotary gun: a boxy mount with a cluster of three barrels and a band clamp.
  canvasTexture(scene, 'wpn_rotaryGun', 13, 7, (p) => {
    p.rect(5, 1, 8, 5, PAL.outline);
    for (const y of [2, 3, 4]) p.rect(5, y, 7, 1, y === 3 ? PAL.steelMid : PAL.steelHi);
    p.rect(9, 1, 1, 5, PAL.steelDark);
    p.rect(0, 0, 6, 7, PAL.outline);
    p.rect(1, 1, 4, 5, PAL.steel);
    p.rect(1, 1, 4, 1, PAL.steelHi);
    p.px(3, 3, PAL.glow);
  });
  // Flak cannon: twin short barrels with flash cones on a round mount.
  canvasTexture(scene, 'wpn_flakCannon', 12, 7, (p) => {
    for (const y of [0, 4]) {
      p.rect(4, y, 8, 3, PAL.outline);
      p.rect(4, y + 1, 7, 1, PAL.steelHi);
      p.rect(10, y, 2, 3, PAL.steelMid);
    }
    p.disc(3, 3.5, 3.2, PAL.outline);
    p.disc(3, 3.5, 2.3, PAL.steel);
    p.px(2, 2, PAL.steelHi);
  });
  // Mortar: a fat, short tube on a ring base, seen from above.
  canvasTexture(scene, 'wpn_mortar', 10, 8, (p) => {
    p.disc(4, 4, 3.8, PAL.outline);
    p.disc(4, 4, 2.9, PAL.steelDark);
    p.rect(4, 2, 6, 4, PAL.outline);
    p.rect(4, 3, 5, 2, PAL.steelMid);
    p.rect(8, 2, 2, 4, PAL.steelHi);
    p.px(9, 3, PAL.outline);
    p.px(9, 4, PAL.outline);
  });
  // Bunker-buster rack: two heavy single tubes either side of the mount, big warheads.
  canvasTexture(scene, 'wpn_bunkerBuster', 11, 14, (p) => {
    for (const y0 of [0, 9]) {
      p.rect(0, y0, 11, 5, PAL.outline);
      p.rect(1, y0 + 1, 7, 3, PAL.steel);
      p.rect(1, y0 + 1, 7, 1, PAL.steelHi);
      p.rect(8, y0 + 1, 2, 3, PAL.amber);
      p.px(9, y0 + 2, PAL.amberHot);
    }
    p.rect(3, 5, 5, 4, PAL.steelDark);
  });
  // Point-defense guns: a tiny twin gatling on a ball.
  canvasTexture(scene, 'wpn_pdGuns', 7, 5, (p) => {
    p.rect(3, 0, 4, 2, PAL.outline);
    p.rect(3, 3, 4, 2, PAL.outline);
    p.rect(3, 0, 3, 1, PAL.steelHi);
    p.rect(3, 4, 3, 1, PAL.steelMid);
    p.disc(2, 2.5, 2.4, PAL.outline);
    p.disc(2, 2.5, 1.5, PAL.steelMid);
  });
  // Pulse laser: a small ball turret with a short emitter and a glowing lens.
  canvasTexture(scene, 'wpn_pulseLaser', 8, 5, (p) => {
    p.rect(4, 1, 4, 3, PAL.outline);
    p.rect(4, 2, 3, 1, PAL.steelHi);
    p.px(7, 2, PAL.glow);
    p.disc(2.5, 2.5, 2.5, PAL.outline);
    p.disc(2.5, 2.5, 1.6, PAL.steelMid);
    p.px(2, 1, PAL.steelHi);
  });
  // Beam laser: an armored housing with a long, thin emitter and a lens at the tip.
  canvasTexture(scene, 'wpn_beamLaser', 14, 6, (p) => {
    p.rect(5, 2, 9, 2, PAL.outline);
    p.rect(5, 2, 8, 1, PAL.steelHi);
    p.rect(8, 1, 2, 4, PAL.outline);
    p.rect(12, 1, 2, 4, PAL.outline);
    p.px(13, 2, PAL.glow);
    p.px(13, 3, PAL.glowDim);
    p.rect(0, 0, 6, 6, PAL.outline);
    p.rect(1, 1, 4, 4, PAL.steel);
    p.rect(1, 1, 4, 1, PAL.steelHi);
    p.px(3, 3, PAL.glow);
  });
  // Plasma thrower: a bulbous containment chamber glowing violet, with a flared nozzle.
  canvasTexture(scene, 'wpn_plasmaThrower', 13, 8, (p) => {
    p.rect(7, 2, 4, 4, PAL.outline);
    p.rect(7, 3, 4, 2, PAL.steelMid);
    p.rect(10, 1, 3, 6, PAL.outline);
    p.rect(11, 2, 1, 4, PAL.plasmaDim);
    p.disc(4, 4, 4, PAL.outline);
    p.disc(4, 4, 3, PAL.steel);
    p.disc(4, 4, 1.8, PAL.plasma);
    p.px(4, 4, PAL.plasmaHot);
    p.px(2, 2, PAL.steelHi);
  });
  // Swarm pod: a squat box of nine small tubes, their warheads showing.
  canvasTexture(scene, 'wpn_swarmPod', 11, 12, (p) => {
    p.rect(0, 0, 11, 12, PAL.outline);
    p.rect(1, 1, 9, 10, PAL.steelDark);
    for (const y of [1, 4.5, 8]) {
      for (const x of [1, 4, 7]) {
        p.rect(x, Math.round(y), 3, 3, PAL.steel);
        p.px(x + 2, Math.round(y) + 1, PAL.amber);
      }
    }
    p.rect(1, 1, 9, 1, PAL.steelHi);
  });
  // EMP emitter: a coil dish on a squat base, its core glowing.
  canvasTexture(scene, 'wpn_empEmitter', 10, 10, (p) => {
    p.disc(5, 5, 5, PAL.outline);
    p.disc(5, 5, 4, PAL.steelMid);
    p.disc(5, 5, 3, PAL.steelDark);
    p.disc(5, 5, 2, PAL.glowDim);
    p.px(5, 5, PAL.glowHot);
    p.px(4, 4, PAL.glow);
    for (const [x, y] of [[5, 1], [9, 5], [5, 9], [1, 5]] as const) p.px(x, y, PAL.amber);
    p.px(3, 2, PAL.steelHi);
  });
  // Flamethrower: a round fuel tank behind a short nozzle, scorched at the tip, a pilot light.
  canvasTexture(scene, 'wpn_flamethrower', 14, 7, (p) => {
    p.rect(6, 2, 7, 3, PAL.outline);
    p.rect(6, 3, 6, 1, PAL.steelHi);
    p.rect(11, 1, 3, 5, PAL.outline);
    p.rect(12, 2, 1, 3, PAL.ash);
    p.px(13, 3, PAL.ember);
    p.disc(3.5, 3.5, 3.5, PAL.outline);
    p.disc(3.5, 3.5, 2.5, PAL.rust);
    p.px(2, 2, PAL.rustHi);
    p.px(4, 4, PAL.amber);
  });
  // Coilgun: a slim barrel threaded through three glowing coils.
  canvasTexture(scene, 'wpn_coilgun', 15, 6, (p) => {
    p.rect(4, 2, 11, 2, PAL.outline);
    p.rect(4, 2, 10, 1, PAL.steelHi);
    for (const x of [6, 9, 12]) {
      p.rect(x, 0, 2, 6, PAL.outline);
      p.rect(x, 1, 1, 4, PAL.glowDim);
    }
    p.disc(2.5, 3, 2.6, PAL.outline);
    p.disc(2.5, 3, 1.6, PAL.steelMid);
  });
  // Tesla coil: a stubby insulated post with a glowing crown.
  canvasTexture(scene, 'wpn_teslaCoil', 8, 7, (p) => {
    p.disc(3, 3.5, 3, PAL.outline);
    p.disc(3, 3.5, 2, PAL.steelMid);
    p.rect(3, 2, 4, 3, PAL.outline);
    p.rect(3, 3, 3, 1, PAL.amber);
    p.disc(6.5, 3.5, 1.5, PAL.glow);
    p.px(6, 3, PAL.glowHot);
  });
  // Rocket artillery: a launcher box of tubes in a grid, nose caps showing.
  canvasTexture(scene, 'wpn_rocketArtillery', 12, 13, (p) => {
    p.rect(0, 0, 12, 13, PAL.outline);
    p.rect(1, 1, 10, 11, PAL.steelDark);
    for (let y = 1; y < 12; y += 3) {
      p.rect(1, y, 10, 2, PAL.steel);
      p.px(10, y, PAL.ember);
      p.px(10, y + 1, PAL.amber);
    }
  });
  // Thermobaric launcher: a fat short tube on a round mount, a hazard band at the muzzle.
  canvasTexture(scene, 'wpn_thermobaric', 13, 8, (p) => {
    p.rect(5, 1, 8, 6, PAL.outline);
    p.rect(5, 2, 7, 4, PAL.steel);
    p.rect(5, 2, 7, 1, PAL.steelHi);
    p.rect(10, 1, 2, 6, PAL.amber);
    p.px(11, 2, PAL.outline);
    p.px(10, 5, PAL.outline);
    p.disc(3.5, 4, 3.5, PAL.outline);
    p.disc(3.5, 4, 2.4, PAL.steelMid);
  });
  // Point-defense laser: a small dome with a glowing emitter.
  canvasTexture(scene, 'wpn_pdLaser', 6, 6, (p) => {
    p.disc(3, 3, 3, PAL.outline);
    p.disc(3, 3, 2.2, PAL.steelMid);
    p.px(2, 2, PAL.steelHi);
    p.rect(4, 2, 2, 2, PAL.glow);
    p.px(5, 2, PAL.glowHot);
  });
}

// ---------------------------------------------------------------------------------------------
// Status art (SPEC §11.3), derived from the Behemoth's part textures: charred stubs for destroyed
// weapons, heat masks for barrels, and wear on the tread skirts. The painting helpers here are
// exported for the hulls' art (render/hulls/), which paints each hull's plates and their wear.

export type Rgba = readonly [r: number, g: number, b: number, a: number];

export function pixelsOf(scene: Phaser.Scene, key: string): ImageData {
  const tex = scene.textures.get(key);
  if (!(tex instanceof Phaser.Textures.CanvasTexture)) throw new Error(`${key} is not a canvas texture`);
  return tex.getContext().getImageData(0, 0, tex.width, tex.height);
}

/** A new texture made pixel by pixel from `src`'s opaque pixels; `map` returns null to drop one. */
export function derive(scene: Phaser.Scene, src: string, dst: string, map: (x: number, y: number, c: Rgba) => string | null): void {
  const img = pixelsOf(scene, src);
  const d = img.data;
  canvasTexture(scene, dst, img.width, img.height, (p) => {
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const i = (y * img.width + x) * 4;
        if (d[i + 3] === 0) continue;
        const out = map(x, y, [d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!]);
        if (out) p.px(x, y, out);
      }
    }
  });
}

export const css = (c: Rgba) => `rgba(${c[0]},${c[1]},${c[2]},${c[3] / 255})`;

/** Burnt metal, darkest to lightest. */
const CHAR = ['#0c0a09', '#1d1916', '#2b2521', '#3d342e'] as const;

function charred(c: Rgba): string {
  const lum = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  return CHAR[lum < 30 ? 0 : lum < 75 ? 1 : lum < 130 ? 2 : 3];
}

/**
 * `<src>_stub`: a burnt-out part, charred and broken off past `keep` (jagged, with embers at the
 * break), with a share of its pixels blown away.
 */
export function makeStub(scene: Phaser.Scene, src: string, seed: number, keep = Infinity, holes = 0): void {
  const rng = new Rng(seed);
  derive(scene, src, `${src}_stub`, (x, _y, c) => {
    if (x >= keep) return null;
    const atBreak = x >= keep - 2;
    if ((atBreak && rng.chance(0.45)) || rng.chance(holes)) return null;
    if (atBreak && rng.chance(0.3)) return PAL.ember;
    return charred(c);
  });
}

/** `<src>_heat`: a white silhouette of the barrel from `fromX` on, brightest at the muzzle. */
export function makeHeatMask(scene: Phaser.Scene, src: string, w: number, fromX: number): void {
  derive(scene, src, `${src}_heat`, (x) => {
    if (x < fromX) return null;
    const t = (x - fromX) / Math.max(1, w - 1 - fromX);
    return `rgba(255,255,255,${(0.35 + 0.65 * t).toFixed(2)})`;
  });
}

interface Mark {
  x: number;
  y: number;
  scorch: boolean;
  /** Which neighbors a scorch mark spreads to. */
  spread: number;
}

/**
 * `key`: a sheet of `ARMOR_STAGES` frames for a w×h part, each adding dents and scorch marks
 * inside `region` (frame 0 = lightly worn).
 */
export function makeWear(scene: Phaser.Scene, key: string, w: number, h: number, region: (x: number, y: number) => boolean, perStage: number, seed: number): void {
  const rng = new Rng(seed);
  const cells: [number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (region(x, y)) cells.push([x, y]);
  const marks: Mark[] = Array.from({ length: perStage * ARMOR_STAGES }, () => {
    const [x, y] = rng.pick(cells);
    return { x, y, scorch: rng.chance(0.55), spread: rng.int(0, 15) };
  });
  const dot = (p: Painter, x: number, y: number, c: string) => {
    if (region(x, y)) p.px(x, y, c);
  };
  const tex = canvasTexture(scene, key, w, h * ARMOR_STAGES, (p) => {
    for (let f = 0; f < ARMOR_STAGES; f++) {
      p.oy = f * h;
      for (const m of marks.slice(0, (f + 1) * perStage)) {
        if (m.scorch) {
          // A blotch of soot: a dark core with a ragged lighter rim.
          dot(p, m.x, m.y, CHAR[1]);
          ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).forEach(([dx, dy], i) => {
            if (m.spread & (1 << i)) dot(p, m.x + dx, m.y + dy, CHAR[2]);
          });
        } else {
          // A dent: a dark pit with a lit lower rim.
          dot(p, m.x, m.y, PAL.outline);
          dot(p, m.x + 1, m.y + 1, PAL.steelHi);
        }
      }
    }
  });
  for (let f = 0; f < ARMOR_STAGES; f++) tex.add(f, 0, 0, f * h, w, h);
}

function makeStatusArt(scene: Phaser.Scene): void {
  // Destroyed weapons: charred stubs. Barrels glow with heat.
  makeStub(scene, 'bh_turret', 11);
  makeStub(scene, 'bh_turret_dorsal', 19);
  makeStub(scene, 'bh_turret_twin', 57);
  makeStub(scene, 'bh_plow', 50, Infinity, 0.2);
  makeStub(scene, 'bh_radome', 61, Infinity, 0.25);
  makeStub(scene, 'tr_bfrCradle', 62, Infinity, 0.2);
  // Trailer: wrecked modules, and the burnt-out bed left where it blew (a decal).
  makeStub(scene, 'tr_missilePod', 51, Infinity, 0.15);
  makeStub(scene, 'tr_ammoBunker', 52, Infinity, 0.25);
  makeStub(scene, 'tr_missileErector', 56, Infinity, 0.2);
  makeStub(scene, 'tr_auxGenerator', 53, Infinity, 0.15);
  makeStub(scene, 'tr_droneBay', 55, Infinity, 0.15);
  makeStub(scene, 'tr_sentinelBay', 58, Infinity, 0.15);
  makeStub(scene, 'tr_hunterBay', 59, Infinity, 0.15);
  for (const def of TRAILERS) makeStub(scene, trailerArt(def).body, 54, Infinity, 0.3);
  Object.values(TURRET_BARREL).forEach((barrel, i) => {
    makeStub(scene, barrel!.key, 12 + i, barrel!.stub);
    makeHeatMask(scene, barrel!.key, barrel!.w, barrel!.heatFrom);
  });
  Object.entries(MOUNT_ART).forEach(([id, art], i) => {
    makeStub(scene, `wpn_${id}`, 20 + i, art.stubKeep, art.stubHoles);
    if (art.heatFrom !== undefined) makeHeatMask(scene, `wpn_${id}`, art.w, art.heatFrom);
  });

  // Wear on a tread pod's skirt, the rows that show outside a hull (drawn for the left pod; the
  // right one is flipped). The hulls' own plates and their wear are their art's (render/hulls/).
  const { tread } = BH;
  makeWear(scene, 'bh_wear_side', tread.w, tread.h, (x, y) => x >= 6 && x < tread.w - 6 && y >= 4 && y <= 6, 4, 33);
}

/**
 * Fill every pixel where `inside(x, y)` holds; pixels on the shape's edge get `outline`, the rest
 * get `fill(x, y)`.
 */
export function shape(
  p: Painter,
  w: number,
  h: number,
  inside: (x: number, y: number) => boolean,
  outline: string,
  fill: (x: number, y: number) => string,
): void {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && inside(x, y);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!at(x, y)) continue;
      const edge = !at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1);
      p.px(x, y, edge ? outline : fill(x, y));
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Light tank

/** Light tank geometry (texture sizes), shared with the unit views. */
export const LT = {
  body: { w: 16, h: 11 },
  turret: { w: 13, h: 6 },
  /** Turret pivot within the turret texture. */
  pivotX: 3.5,
};

function makeLightTank(scene: Phaser.Scene): void {
  const { w, h } = LT.body;
  const body = (p: Painter, dead: boolean) => {
    const main = dead ? PAL.ash : PAL.enemy;
    const hi = dead ? PAL.ashLight : PAL.enemyHi;
    const dark = dead ? PAL.hole : PAL.enemyDark;
    const tread = dead ? PAL.hole : PAL.enemyTread;
    // Tracks along both sides.
    p.rect(0, 0, w, 3, PAL.outline);
    p.rect(0, h - 3, w, 3, PAL.outline);
    p.rect(1, 1, w - 2, 1, tread);
    p.rect(1, h - 2, w - 2, 1, tread);
    for (let x = 1; x < w - 1; x += 2) {
      p.px(x, 1, dead ? PAL.ash : PAL.treadLink);
      p.px(x, h - 2, dead ? PAL.ash : PAL.treadLink);
    }
    // Hull with a sloped front plate.
    p.rect(1, 3, w - 2, h - 6, PAL.outline);
    p.rect(2, 3, w - 5, h - 6, main);
    p.rect(2, 3, w - 5, 1, hi);
    p.rect(2, h - 4, w - 5, 1, dark);
    p.rect(w - 3, 4, 2, h - 8, hi);
    p.rect(2, 4, 2, h - 8, dark); // engine deck
    if (dead) {
      p.px(6, 4, PAL.ember);
      p.px(10, 6, PAL.ember);
    }
  };
  canvasTexture(scene, 'lt_body', w, h, (p) => body(p, false));
  canvasTexture(scene, 'lt_wreck', w, h, (p) => body(p, true));
  canvasTexture(scene, 'lt_turret', LT.turret.w, LT.turret.h, (p) => {
    const tw = LT.turret.w;
    p.rect(6, 2, tw - 6, 2, PAL.outline);
    p.rect(6, 2, tw - 8, 1, PAL.enemyDark);
    p.rect(tw - 2, 1, 2, 4, PAL.outline); // muzzle
    p.disc(LT.pivotX, 3, 3.2, PAL.outline);
    p.disc(LT.pivotX, 3, 2.4, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
  });
}

// ---------------------------------------------------------------------------------------------
// Siege tank (mini-boss): a superheavy hull on doubled tracks, a huge main turret on the center,
// and a small twin-gun turret on the rear deck.

export const SIEGE = {
  body: { w: 32, h: 24 },
  turret: { w: 32, h: 13 },
  pivotX: 10,
  aux: { w: 12, h: 7, pivotX: 4 },
  /** The twin siege tank's turret: its barrels' muzzles 20 ahead of the pivot, as the siege tank's is. */
  twin: { w: 32, h: 16, pivotX: 10 },
  /** The barrage tank's launch pod, in place of the main turret. */
  pod: { w: 18, h: 12, pivotX: 8 },
};

function makeSiegeTank(scene: Phaser.Scene): void {
  const { w, h } = SIEGE.body;
  const body = (p: Painter, dead: boolean) => {
    const main = dead ? PAL.ash : PAL.enemy;
    const hi = dead ? PAL.ashLight : PAL.enemyHi;
    const dark = dead ? PAL.hole : PAL.enemyDark;
    const tread = dead ? PAL.hole : PAL.enemyTread;
    // Doubled tracks: two runs a side.
    for (const y0 of [0, h - 6]) {
      p.rect(0, y0, w, 6, PAL.outline);
      p.rect(1, y0 + 1, w - 2, 4, tread);
      for (let x = 1; x < w - 1; x += 2) {
        p.px(x, y0 + 1, dead ? PAL.ash : PAL.treadLink);
        p.px(x, y0 + 4, dead ? PAL.ash : PAL.treadLink);
      }
      p.rect(1, y0 + 3, w - 2, 1, PAL.outline);
    }
    // The hull: slab sides, a thick glacis toward the front (+x), the engine deck at the back.
    p.rect(1, 5, w - 2, h - 10, PAL.outline);
    p.rect(2, 6, w - 4, h - 12, main);
    p.rect(2, 6, w - 4, 1, hi);
    p.rect(2, h - 7, w - 4, 1, dark);
    p.rect(w - 6, 6, 4, h - 12, hi);
    p.rect(w - 6, 6, 1, h - 12, PAL.outline);
    p.rect(2, 7, 7, h - 14, dark); // engine deck
    for (let y = 8; y < h - 8; y += 2) p.rect(3, y, 5, 1, PAL.outline); // grilles
    if (dead) {
      for (const [x, y] of [[8, 9], [15, 13], [22, 10], [12, 15]] as const) p.px(x, y, PAL.ember);
    }
  };
  canvasTexture(scene, 'siege_body', w, h, (p) => body(p, false));
  canvasTexture(scene, 'siege_wreck', w, h, (p) => body(p, true));
  canvasTexture(scene, 'siege_turret', SIEGE.turret.w, SIEGE.turret.h, (p) => {
    const tw = SIEGE.turret.w;
    const th = SIEGE.turret.h;
    // A huge, thick barrel with a fume extractor and a muzzle brake.
    p.rect(15, 4, tw - 17, 5, PAL.outline);
    p.rect(15, 5, tw - 18, 3, PAL.enemy);
    p.rect(15, 5, tw - 18, 1, PAL.enemyHi);
    p.rect(21, 3, 4, 7, PAL.outline);
    p.rect(22, 4, 2, 5, PAL.enemyDark);
    p.rect(tw - 4, 2, 4, 9, PAL.outline);
    p.rect(tw - 3, 3, 2, 7, PAL.enemyDark);
    // Wide cast turret.
    p.rect(1, 0, 16, th, PAL.outline);
    p.rect(2, 1, 14, th - 2, PAL.enemy);
    p.rect(2, 1, 14, 1, PAL.enemyHi);
    p.rect(2, th - 2, 14, 1, PAL.enemyDark);
    p.rect(13, 1, 3, th - 2, PAL.enemyHi); // the mantlet
    p.disc(SIEGE.pivotX - 4, 4, 1.6, PAL.enemyDark); // hatches
    p.disc(SIEGE.pivotX - 4, th - 4, 1.6, PAL.enemyDark);
  });
  canvasTexture(scene, 'siege_aux', SIEGE.aux.w, SIEGE.aux.h, (p) => {
    const tw = SIEGE.aux.w;
    // Twin autocannon barrels on a small round turret.
    p.rect(5, 1, tw - 5, 2, PAL.outline);
    p.rect(5, 4, tw - 5, 2, PAL.outline);
    p.disc(SIEGE.aux.pivotX, 3.5, 3.4, PAL.outline);
    p.disc(SIEGE.aux.pivotX, 3.5, 2.6, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
  });
  // The twin siege tank's turret (SPEC §7.1): wider, with two long barrels side by side, each centered
  // on its offset in `twinSiegeCannon.barrels` (3 either side of the turret's line).
  canvasTexture(scene, 'siege_twin_turret', SIEGE.twin.w, SIEGE.twin.h, (p) => {
    const { w: tw, h: th } = SIEGE.twin;
    for (const [y, out] of [[th / 2 - 5, -1], [th / 2 + 1, 1]] as const) {
      // A barrel four rows thick, its fume extractor and muzzle brake bulging outward only, so the gap
      // between the two stays open.
      const bulge = out < 0 ? y - 1 : y;
      p.rect(17, y, tw - 19, 4, PAL.outline);
      p.rect(17, y + 1, tw - 20, 2, PAL.enemy);
      p.rect(17, y + 1, tw - 20, 1, PAL.enemyHi);
      p.rect(21, bulge, 4, 5, PAL.outline);
      p.rect(22, bulge + 1, 2, 3, PAL.enemyDark);
      p.rect(tw - 4, bulge, 4, 5, PAL.outline);
      p.rect(tw - 3, bulge + 1, 2, 3, PAL.enemyDark);
    }
    // A broad turret with its front corners cut, a full-width mantlet over both barrels.
    p.rect(0, 0, 18, th, PAL.outline);
    p.rect(1, 1, 16, th - 2, PAL.enemy);
    p.rect(1, 1, 16, 1, PAL.enemyHi);
    p.rect(1, th - 2, 16, 1, PAL.enemyDark);
    p.rect(1, 2, 3, th - 4, PAL.enemyDark); // the bustle
    p.rect(14, 2, 3, th - 4, PAL.enemyHi);
    p.rect(14, 2, 1, th - 4, PAL.outline);
    p.clear(17, 0, 1, 1);
    p.clear(17, th - 1, 1, 1);
    p.disc(8, 4.5, 2.2, PAL.outline); // the cupola
    p.disc(8, 4.5, 1.4, PAL.enemyDark);
    p.disc(8, th - 4, 1.4, PAL.enemyDark); // a hatch
  });
  // The barrage tank's launch pod (SPEC §7.1): a long armored box of six tubes on a cradle, the tubes
  // ribbed along its top and their mouths in two ranks of three across its launch face.
  canvasTexture(scene, 'siege_pod', SIEGE.pod.w, SIEGE.pod.h, (p) => {
    const { w: tw, h: th } = SIEGE.pod;
    // The cradle, behind the pivot.
    p.rect(0, 2, 6, th - 4, PAL.outline);
    p.rect(1, 3, 4, th - 6, PAL.enemyDark);
    // The box.
    p.rect(3, 0, tw - 3, th, PAL.outline);
    p.rect(4, 1, tw - 5, th - 2, PAL.enemy);
    p.rect(4, 1, tw - 5, 1, PAL.enemyHi);
    p.rect(4, th - 2, tw - 5, 1, PAL.enemyDark);
    // Three tube ribs along the top.
    for (const y of [2, 5, 8]) {
      p.rect(5, y, tw - 11, 1, PAL.enemyHi);
      p.rect(5, y + 2, tw - 11, 1, PAL.enemyDark);
    }
    // The launch face: six open tubes, each with a glint in it.
    p.rect(tw - 7, 1, 1, th - 2, PAL.outline);
    p.rect(tw - 6, 1, 5, th - 2, PAL.enemyDark);
    for (const y of [2, 5, 8]) {
      for (const x of [tw - 6, tw - 3]) {
        p.rect(x, y, 2, 2, PAL.hole);
        p.px(x, y, PAL.amberHot);
      }
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Heavy tank: wide tracks, side skirts, big turret with a long gun

export const HT = {
  body: { w: 20, h: 14 },
  turret: { w: 20, h: 9 },
  pivotX: 6.5,
};

function makeHeavyTank(scene: Phaser.Scene): void {
  const { w, h } = HT.body;
  const body = (p: Painter, dead: boolean) => {
    const main = dead ? PAL.ash : PAL.enemy;
    const hi = dead ? PAL.ashLight : PAL.enemyHi;
    const dark = dead ? PAL.hole : PAL.enemyDark;
    const tread = dead ? PAL.hole : PAL.enemyTread;
    // Wide tracks.
    p.rect(0, 0, w, 4, PAL.outline);
    p.rect(0, h - 4, w, 4, PAL.outline);
    p.rect(1, 1, w - 2, 2, tread);
    p.rect(1, h - 3, w - 2, 2, tread);
    for (let x = 1; x < w - 1; x += 2) {
      p.px(x, 1, dead ? PAL.ash : PAL.treadLink);
      p.px(x, h - 2, dead ? PAL.ash : PAL.treadLink);
    }
    // Side skirts over the tracks.
    p.rect(3, 3, w - 6, 1, dark);
    p.rect(3, h - 4, w - 6, 1, dark);
    // Hull: long and slab-sided, thick sloped front plate.
    p.rect(1, 4, w - 2, h - 8, PAL.outline);
    p.rect(2, 4, w - 5, h - 8, main);
    p.rect(2, 4, w - 5, 1, hi);
    p.rect(2, h - 5, w - 5, 1, dark);
    p.rect(w - 4, 5, 3, h - 10, hi);
    p.rect(2, 5, 3, h - 10, dark); // engine deck
    p.px(3, 6, PAL.outline);
    p.px(3, 7, PAL.outline);
    if (dead) {
      p.px(8, 5, PAL.ember);
      p.px(13, 8, PAL.ember);
      p.px(5, 7, PAL.ember);
    }
  };
  canvasTexture(scene, 'ht_body', w, h, (p) => body(p, false));
  canvasTexture(scene, 'ht_wreck', w, h, (p) => body(p, true));
  canvasTexture(scene, 'ht_turret', HT.turret.w, HT.turret.h, (p) => {
    const tw = HT.turret.w;
    const cy = 4.5;
    // Long, thick barrel with a muzzle brake.
    p.rect(10, 3, tw - 12, 3, PAL.outline);
    p.rect(10, 4, tw - 13, 1, PAL.enemyDark);
    p.rect(tw - 3, 2, 3, 5, PAL.outline);
    p.px(tw - 2, 4, PAL.enemyDark);
    // Boxy cast turret.
    p.rect(1, 1, 10, 7, PAL.outline);
    p.rect(2, 2, 8, 5, PAL.enemy);
    p.rect(2, 2, 8, 1, PAL.enemyHi);
    p.rect(2, 6, 8, 1, PAL.enemyDark);
    p.disc(HT.pivotX - 2, cy, 1.4, PAL.enemyDark); // hatch
  });
}

// ---------------------------------------------------------------------------------------------
// Hedgehog (SPEC §7): a low, wide tracked hull with no main gun, an eight-sided deck as broad as it
// is long over short tracks, a squat cupola in its middle, and eight small gun mounts standing up
// round its rim like spines, each turning in its own socket: twin guns and autocannons by turns.

export const HEDGEHOG = {
  body: { w: 24, h: 24 },
  /** A twin gun's mount (`truckGun`): two short barrels, their muzzles 5 ahead of the pivot. */
  twin: { w: 8, h: 5, pivotX: 2.5 },
  /** An autocannon's mount (`apcAutocannon`): one longer barrel with a muzzle brake, its muzzle 7 ahead of the pivot. */
  auto: { w: 10, h: 5, pivotX: 2.5 },
  /** The mounts round its rim, in `EnemyDef.turrets` order (hull space: x forward, y to the right), from the front round to the right. */
  mounts: [
    { x: 9, y: 0, gun: 'twin' },
    { x: 6.5, y: 6.5, gun: 'auto' },
    { x: 0, y: 9, gun: 'twin' },
    { x: -6.5, y: 6.5, gun: 'auto' },
    { x: -9, y: 0, gun: 'twin' },
    { x: -6.5, y: -6.5, gun: 'auto' },
    { x: 0, y: -9, gun: 'twin' },
    { x: 6.5, y: -6.5, gun: 'auto' },
  ],
} as const;

/** The Hedgehog's deck: eight-sided, its corners cut back so the tracks show there (texture pixels). */
export function hedgehogDeck(x: number, y: number): boolean {
  const [dx, dy] = [Math.abs(x + 0.5 - HEDGEHOG.body.w / 2), Math.abs(y + 0.5 - HEDGEHOG.body.h / 2)];
  return dx <= 11 && dy <= 10 && dx + dy <= 16;
}

/** A pixel of the deck's outermost ring: a deck pixel with a neighbour off the deck. */
export function hedgehogEdge(x: number, y: number): boolean {
  return hedgehogDeck(x, y) && (!hedgehogDeck(x - 1, y) || !hedgehogDeck(x + 1, y) || !hedgehogDeck(x, y - 1) || !hedgehogDeck(x, y + 1));
}

/** A pixel of the deck's rim, just inside its outline: where the old picture lights or shades its faces, and the lit one bevels them. */
export function hedgehogRim(x: number, y: number): boolean {
  return hedgehogDeck(x, y) && !hedgehogEdge(x, y) && (hedgehogEdge(x - 1, y) || hedgehogEdge(x + 1, y) || hedgehogEdge(x, y - 1) || hedgehogEdge(x, y + 1));
}

function makeHedgehog(scene: Phaser.Scene): void {
  const { w, h } = HEDGEHOG.body;
  const [cx, cy] = [w / 2, h / 2];
  const body = (p: Painter, dead: boolean) => {
    const main = dead ? PAL.ash : PAL.enemy;
    const hi = dead ? PAL.ashLight : PAL.enemyHi;
    const dark = dead ? PAL.hole : PAL.enemyDark;
    const tread = dead ? PAL.hole : PAL.enemyTread;
    // Short tracks under each side, showing past the deck's edge.
    for (const y0 of [0, h - 5]) {
      p.rect(4, y0, w - 8, 5, PAL.outline);
      p.rect(5, y0 + 1, w - 10, 3, tread);
      for (let x = 5; x < w - 5; x += 2) {
        p.px(x, y0 + 1, dead ? PAL.ash : PAL.treadLink);
        p.px(x, y0 + 3, dead ? PAL.ash : PAL.treadLink);
      }
    }
    // The deck: its front faces and its top ones lit, its bottom ones shaded.
    shape(p, w, h, hedgehogDeck, PAL.outline, (x, y) => (!hedgehogRim(x, y) ? main : x + 0.5 - cx > 6 || y < cy ? hi : dark));
    // The squat cupola in the middle, its hatch.
    p.disc(cx, cy, 4, PAL.outline);
    p.disc(cx, cy, 3, main, hi, dark);
    p.disc(cx - 1, cy, 1.2, dark);
    // Eight sockets round the rim, each the dark ring a mount turns in.
    for (const m of HEDGEHOG.mounts) {
      p.disc(cx + m.x, cy + m.y, 3, PAL.outline);
      p.disc(cx + m.x, cy + m.y, 2, dark);
    }
    if (dead) {
      for (const [x, y] of [[7, 9], [15, 14], [10, 16], [17, 8]] as const) p.px(x, y, PAL.ember);
    }
  };
  canvasTexture(scene, 'hedgehog_body', w, h, (p) => body(p, false));
  canvasTexture(scene, 'hedgehog_wreck', w, h, (p) => body(p, true));
  // A twin gun: two short barrels side by side off a small domed mount.
  canvasTexture(scene, 'hedgehog_twin', HEDGEHOG.twin.w, HEDGEHOG.twin.h, (p) => {
    const { w: tw, pivotX } = HEDGEHOG.twin;
    p.rect(3, 1, tw - 3, 1, PAL.outline);
    p.rect(3, 3, tw - 3, 1, PAL.outline);
    p.disc(pivotX, 2.5, 2.3, PAL.outline);
    p.disc(pivotX, 2.5, 1.5, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
  });
  // An autocannon: one longer barrel, its muzzle brake, off the same mount.
  canvasTexture(scene, 'hedgehog_auto', HEDGEHOG.auto.w, HEDGEHOG.auto.h, (p) => {
    const { w: tw, pivotX } = HEDGEHOG.auto;
    p.rect(3, 2, tw - 3, 1, PAL.outline);
    p.rect(tw - 2, 1, 2, 3, PAL.outline);
    p.disc(pivotX, 2.5, 2.3, PAL.outline);
    p.disc(pivotX, 2.5, 1.5, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
  });
}

// ---------------------------------------------------------------------------------------------
// Mobile command post (SPEC §7.9): the command post on heavy treads. A superheavy hull a little
// smaller than the siege tank's, wide single tracks, a thick glacis forward (+x) and the engine deck
// at the back, which it shows as it runs; on top, where a turret would be, the post's concrete
// blockhouse with its dish and two masts with red lights. Unarmed: no turret.

export const MOBILE_POST = { body: { w: 30, h: 22 } };

function makeMobilePost(scene: Phaser.Scene): void {
  const { w, h } = MOBILE_POST.body;
  const body = (p: Painter, dead: boolean) => {
    const main = dead ? PAL.ash : PAL.enemy;
    const hi = dead ? PAL.ashLight : PAL.enemyHi;
    const dark = dead ? PAL.hole : PAL.enemyDark;
    const tread = dead ? PAL.hole : PAL.enemyTread;
    // Wide single tracks, the hull's full length.
    for (const y0 of [0, h - 5]) {
      p.rect(0, y0, w, 5, PAL.outline);
      p.rect(1, y0 + 1, w - 2, 3, tread);
      for (let x = 1; x < w - 1; x += 2) {
        p.px(x, y0 + 1, dead ? PAL.ash : PAL.treadLink);
        p.px(x, y0 + 3, dead ? PAL.ash : PAL.treadLink);
      }
    }
    // The hull between them: slab sides, the glacis forward, the engine deck and its grilles aft.
    p.rect(1, 4, w - 2, h - 8, PAL.outline);
    p.rect(2, 5, w - 4, h - 10, main);
    p.rect(2, 5, w - 4, 1, hi);
    p.rect(2, h - 6, w - 4, 1, dark);
    p.rect(w - 5, 5, 3, h - 10, hi);
    p.rect(w - 5, 5, 1, h - 10, PAL.outline);
    p.rect(2, 6, 5, h - 12, dark);
    for (let y = 7; y < h - 7; y += 2) p.rect(3, y, 3, 1, PAL.outline);
    // The blockhouse on the deck.
    p.rect(8, 5, 15, h - 10, PAL.outline);
    p.rect(9, 6, 13, h - 12, dead ? PAL.ash : PAL.concreteDark);
    p.rect(10, 7, 11, h - 14, dead ? PAL.hole : PAL.concrete);
    p.rect(10, 7, 11, 1, dead ? PAL.ashLight : PAL.concreteHi);
    if (dead) {
      for (const [x, y] of [[12, 9], [17, 12], [5, 10], [24, 8]] as const) p.px(x, y, PAL.ember);
      return;
    }
    // The dish toward the way it faces, and two masts with red warning lights.
    p.disc(17, h / 2, 3, PAL.outline);
    p.disc(17, h / 2, 2, PAL.steelMid, PAL.steelGlint, PAL.steelDark);
    p.px(18, h / 2, PAL.outline);
    for (const [x, y] of [[11, 8], [11, h - 9]] as const) {
      p.rect(x - 1, y - 1, 3, 3, PAL.outline);
      p.px(x, y, PAL.enemyHi);
    }
  };
  canvasTexture(scene, 'mpost_body', w, h, (p) => body(p, false));
  canvasTexture(scene, 'mpost_wreck', w, h, (p) => body(p, true));
}

// ---------------------------------------------------------------------------------------------
// APC (SPEC §7.10): a tracked box the heavy tank's size, a flat deck with grab rails for riders, a
// small autocannon turret forward, and a rear ramp that comes down to unload (`apc_open`). The
// texture is the hull with room behind it for the ramp lowered, and as much in front, so its middle
// is the hull's.

/** The texture (the hull `hull` wide from `x0`, the ramp's reach behind it), and the autocannon turret, its pivot at `pivotX`. */
export const APC_ART = { body: { w: 26, h: 14 }, hull: 20, x0: 3, turret: { w: 12, h: 6 }, pivotX: 3 };

function makeApc(scene: Phaser.Scene): void {
  const { w, h } = APC_ART.body;
  const x0 = APC_ART.x0;
  const len = APC_ART.hull;
  const body = (p: Painter, dead: boolean, open: boolean) => {
    const main = dead ? PAL.ash : PAL.enemy;
    const hi = dead ? PAL.ashLight : PAL.enemyHi;
    const dark = dead ? PAL.hole : PAL.enemyDark;
    const tread = dead ? PAL.hole : PAL.enemyTread;
    // Tracks the hull's length.
    p.rect(x0, 0, len, 4, PAL.outline);
    p.rect(x0, h - 4, len, 4, PAL.outline);
    p.rect(x0 + 1, 1, len - 2, 2, tread);
    p.rect(x0 + 1, h - 3, len - 2, 2, tread);
    for (let x = x0 + 1; x < x0 + len - 1; x += 2) {
      p.px(x, 1, dead ? PAL.ash : PAL.treadLink);
      p.px(x, h - 2, dead ? PAL.ash : PAL.treadLink);
    }
    // The box: high flat sides, a sloped nose plate, the deck between two grab rails.
    p.rect(x0, 3, len, h - 6, PAL.outline);
    p.rect(x0 + 1, 4, len - 2, h - 8, main);
    p.rect(x0 + 1, 4, len - 2, 1, hi);
    p.rect(x0 + 1, h - 5, len - 2, 1, dark);
    p.rect(x0 + len - 4, 5, 3, h - 10, hi);
    p.px(x0 + len - 3, 6, PAL.outline);
    for (let x = x0 + 4; x < x0 + 12; x += 2) {
      p.px(x, 5, dark);
      p.px(x, h - 6, dark);
    }
    if (open) {
      // The ramp down behind it, ribbed, and the dark troop bay open behind the deck.
      p.rect(0, 4, x0 + 1, h - 8, PAL.outline);
      p.rect(0, 5, x0, h - 10, PAL.steelMid);
      for (let y = 5; y < h - 5; y += 2) p.px(1, y, PAL.steelDark);
      p.rect(x0 + 1, 5, 3, h - 10, PAL.hole);
    } else {
      // The rear door shut: a dark plate with its hinge.
      p.rect(x0 + 1, 5, 2, h - 10, dark);
      p.px(x0 + 1, Math.floor(h / 2), PAL.outline);
    }
    if (dead) {
      p.px(x0 + 6, 6, PAL.ember);
      p.px(x0 + 12, 8, PAL.ember);
      p.px(x0 + 3, 7, PAL.ember);
    }
  };
  canvasTexture(scene, 'apc_body', w, h, (p) => body(p, false, false));
  canvasTexture(scene, 'apc_open', w, h, (p) => body(p, false, true));
  canvasTexture(scene, 'apc_wreck', w, h, (p) => body(p, true, false));
  canvasTexture(scene, 'apc_turret', APC_ART.turret.w, APC_ART.turret.h, (p) => {
    const tw = APC_ART.turret.w;
    // A thin autocannon barrel off a small round turret.
    p.rect(4, 2, tw - 4, 2, PAL.outline);
    p.rect(5, 2, tw - 6, 1, PAL.enemyDark);
    p.disc(APC_ART.pivotX, 3, 2.8, PAL.outline);
    p.disc(APC_ART.pivotX, 3, 2, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
  });
}

// ---------------------------------------------------------------------------------------------
// Missile launcher: wheeled truck with a traversing launcher box

export const ML = {
  body: { w: 18, h: 10 },
  turret: { w: 11, h: 8 },
  pivotX: 4,
};

function makeMissileLauncher(scene: Phaser.Scene): void {
  const { w, h } = ML.body;
  const body = (p: Painter, dead: boolean) => {
    const main = dead ? PAL.ash : PAL.enemy;
    const hi = dead ? PAL.ashLight : PAL.enemyHi;
    const dark = dead ? PAL.hole : PAL.enemyDark;
    // Three wheels a side.
    for (const x of [2, 7, 13]) {
      p.rect(x, 0, 3, 2, PAL.outline);
      p.rect(x, h - 2, 3, 2, PAL.outline);
    }
    // Flatbed chassis.
    p.rect(0, 1, w - 4, h - 2, PAL.outline);
    p.rect(1, 2, w - 6, h - 4, dark);
    p.rect(1, 2, w - 6, 1, main);
    // Cab at the front.
    p.rect(w - 5, 1, 5, h - 2, PAL.outline);
    p.rect(w - 4, 2, 3, h - 4, main);
    p.rect(w - 4, 2, 3, 1, hi);
    p.rect(w - 2, 3, 1, h - 6, dead ? PAL.hole : PAL.steelGlint); // windscreen
    if (dead) {
      p.px(5, 4, PAL.ember);
      p.px(10, 5, PAL.ember);
    }
  };
  canvasTexture(scene, 'ml_body', w, h, (p) => body(p, false));
  canvasTexture(scene, 'ml_wreck', w, h, (p) => body(p, true));
  canvasTexture(scene, 'ml_turret', ML.turret.w, ML.turret.h, (p) => {
    const tw = ML.turret.w;
    const th = ML.turret.h;
    // A box of four tubes, open end forward.
    p.rect(0, 0, tw, th, PAL.outline);
    p.rect(1, 1, tw - 2, th - 2, PAL.enemy);
    p.rect(1, 1, tw - 2, 1, PAL.enemyHi);
    p.rect(1, th - 2, tw - 2, 1, PAL.enemyDark);
    for (const y of [1, 4]) {
      p.rect(tw - 3, y, 2, 2, PAL.hole);
      p.px(tw - 3, y, PAL.amberHot);
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Mobile radar (SPEC §7.8): a light two-axle truck, unarmed, with a dish on a mast amidships that
// turns on its own (drawn as its turret, `render/views/radarView.ts` turns it), and the convoy hauler's
// jammer at the tail: the same little radome and whip aerial.

/** The truck (its middle is the dish's mast) and the dish, drawn facing +x, its hub at `pivotX`. */
export const RADAR = { body: { w: 18, h: 10 }, dish: { w: 8, h: 13 }, pivotX: 3 };

function makeMobileRadar(scene: Phaser.Scene): void {
  const { w, h } = RADAR.body;
  const c = h / 2;
  const body = (p: Painter, dead: boolean) => {
    const main = dead ? PAL.ash : PAL.enemy;
    const hi = dead ? PAL.ashLight : PAL.enemyHi;
    const dark = dead ? PAL.hole : PAL.enemyDark;
    // Two axles, set wide.
    for (const x of [2, 12]) {
      p.rect(x, 0, 3, 2, PAL.outline);
      p.rect(x, h - 2, 3, 2, PAL.outline);
    }
    // The bed, a ring for the mast in its middle.
    p.rect(0, 1, w - 4, h - 2, PAL.outline);
    p.rect(1, 2, w - 6, h - 4, dark);
    p.rect(1, 2, w - 6, 1, main);
    p.disc(w / 2, c, 2.2, PAL.outline);
    p.disc(w / 2, c, 1.4, dead ? PAL.ash : PAL.steelDark);
    // The cab at the front.
    p.rect(w - 5, 1, 5, h - 2, PAL.outline);
    p.rect(w - 4, 2, 3, h - 4, main);
    p.rect(w - 4, 2, 3, 1, hi);
    p.rect(w - 2, 3, 1, h - 6, dead ? PAL.hole : PAL.steelGlint);
    if (dead) {
      p.px(4, 4, PAL.ember);
      p.px(11, 5, PAL.ember);
      return;
    }
    // The jammer (`EnemyDef.ecm`, the hauler's): a radome at the tail, a whip aerial beside it.
    p.disc(3, c, 1.8, PAL.outline);
    p.disc(3, c, 1.1, PAL.concreteDark, PAL.steelHi);
    p.px(5, 2, PAL.outline);
    p.px(5, 1, PAL.steelHi);
  };
  canvasTexture(scene, 'radar_body', w, h, (p) => body(p, false));
  canvasTexture(scene, 'radar_wreck', w, h, (p) => body(p, true));
  // The dish seen from above: a pale reflector curving round toward +x, its back dark, a feed arm
  // out to a red horn at its focus.
  canvasTexture(scene, 'radar_dish', RADAR.dish.w, RADAR.dish.h, (p) => {
    const dh = RADAR.dish.h;
    const mid = Math.floor(dh / 2);
    for (let y = 0; y < dh; y++) {
      const r = (y - mid) / mid;
      const x = Math.round(2.4 * r * r);
      p.px(x, y, PAL.outline);
      p.px(x + 1, y, PAL.steelGlint);
      p.px(x + 2, y, Math.abs(r) < 0.9 ? PAL.steelHi : PAL.outline);
    }
    p.rect(3, mid, RADAR.dish.w - 4, 1, PAL.steelMid);
    p.px(RADAR.dish.w - 1, mid, PAL.lamp);
  });
}

// ---------------------------------------------------------------------------------------------
// Command jeep (SPEC §7.13): a small open jeep, four wheels at its corners, a flat bonnet forward of a
// windscreen, two officers in its seats, a radio set at the back and its whip aerial leaning back off
// it, a lamp at the tip that blinks (`jeep_lit`, `EnemyArt.blink`). Smaller than a gun truck (13 by 8,
// a gun on its bed) and the radar's truck (18 by 10, its dish wider than the truck), and no gun.

/** The jeep (its body from x 2, the aerial's tip in the corner behind it), facing +x. */
export const JEEP = { w: 14, h: 9 };

function makeCommandJeep(scene: Phaser.Scene): void {
  const { w, h } = JEEP;
  const body = (p: Painter, look: 'dark' | 'lit' | 'dead') => {
    const dead = look === 'dead';
    const main = dead ? PAL.ash : PAL.enemy;
    const hi = dead ? PAL.ashLight : PAL.enemyHi;
    const dark = dead ? PAL.hole : PAL.enemyDark;
    // Four wheels, out at its corners.
    for (const x of [3, w - 4]) {
      p.rect(x, 1, 2, 1, PAL.outline);
      p.rect(x, h - 1, 2, 1, PAL.outline);
    }
    // The tub, open behind the windscreen, and the bonnet ahead of it.
    p.rect(2, 2, w - 2, h - 3, PAL.outline);
    p.rect(3, 3, w - 4, h - 5, dark);
    p.rect(3, 3, w - 4, 1, main);
    p.rect(w - 4, 3, 3, h - 5, main);
    p.rect(w - 4, 3, 3, 1, hi);
    p.px(w - 1, 4, dead ? PAL.hole : PAL.steelHi);
    p.rect(w - 5, 3, 1, h - 5, dead ? PAL.hole : PAL.steelGlint);
    if (dead) {
      p.px(5, 4, PAL.ember);
      p.px(8, 5, PAL.ember);
      return;
    }
    // Two officers, side by side, caps lit.
    for (const y of [3, 5]) {
      p.px(7, y, PAL.outline);
      p.px(8, y, PAL.enemyHi);
    }
    // The radio set at the back, its aerial leaning back off it to the lamp at its tip.
    p.rect(3, 4, 2, 2, PAL.steelDark);
    p.px(3, 4, PAL.steelMid);
    p.px(2, 2, PAL.steelHi);
    p.px(1, 1, PAL.steelHi);
    p.px(0, 0, look === 'lit' ? PAL.lampHot : PAL.lampOff);
  };
  canvasTexture(scene, 'jeep_body', w, h, (p) => body(p, 'dark'));
  canvasTexture(scene, 'jeep_lit', w, h, (p) => body(p, 'lit'));
  canvasTexture(scene, 'jeep_wreck', w, h, (p) => body(p, 'dead'));
}

// ---------------------------------------------------------------------------------------------
// Scorcher (SPEC §7): a small open car, four wheels at its corners, a fuel tank across its tail in
// the warning yellow, the open fighting space amidships, a windscreen and a bonnet forward; its flame
// projector on a swivel in the middle (drawn as its turret), a blue pilot light at the nozzle's tip.

/** The car, and its projector (the swivel at `pivotX`, the pilot light 5 ahead of it, at `scorcherFlamer`'s muzzle). */
export const SCORCHER = { body: { w: 12, h: 8 }, gun: { w: 8, h: 5, pivotX: 2.5 } };

function makeScorcher(scene: Phaser.Scene): void {
  const { w, h } = SCORCHER.body;
  const body = (p: Painter, dead: boolean) => {
    // Four wheels, out at its corners.
    for (const x of [1, w - 4]) {
      p.rect(x, 0, 3, 1, PAL.outline);
      p.rect(x, h - 1, 3, 1, PAL.outline);
    }
    // The tub: low armoured sides round it, its top side lit; the bonnet's front lit too.
    p.rect(0, 1, w, h - 2, PAL.outline);
    p.rect(1, 1, w - 2, h - 2, dead ? PAL.ash : PAL.enemy);
    p.rect(1, 1, w - 2, 1, dead ? PAL.ashLight : PAL.enemyHi);
    p.rect(w - 2, 2, 1, h - 4, dead ? PAL.ashLight : PAL.enemyHi);
    // The open fighting space amidships, the windscreen ahead of it.
    p.rect(3, 2, 4, h - 4, dead ? PAL.hole : PAL.enemyDark);
    p.rect(7, 2, 1, h - 4, dead ? PAL.hole : PAL.steelGlint);
    // The fuel tank lying across the tail, a strap round it.
    p.rect(1, 2, 2, h - 4, dead ? PAL.hole : PAL.warn);
    p.rect(1, 2, 2, 1, dead ? PAL.hole : PAL.amber);
    p.px(2, 4, PAL.outline);
    if (dead) {
      p.px(4, 3, PAL.ember);
      p.px(1, 4, PAL.ember);
    }
  };
  canvasTexture(scene, 'scorcher_body', w, h, (p) => body(p, false));
  canvasTexture(scene, 'scorcher_wreck', w, h, (p) => body(p, true));
  // The projector: a thick nozzle off a domed swivel, its pilot light burning blue at the tip.
  canvasTexture(scene, 'scorcher_gun', SCORCHER.gun.w, SCORCHER.gun.h, (p) => {
    const { w: tw, pivotX } = SCORCHER.gun;
    p.rect(3, 1, tw - 3, 3, PAL.outline);
    p.rect(3, 2, tw - 4, 1, PAL.steelMid);
    p.px(tw - 1, 2, PAL.torchHot);
    p.disc(pivotX, 2.5, 2.3, PAL.outline);
    p.disc(pivotX, 2.5, 1.5, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
  });
}

// ---------------------------------------------------------------------------------------------
// Infantry: a loose squad of soldiers; frames for 1–4 still standing

/** Soldier positions (top-left of each 4×4 figure) in the squad texture, facing +x, in the order they fall. */
const SQUAD = [
  [1, 9],
  [8, 1],
  [1, 2],
  [8, 9],
] as const;
export const INFANTRY = { size: 14, soldiers: SQUAD.length };

function makeInfantry(scene: Phaser.Scene): void {
  const n = INFANTRY.size;
  for (let count = 1; count <= SQUAD.length; count++) {
    canvasTexture(scene, `inf_${count}`, n, n, (p) => {
      for (const [x, y] of SQUAD.slice(SQUAD.length - count)) {
        // Rust-red soldier with a lit helmet, outlined so it reads against grass and canopy.
        p.rect(x, y, 4, 4, PAL.outline);
        p.rect(x + 1, y + 1, 2, 2, PAL.enemy);
        p.px(x + 1, y + 1, PAL.enemyHi);
        // Rocket tube over the shoulder, pointing forward.
        p.rect(x + 3, y, 2, 1, PAL.outline);
      }
    });
  }
}

/**
 * An infantry regiment's rifleman (SPEC §7.12): one soldier a sprite, in ordinary kit, so a line of
 * sixteen reads as many small figures where a squad is a knot of four: a dark tunic across his
 * shoulders and a plain steel helmet (a squad's figures are bright, their helmets lit), a long rifle
 * held out forward (+x), its stock at his shoulder. `rifle_1` standing (the squad frame for one man
 * left), `rifle_down` fallen, left on the ground where he dies (`EnemyArt.fallen`).
 */
export const RIFLEMAN = { w: 6, h: 4 };

/** Smaller since Dec 20 (the user: "make the regiment units smaller"; was 8 × 5, fallen 7 × 3). */
function makeRiflemen(scene: Phaser.Scene): void {
  canvasTexture(scene, 'rifle_1', RIFLEMAN.w, RIFLEMAN.h, (p) => {
    // Shoulders across, outlined, the corners off so he reads round.
    p.rect(0, 1, 3, 2, PAL.outline);
    p.rect(1, 0, 1, 4, PAL.outline);
    // A dark tunic at the shoulder, and the helmet over the middle of him.
    p.px(1, 1, PAL.enemyDark);
    p.px(1, 2, PAL.steel);
    // The rifle out forward: the stock in his shoulder, the barrel dark.
    p.rect(2, 2, 4, 1, PAL.outline);
    p.px(2, 2, PAL.trunk);
  });
  canvasTexture(scene, 'rifle_down', 5, 2, (p) => {
    // Fallen on his side: the body long, the helmet at one end, the rifle under him.
    p.rect(0, 0, 4, 2, PAL.outline);
    p.px(1, 0, PAL.enemyDark);
    p.px(2, 0, PAL.enemyDark);
    p.px(0, 0, PAL.steel);
    p.px(4, 1, PAL.outline);
  });
}

/**
 * Ski troops (SPEC §7.4): three skiers in snow smocks, rust-red helmets and packs so they still read
 * as the enemy on the snow, each on a pair of long skis pointing along the course (+x), a rocket
 * tube over the shoulder. Frames for 1–3 still standing.
 */
const SKIERS = [
  [1, 1],
  [7, 5],
  [1, 9],
] as const;
export const SKI_TROOPS = { w: 15, h: 14, soldiers: SKIERS.length };

function makeSkiTroops(scene: Phaser.Scene): void {
  for (let count = 1; count <= SKIERS.length; count++) {
    canvasTexture(scene, `ski_${count}`, SKI_TROOPS.w, SKI_TROOPS.h, (p) => {
      for (const [x, y] of SKIERS.slice(SKIERS.length - count)) {
        // Skis: two long dark runners either side of the skier, tips past the body.
        p.rect(x, y, 7, 1, PAL.outline);
        p.rect(x, y + 3, 7, 1, PAL.outline);
        p.px(x + 6, y, PAL.steelMid);
        p.px(x + 6, y + 3, PAL.steelMid);
        // The skier: a pale smock with a dark outline, a red helmet, a red pack behind.
        p.rect(x + 1, y + 1, 4, 2, PAL.outline);
        p.rect(x + 2, y + 1, 2, 2, PAL.snow);
        p.px(x + 3, y + 1, PAL.enemy);
        p.px(x + 1, y + 2, PAL.enemyDark);
        // Rocket tube over the shoulder, pointing forward.
        p.px(x + 5, y + 1, PAL.outline);
      }
    });
  }
}

/**
 * Heavy weapons team (SPEC §7): a gunner and a loader behind a guided missile launcher on a tripod.
 * The long tube with its lit seeker lens, the sight box, and the splayed legs set it apart from a
 * rifle squad at a glance. Frames for 1–2 still standing (the gunner is the last to fall).
 */
const TEAM = [
  [1, 9],
  [1, 2],
] as const;
export const WEAPONS_TEAM = { w: 18, h: 14, soldiers: TEAM.length };

function makeWeaponsTeam(scene: Phaser.Scene): void {
  for (let count = 1; count <= TEAM.length; count++) {
    canvasTexture(scene, `hwt_${count}`, WEAPONS_TEAM.w, WEAPONS_TEAM.h, (p) => {
      // Tripod legs splayed under the launcher.
      for (const [x, y] of [[7, 9], [6, 10], [10, 9], [11, 10], [9, 9], [9, 10]] as const) p.px(x, y, PAL.outline);
      // The tube: long, pale, two-tone, pointing forward, the seeker lens lit at the muzzle end.
      p.rect(5, 4, 13, 4, PAL.outline);
      p.rect(6, 5, 11, 1, PAL.tankHi);
      p.rect(6, 6, 11, 1, PAL.tankShade);
      p.px(17, 5, PAL.amberHot);
      p.px(17, 6, PAL.amber);
      // The sight box on top, and the mount under the tube.
      p.rect(9, 2, 4, 3, PAL.outline);
      p.rect(10, 3, 2, 1, PAL.enemyHi);
      p.rect(8, 8, 3, 1, PAL.outline);
      for (const [x, y] of TEAM.slice(TEAM.length - count)) {
        p.rect(x, y, 4, 4, PAL.outline);
        p.rect(x + 1, y + 1, 2, 2, PAL.enemy);
        p.px(x + 1, y + 1, PAL.enemyHi);
      }
    });
  }
}

/**
 * Sappers (SPEC §7.5): four soldiers. One hauls the heavy charge on his back, a case in warning
 * yellow with a black band, its arming lamp on top: no squad carries anything like it, and it is
 * gone once they have set or laid it. One carries a shield, a pale plate at the texture's front; on
 * the ground the team is turned to the hull while the shield is up (`shieldFacing`), so the plate is
 * between them and it. The two riflemen fall first, then the shield bearer, the carrier last. Drawn
 * facing +x, frames for 1–4 still standing: `sap_N` with the charge, `sapx_N` without it, `sap_set_N`
 * kneeling at a component with the case set down in front of them and its lamp lit, the shield
 * propped beside them, and `sap_climb_N_a`/`_b` climbing a hull's side, in a file along it facing
 * in (+x is the hull), on ropes up to the rail, the two frames a scramble.
 * The charge alone: `sap_charge`, `sap_charge_lit` (its lamp), `sap_charge_dead` (its team gone).
 * How they're used: render/views/sapperView.ts.
 */
const SAPPERS = [
  [0, 1],
  [0, 9],
  [11, 5],
  [7, 5],
] as const;
/** Kneeling at a component, the case in front of them. */
const SAPPERS_SETTING = [
  [1, 1],
  [1, 9],
  [5, 10],
  [4, 5],
] as const;
/** The climb's figures, top-left of each, in a file along the hull's side (the carrier and the shield bearer in the middle, last to fall). */
const SAPPERS_CLIMBING = [
  [2, 1],
  [2, 16],
  [2, 6],
  [2, 11],
] as const;
const SAPPER_TEAM = { ground: { w: 18, h: 14 }, set: 14, climb: { w: 8, h: 21 } };

/** A soldier: a 4×4 figure, outlined, rust-red with a lit helmet. */
function soldier(p: Painter, x: number, y: number): void {
  p.rect(x, y, 4, 4, PAL.outline);
  p.rect(x + 1, y + 1, 2, 2, PAL.enemy);
  p.px(x + 1, y + 1, PAL.enemyHi);
}

/** The shield: a pale plate `h` tall at (x, y), outlined, 3 wide. */
function shieldPlate(p: Painter, x: number, y: number, h: number): void {
  p.rect(x, y, 3, h, PAL.outline);
  p.rect(x + 1, y + 1, 1, h - 2, PAL.tankHi);
}

/** The charge: a case `w` wide and 6 tall at (x, y), warning yellow with a black band, its lamp at the top. */
function chargeCase(p: Painter, x: number, y: number, w: number, lamp: string): void {
  p.rect(x, y, w, 6, PAL.outline);
  p.rect(x + 1, y + 1, w - 2, 4, PAL.warn);
  p.rect(x + 1, y + 3, w - 2, 1, PAL.outline);
  p.px(x + 1, y + 1, lamp);
}

/** The charge alone, on the ground or set on a deck: a 5×5 case, striped, its lamp (`lamp`) in the top stripe; `dead`, burnt dark. */
function chargeAlone(p: Painter, lamp: string, dead = false): void {
  p.rect(0, 0, 5, 5, PAL.outline);
  p.rect(1, 1, 3, 1, dead ? PAL.ash : PAL.warn);
  p.rect(1, 3, 3, 1, dead ? PAL.ash : PAL.warn);
  p.px(2, 1, lamp);
}

function makeSappers(scene: Phaser.Scene): void {
  const { w: gw, h: gh } = SAPPER_TEAM.ground;
  const n = SAPPER_TEAM.set;
  for (let count = 1; count <= SAPPERS.length; count++) {
    const standing = SAPPERS.slice(SAPPERS.length - count);
    // The shield bearer is the last but one to fall.
    const bearer = count >= 2;
    const team = (p: Painter) => {
      for (const [x, y] of standing) soldier(p, x, y);
      if (bearer) shieldPlate(p, SAPPERS[2][0] + 4, 1, gh - 2);
    };
    canvasTexture(scene, `sap_${count}`, gw, gh, (p) => {
      // The case on the carrier's back, behind him.
      chargeCase(p, SAPPERS[3][0] - 4, 4, 4, PAL.lampOff);
      team(p);
    });
    canvasTexture(scene, `sapx_${count}`, gw, gh, team);
    canvasTexture(scene, `sap_set_${count}`, n, n, (p) => {
      // Down in front of them against the component, armed.
      chargeCase(p, 9, 4, 4, PAL.lamp);
      for (const [x, y] of SAPPERS_SETTING.slice(SAPPERS_SETTING.length - count)) soldier(p, x, y);
      if (bearer) shieldPlate(p, 9, 10, 4);
    });
    const climbers = SAPPERS_CLIMBING.slice(SAPPERS_CLIMBING.length - count);
    for (const frame of ['a', 'b'] as const) {
      const { w, h } = SAPPER_TEAM.climb;
      canvasTexture(scene, `sap_climb_${count}_${frame}`, w, h, (p) => {
        climbers.forEach(([x0, y], i) => {
          // Every other one a pixel further up, the other frame the other way: they scramble.
          const x = x0 + ((i % 2 === 0) === (frame === 'a') ? 1 : 0);
          p.rect(x + 4, y + 1, w - x - 4, 1, PAL.sandHi);
          soldier(p, x, y);
          if (i === climbers.length - 1) {
            // The carrier's case on his back.
            p.rect(x - 2, y, 2, 4, PAL.outline);
            p.rect(x - 1, y + 1, 1, 2, PAL.warn);
          } else if (i === climbers.length - 2) {
            // The bearer's shield slung on his.
            p.rect(x - 2, y - 1, 2, 6, PAL.outline);
            p.rect(x - 1, y, 1, 4, PAL.tankHi);
          }
        });
      });
    }
  }
  canvasTexture(scene, 'sap_charge', 5, 5, (p) => chargeAlone(p, PAL.lampOff));
  canvasTexture(scene, 'sap_charge_lit', 5, 5, (p) => {
    chargeAlone(p, PAL.lampHot);
    p.px(2, 0, PAL.lamp);
  });
  canvasTexture(scene, 'sap_charge_dead', 5, 5, (p) => chargeAlone(p, PAL.hole, true));
}

/**
 * Jump troops (SPEC §7.7): one soldier in powered armor a sprite, plainly bigger and heavier than a
 * squad's 4×4 figures: broad rust-red armor, a steel helmet with a lit red visor, a jet pack on his
 * back with two nozzles, a pale rocket tube along his right shoulder. Drawn facing +x, the body's
 * middle at `JUMP_TROOPER.cx`, with room behind the pack for the jets' flames: `jt_ground` (jets
 * off), `jt_air_a`/`_b` (flaring, two frames a flicker). His shadow is `jt_ground` filled dark.
 * How they're used: render/views/jumpView.ts.
 */
export const JUMP_TROOPER = { w: 16, h: 9, cx: 9 };

function makeJumpTroops(scene: Phaser.Scene): void {
  const { w, h } = JUMP_TROOPER;
  const suit = (p: Painter) => {
    // The jet pack: steel, outlined, its two nozzles at the back.
    p.rect(3, 1, 4, 7, PAL.outline);
    p.rect(4, 2, 2, 5, PAL.steelMid);
    p.px(4, 2, PAL.steelHi);
    // The armor: broad shoulders, lit from the upper left.
    p.rect(6, 0, 6, 9, PAL.outline);
    p.rect(7, 1, 4, 7, PAL.enemy);
    p.rect(7, 1, 4, 1, PAL.enemyHi);
    p.rect(7, 1, 1, 6, PAL.enemyHi);
    p.rect(8, 7, 3, 1, PAL.enemyDark);
    // The helmet, and its visor lit at the front.
    p.rect(8, 3, 2, 3, PAL.steelMid);
    p.px(8, 3, PAL.steelHi);
    p.rect(10, 3, 1, 3, PAL.lamp);
    p.px(10, 4, PAL.lampHot);
    // The rocket tube along the right shoulder, its mouth dark.
    p.rect(10, 6, 6, 3, PAL.outline);
    p.rect(11, 7, 4, 1, PAL.tankHi);
  };
  canvasTexture(scene, 'jt_ground', w, h, suit);
  for (const frame of ['a', 'b'] as const) {
    canvasTexture(scene, `jt_air_${frame}`, w, h, (p) => {
      // A flame out of each nozzle, white-hot at the nozzle, longer and shorter by turns.
      for (const y of [2, 5]) {
        p.rect(2, y, 1, 2, PAL.amberHot);
        p.rect(1, y, 1, 2, PAL.amber);
        if (frame === 'a') p.px(0, y + (y === 2 ? 1 : 0), PAL.ember);
        else p.px(1, y + (y === 2 ? 0 : 1), PAL.amberHot);
      }
      suit(p);
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Fortress guns (Breach), the convoy (Chase), and hovercraft. Drawn facing +x like the rest.

export const EMP = { body: 22, turret: { w: 22, h: 9 }, pivotX: 7 };
export const TOWER = { body: 18, turret: { w: 15, h: 9 }, pivotX: 5 };
/**
 * The heavy laser tower (SPEC §7.11): an eight-sided concrete base, a lattice pylon standing `lift`
 * px up the screen from it to the emitter head, and the pylon's and head's long shadow thrown down
 * and to the right on the ground (`shadow`: its far end from the base, as the game's other shadows
 * fall), so it reads as standing far above everything round it. The head's tip is the weapon's muzzle.
 */
export const LASER_TOWER = { body: 22, turret: { w: 24, h: 11 }, pivotX: 7, lift: 26, column: { w: 10, top: 6 }, shadow: { x: 22, y: 32 } };
/** Its emitter's lens and its laser's magenta, and the hot core (`render/views/laserLanes.ts`). */
export const LASER_LIGHT = '#ff4fd8';
export const LASER_HOT = '#ffe0f6';
/** The harmless targeting laser's own red, and its pulses' and strike mark's hot red, so it can't be taken for the beam. */
export const SIGHT_LIGHT = '#ff3434';
export const SIGHT_HOT = '#ffb4a8';
export const BUNKER = { body: 22, turret: { w: 11, h: 9 }, pivotX: 4 };
export const PIT = { body: 22 };
export const HAUL = { body: { w: 24, h: 14 } };
/** Armored train vehicles (SPEC §7.3), drawn nose to +x: sized to `TRAIN_CARS` lengths. */
export const TRAIN_ART = {
  /** `stack`: its smokestack, this far ahead of its middle. */
  engine: { w: 52, h: 22, stack: 10 },
  boxcar: { w: 38, h: 18 },
  railwayGun: { w: 68, h: 20 },
  /** Turrets on the cars, drawn barrel to +x from `pivotX`. */
  gunTurret: { w: 22, h: 10, pivotX: 6 },
  rack: { w: 14, h: 9, pivotX: 5 },
  bigGun: { w: 44, h: 12, pivotX: 9 },
  autoMount: { w: 15, h: 8, pivotX: 5 },
  howitzer: { w: 19, h: 10, pivotX: 7 },
  rocketRack: { w: 15, h: 11, pivotX: 6 },
  caboose: { w: 40, h: 20 },
  /** A shield car's arm and plate (`ENEMIES.trainShieldCar.shield`: reach 22, width 46), drawn as its turret. */
  shieldArm: { w: 29, h: 48, pivotX: 4 },
  /** An engine's flame projectors (`ENEMIES.trainEngine.turrets`). */
  flamer: { w: 10, h: 7, pivotX: 3 },
  /** A sandbagged nest for a squad on a car's roof: square, this many pixels a side. */
  nest: 14,
};
export const LAYER = { body: { w: 16, h: 11 } };
export const HOVER = { body: { w: 15, h: 11 }, turret: { w: 10, h: 5 }, pivotX: 3 };
export const POST = { body: 26 };
export const BATTERY = { body: 22, turret: { w: 20, h: 9 }, pivotX: 6 };
export const HEDGE_GUN = { body: { w: 14, h: 12 }, turret: { w: 17, h: 7 }, pivotX: 4 };
export const BOMB_TRUCK = { body: { w: 16, h: 10 } };
export const GUN_TRUCK = { body: { w: 13, h: 8 }, turret: { w: 8, h: 4 }, pivotX: 2 };
/** A convoy vehicle's point-defense mount (`pd_mount`): size and pivot. */
export const PD_MOUNT = { w: 7, h: 5, pivotX: 2 };
/** A unit's generation bars (`gen_bars_2`, `gen_bars_3`, SPEC §8.2a): how wide, and how tall with one bar and with two. */
export const GEN_BARS = { w: 6, h: { 2: 3, 3: 5 } } as const;
export const TRAPDOOR = { size: 14 };
/** `gait`: the body frames a stride cycles through, and the world units walked per frame. */
export const WALKER = { body: 20, turret: { w: 13, h: 7 }, pivotX: 4, gait: { frames: ['walker_step_a', 'walker_body', 'walker_step_b', 'walker_body'], stride: 6 } };

function makeObjectiveUnits(scene: Phaser.Scene): void {
  // Gun emplacement: a round concrete revetment with sandbags, a long gun on a heavy mount.
  const empBody = (p: Painter, dead: boolean) => {
    const n = EMP.body;
    const c = n / 2;
    p.disc(c, c, c, PAL.outline);
    p.disc(c, c, c - 1, dead ? PAL.ash : PAL.concrete, dead ? PAL.ashLight : PAL.concreteHi, dead ? PAL.hole : PAL.concreteDark);
    p.disc(c, c, c - 4, PAL.outline);
    p.disc(c, c, c - 5, dead ? PAL.hole : PAL.concreteDark);
    // Thicker berm on the face (+x).
    p.rect(n - 4, 4, 3, n - 8, dead ? PAL.ash : PAL.concreteHi);
    if (dead) {
      p.px(c - 2, c, PAL.ember);
      p.px(c + 3, c - 3, PAL.ember);
    }
  };
  canvasTexture(scene, 'emp_body', EMP.body, EMP.body, (p) => empBody(p, false));
  canvasTexture(scene, 'emp_wreck', EMP.body, EMP.body, (p) => empBody(p, true));
  canvasTexture(scene, 'emp_turret', EMP.turret.w, EMP.turret.h, (p) => {
    const tw = EMP.turret.w;
    p.rect(9, 3, tw - 10, 3, PAL.outline);
    p.rect(9, 4, tw - 11, 1, PAL.enemyDark);
    p.rect(tw - 3, 2, 3, 5, PAL.outline);
    p.rect(1, 1, 11, 7, PAL.outline);
    p.rect(2, 2, 9, 5, PAL.enemy);
    p.rect(2, 2, 9, 1, PAL.enemyHi);
    p.rect(2, 6, 9, 1, PAL.enemyDark);
  });

  // Howitzer pit: a square concrete parapet round a sunk floor, open to the sky, shells racked along
  // the back wall. Its gun is the howitzer car's (`train_howitzer_gun`).
  const pitBody = (p: Painter, dead: boolean) => {
    const n = PIT.body;
    p.rect(0, 0, n, n, PAL.outline);
    p.rect(1, 1, n - 2, n - 2, dead ? PAL.ash : PAL.concrete);
    p.rect(1, 1, n - 2, 1, dead ? PAL.ashLight : PAL.concreteHi);
    p.rect(1, n - 2, n - 2, 1, dead ? PAL.hole : PAL.concreteDark);
    p.rect(4, 4, n - 8, n - 8, PAL.outline);
    p.rect(5, 5, n - 10, n - 10, dead ? PAL.hole : PAL.dirtDark);
    if (dead) {
      p.px(8, 12, PAL.ember);
      p.px(13, 8, PAL.ember);
      return;
    }
    // Ready rounds, nose up, against the back wall.
    for (const y of [6, 9, 12, 15]) p.px(6, y, PAL.plank);
  };
  canvasTexture(scene, 'pit_body', PIT.body, PIT.body, (p) => pitBody(p, false));
  canvasTexture(scene, 'pit_wreck', PIT.body, PIT.body, (p) => pitBody(p, true));

  // Weapon tower: a square steel-and-concrete tower, twin guns on a small turret up top.
  const towerBody = (p: Painter, dead: boolean) => {
    const n = TOWER.body;
    p.rect(0, 0, n, n, PAL.outline);
    p.rect(1, 1, n - 2, n - 2, dead ? PAL.ash : PAL.concreteDark);
    p.rect(3, 3, n - 6, n - 6, dead ? PAL.hole : PAL.concrete);
    p.rect(3, 3, n - 6, 1, dead ? PAL.ashLight : PAL.concreteHi);
    // Corner legs.
    for (const [x, y] of [[1, 1], [n - 3, 1], [1, n - 3], [n - 3, n - 3]] as const) p.rect(x, y, 2, 2, dead ? PAL.hole : PAL.enemyDark);
    if (dead) p.px(n / 2, n / 2, PAL.ember);
  };
  canvasTexture(scene, 'tower_body', TOWER.body, TOWER.body, (p) => towerBody(p, false));
  canvasTexture(scene, 'tower_wreck', TOWER.body, TOWER.body, (p) => towerBody(p, true));
  canvasTexture(scene, 'tower_turret', TOWER.turret.w, TOWER.turret.h, (p) => {
    const tw = TOWER.turret.w;
    for (const y of [2, 5]) p.rect(6, y, tw - 6, 2, PAL.outline);
    p.disc(TOWER.pivotX, 4.5, 4, PAL.outline);
    p.disc(TOWER.pivotX, 4.5, 3, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
  });

  // Heavy laser tower: an eight-sided concrete base with the pylon's foot (four struts to a ring); the
  // pylon, the head, and their shadow are their own textures, drawn in screen space (`EnemyArt.tall`).
  const laserBody = (p: Painter, dead: boolean) => {
    const n = LASER_TOWER.body;
    p.rect(3, 0, n - 6, n, PAL.outline);
    p.rect(0, 3, n, n - 6, PAL.outline);
    p.rect(1, 2, n - 2, n - 4, PAL.outline);
    p.rect(4, 1, n - 8, n - 2, dead ? PAL.ash : PAL.concreteDark);
    p.rect(1, 4, n - 2, n - 8, dead ? PAL.ash : PAL.concreteDark);
    p.rect(2, 3, n - 4, n - 6, dead ? PAL.ash : PAL.concrete);
    p.rect(3, 2, n - 6, 1, dead ? PAL.ashLight : PAL.concreteHi);
    for (const [x, y] of [[4, 4], [n - 6, 4], [4, n - 6], [n - 6, n - 6]] as const) p.rect(x, y, 2, 2, dead ? PAL.hole : PAL.enemyDark);
    p.disc(n / 2, n / 2, 5, PAL.outline);
    p.disc(n / 2, n / 2, 4, dead ? PAL.hole : PAL.enemyDark, dead ? PAL.ashLight : PAL.enemy, PAL.enemyTread);
    if (dead) {
      p.px(n / 2, n / 2, PAL.ember);
      p.px(n / 2 + 3, n / 2 - 2, PAL.ember);
    }
  };
  canvasTexture(scene, 'laser_body', LASER_TOWER.body, LASER_TOWER.body, (p) => laserBody(p, false));
  canvasTexture(scene, 'laser_wreck', LASER_TOWER.body, LASER_TOWER.body, (p) => laserBody(p, true));
  // The pylon, seen from above and a little to the south: an open steel lattice mast tapering from its
  // foot (the texture's bottom) to the head (its top), the ground showing through between its two
  // legs, cross-braced, lit from the upper left.
  {
    const { w, top } = LASER_TOWER.column;
    const h = LASER_TOWER.lift;
    canvasTexture(scene, 'laser_column', w, h, (p) => {
      const edge = (y: number) => {
        const half = (top + ((w - top) * y) / (h - 1)) / 2;
        return [Math.round(w / 2 - half), Math.round(w / 2 + half) - 1] as const;
      };
      for (let y = 0; y < h; y++) {
        const [l, r] = edge(y);
        // The legs: dark outside, lit inside on the left, shaded on the right.
        p.px(l, y, PAL.outline);
        p.px(l + 1, y, PAL.enemyHi);
        p.px(r - 1, y, PAL.enemyDark);
        p.px(r, y, PAL.outline);
        // The bracing: a rung every six rows, an X between.
        const k = y % 6;
        if (k === 0) p.rect(l + 1, y, r - l - 1, 1, PAL.outline);
        else {
          const span = r - l - 3;
          const a = l + 2 + Math.round((span * (k - 1)) / 4);
          const b = r - 2 - Math.round((span * (k - 1)) / 4);
          p.px(a, y, PAL.enemyDark);
          p.px(b, y, PAL.enemyDark);
        }
      }
    });
    // The shadow: the pylon's from its foot (the texture's top left) to the head's, a blot at the end.
    const { x: sx, y: sy } = LASER_TOWER.shadow;
    canvasTexture(scene, 'laser_shadow', sx + 10, sy + 10, (p) => {
      for (let i = 0; i <= sy; i++) {
        const k = i / sy;
        const half = 3 - k * 1.2;
        p.rect(Math.round(3 + sx * k - half), 3 + i, Math.round(half * 2), 1, PAL.outline);
      }
      p.disc(3 + sx, 3 + sy, 4.5, PAL.outline);
      p.rect(sx - 4, sy + 2, 13, 3, PAL.outline);
    });
  }
  canvasTexture(scene, 'laser_turret', LASER_TOWER.turret.w, LASER_TOWER.turret.h, (p) => {
    const { w: tw, h: th } = LASER_TOWER.turret;
    const c = LASER_TOWER.pivotX;
    const m = Math.floor(th / 2);
    // The emitter: a heavy housing out to a flared lens cap, three coils round it glowing magenta.
    p.rect(c, 2, tw - c - 3, th - 4, PAL.outline);
    p.rect(c, 3, tw - c - 4, th - 6, PAL.enemyDark);
    p.rect(c, 3, tw - c - 4, 1, PAL.enemyHi);
    for (const x of [c + 4, c + 7, c + 10]) {
      p.rect(x, 1, 2, th - 2, PAL.outline);
      p.rect(x, 2, 1, th - 4, PAL.enemyHi);
      p.px(x + 1, m, LASER_LIGHT);
    }
    p.rect(tw - 4, 0, 4, th, PAL.outline);
    p.rect(tw - 3, 1, 2, th - 2, PAL.enemy);
    p.rect(tw - 2, 3, 2, th - 6, LASER_LIGHT);
    p.px(tw - 1, m, LASER_HOT);
    // The head: an armored drum the emitter is mounted in.
    p.disc(c, m, 5.5, PAL.outline);
    p.disc(c, m, 4.5, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
    p.rect(c - 1, m - 1, 3, 3, PAL.outline);
    p.px(c, m, LASER_LIGHT);
  });

  // Rocket bunker: a low, thick concrete pillbox, a launcher box in a slit.
  const bunkerBody = (p: Painter, dead: boolean) => {
    const n = BUNKER.body;
    p.rect(1, 2, n - 2, n - 4, PAL.outline);
    p.rect(2, 3, n - 4, n - 6, dead ? PAL.ash : PAL.concrete);
    p.rect(2, 3, n - 4, 1, dead ? PAL.ashLight : PAL.concreteHi);
    p.rect(2, n - 4, n - 4, 1, dead ? PAL.hole : PAL.concreteDark);
    p.rect(n - 4, 6, 2, n - 12, PAL.hole); // firing slit
    if (dead) {
      p.px(7, 8, PAL.ember);
      p.px(13, 12, PAL.ember);
    }
  };
  canvasTexture(scene, 'bunker_body', BUNKER.body, BUNKER.body, (p) => bunkerBody(p, false));
  canvasTexture(scene, 'bunker_wreck', BUNKER.body, BUNKER.body, (p) => bunkerBody(p, true));
  canvasTexture(scene, 'bunker_turret', BUNKER.turret.w, BUNKER.turret.h, (p) => {
    const tw = BUNKER.turret.w;
    const th = BUNKER.turret.h;
    p.rect(0, 1, tw, th - 2, PAL.outline);
    p.rect(1, 2, tw - 2, th - 4, PAL.enemy);
    p.rect(1, 2, tw - 2, 1, PAL.enemyHi);
    for (const y of [2, 5]) {
      p.rect(tw - 3, y, 2, 2, PAL.hole);
      p.px(tw - 3, y, PAL.amberHot);
    }
  });

  // Armored hauler: a long tracked carrier with a boxed cargo bed and a hazard-striped tail.
  const haulBody = (p: Painter, dead: boolean) => {
    const { w, h } = HAUL.body;
    const main = dead ? PAL.ash : PAL.enemy;
    const dark = dead ? PAL.hole : PAL.enemyDark;
    p.rect(0, 0, w, 3, PAL.outline);
    p.rect(0, h - 3, w, 3, PAL.outline);
    p.rect(1, 1, w - 2, 1, dead ? PAL.hole : PAL.enemyTread);
    p.rect(1, h - 2, w - 2, 1, dead ? PAL.hole : PAL.enemyTread);
    for (let x = 1; x < w - 1; x += 2) {
      p.px(x, 1, dead ? PAL.ash : PAL.treadLink);
      p.px(x, h - 2, dead ? PAL.ash : PAL.treadLink);
    }
    p.rect(1, 3, w - 2, h - 6, PAL.outline);
    p.rect(2, 3, w - 9, h - 6, dead ? PAL.ash : PAL.concreteDark); // cargo box
    p.rect(3, 4, w - 11, h - 8, dead ? PAL.hole : PAL.concrete);
    for (let x = 4; x < w - 9; x += 4) p.rect(x, 4, 1, h - 8, dead ? PAL.ash : PAL.concreteDark);
    p.rect(w - 7, 3, 6, h - 6, main); // armored cab
    p.rect(w - 7, 3, 6, 1, dead ? PAL.ashLight : PAL.enemyHi);
    p.rect(w - 2, 5, 1, h - 10, dead ? PAL.hole : PAL.steelGlint);
    for (let y = 3; y < h - 3; y += 2) p.px(1, y, dead ? PAL.ash : PAL.amber);
    p.rect(w - 8, 3, 1, h - 6, dark);
    if (dead) {
      p.px(8, 6, PAL.ember);
      p.px(14, 8, PAL.ember);
    }
  };
  // Armored train (SPEC §7.3). Every vehicle: bogies showing under the ends, buffers and a coupling
  // at each end, a riveted armored body. `dead` is its burnt-out wreck, lying where it left the rails.
  const railBody = (p: Painter, w: number, h: number, dead: boolean) => {
    const main = dead ? PAL.ash : PAL.enemyDark;
    for (const x of [4, w - 10]) {
      p.rect(x, 1, 6, h - 2, PAL.outline);
      p.rect(x + 1, 2, 4, h - 4, dead ? PAL.hole : PAL.enemyTread);
    }
    p.rect(1, 3, w - 2, h - 6, PAL.outline);
    p.rect(2, 4, w - 4, h - 8, main);
    p.rect(0, Math.floor(h / 2) - 1, 1, 2, PAL.steelDark);
    p.rect(w - 1, Math.floor(h / 2) - 1, 1, 2, PAL.steelDark);
    for (const y of [5, h - 6]) {
      p.px(0, y, PAL.steelDark);
      p.px(w - 1, y, PAL.steelDark);
    }
  };
  // The engine: nothing like the cars behind it. Black iron where they're red plate, bigger and
  // wider, a long frame of coupled drive wheels down each side, a boiler with brass bands and a
  // glowing stack, a red cab at the back, and a hazard-striped wedge of a plow with a headlamp.
  const engine = (p: Painter, dead: boolean) => {
    const { w, h } = TRAIN_ART.engine;
    const c = h / 2;
    const stack = w / 2 + TRAIN_ART.engine.stack;
    const iron = dead ? PAL.ash : PAL.enemyTread;
    const plate = dead ? PAL.ashLight : PAL.enemyDark;
    const red = dead ? PAL.ash : PAL.enemy;
    const hi = dead ? PAL.ashLight : PAL.enemyHi;
    const brass = dead ? PAL.hole : PAL.amber;
    // Running gear.
    p.rect(5, 0, w - 18, h, PAL.outline);
    p.rect(6, 1, w - 20, h - 2, dead ? PAL.hole : PAL.enemyTread);
    for (let x = 8; x < w - 16; x += 5) {
      for (const y of [1, h - 3]) p.rect(x, y, 3, 2, dead ? PAL.ash : PAL.steelMid);
    }
    // The hull, and the plow tapering to a point ahead of it.
    p.rect(1, 3, w - 11, h - 6, PAL.outline);
    p.rect(2, 4, w - 13, h - 8, plate);
    const wedge = 10;
    for (let i = 0; i < wedge; i++) {
      const x = w - wedge + i;
      const half = Math.max(1, c - 3 - Math.floor((i * (c - 3)) / wedge));
      p.rect(x, c - half, 1, half * 2, PAL.outline);
      if (half > 1) p.rect(x, c - half + 1, 1, half * 2 - 2, i % 4 < 2 ? (dead ? PAL.ash : PAL.warn) : dead ? PAL.hole : PAL.enemyTread);
    }
    if (!dead) p.rect(w - 2, c - 1, 2, 2, PAL.amberHot);
    // Boiler: a dark cylinder down the middle, lit along its top, brass bands round it.
    p.rect(13, 5, w - 24, h - 10, PAL.outline);
    p.rect(13, 6, w - 24, h - 12, iron);
    p.rect(13, c - 2, w - 24, 2, dead ? PAL.ashLight : PAL.concreteDark);
    for (let x = 17; x < w - 13; x += 7) p.rect(x, 6, 1, h - 12, brass);
    // Stack at the front (the fire showing down it), a brass dome, a red sand dome.
    p.disc(stack, c, 4, PAL.outline);
    p.disc(stack, c, 3, iron, dead ? PAL.ash : PAL.concreteDark);
    p.rect(stack - 1, c - 1, 2, 2, dead ? PAL.hole : PAL.ember);
    if (!dead) p.px(stack - 1, c - 1, PAL.amberHot);
    p.disc(stack - 10, c, 2.6, PAL.outline);
    p.disc(stack - 10, c, 1.7, brass, dead ? PAL.hole : PAL.amberHot);
    p.disc(stack - 17, c, 2.6, PAL.outline);
    p.disc(stack - 17, c, 1.7, red, hi);
    // Cab: a red roof with a hatch, lookout slits at its front corners.
    p.rect(2, 4, 11, h - 8, red);
    p.rect(2, 4, 11, 1, hi);
    p.rect(2, h - 5, 11, 1, plate);
    p.rect(5, c - 2, 5, 4, PAL.outline);
    p.rect(6, c - 1, 3, 2, plate);
    for (const y of [6, h - 9]) p.rect(12, y, 1, 3, dead ? PAL.hole : PAL.steelGlint);
    // Buffers and coupling at the back.
    p.rect(0, c - 1, 1, 2, PAL.steelDark);
    for (const y of [5, h - 6]) p.px(0, y, PAL.steelDark);
    if (dead) for (const [x, y] of [[8, 7], [22, 12], [31, 7]] as const) p.rect(x, y, 3, 2, PAL.hole);
  };
  const boxcar = (p: Painter, dead: boolean) => {
    const { w, h } = TRAIN_ART.boxcar;
    railBody(p, w, h, dead);
    // An armored box: plates with seams, a sliding door amidships.
    p.rect(3, 5, w - 6, h - 10, dead ? PAL.ashLight : PAL.concreteDark);
    p.rect(3, 5, w - 6, 1, dead ? PAL.ash : PAL.concrete);
    for (let x = 7; x < w - 4; x += 6) p.rect(x, 5, 1, h - 10, dead ? PAL.hole : PAL.steelDark);
    p.rect(Math.floor(w / 2) - 3, 4, 6, 1, dead ? PAL.hole : PAL.enemy);
    p.rect(Math.floor(w / 2) - 3, h - 5, 6, 1, dead ? PAL.hole : PAL.enemy);
    if (dead) for (const [x, y] of [[9, 7], [21, 10], [29, 6]] as const) p.rect(x, y, 3, 2, PAL.hole);
  };
  // The armed cars (SPEC §T6) share the boxcar's size and running gear.
  const car = (p: Painter, dead: boolean, deck: (w: number, h: number) => void) => {
    const { w, h } = TRAIN_ART.boxcar;
    railBody(p, w, h, dead);
    deck(w, h);
    if (dead) for (const [x, y] of [[8, 8], [22, 10], [30, 6]] as const) p.rect(x, y, 3, 2, PAL.hole);
  };
  // Gun car: a flatcar with a sandbagged ring for its turret.
  const gunCar = (p: Painter, dead: boolean) =>
    car(p, dead, (w, h) => {
      p.rect(3, 5, w - 6, h - 10, dead ? PAL.ash : PAL.enemy);
      p.disc(w / 2, h / 2, 5.5, PAL.outline);
      p.disc(w / 2, h / 2, 4.5, dead ? PAL.hole : PAL.concreteDark, dead ? PAL.ash : PAL.concrete);
    });
  // Twin gun car: two turret rings, fore and aft.
  const twinGunCar = (p: Painter, dead: boolean) =>
    car(p, dead, (w, h) => {
      p.rect(3, 5, w - 6, h - 10, dead ? PAL.ash : PAL.enemy);
      p.rect(3, 5, w - 6, 1, dead ? PAL.ash : PAL.enemyHi);
      for (const x of [w / 2 - 9, w / 2 + 9]) {
        p.disc(x, h / 2, 5.5, PAL.outline);
        p.disc(x, h / 2, 4.5, dead ? PAL.hole : PAL.concreteDark, dead ? PAL.ash : PAL.concrete);
      }
    });
  // Autocannon car: a low armored tub with an ammunition locker at each end.
  const autocannonCar = (p: Painter, dead: boolean) =>
    car(p, dead, (w, h) => {
      p.rect(3, 5, w - 6, h - 10, dead ? PAL.ash : PAL.enemyDark);
      for (const x of [4, w - 9]) {
        p.rect(x, 6, 5, h - 12, PAL.outline);
        p.rect(x + 1, 7, 3, h - 14, dead ? PAL.hole : PAL.steelMid);
      }
      p.disc(w / 2, h / 2, 5, PAL.outline);
      p.disc(w / 2, h / 2, 4, dead ? PAL.hole : PAL.steelDark, dead ? PAL.ash : PAL.steelMid);
    });
  // Howitzer car: a wide turntable in a well, shells racked along one side.
  const howitzerCar = (p: Painter, dead: boolean) =>
    car(p, dead, (w, h) => {
      p.rect(3, 5, w - 6, h - 10, dead ? PAL.ash : PAL.enemy);
      p.disc(w / 2, h / 2, 6, PAL.outline);
      p.disc(w / 2, h / 2, 5, dead ? PAL.hole : PAL.enemyDark, dead ? PAL.ash : PAL.enemyTread);
      for (let x = 5; x < w - 5; x += 3) p.px(x, 6, dead ? PAL.hole : PAL.amber);
    });
  // Rocket car: a blast-scorched deck under a rack on a pivot.
  const rocketCar = (p: Painter, dead: boolean) =>
    car(p, dead, (w, h) => {
      p.rect(3, 5, w - 6, h - 10, dead ? PAL.ash : PAL.concreteDark);
      p.rect(3, 6, 8, h - 12, dead ? PAL.hole : PAL.ash);
      p.disc(w / 2, h / 2, 4, PAL.outline);
      p.disc(w / 2, h / 2, 3, dead ? PAL.hole : PAL.enemy, dead ? PAL.ash : PAL.enemyHi);
      for (const y of [6, h - 7]) p.rect(w - 12, y, 8, 1, dead ? PAL.hole : PAL.warn);
    });
  // Missile car: a launcher bed with spare tubes racked fore and aft.
  const missileCar = (p: Painter, dead: boolean) =>
    car(p, dead, (w, h) => {
      p.rect(3, 5, w - 6, h - 10, dead ? PAL.ash : PAL.enemyDark);
      for (const x of [5, w - 10]) {
        p.rect(x, 6, 5, h - 12, PAL.outline);
        for (let y = 7; y < h - 7; y += 2) p.rect(x + 1, y, 3, 1, dead ? PAL.hole : PAL.steelMid);
      }
      p.disc(w / 2, h / 2, 5, PAL.outline);
      p.disc(w / 2, h / 2, 4, dead ? PAL.hole : PAL.enemy, dead ? PAL.ash : PAL.enemyHi);
    });
  // Troop car: a high armored box with firing slits down both sides.
  const troopCar = (p: Painter, dead: boolean) =>
    car(p, dead, (w, h) => {
      p.rect(3, 5, w - 6, h - 10, dead ? PAL.ashLight : PAL.enemy);
      p.rect(3, 5, w - 6, 1, dead ? PAL.ash : PAL.enemyHi);
      for (let x = 6; x < w - 5; x += 4) {
        p.rect(x, 6, 2, 1, PAL.hole);
        p.rect(x, h - 7, 2, 1, PAL.hole);
      }
      p.rect(Math.floor(w / 2) - 1, 7, 2, h - 14, dead ? PAL.hole : PAL.enemyDark);
    });
  // Mine flinger: an open hopper of mines and a throwing arm on a pivot.
  const mineCar = (p: Painter, dead: boolean) =>
    car(p, dead, (w, h) => {
      p.rect(3, 5, 18, h - 10, PAL.outline);
      p.rect(4, 6, 16, h - 12, dead ? PAL.hole : PAL.enemyDark);
      for (const [x, y] of [[5, 7], [9, 6], [13, 7], [17, 6], [7, 10], [11, 9], [15, 10]] as const) p.rect(x, y, 2, 2, dead ? PAL.ash : PAL.mineBody);
      p.rect(23, Math.floor(h / 2) - 1, w - 27, 2, PAL.outline);
      p.rect(24, Math.floor(h / 2) - 1, w - 29, 1, dead ? PAL.ash : PAL.steelMid);
      p.disc(24, h / 2, 3, PAL.outline);
      p.disc(24, h / 2, 2, dead ? PAL.ash : PAL.enemy, dead ? PAL.ash : PAL.enemyHi);
      p.rect(w - 6, Math.floor(h / 2) - 2, 3, 4, dead ? PAL.hole : PAL.mineBody);
    });
  // Ammo car: a thin-skinned box striped in warning colors.
  const ammoCar = (p: Painter, dead: boolean) =>
    car(p, dead, (w, h) => {
      p.rect(3, 5, w - 6, h - 10, dead ? PAL.ash : PAL.concreteDark);
      if (!dead) for (let x = 4; x < w - 4; x += 4) p.rect(x, 5, 2, h - 10, PAL.warn);
      p.rect(Math.floor(w / 2) - 3, Math.floor(h / 2) - 2, 6, 4, PAL.outline);
      p.rect(Math.floor(w / 2) - 2, Math.floor(h / 2) - 1, 4, 2, dead ? PAL.hole : PAL.bad);
    });
  // Shield car: a flatcar with a loader's slewing ring amidships and a counterweight at one end.
  const shieldCar = (p: Painter, dead: boolean) =>
    car(p, dead, (w, h) => {
      p.rect(3, 5, w - 6, h - 10, dead ? PAL.ash : PAL.concreteDark);
      p.rect(4, 6, 8, h - 12, PAL.outline);
      p.rect(5, 7, 6, h - 14, dead ? PAL.hole : PAL.enemyDark);
      p.disc(w / 2, h / 2, 5.5, PAL.outline);
      p.disc(w / 2, h / 2, 4.5, dead ? PAL.hole : PAL.warn, dead ? PAL.ash : PAL.amber);
      p.disc(w / 2, h / 2, 2, PAL.outline);
    });
  // Ambush car, its mask off: the roof and sides gone from a gun deck, their torn edges left at the
  // corners, a turret ring amidships and a mount ring at each end. (Masked, it's drawn as a boxcar.)
  const ambushCar = (p: Painter, dead: boolean) =>
    car(p, dead, (w, h) => {
      p.rect(3, 5, w - 6, h - 10, dead ? PAL.ash : PAL.steelDark);
      p.rect(3, 5, w - 6, 1, dead ? PAL.ash : PAL.steelMid);
      for (const [x, y] of [[3, 4], [w - 7, 4], [3, h - 5], [w - 7, h - 5]] as const) p.rect(x, y, 4, 1, dead ? PAL.hole : PAL.concreteDark);
      for (let x = 9; x < w - 8; x += 5) for (const y of [4, h - 5]) p.px(x, y, dead ? PAL.hole : PAL.warn);
      p.disc(w / 2, h / 2, 5.5, PAL.outline);
      p.disc(w / 2, h / 2, 4.5, dead ? PAL.hole : PAL.concreteDark, dead ? PAL.ash : PAL.concrete);
      for (const x of [w / 2 - 12, w / 2 + 12]) {
        p.disc(x, h / 2, 4, PAL.outline);
        p.disc(x, h / 2, 3, dead ? PAL.hole : PAL.enemyDark);
      }
    });
  // An attack train's armored caboose: steel plate where the cars are red, banded, three mounts
  // down its spine, tail lamps at the back.
  const caboose = (p: Painter, dead: boolean) => {
    const { w, h } = TRAIN_ART.caboose;
    railBody(p, w, h, dead);
    p.rect(2, 4, w - 4, h - 8, dead ? PAL.ash : PAL.steelDark);
    p.rect(2, 4, w - 4, 1, dead ? PAL.ashLight : PAL.steelMid);
    for (const [x, y] of [[2, 4], [w - 3, 4], [2, h - 5], [w - 3, h - 5]] as const) p.px(x, y, PAL.outline);
    for (let x = 7; x < w - 4; x += 6) p.rect(x, 4, 1, h - 8, dead ? PAL.hole : PAL.outline);
    p.rect(3, h / 2 - 1, w - 6, 2, dead ? PAL.hole : PAL.enemy);
    for (const x of [w / 2 - 12, w / 2, w / 2 + 12]) {
      p.disc(x, h / 2, 4.5, PAL.outline);
      p.disc(x, h / 2, 3.5, dead ? PAL.hole : PAL.enemyDark);
    }
    if (!dead) for (const y of [5, h - 6]) p.px(1, y, PAL.bad);
    if (dead) for (const [x, y] of [[8, 7], [23, 11], [31, 6]] as const) p.rect(x, y, 3, 2, PAL.hole);
  };
  // Railway gun: a long double-bogie car, a casemate amidships where the barrel turns.
  const railwayGun = (p: Painter, dead: boolean) => {
    const { w, h } = TRAIN_ART.railwayGun;
    for (const x of [3, 11, w - 17, w - 9]) {
      p.rect(x, 1, 6, h - 2, PAL.outline);
      p.rect(x + 1, 2, 4, h - 4, dead ? PAL.hole : PAL.enemyTread);
    }
    p.rect(1, 3, w - 2, h - 6, PAL.outline);
    p.rect(2, 4, w - 4, h - 8, dead ? PAL.ash : PAL.enemyDark);
    p.rect(0, Math.floor(h / 2) - 1, 1, 2, PAL.steelDark);
    p.rect(w - 1, Math.floor(h / 2) - 1, 1, 2, PAL.steelDark);
    p.rect(6, 6, w - 12, h - 12, dead ? PAL.ashLight : PAL.enemy);
    p.rect(6, 6, w - 12, 1, dead ? PAL.ash : PAL.enemyHi);
    p.disc(w / 2, h / 2, 7, PAL.outline);
    p.disc(w / 2, h / 2, 6, dead ? PAL.hole : PAL.concreteDark, dead ? PAL.ash : PAL.concrete);
    for (const x of [8, w - 11]) p.rect(x, 8, 3, h - 16, dead ? PAL.hole : PAL.amber);
    if (dead) for (const [x, y] of [[14, 8], [44, 11], [53, 7]] as const) p.rect(x, y, 3, 2, PAL.hole);
  };
  const cars: [string, number, number, (p: Painter, dead: boolean) => void][] = [
    ['train_engine', TRAIN_ART.engine.w, TRAIN_ART.engine.h, engine],
    ['train_boxcar', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, boxcar],
    ['train_gun', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, gunCar],
    ['train_twin', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, twinGunCar],
    ['train_auto', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, autocannonCar],
    ['train_howitzer', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, howitzerCar],
    ['train_rockets', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, rocketCar],
    ['train_missile', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, missileCar],
    ['train_troop', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, troopCar],
    ['train_mines', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, mineCar],
    ['train_ammo', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, ammoCar],
    ['train_shield', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, shieldCar],
    ['train_ambush', TRAIN_ART.boxcar.w, TRAIN_ART.boxcar.h, ambushCar],
    ['train_caboose', TRAIN_ART.caboose.w, TRAIN_ART.caboose.h, caboose],
    ['train_railgun', TRAIN_ART.railwayGun.w, TRAIN_ART.railwayGun.h, railwayGun],
  ];
  for (const dead of [false, true]) {
    for (const [key, w, h, draw] of cars) canvasTexture(scene, dead ? `${key}_hulk` : key, w, h, (p) => draw(p, dead));
  }
  // Their turrets.
  canvasTexture(scene, 'train_gun_turret', TRAIN_ART.gunTurret.w, TRAIN_ART.gunTurret.h, (p) => {
    const { w: tw, h: th, pivotX } = TRAIN_ART.gunTurret;
    p.rect(pivotX, Math.floor(th / 2) - 1, tw - pivotX, 3, PAL.outline);
    p.rect(pivotX, Math.floor(th / 2), tw - pivotX - 1, 1, PAL.steelMid);
    p.rect(tw - 3, Math.floor(th / 2) - 2, 3, 5, PAL.outline);
    p.rect(0, 1, 12, th - 2, PAL.outline);
    p.rect(1, 2, 10, th - 4, PAL.enemy);
    p.rect(1, 2, 10, 1, PAL.enemyHi);
    p.rect(1, th - 3, 10, 1, PAL.enemyDark);
  });
  canvasTexture(scene, 'train_rack', TRAIN_ART.rack.w, TRAIN_ART.rack.h, (p) => {
    const { w: tw, h: th } = TRAIN_ART.rack;
    // Two tubes on a turntable, open end forward.
    p.rect(0, 0, tw, th, PAL.outline);
    p.rect(1, 1, tw - 2, th - 2, PAL.enemy);
    p.rect(1, 1, tw - 2, 1, PAL.enemyHi);
    p.rect(1, th - 2, tw - 2, 1, PAL.enemyDark);
    for (const y of [1, th - 3]) {
      p.rect(tw - 3, y, 2, 2, PAL.hole);
      p.px(tw - 3, y, PAL.amberHot);
    }
  });
  canvasTexture(scene, 'train_biggun', TRAIN_ART.bigGun.w, TRAIN_ART.bigGun.h, (p) => {
    const { w: tw, h: th, pivotX } = TRAIN_ART.bigGun;
    // A very long barrel with a muzzle brake, out of a heavy breech.
    p.rect(pivotX, Math.floor(th / 2) - 2, tw - pivotX - 3, 4, PAL.outline);
    p.rect(pivotX, Math.floor(th / 2) - 1, tw - pivotX - 4, 2, PAL.steelMid);
    p.rect(pivotX, Math.floor(th / 2) - 1, tw - pivotX - 4, 1, PAL.steelHi);
    p.rect(tw - 4, Math.floor(th / 2) - 3, 4, 6, PAL.outline);
    p.rect(tw - 3, Math.floor(th / 2) - 2, 2, 4, PAL.steelDark);
    p.rect(0, 1, 16, th - 2, PAL.outline);
    p.rect(1, 2, 14, th - 4, PAL.enemy);
    p.rect(1, 2, 14, 1, PAL.enemyHi);
    p.rect(1, th - 3, 14, 1, PAL.enemyDark);
  });
  canvasTexture(scene, 'train_auto_mount', TRAIN_ART.autoMount.w, TRAIN_ART.autoMount.h, (p) => {
    const { w: tw, h: th, pivotX } = TRAIN_ART.autoMount;
    // Twin thin barrels out of a small shielded mount.
    for (const y of [1, th - 3]) {
      p.rect(pivotX, y, tw - pivotX, 2, PAL.outline);
      p.rect(pivotX, y, tw - pivotX - 1, 1, PAL.steelMid);
    }
    p.rect(0, 0, 9, th, PAL.outline);
    p.rect(1, 1, 7, th - 2, PAL.enemy);
    p.rect(1, 1, 7, 1, PAL.enemyHi);
    p.rect(1, th - 2, 7, 1, PAL.enemyDark);
  });
  canvasTexture(scene, 'train_howitzer_gun', TRAIN_ART.howitzer.w, TRAIN_ART.howitzer.h, (p) => {
    const { w: tw, h: th, pivotX } = TRAIN_ART.howitzer;
    // A short fat barrel behind a wide gun shield.
    p.rect(pivotX, Math.floor(th / 2) - 2, tw - pivotX, 5, PAL.outline);
    p.rect(pivotX, Math.floor(th / 2) - 1, tw - pivotX - 1, 3, PAL.steelMid);
    p.rect(pivotX, Math.floor(th / 2) - 1, tw - pivotX - 1, 1, PAL.steelHi);
    p.rect(tw - 2, Math.floor(th / 2) - 1, 1, 3, PAL.hole);
    p.rect(0, 2, 8, th - 4, PAL.outline);
    p.rect(1, 3, 6, th - 6, PAL.enemy);
    p.rect(7, 0, 3, th, PAL.outline);
    p.rect(8, 1, 1, th - 2, PAL.enemyHi);
  });
  canvasTexture(scene, 'train_rocket_rack', TRAIN_ART.rocketRack.w, TRAIN_ART.rocketRack.h, (p) => {
    const { w: tw, h: th } = TRAIN_ART.rocketRack;
    // A box of tubes, three rows deep, open ends forward.
    p.rect(0, 0, tw, th, PAL.outline);
    p.rect(1, 1, tw - 2, th - 2, PAL.enemy);
    p.rect(1, 1, tw - 2, 1, PAL.enemyHi);
    for (let y = 2; y < th - 2; y += 3) {
      p.rect(2, y, tw - 4, 2, PAL.enemyDark);
      p.rect(tw - 3, y, 2, 2, PAL.hole);
      p.px(tw - 3, y, PAL.amberHot);
    }
  });
  canvasTexture(scene, 'train_shield_arm', TRAIN_ART.shieldArm.w, TRAIN_ART.shieldArm.h, (p) => {
    const { w: tw, h: th, pivotX } = TRAIN_ART.shieldArm;
    const c = Math.floor(th / 2);
    // A striped boom out to an armor plate held square to it.
    p.rect(pivotX, c - 2, tw - pivotX - 3, 4, PAL.outline);
    p.rect(pivotX, c - 1, tw - pivotX - 4, 2, PAL.warn);
    for (let x = pivotX + 3; x < tw - 5; x += 4) p.rect(x, c - 1, 2, 2, PAL.outline);
    p.rect(tw - 4, 0, 4, th, PAL.outline);
    p.rect(tw - 3, 1, 2, th - 2, PAL.steelMid);
    p.rect(tw - 2, 1, 1, th - 2, PAL.steelHi);
    for (let y = 3; y < th - 2; y += 5) p.px(tw - 3, y, PAL.steelDark);
    p.disc(pivotX, c, 3.5, PAL.outline);
    p.disc(pivotX, c, 2.5, PAL.enemy, PAL.enemyHi);
  });
  // A sandbagged nest on a car's roof, for a squad riding there (`TrainCarDef.riders`): a ring of
  // bags, open in the middle where the squad is drawn.
  canvasTexture(scene, 'rider_nest', TRAIN_ART.nest, TRAIN_ART.nest, (p) => {
    const n = TRAIN_ART.nest;
    p.rect(0, 0, n, n, PAL.outline);
    p.rect(1, 1, n - 2, n - 2, PAL.sandDark);
    for (let i = 1; i < n - 2; i += 3) {
      for (const j of [1, n - 3]) {
        p.rect(i, j, 2, 2, PAL.sand);
        p.px(i, j, PAL.sandHi);
        p.rect(j, i, 2, 2, PAL.sand);
        p.px(j, i, PAL.sandHi);
      }
    }
    p.rect(3, 3, n - 6, n - 6, PAL.concreteDark);
  });
  canvasTexture(scene, 'train_flamer', TRAIN_ART.flamer.w, TRAIN_ART.flamer.h, (p) => {
    const { w: tw, h: th, pivotX } = TRAIN_ART.flamer;
    const c = Math.floor(th / 2);
    // A squat cupola with a fuel tank behind it and a stubby nozzle, its pilot light burning.
    p.rect(pivotX, c - 1, tw - pivotX, 3, PAL.outline);
    p.rect(pivotX, c, tw - pivotX - 1, 1, PAL.steelMid);
    p.px(tw - 1, c, PAL.torchHot);
    p.rect(0, 0, 6, th, PAL.outline);
    p.rect(1, 1, 4, th - 2, PAL.warn);
    p.rect(1, 1, 4, 1, PAL.amber);
    p.px(2, c, PAL.outline);
  });
  // A mine an EMP pulse killed (SPEC §6 EMP emitter): its lid dark and burnt out, no warning ticks.
  canvasTexture(scene, 'mine_dud', 7, 7, (p) => {
    p.disc(3.5, 3.5, 3.2, PAL.ash, PAL.mineBody, PAL.hole);
    p.px(3, 3, PAL.hole);
  });
  // A mine in a flinger's throw (SPEC §T6), before it's live.
  canvasTexture(scene, 'flung_mine', 5, 5, (p) => {
    p.disc(2.5, 2.5, 2.5, PAL.outline);
    p.disc(2.5, 2.5, 1.6, PAL.mineBody, PAL.mineHi);
    p.px(2, 2, PAL.bad);
  });
  canvasTexture(scene, 'haul_body', HAUL.body.w, HAUL.body.h, (p) => {
    haulBody(p, false);
    // The ECM set (`EnemyDef.ecm`): a radome at the back of the cargo box, a whip aerial beside it.
    const c = HAUL.body.h / 2;
    p.disc(4.5, c, 2.4, PAL.outline);
    p.disc(4.5, c, 1.6, PAL.concreteDark, PAL.steelHi);
    p.px(4, c - 1, PAL.glowDim);
    p.px(7, 4, PAL.outline);
    p.px(7, 3, PAL.steelHi);
  });
  // A point-defense laser (the spider walker's): a domed emitter, a short lens housing along +x, its lens glowing.
  canvasTexture(scene, 'pd_laser_mount', PD_MOUNT.w, PD_MOUNT.h, (p) => {
    const c = PD_MOUNT.h / 2;
    p.rect(PD_MOUNT.pivotX + 1, c - 1.5, PD_MOUNT.w - PD_MOUNT.pivotX - 2, 3, PAL.outline);
    p.rect(PD_MOUNT.pivotX + 1, c - 0.5, PD_MOUNT.w - PD_MOUNT.pivotX - 3, 1, PAL.steelMid);
    p.disc(PD_MOUNT.pivotX + 0.5, c, 2.4, PAL.outline);
    p.disc(PD_MOUNT.pivotX + 0.5, c, 1.5, PAL.steelMid, PAL.steelHi);
    p.px(PD_MOUNT.w - 2, Math.floor(c), PAL.glow);
  });
  // A convoy vehicle's point-defense gun (`EnemyDef.pointDefense`): a small ring mount, a twin barrel along +x from the pivot.
  canvasTexture(scene, 'pd_mount', PD_MOUNT.w, PD_MOUNT.h, (p) => {
    const c = PD_MOUNT.h / 2;
    p.rect(PD_MOUNT.pivotX + 1, c - 1.5, PD_MOUNT.w - PD_MOUNT.pivotX - 1, 3, PAL.outline);
    p.rect(PD_MOUNT.pivotX + 1, c - 1, PD_MOUNT.w - PD_MOUNT.pivotX - 2, 1, PAL.steelMid);
    p.rect(PD_MOUNT.pivotX + 1, c, PD_MOUNT.w - PD_MOUNT.pivotX - 2, 1, PAL.steelDark);
    p.disc(PD_MOUNT.pivotX + 0.5, c, 2.4, PAL.outline);
    p.disc(PD_MOUNT.pivotX + 0.5, c, 1.5, PAL.steelDark, PAL.steelMid);
  });
  // A unit's generation (SPEC §8.2a): one bar for Gen 2, two for Gen 3, each pale in a dark edge, drawn beside the unit and never turned.
  for (const gen of [2, 3] as const) {
    canvasTexture(scene, `gen_bars_${gen}`, GEN_BARS.w, GEN_BARS.h[gen], (p) => {
      p.rect(0, 0, GEN_BARS.w, GEN_BARS.h[gen], PAL.outline);
      for (let y = 1; y < GEN_BARS.h[gen]; y += 2) p.rect(1, y, GEN_BARS.w - 2, 1, PAL.amberHot);
    });
  }
  canvasTexture(scene, 'haul_wreck', HAUL.body.w, HAUL.body.h, (p) => haulBody(p, true));

  // Mine layer: a small tracked vehicle with a dispenser chute at the tail.
  const layerBody = (p: Painter, dead: boolean) => {
    const { w, h } = LAYER.body;
    p.rect(0, 0, w, 3, PAL.outline);
    p.rect(0, h - 3, w, 3, PAL.outline);
    p.rect(1, 1, w - 2, 1, dead ? PAL.hole : PAL.enemyTread);
    p.rect(1, h - 2, w - 2, 1, dead ? PAL.hole : PAL.enemyTread);
    p.rect(1, 3, w - 2, h - 6, PAL.outline);
    p.rect(2, 3, w - 4, h - 6, dead ? PAL.ash : PAL.enemy);
    p.rect(2, 3, w - 4, 1, dead ? PAL.ashLight : PAL.enemyHi);
    // Drum of mines and the chute out the back.
    p.disc(6, h / 2, 2.5, dead ? PAL.hole : PAL.enemyDark);
    p.px(6, Math.floor(h / 2), dead ? PAL.ash : PAL.amber);
    p.rect(0, h / 2 - 1, 2, 2, PAL.outline);
    if (dead) p.px(10, 5, PAL.ember);
  };
  canvasTexture(scene, 'layer_body', LAYER.body.w, LAYER.body.h, (p) => layerBody(p, false));
  canvasTexture(scene, 'layer_wreck', LAYER.body.w, LAYER.body.h, (p) => layerBody(p, true));

  // Hovercraft: a rounded skirt, twin fans at the stern, a small gun turret.
  const hoverBody = (p: Painter, dead: boolean) => {
    const { w, h } = HOVER.body;
    p.rect(1, 0, w - 3, h, PAL.outline);
    p.rect(0, 1, w - 1, h - 2, PAL.outline);
    p.rect(1, 1, w - 3, h - 2, dead ? PAL.hole : PAL.enemyTread); // skirt
    p.rect(3, 2, w - 6, h - 4, dead ? PAL.ash : PAL.enemy);
    p.rect(3, 2, w - 6, 1, dead ? PAL.ashLight : PAL.enemyHi);
    p.rect(w - 4, 3, 2, h - 6, dead ? PAL.ash : PAL.enemyHi); // bow
    for (const y of [2, h - 5]) {
      p.rect(1, y, 3, 3, PAL.outline);
      p.px(2, y + 1, dead ? PAL.ash : PAL.steelMid); // fans
    }
    if (dead) p.px(7, 5, PAL.ember);
  };
  canvasTexture(scene, 'hover_body', HOVER.body.w, HOVER.body.h, (p) => hoverBody(p, false));
  canvasTexture(scene, 'hover_wreck', HOVER.body.w, HOVER.body.h, (p) => hoverBody(p, true));
  // Command post (Decapitation): a big concrete blockhouse, a radar dish and two radio masts on
  // the roof, a blast door at the back. No gun: it calls the guns in.
  const postBody = (p: Painter, dead: boolean) => {
    const n = POST.body;
    p.rect(1, 1, n - 2, n - 2, PAL.outline);
    p.rect(2, 2, n - 4, n - 4, dead ? PAL.ash : PAL.concreteDark);
    p.rect(4, 4, n - 8, n - 8, dead ? PAL.hole : PAL.concrete);
    p.rect(4, 4, n - 8, 1, dead ? PAL.ashLight : PAL.concreteHi);
    p.rect(1, n / 2 - 3, 3, 6, PAL.outline); // blast door, rear (−x)
    p.rect(2, n / 2 - 2, 1, 4, dead ? PAL.hole : PAL.enemyDark);
    if (dead) {
      p.px(9, 9, PAL.ember);
      p.px(16, 14, PAL.ember);
      p.px(12, 18, PAL.ember);
      return;
    }
    // Dish toward the approach (+x), masts with red warning lights.
    p.disc(16, 10, 4, PAL.outline);
    p.disc(16, 10, 3, PAL.steelMid, PAL.steelGlint, PAL.steelDark);
    p.px(17, 10, PAL.outline);
    for (const [x, y] of [[8, 8], [9, 18]] as const) {
      p.rect(x - 1, y - 1, 3, 3, PAL.outline);
      p.px(x, y, PAL.enemyHi);
    }
    p.rect(13, 17, 6, 3, PAL.outline); // vents
    p.rect(14, 18, 4, 1, PAL.enemyDark);
  };
  canvasTexture(scene, 'post_body', POST.body, POST.body, (p) => postBody(p, false));
  canvasTexture(scene, 'post_wreck', POST.body, POST.body, (p) => postBody(p, true));
  // Field battery: an earth berm around the gun pit, thick toward the approach (+x) and open at
  // the back, with ammunition stacked behind; one big howitzer stands for the battery's guns.
  const batteryBody = (p: Painter, dead: boolean) => {
    const n = BATTERY.body;
    const c = n / 2;
    p.disc(c, c, c, PAL.outline);
    p.disc(c, c, c - 1, dead ? PAL.ash : PAL.dirt, dead ? PAL.ashLight : PAL.rubble, dead ? PAL.hole : PAL.dirtDark);
    p.disc(c - 1, c, c - 5, PAL.outline);
    p.disc(c - 1, c, c - 6, dead ? PAL.hole : PAL.dirtDark);
    // The open back: a gap in the berm, crates either side of it.
    p.rect(0, c - 3, 5, 6, dead ? PAL.hole : PAL.dirtDark);
    if (dead) {
      p.px(c - 3, c + 1, PAL.ember);
      p.px(c + 2, c - 3, PAL.ember);
      return;
    }
    for (const y of [c - 6, c + 4] as const) {
      p.rect(2, y, 4, 3, PAL.outline);
      p.rect(3, y + 1, 2, 1, PAL.plank);
    }
    p.rect(n - 4, 5, 2, n - 10, PAL.rubble); // the berm's crest toward the approach
  };
  canvasTexture(scene, 'battery_body', BATTERY.body, BATTERY.body, (p) => batteryBody(p, false));
  canvasTexture(scene, 'battery_wreck', BATTERY.body, BATTERY.body, (p) => batteryBody(p, true));
  canvasTexture(scene, 'battery_turret', BATTERY.turret.w, BATTERY.turret.h, (p) => {
    const tw = BATTERY.turret.w;
    // Split trail behind the pivot, a gun shield, a thick barrel with a muzzle brake.
    p.rect(0, 1, 6, 2, PAL.outline);
    p.rect(0, 6, 6, 2, PAL.outline);
    p.rect(8, 3, tw - 10, 3, PAL.outline);
    p.rect(8, 4, tw - 11, 1, PAL.enemyDark);
    p.rect(tw - 3, 2, 3, 5, PAL.outline);
    p.rect(3, 1, 7, 7, PAL.outline);
    p.rect(4, 2, 5, 5, PAL.enemy);
    p.rect(4, 2, 5, 1, PAL.enemyHi);
    p.rect(4, 6, 5, 1, PAL.enemyDark);
  });
  // Hedge gun (SPEC §7.4): a towed anti-tank gun, its split trail spread behind (−x) under a
  // camouflage net of cut branches, the wheels at the axle. The shield and long barrel are the turret.
  const hedgeGunBody = (p: Painter, dead: boolean) => {
    const { w, h } = HEDGE_GUN.body;
    const c = h / 2;
    // The trail legs, splayed back from the axle.
    for (const [y0, dy] of [[c - 2, -1], [c + 1, 1]] as const) {
      for (let i = 0; i < 7; i++) p.rect(w - 6 - i, y0 + Math.round((dy * i) / 2), 2, 1, PAL.outline);
    }
    // The wheels, either side of the axle.
    for (const y of [0, h - 3]) {
      p.rect(w - 6, y, 4, 3, PAL.outline);
      p.rect(w - 5, y + 1, 2, 1, dead ? PAL.ash : PAL.tread);
    }
    if (dead) {
      p.px(4, c, PAL.ember);
      p.px(w - 4, c - 1, PAL.ember);
      return;
    }
    // Netting: leafy sprigs over the trail (it's drawn where the hedge hides it anyway).
    for (const [x, y, col] of [[1, c - 3, PAL.canopy], [2, c + 2, PAL.canopyLight], [4, c - 1, PAL.canopyHi], [5, c + 3, PAL.canopy], [6, c - 4, PAL.canopyLight], [3, c, PAL.canopyShadow]] as const) {
      p.rect(x, y, 2, 2, col);
    }
  };
  canvasTexture(scene, 'hedgegun_body', HEDGE_GUN.body.w, HEDGE_GUN.body.h, (p) => hedgeGunBody(p, false));
  canvasTexture(scene, 'hedgegun_wreck', HEDGE_GUN.body.w, HEDGE_GUN.body.h, (p) => hedgeGunBody(p, true));
  canvasTexture(scene, 'hedgegun_turret', HEDGE_GUN.turret.w, HEDGE_GUN.turret.h, (p) => {
    const { w: tw, h: th } = HEDGE_GUN.turret;
    // A long, thin barrel with a muzzle brake; a wide, thin shield across it at the pivot.
    p.rect(5, 2, tw - 6, 3, PAL.outline);
    p.rect(5, 3, tw - 7, 1, PAL.enemyDark);
    p.rect(tw - 3, 1, 3, 5, PAL.outline);
    p.rect(tw - 2, 2, 1, 3, PAL.enemy);
    p.rect(2, 0, 4, th, PAL.outline);
    p.rect(3, 1, 2, th - 2, PAL.enemy);
    p.rect(3, 1, 1, th - 2, PAL.enemyHi);
  });
  // Bomb truck (SPEC §7.4): a stubby cab at the front (+x), the bed behind it filled by a fat bomb
  // drum banded with hazard stripes, three axles.
  const bombTruckBody = (p: Painter, dead: boolean) => {
    const { w, h } = BOMB_TRUCK.body;
    for (const x of [2, 7, w - 4]) {
      p.rect(x, 0, 3, 2, PAL.outline);
      p.rect(x, h - 2, 3, 2, PAL.outline);
    }
    p.rect(0, 1, w, h - 2, PAL.outline);
    p.rect(1, 2, w - 6, h - 4, dead ? PAL.ash : PAL.enemyDark); // bed
    p.rect(w - 5, 2, 4, h - 4, dead ? PAL.ash : PAL.enemy); // cab
    p.rect(w - 5, 2, 4, 1, dead ? PAL.ashLight : PAL.enemyHi);
    p.rect(w - 2, 3, 1, h - 6, dead ? PAL.hole : PAL.steelGlint); // windshield
    if (dead) {
      p.rect(3, 3, 6, h - 6, PAL.hole);
      p.px(5, 4, PAL.ember);
      p.px(8, 6, PAL.ember);
      return;
    }
    // The bomb: a dark drum lying along the bed, two hazard bands, a fuse box on top.
    p.rect(2, 3, w - 8, h - 6, PAL.outline);
    p.rect(3, 3, w - 10, h - 6, PAL.steelDark);
    p.rect(3, 3, w - 10, 1, PAL.steel);
    for (const x of [4, 8]) {
      p.rect(x, 3, 1, h - 6, PAL.amber);
      p.px(x, 4 + ((x / 4) % 2), PAL.outline);
    }
    p.px(6, Math.floor(h / 2), PAL.enemyHi);
  };
  canvasTexture(scene, 'bombtruck_body', BOMB_TRUCK.body.w, BOMB_TRUCK.body.h, (p) => bombTruckBody(p, false));
  canvasTexture(scene, 'bombtruck_wreck', BOMB_TRUCK.body.w, BOMB_TRUCK.body.h, (p) => bombTruckBody(p, true));
  // Gun truck (SPEC §4.4 Chase): a cab at the front (+x), an open bed behind with low armored sides
  // and a ring mount in the middle for the gun (drawn as its turret), three axles, a tailgate.
  const gunTruckBody = (p: Painter, dead: boolean) => {
    const { w, h } = GUN_TRUCK.body;
    for (const x of [1, w - 4]) {
      p.rect(x, 0, 3, 1, PAL.outline);
      p.rect(x, h - 1, 3, 1, PAL.outline);
    }
    p.rect(0, 1, w, h - 2, PAL.outline);
    p.rect(1, 1, w - 5, h - 2, dead ? PAL.ash : PAL.enemy); // bed sides
    p.rect(2, 2, w - 7, h - 4, dead ? PAL.hole : PAL.enemyDark); // bed floor
    p.rect(1, 1, w - 5, 1, dead ? PAL.ashLight : PAL.enemyHi);
    p.rect(w - 4, 1, 3, h - 2, dead ? PAL.ash : PAL.enemy); // cab
    p.rect(w - 4, 1, 3, 1, dead ? PAL.ashLight : PAL.enemyHi);
    p.rect(w - 2, 2, 1, h - 4, dead ? PAL.hole : PAL.steelGlint); // windshield
    p.rect(0, 2, 1, h - 4, dead ? PAL.ash : PAL.amber); // tailgate stripe
    if (dead) p.px(4, 3, PAL.ember);
  };
  canvasTexture(scene, 'guntruck_body', GUN_TRUCK.body.w, GUN_TRUCK.body.h, (p) => gunTruckBody(p, false));
  canvasTexture(scene, 'guntruck_wreck', GUN_TRUCK.body.w, GUN_TRUCK.body.h, (p) => gunTruckBody(p, true));
  // Its gun: twin barrels on a ring mount, a shield plate across the front.
  canvasTexture(scene, 'guntruck_turret', GUN_TRUCK.turret.w, GUN_TRUCK.turret.h, (p) => {
    const tw = GUN_TRUCK.turret.w;
    p.rect(3, 0, tw - 3, 1, PAL.outline);
    p.rect(3, 3, tw - 3, 1, PAL.outline);
    p.disc(GUN_TRUCK.pivotX, 2, 2, PAL.outline);
    p.disc(GUN_TRUCK.pivotX, 2, 1.3, PAL.steelMid, PAL.steel, PAL.steelDark);
  });
  // Trapdoor team (SPEC §7.4): shut, a round sand-covered lid with a dark seam and a red pull ring
  // (drawn once the hole is found); open, the dark pit with the lid propped up behind (−x) and two
  // heads and a rocket tube pointing at the target (+x); a wreck is the caved-in pit.
  const tn = TRAPDOOR.size;
  const tc = tn / 2;
  canvasTexture(scene, 'trap_shut', tn, tn, (p) => {
    p.disc(tc, tc, 5, PAL.outline);
    p.disc(tc, tc, 4, PAL.sand, PAL.sandHi, PAL.sandDark);
    p.px(tc + 2, tc - 1, PAL.sandHi);
    p.px(tc - 2, tc + 2, PAL.sandDark);
    p.rect(tc - 1, tc, 2, 1, PAL.enemy);
  });
  canvasTexture(scene, 'trap_open', tn, tn, (p) => {
    p.rect(0, tc - 5, 3, 10, PAL.outline);
    p.rect(1, tc - 4, 1, 8, PAL.sand);
    p.disc(tc, tc, 5, PAL.outline);
    p.disc(tc, tc, 4, PAL.hole);
    for (const y of [tc - 3, tc + 1]) {
      p.rect(tc - 2, y, 3, 3, PAL.outline);
      p.px(tc - 1, y + 1, PAL.enemy);
    }
    p.rect(tc, tc - 1, 6, 2, PAL.outline);
    p.rect(tc + 1, tc - 1, 5, 1, PAL.tankShade);
  });
  canvasTexture(scene, 'trap_wreck', tn, tn, (p) => {
    p.disc(tc, tc, 5, PAL.sandDark);
    p.disc(tc, tc, 3, PAL.hole);
    p.px(tc + 1, tc, PAL.ember);
  });
  // Spider walker (SPEC §7.4): a round armored carapace on six jointed legs splayed out (three a
  // side, the feet dark), the twin-gun turret on top. A wreck is the carapace slumped on its legs.
  // `step` poses the legs for the walking cycle (`WALKER.gait`): two alternating tripods (front and
  // rear on one side with the middle on the other) swing forward (+x) or back by 2 px.
  const walkerBody = (p: Painter, dead: boolean, step: -1 | 0 | 1 = 0) => {
    const n = WALKER.body;
    const c = n / 2;
    const leg = dead ? PAL.ash : PAL.enemyDark;
    ([[-5, 1], [0, 0], [5, 1]] as const).forEach(([dx, reach], i) => {
      for (const side of [-1, 1]) {
        const tripod = (i + (side > 0 ? 1 : 0)) % 2 === 0 ? 1 : -1;
        const swing = step * tripod * 2;
        const root = c + dx;
        const knee = root + swing;
        const foot = knee + (dx < 0 ? -1 : dx > 0 ? 1 : 0);
        // Upper leg out from the body, swung along to the knee; the lower leg bent down to a foot.
        const kneeY = c + side * 6;
        const footY = c + side * (9 - reach);
        p.rect(root, Math.min(c + side * 3, kneeY), 1, Math.abs(kneeY - (c + side * 3)) + 1, PAL.outline);
        p.rect(Math.min(root, knee), kneeY, Math.abs(swing) + 1, 1, PAL.outline);
        p.rect(foot, Math.min(kneeY, footY), 1, Math.abs(footY - kneeY) + 1, leg);
        p.px(foot, footY, PAL.outline);
      }
    });
    p.disc(c, c, 5, PAL.outline);
    p.disc(c, c, 4, dead ? PAL.ash : PAL.enemy, dead ? PAL.ashLight : PAL.enemyHi, dead ? PAL.hole : PAL.enemyDark);
    if (dead) {
      p.px(c - 1, c, PAL.ember);
      p.px(c + 2, c + 1, PAL.ember);
    }
  };
  canvasTexture(scene, 'walker_body', WALKER.body, WALKER.body, (p) => walkerBody(p, false));
  canvasTexture(scene, 'walker_step_a', WALKER.body, WALKER.body, (p) => walkerBody(p, false, -1));
  canvasTexture(scene, 'walker_step_b', WALKER.body, WALKER.body, (p) => walkerBody(p, false, 1));
  canvasTexture(scene, 'walker_wreck', WALKER.body, WALKER.body, (p) => walkerBody(p, true));
  canvasTexture(scene, 'walker_turret', WALKER.turret.w, WALKER.turret.h, (p) => {
    const { w: tw, h: th } = WALKER.turret;
    // Two barrels side by side from a small domed mount.
    for (const y of [1, th - 3]) {
      p.rect(WALKER.pivotX, y, tw - WALKER.pivotX, 2, PAL.outline);
      p.rect(WALKER.pivotX + 1, y, tw - WALKER.pivotX - 2, 1, PAL.steelMid);
    }
    p.disc(WALKER.pivotX, th / 2, 3, PAL.outline);
    p.disc(WALKER.pivotX, th / 2, 2, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
  });
  canvasTexture(scene, 'hover_turret', HOVER.turret.w, HOVER.turret.h, (p) => {
    const tw = HOVER.turret.w;
    p.rect(4, 2, tw - 4, 1, PAL.outline);
    p.disc(HOVER.pivotX, 2.5, 2.4, PAL.outline);
    p.disc(HOVER.pivotX, 2.5, 1.6, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
  });
}

/**
 * The patrol boat (SPEC §W4): a slender hull 15 long and 7 across in a frame the hovercraft's size,
 * its middle the frame's middle. `wake`: the foam behind its stern while under way, its own picture
 * (`stride` world units a frame), drawn with its right edge at the stern.
 */
export const BOAT = { body: { w: 15, h: 11 }, turret: { w: 8, h: 5 }, pivotX: 2, wake: { w: 8, h: 11, frames: ['boat_wake_a', 'boat_wake_b'], stride: 5 } };

function makePatrolBoat(scene: Phaser.Scene): void {
  const { w, h } = BOAT.body;
  const mid = (h - 1) / 2;
  /** The hull's rows at each column from the stern (0) to the bow (14): a rounded transom, a long straight run, a pointed bow. */
  const beam = (x: number): [number, number] | null => {
    const half = x === 0 ? 2 : x <= 10 ? 3 : x <= 12 ? 2 : x === 13 ? 1 : x === 14 ? 0 : -1;
    return half < 0 ? null : [mid - half, mid + half];
  };
  const inHull = (x: number, y: number) => {
    const b = beam(x);
    return !!b && y >= b[0] && y <= b[1];
  };
  // `way`: under way, with a bow wave either side of the stem. `dead`: the wreck, burnt, its stern awash (only a broken gunwale shows there).
  const hull = (p: Painter, way: boolean, dead: boolean) => {
    const awash = (x: number) => dead && x <= 3;
    for (let x = 0; x < w; x++) {
      const b = beam(x);
      if (!b) continue;
      for (let y = b[0]; y <= b[1]; y++) {
        const edge = !inHull(x - 1, y) || !inHull(x + 1, y) || !inHull(x, y - 1) || !inHull(x, y + 1);
        if (awash(x)) {
          if (edge && (x + y) % 2 === 0) p.px(x, y, PAL.outline);
          continue;
        }
        const c = edge ? PAL.outline : y === b[0] + 1 ? (dead ? PAL.ashLight : PAL.enemyHi) : y === b[1] - 1 ? (dead ? PAL.hole : PAL.enemyDark) : dead ? PAL.ash : PAL.enemy;
        p.px(x, y, c);
      }
    }
    // The bow's flare, lighter.
    p.rect(12, mid - 1, 1, 3, dead ? PAL.ashLight : PAL.enemyHi);
    if (dead) {
      // The wheelhouse gone; a hole in the foredeck, embers.
      p.rect(4, mid - 1, 2, 3, PAL.hole);
      p.px(10, mid - 1, PAL.hole);
      p.px(5, mid, PAL.ember);
      p.px(9, mid + 1, PAL.ember);
      return;
    }
    // The wheelhouse aft of the gun: a dark roof, its windscreen facing the bow.
    p.rect(1, mid - 2, 5, 5, PAL.outline);
    p.rect(2, mid - 1, 2, 3, PAL.enemyDark);
    p.rect(4, mid - 1, 1, 3, PAL.glassHi);
    if (way) {
      // The bow wave: two lines of foam running back from the stem.
      for (const [x, d] of [[13, 2], [12, 3], [10, 4], [8, 5]] as const) {
        p.px(x, mid - d, PAL.foam);
        p.px(x, mid + d, PAL.foam);
      }
    }
  };
  canvasTexture(scene, 'boat_body', w, h, (p) => hull(p, false, false));
  canvasTexture(scene, 'boat_way', w, h, (p) => hull(p, true, false));
  canvasTexture(scene, 'boat_wreck', w, h, (p) => hull(p, false, true));
  // The wake: the screws' wash churning straight back from the transom, and the two arms of foam
  // spreading from its quarters, broken, the breaks a step further back in the second frame.
  const { w: ww, h: wh } = BOAT.wake;
  BOAT.wake.frames.forEach((key, f) => {
    canvasTexture(scene, key, ww, wh, (p) => {
      const c = (wh - 1) / 2;
      for (let d = 0; d < ww; d++) {
        const x = ww - 1 - d;
        const spread = 2 + Math.floor(d * 0.45);
        if ((d + f) % 3 !== 2) {
          p.px(x, c - spread, PAL.foam);
          p.px(x, c + spread, PAL.foam);
        }
        if (d < 2) {
          p.rect(x, c - 1, 1, 3, PAL.foam);
          p.px(x, c, PAL.steelGlint);
        } else if (d < ww - 1 && (d + f) % 2 === 0) p.px(x, c, PAL.foam);
      }
    });
  });
  // Its gun: a small ring mount on the deck amidships, one barrel along +x over the foredeck.
  canvasTexture(scene, 'boat_turret', BOAT.turret.w, BOAT.turret.h, (p) => {
    const c = BOAT.turret.h / 2;
    p.rect(BOAT.pivotX + 1, Math.floor(c), BOAT.turret.w - BOAT.pivotX - 1, 1, PAL.outline);
    p.px(BOAT.turret.w - 1, Math.floor(c), PAL.steelMid);
    p.disc(BOAT.pivotX, c, 2.2, PAL.outline);
    p.disc(BOAT.pivotX, c, 1.5, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
  });
}

/**
 * The gunboat (SPEC §W4, the river's section 3): a broad armored hull 27 long and 13 across, its
 * middle the frame's middle, a heavy gun's turret on it there. `wake`: as the patrol boat's, broader
 * and churned heavier, a frame for more of the way (it is slow). `sink`: its going down, bigger and
 * slower than the patrol boat's (`EnemyArt.afloat.sink`).
 */
export const GUNBOAT = {
  body: { w: 27, h: 17 },
  turret: { w: 20, h: 11 },
  pivotX: 5.5,
  wake: { w: 12, h: 17, frames: ['gunboat_wake_a', 'gunboat_wake_b'], stride: 8 },
  sink: 1.5,
};

function makeGunboat(scene: Phaser.Scene): void {
  const { w, h } = GUNBOAT.body;
  const mid = (h - 1) / 2;
  /** Half the hull's beam at each column from the stern (0) to the bow (26): a square transom, a long straight run, a long pointed bow. */
  const HALF = [5, ...Array<number>(16).fill(6), 5, 5, 4, 4, 3, 3, 2, 2, 1, 0];
  const inHull = (x: number, y: number) => x >= 0 && x < w && Math.abs(y - mid) <= HALF[x]!;
  // `way`: under way, a heavy bow wave rolling back down both sides. `dead`: the wreck, burnt, its stern awash.
  const hull = (p: Painter, way: boolean, dead: boolean) => {
    const [main, hi, dark] = dead ? [PAL.ash, PAL.ashLight, PAL.hole] : [PAL.enemy, PAL.enemyHi, PAL.enemyDark];
    const awash = (x: number) => dead && x <= 6;
    for (let x = 0; x < w; x++) {
      for (let y = mid - HALF[x]!; y <= mid + HALF[x]!; y++) {
        const edge = !inHull(x - 1, y) || !inHull(x + 1, y) || !inHull(x, y - 1) || !inHull(x, y + 1);
        if (awash(x)) {
          if (edge && (x + y) % 2 === 0) p.px(x, y, PAL.outline);
          continue;
        }
        // The armor belt along each side, a row inboard of the outline; the deck inside it.
        const side = Math.abs(y - mid) === HALF[x]! - 1;
        p.px(x, y, edge ? PAL.outline : side ? (y < mid ? hi : dark) : main);
      }
    }
    // The deck's edge inside the belt: a dark seam from the superstructure to the bow's flare.
    p.rect(10, mid - 4, 7, 1, PAL.outline);
    p.rect(10, mid + 4, 7, 1, PAL.outline);
    // The breakwater on the foredeck: a V of plate pointing at the bow, lit on its forward face.
    for (const [x, d] of [[20, 0], [19, 1], [18, 2], [17, 3]] as const) {
      p.px(x, mid - d, PAL.outline);
      p.px(x, mid + d, PAL.outline);
      p.px(x + 1, mid - d, hi);
      p.px(x + 1, mid + d, hi);
    }
    p.rect(22, mid - 1, 2, 3, hi); // the bow's flare
    // The barbette under the turret, at the middle.
    p.disc(13.5, mid + 0.5, 4.5, PAL.outline);
    if (dead) {
      // The turret blown off its ring: the barbette open, its gun lying across the foredeck. The superstructure burnt out.
      p.disc(13.5, mid + 0.5, 3.3, PAL.hole);
      for (let i = 0; i < 9; i++) p.px(15 + i, mid + 3 - Math.round(i * 0.5), i < 7 ? PAL.outline : PAL.ashLight);
      p.rect(7, mid - 2, 3, 5, PAL.hole);
      for (const [x, y] of [[13, mid], [8, mid + 1], [19, mid - 2], [11, mid + 3]] as const) p.px(x, y, PAL.ember);
      return;
    }
    p.disc(13.5, mid + 0.5, 3.5, dark);
    // The superstructure aft of the gun: an armored bridge, its windows facing the bow, a funnel behind it.
    p.rect(2, mid - 3, 8, 7, PAL.outline);
    p.rect(3, mid - 2, 6, 5, main);
    p.rect(3, mid - 2, 6, 1, hi);
    p.rect(3, mid + 2, 6, 1, dark);
    p.rect(8, mid - 2, 1, 5, PAL.glassHi);
    p.disc(4.5, mid + 0.5, 1.6, PAL.outline);
    p.px(4, mid, PAL.hole);
    p.px(1, mid, PAL.outline); // the ensign staff at the transom
    if (way) {
      // The bow wave: a curl of foam at the stem, and two lines of it rolling back and out down the sides.
      for (const [x, d] of [[26, 1], [25, 2], [24, 3], [23, 4], [22, 5], [21, 6], [19, 7], [17, 8], [15, 8], [12, 8]] as const) {
        p.px(x, mid - d, PAL.foam);
        p.px(x, mid + d, PAL.foam);
      }
      for (const [x, d] of [[20, 6], [18, 7]] as const) {
        p.px(x, mid - d, PAL.steelGlint);
        p.px(x, mid + d, PAL.steelGlint);
      }
    }
  };
  canvasTexture(scene, 'gunboat_body', w, h, (p) => hull(p, false, false));
  canvasTexture(scene, 'gunboat_way', w, h, (p) => hull(p, true, false));
  canvasTexture(scene, 'gunboat_wreck', w, h, (p) => hull(p, false, true));
  // The wake: the twin screws' wash, broad and churning straight back from the transom, and the two
  // arms of foam from its quarters, spreading less than the patrol boat's (it is slow), two pixels thick near the stern.
  const { w: ww, h: wh } = GUNBOAT.wake;
  GUNBOAT.wake.frames.forEach((key, f) => {
    canvasTexture(scene, key, ww, wh, (p) => {
      const c = (wh - 1) / 2;
      for (let d = 0; d < ww; d++) {
        const x = ww - 1 - d;
        const spread = 5 + Math.floor(d * 0.3);
        if ((d + f) % 4 !== 3) {
          for (const s of [-1, 1]) {
            p.px(x, c + s * spread, PAL.foam);
            if (d < 6) p.px(x, c + s * (spread - 1), (d + f) % 2 ? PAL.foam : PAL.steelGlint);
          }
        }
        if (d < 3) {
          p.rect(x, c - 2, 1, 5, PAL.foam);
          p.rect(x, c - 1, 1, 3, PAL.steelGlint);
        } else {
          // The wash breaking up and narrowing as it falls behind, mottled, the mottle moved on a step in the second frame.
          const reach = 2 - Math.floor(d / 5);
          for (let o = -reach; o <= reach; o++) if ((d * 7 + o * 3 + f * 5) % 5 < 2) p.px(x, c + o, PAL.foam);
        }
      }
    });
  });
  // Its gun: a heavy gun in an armored gunhouse, round at the back and squared at its face, the
  // barrel long and thick over the foredeck with a muzzle brake.
  canvasTexture(scene, 'gunboat_turret', GUNBOAT.turret.w, GUNBOAT.turret.h, (p) => {
    const { w: tw, h: th } = GUNBOAT.turret;
    const c = th / 2;
    p.rect(10, c - 1.5, tw - 12, 3, PAL.outline);
    p.rect(10, c - 0.5, tw - 13, 1, PAL.enemyDark);
    p.rect(tw - 3, c - 2.5, 3, 5, PAL.outline);
    p.px(tw - 2, Math.floor(c), PAL.enemyDark);
    p.disc(GUNBOAT.pivotX, c, 5, PAL.outline);
    p.rect(GUNBOAT.pivotX, c - 4.5, 5, 9, PAL.outline);
    p.disc(GUNBOAT.pivotX, c, 4, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
    p.rect(GUNBOAT.pivotX, c - 3.5, 4, 7, PAL.enemy);
    p.rect(GUNBOAT.pivotX, c - 3.5, 4, 1, PAL.enemyHi);
    p.rect(GUNBOAT.pivotX, c + 2.5, 4, 1, PAL.enemyDark);
    p.rect(8.5, c - 2.5, 1, 5, PAL.enemyHi); // the mantlet
    p.disc(GUNBOAT.pivotX - 1, c - 1.5, 1.3, PAL.enemyDark); // the rangefinder's hood and a hatch
    p.px(Math.floor(GUNBOAT.pivotX - 1), Math.floor(c + 2), PAL.enemyDark);
  });
}

/** Texture keys and turret pivots per enemy unit, for the unit views. */
export interface EnemyArt {
  body: string;
  /** Null for units without a separate turret (infantry turn to face their target). */
  turret: { key: string; pivotX: number; w: number } | null;
  /** Ground decal left behind; null = none. */
  wreck: string | null;
  /** A train vehicle (SPEC §7.3): its burnt-out wreck, which the train view draws where it lies (no decal). */
  hulk?: string;
  /** Extra turrets, in `EnemyDef.turrets` order (SPEC §7 siege tank). */
  extra?: { key: string; pivotX: number; w: number }[];
  /**
   * Troops on foot: one frame per soldier still standing (`<prefix>1` … `<prefix><soldiers>`).
   * `faceCourse`: drawn along the way they're moving (skis), not turned toward their target.
   */
  squad?: { prefix: string; soldiers: number; faceCourse?: boolean };
  /** A trapdoor team (SPEC §7.4): its texture with the lid shut, and open (turned to its target). */
  lid?: { shut: string; open: string };
  /** A masked unit (`EnemyDef.masked`): the body it's drawn with while its cover is on, its turrets hidden. */
  masked?: string;
  /** Its point-defense mount (`EnemyDef.pointDefense`), this far forward of the hull's middle; `key` its texture (`pd_mount` if none), `PD_MOUNT`'s size. */
  pd?: { x: number; key?: string };
  /** Legs (SPEC §7.4 spider walker): body frames stepped through as it moves, one per `stride` world units walked. */
  gait?: { frames: readonly string[]; stride: number };
  /**
   * A tall emplacement (SPEC §7.11 heavy laser tower): its turret drawn `lift` px up the screen from
   * the body on a `column` (bottom at the body's middle), and a `shadow` from its foot (the
   * texture's `foot` px) down and to the right, all in screen space whatever its heading.
   */
  tall?: { lift: number; column: string; shadow: string; foot: number };
  /** An APC (SPEC §7.10): its body with the rear ramp down, drawn while it unloads. */
  ramp?: string;
  /** Troops who leave a body where they fall (SPEC §7.12 riflemen): its decal. Missing: none (a squad's death is a puff). */
  fallen?: string;
  /** A lamp that blinks (SPEC §7.13 the command jeep's mast): the body with it lit, shown `on` of every `period` s (dark while stunned). */
  blink?: { lit: string; period: number; on: number };
  /**
   * Afloat (SPEC §W4 boats): while under way, its body `way` (a bow wave) and a wake behind it, its
   * frames stepped through one per `stride` world units, drawn from `stern` px behind its middle
   * (render/views/unitViews.ts); dimmed under a bridge's deck; destroyed in deep water it goes down
   * and leaves no wreck (render/effects/eventEffects.ts `unitDown`), its going down `sink` times the
   * patrol boat's (the splash's size, the time it takes, the bubbles; 1 when missing).
   */
  afloat?: { way: string; wake: readonly string[]; stride: number; stern: number; sink?: number };
}

export const ENEMY_ART: Record<EnemyId, EnemyArt> = {
  lightTank: { body: 'lt_body', turret: { key: 'lt_turret', pivotX: LT.pivotX, w: LT.turret.w }, wreck: 'lt_wreck' },
  heavyTank: { body: 'ht_body', turret: { key: 'ht_turret', pivotX: HT.pivotX, w: HT.turret.w }, wreck: 'ht_wreck' },
  // Its ramp-down body while it unloads (`ramp`); riders are drawn on its deck as units (render/views/unitViews.ts).
  apc: { body: 'apc_body', turret: { key: 'apc_turret', pivotX: APC_ART.pivotX, w: APC_ART.turret.w }, wreck: 'apc_wreck', pd: { x: 6 }, ramp: 'apc_open' },
  missileLauncher: { body: 'ml_body', turret: { key: 'ml_turret', pivotX: ML.pivotX, w: ML.turret.w }, wreck: 'ml_wreck' },
  infantry: { body: `inf_${SQUAD.length}`, turret: null, wreck: null, squad: { prefix: 'inf_', soldiers: SQUAD.length } },
  // One rifleman a unit: a squad of one, always the one frame; a body where he falls.
  infantryRegiment: { body: 'rifle_1', turret: null, wreck: null, squad: { prefix: 'rifle_', soldiers: 1 }, fallen: 'rifle_down' },
  // Drawn by its state (render/views/sapperView.ts `sapperLook`): its frames are the `sap_` ones.
  sappers: { body: `sap_${SAPPERS.length}`, turret: null, wreck: null, squad: { prefix: 'sap_', soldiers: SAPPERS.length, faceCourse: true } },
  // One soldier a sprite, drawn by its height (render/views/jumpView.ts `jumpLook`): its frames are the `jt_` ones.
  jumpTroops: { body: 'jt_ground', turret: null, wreck: null },
  weaponsTeam: { body: `hwt_${TEAM.length}`, turret: null, wreck: null, squad: { prefix: 'hwt_', soldiers: TEAM.length } },
  gunEmplacement: { body: 'emp_body', turret: { key: 'emp_turret', pivotX: EMP.pivotX, w: EMP.turret.w }, wreck: 'emp_wreck' },
  howitzerPit: { body: 'pit_body', turret: { key: 'train_howitzer_gun', pivotX: TRAIN_ART.howitzer.pivotX, w: TRAIN_ART.howitzer.w }, wreck: 'pit_wreck' },
  weaponTower: { body: 'tower_body', turret: { key: 'tower_turret', pivotX: TOWER.pivotX, w: TOWER.turret.w }, wreck: 'tower_wreck' },
  laserTower: {
    body: 'laser_body',
    turret: { key: 'laser_turret', pivotX: LASER_TOWER.pivotX, w: LASER_TOWER.turret.w },
    wreck: 'laser_wreck',
    tall: { lift: LASER_TOWER.lift, column: 'laser_column', shadow: 'laser_shadow', foot: 3 },
  },
  rocketBunker: { body: 'bunker_body', turret: { key: 'bunker_turret', pivotX: BUNKER.pivotX, w: BUNKER.turret.w }, wreck: 'bunker_wreck' },
  hauler: { body: 'haul_body', turret: null, wreck: 'haul_wreck', pd: { x: -2 } },
  // Its dish is drawn as a turret, turned by render/views/radarView.ts `dishTurn` (the sim has no aim for it).
  // Its mast's lamp blinks (`blink`).
  commandJeep: { body: 'jeep_body', turret: null, wreck: 'jeep_wreck', blink: { lit: 'jeep_lit', period: 0.8, on: 0.3 } },
  mobileRadar: { body: 'radar_body', turret: { key: 'radar_dish', pivotX: RADAR.pivotX, w: RADAR.dish.w }, wreck: 'radar_wreck' },
  // Lit pictures only, no old picture behind them (SPEC §7.15; render/lit/vehicles.ts `scramblerBody`, `scramblerMast`):
  // the mast's crossed bars are its turret, 9 px square and turned about their middle by render/views/scramblerView.ts `mastTurn`.
  scrambler: { body: 'scrambler_body', turret: { key: 'scrambler_mast', pivotX: 4.5, w: 9 }, wreck: 'scrambler_wreck' },
  mineLayer: { body: 'layer_body', turret: null, wreck: 'layer_wreck', pd: { x: 1 } },
  gunTruck: { body: 'guntruck_body', turret: { key: 'guntruck_turret', pivotX: GUN_TRUCK.pivotX, w: GUN_TRUCK.turret.w }, wreck: 'guntruck_wreck', pd: { x: 4.5 } },
  hovercraft: { body: 'hover_body', turret: { key: 'hover_turret', pivotX: HOVER.pivotX, w: HOVER.turret.w }, wreck: 'hover_wreck' },
  commandPost: { body: 'post_body', turret: null, wreck: 'post_wreck' },
  mobilePost: { body: 'mpost_body', turret: null, wreck: 'mpost_wreck' },
  siegeTank: {
    body: 'siege_body',
    turret: { key: 'siege_turret', pivotX: SIEGE.pivotX, w: SIEGE.turret.w },
    wreck: 'siege_wreck',
    extra: [{ key: 'siege_aux', pivotX: SIEGE.aux.pivotX, w: SIEGE.aux.w }],
  },
  // The siege tank's hull under each: the twin's one wide turret, its rear deck bare; the barrage
  // tank's launch pod, with the siege tank's rear gun.
  twinSiegeTank: { body: 'siege_body', turret: { key: 'siege_twin_turret', pivotX: SIEGE.twin.pivotX, w: SIEGE.twin.w }, wreck: 'siege_wreck' },
  barrageTank: {
    body: 'siege_body',
    turret: { key: 'siege_pod', pivotX: SIEGE.pod.pivotX, w: SIEGE.pod.w },
    wreck: 'siege_wreck',
    extra: [{ key: 'siege_aux', pivotX: SIEGE.aux.pivotX, w: SIEGE.aux.w }],
  },
  artillery: { body: 'battery_body', turret: { key: 'battery_turret', pivotX: BATTERY.pivotX, w: BATTERY.turret.w }, wreck: 'battery_wreck' },
  bombTruck: { body: 'bombtruck_body', turret: null, wreck: 'bombtruck_wreck' },
  spiderWalker: { body: 'walker_body', turret: { key: 'walker_turret', pivotX: WALKER.pivotX, w: WALKER.turret.w }, wreck: 'walker_wreck', gait: WALKER.gait, pd: { x: -6, key: 'pd_laser_mount' } },
  trapdoorTeam: { body: 'trap_shut', turret: null, wreck: 'trap_wreck', lid: { shut: 'trap_shut', open: 'trap_open' } },
  skiTroops: { body: `ski_${SKI_TROOPS.soldiers}`, turret: null, wreck: null, squad: { prefix: 'ski_', soldiers: SKI_TROOPS.soldiers, faceCourse: true } },
  trainEngine: {
    body: 'train_engine',
    turret: null,
    wreck: null,
    hulk: 'train_engine_hulk',
    extra: [
      { key: 'train_flamer', pivotX: TRAIN_ART.flamer.pivotX, w: TRAIN_ART.flamer.w },
      { key: 'train_flamer', pivotX: TRAIN_ART.flamer.pivotX, w: TRAIN_ART.flamer.w },
    ],
  },
  trainAmbushCar: {
    body: 'train_ambush',
    turret: { key: 'train_gun_turret', pivotX: TRAIN_ART.gunTurret.pivotX, w: TRAIN_ART.gunTurret.w },
    wreck: null,
    hulk: 'train_ambush_hulk',
    masked: 'train_boxcar',
    extra: [
      { key: 'train_auto_mount', pivotX: TRAIN_ART.autoMount.pivotX, w: TRAIN_ART.autoMount.w },
      { key: 'train_auto_mount', pivotX: TRAIN_ART.autoMount.pivotX, w: TRAIN_ART.autoMount.w },
    ],
  },
  trainBoxcar: { body: 'train_boxcar', turret: null, wreck: null, hulk: 'train_boxcar_hulk' },
  trainRailwayGun: {
    body: 'train_railgun',
    turret: { key: 'train_biggun', pivotX: TRAIN_ART.bigGun.pivotX, w: TRAIN_ART.bigGun.w },
    wreck: null,
    hulk: 'train_railgun_hulk',
  },
  trainGunCar: { body: 'train_gun', turret: { key: 'train_gun_turret', pivotX: TRAIN_ART.gunTurret.pivotX, w: TRAIN_ART.gunTurret.w }, wreck: null, hulk: 'train_gun_hulk' },
  trainTwinGunCar: {
    body: 'train_twin',
    turret: null,
    wreck: null,
    hulk: 'train_twin_hulk',
    extra: [
      { key: 'train_gun_turret', pivotX: TRAIN_ART.gunTurret.pivotX, w: TRAIN_ART.gunTurret.w },
      { key: 'train_gun_turret', pivotX: TRAIN_ART.gunTurret.pivotX, w: TRAIN_ART.gunTurret.w },
    ],
  },
  trainAutocannonCar: { body: 'train_auto', turret: { key: 'train_auto_mount', pivotX: TRAIN_ART.autoMount.pivotX, w: TRAIN_ART.autoMount.w }, wreck: null, hulk: 'train_auto_hulk' },
  trainHowitzerCar: { body: 'train_howitzer', turret: { key: 'train_howitzer_gun', pivotX: TRAIN_ART.howitzer.pivotX, w: TRAIN_ART.howitzer.w }, wreck: null, hulk: 'train_howitzer_hulk' },
  trainRocketCar: { body: 'train_rockets', turret: { key: 'train_rocket_rack', pivotX: TRAIN_ART.rocketRack.pivotX, w: TRAIN_ART.rocketRack.w }, wreck: null, hulk: 'train_rockets_hulk' },
  trainShieldCar: { body: 'train_shield', turret: { key: 'train_shield_arm', pivotX: TRAIN_ART.shieldArm.pivotX, w: TRAIN_ART.shieldArm.w }, wreck: null, hulk: 'train_shield_hulk' },
  trainCaboose: {
    body: 'train_caboose',
    turret: { key: 'train_rocket_rack', pivotX: TRAIN_ART.rocketRack.pivotX, w: TRAIN_ART.rocketRack.w },
    wreck: null,
    hulk: 'train_caboose_hulk',
    extra: [
      { key: 'train_gun_turret', pivotX: TRAIN_ART.gunTurret.pivotX, w: TRAIN_ART.gunTurret.w },
      { key: 'train_auto_mount', pivotX: TRAIN_ART.autoMount.pivotX, w: TRAIN_ART.autoMount.w },
    ],
  },
  trainMissileCar: { body: 'train_missile', turret: { key: 'train_rack', pivotX: TRAIN_ART.rack.pivotX, w: TRAIN_ART.rack.w }, wreck: null, hulk: 'train_missile_hulk' },
  trainTroopCar: { body: 'train_troop', turret: null, wreck: null, hulk: 'train_troop_hulk' },
  trainMineCar: { body: 'train_mines', turret: null, wreck: null, hulk: 'train_mines_hulk' },
  trainAmmoCar: { body: 'train_ammo', turret: null, wreck: null, hulk: 'train_ammo_hulk' },
  hedgeGun: { body: 'hedgegun_body', turret: { key: 'hedgegun_turret', pivotX: HEDGE_GUN.pivotX, w: HEDGE_GUN.turret.w }, wreck: 'hedgegun_wreck' },
  patrolBoat: {
    body: 'boat_body',
    turret: { key: 'boat_turret', pivotX: BOAT.pivotX, w: BOAT.turret.w },
    wreck: 'boat_wreck',
    afloat: { way: 'boat_way', wake: BOAT.wake.frames, stride: BOAT.wake.stride, stern: BOAT.body.w / 2 },
  },
  gunboat: {
    body: 'gunboat_body',
    turret: { key: 'gunboat_turret', pivotX: GUNBOAT.pivotX, w: GUNBOAT.turret.w },
    wreck: 'gunboat_wreck',
    afloat: { way: 'gunboat_way', wake: GUNBOAT.wake.frames, stride: GUNBOAT.wake.stride, stern: GUNBOAT.body.w / 2, sink: GUNBOAT.sink },
  },
  // No main gun: its eight mounts are its extra turrets, a twin gun's or an autocannon's at each.
  hedgehog: {
    body: 'hedgehog_body',
    turret: null,
    wreck: 'hedgehog_wreck',
    extra: HEDGEHOG.mounts.map((m) => ({ key: `hedgehog_${m.gun}`, pivotX: HEDGEHOG[m.gun].pivotX, w: HEDGEHOG[m.gun].w })),
  },
  scorcher: { body: 'scorcher_body', turret: { key: 'scorcher_gun', pivotX: SCORCHER.gun.pivotX, w: SCORCHER.gun.w }, wreck: 'scorcher_wreck' },
};

// ---------------------------------------------------------------------------------------------
// Effects, projectiles, UI bits

function makeFx(scene: Phaser.Scene): void {
  canvasTexture(scene, 'px', 1, 1, (p) => p.rect(0, 0, 1, 1, PAL.white));
  canvasTexture(scene, 'px2', 2, 2, (p) => p.rect(0, 0, 2, 2, PAL.white));
  canvasTexture(scene, 'px3', 3, 3, (p) => p.rect(0, 0, 3, 3, PAL.white));
  canvasTexture(scene, 'puff', 5, 5, (p) => {
    p.rect(1, 0, 3, 5, PAL.white);
    p.rect(0, 1, 5, 3, PAL.white);
  });
  canvasTexture(scene, 'shell', 5, 2, (p) => {
    p.rect(0, 0, 5, 2, PAL.shellPlayer);
    p.rect(3, 0, 2, 2, PAL.white);
  });
  canvasTexture(scene, 'eshell', 3, 3, (p) => {
    p.rect(1, 0, 1, 3, PAL.shellEnemy);
    p.rect(0, 1, 3, 1, PAL.shellEnemy);
    p.px(1, 1, PAL.amberHot);
  });
  // Plasma glob: a hot violet blob.
  canvasTexture(scene, 'plasma', 5, 5, (p) => {
    p.disc(2.5, 2.5, 2.5, PAL.plasma);
    p.disc(2.5, 2.5, 1.4, PAL.plasmaHot);
  });
  // Plasma pools: ragged violet puddles, two frames to flicker between (drawn 24 px across).
  for (let f = 0; f < 2; f++) {
    const rng = new Rng(70 + f);
    const edge = Array.from({ length: 16 }, () => rng.range(0.78, 1));
    canvasTexture(scene, `plasma_pool${f}`, 24, 24, (p) => {
      for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 24; x++) {
          const dx = x + 0.5 - 12;
          const dy = y + 0.5 - 12;
          const a = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1;
          const r = Math.hypot(dx, dy) / (12 * edge[Math.floor(a * 16)]!);
          if (r > 1) continue;
          const speck = rng.chance(0.12);
          p.px(x, y, r < 0.4 ? (speck ? PAL.plasma : PAL.plasmaHot) : r < 0.75 ? (speck ? PAL.plasmaHot : PAL.plasma) : PAL.plasmaDim);
        }
      }
    });
  }
  // Oil slicks (`sim/spills.ts`): ragged black puddles with a sheen on them (drawn 24 px across).
  for (let f = 0; f < 2; f++) {
    const rng = new Rng(90 + f);
    const edge = Array.from({ length: 12 }, () => rng.range(0.7, 1));
    canvasTexture(scene, `oil_spill${f}`, 24, 24, (p) => {
      for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 24; x++) {
          const dx = x + 0.5 - 12;
          const dy = y + 0.5 - 12;
          const a = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1;
          const r = Math.hypot(dx, dy) / (12 * edge[Math.floor(a * 12)]!);
          if (r > 1) continue;
          const sheen = r > 0.35 && r < 0.8 && rng.chance(0.14);
          p.px(x, y, sheen ? rng.pick([PAL.plasmaDim, PAL.glowDim, PAL.steel]) : r < 0.85 ? PAL.outline : PAL.hole);
        }
      }
    });
  }
  canvasTexture(scene, 'bullet', 3, 1, (p) => {
    p.rect(0, 0, 3, 1, PAL.shellPlayer);
    p.px(2, 0, PAL.white);
  });
  // A rifleman's round (SPEC §7.12): a tracer, longer and hotter than the pale bullet, so a line's fire reads over the ground.
  canvasTexture(scene, 'rifleRound', 4, 1, (p) => {
    p.rect(0, 0, 2, 1, PAL.amber);
    p.px(2, 0, PAL.amberHot);
    p.px(3, 0, PAL.white);
  });
  canvasTexture(scene, 'missile', 6, 3, (p) => {
    p.rect(1, 0, 4, 3, PAL.outline);
    p.rect(1, 1, 4, 1, PAL.steelGlint);
    p.px(5, 1, PAL.amber);
    p.px(0, 1, PAL.amberHot);
  });
  // An artillery rocket: a thin dart with a hot motor.
  canvasTexture(scene, 'rocket', 5, 2, (p) => {
    p.rect(1, 0, 4, 2, PAL.outline);
    p.rect(1, 0, 3, 1, PAL.steelHi);
    p.px(4, 1, PAL.enemy);
    p.px(0, 0, PAL.amberHot);
  });
  // A ballistic missile: big, white, red-nosed.
  canvasTexture(scene, 'ballistic', 10, 4, (p) => {
    p.rect(1, 0, 8, 4, PAL.outline);
    p.rect(2, 1, 6, 2, PAL.tankWhite);
    p.rect(2, 1, 6, 1, PAL.white);
    p.rect(8, 1, 2, 2, PAL.enemy);
    p.px(0, 1, PAL.amberHot);
    p.px(0, 2, PAL.amber);
  });
  // The Monolith's heavy rocket: half as long again as the BFR, dark and blunt, red-banded, fins at the tail.
  canvasTexture(scene, 'heavyRocket', 20, 8, (p) => {
    p.rect(1, 1, 18, 6, PAL.outline);
    p.rect(1, 0, 4, 8, PAL.outline);
    p.rect(2, 2, 15, 4, PAL.steelDark);
    p.rect(2, 2, 15, 2, PAL.steel);
    p.rect(8, 2, 3, 4, PAL.enemy);
    p.rect(16, 2, 3, 4, PAL.enemyHi);
    p.rect(18, 3, 2, 2, PAL.enemy);
    p.rect(0, 3, 2, 2, PAL.amberHot);
    p.px(0, 2, PAL.amber);
    p.px(0, 5, PAL.amber);
  });
  // The BFR in flight: the ballistic missile's shape, longer and fatter, with fins at the tail.
  canvasTexture(scene, 'bfr', 14, 6, (p) => {
    p.rect(1, 1, 12, 4, PAL.outline);
    p.rect(1, 0, 3, 6, PAL.outline);
    p.rect(2, 2, 9, 2, PAL.tankWhite);
    p.rect(2, 2, 9, 1, PAL.white);
    p.px(2, 1, PAL.steelHi);
    p.px(2, 4, PAL.steelHi);
    p.rect(11, 2, 2, 2, PAL.enemy);
    p.px(6, 3, PAL.enemy);
    p.px(0, 2, PAL.amberHot);
    p.px(0, 3, PAL.amber);
  });
  // A thermobaric canister: a stubby can with a hazard band.
  canvasTexture(scene, 'canister', 4, 3, (p) => {
    p.rect(0, 0, 4, 3, PAL.outline);
    p.rect(1, 1, 2, 1, PAL.amber);
    p.px(3, 1, PAL.ember);
  });
  // A swarm missile: a dart half the size of the rack's.
  canvasTexture(scene, 'swarmMissile', 4, 2, (p) => {
    p.rect(1, 0, 3, 2, PAL.outline);
    p.px(2, 0, PAL.steelGlint);
    p.px(3, 1, PAL.amber);
    p.px(0, 0, PAL.amberHot);
  });
  canvasTexture(scene, 'emissile', 6, 3, (p) => {
    p.rect(1, 0, 4, 3, PAL.outline);
    p.rect(1, 1, 4, 1, PAL.enemyHi);
    p.px(0, 1, PAL.amberHot);
  });
  // Missile lock: corner brackets around the locked unit.
  canvasTexture(scene, 'lock', 15, 15, (p) => {
    for (const [x, y] of [[0, 0], [11, 0], [0, 11], [11, 11]] as const) {
      p.rect(x + (x ? 3 : 0), y, 1, 4, PAL.amber);
      p.rect(x, y + (y ? 3 : 0), 4, 1, PAL.amber);
    }
  });
  canvasTexture(scene, 'flash', 9, 9, (p) => {
    p.rect(4, 0, 1, 9, PAL.amber);
    p.rect(0, 4, 9, 1, PAL.amber);
    p.rect(2, 2, 5, 5, PAL.amber);
    p.rect(3, 3, 3, 3, PAL.amberHot);
    p.px(4, 4, PAL.white);
  });
  // A burn mark where fire has lain on the ground (burning fuel): a flat, ragged patch of char with a
  // little pale ash in it. No dark middle and no rim, so it doesn't read as a hole (`scorch` is a blast's mark).
  canvasTexture(scene, 'char', 22, 22, (p) => {
    const rng = new Rng(4343);
    const [a2, a3] = [rng.range(0, 6.28), rng.range(0, 6.28)];
    for (let y = 0; y < 22; y++) {
      for (let x = 0; x < 22; x++) {
        const angle = Math.atan2(y - 10.5, x - 10.5);
        const d = Math.hypot(x - 10.5, y - 10.5) / (10.5 * (0.78 + 0.14 * Math.sin(2 * angle + a2) + 0.08 * Math.sin(3 * angle + a3)));
        if (d >= 1 || rng.next() < d * d * d) continue;
        p.px(x, y, rng.next() < 0.07 ? 'rgba(150,144,132,0.3)' : 'rgba(26,21,15,0.3)');
      }
    }
  });
  canvasTexture(scene, 'scorch', 18, 18, (p) => {
    const rng = new Rng(4242);
    for (let y = 0; y < 18; y++) {
      for (let x = 0; x < 18; x++) {
        const d = Math.hypot(x - 8.5, y - 8.5) / 9;
        if (d < 1 && rng.next() > d * d) p.px(x, y, d < 0.5 ? 'rgba(18,16,12,0.6)' : 'rgba(24,20,14,0.4)');
      }
    }
  });
  canvasTexture(scene, 'trackmark', 2, 8, (p) => {
    p.rect(0, 0, 2, 8, 'rgba(30,26,16,0.28)');
  });
  // Aim telegraph glint at an enemy muzzle.
  canvasTexture(scene, 'glint', 7, 7, (p) => {
    p.rect(3, 0, 1, 7, PAL.shellEnemy);
    p.rect(0, 3, 7, 1, PAL.shellEnemy);
    p.rect(2, 2, 3, 3, PAL.amberHot);
    p.px(3, 3, PAL.white);
  });
  // Off-screen threat arrow, pointing up (flipped for threats behind).
  canvasTexture(scene, 'threat', 9, 6, (p) => {
    for (let row = 0; row < 5; row++) p.rect(4 - row, row, row * 2 + 1, 1, PAL.outline);
    p.rect(0, 5, 9, 1, PAL.outline);
    for (let row = 1; row < 5; row++) p.rect(5 - row, row, row * 2 - 1, 1, PAL.shellEnemy);
    p.px(4, 1, PAL.amberHot);
  });
  canvasTexture(scene, 'reticle', 11, 11, (p) => {
    const ticks = [
      [5, 0, 1, 3],
      [5, 8, 1, 3],
      [0, 5, 3, 1],
      [8, 5, 3, 1],
    ] as const;
    for (const [x, y, w, h] of ticks) p.rect(x - (w > 1 ? 0 : 1), y - (h > 1 ? 0 : 1), w + (w > 1 ? 0 : 2), h + (h > 1 ? 0 : 2), PAL.outline);
    for (const [x, y, w, h] of ticks) p.rect(x, y, w, h, PAL.white);
    p.px(5, 5, PAL.amber);
  });
  // The pad's cursor on mouse screens (the depot): an arrow, tip at the top-left pixel.
  canvasTexture(scene, 'padCursor', 7, 10, (p) => {
    const rows = [1, 2, 3, 4, 5, 6, 7, 4, 2, 1];
    rows.forEach((w, y) => p.rect(0, y, w, 1, PAL.outline));
    rows.forEach((w, y) => y > 0 && y < 8 && w > 2 && p.rect(1, y, Math.min(w, 6) - 2, 1, PAL.amber));
  });
}
