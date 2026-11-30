// One simulation tick (SPEC 5): step(state, world, commands) -> events. It mutates `state` in place and
// reads nothing but its arguments.

import { CORNER_EASE, FOOT_HALF_H, FOOT_HALF_W, FORD_WET, HOUR, ROUTE_FORD, ROUTE_MUCK, ROUTE_ROUGH, ROUTE_TRAIL, ROUTE_UNKNOWN, ROUTE_WADE, SNEAK_SLOW, SUB, TAP_TICKS, TICKS_PER_MINUTE, VIEWPOINT_REACH, VIEWPOINT_REVEAL } from '../content/balance.ts';
import { ITEMS, itemDef } from '../content/items.ts';
import { MSG, who } from '../content/messages.ts';
import { F, FLAG, T, TERRAIN } from '../content/terrain.ts';
import { startAction, startUse, workTask } from './actions.ts';
import { interrupt } from './actionKit.ts';
import { bodyMinute, slowFactor } from './body.ts';
import { resolvePending, spoil } from './food.ts';
import { carryLimit, give, load } from './inventory.ts';
import { say } from './log.ts';
import type { Command, Dir, GameState, SimEvent, SkySet } from './state.ts';
import { blockedBySystems, commandHooks, minuteHooks, tickHooks } from './systems.ts';
import { lightsOf, shelterAt } from './surroundings.ts';
import { startCraft } from './craft.ts';
import { fetchFrom, stowInto } from './stores.ts';
import { reflect } from './insight.ts';
import { remember } from './memory.ts';
import { clock } from './time.ts';
import { ALL, periodAt, skyNow } from './weather.ts';
import { sightOf } from './sight.ts';
import { stepHazards } from './hazards.ts';
import { animalAt } from './animals.ts';
import { lightningTree } from './wildfire.ts';
import { addCondition } from './body.ts';
import { ANIMAL_TEXT } from '../content/animalText.ts';
import { idx, inBounds, passable, scrambleAt, stepTicks, type World } from './world.ts';
import { findRoute } from './route.ts';
import { lieDown } from './rest.ts';

const DX = [0, 1, 0, -1] as const;
const DY = [-1, 0, 1, 0] as const;

/** Advance the game by one tick. `commands` are the ones stamped with this tick, in the order given. */
export function step(state: GameState, world: World, commands: readonly Command[]): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.over) return events;
  for (const cmd of commands) apply(state, world, cmd, events);
  const moved = movePlayer(state, world, events);
  if (moved || state.task) state.exerting = true;
  workTask(state, world, events);
  tickHooks(state, world, events);
  state.tick++;
  if (state.tick % TICKS_PER_MINUTE === 0 && !state.over) minute(state, world, events);
  if (state.dev?.safe) return shield(state, events);
  return events;
}

/**
 * Free roam (debug): the body is kept whole and well whatever happens to it, and nothing ends the run, so
 * the valley can be walked and listened to with none of the game's cares.
 */
function shield(s: GameState, events: SimEvent[]): SimEvent[] {
  const v = s.vitals;
  v.health = v.hydration = v.nutrition = v.rest = v.warmth = 100;
  v.morale = Math.max(v.morale, 80);
  s.conditions = [];
  s.player.wet = 0;
  if (!s.over) return events;
  s.over = null;
  return events.filter((e) => e.type !== 'over');
}

function minute(s: GameState, w: World, events: SimEvent[]): void {
  bodyMinute(s, w, { exerting: s.exerting }, events);
  s.exerting = false;
  if (s.over) return;
  resolvePending(s, events);
  minuteHooks(s, w, events);
  if (s.over) return;
  reveal(s);
  const c = clock(s.tick);
  const wh = who(s.protagonist);
  if (s.sleep) {
    if (s.tick >= s.sleep.until) wake(s, w, MSG.wake(wh), events);
    // Waiting out the weather under cover: up as soon as it stops.
    else if (s.sleep.dry && !skyNow(s).wet) wake(s, w, MSG.dryNow(wh), events);
    else if (!s.sleep.awake && s.vitals.hydration < 6) wake(s, w, MSG.wakeThirst(wh), events);
    else if (!s.sleep.awake && s.vitals.warmth < 8 && s.tick - s.sleep.from > HOUR && (s.memory['woke-cold'] ?? -1e9) < s.tick - 3 * HOUR) {
      s.memory['woke-cold'] = s.tick;
      wake(s, w, MSG.wakeCold(wh), events);
    }
  } else if (s.vitals.rest <= 0) {
    interrupt(s);
    s.sleep = { until: s.tick + 240 * TICKS_PER_MINUTE, awake: false, from: s.tick };
    say(s, MSG.collapse(wh), events);
    events.push({ type: 'sleep' });
  }
  if (c.minute % 60 === 0) {
    events.push({ type: 'hour', hour: c.hour });
    spoil(s, events);
    warnings(s, events);
  }
}

/** Now and then, the body speaks up (SPEC 2, pillar 2: feel it before reading a number). */
function warnings(s: GameState, events: SimEvent[]): void {
  if (s.sleep) return;
  const v = s.vitals;
  const w = who(s.protagonist);
  if (clock(s.tick).hour % 3 !== 0) return;
  if (v.warmth < 20) say(s, MSG.cold(w), events);
  else if (v.hydration < 20) say(s, MSG.thirsty(w), events);
  else if (v.nutrition < 15) say(s, MSG.hungry(w), events);
  else if (v.rest < 15) say(s, MSG.tired(w), events);
}

export function wake(s: GameState, w: World, text: string, events: SimEvent[]): void {
  const slept = s.sleep && !s.sleep.awake ? s.tick - s.sleep.from : 0;
  s.sleep = null;
  say(s, text, events);
  events.push({ type: 'wake' });
  if (slept >= 180 * TICKS_PER_MINUTE) {
    const sh = shelterAt(s, w, s.player.x, s.player.y);
    if (sh.rain > 0.5) remember(s, 'slept-sheltered');
    if (s.builds.some((b) => b.kind === 'lean-to' && b.x === s.player.x && b.y === s.player.y)) remember(s, 'slept-lean-to');
    if (!sh.bed) remember(s, 'slept-on-ground');
    reflect(s, events);
  }
}

function apply(state: GameState, world: World, cmd: Command, events: SimEvent[]): void {
  const p = state.player;
  switch (cmd.c) {
    case 'move':
      if (state.sleep && !state.sleep.awake) break;
      if (state.sleep) state.sleep = null;
      interrupt(state);
      p.route = null;
      p.intent = cmd.dir;
      p.queued = cmd.dir;
      if (state.walk === 'free') {
        p.vx = DX[cmd.dir];
        p.vy = DY[cmd.dir];
        p.nudge = TAP_TICKS;
      }
      break;
    case 'halt':
      p.intent = -1;
      if (state.walk === 'free') p.vx = p.vy = 0;
      break;
    case 'walk': {
      if (state.sleep && !state.sleep.awake) break;
      const dx = Math.sign(cmd.dx);
      const dy = Math.sign(cmd.dy);
      if (dx || dy) {
        if (state.sleep) state.sleep = null;
        interrupt(state);
        p.route = null;
      }
      if (state.walk !== 'free') {
        // On the grid, walking is stepping toward the direction last pressed.
        if (cmd.dir >= 0 && (dx || dy)) p.intent = p.queued = cmd.dir;
        else p.intent = -1;
        break;
      }
      p.vx = dx;
      p.vy = dy;
      p.intent = dx || dy ? cmd.dir : -1;
      if (cmd.dir >= 0 && (dx || dy)) {
        p.queued = cmd.dir;
        p.nudge = TAP_TICKS;
      }
      break;
    }
    case 'sneak':
      if (cmd.on) p.sneak = true;
      else delete p.sneak;
      break;
    case 'face':
      if (state.sleep && !state.sleep.awake) break;
      p.facing = cmd.dir;
      p.bumped = false;
      break;
    case 'act':
      startAction(state, world, cmd.action, cmd.tile, events);
      break;
    case 'use':
      startUse(state, world, cmd.action, cmd.slot, events);
      break;
    case 'sleep':
      if (state.task || state.sleep) break;
      if (cmd.dry) lieDown(state, cmd.minutes, true, events, MSG.waitDry(who(state.protagonist)), true);
      else lieDown(state, cmd.minutes, cmd.awake, events);
      break;
    case 'wake':
      if (state.sleep) wake(state, world, MSG.wake(who(state.protagonist)), events);
      break;
    case 'craft':
      startCraft(state, world, cmd.recipe, events);
      break;
    case 'fetch':
      fetchFrom(state, world, cmd.store, cmd.tile, cmd.k, cmd.d, cmd.n, events);
      break;
    case 'stow':
      stowInto(state, world, cmd.store, cmd.tile, cmd.slot, cmd.n, events);
      break;
    case 'cancel':
      interrupt(state);
      p.route = null;
      break;
    case 'goto':
      startRoute(state, world, cmd, events);
      break;
    case 'debug-teleport': {
      // Onto that tile, or the nearest one that can be stood on (a click on the map lands somewhere).
      const to = nearestPassable(world, cmd.x, cmd.y);
      if (!to) break;
      p.x = p.fromX = to.x;
      p.y = p.fromY = to.y;
      p.stepLeft = p.stepTotal = 0;
      if (state.walk === 'free') {
        p.fx = p.lastFx = to.x * SUB + SUB / 2;
        p.fy = p.lastFy = to.y * SUB + SUB / 2;
      }
      state.task = null;
      p.route = null;
      events.push({ type: 'teleport' });
      reveal(state);
      break;
    }
    case 'debug-fire': {
      // On the faced tile if it's open ground, else where the survivor stands.
      const fx = p.x + DX[p.facing];
      const fy = p.y + DY[p.facing];
      const [x, y] = passable(world, fx, fy) && !state.fires.some((f) => f.x === fx && f.y === fy) ? [fx, fy] : [p.x, p.y];
      if (!state.fires.some((f) => f.x === x && f.y === y)) {
        state.fires.push({ x, y, fuel: 720, coals: 0, banked: false, smoke: 0, signal: false });
        state.fires.sort((a, b) => a.y - b.y || a.x - b.x);
        events.push({ type: 'fire-lit', x, y });
        reveal(state);
      }
      break;
    }
    case 'debug-give':
      if (cmd.k in ITEMS) give(state, cmd.k, cmd.n, cmd.d >= 0 ? cmd.d : undefined, itemDef(cmd.k).food ? state.tick : undefined);
      break;
    case 'debug-vital':
      state.vitals[cmd.vital] = Math.max(0, Math.min(100, cmd.value));
      break;
    case 'debug-safe':
      state.dev = { ...state.dev, safe: cmd.on };
      break;
    case 'debug-strike':
      if (lightningTree(state, world, events, true)) events.push({ type: 'lightning', near: true });
      break;
    case 'debug-free':
      state.dev = { ...state.dev, safe: state.dev?.safe ?? false };
      if (cmd.on) state.dev.free = true;
      else delete state.dev.free;
      break;
    case 'debug-sky': {
      // Only parts that make sense, each in its range: a replay file can carry anything.
      const o = cmd.sky;
      const part = (v: unknown, max = 1) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : undefined);
      const sky: SkySet = {};
      if (o) {
        for (const k of ['wind', 'rain', 'cloud', 'fog'] as const) {
          const v = part(o[k]);
          if (v !== undefined) sky[k] = v;
        }
        const thunder = part(o.thunder, 2);
        if (thunder !== undefined) sky.thunder = Math.round(thunder);
        if (typeof o.snow === 'boolean') sky.snow = o.snow;
      }
      const any = Object.keys(sky).length > 0;
      if (any) state.dev = { ...state.dev, safe: state.dev?.safe ?? false, sky };
      else if (state.dev) delete state.dev.sky;
      break;
    }
    case 'debug-weather': {
      if (!(cmd.w >= 0 && cmd.w < ALL.length)) break;
      for (let k = Math.max(0, periodAt(state.tick) + cmd.ahead); k < state.weather.f.length; k++) state.weather.f[k] = cmd.w;
      break;
    }
    case 'debug-skip':
      state.tick += Math.max(0, Math.min(cmd.minutes, 60 * 24 * 60)) * TICKS_PER_MINUTE;
      state.task = null;
      state.sleep = null;
      reveal(state);
      break;
    default:
      commandHooks(state, world, cmd, events);
  }
}

/** The tile itself if it can be stood on, else the nearest that can within 8 tiles (rings outward, row by row). */
function nearestPassable(world: World, x: number, y: number): { x: number; y: number } | null {
  for (let r = 0; r <= 8; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (passable(world, x + dx, y + dy)) return { x: x + dx, y: y + dy };
      }
  return null;
}

function movePlayer(state: GameState, world: World, events: SimEvent[]): boolean {
  if (state.walk === 'free') return moveFree(state, world, events);
  const p = state.player;
  if (p.stepLeft > 0) p.stepLeft--;
  if (p.stepLeft > 0) return true;
  if (state.sleep || state.task) return false;
  let dir: Dir | -1 = p.queued >= 0 ? p.queued : p.intent;
  p.queued = -1;
  if (dir === -1 && p.route) dir = nextOnRoute(state, world, events);
  if (dir === -1) return false;
  if (dir !== p.facing) p.bumped = false;
  p.facing = dir;
  const nx = p.x + DX[dir];
  const ny = p.y + DY[dir];
  if (!canEnter(state, world, nx, ny)) {
    if (!p.bumped) {
      events.push({ type: 'bump', x: nx, y: ny });
      if (animalAt(state, nx, ny)?.kind === 'porcupine' && !state.conditions.some((c) => c.id === 'quills')) {
        addCondition(state, 'quills', 60);
        say(state, ANIMAL_TEXT.quills(who(state.protagonist)), events);
      }
    }
    p.bumped = true;
    return false;
  }
  const to = idx(nx, ny);
  let ticks = stepTicks(world, idx(p.x, p.y), to) * slowFactor(state);
  if (load(state) > carryLimit(state) * 0.8) ticks *= 1.3;
  if (p.sneak) ticks *= SNEAK_SLOW;
  ticks = Math.max(1, Math.round(ticks));
  p.fromX = p.x;
  p.fromY = p.y;
  p.x = nx;
  p.y = ny;
  p.stepTotal = ticks;
  p.stepLeft = ticks;
  p.bumped = false;
  entered(state, world, events);
  return true;
}

/** What comes of setting foot on a new tile (the survivor's x, y): counted, wet feet, hazards, sight. */
function entered(state: GameState, world: World, events: SimEvent[]): void {
  const p = state.player;
  const to = idx(p.x, p.y);
  state.stats.distance++;
  const t = world.terrain[to]!;
  // On a fallen tree across the stream, feet stay dry (worldgen bridges.ts); gravel shallows wet the feet
  // only (worldgen fords.ts).
  const onLog = world.flags[to]! & FLAG.bridge;
  const ford = world.flags[to]! & FLAG.ford;
  if (!onLog) {
    if (ford && TERRAIN[t]!.water) p.wet = Math.max(p.wet, FORD_WET);
    else if (t === T.shallows) p.wet = 100;
    else if (t === T.stream || t === T.gravel) p.wet = Math.max(p.wet, 60);
  }
  events.push({ type: 'step', x: p.x, y: p.y, terrain: t });
  state.memory['last-step'] = state.tick;
  stepHazards(state, world, to, events);
  reveal(state);
  visitViewpoints(state, world, events);
}

// ---- Free walking (prototype, SPEC 5.2) ----

/** Does the survivor's footprint fit with their feet at (fx, fy): every tile under it open (bar the one they stand on). */
function fits(state: GameState, world: World, fx: number, fy: number): boolean {
  const p = state.player;
  const x0 = Math.floor((fx - FOOT_HALF_W) / SUB);
  const x1 = Math.floor((fx + FOOT_HALF_W - 1) / SUB);
  const y0 = Math.floor((fy - FOOT_HALF_H) / SUB);
  const y1 = Math.floor((fy + FOOT_HALF_H - 1) / SUB);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (x === p.x && y === p.y && x === Math.floor(fx / SUB) && y === Math.floor(fy / SUB)) continue;
      if (!canEnter(state, world, x, y)) return false;
    }
  }
  return true;
}

/**
 * Move the feet `speed` along (vx, vy), one axis at a time, as far as each goes: so walking into a wall
 * at a slant slides along it. Walking straight into the edge of a corner eases round it.
 */
function slide(state: GameState, world: World, vx: number, vy: number, speed: number): void {
  const p = state.player;
  if (vx) {
    let k = speed;
    while (k > 0 && !fits(state, world, p.fx! + vx * k, p.fy!)) k--;
    if (k > 0) p.fx! += vx * k;
    else if (!vy) ease(state, world, 1, vx, speed);
  }
  if (vy) {
    let k = speed;
    while (k > 0 && !fits(state, world, p.fx!, p.fy! + vy * k)) k--;
    if (k > 0) p.fy! += vy * k;
    else if (!vx) ease(state, world, 0, vy, speed);
  }
}

/** Blocked going along one axis: if a small shift across would clear the corner, make it (toward the nearer side). */
function ease(state: GameState, world: World, along: 0 | 1, dir: number, speed: number): void {
  const p = state.player;
  for (let d = 1; d <= CORNER_EASE; d++) {
    for (const sgn of [-1, 1]) {
      const ok = along === 1 ? fits(state, world, p.fx! + dir * speed, p.fy! + sgn * d) : fits(state, world, p.fx! + sgn * d, p.fy! + dir * speed);
      if (!ok) continue;
      const k = Math.min(speed, d);
      if (along === 1 && fits(state, world, p.fx!, p.fy! + sgn * k)) p.fy! += sgn * k;
      else if (along === 0 && fits(state, world, p.fx! + sgn * k, p.fy!)) p.fx! += sgn * k;
      return;
    }
  }
}

/**
 * Where a route wants to go next, as a way on each axis (-1, 0, 1), or null (arrived, or waiting for a
 * new way). Toward the next tile's centre; if the step after turns, cutting the corner toward it.
 */
function steer(state: GameState, world: World, events: SimEvent[], strict: boolean): [number, number] | null {
  const p = state.player;
  const r = p.route!;
  if (r.path.length === 0) {
    // On the last tile: on into the middle of it, then there (2026-11-29, the user: "make my character move
    // completely into the target walk cell location click"). `moveFree` doesn't let the feet pass it.
    const dx = p.x * SUB + SUB / 2 - p.fx!;
    const dy = p.y * SUB + SUB / 2 - p.fy!;
    if (dx || dy) return [Math.sign(dx), Math.sign(dy)];
    arrive(state, world, events);
    return null;
  }
  const d = r.path[0]!;
  const nx = p.x + DX[d];
  const ny = p.y + DY[d];
  if (!canEnter(state, world, nx, ny)) {
    const again = r.tries < 3 ? planRoute(state, world, r.tx, r.ty, r.onto) : null;
    if (!again || again.length === 0) {
      p.route = null;
      if (again) arrive(state, world, events);
      return null;
    }
    r.path = again;
    r.tries++;
    return null;
  }
  let gx = nx * SUB + SUB / 2;
  let gy = ny * SUB + SUB / 2;
  const e = r.path[1];
  if (!strict && e !== undefined && (e & 1) !== (d & 1) && canEnter(state, world, nx + DX[e], ny + DY[e]) && canEnter(state, world, p.x + DX[e], p.y + DY[e])) {
    gx += (DX[e] * SUB * 3) / 8;
    gy += (DY[e] * SUB * 3) / 8;
  }
  const dx = gx - p.fx!;
  const dy = gy - p.fy!;
  const dead = SUB / 10;
  const v: [number, number] = [Math.abs(dx) > dead ? Math.sign(dx) : 0, Math.abs(dy) > dead ? Math.sign(dy) : 0];
  if (!v[0] && !v[1]) return [DX[d], DY[d]];
  return v;
}

/** On a new tile while following a route: one step of it done, or off it (slid round something), so find the way again. */
function followed(state: GameState, world: World, fromX: number, fromY: number): void {
  const p = state.player;
  const r = p.route;
  if (!r || !r.path.length) return;
  const d = r.path[0]!;
  if (fromX + DX[d] === p.x && fromY + DY[d] === p.y) {
    r.path.shift();
    return;
  }
  const e = r.path[1];
  if (e !== undefined && fromX + DX[d] + DX[e] === p.x && fromY + DY[d] + DY[e] === p.y) {
    r.path.splice(0, 2);
    return;
  }
  const again = planRoute(state, world, r.tx, r.ty, r.onto);
  if (again) r.path = again;
  else p.route = null;
}

/**
 * Free walking: the survivor's feet move over the grid in any of eight directions, at the speed of the
 * ground underfoot (a tile in a grid step's ticks), and stop against anything that blocks. Entering a
 * new tile does all a step did.
 */
function moveFree(state: GameState, world: World, events: SimEvent[]): boolean {
  const p = state.player;
  if (p.fx === undefined || p.fy === undefined) {
    p.fx = p.x * SUB + SUB / 2;
    p.fy = p.y * SUB + SUB / 2;
  }
  p.lastFx = p.fx;
  p.lastFy = p.fy;
  p.stepLeft = p.stepTotal = 0;
  const was = p.pace ?? 0;
  p.pace = 0;
  if (state.sleep || state.task) return false;
  let vx = p.vx ?? 0;
  let vy = p.vy ?? 0;
  if (!vx && !vy && (p.nudge ?? 0) > 0 && p.queued >= 0) {
    vx = DX[p.queued as Dir];
    vy = DY[p.queued as Dir];
  }
  if (p.nudge) p.nudge--;
  if (!p.nudge) p.queued = -1;
  let routed = false;
  if (!vx && !vy && p.route) {
    const v = steer(state, world, events, false);
    if (!v) return false;
    [vx, vy] = v;
    routed = true;
  }
  if (!vx && !vy) return false;
  // Face the way walked; on a slant, keep facing whichever of its two ways the survivor already was.
  const ns: Dir = vy < 0 ? 0 : 2;
  const ew: Dir = vx > 0 ? 1 : 3;
  const face: Dir = vx && vy ? (p.facing === ns || p.facing === ew ? p.facing : ew) : vy ? ns : ew;
  if (face !== p.facing) p.bumped = false;
  p.facing = face;
  // The speed: a tile in the ticks a grid step onto the tile ahead would take; √2 slower on a slant.
  const here = idx(p.x, p.y);
  const ax = p.x + vx;
  const ay = p.y + vy;
  const ahead = inBounds(ax, ay) && canEnter(state, world, ax, ay) ? idx(ax, ay) : here;
  let ticks = stepTicks(world, here, ahead) * slowFactor(state);
  if (load(state) > carryLimit(state) * 0.8) ticks *= 1.3;
  if (p.sneak) ticks *= SNEAK_SLOW;
  let speed = Math.max(1, Math.round(SUB / Math.max(1, ticks)));
  if (vx && vy) speed = Math.max(1, Math.round((speed * 181) / 256));
  // From a standstill, straight off at the ground's speed; on the move, half the gap each tick, so a
  // change of ground (meadow into trees) slows or quickens the walk over a few ticks instead of a jolt.
  if (was > 0) speed = easePace(was, speed);
  const [bx, by] = [p.fx, p.fy];
  if (routed && p.route && p.route.path.length === 0) {
    // Settling into the middle of the last tile: each way no farther than the middle.
    if (vx) slide(state, world, vx, 0, Math.min(speed, Math.abs(p.x * SUB + SUB / 2 - p.fx)));
    if (vy) slide(state, world, 0, vy, Math.min(speed, Math.abs(p.y * SUB + SUB / 2 - p.fy!)));
    // Something in the way of the middle: as near as it goes is there.
    if (p.fx === bx && p.fy === by) {
      arrive(state, world, events);
      return false;
    }
    p.pace = speed;
    return true;
  }
  slide(state, world, vx, vy, speed);
  if (routed && p.fx === bx && p.fy === by) {
    // Cutting the corner caught on something: head for the next tile's centre instead.
    const v = steer(state, world, events, true);
    if (v) slide(state, world, v[0], v[1], speed);
  }
  if (p.fx === bx && p.fy === by) {
    const fx = p.x + DX[face];
    const fy = p.y + DY[face];
    if (!p.bumped) {
      events.push({ type: 'bump', x: fx, y: fy });
      if (animalAt(state, fx, fy)?.kind === 'porcupine' && !state.conditions.some((c) => c.id === 'quills')) {
        addCondition(state, 'quills', 60);
        say(state, ANIMAL_TEXT.quills(who(state.protagonist)), events);
      }
    }
    p.bumped = true;
    return false;
  }
  p.bumped = false;
  p.pace = speed;
  const tx = Math.floor(p.fx / SUB);
  const ty = Math.floor(p.fy / SUB);
  if (tx !== p.x || ty !== p.y) {
    const [fromX, fromY] = [p.x, p.y];
    p.fromX = fromX;
    p.fromY = fromY;
    p.x = tx;
    p.y = ty;
    // A new tile this tick: what watches for a step starting (fish) sees one.
    p.stepLeft = p.stepTotal = 1;
    followed(state, world, fromX, fromY);
    entered(state, world, events);
  }
  return true;
}

/** A walking speed halfway (at least one unit) from `was` toward `target`: whole numbers only. */
export function easePace(was: number, target: number): number {
  const d = target - was;
  if (d === 0) return target;
  return d > 0 ? was + Math.max(1, d >> 1) : was - Math.max(1, -d >> 1);
}

// ---- Walking somewhere (SPEC 5.2) ----

type Goto = Extract<Command, { c: 'goto' }>;

/** Is (x, y) where a route to (tx, ty) ends: on it, or beside it (four-way) if not walking onto it. */
function routeGoal(tx: number, ty: number, onto: boolean): (x: number, y: number) => boolean {
  return onto ? (x, y) => x === tx && y === ty : (x, y) => Math.abs(x - tx) + Math.abs(y - ty) === 1;
}

/**
 * What a step costs a clicked walk (SPEC 5.2): its ticks, and what the kid would rather avoid. Wading gets
 * you wet and can take your feet, so a route goes round by a log or gravel shallows when one isn't far out
 * of the way; ground not yet seen costs more, so it's the ways the kid knows of; muck and loose rock a
 * little; a game trail is a little easier. Whole numbers, so routes stay exact.
 */
export function routeCost(state: GameState, world: World, from: number, to: number): number {
  let c = stepTicks(world, from, to);
  const t = world.terrain[to]!;
  const f = world.flags[to]!;
  if (TERRAIN[t]!.water && !(f & FLAG.bridge)) c += f & FLAG.ford ? ROUTE_FORD : ROUTE_WADE;
  else if (t === T.marsh || t === T.reeds) c += ROUTE_MUCK;
  else if (t === T.talus || t === T.scree || t === T.boulders || world.feature[to] === F.boulder) c += ROUTE_ROUGH;
  if (f & FLAG.trail) c -= ROUTE_TRAIL;
  if (!isExplored(state, to)) c += ROUTE_UNKNOWN;
  return c;
}

function planRoute(state: GameState, world: World, tx: number, ty: number, onto: boolean): Dir[] | null {
  const p = state.player;
  return findRoute(
    p.x,
    p.y,
    tx,
    ty,
    routeGoal(tx, ty, onto),
    (x, y) => canEnter(state, world, x, y),
    (from, to) => routeCost(state, world, from, to),
  );
}

function startRoute(state: GameState, world: World, cmd: Goto, events: SimEvent[]): void {
  const p = state.player;
  if (state.over || (state.sleep && !state.sleep.awake) || !inBounds(cmd.x, cmd.y)) return;
  if (state.sleep) state.sleep = null;
  interrupt(state);
  p.intent = -1;
  p.queued = -1;
  // Already there, or doing it where they stand.
  const here = cmd.x === p.x && cmd.y === p.y;
  const path = here && (cmd.onto || cmd.at === 'here') ? [] : planRoute(state, world, cmd.x, cmd.y, cmd.onto);
  if (!path) {
    p.route = null;
    say(state, MSG.noWay(), events);
    return;
  }
  p.route = { path, tx: cmd.x, ty: cmd.y, onto: cmd.onto, action: cmd.action, at: cmd.at, tries: 0 };
  if (path.length === 0 && p.stepLeft === 0) arrive(state, world, events);
}

/** The next step of the route, or -1 once there (starting what was asked). Finds the way again if blocked. */
function nextOnRoute(state: GameState, world: World, events: SimEvent[]): Dir | -1 {
  const p = state.player;
  const r = p.route!;
  if (r.path.length === 0) {
    arrive(state, world, events);
    return -1;
  }
  const d = r.path[0]!;
  if (!canEnter(state, world, p.x + DX[d], p.y + DY[d])) {
    const again = r.tries < 3 ? planRoute(state, world, r.tx, r.ty, r.onto) : null;
    if (!again || again.length === 0) {
      p.route = null;
      if (again) arrive(state, world, events);
      return -1;
    }
    r.path = again;
    r.tries++;
  }
  return r.path.shift()!;
}

function arrive(state: GameState, world: World, events: SimEvent[]): void {
  const p = state.player;
  const r = p.route;
  p.route = null;
  if (!r) return;
  const dx = r.tx - p.x;
  const dy = r.ty - p.y;
  if (Math.abs(dx) + Math.abs(dy) === 1) {
    const dir: Dir = dx === 1 ? 1 : dx === -1 ? 3 : dy === 1 ? 2 : 0;
    if (dir !== p.facing) p.bumped = false;
    p.facing = dir;
  }
  if (!r.action) return;
  const tile = r.at === 'here' ? idx(p.x, p.y) : idx(r.tx, r.ty);
  startAction(state, world, r.action, tile, events);
}

/** Can the survivor step onto this tile: the map allows it, and nothing built or fallen blocks it. */
export function canEnter(state: GameState, world: World, x: number, y: number): boolean {
  if (!inBounds(x, y)) return false;
  const override = blockedBySystems(state, world, x, y);
  // A small boulder can be scrambled over (slowly: `stepTicks`), though it blocks animals.
  return override === null ? passable(world, x, y) || scrambleAt(world, x, y) : !override;
}

function visitViewpoints(state: GameState, world: World, events: SimEvent[]): void {
  const p = state.player;
  world.viewpoints.forEach((v, index) => {
    if (state.viewpoints[index]) return;
    if (Math.abs(v.x - p.x) > VIEWPOINT_REACH || Math.abs(v.y - p.y) > VIEWPOINT_REACH) return;
    state.viewpoints[index] = true;
    markCircle(state, v.x, v.y, VIEWPOINT_REVEAL);
    state.vitals.morale = Math.min(100, state.vitals.morale + 8);
    state.stats.discoveries++;
    events.push({ type: 'viewpoint', index });
  });
}

/** Mark explored what the survivor can see now: their sight, and any firelit ground they can see into. */
export function reveal(state: GameState): void {
  const p = state.player;
  const r = sightOf(state);
  markCircle(state, p.x, p.y, r);
  for (const l of lightsOf(state)) {
    const reach = r + l.radius;
    const dx = l.x - p.x;
    const dy = l.y - p.y;
    if (dx * dx + dy * dy <= reach * reach) markCircle(state, l.x, l.y, l.radius);
  }
}

/** Set the explored bit for every tile within `r` of (cx, cy). */
export function markCircle(state: GameState, cx: number, cy: number, r: number): void {
  const r2 = r * r + r;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r2) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (!inBounds(x, y)) continue;
      const i = idx(x, y);
      state.explored[i >> 5] = (state.explored[i >> 5]! | (1 << (i & 31))) >>> 0;
    }
  }
}

export function isExplored(state: GameState, i: number): boolean {
  return ((state.explored[i >> 5]! >>> (i & 31)) & 1) === 1;
}

/** The lights on the map and the survivor's own sight, for the renderer's darkness (SPEC 12.1). */
export function sightCircles(state: GameState): { x: number; y: number; r: number; fire: boolean }[] {
  const out = [{ x: state.player.x, y: state.player.y, r: sightOf(state), fire: false }];
  for (const l of lightsOf(state)) out.push({ x: l.x, y: l.y, r: l.radius, fire: true });
  return out;
}
