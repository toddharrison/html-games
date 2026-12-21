import { describe, expect, it, vi } from 'vitest';
import { litPicture, type LitPicture } from '../../../src/render/lit';
import { FAMILY } from '../../../src/render/lit/emplacements';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { matches } from '../../../src/render/lit/family';
import { oldArt } from '../../../src/render/lit/old';
import { ENEMY_TONES, hexOf, noCyan, opaque, top, withTone } from './support';

/** The enemy’s fixed positions as lit pictures (render/lit/emplacements.ts): what is particular to them. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** What the family was to redraw: every old texture these name. */
const OWN = ['emp_*', 'pit_*', 'train_howitzer_gun', 'tower_*', 'bunker_*', 'post_*', 'battery_*', 'hedgegun_*'];
const oldKeys = [...oldArt().keys()].filter((k) => OWN.some((pattern) => matches(pattern, k)));
const pic = (key: string): LitPicture => litPicture(key)!;

/** Each emplacement’s body, its wreck, and its turret (none for the pit and the post: the pit’s gun is the howitzer car’s). */
const POSITIONS = [
  { name: 'gun emplacement', body: 'emp_body', wreck: 'emp_wreck', turret: 'emp_turret' },
  { name: 'howitzer pit', body: 'pit_body', wreck: 'pit_wreck', turret: 'train_howitzer_gun' },
  { name: 'weapon tower', body: 'tower_body', wreck: 'tower_wreck', turret: 'tower_turret' },
  { name: 'rocket bunker', body: 'bunker_body', wreck: 'bunker_wreck', turret: 'bunker_turret' },
  { name: 'command post', body: 'post_body', wreck: 'post_wreck', turret: undefined },
  { name: 'field battery', body: 'battery_body', wreck: 'battery_wreck', turret: 'battery_turret' },
  { name: 'hedge gun', body: 'hedgegun_body', wreck: 'hedgegun_wreck', turret: 'hedgegun_turret' },
] as const;

describe('the enemy’s fixed positions as lit pictures', () => {
  it('hold a picture for every key the old art has for them, and none the old art lacks', () => {
    expect(FAMILY.pending).toEqual([]);
    expect(oldKeys.length).toBe(20);
    for (const key of oldKeys) expect(litPicture(key), key).toBeDefined();
    expect(FAMILY.pictures!().map(([key]) => key).sort()).toEqual([...oldKeys].sort());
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

  it('stand each turret higher than the body it is on, and each wreck lower than the body it was', () => {
    for (const { name, body, wreck, turret } of POSITIONS) {
      expect(top(pic(wreck)), `${name}’s wreck`).toBeLessThan(top(pic(body)));
      if (turret) expect(top(pic(turret)), `${name}’s turret`).toBeGreaterThan(top(pic(body)));
    }
  });

  it('stand their wrecks as slumped bodies: ash for stone and iron, its floor dark, embers kept, the turret’s guns gone', () => {
    for (const { name, wreck } of POSITIONS) {
      const w = hexOf(pic(wreck));
      expect(w.colors.get('#d8662a') ?? 0, `${name}’s embers`).toBeGreaterThan(0);
      // No enemy red is left on a wreck, but the hedge gun’s and the pit’s, whose frames never had it.
      expect(withTone(pic(wreck), ENEMY_TONES.enemy), `${name} red`).toBe(0);
    }
    for (const { body, wreck } of POSITIONS) expect(opaque(pic(wreck)).length, body).toBeGreaterThan(0);
  });

  it('put each in the enemy’s colours and none in the player’s: concrete or earth in the bodies, rust red in the turrets and posts’ masts', () => {
    for (const key of oldKeys) expect(noCyan(pic(key)), key).toBe(true);
    for (const { name, turret } of POSITIONS) {
      if (!turret || turret === 'train_howitzer_gun') continue;
      expect(hexOf(pic(turret)).dominant, `${name}’s turret`).toBe(ENEMY_TONES.enemy);
    }
    expect(hexOf(pic('train_howitzer_gun')).dominant).toBe(ENEMY_TONES.enemy);
    for (const key of ['emp_body', 'pit_body', 'tower_body', 'bunker_body', 'post_body']) expect(hexOf(pic(key)).dominant, key).toBe('#8e8b84');
    expect(hexOf(pic('battery_body')).dominant).toBe('#5e5436');
    for (const key of ['emp_wreck', 'pit_wreck', 'tower_wreck', 'bunker_wreck', 'post_wreck', 'battery_wreck']) expect(hexOf(pic(key)).dominant, key).toBe('#2c2a25');
    // The post’s masts and the tower’s legs carry the enemy’s red too.
    expect(withTone(pic('post_body'), ENEMY_TONES.enemy)).toBe(2);
    expect(withTone(pic('tower_body'), ENEMY_TONES.enemyDark)).toBe(16);
  });

  it('stand their structures true to their size and their guns over them: a tower in tens of pixels, a pit in threes', () => {
    expect(top(pic('tower_body'))).toBeCloseTo(HEIGHTS.weaponTower.leg, 5);
    expect(top(pic('tower_turret'))).toBeCloseTo(HEIGHTS.weaponTower.turretTop, 1);
    expect(top(pic('tower_body'))).toBeGreaterThan(top(pic('post_body')));
    expect(top(pic('post_body'))).toBeGreaterThan(top(pic('bunker_body')));
    expect(top(pic('pit_body'))).toBeCloseTo(HEIGHTS.howitzerPit.crown, 5);
    // A pit’s floor is sunk below its parapet, and a gun emplacement’s bay below its ring.
    const floor = pic('pit_body').height[10 * 22 + 12]!;
    expect(floor).toBeLessThan(HEIGHTS.howitzerPit.parapet / 2);
    expect(pic('emp_body').height[11 * 22 + 11]!).toBeLessThan(HEIGHTS.gunEmplacement.wall / 2);
    // Everything stands under the laser tower’s head, the tallest thing the enemy has.
    for (const key of oldKeys) expect(top(pic(key)), key).toBeLessThan(HEIGHTS.laserTower.head);
  });

  it('leave no open air under any of them: a gun barrel is a solid with its shield, and the guns’ shadows are the light’s', () => {
    for (const key of oldKeys) expect(pic(key).under, key).toBeUndefined();
  });

  it('leave the howitzer car’s gun a gun that stands over a car’s roof as well as a pit’s parapet', () => {
    expect(top(pic('train_howitzer_gun'))).toBeGreaterThan(HEIGHTS.howitzerPit.crown * 2);
  });
});
