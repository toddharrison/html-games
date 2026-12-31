import { ADDONS, type TrailerAddon } from '../../content/addons';
import { isDroneBay, type ModuleDef } from '../../content/trailer';
import { BH, DRONE, TR, trailerArt } from '../oldPictures/placeholder';
import { floatInside, floatOf, KIT, SCREW_KEY, SCREW_MOUTH, screwInside, strapAt } from '../hulls/amphib';
import { DN } from '../hulls/dreadnought';
import { OUTER, TREAD } from '../hulls/lance';
import { PAL } from '../palette';
import { stub, treadFrame } from './behemoth';
import { HEIGHTS } from './heights';
import { derive, dome, paint, type LitPainter, type LitPicture } from './picture';
import type { Entry, LitFamily } from './family';

/**
 * What a hull can carry or tow, as lit pictures (SPEC §11.5), each the old one's shape and size
 * (the old art: render/lit/index.ts), with no lit edge or shaded
 * side: the plow, hitch, blowout panels shut and blown, radome, and sponson housing, standing as on
 * the Class II's deck; the amphibious kit's floats (one a pod width) and screw beside the pods; the
 * trailer in every size (its bed with each bay sunk into it, its treads, the tow bar, every module
 * whole, spent, and wrecked, a drone bay with a pad for each drone it flies, the burnt-out bed); and
 * the drones in the air, with open air under all of them. One gunmetal (`steelMid`) for the steel; the radome's pale shell,
 * lamps, warheads, a missile's white, hazard stripes, soot, and embers keep their colours.
 */

const A = HEIGHTS.addons;
const T = HEIGHTS.trailer;
const D = HEIGHTS.drone;
const S = HEIGHTS.behemoth;
const STEEL: string = PAL.steelMid;

/** Corners knocked off, as the old art's were. */
function round(p: LitPainter): void {
  for (const [x, y] of [[0, 0], [p.w - 1, 0], [0, p.h - 1], [p.w - 1, p.h - 1]] as const) p.clear(x, y);
}

// ── On the hull ──────────────────────────────────────────────────────────────────────────────

/** The ram plow: a thick chevron blade over the nose, its face rising from the cutting edge at the front to its top edge, a seam cut along it and rivets in the seam. */
function plow(): LitPicture {
  const { w, h } = BH.plow;
  const cy = h / 2;
  const front = (y: number) => w - 0.5 - Math.abs(y + 0.5 - cy) * 0.45;
  const inside = (x: number, y: number) => x + 0.5 <= front(y) && x + 0.5 >= front(y) - 6;
  const z = (x: number, y: number) => A.plowEdge + ((A.plowTop - A.plowEdge) * Math.min(6, Math.max(0, front(y) - (x + 0.5)))) / 6;
  return paint(w, h, (p) => {
    p.shape(inside, STEEL, z, PAL.outline);
    for (let y = 1; y < h - 1; y++) {
      const seam = Math.floor(front(y) - 3.5);
      if (!inside(seam, y)) continue;
      if (y % 6 === 2) p.lift(seam, y, z(seam, y) + A.rivet);
      else {
        p.mark(seam, y, PAL.steelDark);
        p.lift(seam, y, z(seam, y) - S.seam);
      }
    }
  });
}

/** The tow hitch: a steel A-plate, its pin at the point and a rivet either side of its base. */
function hitch(): LitPicture {
  const { w, h } = BH.hitch;
  const cy = (h - 1) / 2;
  return paint(w, h, (p) => {
    p.shape((x, y) => Math.abs(y - cy) <= 1.5 + (x * (cy - 1.5)) / (w - 1), STEEL, A.hitch, PAL.outline);
    p.lift(1, cy, A.pin);
    p.mark(w - 2, cy - 3, PAL.steelDark);
    p.mark(w - 2, cy + 3, PAL.steelDark);
  });
}

/** A blowout panel: a plate proud of the deck, its hinge a groove along its back edge, a rivet at each front corner. Blown: the open hatch into the magazine's well, scorched, embers at its corners. */
function panel(open: boolean): LitPicture {
  const { w, h } = BH.panel;
  return paint(w, h, (p) => {
    p.rect(0, 0, w, h, PAL.outline, A.panel - 0.4);
    if (open) {
      p.rect(1, 1, w - 2, h - 2, PAL.ash, A.panelOpen);
      p.mark(2, 2, PAL.ember);
      p.mark(w - 3, 2, PAL.ember);
      return;
    }
    p.rect(1, 1, w - 2, h - 2, STEEL, A.panel);
    p.rect(1, h - 2, w - 2, 1, PAL.steelDark, A.panel - S.seam);
    p.lift(1, 2, A.panel + A.rivet);
    p.lift(w - 2, 2, A.panel + A.rivet);
  });
}

/** The ECM radome: a pale dome on a dark collar, the cyan band round it lit while it works (dim when it is off), and a sensor eye. */
function radome(band: string, eye: string): LitPicture {
  const { w, h } = BH.radome;
  const c = w / 2;
  return paint(w, h, (p) => {
    p.disc(c, c, 4, PAL.outline, A.collar);
    p.disc(c, c, 3.2, band, A.band);
    p.disc(c, c, 2.3, PAL.steelHi, (x, y) => A.band + (A.dome - A.band) * dome(1 - Math.hypot(x + 0.5 - c, y + 0.5 - c) / 2.3));
    p.mark(c + 1, c, eye);
  });
}

/** A sponson housing: an armored box hung off the tread pod, its top level with the deck, a seam down its outer end. */
function sponson(): LitPicture {
  const { w, h } = BH.sponson;
  return paint(w, h, (p) => {
    p.rect(0, 0, w, h, PAL.outline, A.sponson - 0.6);
    p.rect(1, 1, w - 2, h - 2, STEEL, A.sponson);
    p.rect(w - 3, 2, 1, h - 4, PAL.steelDark, A.sponson - S.seam);
    round(p);
  });
}

/** The amphibious kit's float for a pod `podW` long: rounded along its length, a strap round it every few px, its brackets standing on the pod's track. */
function kitFloat(podW: number): Entry {
  const { key, w } = floatOf(podW);
  const { proud } = KIT.float;
  const pic = paint(w, proud + 1, (p) => {
    p.shape(floatInside(w), STEEL, (_, y) => (y === proud ? A.bracket : y === 1 ? A.float : A.floatEdge), PAL.outline);
    for (let x = 0; x < w; x++) {
      if (!strapAt(w, x)) continue;
      p.mark(x, 1, PAL.steelDark);
      p.lift(x, 1, A.float + A.strap);
    }
  });
  return [key, pic];
}

/** The screw's housing over a pod's rear: its two walls and its ends, the mouth sunk between them, the blades edge on across it. */
function kitScrew(): LitPicture {
  const { w, h } = KIT.screw;
  const m = SCREW_MOUTH;
  return paint(w, h, (p) => {
    p.shape(screwInside, STEEL, A.screw, PAL.outline);
    p.rect(m.x, m.y, m.w, m.h, PAL.steelDark, A.mouth);
    p.rect(m.blade, m.y, 1, m.h, STEEL, A.blade);
  });
}

/** Every tread pod the kit is laid along: the Class II's and the Carrier's, the Lance's, and the Dreadnought's, stock and outboard. */
const KIT_PODS = [...new Set([BH.tread.w, BH.outerTread.w, TREAD.w, OUTER.w, DN.pod.w, DN.outer.w])];

function hullParts(): Entry[] {
  const p = plow();
  const shell = radome(PAL.glow, PAL.glowHot);
  return [
    ['bh_plow', p],
    ['bh_plow_stub', stub(p, 50, Infinity, 0.2)],
    ['bh_hitch', hitch()],
    ['bh_panel', panel(false)],
    ['bh_panel_open', panel(true)],
    ['bh_radome', shell],
    ['bh_radome_off', radome(PAL.glowDim, PAL.steelDark)],
    ['bh_radome_stub', stub(shell, 61, Infinity, 0.25)],
    ['bh_sponson', sponson()],
    ...KIT_PODS.map(kitFloat),
    [SCREW_KEY, kitScrew()],
  ];
}

// ── The trailer ──────────────────────────────────────────────────────────────────────────────

/** Every trailer a Behemoth can tow. */
const TRAILERS = Object.values(ADDONS).filter((a): a is TrailerAddon => a.kind === 'trailer');

/**
 * A trailer's bed: a flat armored deck, each bay sunk into it where its module stands, a coupling
 * plate at the front and a bumper at the rear standing proud, rib seams across it.
 */
function bed(def: TrailerAddon): LitPicture {
  const { bodyW: w } = trailerArt(def);
  const h = TR.body.h;
  const { w: mw, h: mh } = TR.module;
  // A bay is the module's footprint: pixels whose middles fall in it, as its picture is laid.
  const inBay = (x: number, y: number) => def.bays.some((b) => Math.abs(x + 0.5 - (b.x + w / 2)) < mw / 2 && Math.abs(y + 0.5 - (b.y + h / 2)) < mh / 2);
  const top = (x: number, y: number) => (inBay(x, y) ? T.bay : T.bed);
  return paint(w, h, (p) => {
    p.rect(0, 0, w, h, PAL.outline, T.bed - 0.6);
    p.rect(1, 1, w - 2, h - 2, STEEL, top);
    p.rect(w - 3, 3, 2, h - 6, PAL.steelDark, (x, y) => top(x, y) + T.coupling);
    p.rect(1, 2, 2, h - 4, PAL.steelDark, (x, y) => top(x, y) + T.coupling);
    for (let x = 8; x < w - 6; x += 7) {
      for (let y = 2; y < h - 2; y++) {
        p.mark(x, y, PAL.steelDark);
        p.lift(x, y, top(x, y) - S.seam);
      }
    }
    round(p);
  });
}

/** A module's housing, standing on nothing (its view rides it on its bay's floor): its outline a chamfer under its top. */
function housing(p: LitPainter): void {
  p.rect(0, 0, p.w, p.h, PAL.outline, T.module - 0.6);
  p.rect(1, 1, p.w - 2, p.h - 2, STEEL, T.module);
}

const module = (draw: (p: LitPainter) => void) => paint(TR.module.w, TR.module.h, draw);

/**
 * A drone bay's pads, one for every drone it flies (the user, Dec 30, 2026: "redraw the hunter bay
 * picture to show its drone count", and the repair and sentinel bays "the same way"): top-left corners
 * on its launch deck (the module's 11 by 12, the deck inside its housing's two-pixel lip). Two: a big
 * pad 3 by 3 one behind the other, the look every bay had before Dec 29, 2026. From three on, pads 3 by
 * 2 in three rows, one down the middle, two abreast, or two abreast with one between, as many as fit
 * evenly: a hangar's bay with a full Drone rack flies six.
 */
const PADS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  2: [[4, 3], [4, 6]],
  3: [[4, 2], [4, 5], [4, 8]],
  4: [[2, 3], [6, 3], [2, 7], [6, 7]],
  5: [[2, 2], [6, 2], [4, 5], [2, 8], [6, 8]],
  6: [[2, 2], [6, 2], [2, 5], [6, 5], [2, 8], [6, 8]],
};
const PAD_COUNTS = Object.keys(PADS).map(Number);

/** A pad's size: big while there are two, smaller for more. */
const padH = (n: number) => (n === 2 ? 3 : 2);

/** Where the parked drones' lights are on a drone bay's picture of `n` pads: each pad's middle across, its middle row (a big pad's) or top row. */
export function padLights(n: number): [number, number][] {
  return PADS[n]!.map(([x, y]) => [x + 1, y + padH(n) - 2]);
}

/**
 * A module's texture key: `tr_<id>`, and for a drone bay as fitted, `tr_<id>_<drones>`, its picture with
 * a pad for each drone it flies (2 to 6; a count outside that draws as the nearest).
 */
export function moduleKey(def: ModuleDef): string {
  return isDroneBay(def) ? `tr_${def.id}_${Math.min(6, Math.max(2, def.drones))}` : `tr_${def.id}`;
}

/**
 * A drone bay's launch deck of `n` pads, sunk in its housing, and a drone parked on each pad, its light
 * the kind's (it shows a whole bay: lost drones and the ones out flying are not taken off it).
 */
function droneDeck(n: number, light: string, extra?: (p: LitPainter, lights: [number, number][]) => void): LitPicture {
  return module((p) => {
    const { w: mw, h: mh } = p;
    const deck = T.module - S.well;
    const ph = padH(n);
    const lights = padLights(n);
    housing(p);
    p.rect(2, 2, mw - 4, mh - 4, PAL.steelDark, deck);
    // A pad down the middle has a stripe across the deck through it (two abreast have none: it would join them).
    for (const [x, ly] of lights) if (x === Math.floor(mw / 2)) p.markRect(3, ly, mw - 6, 1, STEEL);
    PADS[n]!.forEach(([x, y], i) => {
      p.rect(x, y, 3, ph, STEEL, deck + T.load);
      p.px(lights[i]![0], lights[i]![1], light, deck + T.load + 0.2);
    });
    extra?.(p, lights);
    round(p);
  });
}

/** The BFR's cradle: two saddles on a launch rail and, while it is aboard, the rocket lying in them, white with its nose forward and its fins over the rear saddle. Spent: the bare rail and saddles, scorched where it lit. */
function cradle(aboard: boolean): LitPicture {
  return module((p) => {
    const { w: mw, h: mh } = p;
    const cy = Math.floor(mh / 2);
    housing(p);
    p.rect(1, cy - 1, mw - 2, 2, PAL.steelDark, T.module + 0.2);
    for (const x of [2, mw - 4]) {
      p.rect(x, 2, 2, mh - 4, PAL.outline, T.module + T.load - 0.2);
      p.rect(x, 3, 1, mh - 6, STEEL, T.module + T.load - 0.2);
    }
    if (!aboard) {
      p.rect(1, cy - 2, 2, 4, PAL.ash, T.module - 0.2);
      p.mark(1, cy - 1, PAL.ember);
      return round(p);
    }
    const rocket = T.module + T.load * 2;
    p.rect(1, cy - 3, 2, 6, PAL.outline, rocket - 0.4);
    p.px(1, cy - 2, STEEL, rocket - 0.2);
    p.px(1, cy + 1, STEEL, rocket - 0.2);
    p.rect(1, cy - 2, mw - 2, 4, PAL.outline, rocket - 0.4);
    p.rect(2, cy - 1, mw - 5, 2, PAL.tankWhite, rocket);
    p.rect(mw - 3, cy - 1, 2, 2, PAL.enemy, rocket - 0.2);
    p.mark(5, cy, PAL.enemy);
    round(p);
  });
}

/** The modules a bay can hold, whole (`tr_<id>`), as the old art's were: each with its stub's seed. */
const MODULES: [id: string, draw: () => LitPicture, seed: number, holes: number][] = [
  // A box of tubes, their mouths sunk in it, warheads facing forward.
  [
    'missilePod',
    () =>
      module((p) => {
        housing(p);
        for (let y = 2; y < p.h - 2; y += 3) {
          p.rect(2, y, p.w - 4, 2, PAL.steelDark, T.module - S.well);
          p.mark(p.w - 3, y, PAL.amber);
          p.mark(p.w - 3, y + 1, PAL.ember);
        }
        round(p);
      }),
    51,
    0.15,
  ],
  // One big white missile lying on its rail, a second beside it, red noses forward.
  [
    'missileErector',
    () =>
      module((p) => {
        housing(p);
        const lane = Math.floor((p.h - 4) / 2);
        for (const y of [2, 2 + lane]) {
          p.rect(2, y, p.w - 4, lane - 1, PAL.outline, T.module + 0.2);
          p.rect(3, y + 1, p.w - 7, Math.max(1, lane - 3), PAL.tankWhite, T.module + T.load);
          p.rect(p.w - 4, y + 1, 2, Math.max(1, lane - 3), PAL.enemy, T.module + T.load - 0.2);
        }
        round(p);
      }),
    56,
    0.2,
  ],
  // A squat armored crate with hazard striping and a loading hatch, its seam down the middle.
  [
    'ammoBunker',
    () =>
      module((p) => {
        housing(p);
        for (let x = 1; x < p.w - 1; x++) {
          const c = x % 4 < 2 ? PAL.amber : PAL.steelDark;
          p.mark(x, 2, c);
          p.mark(x, p.h - 3, c);
        }
        p.rect(3, 4, p.w - 6, p.h - 8, STEEL, T.module + 0.3);
        p.rect(Math.floor(p.w / 2), 4, 1, p.h - 8, PAL.steelDark, T.module + 0.3 - S.seam);
        round(p);
      }),
    52,
    0.25,
  ],
  // A glowing core rising between cooling fins.
  [
    'auxGenerator',
    () =>
      module((p) => {
        housing(p);
        for (let x = 2; x < p.w - 2; x += 2) {
          p.rect(x, 2, 1, 2, PAL.steelDark, T.module + S.band);
          p.rect(x, p.h - 4, 1, 2, PAL.steelDark, T.module + S.band);
        }
        const core = (x: number, y: number) => T.module + 0.6 * dome(1 - Math.hypot(x + 0.5 - p.w / 2, y + 0.5 - p.h / 2) / 2.6);
        p.disc(p.w / 2, p.h / 2, 2.6, PAL.glowDim, core);
        p.disc(p.w / 2, p.h / 2, 1.4, PAL.glow, core);
        round(p);
      }),
    53,
    0.15,
  ],
  ['bfrCradle', () => cradle(true), 62, 0.2],
];

/**
 * The drone bays, each drawn once for every count of drones it can fly (`PADS`), under `moduleKey`'s
 * names: the same deck, the kind told by its drones' light (repair cyan, sentinel amber, hunter red) and
 * its kit. The sentinels' tracking dish stands between the pads where it covers no drone (with three or
 * five, a drone is parked where it stands, so there is none). No rack of rounds on the hunters': they
 * carry none (Dec 29, 2026).
 */
const DRONE_BAYS: [id: 'droneBay' | 'sentinelBay' | 'hunterBay', light: string, kit: ((p: LitPainter, lights: [number, number][]) => void) | undefined, seed: number][] = [
  ['droneBay', PAL.glow, undefined, 55],
  [
    'sentinelBay',
    PAL.amber,
    (p, lights) => {
      const [x, y] = [Math.floor(p.w / 2) - 1, Math.floor(p.h / 2) - 1];
      if (lights.some(([lx, ly]) => lx >= x && lx < x + 3 && ly >= y && ly < y + 2)) return;
      p.rect(x, y, 3, 2, STEEL, T.module - S.well + T.load);
      p.mark(x + 1, y, PAL.amberHot);
    },
    58,
  ],
  ['hunterBay', PAL.bad, undefined, 59],
];

function trailerParts(): Entry[] {
  const out: Entry[] = [];
  for (const def of TRAILERS) {
    const art = trailerArt(def);
    const b = bed(def);
    // The burnt-out bed is left lying on the ground where it blew, the treads gone from under it.
    const burnt = derive(stub(b, 54, Infinity, 0.3), (_x, _y, c, z) => [c, z - T.track]);
    out.push([art.body, b], [`${art.body}_stub`, burnt], [art.tread, Array.from({ length: BH.tread.frames }, (_, f) => treadFrame(f, art.treadW, TR.tread.h, { ...S, track: T.track }))]);
  }
  out.push([
    'tr_bar',
    paint(TR.bar.w, TR.bar.h, (p) => {
      p.rect(0, 0, p.w, p.h, PAL.outline, T.bar - 0.5);
      p.rect(0, 1, p.w - 1, 1, STEEL, T.bar);
      p.rect(p.w - 2, 0, 2, p.h, PAL.steelDark, T.bar + 0.2);
    }),
  ]);
  // An empty bay: its lip the bed's edge, its floor a deck of plates with dark seams between.
  out.push([
    'tr_empty',
    module((p) => {
      p.rect(0, 0, p.w, p.h, PAL.outline, T.bed - T.bay);
      p.rect(1, 1, p.w - 2, p.h - 2, PAL.steelDark, 0.35);
      for (let y = 2; y < p.h - 2; y += 3) p.rect(2, y, p.w - 4, 1, PAL.outline, 0.1);
    }),
  ]);
  for (const [id, draw, seed, holes] of MODULES) {
    const m = draw();
    out.push([`tr_${id}`, m], [`tr_${id}_stub`, stub(m, seed, Infinity, holes)]);
  }
  for (const [id, light, kit, seed] of DRONE_BAYS) {
    for (const n of PAD_COUNTS) {
      const m = droneDeck(n, light, kit);
      out.push([`tr_${id}_${n}`, m], [`tr_${id}_${n}_stub`, stub(m, seed, Infinity, 0.15)]);
    }
  }
  out.push(['tr_bfrCradle_empty', cradle(false)]);
  // A jettisoned trailer's warning light: a lamp on the bed (its view rides it there).
  out.push(['tr_light', paint(2, 2, (p) => p.rect(0, 0, 2, 2, PAL.bad, T.lamp))]);
  return out;
}

// ── The drones ───────────────────────────────────────────────────────────────────────────────

/**
 * A drone's sheet (two frames: the rotors swept one way, then the other), as the old `droneSheet`:
 * an X-frame with a rotor at each tip and a hub with the kind's light in the middle, `trim` adding
 * the kind's own, and a dark outline round it all; in the air, its underside at `D.under`.
 */
function droneSheet(light: string, trim: (put: (x: number, y: number, col: string, z: number) => void, c: number) => void): LitPicture[] {
  const ds = DRONE.size;
  const c = (ds - 1) / 2;
  const diag = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
  return [0, 1].map((f) =>
    paint(ds, ds, (p) => {
      const px = new Map<string, [string, number]>();
      const put = (x: number, y: number, col: string, z: number) => px.set(`${x},${y}`, [col, z]);
      for (let i = 1; i < c - 1; i++) for (const [sx, sy] of diag) put(c + sx * i, c + sy * i, STEEL, D.arm);
      for (const [sx, sy] of diag) {
        const [rx, ry] = [c + sx * (c - 1), c + sy * (c - 1)];
        const sweep =
          f === 0
            ? [[-1, 0], [0, 0], [1, 0]]
            : [[0, -1], [0, 0], [0, 1]];
        for (const [dx, dy] of sweep) put(rx + dx!, ry + dy!, dx === 0 && dy === 0 ? STEEL : PAL.glowDim, dx === 0 && dy === 0 ? D.rotor : D.blade);
      }
      for (let y = c - 1; y <= c + 1; y++) for (let x = c - 1; x <= c + 1; x++) put(x, y, STEEL, D.hub);
      put(c, c, light, D.light);
      trim(put, c);
      for (const key of px.keys()) {
        const [x, y] = key.split(',').map(Number) as [number, number];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          if (!px.has(`${x + dx},${y + dy}`)) p.px(x + dx, y + dy, PAL.outline, D.outline);
        }
      }
      for (const [key, [col, z]] of px) {
        const [x, y] = key.split(',').map(Number) as [number, number];
        p.px(x, y, col, z);
      }
      p.hollow(D.under);
    }),
  );
}

function drones(): Entry[] {
  return [
    ['drone', droneSheet(PAL.glow, () => {})],
    // A sentinel's lens ring round its hub.
    [
      'drone_sentinel',
      droneSheet(PAL.amber, (put, c) => {
        for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) put(c + dx, c + dy, PAL.amber, D.blade);
      }),
    ],
    // A hunter's gun out the front.
    [
      'drone_hunter',
      droneSheet(PAL.bad, (put, c) => {
        put(c + 2, c, STEEL, D.blade);
        put(c + 3, c, STEEL, D.blade);
      }),
    ],
  ];
}

export const FAMILY: LitFamily = {
  id: 'addons',
  title: 'Add-ons, the trailer, and drones',
  pictures: () => [...hullParts(), ...trailerParts(), ...drones()],
  pending: [],
  exempt: {
    drone_shadow: 'a painted shadow: the light throws the drone’s own',
  },
};
