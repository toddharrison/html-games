import { describe, expect, it, vi } from 'vitest';
import { ADDONS, type TrailerAddon } from '../../../src/content/addons';
import { LIGHT } from '../../../src/content/tuning';
import type { LitPicture } from '../../../src/render/lit';
import { FAMILY, moduleKey, padLights } from '../../../src/render/lit/addons';
import { PAL } from '../../../src/render/palette';
import { newRun, restoreBehemoth } from '../../../src/sim/run';
import { matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { TR, trailerArt } from '../../../src/render/oldPictures/placeholder';
import { ENEMY_TONES, hexOf, opaque, top } from './support';

/** The add-ons, the trailer, and the drones as lit pictures (render/lit/addons.ts): what is particular to them. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const OWN = new Map(
  FAMILY.pictures!().flatMap(([key, pics]): [string, LitPicture][] =>
    pics instanceof Map ? [...pics].map(([f, p]) => [`${key}#${f}`, p]) : Array.isArray(pics) ? pics.map((p, f) => [`${key}#${f}`, p]) : [[key, pics as LitPicture]],
  ),
);
const pic = (name: string): LitPicture => {
  const p = OWN.get(name);
  if (!p) throw new Error(`no lit picture ${name}`);
  return p;
};

/** The family's own keys. */
const PATTERNS = ['bh_plow*', 'bh_hitch', 'bh_panel*', 'bh_radome*', 'bh_sponson', 'am_*', 'tr_*', 'drone', 'drone_sentinel', 'drone_hunter'];

const B = HEIGHTS.behemoth;
const T = HEIGHTS.trailer;
const D = HEIGHTS.drone;
const TRAILERS = Object.values(ADDONS).filter((a): a is TrailerAddon => a.kind === 'trailer');
const CHARRED = new Set(['#0c0a09', '#1d1916', '#2b2521', '#3d342e', '#d8662a']);
const DRONE_BAYS = ['droneBay', 'sentinelBay', 'hunterBay'] as const;
const COUNTS = [2, 3, 4, 5, 6];
/** Each drone bay's drones' light: a parked drone is a pixel of it. */
const LIGHT_OF = { droneBay: PAL.glow, sentinelBay: PAL.amber, hunterBay: PAL.bad } as const;
const lights = (p: LitPicture, id: keyof typeof LIGHT_OF) => hexOf(p).colors.get(LIGHT_OF[id]) ?? 0;

describe('the add-ons, the trailer, and the drones as lit pictures', () => {
  it('draw every picture of their own, frame by frame: the pending list is empty, and the drones’ painted shadow is left', () => {
    expect(FAMILY.pending).toEqual([]);
    // Each drone bay whole and wrecked at every count of drones from two to six.
    expect(OWN.size).toBe(53 + 3 * 5 * 2);
    expect([...OWN.keys()].filter((n) => !PATTERNS.some((pattern) => matches(pattern, n.split('#')[0]!)))).toEqual([]);
    expect(Object.keys(FAMILY.exempt)).toEqual(['drone_shadow']);
    expect(OWN.has('drone_shadow')).toBe(false);
  });

  it('char a wreck and set it lower than the whole part: every pixel burnt metal or an ember', () => {
    const wrecks = [
      'bh_plow',
      'bh_radome',
      ...['missilePod', 'missileErector', 'ammoBunker', 'auxGenerator', 'bfrCradle'].map((id) => `tr_${id}`),
      ...DRONE_BAYS.flatMap((id) => COUNTS.map((n) => `tr_${id}_${n}`)),
    ];
    for (const key of wrecks) {
      const [part, stub] = [pic(key), pic(`${key}_stub`)];
      expect([...hexOf(stub).colors.keys()].filter((c) => !CHARRED.has(c)), key).toEqual([]);
      for (const i of opaque(stub)) expect(stub.height[i]!, `${key} ${i}`).toBeLessThan(part.height[i]!);
    }
  });

  it('fly a drone with open air under all of it, its underside over the hull’s tallest part, its body a pixel or two thick', () => {
    for (const key of ['drone', 'drone_sentinel', 'drone_hunter']) {
      for (const f of [0, 1]) {
        const p = pic(`${key}#${f}`);
        expect(p.under, key).toBeDefined();
        for (const i of opaque(p)) {
          expect(p.under![i], `${key}#${f} ${i}`).toBe(D.under);
          expect(p.height[i]! - D.under, `${key}#${f} ${i}`).toBeGreaterThanOrEqual(1);
        }
        expect(top(p) - D.under).toBeLessThanOrEqual(2.5);
        expect(top(p)).toBeLessThan(LIGHT.top);
      }
    }
    expect(D.under).toBeGreaterThan(B.ring + B.dorsal);
  });

  it('have no open air under anything but the drones', () => {
    for (const [name, p] of OWN) if (!name.startsWith('drone')) expect(p.under, name).toBeUndefined();
  });

  it('stand a trailer as the hull stands, in kind: its bed over its treads, both lower than the hull’s; each bay sunk in the bed and a module proud of it', () => {
    expect(T.bed).toBeGreaterThan(T.track);
    expect(T.bed).toBeLessThan(B.deck);
    expect(T.track).toBeLessThan(B.track);
    for (const def of TRAILERS) {
      const art = trailerArt(def);
      const [bed, tread] = [pic(art.body), pic(`${art.tread}#0`)];
      expect(top(bed), def.id).toBeCloseTo(T.bed + T.coupling, 5);
      expect(top(tread), def.id).toBeCloseTo(T.track + B.link, 5);
      // Each bay is sunk to the bay's floor (a rib's seam cut into it, the bumper's end standing on it), all of the module's footprint.
      for (const b of def.bays) {
        for (let y = 0; y < bed.h; y++) {
          for (let x = 0; x < bed.w; x++) {
            if (Math.abs(x + 0.5 - (b.x + art.bodyW / 2)) >= TR.module.w / 2 || Math.abs(y + 0.5 - (b.y + TR.body.h / 2)) >= TR.module.h / 2) continue;
            expect([T.bay, T.bay - B.seam, T.bay + T.coupling].map((z) => Math.abs(bed.height[y * bed.w + x]! - z) < 1e-5), `${def.id} bay at ${b.x}: ${x}, ${y}`).toContain(true);
          }
        }
      }
      // The burnt-out bed lies on the ground.
      expect(top(pic(`${art.body}_stub`)), def.id).toBeLessThan(T.bed - T.track + T.coupling);
    }
    // A module stands on nothing (its view rides it on its bay's floor), proud of the bed when it does.
    for (const id of ['missilePod', 'missileErector', 'ammoBunker', 'auxGenerator', ...DRONE_BAYS.flatMap((d) => COUNTS.map((n) => `${d}_${n}`)), 'bfrCradle', 'bfrCradle_empty']) {
      expect(T.bay + top(pic(`tr_${id}`)), id).toBeGreaterThan(T.bed);
      expect(top(pic(`tr_${id}`)), id).toBeLessThan(T.bed);
    }
    // An empty bay's lip is level with the bed.
    expect(T.bay + top(pic('tr_empty'))).toBeCloseTo(T.bed, 5);
  });

  it('stand what bolts onto a hull as on the Class II’s deck: a panel proud of it, a sponson level with it, the radome over it, the plow over the prow’s tip', () => {
    const A = HEIGHTS.addons;
    // The panels lie half way out from the spine, where the deck is under 8.75.
    expect(A.panel).toBeGreaterThan((B.deck + B.spine) / 2 + 0.4);
    const open = pic('bh_panel_open');
    expect(Math.min(...opaque(open).map((i) => open.height[i]!))).toBeLessThan(B.deck);
    expect(top(pic('bh_sponson'))).toBe(B.deck);
    expect(top(pic('bh_radome'))).toBeGreaterThan(A.dome - 0.2);
    expect(top(pic('bh_radome'))).toBeLessThanOrEqual(A.dome);
    expect(A.collar).toBeGreaterThan(B.deck);
    expect(top(pic('bh_plow'))).toBeGreaterThan(B.prow);
  });

  it('stand the amphibious kit beside a tread pod: its float under the track, its brackets on it, the screw’s mouth sunk in its housing', () => {
    const A = HEIGHTS.addons;
    const floats = [...OWN.keys()].filter((n) => n.startsWith('am_float_'));
    // The Class II's and Carrier's two pods, the Lance's (both 24 long), the Dreadnought's two.
    expect(floats.sort()).toEqual(['am_float_18', 'am_float_36', 'am_float_52', 'am_float_58', 'am_float_78']);
    for (const name of floats) {
      const p = pic(name);
      const rows = (y: number) => opaque(p).filter((i) => Math.floor(i / p.w) === y).map((i) => p.height[i]!);
      expect(Math.max(...rows(1)), name).toBeLessThan(B.track);
      expect(Math.min(...rows(p.h - 1)), name).toBeGreaterThan(B.track);
    }
    const screw = pic('am_screw');
    expect(top(screw)).toBeCloseTo(A.screw, 5);
    expect(screw.height[2 * screw.w + 1]).toBeCloseTo(A.mouth, 5);
    expect(A.screw).toBeLessThan(B.track);
  });

  it('are the player’s: no picture’s main tone is the enemy’s red, and the steel is one gunmetal (the radome’s shell its own pale)', () => {
    const red = new Set<string>(Object.values(ENEMY_TONES));
    for (const [name, p] of OWN) {
      expect(red.has(hexOf(p).dominant), name).toBe(false);
      for (const c of ['#c9d6e0', '#4c5d6c', '#ffffff']) expect(hexOf(p).colors.has(c), `${name} ${c}`).toBe(false);
      if (!name.startsWith('bh_radome')) expect(hexOf(p).colors.has('#8fa4b6'), name).toBe(false);
    }
  });

  it('draw a drone bay with a pad and a parked drone for each drone it flies, as fitted: 2, 3, 5 on a trailer, 3, 5, 6 in a Carrier hangar, by rack level', () => {
    for (const id of DRONE_BAYS) {
      for (const n of COUNTS) {
        const p = pic(`tr_${id}_${n}`);
        expect(lights(p, id), `${id} ${n}`).toBe(n);
        // Each drone stands on its pad, every pad apart from every other.
        for (const [x, y] of padLights(n)) expect(p.height[y * p.w + x]!, `${id} ${n} at ${x},${y}`).toBeGreaterThan(T.module - B.well);
      }
      // Two: the two big pads every bay had before Dec 29, 2026, one behind the other.
      expect(padLights(2)).toEqual([
        [5, 4],
        [5, 7],
      ]);
      const trailer = (level: number) => restoreBehemoth(newRun(1, 'class2', ['trailer'], {}, [id], { grades: {}, mods: level ? { bay0: { rack: level } } : {} }).behemoth, 0, 0).trailer!.bays[0]!;
      const deck = (level: number) =>
        restoreBehemoth(newRun(1, 'carrier', [], {}, [], { grades: {}, mods: level ? { deck0: { rack: level } } : {} }, undefined, undefined, undefined, [id, null, null]).behemoth, 0, 0).deck[0]!;
      const shown = (bay: { def: Parameters<typeof moduleKey>[0] }) => lights(pic(moduleKey(bay.def)), id);
      expect([0, 1, 3].map((level) => shown(trailer(level))), id).toEqual([2, 3, 5]);
      expect([0, 2, 3].map((level) => shown(deck(level))), id).toEqual([3, 5, 6]);
    }
    // The other modules keep their one picture.
    expect(moduleKey(restoreBehemoth(newRun(1, 'class2', ['trailer'], {}, ['missilePod']).behemoth, 0, 0).trailer!.bays[0]!.def)).toBe('tr_missilePod');
  });

  it('stand the sentinels’ tracking dish between the pads where it covers no drone: with two, four, and six', () => {
    const dish = (n: number) => hexOf(pic(`tr_sentinelBay_${n}`)).colors.has(PAL.amberHot);
    expect(COUNTS.filter(dish)).toEqual([2, 4, 6]);
  });
});
