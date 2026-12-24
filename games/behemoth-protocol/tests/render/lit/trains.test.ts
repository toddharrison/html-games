import { describe, expect, it, vi } from 'vitest';
import { ENEMIES } from '../../../src/content/enemies';
import { TRAIN_CARS } from '../../../src/content/trainCars';
import { litPicture, type LitPicture } from '../../../src/render/lit';
import { matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { oldArt } from '../../../src/render/lit/old';
import { FAMILY, trainPictures } from '../../../src/render/lit/trains';
import { ENEMY_ART } from '../../../src/render/oldPictures/placeholder';
import { ENEMY_TONES, hexOf, noCyan, opaque, top } from './support';

/** The armored trains as lit pictures (render/lit/trains.ts): what is particular to them. */

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** What the family was to redraw (the howitzer's gun is the pit's). */
const OWN = ['train_*', 'rider_nest', 'flung_mine'];
const oldKeys = [...oldArt().keys()].filter((k) => OWN.some((p) => matches(p, k)) && k !== 'train_howitzer_gun');
const pic = (key: string): LitPicture => litPicture(key)!;
const trainEnemies = Object.values(TRAIN_CARS).map((c) => c.enemy);

describe('the armored trains as lit pictures', () => {
  it('have nothing left pending, and a picture for every key the old art has for them and none it lacks', () => {
    expect(FAMILY.pending).toEqual([]);
    expect(oldKeys.length).toBe(15 * 2 + 9);
    for (const key of oldKeys) expect(litPicture(key), key).toBeDefined();
    expect(trainPictures().map(([key]) => key).sort()).toEqual([...oldKeys].sort());
  });

  it('cover every texture each train enemy is drawn with: body, hulk, turrets, extra turrets, masked body', () => {
    for (const id of trainEnemies) {
      const art = ENEMY_ART[id];
      const want = [art.body, art.hulk, art.masked, art.turret?.key, ...(art.extra ?? []).map((t) => t.key)];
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

  it('stand each car’s turrets over the roof or ring under them, and each hulk lower than its car', () => {
    for (const id of trainEnemies) {
      const art = ENEMY_ART[id];
      const body = pic(art.body);
      expect(top(pic(art.hulk!)), `${id}’s hulk`).toBeLessThan(top(body));
      const turrets = [...(art.turret ? [{ ...art.turret, x: 0, y: 0 }] : []), ...(art.extra ?? []).map((t, i) => ({ ...t, ...ENEMIES[id].turrets![i]!.pivot }))];
      for (const t of turrets) {
        const turret = pic(t.key);
        let under = 0;
        for (const i of opaque(turret)) {
          const bx = Math.floor(body.w / 2 + t.x - t.pivotX + (i % turret.w) + 0.5);
          const by = Math.floor(body.h / 2 + t.y - turret.h / 2 + Math.floor(i / turret.w) + 0.5);
          if (bx < 0 || by < 0 || bx >= body.w || by >= body.h) continue;
          if (body.height[by * body.w + bx]! >= turret.height[i]!) under++;
        }
        expect(under, `${id}: ${t.key} sunk into its car`).toBe(0);
      }
    }
  });

  it('break every hulk down: no pixel higher than the car’s, the whole of it at most the wreck’s share of the car’s top', () => {
    for (const id of trainEnemies) {
      const [car, hulk] = [pic(ENEMY_ART[id].body), pic(ENEMY_ART[id].hulk!)];
      for (let i = 0; i < car.height.length; i++) expect(hulk.height[i]!, `${id} ${i}`).toBeLessThanOrEqual(car.height[i]! + 1e-6);
      expect(top(hulk)).toBeLessThanOrEqual(top(car) * HEIGHTS.trainWreck.ruin + 1e-6);
    }
  });

  it('stand the masked ambush car as a boxcar does: the very picture, over the gun deck it hides', () => {
    const art = ENEMY_ART.trainAmbushCar;
    expect(art.masked).toBe('train_boxcar');
    expect(top(pic('train_boxcar'))).toBeCloseTo(HEIGHTS.trainBox.roof, 0);
    expect(top(pic(art.body))).toBeLessThan(top(pic('train_boxcar')));
    expect(top(pic('train_ambush'))).toBeGreaterThan(HEIGHTS.trainAmbush.deck);
  });

  it('stand the engine tallest of the bodies (its stack and domes standing over its boiler) over its boiler, the box cars tall boxes, and the howitzer car’s well under its gun', () => {
    const E = HEIGHTS.trainEngine;
    expect(top(pic('train_engine'))).toBeGreaterThan(E.boiler);
    expect(E.stack).toBeGreaterThan(E.boiler);
    expect(E.stack).toBeGreaterThan(E.sand);
    for (const car of ['train_boxcar', 'train_troop', 'train_ammo']) {
      expect(top(pic(car)), car).toBeGreaterThan(HEIGHTS.behemoth.deck - 1.5);
      expect(top(pic(car)), car).toBeLessThan(E.boiler);
    }
    expect(HEIGHTS.trainDeck.well).toBeLessThan(HEIGHTS.howitzerGun.barrelEdge);
  });

  it('stand the riders’ nest on nothing, every car that carries riders saying how high its roof is', () => {
    expect(top(pic('rider_nest'))).toBeLessThan(2.5);
    for (const car of Object.values(TRAIN_CARS)) if (car.riders) expect(Object.keys(HEIGHTS.trainRide), car.id).toContain(car.id);
    for (const [id, roof] of Object.entries(HEIGHTS.trainRide)) expect(roof, id).toBeGreaterThan(HEIGHTS.trainBox.side);
  });

  it('give the enemy’s tones and none of the player’s cyan, every picture', () => {
    // The engine's flamer keeps its old pilot light, the torch's pale blue: one pixel, the old art's own.
    for (const key of oldKeys.filter((k) => k !== 'train_flamer')) expect(noCyan(pic(key)), key).toBe(true);
    for (const key of ['train_gun_turret', 'train_rack', 'train_biggun', 'train_auto_mount']) expect(hexOf(pic(key)).dominant, key).toBe(ENEMY_TONES.enemy);
    expect(hexOf(pic('train_rocket_rack')).colors.has(ENEMY_TONES.enemy)).toBe(true);
    for (const key of ['train_boxcar', 'train_troop', 'train_gun']) expect(hexOf(pic(key)).colors.has(ENEMY_TONES.enemy) || hexOf(pic(key)).colors.has(ENEMY_TONES.enemyDark), key).toBe(true);
  });

  it('are the same bytes twice, hulks included, with no open air under anything', () => {
    const [a, b] = [trainPictures(), trainPictures()];
    for (const [i, [key, one]] of a.entries()) {
      const [x, y] = [one as LitPicture, b[i]![1] as LitPicture];
      expect(x.rgba, key).toEqual(y.rgba);
      expect(x.height, key).toEqual(y.height);
      expect(x.under, key).toBeUndefined();
    }
  });
});
