import { describe, expect, it, vi } from 'vitest';
import { addonsFromUrl, trailerFromUrl, wearFromUrl, weaponsFromUrl } from '../../src/config';
import { ADDONS } from '../../src/content/addons';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { drawProfile, onHull, PROFILE_BOX, PROFILE_ORIGIN, type ProfileFrame } from '../../src/render/depotProfile';
import type { Box } from '../../src/render/depotProfile/raster';
import { hullArt } from '../../src/render/hulls';
import { CHAR_W, LINE_H } from '../../src/render/textLayout';
import { applyWear, practiceBehemoth } from '../../src/sim/practice';
import type { BehemothSnapshot } from '../../src/sim/run';

/** The depot's profile, the exploded view (render/depotProfile/): every part the depot needs, each clear of every other, on every hull. */

// Each hull's layout is in its art (render/hulls/), whose battle view needs Phaser's constants.
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

const HULLS = Object.keys(CHASSIS) as ChassisId[];

/** A stand-in for Phaser's Graphics: notes whether white (the picked part's color) was used, and counts the calls. */
function recorder() {
  const seen = { white: false, calls: 0 };
  const g: object = new Proxy(
    {},
    {
      get: (_, name) =>
        (...args: unknown[]) => {
          seen.calls++;
          if (name === 'fillStyle' && args[0] === 0xffffff) seen.white = true;
          return g;
        },
    },
  );
  return { g: g as never, seen };
}

function state(query: string, chassis: ChassisId = 'class2'): BehemothSnapshot {
  const p = new URLSearchParams(query);
  const s = practiceBehemoth({ chassis, addons: addonsFromUrl(p), bays: trailerFromUrl(p), weapons: weaponsFromUrl(p), shells: {}, grades: {}, mods: {} });
  applyWear(s, wearFromUrl(p));
  return s;
}

const draw = (s: BehemothSnapshot, f: Partial<ProfileFrame> = {}, g = recorder().g) =>
  drawProfile(g, s, PROFILE_ORIGIN.x, PROFILE_ORIGIN.y, { selected: null, hover: null, fits: new Set(), time: 0, ...f });
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (b: Box) => b.x >= PROFILE_BOX.x && b.y >= PROFILE_BOX.y && b.x + b.w <= PROFILE_BOX.x + PROFILE_BOX.w && b.y + b.h <= PROFILE_BOX.y + PROFILE_BOX.h;

/** The three standard depot states (FEATURES §10 "The depot's profile"): the query strings of their practice URLs. */
const STANDARD = {
  stock: 'seed=5&depot=2',
  full: 'seed=5&depot=6&addons=all&trailer=sentinelBay,hunterBay,bfrCradle,missileErector',
  damaged:
    'seed=5&depot=6&addons=all&trailer=sentinelBay,hunterBay,bfrCradle,droneBay&wear=treads:55,sensors:10,fireControl:0,magazine:45,reactor:12,armor:40,ammo:0,outerTreads:0,weapons:12,addons:0,trailer:50,modules:40',
} as const;

/** Every part the depot needs clicked in each: the stock hull's, and with every add-on and a four-bay trailer, all of them. */
const STOCK_PARTS = ['fireControl', 'flankL', 'flankR', 'magazine', 'pd', 'prow', 'reactor', 'sensors', 'spine', 'treads', 'turret'];
const ALL_PARTS = [...STOCK_PARTS, 'bay0', 'bay1', 'bay2', 'bay3', 'blowoutPanels', 'coax', 'dorsalRing', 'ecmSuite', 'outerTreads', 'ramPlow', 'sponsonL', 'sponsonR', 'superTrailer', 'twinTurret'].sort();
const EXPECTED: Record<keyof typeof STANDARD, string[]> = { stock: STOCK_PARTS, full: ALL_PARTS, damaged: ALL_PARTS };

/** Every part the depot needs on any hull: the core parts, every slot, every add-on with a part of its own (the trailer's frame too), every trailer bay, and every deck bay. */
function needed(s: BehemothSnapshot): string[] {
  const ids = new Set(['reactor', 'magazine', 'sensors', 'fireControl', 'treads']);
  for (const h of s.hardpoints) ids.add(h.slot);
  for (const a of s.addons) if (ADDONS[a.id].kind !== 'mount') ids.add(a.id);
  s.trailer?.bays.forEach((_, i) => ids.add(`bay${i}`));
  s.deck?.forEach((_, i) => ids.add(`deck${i}`));
  return [...ids].sort();
}

describe("the depot's profile", () => {
  it('the standard states have what they say: every add-on and the new modules, and wear at each level', () => {
    const full = state(STANDARD.full);
    expect(full.addons.map((a) => a.id)).toContain('ecmSuite');
    expect(full.trailer!.bays.map((b) => b?.module)).toEqual(['sentinelBay', 'hunterBay', 'bfrCradle', 'missileErector']);
    expect(full.hardpoints.every((h) => h.weapon !== null)).toBe(true);
    const damaged = state(STANDARD.damaged);
    expect(damaged.fireControl).toBe(0);
    expect(damaged.hardpoints.find((h) => h.slot === 'turret')!.hp).toBeGreaterThan(0);
    expect(damaged.addons.find((a) => a.id === 'ecmSuite')!.hp).toBe(0);
    expect(damaged.trailer!.bays[0]!.hp).toBeLessThan(35);
  });

  for (const [name, query] of Object.entries(STANDARD) as [keyof typeof STANDARD, string][]) {
    it(`the Class II's parts in the ${name} state are the ones listed`, () => {
      expect(draw(state(query)).parts.map((p) => p.id).sort()).toEqual(EXPECTED[name]);
      expect(needed(state(query))).toEqual(EXPECTED[name]);
    });
  }

  for (const [hull, [name, query]] of HULLS.flatMap((h) => Object.entries(STANDARD).map((e) => [h, e] as const))) {
    it(`offers every part the depot needs in the ${name} state of the ${hull}, every part and label inside the drawing box`, () => {
      const s = state(query, hull);
      const drawn = draw(s, { selected: 'turret', hover: 'reactor', time: 1.5 });
      expect(drawn.parts.map((p) => p.id).sort()).toEqual(needed(s));
      for (const p of drawn.parts) expect(inside(p.box), `${p.id} at ${JSON.stringify(p.box)}`).toBe(true);
      for (const l of drawn.labels) {
        const w = l.text.length * CHAR_W;
        const x = l.align === 'center' ? l.x - w / 2 : l.align === 'right' ? l.x - w : l.x;
        expect(inside({ x, y: l.y, w, h: LINE_H }), `label ${l.text}`).toBe(true);
      }
      // The hull picks the armor in the middle of the machine, and nowhere in the box's top corner.
      const shell = hullArt(hull).profile.layout.hull;
      const mid = (k: 0 | 1) => Math.round(shell.reduce((n, p) => n + p[k], 0) / shell.length);
      expect(onHull(s, mid(0), mid(1))).toBe(true);
      expect(onHull(s, PROFILE_BOX.x + PROFILE_BOX.w - 1, PROFILE_BOX.y)).toBe(false);
    });
  }

  const FITS = {
    stock: STANDARD.stock,
    full: 'addons=all&trailer=sentinelBay,hunterBay,bfrCradle,missileErector',
    threeBays: 'addons=all&trailer=missilePod,-,auxGenerator',
    twoBays: 'addons=all,trailer&trailer=droneBay,ammoBunker',
  };
  for (const [hull, [name, query]] of HULLS.flatMap((h) => Object.entries(FITS).map((e) => [h, e] as const))) {
    it(`no two pieces overlap (${hull}, ${name}), wherever one is picked`, () => {
      const s = state(query, hull);
      const ids = draw(s).parts.map((p) => p.id);
      for (const selected of [null, ...ids]) {
        const parts = draw(s, { selected }).parts;
        for (const p of parts) expect(inside(p.box), `${p.id} inside with ${selected} picked`).toBe(true);
        for (let i = 0; i < parts.length; i++) {
          for (let j = i + 1; j < parts.length; j++) expect(overlap(parts[i]!.box, parts[j]!.box), `${parts[i]!.id} and ${parts[j]!.id}, ${selected} picked`).toBe(false);
        }
      }
    });
  }

  it('the picked part lights white, also while the pointer rests on it', () => {
    const s = state(STANDARD.stock);
    const white = (f: Partial<ProfileFrame>) => {
      const r = recorder();
      draw(s, f, r.g);
      return r.seen.white;
    };
    expect(white({})).toBe(false);
    expect(white({ hover: 'turret' })).toBe(false);
    expect(white({ selected: 'turret', hover: 'turret' })).toBe(true);
    expect(white({ selected: 'armor' })).toBe(true);
  });

  it("shows the BFR on its cradle only while it's aboard", () => {
    const s = state(STANDARD.full);
    const loaded = recorder();
    draw(s, {}, loaded.g);
    const fired = structuredClone(s);
    fired.hardpoints.find((h) => h.slot === 'bay2')!.ammo = 0;
    const empty = recorder();
    draw(fired, {}, empty.g);
    expect(loaded.seen.calls).not.toBe(empty.seen.calls);
  });
});
