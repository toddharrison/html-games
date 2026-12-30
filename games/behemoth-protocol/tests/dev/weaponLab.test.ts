import { describe, expect, it } from 'vitest';
import { WEAPONS, type WeaponDef, type WeaponId } from '../../src/content/weapons';
import { POOL, WEAPON_GENS } from '../../src/content/tuning';
import { weaponAt } from '../../src/content/weaponGens';
import { withBenchPatch } from '../../src/dev/bench';
import { BIOMES } from '../../src/content/biomes';
import { labConfigs, labScenario, runBattle, runDemolition, runGallery, withPatch, type LabConfig } from '../../src/dev/weaponLab';

describe('weapon lab', () => {
  it('tests every player weapon (every shell of a main gun) and an empty slot for each slot', () => {
    const configs = labConfigs();
    const sized = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => WEAPONS[id].size);
    for (const id of sized) expect(configs.some((c) => c.weapon === id)).toBe(true);
    for (const slot of ['turret', 'spine', 'flankL', 'pd']) expect(configs.some((c) => c.slot === slot && c.weapon === null)).toBe(true);
    expect(configs.filter((c) => c.weapon === 'heavyCannon').map((c) => c.shell)).toEqual(['he', 'ap', 'canister', 'incendiary']);
  });

  it('applies a patch for the run and puts every value back', () => {
    const c: LabConfig = {
      label: 'spine:coilgun~x',
      slot: 'spine',
      weapon: 'coilgun',
      patch: { weapons: { coilgun: { reload: 9, projectile: { damage: 1, novel: 2 } } }, tuning: { POOL: { treads: 7 } } },
    };
    const before = { reload: WEAPONS.coilgun.reload, damage: (WEAPONS.coilgun.projectile as { damage: number }).damage, treads: POOL.treads };
    const seen = withPatch(c, () => ({ reload: WEAPONS.coilgun.reload, damage: (WEAPONS.coilgun.projectile as { damage: number }).damage, treads: POOL.treads }));
    expect(seen).toEqual({ reload: 9, damage: 1, treads: 7 });
    expect({ reload: WEAPONS.coilgun.reload, damage: (WEAPONS.coilgun.projectile as { damage: number }).damage, treads: POOL.treads }).toEqual(before);
    expect('novel' in WEAPONS.coilgun.projectile).toBe(false);
  });

  it("a patch reaches a weapon at a higher generation, stepped, in the lab and on the bench, and is gone after (SPEC §8.2a)", () => {
    const before = weaponAt('coilgun', 3);
    const damage = (w: WeaponDef) => (w.projectile as { damage: number }).damage;
    const k = WEAPON_GENS.step[WEAPONS.coilgun.category].damage ** 2;
    const c: LabConfig = { label: 'spine:coilgun~x', slot: 'spine', weapon: 'coilgun', patch: { weapons: { coilgun: { projectile: { damage: 100 } } } } };
    expect(withPatch(c, () => damage(weaponAt('coilgun', 3)))).toBe(Math.round(100 * k * 10) / 10);
    expect(withBenchPatch({ weapons: { coilgun: { projectile: { damage: 100 } } } }, () => damage(weaponAt('coilgun', 3)))).toBe(Math.round(100 * k * 10) / 10);
    expect(weaponAt('coilgun', 3)).toEqual(before);
  });

  it('plays a battle and counts what the weapon under test does', () => {
    const r = runBattle({ label: 'turret:heavyCannon.ap', slot: 'turret', weapon: 'heavyCannon', shell: 'ap' }, labScenario(0), 30);
    expect(r.seconds).toBeGreaterThan(0);
    expect(r.shots).toBeGreaterThan(0);
    expect(r.dealt.infantry + r.dealt.light + r.dealt.heavy).toBeGreaterThan(0);
  }, 20000);

  it("the hunter bay's row still counts its hunters' damage, kills, and drones lost, with no store of magazines (Dec 29, 2026)", () => {
    const c = labConfigs().find((x) => x.label === 'bay:hunterBay')!;
    expect(c.bays).toEqual(['hunterBay']);
    // Several scenarios, so a battle the hunters sit out can't hide the count.
    const rs = [0, 1, 2].map((i) => runBattle(c, labScenario(i), 40));
    expect(rs.reduce((n, r) => n + r.drones.dealt, 0)).toBeGreaterThan(0);
    for (const r of rs) {
      expect(r.drones.kills).toBeGreaterThanOrEqual(0);
      expect(r.drones.lost).toBeGreaterThanOrEqual(0);
      expect(r.drones.lost).toBeLessThanOrEqual(5);
    }
  }, 60000);

  it('the gallery puts the group on screen and shoots it with the weapon alone', () => {
    const r = runGallery({ label: 'spine:autocannon', slot: 'spine', weapon: 'autocannon' }, 'lightTank', 2, 1, 15);
    expect(r.count).toBe(2);
    expect(r.dealt).toBeGreaterThan(0);
  }, 20000);

  it('the demolition run earns salvage from buildings, more with a gun that knocks them down', () => {
    // Summed over a few cities: on one seed the bot's path (round a standing howitzer car's rings, say)
    // decides how many buildings it plows, and the gun's share is lost in it.
    let bare = 0;
    let he = 0;
    let shots = 0;
    for (const seed of [300, 301, 302, 303, 304, 305]) {
      bare += runDemolition({ label: 'turret:-', slot: 'turret', weapon: null }, seed, 20).tileSalvage;
      const r = runDemolition({ label: 'turret:heavyCannon.he', slot: 'turret', weapon: 'heavyCannon', shell: 'he' }, seed, 20);
      he += r.tileSalvage;
      shots += r.shots;
    }
    expect(shots).toBeGreaterThan(0);
    // Here: 68 against 46.
    expect(he, `bare ${bare}`).toBeGreaterThan(bare);
  }, 120000);

  it('scenario sets: urban forces the approach, mines raises the minefields only for the battle', () => {
    expect(labScenario(3, 'urban').approach).toBe('urban');
    const before = BIOMES.temperate.mix.minefields;
    const r = runBattle({ label: 'build:stock', slot: '', weapon: null, loadout: {} }, labScenario(0, 'mines'), 5);
    expect(r.seconds).toBeGreaterThan(0);
    expect(BIOMES.temperate.mix.minefields).toBe(before);
  }, 20000);
});
