import { describe, expect, it, vi } from 'vitest';
import { ARMOR_ARCS, CHASSIS } from '../../src/content/chassis';
import { DEPOT_TRACKS } from '../../src/content/depot';
import { ARMOR_KIND, DEPOT } from '../../src/content/tuning';
import { ARMOR_GRADES, ARMOR_KINDS, ARMOR_PARTS, armorKindLines, type ArmorFit, type ArmorKind, type Gen } from '../../src/content/upgrades';
import { applyAction, fittedChassis, openDepot, quote, type DepotArmorItem, type DepotState } from '../../src/sim/depot';
import { newRun, type BehemothSnapshot, type RunState } from '../../src/sim/run';
import { sampleSurvivors } from '../../src/sim/survivors';
import { DepotScene } from '../../src/scenes/DepotScene';
import { survivorFit } from '../../src/scenes/TitleScene';

// The depot's and the title's screens are stood up without Phaser, for what they say.
vi.mock('phaser', () => ({ default: { Scene: class {}, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));
vi.mock('../../src/scenes/flow', () => ({ checkpoint: vi.fn(), enterNode: vi.fn(), startEndless: vi.fn(), randomSeed: () => 42 }));
vi.mock('../../src/scenes/recordHooks', () => ({ pageSurvivors: vi.fn(() => ({ list: [], samples: false })) }));

/**
 * Kinds of armor at the depot (SPEC §5.7, section 2): at most one armor a depot, plain or of a kind drawn
 * evenly from four on the armor's own stream, offered by the rule, priced, fitted whole, and named.
 */

const GENS: Gen[] = [1, 2, 3];
const ARMORS: (ArmorKind | undefined)[] = [undefined, ...ARMOR_KINDS];
const name = (k: ArmorKind | undefined) => k ?? 'plain';
const stock = newRun(5).behemoth;
const hull = (fit?: ArmorFit): BehemothSnapshot => {
  const { armorFit: _, ...s } = stock;
  return fit ? { ...s, armorFit: fit } : s;
};
/** Every item of a depot but its armor offer. */
const rest = (d: DepotState) => {
  const { armorOffer: _, ...others } = d;
  return others;
};
/** Every armor offer a hull gets in `n` depots of a sector, as `kind gen` (plain for none). */
function offers(s: BehemothSnapshot, sector: number, n = 1500): Map<string, number> {
  const seen = new Map<string, number>();
  for (let key = 0; key < n; key++) {
    const o = openDepot({ seed: 5, battle: 1 }, s, key, sector).armorOffer;
    if (!o) continue;
    expect(o.sold).toBe(false);
    // A plain armor carries no `kind` key at all.
    if (!o.kind) expect('kind' in o).toBe(false);
    const k = `${name(o.kind)} ${o.gen}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  return seen;
}

/** A run at a depot with plenty of salvage, a trailer in tow (its armor is not a zone), offering `offer`, on a hull fitted `fit`. */
function at(offer: Omit<DepotArmorItem, 'sold'>, fit?: ArmorFit, salvage = 3000): RunState {
  const run = newRun(11, 'class2', ['trailer']);
  const s = { ...run.behemoth, ...(fit ? { armorFit: fit } : {}) };
  for (const arc of ARMOR_ARCS) s.armor[arc] = fittedChassis(s).armor[arc];
  return { ...run, behemoth: s, battle: 1, next: 'depot', salvage, depot: { ...openDepot({ seed: run.seed, battle: 1 }, s), armorOffer: { ...offer, sold: false } } };
}
const BUY = { kind: 'installGrade', armor: true } as const;

describe("the draw, on the armor's own stream", () => {
  it('the armors that may be offered come up evenly, and on a Gen 1 hull a depot has one at the chance in every sector', () => {
    // 4,000 depots a sector: about 800 offers. Each count within four standard deviations of its share.
    const N = 4000;
    const within = (n: number, of: number, p: number) => Math.abs(n - of * p) < 4 * Math.sqrt(of * p * (1 - p));
    for (let sector = 0; sector < 5; sector++) {
      const counts = new Map<string, number>();
      let offered = 0;
      for (let key = 0; key < N; key++) {
        const o = openDepot({ seed: 3, battle: 1 }, hull(), key, sector).armorOffer;
        if (!o) continue;
        offered++;
        counts.set(name(o.kind), (counts.get(name(o.kind)) ?? 0) + 1);
      }
      expect(within(offered, N, DEPOT.armorStock), `sector ${sector + 1}: ${offered}`).toBe(true);
      // Sector 1 offers Gen 1 only (DEPOT.topGen), and a plain armor only above the Gen 1 fitted: the three kinds there, all four after.
      const kinds = sector === 0 ? ['ablative', 'faceHardened', 'reactive'] : ['ablative', 'faceHardened', 'plain', 'reactive'];
      expect([...counts.keys()].sort()).toEqual(kinds);
      for (const [, n] of counts) expect(within(n, offered, 1 / kinds.length), `sector ${sector + 1}: ${JSON.stringify([...counts])}`).toBe(true);
    }
  });

  it('nothing but the armor offer differs between depots for the same seed and sector beside hulls of each kind and of composite', () => {
    const hulls = GENS.flatMap((gen) => ARMORS.map((kind) => hull(gen === 1 && !kind ? undefined : { gen, ...(kind ? { kind } : {}) })));
    const run = { seed: 9, battle: 1, arsenal: { open: [], progress: {} } };
    for (let key = 0; key < 120; key++)
      for (let sector = 0; sector < DEPOT.genOdds.length; sector++) {
        const first = rest(openDepot(run, hulls[0], key, sector));
        for (const s of hulls.slice(1)) expect(rest(openDepot(run, s, key, sector))).toEqual(first);
      }
  });
});

describe('the offer rule', () => {
  it('on a Gen 1 composite hull: plain only above the grade (Gen 2 up), a kind at Gen 1 too', () => {
    // Sector 4, where Gen 3 may be offered (sector 3 until Dec 28, 2026, when it could).
    const seen = offers(hull(), 3);
    expect(seen.get('plain 1')).toBeUndefined();
    expect(seen.get('plain 2')).toBeGreaterThan(0);
    expect(seen.get('plain 3')).toBeGreaterThan(0);
    for (const k of ARMOR_KINDS) for (const gen of GENS) expect(seen.get(`${k} ${gen}`), `${k} ${gen}`).toBeGreaterThan(0);
  });

  it('on a Gen 2 reactive hull: plain and reactive only above (Gen 3), another kind at Gen 2 too, nothing below', () => {
    const seen = offers(hull({ gen: 2, kind: 'reactive' }), 3);
    for (const k of ARMORS) expect(seen.get(`${name(k)} 1`)).toBeUndefined();
    expect(seen.get('plain 2')).toBeUndefined();
    expect(seen.get('reactive 2')).toBeUndefined();
    expect(seen.get('plain 3')).toBeGreaterThan(0);
    expect(seen.get('reactive 3')).toBeGreaterThan(0);
    expect(seen.get('faceHardened 2')).toBeGreaterThan(0);
    expect(seen.get('ablative 2')).toBeGreaterThan(0);
  });

  it('a Gen 3 hull gets only kinds at Gen 3, and only of a kind not fitted', () => {
    expect([...offers(hull({ gen: 3 }), 4).keys()].sort()).toEqual(['ablative 3', 'faceHardened 3', 'reactive 3']);
    expect([...offers(hull({ gen: 3, kind: 'ablative' }), 4).keys()].sort()).toEqual(['faceHardened 3', 'reactive 3']);
  });

  it("no grade over the sector's top (DEPOT.topGen): sector 1 Gen 1 only, sectors 2 and 3 up to Gen 2", () => {
    // Before Dec 28, 2026 sector 1 offered up to Gen 2 (a Gen 2 hull got kinds at Gen 2 there) and sectors 2 and 3 up to Gen 3.
    expect(DEPOT.topGen).toEqual([1, 2, 2, 3]);
    expect([...offers(hull(), 0).keys()].sort()).toEqual(['ablative 1', 'faceHardened 1', 'reactive 1']);
    expect([...offers(hull({ gen: 1, kind: 'reactive' }), 0).keys()].sort()).toEqual(['ablative 1', 'faceHardened 1']);
    expect(offers(hull({ gen: 2 }), 0).size).toBe(0);
    expect(offers(hull({ gen: 3 }), 0).size).toBe(0);
    for (const sector of [1, 2]) {
      for (const s of [hull(), hull({ gen: 1, kind: 'reactive' }), hull({ gen: 2 })]) for (const k of offers(s, sector).keys()) expect(k.endsWith(' 3'), k).toBe(false);
      expect([...offers(hull({ gen: 2 }), sector).keys()].sort()).toEqual(['ablative 2', 'faceHardened 2', 'reactive 2']);
      expect(offers(hull({ gen: 3 }), sector).size).toBe(0);
    }
  });

  it('a depot that would offer an armor no grade fits offers none, and the depot repeats', () => {
    for (let key = 0; key < 200; key++) {
      const d = openDepot({ seed: 5, battle: 1 }, hull({ gen: 3, kind: 'reactive' }), key, 0);
      expect(d.armorOffer).toBeUndefined();
      expect(openDepot({ seed: 5, battle: 1 }, hull(), key, 3)).toEqual(openDepot({ seed: 5, battle: 1 }, hull(), key, 3));
    }
  });
});

describe('the price', () => {
  it("an armor of a kind is the grade's price and 80 more: 80, 240, 360 at Gen 1, 2, 3, over a Gen 1 composite armor that sells back nothing", () => {
    expect(ARMOR_KIND.price).toBe(80);
    expect(GENS.map((gen) => quote(at({ gen, kind: 'reactive' }), BUY))).toEqual([80, 240, 360].map((salvage) => ({ ok: true, salvage, actions: 1 })));
    expect(quote(at({ gen: 2 }), BUY)).toEqual({ ok: true, salvage: ARMOR_GRADES[2].price, actions: 1 });
  });

  it("less what the old armor sells back, which counts a kind's step, at its condition", () => {
    const run = at({ gen: 3, kind: 'ablative' }, { gen: 2, kind: 'reactive' });
    const credit = Math.floor((ARMOR_GRADES[2].price + ARMOR_KIND.price) * DEPOT.resale);
    expect(quote(run, BUY)).toEqual({ ok: true, salvage: ARMOR_GRADES[3].price + ARMOR_KIND.price - credit, actions: 1 });
    // A composite Gen 2 armor sells back without the step.
    expect(quote(at({ gen: 3, kind: 'ablative' }, { gen: 2 }), BUY)).toEqual({ ok: true, salvage: ARMOR_GRADES[3].price + ARMOR_KIND.price - Math.floor(ARMOR_GRADES[2].price * DEPOT.resale), actions: 1 });
    // A Gen 1 armor of a kind sells back its 80, at half its integrity left, with its Plate.
    const half = at({ gen: 1, kind: 'faceHardened' }, { gen: 1, kind: 'ablative' });
    half.behemoth.mods = { 'armor.rear': { plate: 1 } };
    const max = fittedChassis(half.behemoth).armor;
    for (const arc of ARMOR_ARCS) half.behemoth.armor[arc] = max[arc] / 2;
    expect(quote(half, BUY)).toEqual({ ok: true, salvage: ARMOR_KIND.price - Math.floor((ARMOR_KIND.price + DEPOT_TRACKS.plate[0]!) * DEPOT.resale * 0.5), actions: 1 });
  });
});

describe('fitting', () => {
  it("replaces the armor whole: one action, every zone at its new full, the fit the offer's grade and kind, the Plate gone, the trailer's armor untouched", () => {
    const run = at({ gen: 2, kind: 'ablative' });
    run.behemoth.mods = { 'armor.front': { plate: 2 }, 'armor.left': { plate: 1 }, reactor: { harden: 1 } };
    run.behemoth.armor.rear = 0;
    run.behemoth.trailer!.armor = 17;
    const q = quote(run, BUY);
    const after = applyAction(run, BUY);
    expect(after.salvage).toBe(run.salvage - (q.ok ? q.salvage : NaN));
    expect(after.depot!.actions).toBe(run.depot!.actions - 1);
    expect(after.depot!.armorOffer).toEqual({ gen: 2, kind: 'ablative', sold: true });
    expect(after.behemoth.armorFit).toEqual({ gen: 2, kind: 'ablative' });
    for (const part of ARMOR_PARTS) expect(after.behemoth.mods[part]).toBeUndefined();
    expect(after.behemoth.mods.reactor).toEqual({ harden: 1 });
    const max = fittedChassis(after.behemoth).armor;
    for (const arc of ARMOR_ARCS) expect(after.behemoth.armor[arc]).toBe(Math.round(CHASSIS.class2.armor[arc] * ARMOR_GRADES[2].armor));
    for (const arc of ARMOR_ARCS) expect(after.behemoth.armor[arc]).toBe(max[arc]);
    expect(after.behemoth.trailer!.armor).toBe(17);
    expect(quote(after, BUY)).toEqual({ ok: false, reason: 'Sold' });
  });

  it('a Gen 1 armor of a kind fits at the same grade, the zones at the chassis figures', () => {
    const run = at({ gen: 1, kind: 'reactive' });
    for (const arc of ARMOR_ARCS) run.behemoth.armor[arc] = 1;
    const after = applyAction(run, BUY);
    expect(after.behemoth.armorFit).toEqual({ gen: 1, kind: 'reactive' });
    for (const arc of ARMOR_ARCS) expect(after.behemoth.armor[arc]).toBe(CHASSIS.class2.armor[arc]);
  });

  it('a plain armor of a higher grade over a kind gives the kind up: no kind key on the fit', () => {
    const after = applyAction(at({ gen: 3 }, { gen: 2, kind: 'reactive' }), BUY);
    expect(after.behemoth.armorFit).toEqual({ gen: 3 });
    expect('kind' in after.behemoth.armorFit!).toBe(false);
  });

  it('refuses plain at or below the grade, a kind below it, and the same kind at it', () => {
    expect(quote(at({ gen: 2 }, { gen: 2, kind: 'reactive' }), BUY)).toEqual({ ok: false, reason: 'Gen 2 fitted' });
    expect(quote(at({ gen: 2 }, { gen: 3 }), BUY)).toEqual({ ok: false, reason: 'Gen 3 fitted' });
    expect(quote(at({ gen: 1, kind: 'ablative' }, { gen: 2 }), BUY)).toEqual({ ok: false, reason: 'Gen 2 fitted' });
    expect(quote(at({ gen: 2, kind: 'reactive' }, { gen: 2, kind: 'reactive' }), BUY)).toEqual({ ok: false, reason: 'Fitted' });
    expect(quote(at({ gen: 1, kind: 'reactive' }, { gen: 1, kind: 'reactive' }), BUY)).toEqual({ ok: false, reason: 'Fitted' });
    // A kind at the grade fitted and another kind, or over composite, is sold.
    expect(quote(at({ gen: 2, kind: 'ablative' }, { gen: 2, kind: 'reactive' }), BUY).ok).toBe(true);
    expect(quote(at({ gen: 2, kind: 'ablative' }, { gen: 2 }), BUY).ok).toBe(true);
  });
});

describe("the depot's screen", () => {
  type Stood = Record<string, unknown> & { init: (c: unknown) => void; drawPanel: () => void; drawStock: () => void };
  /** What the depot says, in order: its text, and each button as [label|price]. */
  function said(run: RunState, selection: unknown, draw: 'drawPanel' | 'drawStock' = 'drawPanel'): string[] {
    const d = new DepotScene() as unknown as Stood;
    d.init({ run, persist: false });
    const out: string[] = [];
    d.text = (_x: number, y: number, t: string) => (out.push(t), { text: t, y, lineSpacing: 0, scaleY: 1, width: t.length * 4 });
    d.button = (_x: number, y: number, _w: number, label: string, right: string) => (out.push(`[${label}|${right}]`), y + 13);
    d.showLoad = () => {};
    d.selection = selection;
    d[draw]();
    return out;
  }
  const only = (run: RunState): RunState => ({ ...run, depot: { ...run.depot!, stock: [], addons: [], modules: [], grades: [], trial: undefined } });
  const PLATE = 'Its Plate goes with it and must be bought again.';
  const LOST = 'Plain armor: the reactive is lost.';

  it('the For sale row names the armor with its kind, its tons over Gen 1, and its price', () => {
    expect(said(only(at({ gen: 1, kind: 'reactive' })), null, 'drawStock')).toContain(`[${'Reactive armor'.padEnd(26)}${'+0t'.padStart(5)}  upgrade|80]`);
    expect(said(only(at({ gen: 3, kind: 'faceHardened' })), { kind: 'armorGrade' }, 'drawStock')).toContain('[> Gen 3 face-hardened armor +24t  upgrade|360]');
    expect(said(only(at({ gen: 2 })), null, 'drawStock')).toContain(`[${'Gen 2 armor'.padEnd(26)}${'+12t'.padStart(5)}  upgrade|160]`);
  });

  it("the offer's panel: its name, its kind's lines, its price, and Replace the armor fitted by name", () => {
    const r = said(at({ gen: 2, kind: 'reactive' }, { gen: 1, kind: 'ablative' }), { kind: 'armorGrade' });
    expect(r[0]).toBe('Gen 2 reactive armor');
    for (const line of armorKindLines('reactive')) expect(r).toContain(line);
    expect(r.some((t) => t.includes('240 salvage'))).toBe(true);
    expect(r).toContain('Arrives whole. The Ablative armor sells back.');
    expect(r.some((t) => t.startsWith('[Replace the Ablative armor'))).toBe(true);
    // A plain one reads as it always did.
    const plain = said(at({ gen: 2 }), { kind: 'armorGrade' });
    expect(plain[0]).toBe('Gen 2 armor');
    expect(plain).toContain(ARMOR_GRADES[2].blurb);
    expect(plain.some((t) => t.startsWith('[Replace the Gen 1 armor'))).toBe(true);
  });

  it('a plain armor of a higher grade over a kind says the kind is lost, beside the Plate line, before the buy: on the offer and on the armor panel', () => {
    const run = at({ gen: 3 }, { gen: 2, kind: 'reactive' });
    run.behemoth.mods = { 'armor.left': { plate: 1 } };
    for (const sel of [{ kind: 'armorGrade' }, { kind: 'part', id: 'armor' }]) {
      const r = said(run, sel);
      const buy = r.findIndex((t) => t.startsWith(sel.kind === 'part' ? '[Gen 3 armor' : '[Replace the Gen 2 reactive armor'));
      expect(buy, r.join(' / ')).toBeGreaterThan(0);
      expect(r.indexOf(PLATE)).toBeGreaterThan(-1);
      expect(r.indexOf(LOST)).toBeGreaterThan(-1);
      expect(Math.max(r.indexOf(PLATE), r.indexOf(LOST))).toBeLessThan(buy);
    }
    // A kind over a kind, or plain over composite, gives nothing up.
    expect(said(at({ gen: 3, kind: 'ablative' }, { gen: 2, kind: 'reactive' }), { kind: 'armorGrade' }).some((t) => t.includes('is lost'))).toBe(false);
    expect(said(at({ gen: 3 }, { gen: 2 }), { kind: 'armorGrade' }).some((t) => t.includes('is lost'))).toBe(false);
  });

  it("the armor panel names a fitted kind, and its Replace with names the offer's", () => {
    const r = said(at({ gen: 2, kind: 'faceHardened' }, { gen: 1, kind: 'reactive' }), { kind: 'part', id: 'armor' });
    expect(r).toContain('Reactive armor');
    expect(r.some((t) => t.startsWith('[Gen 2 face-hardened armor'))).toBe(true);
    // Composite names no kind.
    expect(said(at({ gen: 2 }), { kind: 'part', id: 'armor' }).some((t) => / armor$/.test(t))).toBe(false);
  });
});

describe("the title's survivor line", () => {
  const base = sampleSurvivors(4)[3]!;
  const fitted = (armorFit: ArmorFit) => survivorFit({ ...base, behemoth: { ...base.behemoth, armorFit } });

  it("a composite survivor's line is as it was", () => {
    expect(survivorFit(base)).toBe('Cannon, Autocannon, AP guns x2, Missiles, PD laser.');
    expect(fitted({ gen: 3 })).toBe('Cannon, Autocannon, AP guns x2, Missiles, PD laser.  1 grade.');
  });

  it('an armor of a kind is named as an item of its own; at Gen 1 it is not a grade', () => {
    expect(fitted({ gen: 1, kind: 'reactive' })).toBe('Cannon, Autocannon, AP guns x2, Missiles, PD laser.  Reactive armor.');
    expect(fitted({ gen: 3, kind: 'faceHardened' })).toBe('Cannon, Autocannon, AP guns x2, Missiles, PD laser.  Gen 3 face-hardened armor.  1 grade.');
  });
});
