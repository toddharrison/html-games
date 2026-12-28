import { describe, expect, it, vi } from 'vitest';
import { ENEMIES } from '../../../src/content/enemies';
import { litPicture, type LitPicture } from '../../../src/render/lit';
import { matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { oldArt } from '../../../src/render/lit/old';
import { FAMILY } from '../../../src/render/lit/vehicles';
import { ENEMY_ART, HEDGEHOG, WALKER } from '../../../src/render/oldPictures/placeholder';
import { ENEMY_TONES, hexOf, noCyan, opaque, top, withTone } from './support';

/** The enemy's vehicles as lit pictures (render/lit/vehicles.ts): what is particular to them. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** What the family was to redraw: every old texture these name (its first `pending` list). */
const OWN = ['ht_*', 'apc_*', 'siege_*', 'mpost_*', 'ml_*', 'radar_*', 'haul_*', 'layer_*', 'guntruck_*', 'hover_*', 'bombtruck_*', 'walker_*', 'pd_mount', 'pd_laser_mount', 'hedgehog_*', 'scorcher_*', 'gen_bars_*'];
const oldKeys = [...oldArt().keys()].filter((k) => OWN.some((pattern) => matches(pattern, k)));
/** Drawn only as lit pictures, no old picture behind them: the scrambler's (SPEC §7.15; tests/render/scrambler.test.ts). */
const LIT_ONLY = ['scrambler_body', 'scrambler_wreck', 'scrambler_mast'];
const pic = (key: string): LitPicture => litPicture(key)!;

/** Each vehicle kind of the family, by enemy id, and its heights' group. */
const KINDS = {
  heavyTank: HEIGHTS.heavyTank,
  apc: HEIGHTS.apc,
  missileLauncher: HEIGHTS.missileLauncher,
  mobileRadar: HEIGHTS.mobileRadar,
  scrambler: HEIGHTS.scrambler,
  siegeTank: HEIGHTS.siegeTank,
  twinSiegeTank: HEIGHTS.siegeTank,
  barrageTank: HEIGHTS.siegeTank,
  mobilePost: HEIGHTS.mobilePost,
  hauler: HEIGHTS.hauler,
  mineLayer: HEIGHTS.mineLayer,
  gunTruck: HEIGHTS.gunTruck,
  hovercraft: HEIGHTS.hovercraft,
  bombTruck: HEIGHTS.bombTruck,
  spiderWalker: HEIGHTS.spiderWalker,
  hedgehog: HEIGHTS.hedgehog,
  scorcher: HEIGHTS.scorcher,
} as const;
type Kind = keyof typeof KINDS;
const kinds = Object.keys(KINDS) as Kind[];
/** Where a kind's extra turrets stand: the units' own, but the Hedgehog's mounts where its picture puts them (the unit is the sim's to add; its pivots are pinned against the sim's word in tests/render/hedgehog.test.ts). */
const pivotsOf = (id: Kind) => (id === 'hedgehog' ? HEDGEHOG.mounts : (ENEMIES[id].turrets ?? []).map((t) => t.pivot));

/** The walker's carapace in its pictures: a disc of radius 5 about the middle. */
const carapace = (i: number) => Math.hypot((i % WALKER.body) + 0.5 - WALKER.body / 2, Math.floor(i / WALKER.body) + 0.5 - WALKER.body / 2) <= 5;
const WALKING = ['walker_body', 'walker_step_a', 'walker_step_b'];

describe('the enemy’s vehicles as lit pictures', () => {
  it('hold a picture for every key the old art has for them, and none the old art lacks', () => {
    expect(FAMILY.pending).toEqual([]);
    // 40, and 7 since the Hedgehog (body, wreck, its two mounts) and the Scorcher (body, wreck, projector).
    expect(oldKeys.length).toBe(49);
    for (const key of oldKeys) expect(litPicture(key), key).toBeDefined();
    expect(FAMILY.pictures!().map(([key]) => key).sort()).toEqual([...oldKeys, ...LIT_ONLY].sort());
    for (const key of LIT_ONLY) expect(oldArt().has(key), key).toBe(false);
  });

  it('cover every texture each kind is drawn with: body, turrets, wreck, the APC’s ramp, the walker’s steps, the point defense', () => {
    for (const id of kinds) {
      const art = ENEMY_ART[id];
      const want = [art.body, art.turret?.key, art.wreck, art.ramp, art.pd?.key ?? (art.pd ? 'pd_mount' : undefined), ...(art.extra ?? []).map((t) => t.key), ...(art.gait?.frames ?? [])];
      for (const key of want.filter((k): k is string => !!k)) expect(litPicture(key), `${id}: ${key}`).toBeDefined();
    }
  });

  it('keep the old pictures’ footprints: every pixel painted is one the old art paints, and every one it paints', () => {
    const wrong: string[] = [];
    for (const key of oldKeys) {
      const [mine, old] = [pic(key), oldArt().get(key)!];
      if (mine.w !== old.w || mine.h !== old.h) wrong.push(`${key}: size`);
      else if (opaque(mine).join() !== opaque({ w: old.w, h: old.h, rgba: old.rgba }).join()) wrong.push(key);
    }
    expect(wrong).toEqual([]);
  });

  it('stand each turret, facing ahead on its pivot, over the hull under it, and each wreck lower than the body it was', () => {
    for (const id of kinds) {
      const art = ENEMY_ART[id];
      const body = pic(art.body);
      expect(top(pic(art.wreck!)), `${id}’s wreck`).toBeLessThan(top(body));
      const turrets = [
        ...(art.turret ? [{ ...art.turret, x: 0, y: 0 }] : []),
        ...(art.extra ?? []).map((t, i) => ({ ...t, x: pivotsOf(id)[i]!.x, y: pivotsOf(id)[i]!.y })),
      ];
      for (const t of turrets) {
        const turret = pic(t.key);
        let under = 0;
        for (const i of opaque(turret)) {
          // Where this turret pixel lies on the body's picture.
          const bx = Math.floor(body.w / 2 + t.x - t.pivotX + (i % turret.w) + 0.5);
          const by = Math.floor(body.h / 2 + t.y - turret.h / 2 + Math.floor(i / turret.w) + 0.5);
          if (bx < 0 || by < 0 || bx >= body.w || by >= body.h) continue;
          const z = body.height[by * body.w + bx]!;
          if (z >= turret.height[i]!) under++;
        }
        expect(under, `${id}: ${t.key} sunk into its hull`).toBe(0);
      }
    }
  });

  it('walk the walker on three body frames that stand alike: its carapace the same in each, only the legs moved', () => {
    const [still, ...steps] = WALKING.map(pic);
    for (const [k, step] of steps.entries()) {
      for (let i = 0; i < still!.w * still!.h; i++) {
        if (!carapace(i)) continue;
        expect(step.height[i], `${WALKING[k + 1]} ${i}`).toBe(still!.height[i]);
        expect(step.under![i], `${WALKING[k + 1]} ${i}`).toBe(still!.under![i]);
      }
      expect(top(step)).toBe(top(still!));
      expect(opaque(step).join(), WALKING[k + 1]).not.toBe(opaque(still!).join());
    }
  });

  it('leave open air under the walker’s carapace alone: not its legs, not its wreck, nothing else, no gun barrel', () => {
    for (const key of oldKeys) {
      const p = pic(key);
      if (!WALKING.includes(key)) {
        expect(p.under, key).toBeUndefined();
        continue;
      }
      for (const i of opaque(p)) expect(p.under![i], `${key} ${i}`).toBeCloseTo(carapace(i) ? HEIGHTS.spiderWalker.under : 0, 5);
      // Light passes under the body between its legs: the underside clear of a soldier on the ground.
      expect(HEIGHTS.spiderWalker.under).toBeGreaterThan(HEIGHTS.soldier.corner);
    }
  });

  it('stand the small vehicles half as tall again as life, the middle ones a quarter, and the siege tank and the mobile post at life; the bigger still the taller', () => {
    const scale: Record<Kind, number> = { heavyTank: 1.25, apc: 1.25, hauler: 1.25, hedgehog: 1.25, missileLauncher: 1.5, mobileRadar: 1.5, scrambler: 1.5, mineLayer: 1.5, gunTruck: 1.5, hovercraft: 1.5, bombTruck: 1.5, spiderWalker: 1.5, scorcher: 1.5, siegeTank: 1, twinSiegeTank: 1, barrageTank: 1, mobilePost: 1 };
    for (const id of kinds) expect(KINDS[id].scale, id).toBe(scale[id]);
    // Exaggerated as the light tank is: about its size or smaller, half as tall again.
    const area = (key: string) => opaque(pic(key)).length;
    for (const id of kinds) if (scale[id] === 1.5 && id !== 'spiderWalker') expect(area(ENEMY_ART[id].body), id).toBeLessThanOrEqual(area('lt_body') * 1.1);
    expect(HEIGHTS.lightTank.hull / 1.5).toBeCloseTo(3, 5);
    // The big ones at life still stand taller than the heavy tank, and it than the light tank.
    expect(top(pic('siege_turret'))).toBeGreaterThan(top(pic('ht_turret')));
    expect(top(pic('ht_turret'))).toBeGreaterThan(top(pic('lt_turret')));
    expect(top(pic('siege_body'))).toBeGreaterThan(top(pic('ht_body')));
    // Nothing over the laser tower's head, the tallest thing the enemy has.
    for (const key of [...oldKeys, ...LIT_ONLY]) expect(top(pic(key)), key).toBeLessThan(HEIGHTS.laserTower.head);
  });

  it('stand a point-defense mount on nothing, each carrier saying how high it rides it', () => {
    for (const key of ['pd_mount', 'pd_laser_mount']) expect(top(pic(key)), key).toBeLessThan(HEIGHTS.apc.deck);
    const carriers = kinds.filter((id) => ENEMY_ART[id].pd && ENEMIES[id].pointDefense);
    expect(Object.keys(HEIGHTS.pdRide).sort()).toEqual([...carriers].sort());
    expect(HEIGHTS.pdRide.apc).toBe(HEIGHTS.apc.deck);
  });

  it('put each in the enemy’s colours and none in the player’s: rust red the commonest colour of every living hull and turret but its outline and tracks, no red left on a wreck', () => {
    // The Scorcher's pilot light is the enemy's flame blue, as the engines' flamer's is (tests/render/lit/trains.test.ts).
    for (const key of oldKeys.filter((k) => k !== 'scorcher_gun')) expect(noCyan(pic(key)), key).toBe(true);
    const red = new Set<string>([ENEMY_TONES.enemy, ENEMY_TONES.enemyDark]);
    /** The outline, and the tread and its links. */
    const besides = new Set(['#12161a', '#2a1d1a', '#3a4047']);
    for (const id of kinds) {
      const art = ENEMY_ART[id];
      for (const key of [art.body, art.turret?.key, ...(art.extra ?? []).map((t) => t.key)]) {
        // The radar's dish and the gun truck's ring mount are steel, as they were; the scrambler's mast is steel too.
        if (!key || key === 'radar_dish' || key === 'guntruck_turret' || key === 'scrambler_mast') continue;
        const [first] = [...hexOf(pic(key)).colors].filter(([c]) => !besides.has(c)).sort((a, b) => b[1] - a[1]);
        // The hauler's cargo box is concrete: there the red is the cab's, its next colour.
        if (key === 'haul_body') expect(withTone(pic(key), ENEMY_TONES.enemy), key).toBeGreaterThan(40);
        else expect(red.has(first![0]), `${key}: ${first![0]}`).toBe(true);
      }
      expect(withTone(pic(art.wreck!), ENEMY_TONES.enemy), `${id}’s wreck`).toBe(0);
      expect(hexOf(pic(art.wreck!)).colors.get('#d8662a') ?? 0, `${id}’s embers`).toBeGreaterThan(0);
    }
  });
});
