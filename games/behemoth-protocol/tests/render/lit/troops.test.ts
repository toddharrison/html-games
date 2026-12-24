import { describe, expect, it, vi } from 'vitest';
import { litPicture, type LitPicture } from '../../../src/render/lit';
import { FAMILY } from '../../../src/render/lit/troops';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { matches } from '../../../src/render/lit/family';
import { oldArt } from '../../../src/render/lit/old';
import { JUMP_TROOPER, SKI_TROOPS, WEAPONS_TEAM } from '../../../src/render/oldPictures/placeholder';
import { hexOf, ENEMY_TONES, noCyan, opaque, top, withTone } from './support';

/** The enemy's troops on foot as lit pictures (render/lit/troops.ts): what is particular to them. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** What the family was to redraw: every old texture these name. */
const OWN = ['rifle_*', 'hwt_*', 'sap_*', 'sapx_*', 'jt_*', 'ski_*', 'trap_*'];
const oldKeys = [...oldArt().keys()].filter((k) => OWN.some((pattern) => matches(pattern, k)));
const pic = (key: string): LitPicture => litPicture(key)!;

describe('the enemy’s troops as lit pictures', () => {
  it('hold a picture for every key and frame the old art has for them, and none the old art lacks', () => {
    expect(FAMILY.pending).toEqual([]);
    expect(oldKeys.length).toBe(36);
    for (const key of oldKeys) expect(litPicture(key), key).toBeDefined();
    expect(FAMILY.pictures!().map(([key]) => key).sort()).toEqual([...oldKeys].sort());
  });

  it('stand where the old pictures have their soldiers: every pixel it paints is one the old art paints', () => {
    const wrong: string[] = [];
    for (const key of oldKeys) {
      const [mine, old] = [pic(key), oldArt().get(key)!];
      if (mine.w !== old.w || mine.h !== old.h) wrong.push(`${key}: size`);
      else if (opaque(mine).join() !== opaque({ w: old.w, h: old.h, rgba: old.rgba }).join()) wrong.push(key);
    }
    expect(wrong).toEqual([]);
  });

  it('have one frame a soldier left: each frame holds one more soldier than the one before, the others where they were', () => {
    // A soldier's helmet is four pixels of the enemy's red (the ski troops' is one, with his pack).
    const helmets = (key: string, tone: string) => withTone(pic(key), tone);
    for (const [prefix, n, per, extra] of [
      ['sap_', 4, 4, 0],
      ['sapx_', 4, 4, 0],
      ['sap_set_', 4, 4, 0],
      ['hwt_', WEAPONS_TEAM.soldiers, 4, 2],
    ] as const) {
      for (let k = 1; k <= n; k++) {
        expect(helmets(`${prefix}${k}`, ENEMY_TONES.enemy), `${prefix}${k}`).toBe(per * k + extra);
        if (k > 1) {
          const [a, b] = [opaque(pic(`${prefix}${k - 1}`)), opaque(pic(`${prefix}${k}`))];
          for (const i of a) expect(b, `${prefix}${k} keeps what ${prefix}${k - 1} has`).toContain(i);
        }
      }
    }
    for (let k = 1; k <= SKI_TROOPS.soldiers; k++) {
      expect(withTone(pic(`ski_${k}`), ENEMY_TONES.enemy), `ski_${k}`).toBe(k);
      expect(withTone(pic(`ski_${k}`), ENEMY_TONES.enemyDark), `ski_${k} packs`).toBe(k);
    }
    for (const frame of ['a', 'b']) for (let k = 1; k <= 4; k++) expect(withTone(pic(`sap_climb_${k}_${frame}`), ENEMY_TONES.enemy), `sap_climb_${k}_${frame}`).toBe(4 * k);
  });

  it('stand a soldier half as tall again as life, the same as stage 1’s, and no taller than a vehicle', () => {
    const S = HEIGHTS.soldier;
    expect(S.helmet).toBe(HEIGHTS.infantry.helmet);
    expect(S.shoulders).toBe(HEIGHTS.infantry.shoulders);
    // On the ground: a helmet is the tallest of a soldier, and a team’s tallest thing is its plate or its launcher’s sight.
    for (const key of ['rifle_1', 'sap_1', 'sapx_1', 'sap_4', 'ski_3', 'hwt_2', 'sap_charge', 'sap_charge_lit', 'trap_open']) {
      expect(top(pic(key)), key).toBeLessThanOrEqual(HEIGHTS.weaponsTeam.sightTop + 1e-4);
      expect(top(pic(key)), key).toBeLessThan(HEIGHTS.lightTank.turretTop);
    }
    expect(top(pic('sap_1'))).toBeCloseTo(S.helmet, 5);
    expect(top(pic('rifle_1'))).toBeCloseTo(S.helmet, 5);
    expect(top(pic('rifle_down'))).toBeLessThan(S.corner);
    // The jump trooper is bigger and heavier than a squad’s soldier, and still no taller than a light tank on the ground.
    expect(top(pic('jt_ground'))).toBeGreaterThan(S.helmet);
    expect(top(pic('jt_ground'))).toBeLessThan(HEIGHTS.lightTank.turretTop);
    expect(JUMP_TROOPER.w).toBeGreaterThan(0);
  });

  it('stands every sapper frame on nothing, the ones seen only on a hull too: the view says what it rides, so nothing is raised twice', () => {
    const S = HEIGHTS.soldier;
    for (const key of ['sap_1', 'sapx_1', 'sap_set_1', 'sap_climb_1_a', 'sap_climb_1_b']) expect(top(pic(key)), key).toBeCloseTo(S.helmet, 5);
    expect(top(pic('sap_set_4'))).toBeLessThanOrEqual(HEIGHTS.sappers.plate + 1e-5);
  });

  it('has open air under only the jump troops in the air, under all of them and the same underside, over a hull’s deck', () => {
    const air = new Set(['jt_air_a', 'jt_air_b']);
    for (const key of oldKeys) {
      const p = pic(key);
      if (!air.has(key)) {
        expect(p.under, key).toBeUndefined();
        continue;
      }
      expect(p.under, key).toBeDefined();
      for (let i = 0; i < p.w * p.h; i++) if (p.height[i]! > 0) expect(p.under![i], `${key} ${i}`).toBe(HEIGHTS.jumpTrooper.air);
      expect(HEIGHTS.jumpTrooper.air).toBeGreaterThan(HEIGHTS.behemoth.deck + 0.4);
    }
    // On the ground he stands on it.
    expect(top(pic('jt_ground'))).toBeLessThan(HEIGHTS.jumpTrooper.air);
  });

  it('are the enemy’s: rust red in every team, no pixel of the player’s cyan, and the fallen and the pit’s lid still red', () => {
    for (const key of oldKeys) {
      expect(noCyan(pic(key)), key).toBe(true);
      // Every frame with a soldier in it shows the enemy’s red: the charge alone and the wreck are not soldiers.
      if (!/^(sap_charge|trap_(shut|wreck))/.test(key)) expect(withTone(pic(key), ENEMY_TONES.enemy) + withTone(pic(key), ENEMY_TONES.enemyDark), key).toBeGreaterThan(0);
    }
    // Teams of the enemy’s soldiers: red is the picture’s main tone but for the weapons team’s pale tube, the skiers’ white smocks, the pit’s dark.
    for (const key of ['sap_4', 'sapx_4', 'sap_set_4']) expect(hexOf(pic(key)).dominant, key).toBe(ENEMY_TONES.enemy);
    expect(hexOf(pic('ski_3')).dominant).toBe('#e6edf1');
    // The jump trooper’s pack, helmet, and tube are steel and pale, but most of his armor is red.
    for (const key of ['jt_ground', 'jt_air_a']) expect(withTone(pic(key), ENEMY_TONES.enemy) + withTone(pic(key), ENEMY_TONES.enemyDark), key).toBeGreaterThanOrEqual(14);
  });

  it('keep the charge’s black band and its warning yellow, and the lamp lit only on the one that is', () => {
    expect(hexOf(pic('sap_charge')).colors.get('#12161a')).toBeGreaterThan(16);
    expect(withTone(pic('sap_charge'), '#e3b23c')).toBe(5);
    expect(withTone(pic('sap_charge'), '#4a1a12')).toBe(1);
    expect(withTone(pic('sap_charge_lit'), '#ffc9a0')).toBe(1);
    expect(withTone(pic('sap_charge_dead'), '#e3b23c')).toBe(0);
    expect(top(pic('sap_charge_dead'))).toBeLessThan(top(pic('sap_charge')));
  });
});
