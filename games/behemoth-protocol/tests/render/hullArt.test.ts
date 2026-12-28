import { describe, expect, it, vi } from 'vitest';
import { ADDONS } from '../../src/content/addons';
import { ARMOR_ARCS, CHASSIS, type ChassisId } from '../../src/content/chassis';
import { WEAPONS } from '../../src/content/weapons';
import type { Box } from '../../src/render/depotProfile/raster';
import { hullArt, SCHEMATIC_BOX, schematicMarks, trailerBoxes } from '../../src/render/hulls';
import { GunRig } from '../../src/render/hulls/gunRig';
import { component, createBehemoth, treadSets, type BehemothState } from '../../src/sim/behemoth';
import { practiceBehemoth } from '../../src/sim/practice';
import { restoreBehemoth } from '../../src/sim/run';

/** Hull art by chassis (render/hulls/): every hull has art, its schematic shows what the machine has, and the gun rig takes any number of rings. */

// The hulls' battle views use Phaser's constants; nothing here draws.
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

const HULLS = Object.keys(CHASSIS) as ChassisId[];

/** A Behemoth of this hull: stock, or with every add-on and a four-bay trailer (practice guns on every mount). */
function behemoth(chassis: ChassisId, full: boolean): BehemothState {
  const s = practiceBehemoth({
    chassis,
    addons: full ? Object.keys(ADDONS) : [],
    bays: full ? ['missilePod', 'ammoBunker', 'droneBay', 'sentinelBay'] : null,
    weapons: {},
    shells: {},
    grades: {},
    mods: {},
  });
  return restoreBehemoth(s, 0, 0);
}

const inside = (b: Box, box: Box = SCHEMATIC_BOX) => b.x >= box.x && b.y >= box.y && b.x + b.w <= box.x + box.w && b.y + b.h <= box.y + box.h;

describe('hull art', () => {
  it('every chassis has art: its battle view, its schematic, and its profile (and textures of its own only where a lit picture leaves one to make)', () => {
    for (const id of HULLS) {
      const art = hullArt(id);
      expect(art, id).toBeDefined();
      expect(art.textures === undefined || typeof art.textures === 'function', id).toBe(true);
      expect(typeof art.view).toBe('function');
      expect(art.schematic.body.length, id).toBeGreaterThan(0);
      expect(art.profile.layout.hull.length, id).toBeGreaterThan(2);
    }
  });

  for (const id of HULLS) {
    it(`the ${id}'s schematic draws only parts the machine has, and every part it has, inside the panel`, () => {
      for (const full of [false, true]) {
        const b = behemoth(id, full);
        const marks = schematicMarks(hullArt(id).schematic, b);
        const drawn = new Set(marks.map((m) => m.id));
        for (const m of marks) {
          const has = (ARMOR_ARCS as readonly string[]).includes(m.id) || component(b, m.id) !== null || b.addons.some((a) => a.def.id === m.id);
          expect(has, `${m.id} drawn on a ${full ? 'full' : 'stock'} ${id} that lacks it`).toBe(true);
        }
        // What it has: every armor arc, core part, drive set, hull slot, and add-on with a part of its own (the amphibious kit has no integrity, and is drawn).
        const parts = [
          ...ARMOR_ARCS,
          'reactor',
          'sensors',
          'fireControl',
          'magazine',
          ...treadSets(b).map((t) => t.id),
          ...b.hardpoints.filter((h) => h.slot.position !== 'trailer').map((h) => h.slot.id),
          ...b.addons.filter((a) => (a.integrity && a.def.kind !== 'trailer') || a.def.kind === 'amphib').map((a) => a.def.id),
        ];
        for (const p of parts) expect(drawn.has(p), `${p} missing from a ${full ? 'full' : 'stock'} ${id}`).toBe(true);
      }
    });

    it(`the ${id}'s schematic names only parts a ${id} can have, and every box lies inside the panel`, () => {
      const s = hullArt(id).schematic;
      const b = behemoth(id, true);
      const known = (part: string) => (ARMOR_ARCS as readonly string[]).includes(part) || component(b, part) !== null || b.addons.some((a) => a.def.id === part) || /^deck\d$/.test(part);
      for (const part of [...Object.keys(s.parts), ...Object.keys(s.refits ?? {}), ...Object.values(s.refits ?? {}).flatMap((r) => Object.keys(r))]) {
        expect(known(part), `${id} names ${part}`).toBe(true);
      }
      const boxes = [...s.body, ...Object.values(s.parts).flat(), ...Object.values(s.refits ?? {}).flatMap((r) => Object.values(r).flat())];
      if (s.trailer) boxes.push(s.trailer.bar, trailerBoxes(s.trailer.bar, 4).body);
      for (const box of boxes) expect(inside(box), `${id}: ${JSON.stringify(box)}`).toBe(true);
    });
  }

  it("an empty slot is outlined, and a twin turret splits the turret's box", () => {
    const stock = behemoth('class2', false);
    stock.hardpoints.find((h) => h.slot.id === 'prow')!.weapon = null;
    const marks = schematicMarks(hullArt('class2').schematic, stock);
    expect(marks.find((m) => m.id === 'prow')!.frac).toBeNull();
    expect(marks.find((m) => m.id === 'turret')!.boxes[0]!.w).toBe(12);
    const twin = schematicMarks(hullArt('class2').schematic, behemoth('class2', true));
    expect(twin.find((m) => m.id === 'turret')!.boxes[0]!.w).toBe(5);
    expect(twin.find((m) => m.id === 'twinTurret')).toBeDefined();
  });
});

/** A stand-in for a Phaser scene: images and containers that keep their position, texture, and children. */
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
    add: {
      image: (x: number, y: number, key: string) => stub(x, y, key),
      sprite: (x: number, y: number, key: string) => stub(x, y, key),
      container: (x: number, y: number, children: Stub[]) => stub(x, y, undefined, children),
    },
    textures: { exists: () => true },
  };
}

describe('the gun rig', () => {
  const at = { x: 0, y: 0, heading: 0, turret: 0 };
  const loadout = (ids: Record<string, string>) => Object.fromEntries(Object.entries(ids).map(([slot, w]) => [slot, WEAPONS[w as keyof typeof WEAPONS]]));

  it('builds a Behemoth with no turret ring: every gun on its own mount, and no ring muzzle', () => {
    const base = CHASSIS.class2;
    const chassis = { ...base, turrets: [], hardpoints: base.hardpoints.filter((h) => h.ring === undefined) };
    const b = createBehemoth(chassis, loadout({ prow: 'autocannon', spine: 'missileRack', flankL: 'apGuns', flankR: 'apGuns', pd: 'pdLaser' }), 0, 0);
    const rig = new GunRig(standInScene() as never, b);
    expect(rig.turrets).toHaveLength(0);
    // Each weapon's image, and a heat glow for each that heats.
    expect(rig.ownMounts.length).toBeGreaterThanOrEqual(5);
    rig.update(b, at, [], b.hardpoints.map(() => 0.3), 1 / 60);
    expect(rig.muzzle(b, 'prow')).toBeNull();
    const m = rig.drawnMuzzle(b, 'prow')!;
    expect(m.angle).toBeCloseTo(0.3);
    expect(m.x).toBeGreaterThan(22);
  });

  it('builds a Behemoth with two rings: a turret and a barrel on each, recoiling and charring on its own', () => {
    const b = createBehemoth(CHASSIS.class2, loadout({ ...CHASSIS.class2.loadout, dorsalRing: 'heavyCannon' }), 0, 0, ['dorsalRing']);
    expect(b.turrets).toHaveLength(2);
    const rig = new GunRig(standInScene() as never, b);
    expect(rig.turrets).toHaveLength(2);
    const parts = (i: number) => (rig.turrets[i] as unknown as { list: { x: number; texture: { key: string } }[] }).list;
    expect(parts(0).map((p) => p.texture.key)).toEqual(['bh_barrel', 'bh_barrel_heat', 'bh_turret']);
    expect(parts(1).map((p) => p.texture.key)).toEqual(['bh_barrel', 'bh_barrel_heat', 'bh_turret_dorsal']);
    const [main, dorsal] = [parts(0)[0]!.x, parts(1)[0]!.x];
    rig.onFire('dorsalRing', 'heavyCannon');
    b.hardpoints.find((h) => h.slot.id === 'turret')!.integrity.hp = 0;
    rig.update(b, at, [0, 1], [], 1 / 60);
    expect(parts(1)[0]!.x).toBeLessThan(dorsal);
    expect(parts(0)[0]!.x).toBe(main);
    expect(parts(0).map((p) => p.texture.key)).toEqual(['bh_barrel_stub', 'bh_barrel_heat', 'bh_turret_stub']);
    expect(parts(1)[2]!.texture.key).toBe('bh_turret_dorsal');
    expect(rig.muzzle(b, 'dorsalRing')).not.toBeNull();
  });

  it("draws a mount on a turret's roof (the Strider's and the Skimmer's cupola) over the turret, turning on its own", () => {
    for (const id of ['strider', 'skimmer'] as const) {
      const chassis = CHASSIS[id];
      const b = createBehemoth(chassis, loadout(chassis.loadout), 0, 0);
      const rig = new GunRig(standInScene() as never, b);
      const keys = (list: unknown[]) => (list as { texture: { key: string }; x: number; y: number; rotation: number }[]).map((img) => img.texture.key);
      // The cupola's AP guns are apart from the flanks': the hull adds `raised` after `turrets`.
      expect(keys(rig.raised).filter((k) => k === 'wpn_apGuns'), id).toHaveLength(1);
      expect(keys(rig.ownMounts).filter((k) => k === 'wpn_apGuns'), id).toHaveLength(2);
      const cupola = (rig.raised as unknown as { x: number; y: number; rotation: number }[])[0]!;
      expect({ x: cupola.x, y: cupola.y }, id).toEqual(chassis.turrets[0]!.pivot);
      // It takes its own angle, not the ring's.
      const index = b.hardpoints.findIndex((h) => h.slot.id === 'cupola');
      rig.update(b, at, [1], b.hardpoints.map((_, i) => (i === index ? -2 : 0)), 1 / 60);
      expect(cupola.rotation, id).toBe(-2);
      expect((rig.turrets[0] as unknown as { rotation: number }).rotation, id).toBe(1);
    }
    // A hull with nothing on a roof has nothing raised.
    expect(new GunRig(standInScene() as never, createBehemoth(CHASSIS.class2, loadout(CHASSIS.class2.loadout), 0, 0)).raised).toEqual([]);
  });
});

describe("the Dreadnought's turrets, drawn stacked (aft over dorsal over fore)", () => {
  const at = { x: 0, y: 0, heading: 0, turret: 0 };
  /** A Dreadnought facing +x at the origin, its stock guns, a heavy cannon on the dorsal ring if it has one. */
  const dreadnought = (dorsal: boolean) => {
    const loadout = { ...CHASSIS.dreadnought.loadout, ...(dorsal ? { dorsalRing: 'heavyCannon' } : {}) };
    return createBehemoth(CHASSIS.dreadnought, Object.fromEntries(Object.entries(loadout).map(([slot, w]) => [slot, WEAPONS[w as keyof typeof WEAPONS]])), 0, 0, dorsal ? ['dorsalRing'] : []);
  };
  /** The view, and its turret rings bottom to top, by pivot x (fore 24, dorsal 2, aft −20). */
  const build = (b: BehemothState) => {
    const view = hullArt('dreadnought').view(standInScene() as never, b);
    const list = (view.root as unknown as { list: { x: number; list: { texture: { key: string } }[] }[] }).list;
    const rings = list.slice(-b.turrets.length);
    // Each ring holds its turret, and its barrels under it.
    for (const r of rings) expect(r.list.at(-1)!.texture.key).toMatch(/turret/);
    return { view, stacked: rings.map((r) => r.x) };
  };
  /** Turns the rings (in `b.turrets` order: fore, aft, then the dorsal) and draws the view. */
  const turn = (b: BehemothState, view: ReturnType<typeof build>['view'], angles: number[]) => {
    b.turrets.forEach((t, i) => (t.angle = angles[i]!));
    view.update(b, at, angles, b.hardpoints.map(() => 0), 1 / 60, 0, []);
  };

  it('draws the dorsal ring between the fore and the aft, and the aft over the fore without it', () => {
    expect(build(dreadnought(true)).stacked).toEqual([24, 2, -20]);
    expect(build(dreadnought(false)).stacked).toEqual([24, -20]);
  });

  it("brings what's drawn at a muzzle under a higher turret out from under it, and leaves every other muzzle alone", () => {
    const b = dreadnought(true);
    const { view } = build(b);
    const rig = new GunRig(standInScene() as never, b, {});
    // The fore titan cannon swung aft: its tip (x −11) lies under the aft turret (x −34 to −6, facing ahead).
    turn(b, view, [Math.PI, 0, 0]);
    rig.update(b, at, [Math.PI, 0, 0], b.hardpoints.map(() => 0), 1 / 60);
    expect(rig.drawnMuzzle(b, 'turret')!.x).toBeCloseTo(-11, 0);
    const fore = view.drawnMuzzle(b, 'turret')!;
    expect(fore.x).toBeCloseTo(-34, 1);
    expect(fore.covered).toBeCloseTo(23, 1);
    // The flash's place clears the edge by half a flash; it still points along the barrel.
    expect(view.muzzle(b, 'turret')!.x).toBeLessThan(-38);
    expect(view.muzzle(b, 'turret')!.angle).toBeCloseTo(Math.PI);
    // The dorsal gun swung aft too: its tip (x −27) under the aft turret, out at its edge.
    turn(b, view, [Math.PI, 0, Math.PI]);
    expect(view.drawnMuzzle(b, 'dorsalRing')!.x).toBeCloseTo(-34, 1);
    // The aft turret swung ahead over the dorsal one is on top: its muzzle stays at its barrel's tip.
    turn(b, view, [0, 0, 0]);
    rig.update(b, at, [0, 0, 0], b.hardpoints.map(() => 0), 1 / 60);
    expect(view.drawnMuzzle(b, 'aftTurret')).toEqual(rig.drawnMuzzle(b, 'aftTurret'));
    expect(view.muzzle(b, 'aftTurret')).toEqual(rig.muzzle(b, 'aftTurret'));
    // So does a fore gun pointing ahead, and a battery gun (on no ring).
    expect(view.drawnMuzzle(b, 'turret')).toEqual(rig.drawnMuzzle(b, 'turret'));
    expect(view.drawnMuzzle(b, 'battLM')).toEqual(rig.drawnMuzzle(b, 'battLM'));
  });

  it("without the dorsal ring, a fore gun's tip under the aft turret comes out from under it", () => {
    const b = dreadnought(false);
    const { view } = build(b);
    turn(b, view, [Math.PI, 0]);
    expect(view.drawnMuzzle(b, 'turret')!.x).toBeCloseTo(-34, 1);
  });
});
