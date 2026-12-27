import { ADDONS } from '../content/addons';
import { BOT_POLICY, MIN_PATCH, REPAIR_ORDER, type DepotPolicy, type DepotStep, type EventPolicy, type RepairPart } from '../content/botPolicy';
import type { BotStyleId } from '../content/botStyles';
import { ARMOR_ARCS, CHASSIS, type CoreComponent } from '../content/chassis';
import { DEPOT_MODULES, DEPOT_TRACKS, DEPOT_WEAPONS } from '../content/depot';
import { MAP_EVENTS, type EventEffect, type EventPart } from '../content/mapEvents';
import { MODES } from '../content/modes';
import { TRAILER_MODULES } from '../content/trailer';
import { DEPOT } from '../content/tuning';
import { gradeName, TRACKS, type Gen } from '../content/upgrades';
import { weaponName, weaponPrice } from '../content/weaponGens';
import { WEAPONS, type WeaponId } from '../content/weapons';
import { allowedBindings, bayId, deckId } from '../sim/behemoth';
import {
  addonDef,
  areaMissing,
  armorMissing,
  bayPart,
  bindingOf,
  coreMax,
  damageOf,
  driveAreas,
  fits,
  fittedChassis,
  hasBay,
  loadOf,
  quote,
  slotsOf,
  spentIds,
  trailerDef,
  applyAction,
  type DepotAction,
  type DepotState,
} from '../sim/depot';
import { currentEvent, eventOptions, canChoose, munitionsShare, partShare } from '../sim/mapEvents';
import { salvageGain, type BehemothSnapshot, type RunState } from '../sim/run';
import { hiddenEvent, hiddenIntel, nodeAt, reachable, type MapPos } from '../sim/sectorMap';

/**
 * The run bot: a playtest bot's choices between battles (SPEC §12 "Playtest bots"), at the map, the
 * depot, and events, by its play style (`content/botStyles.ts`) and that style's policy
 * (`content/botPolicy.ts`). Pure: no Phaser, no DOM, no `Math.random`; the same run and style
 * always give the same choice, so a bot's whole run is deterministic for its seed, hull, style, and
 * settings.
 *
 * The contract every caller (the headless run bench, the real page) holds to:
 * - These only choose. The caller applies the choice through the game's own functions, as a
 *   player's click would: `enterMapNode` for a route, `applyAction` (and `leaveDepot` on null) for
 *   a depot step, `chooseEventOption` for an event. So the bot pays the game's prices and is held
 *   to its action limits; it has no rule of its own.
 * - They read only what a player could see: the map as drawn (no hidden intel, no fogged event),
 *   the depot's stock and quotes, the event's offered options, the hull's state.
 * - Each comes with `why`: one short plain line (under 40 characters) a screen shows beside it.
 */

/** A line for the screen, held under 40 characters. */
function line(s: string): string {
  return s.length < 40 ? s : `${s.slice(0, 38)}.`;
}

const pct = (share: number) => `${Math.round(share * 100)}%`;

/** How whole the hull is for the route: the worse of its drive (every set) and its armor. */
function condition(s: BehemothSnapshot): number {
  return Math.min(partShare(s, 'treads'), partShare(s, 'armor'));
}

// ── The map ─────────────────────────────────────────────────────────────────────────────────────

/** The node to drive to next: one of `reachable(run.map, run.at)`; null only when none is. */
export function botRoute(run: RunState, style: BotStyleId): { pos: MapPos; why: string } | null {
  const options = reachable(run.map, run.at);
  if (options.length === 0) return null;
  const p = BOT_POLICY[style].map;
  const sensors = run.behemoth.grades.sensors ?? 1;
  const whole = condition(run.behemoth);
  const hurt = Math.max(0, p.wornAt - whole);
  const flush = run.salvage >= p.flushAt;
  const depot = p.depotWhenHurt * hurt + (flush ? p.depotToSpend : 0);
  const depotWhy = hurt > 0 ? `Depot: hull at ${pct(whole)}` : flush ? `Depot: ${run.salvage} salvage to spend` : 'Depot';

  let best: { pos: MapPos; why: string; score: number } | null = null;
  for (const pos of options) {
    const node = nodeAt(run.map, pos)!;
    // A depot one step past this node (node kinds are drawn on the map; only an event's kind fogs).
    const ahead = reachable(run.map, pos).some((q) => nodeAt(run.map, q)?.kind === 'depot') ? p.depotAhead * depot : 0;
    let score: number;
    let why: string;
    if (node.kind === 'depot') {
      score = depot;
      why = depotWhy;
    } else if (node.kind === 'event') {
      const ev = node.event!;
      score = p.event + ahead;
      why = hiddenEvent(ev, true, sensors) ? 'Event: no fight' : `Event: ${MAP_EVENTS[ev.id].title}`;
    } else {
      const intel = node.battle!;
      const hidden = hiddenIntel(intel, true, sensors);
      const strength = hidden.includes('strength') ? null : intel.strength;
      const reward = hidden.includes('reward') ? null : salvageGain(run, intel.salvage);
      score =
        p.fight +
        p.reward * (reward ?? p.unknownReward) +
        (reward !== null && intel.cache ? p.cache : 0) -
        (strength ? p.strength[strength] + p.shift * (intel.shift ?? 0) : p.unknownStrength) +
        (intel.mode !== 'assault' ? p.objective : 0) -
        (intel.condition ? p.weather : 0) +
        ahead;
      const name = intel.strength === 'objective' ? `Objective: ${MODES[intel.mode].name}` : `${MODES[intel.mode].name}${strength === 'strong' ? ' (strong)' : ''}`;
      why = `${name}, ${reward === null ? 'reward unknown' : `+${reward} salvage`}`;
    }
    if (!best || score > best.score) best = { pos, why: line(why), score };
  }
  return best && { pos: best.pos, why: best.why };
}

// ── The depot ───────────────────────────────────────────────────────────────────────────────────

/** Something the bot would do at the depot: the action, its line, and for a repair the part's size (for `MIN_PATCH`). */
interface Want {
  action: DepotAction;
  why: string;
  /** A buy: held to the reserve and to the load it may take the hull to. */
  buy?: boolean;
  /** A repair's part at full, and the share it has. */
  max?: number;
  share?: number;
}

/** The load the drive feels, as a share of what it's rated for. */
function loadShare(s: BehemothSnapshot): number {
  const l = loadOf(s);
  return l.capacity > 0 ? l.felt / l.capacity : Infinity;
}

/** The run as it would be with salvage to spare: what an action costs in full, and what it does. */
function rich(run: RunState): RunState {
  return { ...run, salvage: Number.MAX_SAFE_INTEGER };
}

/**
 * The next depot action, one `quote(run, action)` accepts; null when the bot is done and leaves.
 * Out of actions, with nothing on its list it could do, it buys one more when the first thing it
 * would then do is a whole one (not a patch) and the salvage covers the action, that thing, and its
 * reserve, for a repair too (`buyFor`).
 */
export function botDepotStep(run: RunState, style: BotStyleId): { action: DepotAction; why: string } | null {
  if (run.next !== 'depot' || !run.depot) return null;
  const p = BOT_POLICY[style].depot;
  return listStep(run, p) ?? (run.depot.actions < 1 ? buyFor(run, p) : null);
}

const BUY: DepotAction = { kind: 'buyAction' };

/**
 * Buying an action (SPEC §8.2, "salvage buys one more"): the purchase, when the run as it would be
 * after it has a use for the action at once, paid in full with the reserve kept. Room on the drive
 * (`roomFor`) counts as a use: it is a level bought for good.
 */
function buyFor(run: RunState, p: DepotPolicy): { action: DepotAction; why: string } | null {
  if (!quote(run, BUY).ok) return null;
  const after = applyAction(run, BUY);
  const use = listStep(after, p);
  const q = use && quote(after, use.action);
  if (!q?.ok || q.partial !== undefined || after.salvage - q.salvage < p.reserve) return null;
  return { action: BUY, why: 'Buys an action for salvage' };
}

/** The first thing on the style's list it can do with the actions it has; null for none. */
function listStep(run: RunState, p: DepotPolicy): { action: DepotAction; why: string } | null {
  const depot = run.depot!;
  const flush = rich(run);
  const load = loadShare(run.behemoth);
  for (const step of p.steps) {
    for (const w of wantsOf(run, step, p)) {
      const full = quote(flush, w.action);
      if (!full.ok) continue;
      if (w.buy) {
        const after = loadShare(applyAction(flush, w.action).behemoth);
        if (after > load + 1e-9 && after > p.maxLoad) {
          // Too heavy to take it: the drive is made to carry more first, if it can pay for both.
          const room = roomFor(run, p, w.action, full.salvage);
          if (room) return room;
          continue;
        }
      }
      const short = full.salvage + (w.buy ? p.reserve : 0) - run.salvage;
      if (short <= 0) return { action: w.action, why: w.why };
      // Short of salvage: hand actions in for it (one now), keeping one to spend on it.
      const trades = Math.ceil(short / DEPOT.actionSalvage);
      if (p.tradeFor.includes(step.kind) && trades <= depot.actions - full.actions) return { action: { kind: 'trade' }, why: 'Trades an action in for salvage' };
      // A drive or armor repair the salvage covers only partway, if it's worth the action.
      const q = quote(run, w.action);
      if (q.ok && q.partial !== undefined && w.max !== undefined && q.partial >= MIN_PATCH * w.max) {
        return { action: w.action, why: line(w.why.replace(/^Repairs/, 'Patches')) };
      }
    }
  }
  return null;
}

/** The mod that makes the drive carry more (SPEC §5.6 "Load"): what the bot buys to make room. */
const ROOM: DepotAction = { kind: 'mod', part: 'treads', track: 'load' };

/**
 * Making room (the user's playtest, Dec 12, 2026: "the bot doesn't buy hardening and other upgrades
 * and accumulates a lot of extra salvage"): a hull fitted up to its rated load had every upgrade
 * refused by the load limit (`maxLoad`), since each weighs something. When a buy it wants is
 * refused for its weight, the bot first buys a level of Load on the drive, as long as the track has
 * a level left, the buy then fits, and it has the salvage (over its reserve) for both. On its last
 * action it makes the room all the same: the buy waits for the next depot. `wanted`: the refused
 * buy; `price`: what it costs.
 */
function roomFor(run: RunState, p: DepotPolicy, wanted: DepotAction, price: number): { action: DepotAction; why: string } | null {
  const flush = rich(run);
  const q = quote(flush, ROOM);
  if (!q.ok || q.salvage + price + p.reserve > run.salvage) return null;
  if (loadShare(applyAction(applyAction(flush, ROOM), wanted).behemoth) > p.maxLoad) return null;
  return { action: ROOM, why: 'Load on the drive: room for more' };
}

function wantsOf(run: RunState, step: DepotStep, p: DepotPolicy): Want[] {
  const s = run.behemoth;
  switch (step.kind) {
    case 'repair':
      return repairs(s).filter((w) => w.share! < step.below);
    case 'rearm': {
      const ids = spentIds(s);
      if (ids.length === 0) return [];
      return [{ action: { kind: 'rearmAll' }, why: 'Rearms everything' }, ...ids.map((slot): Want => ({ action: { kind: 'rearm', slot }, why: line(`Rearms ${thingName(s, slot)}`) }))];
    }
    case 'bind':
      // A gun the battle bot fires only in close goes onto Auto, where it fires at any range.
      return slotsOf(s).flatMap((def): Want[] => {
        const h = s.hardpoints.find((hp) => hp.slot === def.id);
        if (!h?.weapon || bindingOf(s, def.id) !== 'rmb' || !allowedBindings(WEAPONS[h.weapon], def).includes('auto')) return [];
        return [{ action: { kind: 'bind', slot: def.id, binding: 'auto' }, why: line(`${weaponName(h.weapon, h.gen)} onto Auto`) }];
      });
    case 'guns':
      return guns(run.depot!, s, p);
    case 'upgrades': {
      const depot = run.depot!;
      const grades = p.grades.flatMap((component) =>
        depot.grades
          .map((g, stock) => ({ ...g, stock }))
          .filter((g) => !g.sold && g.component === component)
          .sort((a, b) => b.gen - a.gen)
          .map((g): Want => ({ action: { kind: 'installGrade', stock: g.stock }, why: line(`Buys ${gradeName(g.gen, CORE_NAMES[component])}`), buy: true })),
      );
      const mods = p.mods.map((m): Want => ({ action: { kind: 'mod', part: m.part, track: m.track }, why: line(`${TRACKS[m.track].name} on ${partName(m.part)}`), buy: true }));
      return [...grades, ...mods];
    }
    case 'addons':
      return addons(run, p);
  }
}

const CORE_NAMES: Record<CoreComponent, string> = { treads: 'treads', sensors: 'sensors', reactor: 'reactor', fireControl: 'fire control', magazine: 'magazine' };

function partName(part: string): string {
  if (part in CORE_NAMES) return CORE_NAMES[part as CoreComponent];
  if (part.startsWith('armor.')) return `${part.slice(6)} armor`;
  return part;
}

/** A hardpoint's weapon or a bay's module, by its id, for a line. */
function thingName(s: BehemothSnapshot, id: string): string {
  const h = s.hardpoints.find((hp) => hp.slot === id);
  if (h?.weapon) return weaponName(h.weapon, h.gen);
  const bay = bayPart(s, id);
  return bay ? TRAILER_MODULES[bay.module].name : id;
}

/** Every repair the hull could use, in `REPAIR_ORDER`, with each part's share and size. */
function repairs(s: BehemothSnapshot): Want[] {
  const by: Record<RepairPart, Want[]> = { drive: [], reactor: [], armor: [], fireControl: [], guns: [], sensors: [], magazine: [], addons: [], bays: [] };
  const part = (id: string, name: string): Want | null => {
    const d = damageOf(s, id);
    if (!d || d.missing <= 0 || d.max <= 0) return null;
    const share = 1 - d.missing / d.max;
    return { action: { kind: 'repair', component: id }, why: line(`Repairs ${name} (${pct(share)})`), max: d.max, share };
  };
  const add = (key: RepairPart, w: Want | null) => {
    if (w) by[key].push(w);
  };
  for (const area of driveAreas(s)) {
    const max = area.sets.reduce((sum, d) => sum + d.def.hp, 0);
    const missing = areaMissing(area);
    if (missing <= 0 || max <= 0) continue;
    const share = 1 - missing / max;
    by.drive.push({ action: { kind: 'repair', component: area.sets[0]!.def.id }, why: line(`Repairs ${area.name.toLowerCase()} (${pct(share)})`), max, share });
  }
  for (const a of s.addons) {
    const kind = ADDONS[a.id].kind;
    if (kind === 'mount') continue;
    add(kind === 'treads' ? 'drive' : 'addons', part(a.id, ADDONS[a.id].name.toLowerCase()));
  }
  for (const c of ['reactor', 'fireControl', 'sensors', 'magazine'] as const) add(c, part(c, CORE_NAMES[c]));
  const missing = armorMissing(s);
  if (missing > 0) {
    const max = partSize(s, 'armor').max;
    const share = 1 - missing / max;
    by.armor.push({ action: { kind: 'repairArmor' }, why: line(`Re-plates armor (${pct(share)})`), max, share });
  }
  for (const h of s.hardpoints) if (h.weapon) add('guns', part(h.slot, weaponName(h.weapon, h.gen)));
  for (const id of bayIds(s)) {
    const bay = bayPart(s, id);
    if (bay && bay.hp !== null) add('bays', part(id, TRAILER_MODULES[bay.module].name));
  }
  return REPAIR_ORDER.flatMap((key) => by[key]);
}

/** Every bay the hull has, full or empty: the trailer's, then its deck bays. */
function bayIds(s: BehemothSnapshot): string[] {
  const trailer = (trailerDef(s)?.bays ?? []).map((_, i) => bayId(i));
  const deck = (CHASSIS[s.chassis].deckBays ?? []).map((_, k) => deckId(k));
  return [...trailer, ...deck].filter((id) => hasBay(s, id));
}

/** What a weapon is worth, by its depot price at its generation (a weapon no depot sells is never swapped out). */
function worth(weapon: WeaponId, gen?: Gen): number {
  return weapon in DEPOT_WEAPONS ? weaponPrice(weapon, gen) : Infinity;
}

const pointDefense = (weapon: WeaponId) => WEAPONS[weapon].projectile.kind === 'intercept';

/**
 * Guns: an empty hardpoint first, the dearest gun for it; then an empty bay, the dearest module;
 * then a fitted gun swapped for one for sale worth `betterBy` times it (point defense only for
 * point defense), the biggest step up first.
 */
function guns(depot: DepotState, s: BehemothSnapshot, p: DepotPolicy): Want[] {
  const empty: (Want & { gain: number })[] = [];
  const better: (Want & { gain: number })[] = [];
  for (const def of slotsOf(s)) {
    const h = s.hardpoints.find((hp) => hp.slot === def.id);
    const fitted = h?.weapon ?? null;
    // A gun bought here stays: swapping it again at the same depot pays twice for one slot.
    if (fitted && depot.stock.some((i) => i.sold && i.weapon === fitted)) continue;
    depot.stock.forEach((item, stock) => {
      if (item.sold || !fits(s, def.id, item.weapon) || item.weapon === fitted) return;
      const price = worth(item.weapon, item.gen);
      const want = { action: { kind: 'install', slot: def.id, stock } as DepotAction, why: line(`Buys ${weaponName(item.weapon, item.gen)}`), buy: true };
      if (!fitted) empty.push({ ...want, gain: price });
      else if (pointDefense(fitted) === pointDefense(item.weapon) && price > worth(fitted, h?.gen) && price >= worth(fitted, h?.gen) * p.betterBy) better.push({ ...want, gain: price - worth(fitted, h?.gen) });
    });
  }
  const bays: (Want & { gain: number })[] = [];
  for (const id of bayIds(s)) {
    if (bayPart(s, id)) continue;
    depot.modules.forEach((item, stock) => {
      if (item.sold) return;
      bays.push({ action: { kind: 'installModule', stock, bay: id }, why: line(`Buys ${TRAILER_MODULES[item.module].name}`), buy: true, gain: DEPOT_MODULES[item.module].price });
    });
  }
  const dearest = (a: { gain: number }, b: { gain: number }) => b.gain - a.gain;
  return [...empty.sort(dearest), ...bays.sort(dearest), ...better.sort(dearest)];
}

/** Add-ons in the style's order; a mount only while a gun for it is in stock and the two together are affordable. */
function addons(run: RunState, p: DepotPolicy): Want[] {
  const depot = run.depot!;
  const s = run.behemoth;
  const out: Want[] = [];
  for (const id of p.addons) {
    const stock = depot.addons.findIndex((a) => a.addon === id && !a.sold);
    if (stock < 0) continue;
    const action: DepotAction = { kind: 'installAddon', stock };
    const slot = CHASSIS[s.chassis].addonMounts[id]?.hardpoint;
    if (slot) {
      const flush = rich(run);
      const own = quote(flush, action);
      if (!own.ok || depot.actions < 2) continue;
      const after = applyAction(flush, action);
      const gun = guns(after.depot!, after.behemoth, p).find((w) => w.action.kind === 'install' && w.action.slot === slot.id);
      const both = gun && quote(after, gun.action);
      if (!both?.ok || own.salvage + both.salvage + p.reserve > run.salvage) continue;
    }
    out.push({ action, why: line(`Buys ${ADDONS[id].name.toLowerCase()}`), buy: true });
  }
  return out;
}

// ── Events ──────────────────────────────────────────────────────────────────────────────────────

/**
 * The option to take at the event the run is at: an index from `eventOptions(run)` that
 * `canChoose` allows; null when no event is waiting on a choice. The rule (`EventPolicy`): each
 * option is valued in salvage by what its outcomes do, weighed by the style, and judged by its
 * worst outcome, their average, or its best; it takes the one worth most if that beats driving
 * on (the last option, always offered and free), else drives on.
 */
export function botEventChoice(run: RunState, style: BotStyleId): { option: number; why: string } | null {
  const ev = currentEvent(run);
  if (run.next !== 'event' || !ev) return null;
  const options = eventOptions(run);
  const pass = options.at(-1);
  if (pass === undefined) return null;
  const def = MAP_EVENTS[ev.id];
  const p = BOT_POLICY[style].event;
  let best = { option: pass, value: optionValue(run, def.options[pass]!, p) };
  for (const option of options.slice(0, -1)) {
    if (!canChoose(run, option)) continue;
    const value = optionValue(run, def.options[option]!, p);
    if (value > best.value) best = { option, value };
  }
  return { option: best.option, why: best.option === pass ? 'Drives on' : line(def.options[best.option]!.label) };
}

function optionValue(run: RunState, opt: (typeof MAP_EVENTS)[keyof typeof MAP_EVENTS]['options'][number], p: EventPolicy): number {
  const values = opt.outcomes.map((o) => o.effects.reduce((sum, e) => sum + effectValue(run, e, p), 0));
  const judged = p.judge === 'worst' ? Math.min(...values) : p.judge === 'best' ? Math.max(...values) : values.reduce((a, b) => a + b, 0) / values.length;
  return judged - (opt.cost ?? 0);
}

/** A part's integrity at full as an event counts it (every drive set; every armor zone and the trailer's; the sensors), and the depot's price a point. */
function partSize(s: BehemothSnapshot, part: EventPart): { max: number; rate: number } {
  if (part === 'sensors') return { max: coreMax(fittedChassis(s), 'sensors'), rate: DEPOT.perHp.sensors };
  if (part === 'armor') {
    const t = trailerDef(s);
    return { max: ARMOR_ARCS.reduce((sum, arc) => sum + fittedChassis(s).armor[arc], 0) + (t && s.trailer ? t.armor : 0), rate: DEPOT.perHp.armor };
  }
  const outboard = s.addons.reduce((sum, a) => {
    const def = addonDef(s, a.id);
    return sum + (def.kind === 'treads' ? def.hp : 0);
  }, 0);
  return { max: fittedChassis(s).drive.sets.reduce((sum, d) => sum + d.hp, 0) + outboard, rate: DEPOT.perHp.treads };
}

/** An empty depot, to price a rearm by the depot's own quote away from one. */
const PRICE_LIST: DepotState = { actions: 1, total: 1, stock: [], addons: [], modules: [], grades: [] };

function effectValue(run: RunState, e: EventEffect, p: EventPolicy): number {
  const s = run.behemoth;
  switch (e.kind) {
    case 'salvage':
      return e.amount > 0 ? salvageGain(run, e.amount) : e.amount;
    case 'repair': {
      const { max, rate } = partSize(s, e.part);
      const share = partShare(s, e.part);
      // Armor re-plates a share of what's missing; the rest put back a share of the whole.
      const points = e.part === 'armor' ? e.share * (1 - share) * max : Math.min(e.share, 1 - share) * max;
      return points > 0 ? p.repair * (DEPOT.repairBase + points * rate) : 0;
    }
    case 'damage': {
      const { max, rate } = partSize(s, e.part);
      return -p.damage * Math.max(0, Math.min(e.share, partShare(s, e.part) - 0.05)) * max * rate;
    }
    case 'rearm': {
      // What the depot would charge for the weapons and bunkers (drones aren't ammo to an event).
      if ((munitionsShare(s) ?? 1) >= 1) return 0;
      const at: RunState = { ...rich(run), depot: PRICE_LIST };
      const ids = spentIds(s).filter((id) => s.hardpoints.some((h) => h.slot === id) || bayPart(s, id) && TRAILER_MODULES[bayPart(s, id)!.module].kind === 'bunker');
      return p.rearm * ids.reduce((sum, slot) => {
        const q = quote(at, { kind: 'rearm', slot });
        return sum + (q.ok ? q.salvage : 0);
      }, 0);
    }
    case 'cache':
      return p.action * e.actions;
    case 'reveal':
      return p.reveal;
    case 'threat':
      return -p.threat * e.amount * (e.scope === 'sector' ? 2 : 1);
    case 'mod': {
      const level = s.mods[e.part]?.[e.track] ?? 0;
      const prices = DEPOT_TRACKS[e.track];
      return p.upgrade * (prices[level] ?? prices.at(-1)!);
    }
  }
}
