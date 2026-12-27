import { describe, expect, it, vi } from 'vitest';
import { ADDONS, type TrailerAddon } from '../../../src/content/addons';
import { LIGHT } from '../../../src/content/tuning';
import type { LitPicture } from '../../../src/render/lit';
import { FAMILY } from '../../../src/render/lit/addons';
import { matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { oldArt, oldPicture } from '../../../src/render/lit/old';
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

/** What the family was to redraw: every old picture these name, frame by frame. */
const PATTERNS = ['bh_plow*', 'bh_hitch', 'bh_panel*', 'bh_radome*', 'bh_sponson', 'am_*', 'tr_*', 'drone', 'drone_sentinel', 'drone_hunter'];
const OLD = [...oldArt()]
  .filter(([key]) => PATTERNS.some((pattern) => matches(pattern, key)))
  .flatMap(([key, tex]) => (tex.frames.size ? [...tex.frames.keys()].map((f) => ({ name: `${key}#${f}`, key, frame: f as string | undefined })) : [{ name: key, key, frame: undefined }]));

const B = HEIGHTS.behemoth;
const T = HEIGHTS.trailer;
const D = HEIGHTS.drone;
const TRAILERS = Object.values(ADDONS).filter((a): a is TrailerAddon => a.kind === 'trailer');
const CHARRED = new Set(['#0c0a09', '#1d1916', '#2b2521', '#3d342e', '#d8662a']);

describe('the add-ons, the trailer, and the drones as lit pictures', () => {
  it('redraw every old picture they own, frame by frame, and nothing the old art lacks: the pending list is empty, and the drones’ painted shadow is left', () => {
    expect(FAMILY.pending).toEqual([]);
    expect(OLD.filter(({ name }) => !OWN.has(name)).map(({ name }) => name)).toEqual([]);
    const names = new Set(OLD.map(({ name }) => name));
    expect([...OWN.keys()].filter((n) => !names.has(n))).toEqual([]);
    expect(Object.keys(FAMILY.exempt)).toEqual(['drone_shadow']);
    expect(OWN.has('drone_shadow')).toBe(false);
  });

  it('draw each picture where the old one is: every pixel painted where the old art paints one, and no other', () => {
    const wrong: string[] = [];
    for (const { name, key, frame } of OLD) {
      const [mine, old] = [pic(name), oldPicture(oldArt().get(key)!, frame)!];
      if (mine.w !== old.w || mine.h !== old.h) wrong.push(`${name}: ${mine.w}x${mine.h}, old ${old.w}x${old.h}`);
      else if (opaque(mine).join() !== opaque(old).join()) wrong.push(name);
    }
    expect(wrong).toEqual([]);
  });

  it('char a wreck and set it lower than the whole part: every pixel burnt metal or an ember', () => {
    const wrecks = ['bh_plow', 'bh_radome', ...['missilePod', 'missileErector', 'ammoBunker', 'auxGenerator', 'droneBay', 'sentinelBay', 'hunterBay', 'bfrCradle'].map((id) => `tr_${id}`)];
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
    for (const id of ['missilePod', 'missileErector', 'ammoBunker', 'auxGenerator', 'droneBay', 'sentinelBay', 'hunterBay', 'bfrCradle', 'bfrCradle_empty']) {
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
});
