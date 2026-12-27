import { APPROACHES, APPROACH_IDS, type ApproachId } from '../content/approaches';
import { BIOME_IDS, BIOMES, type BiomeId } from '../content/biomes';
import { MODES, type BattleModeId } from '../content/modes';
import { conditionName, type ConditionId } from '../content/conditions';
import { ADDONS, trailerOf, type AddonId } from '../content/addons';
import { DEPOT_ADDONS, DEPOT_MODULES, DEPOT_WEAPONS } from '../content/depot';
import { TRAILER_MODULES, type ModuleId } from '../content/trailer';
import { WEAPONS, type WeaponId } from '../content/weapons';
import { weaponName } from '../content/weaponGens';
import { CONDITION } from '../content/tuning';
import { CHASSIS, type ChassisId, type HardpointSize } from '../content/chassis';
import { isRingMain } from '../sim/behemoth';
import { fits, loadOf, slotsOf } from '../sim/depot';
import { hashSeed, Rng } from '../sim/rng';
import { battleEnemy, battleSeed, newRun, type RunState } from '../sim/run';
import { createWorld, stepWorld, type World } from '../sim/world';
import { SIM_DT } from '../sim/loop';
import { demoCommand } from '../input/demoBot';
import { GLYPH_H, LINE_H } from '../render/text/textLayout';

/**
 * The title screen's attract mode: a run of short clips, one per biome in turn, each a battle the
 * autopilot (`input/demoBot.ts`) plays behind the menu on the next hull in turn. Every clip opens
 * mid-fight: the sim is run ahead (`preroll`) before the first frame is drawn.
 */

export interface DemoClip {
  seed: number;
  biome: BiomeId;
  approach: ApproachId | null;
  mode: BattleModeId;
  /** Seconds of battle simulated before the clip is shown. */
  preroll: number;
  /** Seconds it's shown before the next one. */
  length: number;
  /** A shorter strip for a Breach, so its fortress is in view. */
  battleLength?: number;
  threat: number;
  /** Now and then a clip at night or in a storm (or a thunderstorm; SPEC §4.6), to show them off. */
  condition: ConditionId | null;
  /** A Behemoth fitted out at random (`demoLoadout`) on the clip's hull (`chassis`), so the show samples the hulls, weapons, and setups. */
  loadout: DemoLoadout;
}

/** What a clip's Behemoth is fitted with: add-ons, trailer modules, and a weapon on every hardpoint. */
export interface DemoLoadout {
  /** The hull (the clip's turn, `?attract=`, or the autopilot bench's `--hull`); missing = the Class II. */
  chassis?: ChassisId;
  addons: AddonId[];
  bays: (ModuleId | null)[];
  /** Its deck bays' modules, first first (a hull with deck bays); missing = the hull's starting ones. */
  deck?: (ModuleId | null)[];
  /** Weapon per hardpoint slot id. */
  weapons: Record<string, WeaponId>;
  /** Slots left empty, the hull's own guns taken off (a hull that can't carry a gun on every mount); missing = none. */
  empty?: string[];
}

/**
 * Shown per clip, and how busy the battles are (above the opening battle's threat, for the show).
 * Every `conditionEvery`th clip is fought at night or in a storm, by turns.
 */
export const DEMO = {
  length: 10,
  threat: 10,
  fade: 0.4,
  conditionEvery: 4,
  /** Odds each add-on is bolted on, and each trailer bay is filled. */
  addonChance: 0.4,
  bayChance: 0.75,
  /** A loadout heavier than this share of the tread capacity, less what a lift carries (`liftShare`), is rolled again (a crawling hull is a dull show). */
  maxLoad: 1.1,
  /**
   * The share of what a lift could carry at full output (the Skimmer's) that a random fit may lean on,
   * in the budget and the check alike, so a previewed hull keeps some of its reactor for its guns.
   */
  liftShare: 0.5,
  /** Tries before falling back to the stock Behemoth. */
  tries: 8,
  /** Clips a hull turn: after this many (two rounds of the six) the turn steps on one hull more, so the night and storm clips reach every hull. */
  hullStep: 12,
  /** The caption's width, as a share of the screen's (a Carrier's guns and bays at 480 wrap within its lines). */
  captionW: 0.25,
  /** Where the title's menu band starts, as a share of the screen's height (`TitleScene`): the caption stays above it. */
  menuBand: 0.25,
};

/** The caption's gap from the screen's top and left edges, in pixels. */
export const CAPTION_MARGIN = 6;

/** The most lines the caption takes on a screen this tall, so it stays above the title's menu band. */
export function demoCaptionLines(height: number): number {
  return Math.floor((Math.round(height * DEMO.menuBand) - 1 - CAPTION_MARGIN - GLYPH_H) / LINE_H) + 1;
}

/** The hulls in the order the clips take them: the title's Hull row's (`CHASSIS` order), the Class II first. */
const DEMO_HULLS = Object.keys(CHASSIS) as ChassisId[];

/** Clip `i`'s hull: the next one each clip, one more after every `DEMO.hullStep` clips. */
export function demoHull(i: number): ChassisId {
  return DEMO_HULLS[(i + Math.floor(i / DEMO.hullStep)) % DEMO_HULLS.length]!;
}

/** Modes in the order the clips walk through them (offset per pass, so a biome doesn't always get the same one). */
const MODE_ORDER: readonly BattleModeId[] = ['assault', 'chase', 'breach', 'intercept', 'gauntlet'];

/**
 * Clip `i` of the show: biomes in turn, modes rotating, the approach drawn from the seed, the hulls in
 * turn (`demoHull`), or `hull` every time (`?attract=`).
 */
export function demoClip(i: number, seed: number, hull: ChassisId = demoHull(i)): DemoClip {
  // Biome b on pass k gets mode b + k, so each pass gives every biome the next mode.
  const b = i % BIOME_IDS.length;
  const pass = Math.floor(i / BIOME_IDS.length);
  const biome = BIOME_IDS[b]!;
  const mode = MODE_ORDER[(b + pass) % MODE_ORDER.length]!;
  const approaches: (ApproachId | null)[] = [null, ...APPROACH_IDS];
  const approach = approaches[hashSeed(seed, 0xde30) % approaches.length]!;
  const turn = Math.floor(i / DEMO.conditionEvery);
  // A storm where the biome has thunderstorms brings its lightning, to show it off.
  const storm: ConditionId = CONDITION.lightning.chance[biome] > 0 ? 'thunderstorm' : 'storm';
  const condition: ConditionId | null = i % DEMO.conditionEvery === DEMO.conditionEvery - 1 ? (turn % 2 === 0 ? 'night' : storm) : null;
  const base = { seed, biome, approach, mode, length: DEMO.length, threat: DEMO.threat, condition, loadout: { chassis: hull, ...demoLoadout(seed, hull) } };
  // Start where the action is: a few posts in (Assault), the convoy just caught up with (Chase),
  // the fortress coming into range (Breach, on a short strip).
  if (mode === 'chase') return { ...base, preroll: 5 };
  // The train has pulled out of its station and the hull is closing on its tail.
  if (mode === 'intercept') return { ...base, preroll: 6 };
  // The first attack train is coming into view.
  if (mode === 'gauntlet') return { ...base, preroll: 8 };
  if (mode === 'breach') return { ...base, preroll: 7, battleLength: 1100 };
  return { ...base, preroll: 16 };
}

/**
 * Parts the depots sell that the attract mode leaves out, so each seed's loadout (and the bench's)
 * stays what it was before they came in: the combat drone bays, the BFR cradle, and the ECM suite
 * (Dec 7, 2026), the Lance's tail sponson, and the amphibious kit (Dec 26). Taking one off this list
 * changes every seed's loadout.
 */
const LATER_PARTS: ReadonlySet<string> = new Set<AddonId | ModuleId>(['ecmSuite', 'sentinelBay', 'hunterBay', 'bfrCradle', 'tailSponson', 'amphibKit']);

/** The later add-ons the Class II can't take (the Lance's tail sponson): drawn for their own hull on the hull's own stream. */
const OWN_ADDONS = (Object.keys(DEPOT_ADDONS) as AddonId[]).filter((id) => LATER_PARTS.has(id) && !CHASSIS.class2.addonMounts[id]);

/**
 * A Behemoth fitted out at random from what depots sell (SPEC §8.2): each add-on at
 * `DEMO.addonChance`, the trailer's bays filled at `DEMO.bayChance`, and every hardpoint given a
 * weapon that fits it, a different one wherever there's a choice. Weapons are picked big slots
 * first within what the treads can carry (`DEMO.maxLoad` of capacity, plus `DEMO.liftShare` of what a
 * lift could carry over it at full output), keeping enough back for the lightest weapon on each slot
 * still to fill; up to `DEMO.tries` times, then the stock hull. Another hull that never managed every
 * mount arms what it can carry instead, big slots first, and leaves the rest empty. Seeded, so a clip replays. On a hull other than the
 * Class II, the add-ons it can't take or is built with are dropped after the draw, so the draws stay
 * the Class II's; what only another hull has (its deck bays, filled at `DEMO.bayChance` from every
 * module, and an add-on only it takes, at `DEMO.addonChance`) is drawn on a stream of its own.
 */
export function demoLoadout(seed: number, chassis: ChassisId = 'class2'): DemoLoadout {
  const hull = CHASSIS[chassis];
  const rng = new Rng(hashSeed(seed, 0xd10a));
  const pick = <T>(xs: readonly T[]): T => xs[rng.int(0, xs.length - 1)]!;
  const own = new Rng(hashSeed(seed, 0xd10b));
  const allModules = Object.keys(DEPOT_MODULES) as ModuleId[];
  for (let i = 0; i < DEMO.tries; i++) {
    // One trailer at most: of the ones drawn, one at random.
    const drawn = (Object.keys(DEPOT_ADDONS) as AddonId[])
      .filter((id) => !LATER_PARTS.has(id))
      .filter(() => rng.chance(DEMO.addonChance))
      .filter((id) => hull.addonMounts[id] && !hull.builtIn?.includes(id));
    const trailers = drawn.filter((id) => ADDONS[id].kind === 'trailer');
    const towed = trailers.length > 0 ? pick(trailers) : null;
    const addons = [...drawn.filter((id) => ADDONS[id].kind !== 'trailer' || id === towed), ...OWN_ADDONS.filter((id) => hull.addonMounts[id] && own.chance(DEMO.addonChance))];
    const modules = allModules.filter((id) => !LATER_PARTS.has(id));
    const bayCount = trailerOf(addons)?.bays.length ?? 0;
    const bays = Array.from({ length: bayCount }, () => (rng.chance(DEMO.bayChance) ? pick(modules) : null));
    const deck = hull.deckBays?.map(() => (own.chance(DEMO.bayChance) ? allModules[own.int(0, allModules.length - 1)]! : null));
    const bare = newRun(seed, chassis, addons, {}, bays, undefined, undefined, undefined, undefined, deck).behemoth;
    // The hull's own slots, big ones first, and what each could take.
    const slots = slotsOf(bare)
      .filter((slot) => slot.position !== 'trailer')
      .sort((p, q) => SIZE_ORDER.indexOf(p.size) - SIZE_ORDER.indexOf(q.size))
      .map((slot) => ({ slot, fit: (Object.keys(DEPOT_WEAPONS) as WeaponId[]).filter((id) => fits(bare, slot.id, id)) }));
    // Tons left for weapons: the load with every hull slot emptied, against the limit and the share of
    // what a lift could carry over it at full output that a fit may use (the Skimmer's; nothing on any other hull).
    const load = loadOf(bare);
    const armed = bare.hardpoints.reduce((t, h) => t + (h.weapon && slots.some((s) => s.slot.id === h.slot) ? (WEAPONS[h.weapon].mass ?? 0) : 0), 0);
    const room = load.capacity * DEMO.maxLoad + DEMO.liftShare * load.lift.most - (load.mass - armed);
    const lightest = (fit: WeaponId[]) => (fit.length > 0 ? Math.min(...fit.map((id) => WEAPONS[id].mass ?? 0)) : 0);
    const arm = (armedSlots: typeof slots): Record<string, WeaponId> => {
      let budget = room;
      const weapons: Record<string, WeaponId> = {};
      armedSlots.forEach(({ slot, fit }, k) => {
        const reserve = armedSlots.slice(k + 1).reduce((t, s) => t + lightest(s.fit), 0);
        const affordable = fit.filter((id) => (WEAPONS[id].mass ?? 0) <= budget - reserve);
        const fresh = affordable.filter((id) => !Object.values(weapons).includes(id));
        const options = fresh.length > 0 ? fresh : affordable.length > 0 ? affordable : fit.length > 0 ? [fit.reduce((a, b) => ((WEAPONS[a].mass ?? 0) <= (WEAPONS[b].mass ?? 0) ? a : b))] : [];
        if (options.length === 0) return;
        const id = pick(options);
        weapons[slot.id] = id;
        budget -= WEAPONS[id].mass ?? 0;
      });
      return weapons;
    };
    // The load less what the lift carries, up to its share of what it could on the new hull's full
    // output, against the limit.
    const within = (l: DemoLoadout) => {
      const fitted = loadOf(loadoutRun(seed, { ...l, chassis }).behemoth);
      return fitted.mass - Math.min(fitted.lift.carried, DEMO.liftShare * fitted.lift.most) <= fitted.capacity * DEMO.maxLoad;
    };
    const full: DemoLoadout = { addons, bays, weapons: arm(slots), ...(deck ? { deck } : {}) };
    if (within(full)) return full;
    // A hull other than the Class II that couldn't arm every mount on any try (the Strider with its
    // add-ons, the Skimmer now and then) leaves as few empty as it must, those whose lightest gun weighs most first but never its biggest
    // (the main gun), and arms the rest at random as usual, with the last try's parts: its clips are
    // fitted at random too.
    if (chassis !== 'class2' && i === DEMO.tries - 1) {
      const kept = [...slots];
      const order = slots.slice(1).filter((s) => s.fit.length > 0).sort((p, q) => lightest(q.fit) - lightest(p.fit));
      for (const s of order) {
        if (kept.reduce((t, k) => t + lightest(k.fit), 0) <= room) break;
        kept.splice(kept.indexOf(s), 1);
      }
      const weapons = arm(kept);
      const empty = slots.filter((s) => s.fit.length > 0 && !weapons[s.slot.id]).map((s) => s.slot.id);
      const some: DemoLoadout = { ...full, weapons, ...(empty.length > 0 ? { empty } : {}) };
      if (within(some)) return some;
    }
  }
  // Too much bolted on every time (the Class II), or more than the hull carries with its mounts
  // empty: the stock Behemoth, its own guns spelled out.
  const stock = newRun(seed, chassis).behemoth;
  return { addons: [], bays: [], weapons: Object.fromEntries(stock.hardpoints.filter((h) => h.weapon).map((h) => [h.slot, h.weapon!])) };
}

const SIZE_ORDER: readonly HardpointSize[] = ['L', 'M', 'S'];

/** The throwaway run a clip is played on: its seed, fitted with its loadout. */
export function demoRun(clip: DemoClip): RunState {
  return loadoutRun(clip.seed, clip.loadout);
}

function loadoutRun(seed: number, { chassis, addons, weapons, bays, deck, empty }: DemoLoadout): RunState {
  const run = newRun(seed, chassis, addons, weapons, bays, undefined, undefined, undefined, undefined, deck);
  for (const h of run.behemoth.hardpoints) if (empty?.includes(h.slot)) Object.assign(h, { weapon: null, ammo: null, shell: null, binding: null });
  return run;
}

/**
 * The clip's caption (top left, above the title's menu): its hull by the Hull row's name, where it is,
 * the mode and the weather, and what it's fighting with: every L gun, and the gun in each ring's main
 * slot whatever its size (the Carrier's island), as the bench counts main guns, then the modules in
 * its deck bays.
 */
export function demoCaption(clip: DemoClip): string {
  const b = demoRun(clip).behemoth;
  const where = clip.approach ? `${BIOMES[clip.biome].name} - ${APPROACHES[clip.approach].name}` : BIOMES[clip.biome].name;
  const weather = clip.condition ? ` - ${conditionName(clip.condition, clip.biome)}` : '';
  const slots = slotsOf(b);
  const guns = b.hardpoints.flatMap((h) => {
    const slot = slots.find((s) => s.id === h.slot);
    return h.weapon && slot && (slot.size === 'L' || isRingMain(slot)) ? [weaponName(h.weapon, h.gen)] : [];
  });
  // Then what's in its deck bays (the Carrier's drones), by the module's name, a count for several of one.
  const held = (b.deck ?? []).flatMap((bay) => (bay ? [TRAILER_MODULES[bay.module].name] : []));
  for (const name of new Set(held)) {
    const n = held.filter((h) => h === name).length;
    guns.push(n > 1 ? `${n} ${name}s` : name);
  }
  return `${CHASSIS[clip.loadout.chassis ?? 'class2'].name}\n${where}\n${MODES[clip.mode].name}${weather}\n${guns.join(', ')}`;
}

/**
 * A clip's battle, as the title plays it (and the autopilot bench, `dev/bench.ts`): its throwaway run
 * and loadout, its biome, mode, threat, and condition, on a field `fieldRows` tiles across.
 */
export function createDemoWorld(clip: DemoClip, frameWidth: number, fieldRows: number): World {
  const run = demoRun(clip);
  const recipe = { biome: clip.biome, approach: clip.approach };
  return createWorld({
    seed: battleSeed(run),
    recipe,
    frameWidth,
    fieldRows,
    behemoth: run.behemoth,
    ...battleEnemy(run, recipe),
    threat: clip.threat,
    ...(clip.battleLength !== undefined ? { battleLength: clip.battleLength } : {}),
    objective: { mode: clip.mode, strength: 'normal' },
    condition: clip.condition,
    sighted: run.sighted,
  });
}

/**
 * Runs a clip's battle ahead to where the show starts (`preroll`), with the first wave pulled in,
 * what the picture follows of it (its lamp posts and its lit buildings, made on its terrain) stepped
 * after every step as in play, so what the hull, its trailer, or a blast passed over in that time
 * lies flat or dark when the clip is first shown.
 */
export function prerollDemo(w: World, clip: DemoClip, ...follow: { step(w: World): void }[]): void {
  // The first reinforcements come early: there's only time for a glimpse.
  w.encounter.alert.next = Math.min(w.encounter.alert.next, clip.preroll + 3);
  for (const f of follow) f.step(w);
  for (let t = 0; t < clip.preroll && !w.behemoth.destroyed && w.extractedAt === null; t += SIM_DT) {
    stepWorld(w, demoCommand(w));
    for (const f of follow) f.step(w);
    w.events.length = 0;
  }
}
