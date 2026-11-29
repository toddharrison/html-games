// The bot player (SPEC 11.4): a simple scripted survivor that plays headless, for balance. It learns each
// valley's rules the way a player must, by striking stones, tasting, watching, and trying. In its second
// mode it is handed the deal, and the gap between the two is what learning the valley costs.
//
// It plays through the same commands as a player and sees only what a player could (the map, its
// knowledge), except that it knows where the overhang and the wreckage are, as a player would from
// exploring and from a viewpoint.

import { itemDef } from '../content/items.ts';
import { BAND, F, T, TERRAIN } from '../content/terrain.ts';
import { TINDER_SOURCE } from '../content/recipes.ts';
import { availableActions, frontTile, itemActions } from '../sim/actions.ts';
import { canSee, inSeason } from '../sim/actionKit.ts';
import { PLANTS } from '../content/decks.ts';
import { warning } from '../sim/animals.ts';
import { siteAt } from '../sim/craft.ts';
import { fireSiteProblem, layAt, layReady, RING_STONES, ringStones } from '../sim/fire.ts';
import { count, has, hasRoom } from '../sim/inventory.ts';
import { ROWS, fact, knowsTechnique } from '../sim/knowledge.ts';
import { describeTemper } from '../sim/newGame.ts';
import type { Protagonist } from '../sim/protagonist.ts';
import type { Command, Dir, GameState, RunOptions } from '../sim/state.ts';
import { canEnter, step } from '../sim/step.ts';
import { burning } from '../sim/surroundings.ts';
import { clock } from '../sim/time.ts';
import { WEATHER } from '../content/weather.ts';
import { weatherAt } from '../sim/weather.ts';
import { idx, type World } from '../sim/world.ts';
import { L } from '../content/loose.ts';
import { looseAt } from '../sim/loose.ts';
import { woodLeft, woodOf } from '../sim/materials.ts';
import { WOOD_SOURCE } from '../content/recipes.ts';
import { startScenario } from './runner.ts';
import { DAY, MIN, WOODPILE_HOLDS } from '../content/balance.ts';
import { pileCount } from '../sim/camp.ts';
import { CRASH_FINDS, FLIGHT_MINUTES } from '../content/arc.ts';
import { flightNow } from '../sim/arc.ts';
import { recall } from '../sim/memory.ts';

const DX = [0, 1, 0, -1] as const;
const DY = [-1, 0, 1, 0] as const;

export interface BotResult {
  seed: string;
  background: string;
  knowsDeal: boolean;
  outcome: 'death' | 'rescue' | 'alive';
  cause: string;
  days: number;
  firstFireDay: number;
  facts: number;
  techniques: number;
}

type Body = Command extends infer C ? (C extends Command ? Omit<C, 't'> : never) : never;

/** Fill in every valley fact from the deal (the bot's second mode). */
export function handDeal(s: GameState): void {
  for (const r of ROWS) {
    r.things.forEach((_, i) => {
      const rules = s.rules;
      const value =
        r.row === 'plant' ? rules.plants[i]! : r.row === 'remedy' ? rules.remedies[i]! : r.row === 'stone' ? rules.stones[i]! : r.row === 'wood' ? rules.woods[i]! : r.row === 'tinder' ? rules.tinders[i]! : r.row === 'water' ? rules.water[i]! : r.row === 'sign' ? rules.signs[i]! : describeTemper(s, i);
      s.known.facts = s.known.facts.filter((f) => f.key !== `${r.row}:${i}`);
      s.known.facts.push({ key: `${r.row}:${i}`, level: 'known', value, how: 'told', tick: 0 });
    });
  }
  s.known.facts.sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** Water to wade through: avoided where there's a way round (a player's clicked walk avoids it too). */
const wades = (w: World, i: number) => {
  const t = w.terrain[i];
  return t === T.stream || t === T.shallows;
};

/** The way to the nearest tile meeting `goal`, keeping out of the water if it can. */
function route(s: GameState, w: World, goal: (i: number) => boolean, limit = 20000): Dir[] | null {
  return search(s, w, goal, limit, true) ?? search(s, w, goal, limit, false);
}

/** Breadth-first search from the survivor to the nearest tile meeting `goal`; returns the first steps. */
function search(s: GameState, w: World, goal: (i: number) => boolean, limit: number, dry: boolean): Dir[] | null {
  const start = idx(s.player.x, s.player.y);
  if (goal(start)) return [];
  const prev = new Map<number, number>();
  const dirOf = new Map<number, Dir>();
  prev.set(start, -1);
  const q = [start];
  for (let h = 0; h < q.length && q.length < limit; h++) {
    const i = q[h]!;
    const x = i % 256;
    const y = (i - x) / 256;
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d]!;
      const ny = y + DY[d]!;
      const n = ny * 256 + nx;
      if (prev.has(n) || !canEnter(s, w, nx, ny) || (dry && wades(w, n) && !goal(n))) continue;
      prev.set(n, i);
      dirOf.set(n, d as Dir);
      if (goal(n)) {
        const path: Dir[] = [];
        for (let t = n; prev.get(t)! !== -1; t = prev.get(t)!) path.push(dirOf.get(t)!);
        return path.reverse();
      }
      q.push(n);
    }
  }
  return null;
}

export class Bot {
  private path: Dir[] = [];
  private goalName = '';
  private stuck = 0;
  private firstFire = -1;
  /** The tile a hare was last seen on, or -1. */
  private hareSpot = -1;
  private readonly s: GameState;
  private readonly w: World;

  constructor(s: GameState, w: World) {
    this.s = s;
    this.w = w;
  }

  get firstFireDay(): number {
    return this.firstFire;
  }

  /** What to do this tick (only when the survivor is free to act). */
  decide(): Body[] {
    const s = this.s;
    const w = this.w;
    if (s.over) return [];
    // Resting awake, a player who sees an animal warning gets up to deal with it.
    if (s.sleep?.awake && warning(s)) return [{ c: 'wake' }];
    // An aircraft heard: drop what it's doing (resting, cutting wood) to make smoke, unless that's what it's doing.
    if (this.aircraftHeard() && (has(s, 'boughs') || s.fires.some(burning))) {
      if (s.sleep?.awake) return [{ c: 'wake' }];
      const busy = s.task?.action ?? '';
      if (s.task && !/^(fire-|lay-fire|place:fire|feed-|flash-mirror)/.test(busy)) return [{ c: 'cancel' }];
    }
    if (s.sleep || s.task || s.player.stepLeft > 0) return [];
    if (this.firstFire < 0 && s.memory['fires-lit']) this.firstFire = clock(s.tick).day;
    // Where a hare was last seen grazing (as a player would see one; not one running off, which may be far from
    // where it lives): where to set snares.
    const hare = s.animals.find((a) => a.kind === 'hare' && a.mode === 'wander' && Math.abs(a.x - s.player.x) <= 8 && Math.abs(a.y - s.player.y) <= 6);
    if (hare) this.hareSpot = idx(hare.x, hare.y);
    const v = s.vitals;
    const c = clock(s.tick);
    const here = idx(s.player.x, s.player.y);
    const camp = idx(w.overhang.shelter.x, w.overhang.shelter.y);

    // Danger: use what's known to turn it, else back away.
    const a = warning(s);
    if (a) {
      this.path = [];
      const t = fact(s, 'temper', ['bear', 'elk', 'cougar'].indexOf(a.kind));
      if (t?.value.includes('backs off from noise')) return this.act('shout', here) ?? [];
      // One that backs off when faced: turn to it and stand still (backing away doesn't count).
      if (t?.value.includes('backs off from face')) {
        const d = dirTo(s.player.x, s.player.y, a.x, a.y);
        return s.player.facing === d ? [] : [{ c: 'face', dir: d }];
      }
      const away = ([0, 1, 2, 3] as Dir[]).sort((d1, d2) => dist(a.x, a.y, s.player.x + DX[d2]!, s.player.y + DY[d2]!) - dist(a.x, a.y, s.player.x + DX[d1]!, s.player.y + DY[d1]!));
      return [{ c: 'move', dir: away[0]! }, { c: 'halt' }];
    }

    if (v.rest < 10) return [{ c: 'sleep', minutes: 240, awake: false }];

    // Put down what's known to be useless, to keep room.
    const ringAtCamp = this.ringAtCamp();
    const junk = s.inventory.findIndex((it) => {
      if (['bandana', 'paperclip', 'pencil', 'gum'].includes(it.k)) return true;
      // A mirror flashes better than the scrap of aluminium: one is enough.
      if (it.k === 'metal-scrap' && has(s, 'mirror')) return true;
      // Food beyond two stacks crowds out what it's making (it had carried five, and dropped its hides).
      if (itemDef(it.k).food && it.k !== 'game' && s.inventory.filter((x) => itemDef(x.k).food && x.k !== 'game').indexOf(it) >= 2) return true;
      // Fibre is for cord: with three in hand (the snares' and the layers'), it's only taking a slot.
      if (it.k === 'fibre' && count(s, 'cord') >= 3 && knowsTechnique(s, 'cord')) return true;
      if (it.k === 'plant' && it.d !== undefined) return ['sickening', 'deadly', 'unsafe'].includes(fact(s, 'plant', it.d)?.value ?? '');
      // Tinder that won't catch is only weight; but dry grass (tinder 0) is the warm layers' stuffing, so it's kept
      // while they're to be made.
      if (it.k === 'tinder' && it.d !== undefined) return fact(s, 'tinder', it.d)?.value === 'fails' && !(it.d === 0 && !has(s, 'warm-layers') && count(s, 'hide') >= 2);
      // A stone that isn't for sparks is only weight, past the four a fire's ring takes, and all of them once
      // a ring stands at camp (pieces of different rock each take a slot: they had crowded out the firewood).
      if (it.k === 'stone') {
        if (it.d !== undefined && fact(s, 'stone', it.d)?.value === 'sparks') return false;
        if (it.d !== undefined && !fact(s, 'stone', it.d)) return false;
        return ringAtCamp || ringStones(s) > RING_STONES;
      }
      return false;
    });
    if (junk >= 0) return [{ c: 'use', action: 'drop', slot: junk }];

    // The wreckage, once the slide has opened it: a long climb, so only warm, rested, and with the day ahead (it
    // had set off hypothermic the morning after the storm, and died on the way).
    const fitToClimb = v.warmth >= 60 && v.rest >= 50 && !s.conditions.some((x) => x.id === 'hypothermia') && clock(s.tick).hour < 12;
    if (s.arc.slide && !s.arc.searched && fitToClimb) {
      const tail = idx(w.wreck.x, w.wreck.y);
      const go = this.goAdjacent('wreck', tail, 65536);
      if (go) return go;
      return this.act('search-tail', tail) ?? this.face(tail) ?? [];
    }
    const beacon = s.inventory.findIndex((it) => it.k === 'beacon');
    if (beacon >= 0 && s.arc.rescueAt < 0) return [{ c: 'use', action: 'beacon-on', slot: beacon }];

    // A search aircraft heard (the drone comes 20 minutes before it's overhead, as the log says): to the
    // camp fire, light it if it's only laid, green boughs on it for smoke, and the aluminium flashed at it.
    const signal = this.answerAircraft(camp);
    if (signal) return signal;

    // The forward wreck, gone through early, by daylight: the flight bag (room to carry), cord, and a scrap
    // of bright aluminium to flash at an aircraft.
    if (recall(s, 'crash-searched') < CRASH_FINDS.length && canSee(s) && c.hour < 17 && v.hydration >= 30) {
      const isCrash = (i: number) => w.feature[i] === F.crash;
      const front = frontTile(s);
      if (front >= 0 && isCrash(front)) {
        const r = this.act('search-crash', front);
        if (r) return r;
      } else {
        const go = this.goAdjacentTo('crash', isCrash, 65536);
        if (go) return go;
      }
    }

    // Water.
    if (v.hydration < 45) {
      const drink = (i: number) => {
        const t = w.terrain[i]!;
        if (t !== T.shallows && t !== T.stream && t !== T.gravel) return false;
        const src = w.water[i] === 1 ? 0 : w.water[i] === 2 ? 1 : w.water[i] === 3 ? 2 : -1;
        return src < 0 || fact(s, 'water', src)?.value !== 'foul';
      };
      // From the bank, facing the water, not standing in it: wading soaks the clothes for the night.
      const front = frontTile(s);
      if (front >= 0 && drink(front)) {
        const d = this.act('drink', front);
        if (d) return d;
      }
      if (drink(here)) {
        const d = this.act('drink', here);
        if (d) return d;
      }
      const bank = this.goAdjacentTo('water', drink, 65536);
      if (bank) return bank;
      const go = this.go('water', drink, 65536);
      if (go) return go;
    }

    // Wet through or cold (after a storm above all): back to camp, the fire relit, and dried out by it before
    // anything else (2026-11-28: the storm's night was what killed it).
    // (Only with something to burn: in a day of rain it had gone back and forth all day lighting sticks.)
    // (And the means to light it: wood with no tinder had it pacing between camp and the tinder all day.)
    const canBurn = !!this.fireBeside(camp) || (has(s, 'tinder') && count(s, 'stick') >= 2);
    if (canBurn && ((s.player.wet > 60 && v.warmth < 60) || v.warmth < 45)) {
      if (here !== camp) {
        const back = this.go('camp', (i) => i === camp, 65536);
        if (back) return back;
      }
      const fire = this.tendFire();
      if (fire) return fire;
      if (this.fireBeside(here)) return [{ c: 'sleep', minutes: 30, awake: true }];
    }

    // Night, a downpour, or a storm foretold: camp, a fire, sleep.
    const night = c.hour >= 21 || c.hour < 5;
    // A storm foretold brings it home from mid-afternoon (all day, it lost too many days to signs).
    const pouring = (WEATHER[weatherAt(s)].wet && v.warmth < 50) || (c.hour >= 15 && this.stormForetold());
    // From six, home to camp wherever it is (it used to go only from 20+ tiles out, and then forage
    // its way back out past 20 and turn round again, all evening).
    if (night || pouring || c.hour >= 18 || (c.hour >= 16 && dist2t(here, camp) > 60)) {
      // No fire going at camp and still light: what's missing for one comes first (more tinder after a
      // kind that wouldn't catch), while there's light to find it.
      const campFire = !!this.fireBeside(camp);
      if (!night && !campFire && canSee(s) && dist2t(here, camp) <= 40) {
        const more = this.fireSupplies();
        if (more) return more;
      }
      if (here !== camp) {
        const back = this.go('camp', (i) => i === camp, 65536);
        if (back) return back;
      }
      const fire = this.tendFire();
      if (fire) return fire;
      if (!night) return [{ c: 'sleep', minutes: 60, awake: true }];
      // Sleep until first light, or only until the fire burns low if there's wood to put on it then: it
      // goes on all night (it used to sleep through, and the fire was out by four).
      const toMorning = (5 * 60 + 45 - c.minute + 1440) % 1440 || 60;
      const lit = this.fireBeside(here);
      const wood = has(s, 'firewood') || has(s, 'stick');
      const lasts = lit && wood ? Math.floor(lit.fuel / 1.8) - 20 : toMorning;
      return [{ c: 'sleep', minutes: Math.max(60, Math.min(toMorning, lasts)), awake: false }];
    }

    // Food.
    if (v.nutrition < 60) {
      const eat = this.eat();
      if (eat) return eat;
    }
    // A taste waiting for its answer: try another kind meanwhile.
    const tasteSlot = s.inventory.findIndex((it) => it.k === 'plant' && it.d !== undefined && !fact(s, 'plant', it.d) && !s.pending.some((p) => p.kind === 'taste' && p.d === it.d));
    if (tasteSlot >= 0) return [{ c: 'use', action: 'taste', slot: tasteSlot }];

    // Fire: find the spark-stone, carry a piece, keep tinder and wood.
    const fireStuff = this.fireSupplies();
    if (fireStuff) return fireStuff;
    const early = this.improveCamp(camp);
    if (early) return early;

    // Nothing more to do outdoors in the dark.
    if (!canSee(s)) {
      if (here !== camp) {
        const back = this.go('camp', (i) => i === camp, 65536);
        if (back) return back;
      }
      return this.tendFire() ?? [{ c: 'sleep', minutes: 60, awake: true }];
    }

    // Food stock.
    const foodCount = s.inventory.filter((it) => itemDef(it.k).food && this.edible(it.k, it.d)).reduce((n, it) => n + it.n, 0);
    // Warm layers (snares, hides, the layers) before topping up food, when not hungry: topping up never ends.
    if (v.nutrition >= 50) {
      const layers = this.warmLayers();
      if (layers) return layers;
    }
    if (foodCount < 5 || v.nutrition < 75) {
      const f = this.forage();
      if (f) return f;
    }

    // Camp: a bough bed and a wall.
    const build = this.improveCamp(camp);
    if (build) return build;

    if (here !== camp) return this.go('camp', (i) => i === camp, 65536) ?? [];
    // Idle at camp and cold (late in the season, or waiting on the beacon): a fire by day too.
    if (v.warmth < 70) {
      const warm = this.tendFire();
      if (warm) return warm;
    }
    return [{ c: 'sleep', minutes: 60, awake: true }];
  }

  private edible(k: string, d: number | undefined): boolean {
    if (k !== 'plant') return k !== 'crayfish' && k !== 'mussels' && k !== 'meat' && k !== 'fish';
    const f = d === undefined ? null : fact(this.s, 'plant', d);
    return !!f && (f.value === 'nourishing' || f.value === 'poor' || f.value === 'safe');
  }

  private eat(): Body[] | null {
    const s = this.s;
    // Cook raw food at a fire first.
    for (let i = 0; i < s.inventory.length; i++) {
      const opts = itemActions(s, this.w, i).map((o) => o.action);
      if (opts.includes('cook')) return [{ c: 'use', action: 'cook', slot: i }];
    }
    let best = -1;
    let score = -1;
    s.inventory.forEach((it, i) => {
      const food = itemDef(it.k).food;
      if (!food || !this.edible(it.k, it.d)) return;
      const sc = food.nutrition + (it.k === 'plant' ? 5 : 0);
      if (sc > score) {
        score = sc;
        best = i;
      }
    });
    if (best >= 0) return [{ c: 'use', action: 'eat', slot: best }];
    // Raw shellfish when nothing else: a risk worth taking when hungry enough.
    if (this.s.vitals.nutrition < 30) {
      const raw = s.inventory.findIndex((it) => it.k === 'crayfish' || it.k === 'mussels' || it.k === 'fish' || it.k === 'meat');
      if (raw >= 0) return [{ c: 'use', action: 'eat', slot: raw }];
    }
    return this.forage();
  }

  private forage(): Body[] | null {
    const s = this.s;
    const w = this.w;
    const day = clock(s.tick).day;
    const ready = (i: number) => (s.regrow[i] ?? 0) <= s.tick;
    const plantOk = (d: number) => {
      const f = fact(s, 'plant', d);
      if (!f) return count(s, 'plant', d) === 0 && !s.pending.some((p) => p.d === d);
      return f.value === 'nourishing' || f.value === 'poor' || f.value === 'safe';
    };
    const target = (i: number) => {
      if (!ready(i)) return false;
      const f = w.feature[i];
      if (f === F.plant && plantOk(w.data[i]!)) return inSeason(s, PLANTS[w.data[i]!]!.kind) && hasRoom(s, 'plant', w.data[i]!);
      const t = w.terrain[i];
      const cold = s.vitals.warmth < 55 || s.player.wet > 50;
      return (
        (t === T.reeds && !cold && hasRoom(s, 'cattail-root')) ||
        (t === T.shallows && !cold && hasRoom(s, 'crayfish') && hasRoom(s, 'mussels')) ||
        (f === F.bush && day >= 10 && hasRoom(s, 'rose-hips')) ||
        (looseAt(s, w, i) === L.cones && hasRoom(s, 'pine-nuts'))
      );
    };
    const action = (i: number) => {
      const f = w.feature[i];
      if (f === F.plant) return 'pick';
      if (w.terrain[i] === T.reeds) return 'dig-cattail';
      if (w.terrain[i] === T.shallows) return 'feel-shallows';
      if (f === F.bush) return 'rose-hips';
      return 'gather-loose';
    };
    const here = idx(s.player.x, s.player.y);
    if (target(here) && TERRAIN[w.terrain[here]!]!.passable) {
      const r = this.act(action(here), here);
      if (r) return r;
    }
    const front = frontTile(s);
    if (front >= 0 && target(front)) {
      const r = this.act(action(front), front);
      if (r) return r;
    }
    return this.goAdjacentTo('forage', target, 6000);
  }

  private fireSupplies(): Body[] | null {
    const s = this.s;
    const w = this.w;
    const spark = s.known.facts.find((f) => f.key.startsWith('stone:') && f.value === 'sparks');
    const steel = has(s, 'hatchet') || has(s, 'knife') || has(s, 'multitool');
    if (!steel) return null;
    if (!spark) {
      // Strike every outcrop near the overhang, then further afield.
      const unknownStone = (i: number) => w.feature[i] === F.outcrop && !fact(s, 'stone', w.data[i]!);
      const front = frontTile(s);
      if (front >= 0 && unknownStone(front)) return this.act('strike-outcrop', front);
      return this.goAdjacentTo('stone', unknownStone, 12000);
    }
    const sparkStone = Number(spark.key.split(':')[1]);
    if (!has(s, 'stone', sparkStone)) {
      const front = frontTile(s);
      const isIt = (i: number) => w.feature[i] === F.outcrop && w.data[i] === sparkStone;
      if (front >= 0 && isIt(front)) return this.act('take-stone', front);
      return this.goAdjacentTo('spark-stone', isIt, 20000);
    }
    // Tinder: four of what isn't known to fail; and until one is known to catch, two kinds of it, so
    // one that won't light doesn't leave the night without a fire.
    const carried = s.inventory.filter((it) => it.k === 'tinder' && fact(s, 'tinder', it.d!)?.value !== 'fails');
    const goodTinder = carried.reduce((n, it) => n + it.n, 0);
    const kinds = new Set(carried.map((it) => it.d));
    const catches = carried.some((it) => fact(s, 'tinder', it.d!)?.value === 'catches');
    const wanted = (d: number) => fact(s, 'tinder', d)?.value !== 'fails' && (goodTinder < 4 || (!catches && kinds.size < 2 && !kinds.has(d)));
    if (goodTinder < 4 || (!catches && kinds.size < 2)) {
      const opts = availableActions(s, w).filter((o) => o.action.startsWith('tinder-') && !o.spent);
      for (const o of opts) {
        const tinderIndex = { 'tinder-bark': 1, 'tinder-lichen': 2, 'tinder-punk': 4 }[o.action]!;
        if (wanted(tinderIndex) && hasRoom(s, 'tinder', tinderIndex)) return this.act(o.action, o.tile);
      }
      const okTinder = (i: number) => {
        const l = looseAt(s, w, i);
        const d = l === L.grass ? 0 : l === L.fluff ? 3 : -1;
        return d >= 0 && wanted(d) && hasRoom(s, 'tinder', d);
      };
      const near = this.gatherNear(okTinder);
      if (near) return near;
      // Or off a tree or log, if that's a kind wanted: inner bark (aspen), lichen (trees up high), punk (a log).
      const source = (i: number) => {
        const f = w.feature[i];
        if (f === F.aspen) return wanted(TINDER_SOURCE.innerBark) && steel;
        if (f === F.log) return wanted(TINDER_SOURCE.punk);
        if ((f === F.stunted || f === F.conifer) && w.band[i]! >= BAND.montane) return wanted(TINDER_SOURCE.lichen);
        return false;
      };
      const go = this.goAdjacentTo('tinder', (i) => okTinder(i) || source(i), 8000);
      // Nothing near enough: on to sticks and wood, with what there is.
      if (go && (goodTinder < 4 || !has(s, 'stick'))) return go;
    }
    // Stones for the fire's ring, unless there's a ring near to lay again.
    // (The same question the junk rule asks: a ring at camp. Asked of where the bot stood, the two had it
    // picking up and dropping the same stones all day, far from camp.)
    if (!this.ringAtCamp() && ringStones(s) < RING_STONES) {
      const stones = (i: number) => looseAt(s, w, i) === L.stones && hasRoom(s, 'stone');
      const near = this.gatherNear(stones);
      if (near) return near;
      // Or pried off a rock that isn't the spark-stone.
      const front = frontTile(s);
      const plainRock = (i: number) => w.feature[i] === F.outcrop && fact(s, 'stone', w.data[i]!)?.value !== 'sparks' && hasRoom(s, 'stone', w.data[i]!);
      if (front >= 0 && plainRock(front)) return this.act('take-stone', front);
      const go = this.goAdjacentTo('ring stones', (i) => stones(i) || plainRock(i), 8000);
      if (go) return go;
    }
    if (count(s, 'stick') < 2) {
      const twigs = (i: number) => looseAt(s, w, i) === L.twigs || looseAt(s, w, i) === L.branch;
      const near = this.gatherNear(twigs);
      if (near) return near;
      const go = this.goAdjacentTo('sticks', twigs, 6000);
      if (go) return go;
    }
    // Green boughs for smoke, while the search aircraft may come (days 2-10).
    if (clock(s.tick).day <= 10 && count(s, 'boughs') < 2 && hasRoom(s, 'boughs')) {
      const cut = this.act('boughs', frontTile(s));
      if (cut) return cut;
      const go = this.goAdjacentTo('boughs', (i) => w.feature[i] === F.conifer, 4000);
      if (go) return go;
    }
    // A stack of six: with long-burning wood, a night; more crowded out the hides.
    // (Only while there's room for it: with every slot taken it had stood by a tree for hours.)
    const woodRoom = s.inventory.some((it) => it.k === 'firewood' && hasRoom(s, 'firewood', it.d)) || hasRoom(s, 'firewood', -1);
    // (Twelve when a storm is coming: a storm's night burns twice what a calm one does.)
    // With a woodpile at camp, wood is gathered a load (a stack, six) at a time up to what the pile holds, and
    // stacked there (2026-11-28, the user: store it at camp instead of carrying it everywhere).
    const pile = this.woodpile();
    // A storm coming wrecks a woodpile and scatters what's on it: twelve carried for its night instead.
    if (pile && this.stormSigned()) {
      if (count(s, 'firewood') < 12 && pile.items?.length && woodRoom) {
        const camp = idx(pile.x, pile.y);
        if (idx(s.player.x, s.player.y) !== camp) return this.go('camp', (i) => i === camp, 65536);
        const take = this.act('woodpile-take', camp);
        if (take) return take;
      }
    } else if (pile) {
      const carried = count(s, 'firewood');
      const stored = pileCount(pile);
      const camp = idx(pile.x, pile.y);
      if (carried > 0 && (carried >= 6 || stored + carried >= WOODPILE_HOLDS || !woodRoom) && stored < WOODPILE_HOLDS) {
        if (idx(s.player.x, s.player.y) !== camp) return this.go('camp', (i) => i === camp, 65536);
        const store = this.act('woodpile-store', camp);
        if (store) return store;
      }
    }
    const woodWanted = this.stormSigned() ? 12 : pile ? Math.min(6, Math.max(0, WOODPILE_HOLDS - pileCount(pile))) : 6;
    if (count(s, 'firewood') < woodWanted && woodRoom) {
      // Wood that burns long first, then any not known to burn quick: a quick wood is gone in half an hour,
      // and the night's fire wants hours. (Each source gives its own dealt wood: `woodOf`.)
      const burns = (d: number) => fact(s, 'wood', d)?.value;
      const drift = (i: number) => looseAt(s, w, i) === L.driftwood || looseAt(s, w, i) === L.driftlog || looseAt(s, w, i) === L.branch;
      const tree = (i: number) => (w.feature[i] === F.log || w.feature[i] === F.conifer || w.feature[i] === F.aspen) && woodLeft(s, w, i);
      const fromTree = (i: number) => (tree(i) ? woodOf(w, i) : looseAt(s, w, i) === L.driftwood || looseAt(s, w, i) === L.driftlog ? WOOD_SOURCE.driftwood : -1);
      for (const want of [(d: number) => burns(d) === 'long-burning', (d: number) => burns(d) !== 'quick', () => true]) {
        const ok = (i: number) => (tree(i) || drift(i)) && want(fromTree(i)) && hasRoom(s, 'firewood', fromTree(i));
        const near = this.gatherNear((i) => drift(i) && want(fromTree(i)));
        if (near) return near;
        const opts = availableActions(s, w).filter((o) => (o.action === 'deadfall-wood' || o.action === 'cut-wood') && !o.spent && want(woodOf(w, o.tile)) && hasRoom(s, 'firewood', woodOf(w, o.tile)));
        if (opts.length) return this.act(opts[0]!.action, opts[0]!.tile);
        const wood = this.goAdjacentTo('wood', ok, 8000);
        if (wood) return wood;
      }
    }
    return null;
  }

  /**
   * An aircraft heard or overhead, and no rescue yet: make smoke at the camp fire (lighting it from the laid
   * ring if it's out), and flash the aluminium while it's overhead in clear sky. Null when there's none.
   */
  private answerAircraft(camp: number): Body[] | null {
    const s = this.s;
    if (!this.aircraftHeard()) return null;
    const here = idx(s.player.x, s.player.y);
    if (flightNow(s) && (s.memory['mirror-at'] ?? -1e9) < s.tick - FLIGHT_MINUTES * MIN) {
      const flash = this.act('flash-mirror', here);
      if (flash) return flash;
    }
    if (here !== camp) {
      const back = this.go('camp', (i) => i === camp, 65536);
      if (back) return back;
    }
    const lit = this.fireBeside(here);
    if (!lit) return this.tendFire();
    if (lit.smoke <= 0 && has(s, 'boughs')) {
      const d = dirTo(s.player.x, s.player.y, lit.x, lit.y);
      if (s.player.facing !== d) return [{ c: 'face', dir: d }];
      const smoke = this.act('feed-boughs', idx(lit.x, lit.y));
      if (smoke) return smoke;
    }
    // Smoke going: wait for it, awake.
    return [];
  }

  /**
   * A storm on its way, as a player who has learned the signs would know: a sign known to foretell one seen in the
   * last half day (a sign's pending judgement runs SIGN_LEAD + 3 hours), or the storm already here.
   */
  private stormForetold(): boolean {
    const now = weatherAt(this.s);
    return now === 'severe' || now === 'thunderstorm' || this.stormSigned();
  }

  /** A sign known to foretell a storm, seen in the last half day: time to lay in wood (not once it's here). */
  private stormSigned(): boolean {
    const s = this.s;
    return s.pending.some((p) => p.kind === 'sign' && p.t > s.tick && p.d !== undefined && fact(s, 'sign', p.d)?.value === 'foretells');
  }

  /** A search aircraft can be heard or is overhead (the drone comes 20 minutes before), and no rescue yet. */
  private aircraftHeard(): boolean {
    const s = this.s;
    return s.arc.rescueAt < 0 && s.arc.flights.some((f) => s.tick >= f.t - 20 * MIN && s.tick < f.t + FLIGHT_MINUTES * MIN);
  }

  /** At camp in the evening: light a fire beside the shelter, keep it fed. */
  private tendFire(): Body[] | null {
    const s = this.s;
    const w = this.w;
    const x = s.player.x;
    const y = s.player.y;
    const lit = s.fires.find((f) => Math.abs(f.x - x) + Math.abs(f.y - y) === 1);
    // Wood from the woodpile, when the fire wants it and none is carried (the pile is on the camp tile).
    const pile = this.woodpile();
    if (pile?.items?.length && !has(s, 'firewood') && idx(x, y) === idx(pile.x, pile.y) && (!lit || !burning(lit) || lit.fuel < 420)) {
      const take = this.act('woodpile-take', idx(x, y));
      if (take) return take;
    }
    if (lit && burning(lit)) {
      if (lit.fuel < 420 && (has(s, 'firewood') || has(s, 'stick'))) {
        const d = dirTo(x, y, lit.x, lit.y);
        if (s.player.facing !== d) return [{ c: 'face', dir: d }];
        // The first wood carried (each kind has its own row on the fire's list), else a stick.
        const wood = s.inventory.find((i) => i.k === 'firewood');
        const feed = (wood ? this.act(`feed-wood:${wood.d ?? 0}`, idx(lit.x, lit.y)) : null) ?? this.act('feed-stick', idx(lit.x, lit.y));
        if (feed) return feed;
      }
      return null;
    }
    // A fire laid beside: finish laying it, then light it.
    for (let d = 0; d < 4; d++) {
      const t = idx(x + DX[d]!, y + DY[d]!);
      if (!layAt(s, t)) continue;
      if (s.player.facing !== d) return [{ c: 'face', dir: d as Dir }];
      const opts = availableActions(s, w).filter((o) => o.tile === t && !o.spent);
      // Light it only once it's all in: a try with something missing only burns the tinder (it would teach the bot nothing it uses).
      const ready = layReady(layAt(s, t)!);
      const next = ready ? opts.find((o) => o.action.startsWith('fire-')) : opts.find((o) => o.action === 'lay-fire');
      return next ? [{ c: 'act', action: next.action, tile: t }] : null;
    }
    // Else lay one on an open neighbour (as the Make page does: the action is started by name).
    for (let d = 0; d < 4; d++) {
      const t = idx(x + DX[d]!, y + DY[d]!);
      if (fireSiteProblem(s, w, t)) continue;
      if (s.player.facing !== d) return [{ c: 'face', dir: d as Dir }];
      return [{ c: 'act', action: 'place:fire', tile: t }];
    }
    return null;
  }

  private improveCamp(camp: number): Body[] | null {
    const s = this.s;
    const w = this.w;
    const hasBed = s.builds.some((b) => b.kind === 'bed' && idx(b.x, b.y) === camp);
    if (hasBed) return this.campWoodpile(camp) ?? this.campWall(camp);
    if (!knowsTechnique(s, 'bough-bed')) return null;
    if (count(s, 'boughs') < 4) {
      if (!(has(s, 'hatchet') || has(s, 'knife') || has(s, 'multitool'))) return null;
      const cut = this.act('boughs', frontTile(s));
      if (cut) return cut;
      return this.goAdjacentTo('boughs', (i) => w.feature[i] === F.conifer, 4000);
    }
    // Built like any build: from beside the spot, facing it.
    const go = this.goAdjacentTo('camp-side', (i) => i === camp, 65536);
    if (go) return go;
    if (frontTile(s) !== camp) return null;
    return [{ c: 'act', action: siteAt(s, camp) ? 'site-work' : 'place:bed', tile: camp }];
  }

  /** The covered woodpile at camp, if there is one. */
  private woodpile() {
    const c = this.w.overhang.shelter;
    return this.s.builds.find((b) => b.kind === 'woodpile' && b.x === c.x && b.y === c.y) ?? null;
  }

  /**
   * A covered woodpile on the camp tile, once the kid knows how: four sticks and two sheets of bark (from a tree,
   * with a blade). It holds the wood the bot used to carry everywhere.
   */
  private campWoodpile(camp: number): Body[] | null {
    const s = this.s;
    const w = this.w;
    if (!knowsTechnique(s, 'woodpile') || this.woodpile() || !canSee(s)) return null;
    const site = siteAt(s, camp);
    if (site && site.def.id !== 'woodpile') return null;
    if (!site && count(s, 'bark') < 2) {
      const tree = (i: number) => w.feature[i] === F.aspen || w.feature[i] === F.conifer;
      const front = frontTile(s);
      if (front >= 0 && tree(front)) {
        const strip = this.act('bark', front);
        if (strip) return strip;
      }
      return this.goAdjacentTo('bark', (i) => tree(i) && !availableActions(s, w).some((o) => o.tile === i && o.action === 'bark' && o.spent), 6000);
    }
    if (!site && count(s, 'stick') < 4) {
      // (The fire takes the sticks: it had waited for them for weeks.)
      const twigs = (i: number) => (looseAt(s, w, i) === L.twigs || looseAt(s, w, i) === L.branch) && hasRoom(s, 'stick');
      return this.gatherNear(twigs) ?? this.goAdjacentTo('sticks', twigs, 6000);
    }
    // Built like any build: from beside the spot, facing it.
    const go = this.goAdjacentTo('camp-side', (i) => i === camp, 65536);
    if (go) return go;
    if (frontTile(s) !== camp) return null;
    // (Placing is unlisted, started by name as the Make page does: `act` would never find it.)
    return [{ c: 'act', action: site ? 'site-work' : 'place:woodpile', tile: camp }];
  }

  /**
   * A woven wall round the camp, once the bed is down and the kid knows how (walls: wind and insulation where
   * it sleeps). Six sticks and a cord, kept back from the warm layers' two.
   */
  private campWall(camp: number): Body[] | null {
    const s = this.s;
    if (!knowsTechnique(s, 'walls') || s.builds.some((b) => b.kind === 'wall' && idx(b.x, b.y) === camp)) return null;
    const site = siteAt(s, camp);
    if (!site && (count(s, 'stick') < 6 || count(s, 'cord') < (has(s, 'warm-layers') ? 1 : 3))) return null;
    const go = this.goAdjacentTo('camp-side', (i) => i === camp, 65536);
    if (go) return go;
    if (frontTile(s) !== camp) return null;
    return [{ c: 'act', action: site ? 'site-work' : 'place:wall', tile: camp }];
  }

  /**
   * Warm layers (2026-11-28, the user: teach the bot them): cord from fibre (which teaches cord, and with a hare
   * seen, snares); two snares set where a hare was last seen, looked at each morning; a catch dressed for its
   * hide; then two hides, four dry grass, and two cords made into layers, once the kid has thought of it.
   */
  private warmLayers(): Body[] | null {
    const s = this.s;
    const w = this.w;
    if (has(s, 'warm-layers') || !canSee(s) || clock(s.tick).day < 2) return null;
    const hides = count(s, 'hide');
    // Made, once all's in hand.
    if (hides >= 2 && count(s, 'tinder', 0) >= 4 && count(s, 'cord') >= 2 && knowsTechnique(s, 'warm-layers')) return [{ c: 'craft', recipe: 'warm-layers' }];
    // A hide or a catch put down for want of room: picked up again.
    for (const t of [idx(s.player.x, s.player.y), frontTile(s)]) {
      const st = t >= 0 ? s.stashes.find((x) => idx(x.x, x.y) === t) : null;
      if (st?.items.some((i) => (i.k === 'hide' || i.k === 'game') && hasRoom(s, i.k, i.d))) {
        const up = this.act('pick-up', t);
        if (up) return up;
      }
    }
    // A catch: dressed for its hide (and meat).
    const game = s.inventory.findIndex((it) => it.k === 'game');
    if (game >= 0 && itemActions(s, w, game).some((o) => o.action === 'dress')) return [{ c: 'use', action: 'dress', slot: game }];
    // Snares with something in them: go and take it.
    const full = s.builds.find((b) => b.kind === 'snare' && b.items?.length);
    if (full) {
      const t = idx(full.x, full.y);
      const go = this.goAdjacent('snare', t, 20000);
      if (go) return go;
      const take = this.act('snare-take', t);
      if (take) return take;
    }
    if (hides >= 2) {
      // Dry grass for the stuffing: four, and two more the evening's fire may take.
      if (count(s, 'tinder', 0) < 6) {
        const grass = (i: number) => looseAt(s, w, i) === L.grass && hasRoom(s, 'tinder', 0);
        return this.gatherNear(grass) ?? this.goAdjacentTo('grass', grass, 6000);
      }
      return null;
    }
    // Snares out: two, near where a hare was seen.
    const set = s.builds.filter((b) => b.kind === 'snare').length;
    if (set >= 2) return null;
    const snare = s.inventory.findIndex((it) => it.k === 'snare');
    if (snare >= 0 && this.hareSpot >= 0) {
      const hx = this.hareSpot % 256;
      const hy = (this.hareSpot - hx) / 256;
      const near = (i: number) => Math.max(Math.abs((i % 256) - hx), Math.abs(Math.floor(i / 256) - hy)) <= 3;
      const here = idx(s.player.x, s.player.y);
      if (near(here) && itemActions(s, w, snare).some((o) => o.action === 'set-snare')) return [{ c: 'use', action: 'set-snare', slot: snare }];
      // Open, dry, bare ground with no snare on it already: where one can go.
      const open = (i: number) => TERRAIN[w.terrain[i]!]!.passable && !TERRAIN[w.terrain[i]!]!.water && w.feature[i] === F.none && !s.builds.some((b) => idx(b.x, b.y) === i);
      if (near(here)) {
        for (let d = 0; d < 4; d++) {
          if (s.player.facing !== d && open(idx(s.player.x + DX[d]!, s.player.y + DY[d]!))) return [{ c: 'face', dir: d as Dir }];
        }
      }
      // Somewhere near it with open ground beside.
      const spot = (i: number) => near(i) && i !== here && [0, 1, 2, 3].some((d) => open(idx((i % 256) + DX[d]!, Math.floor(i / 256) + DY[d]!)));
      return this.go('hare ground', spot, 20000);
    }
    if (snare < 0 && knowsTechnique(s, 'snare') && count(s, 'cord') >= 1 && hasRoom(s, 'snare')) {
      if (count(s, 'stick') >= 1) return [{ c: 'craft', recipe: 'snare' }];
      // A stick for them (the fire takes them all).
      const twigs = (i: number) => (looseAt(s, w, i) === L.twigs || looseAt(s, w, i) === L.branch) && hasRoom(s, 'stick');
      const t = this.gatherNear(twigs) ?? this.goAdjacentTo('sticks', twigs, 6000);
      if (t) return t;
    }
    // Cord (and the knowing of it) from fibre, when the crash's cord is short or the kid doesn't know cord yet.
    if (!knowsTechnique(s, 'cord') || count(s, 'cord') < 3) {
      if (knowsTechnique(s, 'cord') && count(s, 'fibre') >= 3) return [{ c: 'craft', recipe: 'cord' }];
      if (count(s, 'fibre') < 3) {
        const stalks = (i: number) => looseAt(s, w, i) === L.stalks && hasRoom(s, 'fibre');
        return this.gatherNear(stalks) ?? this.goAdjacentTo('fibre', stalks, 6000);
      }
    }
    return null;
  }

  /** A fire burning beside a tile (a fire can't be on the tile the kid stands on: it blocks the way). */
  private fireBeside(tile: number) {
    return this.s.fires.find((f) => burning(f) && dist2t(idx(f.x, f.y), tile) <= 1);
  }

  /** A fire's ring at camp (laid, empty, or burning). */
  private ringAtCamp(): boolean {
    const s = this.s;
    const camp = idx(this.w.overhang.shelter.x, this.w.overhang.shelter.y);
    return s.builds.some((b) => b.kind === 'fire-lay' && dist2t(idx(b.x, b.y), camp) <= 2) || s.fires.some((f) => dist2t(idx(f.x, f.y), camp) <= 2);
  }

  /** Pick up a loose thing meeting `test` on the faced tile or this one, if there is one. */
  private gatherNear(test: (i: number) => boolean): Body[] | null {
    const s = this.s;
    for (const t of [frontTile(s), idx(s.player.x, s.player.y)]) if (t >= 0 && test(t)) return this.act('gather-loose', t);
    return null;
  }

  // ---- Movement helpers ----

  /** Do an action if it's on offer: on this tile if possible, or wherever the menu offers it. */
  private act(action: string, tile: number): Body[] | null {
    // Only what can be done now: a greyed-out option (out of season, hands full, used up) is no option.
    const opts = availableActions(this.s, this.w).filter((o) => o.action === action && !o.spent);
    const o = opts.find((x) => x.tile === tile) ?? opts[0];
    return o ? [{ c: 'act', action, tile: o.tile }] : null;
  }

  private face(tile: number): Body[] | null {
    const s = this.s;
    const d = dirTo(s.player.x, s.player.y, tile % 256, Math.floor(tile / 256));
    return s.player.facing === d ? null : [{ c: 'face', dir: d }];
  }

  /** Walk toward the nearest tile meeting `goal` (standing on it). */
  private go(name: string, goal: (i: number) => boolean, limit = 20000): Body[] | null {
    if (this.goalName !== name || this.path.length === 0) {
      const p = route(this.s, this.w, goal, limit);
      if (!p || p.length === 0) {
        this.path = [];
        return null;
      }
      this.path = p;
      this.goalName = name;
    }
    return this.stepPath();
  }

  /** Walk to stand beside the nearest tile meeting `goal`, then face it. */
  private goAdjacentTo(name: string, goal: (i: number) => boolean, limit: number): Body[] | null {
    const s = this.s;
    const x = s.player.x;
    const y = s.player.y;
    for (let d = 0; d < 4; d++) {
      const t = idx(x + DX[d]!, y + DY[d]!);
      if (goal(t)) {
        this.path = [];
        if (s.player.facing !== d) return [{ c: 'face', dir: d as Dir }];
        return null;
      }
    }
    const near = (i: number) => {
      const ix = i % 256;
      const iy = (i - ix) / 256;
      for (let d = 0; d < 4; d++) if (goal(idx(ix + DX[d]!, iy + DY[d]!))) return true;
      return false;
    };
    return this.go(name, near, limit);
  }

  private goAdjacent(name: string, tile: number, limit: number): Body[] | null {
    return this.goAdjacentTo(name, (i) => i === tile, limit);
  }

  private stepPath(): Body[] | null {
    const d = this.path.shift();
    if (d === undefined) return null;
    const s = this.s;
    if (!canEnter(s, this.w, s.player.x + DX[d]!, s.player.y + DY[d]!)) {
      this.path = [];
      if (++this.stuck > 5) {
        this.stuck = 0;
        return [{ c: 'sleep', minutes: 30, awake: true }];
      }
      return null;
    }
    this.stuck = 0;
    return [{ c: 'move', dir: d }, { c: 'halt' }];
  }
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

function dist2t(a: number, b: number): number {
  return dist(a % 256, Math.floor(a / 256), b % 256, Math.floor(b / 256));
}

function dirTo(fx: number, fy: number, tx: number, ty: number): Dir {
  const dx = tx - fx;
  const dy = ty - fy;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 1 : 3;
  return dy > 0 ? 2 : 0;
}

/** Play one run to its end (or `maxDays`). */
export function playBot(seed: string, protagonist: Protagonist | number, knowsDeal: boolean, maxDays = 75, options?: RunOptions): BotResult {
  const { state, world } = startScenario({ seed, protagonist, commands: [], ticks: 0, options });
  // The bot steps tile by tile (it was written for it), so it plays on the grid even while free walking is tried (SPEC 5.2).
  if (state.walk === 'free') {
    delete state.walk;
    for (const k of ['fx', 'fy', 'lastFx', 'lastFy', 'vx', 'vy', 'nudge'] as const) delete state.player[k];
  }
  if (knowsDeal) handDeal(state);
  const bot = new Bot(state, world);
  const end = maxDays * DAY;
  while (!state.over && state.tick < end) {
    const cmds = state.tick % 2 === 0 ? bot.decide() : [];
    step(state, world, cmds.map((c) => ({ ...c, t: state.tick }) as Command));
  }
  return {
    seed,
    background: state.protagonist.background,
    knowsDeal,
    outcome: state.over ? state.over.kind : 'alive',
    cause: state.over?.cause ?? '',
    days: Math.round(((state.over?.tick ?? state.tick) * 10) / DAY) / 10,
    firstFireDay: bot.firstFireDay,
    facts: state.known.facts.filter((f) => f.level === 'known').length,
    techniques: state.known.techniques.length,
  };
}

