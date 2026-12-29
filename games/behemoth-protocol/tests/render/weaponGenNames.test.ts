import { describe, expect, it, vi } from 'vitest';
import type { Gen } from '../../src/content/upgrades';
import { DEPOT_WEAPONS } from '../../src/content/depot';
import { firstGen, gensOf, weaponAt } from '../../src/content/weaponGens';
import { battleLayout } from '../../src/config';
import { charsIn, fitRow } from '../../src/render/text/textLayout';
import { shellsOf, WEAPONS, withShell, type WeaponId } from '../../src/content/weapons';
import type { HardpointState } from '../../src/sim/behemoth';
import { botDepotStep } from '../../src/input/botRun';
import { stripGroups, stripName } from '../../src/render/hud/hud';
import { demoCaption, demoClip } from '../../src/scenes/demo';
import { DepotScene } from '../../src/scenes/DepotScene';
import { MapScene } from '../../src/scenes/MapScene';
import { devLasers } from '../../src/sim/dev';
import { openDepot, type DepotStockItem } from '../../src/sim/depot';
import { newRun, restoreBehemoth, type BehemothSnapshot, type RunState } from '../../src/sim/run';
import { depotKey } from '../../src/sim/sectorMap';
import { createWorld } from '../../src/sim/world';

/** A weapon's generation wherever a fitted or offered weapon is named (SPEC §8.2a): "Gen 3 cannon" above its first, plain at it. */

vi.mock('phaser', () => ({ default: { Scene: class {}, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));
vi.mock('../../src/scenes/flow', () => ({ checkpoint: vi.fn(), enterNode: vi.fn() }));
// The attract mode's hulls are always fitted at the first generation: a test can step every weapon a new run is fitted with.
const stepRuns = vi.hoisted(() => ({ gen: undefined as Gen | undefined }));
vi.mock('../../src/sim/run', async (original) => {
  const m = await original<typeof import('../../src/sim/run')>();
  return {
    ...m,
    newRun: (...args: Parameters<typeof m.newRun>) => {
      const run = m.newRun(...args);
      if (stepRuns.gen) for (const h of run.behemoth.hardpoints) if (h.weapon && gensOf(h.weapon).includes(stepRuns.gen)) h.gen = stepRuns.gen;
      return run;
    },
  };
});

/** A stock Class II with the given slots' weapons at a generation. */
function stepped(gens: Record<string, Gen>, weapons: Record<string, WeaponId> = {}): BehemothSnapshot {
  const s = structuredClone(newRun(1).behemoth);
  for (const h of s.hardpoints) {
    if (weapons[h.slot]) h.weapon = weapons[h.slot]!;
    if (gens[h.slot]) h.gen = gens[h.slot];
  }
  return s;
}

describe("the HUD's weapon strip", () => {
  const rows = (s: BehemothSnapshot) => stripGroups(restoreBehemoth(s, 0, 0)).map(stripName);

  it('names a stepped gun by its short name with its generation written short (G2, G3), its shell, and how many; a first generation as before', () => {
    expect(rows(stepped({}))).toEqual(['Cannon', 'Autocannon', 'Missiles', 'AP guns x2', 'PD laser']);
    const s = stepped({ turret: 3, prow: 2, spine: 3, flankL: 3, flankR: 3, pd: 2 });
    s.hardpoints.find((h) => h.slot === 'turret')!.shell = 'ap';
    expect(rows(s)).toEqual(['G3 cannon AP', 'G2 autocannon', 'G3 missiles', 'G3 AP guns x2', 'G2 PD laser']);
    const how = stepped({ turret: 2 }, { turret: 'siegeHowitzer' });
    how.hardpoints.find((h) => h.slot === 'turret')!.shell = 'incendiary';
    expect(rows(how)[0]).toBe('G2 howitzer INC');
  });

  it('fits every stepped row of one gun whole on the strip at 480x270 with nothing beside it, as the first generation’s widest does', () => {
    const chars = charsIn(battleLayout({ width: 480, height: 270 }, 16).fieldX - 12);
    const names: string[] = [];
    for (const id of Object.keys(DEPOT_WEAPONS) as WeaponId[]) {
      for (const gen of gensOf(id).filter((g) => g > firstGen(id))) {
        for (const shell of [null, ...shellsOf(weaponAt(id, gen)).slice(1)]) {
          names.push(stripName([{ weapon: withShell(weaponAt(id, gen), shell), shell } as unknown as HardpointState]));
        }
      }
    }
    expect(names.length).toBeGreaterThan(30);
    for (const name of names) expect(name).toMatch(/^G[23] /);
    const widest = names.reduce((a, b) => (b.length > a.length ? b : a));
    expect(fitRow(`LMB ${widest}`, '', chars)[0]).toBe(`LMB ${widest}`);
    expect(fitRow('LMB Howitzer INC x2', '', chars)[0]).toBe('LMB Howitzer INC x2');
  });

  it('a Gen 1 and a Gen 3 of the same gun on one trigger are two rows, as two shells are', () => {
    const b = restoreBehemoth(stepped({ flankR: 3 }), 0, 0);
    const flanks = stripGroups(b).filter((g) => g[0]!.weapon!.id === 'apGuns');
    expect(flanks.map((g) => g.map((h) => h.slot.id))).toEqual([['flankL'], ['flankR']]);
    expect(flanks.map(stripName)).toEqual(['AP guns', 'G3 AP guns']);
  });
});

describe("the sector map's depot preview", () => {
  it('lists each weapon for sale by its name at its generation, and one at its first by its plain name', () => {
    const run = newRun(5);
    // A depot in the second sector, offered as the next choice, whose stock (as it will be drawn) has weapons at their first generation and above.
    const depots = run.map.sectors[1]!.nodes.filter((n) => n.kind === 'depot').map((n) => ({ sector: 1, node: n.id }));
    const pos = depots.find((p) => {
      const { stock } = openDepot(run, run.behemoth, depotKey(p), p.sector);
      return stock.some((i) => i.gen) && stock.some((i) => !i.gen);
    })!;
    expect(pos).toBeDefined();
    const { stock } = openDepot(run, run.behemoth, depotKey(pos), pos.sector);
    const m = new MapScene() as unknown as Record<string, unknown> & { init: (c: unknown) => void; drawIntel: () => void };
    m.init({ run, persist: false });
    const said: string[] = [];
    m.text = (_x: number, y: number, t: string) => (said.push(t), { text: t, y, height: 7, lineSpacing: 0, scaleY: 1, destroy() {} });
    Object.assign(m, { options: [pos], hover: pos, visited: () => false });
    m.drawIntel();
    const start = said.indexOf('Weapons for sale') + 1;
    expect(start).toBeGreaterThan(0);
    expect(said.slice(start, start + stock.length)).toEqual(stock.map((i) => (i.gen ? `Gen ${i.gen} ${WEAPONS[i.weapon].name.toLowerCase()}` : WEAPONS[i.weapon].name)));
  });
});

describe("the title's attract caption", () => {
  it("names a hull's main guns at their generation, and at their first as before", () => {
    const clip = demoClip(0, 7, 'class2');
    const guns = (gen?: Gen) => {
      stepRuns.gen = gen;
      try {
        return demoCaption(clip).split('\n').at(-1)!;
      } finally {
        stepRuns.gen = undefined;
      }
    };
    const plain = guns();
    expect(plain).not.toMatch(/Gen/);
    const names = plain.split(', ');
    expect(guns(3)).toBe(names.map((n) => `Gen 3 ${n.toLowerCase()}`).join(', '));
  });
});

describe("the autopilot's reasons", () => {
  /** A stock Class II at a depot with salvage to spend, its stock set. */
  function atDepot(s: BehemothSnapshot, stock: DepotStockItem[]): RunState {
    const run = newRun(1);
    const depot = openDepot(run, run.behemoth);
    return { ...run, behemoth: s, battle: 1, next: 'depot', salvage: 9000, depot: { ...depot, stock, trial: undefined, addons: [], modules: [], grades: [], armorOffer: undefined } };
  }

  it('buys a weapon by its name at its generation', () => {
    const s = stepped({});
    Object.assign(s.hardpoints.find((h) => h.slot === 'prow')!, { weapon: null, ammo: null });
    expect(botDepotStep(atDepot(s, [{ weapon: 'autocannon', gen: 2, sold: false }]), 'standard')?.why).toBe('Buys Gen 2 autocannon');
    expect(botDepotStep(atDepot(s, [{ weapon: 'autocannon', sold: false }]), 'standard')?.why).toBe('Buys Autocannon');
  });

  it('repairs a fitted weapon by its name at its generation', () => {
    const s = stepped({ turret: 3 });
    s.hardpoints.find((h) => h.slot === 'turret')!.hp = 1;
    expect(botDepotStep(atDepot(s, []), 'standard')?.why).toMatch(/^Repairs Gen 3 heavy cannon \(/);
    const plain = stepped({});
    plain.hardpoints.find((h) => h.slot === 'turret')!.hp = 1;
    expect(botDepotStep(atDepot(plain, []), 'standard')?.why).toMatch(/^Repairs Heavy cannon \(/);
  });
});

describe("the dev console's lasers lever", () => {
  it('names a stepped laser at its generation, and a first generation as before', () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
    w.encounter.off = true;
    const [turret, flank] = ['turret', 'flankL'].map((id) => w.behemoth.hardpoints.find((h) => h.slot.id === id)!);
    turret!.weapon = WEAPONS.heavyLaser;
    flank!.weapon = weaponAt('pulseLaser', 3);
    expect(devLasers(w)).toBe('Fired: heavy laser, Gen 3 pulse laser');
  });
});

describe('the depot', () => {
  /** What the depot draws, in order: each text, and each button as [label|right]. */
  function depotSays(run: RunState, draw: 'drawStock' | 'drawPanel' | 'drawHeader', selection: unknown = null, sector?: number): string[] {
    const d = new DepotScene() as unknown as Record<string, unknown> & { init: (c: unknown) => void } & Record<typeof draw, () => void>;
    d.init({ run, persist: false, ...(sector !== undefined ? { sector } : {}) });
    const said: string[] = [];
    const fake = { setOrigin: () => fake, setInteractive: () => fake, on: () => fake, setFillStyle: () => fake, setDepth: () => fake, destroy() {} };
    d.add = { rectangle: () => fake };
    d.showLoad = () => {};
    d.text = (_x: number, y: number, t: string) => (said.push(t), { ...fake, text: t, y, lineSpacing: 0, scaleY: 1, width: t.length * 4 });
    d.button = (_x: number, y: number, _w: number, label: string, right: string) => (said.push(`[${label}|${right}]`), y + 13);
    d.selection = selection;
    d[draw]();
    return said;
  }
  const at = (s: BehemothSnapshot, stock: DepotStockItem[] = []): RunState => {
    const run = newRun(1);
    return { ...run, behemoth: s, battle: 1, next: 'depot', salvage: 9000, depot: { ...openDepot(run, run.behemoth), stock, trial: undefined, addons: [], modules: [], grades: [], armorOffer: undefined } };
  };

  it("names a fitted stepped weapon's repair without its generation: the panel's title says it", () => {
    const s = stepped({ turret: 3 });
    s.hardpoints.find((h) => h.slot === 'turret')!.hp = 50;
    const said = depotSays(at(s), 'drawPanel', { kind: 'part', id: 'turret' });
    expect(said).toContain('Gen 3 heavy cannon');
    expect(said.filter((t) => t.startsWith('[Repair'))).toEqual([expect.stringMatching(/^\[Repair cannon\|/)]);
  });

  it('lists a stepped weapon whose name would be cut short by its short name, so the generation and the weapon show; a first generation as before', () => {
    const rows = depotSays(at(stepped({}), [
      { weapon: 'ballisticMissile', gen: 3, sold: false },
      { weapon: 'ballisticMissile', sold: false },
      { weapon: 'siegeHowitzer', gen: 3, sold: false },
      { weapon: 'apGuns', gen: 2, sold: false },
    ]), 'drawStock').filter((t) => t.startsWith('['));
    expect(rows.map((r) => r.slice(1, 25).trimEnd())).toEqual(['Gen 3 ballistic', 'Ballistic missile lau..', 'Gen 3 siege howitzer', 'Gen 2 AP guns']);
  });

  it("a practice depot's header names the sector it stands in, and the sector its stock is drawn for where that is another", () => {
    const line = (sector?: number) => depotSays(at(stepped({})), 'drawHeader', null, sector).find((t) => t.startsWith('Sector'));
    // The run stands in sector 1 (its biome beside it); the stock drawn for sector 4 is named after them.
    expect(line(3)).toMatch(/^Sector 1: \S.*   Stock for sector 4$/);
    expect(line(0)).toMatch(/^Sector 1: /);
    expect(line(0)).not.toContain('Stock for');
    expect(line()).toMatch(/^Sector 1: /);
    expect(line()).not.toContain('Stock for');
  });
});
