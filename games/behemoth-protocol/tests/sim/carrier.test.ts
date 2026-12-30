import { describe, expect, it, vi } from 'vitest';
import { ADDONS, type AddonId } from '../../src/content/addons';
import { CHASSIS } from '../../src/content/chassis';
import { DEPOT_MODULES } from '../../src/content/depot';
import { DEPOT, TRAILER_MINE } from '../../src/content/tuning';
import { TRAILER_MODULES, type ModuleId } from '../../src/content/trailer';
import { WEAPONS } from '../../src/content/weapons';
import { GunRig } from '../../src/render/hulls/gunRig';
import { mountDesc, roleName } from '../../src/scenes/DepotScene';
import {
  createBehemoth,
  defaultBindingFor,
  IDLE_COMMAND,
  loadMass,
  massCapacity,
  turretWorldAngle,
  type PlayerCommand,
} from '../../src/sim/behemoth';
import { applyAction, openDepot, quote } from '../../src/sim/depot';
import { devMissileSalvo, devSpawn } from '../../src/sim/dev';
import { angleDiff } from '../../src/sim/math';
import { newRun, restoreBehemoth, type RunState } from '../../src/sim/run';
import { wreckTrailer } from '../../src/sim/trailer';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/** The Carrier (SPEC §5.5): three deck bays with hangars, an island turret with an M gun, no main gun, and a trailer as well. */

// The gun rig (render) uses Phaser's constants, and the depot's scene is a Phaser scene; nothing here draws.
vi.mock('phaser', () => ({ default: { Scene: class {}, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

const C = CHASSIS.carrier;
const C2 = CHASSIS.class2;
const OPTS = { seed: 1, frameWidth: 480, fieldRows: 21 };

function run(deck?: (ModuleId | null)[], bays: (ModuleId | null)[] = [], addons: AddonId[] = bays.length > 0 ? ['trailer'] : []): RunState {
  return newRun(1, 'carrier', addons, {}, bays, undefined, undefined, undefined, undefined, deck);
}

/** A battle with nothing arriving and nothing of the hull's at work but its drones (`hush`); no point defense to beat the sentinels to a missile. */
function world(r: RunState): World {
  const w = createWorld({ ...OPTS, behemoth: r.behemoth });
  w.encounter.off = true;
  w.enemies.length = 0;
  w.dev.frozen = true;
  hush(w, { drones: true });
  for (const h of w.behemoth.hardpoints) if (h.weapon?.projectile.kind === 'intercept') h.weapon = null;
  return w;
}

function steps(w: World, n: number, cmd: Partial<PlayerCommand> = {}) {
  for (let i = 0; i < n; i++) stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
}

/** A deck bay's drones in the air (the trailer's bays come first in a drone's numbering). */
const deckDrones = (w: World, i: number) => w.drones.filter((d) => d.alive && d.bay === (w.behemoth.trailer?.bays.length ?? 0) + i);

describe('the Carrier', () => {
  it('is built to §5.5 against the Class II: capacity and armor ×1, reactor ×1.3, speed ×0.9', () => {
    expect(C.massCapacity).toBe(C2.massCapacity);
    expect(C.armor).toEqual(C2.armor);
    for (const k of ['hp', 'output', 'capacitor', 'blastRadius', 'blastDamage'] as const) expect(C.reactor[k] / C2.reactor[k], k).toBeCloseTo(1.3, 1);
    for (const k of ['min', 'cruise', 'top'] as const) expect(C.speed[k] / C2.speed[k], k).toBeCloseTo(0.9, 1);
    expect(C.speed.cruise * C.lateral.maxRatio).toBeLessThanOrEqual(C.lateral.maxSpeed);
  });

  it('has no L slot, no main gun: one island ring whose main slot is M, two flank mounts, two point defense', () => {
    const b = newRun(1, 'carrier').behemoth;
    expect(C.hardpoints.some((h) => h.size === 'L')).toBe(false);
    expect(C.turrets).toEqual([expect.objectContaining({ id: 'island', slot: 'island' })]);
    expect(C.hardpoints.map((h) => `${h.id}:${h.size}`)).toEqual(['island:M', 'flankL:S', 'flankR:S', 'pd:S', 'pdAft:S']);
    expect(b.hardpoints.find((h) => h.slot === 'island')!.weapon).toBe('autocannon');
  });

  it("starts at 61% of its capacity with its deck modules: the most its slots can carry is 75%", () => {
    const b = newRun(1, 'carrier').behemoth;
    const mass = loadMass(restoreBehemoth(b, 0, 0));
    expect(mass).toBe(96 + 3 * TRAILER_MODULES.droneBay.mass);
    expect(mass / massCapacity(restoreBehemoth(b, 0, 0))).toBeCloseTo(0.61, 2);
    // The heaviest existing weapon for each slot, with the three drone modules.
    const heaviest = (size: 'S' | 'M') => Math.max(...Object.values(WEAPONS).filter((wp) => wp.size === size && wp.mass !== undefined).map((wp) => wp.mass!));
    const most = C.hardpoints.reduce((sum, h) => sum + heaviest(h.size as 'S' | 'M'), 3 * TRAILER_MODULES.droneBay.mass);
    expect(most / C.massCapacity).toBeLessThan(0.85);
  });
});

describe('its deck bays', () => {
  it('start with a repair, a sentinel, and a hunter bay, flying three, three, and six drones (one more than a trailer bay each)', () => {
    const r = run();
    expect(r.behemoth.deck!.map((b) => b?.module)).toEqual(['droneBay', 'sentinelBay', 'hunterBay']);

    // Repair drones: out to worn treads.
    const repair = world(r);
    repair.behemoth.treads.hp = 30;
    steps(repair, 2);
    expect(deckDrones(repair, 0)).toHaveLength(3);

    // Sentinels: out to a missile.
    const sentinels = world(run());
    devMissileSalvo(sentinels, 1);
    steps(sentinels, 1);
    expect(deckDrones(sentinels, 1)).toHaveLength(3);

    // Hunters: out to a tank near the hull.
    const hunters = world(run());
    const e = devSpawn(hunters, 'lightTank', 'near')!;
    e.x = hunters.behemoth.x + 120;
    e.y = hunters.behemoth.y + 40;
    e.hidden = false;
    steps(hunters, 1);
    expect(deckDrones(hunters, 2)).toHaveLength(6);
  });

  it('a deck module swapped at a depot for a missile pod: the pod fires from the bay', () => {
    let r = run();
    r = { ...r, battle: 1, next: 'depot', salvage: 3000, depot: { ...openDepot(r, r.behemoth), modules: [{ module: 'missilePod', sold: false }] } };
    expect(quote(r, { kind: 'installModule', stock: 0, bay: 'deck2' })).toMatchObject({ ok: true });
    r = applyAction(r, { kind: 'installModule', stock: 0, bay: 'deck2' });
    expect(r.behemoth.deck!.map((b) => b?.module)).toEqual(['droneBay', 'sentinelBay', 'missilePod']);
    const w = world(r);
    const b = w.behemoth;
    expect(b.hardpoints.find((h) => h.slot.id === 'deck2')).toMatchObject({ slot: { position: 'deck' }, weapon: { id: 'podMissiles' } });
    steps(w, 30, { fireMissile: true, aimX: b.x + 300 });
    expect(w.projectiles.filter((p) => p.weapon.id === 'podMissiles').length).toBeGreaterThan(0);
    // And emptied: the bay holds nothing, and sells back.
    expect(quote(r, { kind: 'removeModule', bay: 'deck2' })).toMatchObject({ ok: true, salvage: -Math.floor(DEPOT_MODULES.missilePod.price * DEPOT.resale) });
  });

  it("keeps its deck bays and their drones when the trailer is jettisoned or lost, the trailer's drone bay flying two beside them", () => {
    for (const how of ['wrecked', 'jettisoned'] as const) {
      const w = world(run(undefined, ['sentinelBay']));
      devMissileSalvo(w, 1);
      steps(w, 1);
      // Both sets fly: the trailer's two and the deck's three.
      expect(w.drones.filter((d) => d.alive && d.bay === 0)).toHaveLength(2);
      expect(deckDrones(w, 1)).toHaveLength(3);
      if (how === 'wrecked') {
        wreckTrailer(w);
        steps(w, 1);
      } else steps(w, Math.ceil(TRAILER_MINE.jettisonHold * 60) + 1, { jettison: true });
      expect(w.behemoth.trailer!.status).toBe(how);
      expect(w.drones.filter((d) => d.alive && d.bay === 0)).toHaveLength(0);
      expect(w.behemoth.deck.map((b) => b?.loads)).toEqual([3, 3, 6]);
      w.projectiles.length = 0;
      devMissileSalvo(w, 1);
      steps(w, 30);
      expect(deckDrones(w, 1)).toHaveLength(3);
    }
  });

  it('a drone module flies one more in a Carrier deck bay than on its trailer: hunters 6 and 5, sentinels and repair drones 3 and 2', () => {
    expect(CHASSIS.carrier.deckBays!.map((d) => d.hangar)).toEqual([{ extra: 1 }, { extra: 1 }, { extra: 1 }]);
    const w = world(run([null, 'hunterBay', null], ['hunterBay']));
    expect(w.behemoth.deck[1]!.loads).toBe(6);
    expect(w.behemoth.trailer!.bays[0]!.loads).toBe(5);
    for (const id of ['sentinelBay', 'droneBay'] as const) {
      const o = world(run([null, id, null], [id]));
      expect([o.behemoth.deck[1]!.loads, o.behemoth.trailer!.bays[0]!.loads], id).toEqual([3, 2]);
    }
  });
});

describe('the island turret', () => {
  /** A quiet Carrier battle, its point defense and flank guns idle. */
  function battle(): World {
    const w = createWorld({ ...OPTS, behemoth: newRun(1, 'carrier').behemoth });
    w.encounter.off = true;
    w.enemies.length = 0;
    hush(w);
    return w;
  }
  const island = (w: World) => w.behemoth.turrets[0]!;
  const gun = (w: World) => w.behemoth.hardpoints.find((h) => h.slot.id === 'island')!;
  /** Aims 90° to the right of the hull for `seconds`, firing LMB; returns the island's shots' angles. */
  function aimRight(w: World, seconds: number): number[] {
    const b = w.behemoth;
    const angles: number[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 6, aimY: b.y + 200, fireMain: true });
      for (const ev of w.events) if (ev.type === 'fire' && ev.owner === 'player' && ev.slot === 'island') angles.push(ev.angle);
      w.events.length = 0;
    }
    return angles;
  }

  it('fires its M gun on LMB by default (a ring main gun), never on Auto; a coax keeps RMB', () => {
    const slot = C.hardpoints.find((h) => h.id === 'island')!;
    expect(defaultBindingFor(WEAPONS.autocannon, slot)).toBe('lmb');
    expect(defaultBindingFor(WEAPONS.missileRack, slot)).toBe('lmb');
    expect(gun(battle()).binding).toBe('lmb');
    const coax = C2.addonMounts.coax!.hardpoint!;
    expect(defaultBindingFor(WEAPONS.autocannon, coax)).toBe('rmb');
  });

  it('reads at the depot as the turret it is, and a coax still as a coax', () => {
    const slot = (id: string) => [...C.hardpoints, ...Object.values(C2.addonMounts).flatMap((m) => (m?.hardpoint ? [m.hardpoint] : []))].find((h) => h.id === id)!;
    expect(mountDesc(slot('island'))).toBe('turret, fires all round');
    expect(mountDesc(slot('coax'))).toBe('coax, fires where the turret points');
    const c2Turret = C2.hardpoints.find((h) => h.id === 'turret')!;
    expect(mountDesc(c2Turret)).toBe('turret, fires all round');
    expect(mountDesc(slot('twinTurret'))).toBe('turret, fires all round');
  });

  it("names a mounted gun's role by the trigger its slot gives it, as the Fires on row does", () => {
    const slot = (id: string) => [...C.hardpoints, ...C2.hardpoints, ...Object.values(C2.addonMounts).flatMap((m) => (m?.hardpoint ? [m.hardpoint] : []))].find((h) => h.id === id)!;
    // For sale, and in a slot that leaves it be: its own.
    expect(roleName(WEAPONS.autocannon)).toBe('Secondary (RMB)');
    expect(roleName(WEAPONS.autocannon, slot('chin'))).toBe('Secondary (RMB)');
    expect(roleName(WEAPONS.heavyCannon, slot('turret'))).toBe('Main (LMB)');
    expect(roleName(WEAPONS.apGuns)).toBe('Auto');
    // The island makes its gun the ring's main gun, on LMB; a coax puts an auto weapon on RMB.
    for (const id of ['autocannon', 'apGuns', 'rocketArtillery'] as const) {
      expect(defaultBindingFor(WEAPONS[id], slot('island')), id).toBe('lmb');
      expect(roleName(WEAPONS[id], slot('island')), id).toBe('Main (LMB)');
    }
    expect(defaultBindingFor(WEAPONS.apGuns, slot('coax'))).toBe('rmb');
    expect(roleName(WEAPONS.apGuns, slot('coax'))).toBe('Secondary (RMB)');
  });

  it('turns toward the cursor at its own rate and fires along the ring\'s facing', () => {
    const w = battle();
    const angles = aimRight(w, 2);
    // 100°/s: a quarter turn in under a second.
    expect(Math.abs(angleDiff(turretWorldAngle(w.behemoth, island(w)), w.behemoth.heading + Math.PI / 2))).toBeLessThan(0.1);
    expect(angles.length).toBeGreaterThan(1);
    // Its shots leave along where the ring faced when it fired (spread aside): the last ones off to the right.
    const last = angles.at(-1)!;
    expect(Math.abs(angleDiff(last, w.behemoth.heading + Math.PI / 2))).toBeLessThan(0.15);
    // The first left before the ring had come round.
    expect(Math.abs(angleDiff(angles[0]!, w.behemoth.heading + Math.PI / 2))).toBeGreaterThan(0.3);
  });

  it('turns slower when its gun is damaged, and is stuck once it is destroyed', () => {
    const turned = (hp: number) => {
      const w = battle();
      gun(w).integrity.hp = hp;
      aimRight(w, 0.3);
      return Math.abs(island(w).angle);
    };
    const whole = turned(40);
    expect(turned(10)).toBeLessThan(whole);
    expect(turned(10)).toBeGreaterThan(0);
    expect(turned(0)).toBe(0);
  });
});

describe('add-ons', () => {
  const offered = () => {
    const seen = new Set<AddonId>();
    const s = newRun(3, 'carrier').behemoth;
    for (let key = 1; key < 200; key++) for (const a of openDepot({ seed: 3, battle: 1 }, s, key, key % 5).addons) seen.add(a.addon);
    return seen;
  };

  it('takes what a Class II takes, trailers included, but no dorsal ring, coax, or twin turret (no main gun), and not the tail sponson', () => {
    const seen = offered();
    for (const id of ['dorsalRing', 'coax', 'twinTurret', 'tailSponson'] as AddonId[]) expect(seen.has(id), id).toBe(false);
    for (const id of ['trailer', 'outerTreads', 'ramPlow', 'sponsonL', 'sponsonR', 'ecmSuite', 'blowoutPanels'] as AddonId[]) expect(seen.has(id), id).toBe(true);
    const taken = (Object.keys(ADDONS) as AddonId[]).filter((id) => C.addonMounts[id]);
    expect(taken.sort()).toEqual((Object.keys(C2.addonMounts) as AddonId[]).filter((id) => !['dorsalRing', 'coax', 'twinTurret'].includes(id)).sort());
    // Asked for anyway, none fits.
    expect(createBehemoth(C, {}, 0, 0, ['dorsalRing', 'coax', 'twinTurret', 'tailSponson']).addons).toEqual([]);
    const r = newRun(11, 'carrier');
    const depot = openDepot({ seed: r.seed, battle: 1 }, r.behemoth);
    depot.addons = [{ addon: 'coax', sold: false }];
    expect(quote({ ...r, battle: 1, next: 'depot', salvage: 2000, depot }, { kind: 'installAddon', stock: 0 })).toEqual({ ok: false, reason: "Doesn't fit" });
  });
});

describe('the gun rig on a Carrier', () => {
  /** A scene that records what's added, as tests/render/hullArt.test.ts's does. */
  function standInScene() {
    type Stub = Record<string, unknown> & { list: Stub[] };
    const stub = (x: number, y: number, key?: string, children: Stub[] = []): Stub => {
      const o: Stub = { x, y, rotation: 0, visible: true, texture: { key }, list: [...children] };
      const p: Stub = new Proxy(o, {
        get: (t, name: string) => {
          if (name in t) return t[name];
          if (name === 'add') return (more: Stub | Stub[]) => (t.list.push(...[more].flat()), p);
          if (name === 'setVisible') return (v: boolean) => ((t.visible = v), p);
          if (name === 'setTexture') return (k: string) => ((t.texture = { key: k }), p);
          return () => p;
        },
      });
      return p;
    };
    return {
      add: { image: (x: number, y: number, key: string) => stub(x, y, key), container: (x: number, y: number, children: Stub[]) => stub(x, y, undefined, children) },
      textures: { exists: () => true },
    };
  }
  const keys = (list: unknown[]) => (list as { texture: { key: string } }[]).map((p) => p.texture.key);

  it('draws the island gun on its turret, turning with it, and no hull gun for a missile pod in a deck bay', () => {
    const b = restoreBehemoth(newRun(1, 'carrier', [], {}, [], undefined, undefined, undefined, undefined, ['missilePod', null, null]).behemoth, 0, 0);
    expect(b.hardpoints.find((h) => h.slot.id === 'deck0')?.weapon?.id).toBe('podMissiles');
    const rig = new GunRig(standInScene() as never, b, { island: 'cv_island' });
    expect(rig.turrets).toHaveLength(1);
    const ring = (rig.turrets[0] as unknown as { list: unknown[] }).list;
    expect(keys(ring)).toEqual(['cv_island', 'wpn_autocannon', 'wpn_autocannon_heat']);
    // The own mounts: the flanks' and the point defense's guns; nothing for the deck pod.
    expect(keys(rig.ownMounts).filter((k) => !k.endsWith('_heat')).sort()).toEqual(['wpn_apGuns', 'wpn_apGuns', 'wpn_pdLaser', 'wpn_pdLaser']);
    expect(keys(rig.ownMounts).some((k) => k.includes('podMissiles'))).toBe(false);
    // Its gun wrecked, the island chars.
    b.hardpoints.find((h) => h.slot.id === 'island')!.integrity.hp = 0;
    rig.update(b, { x: 0, y: 0, heading: 0 } as never, [0.5], b.hardpoints.map(() => 0), 1 / 60);
    expect(keys(ring)).toEqual(['cv_island_stub', 'wpn_autocannon_stub', 'wpn_autocannon_heat']);
  });
});
