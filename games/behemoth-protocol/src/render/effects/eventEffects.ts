import Phaser from 'phaser';
import { OBSTACLE_CLASSES } from '../../content/obstacles';
import { MATERIALS } from '../../content/terrain';
import { LIGHT } from '../../content/tuning';
import { WEAPONS } from '../../content/weapons';
import { armorBore, mountPosition } from '../../sim/behemoth';
import type { SimEvent } from '../../sim/events';
import type { World } from '../../sim/world';
import { MONOLITH_BLAST, type Effects } from './effects';
import type { FireView } from '../views/fireView';
import type { Hud } from '../hud/hud';
import type { HullView } from '../hulls/types';
import { pose, type Interp } from '../interp';
import type { LaserView } from '../views/laserView';
import type { BattleLight } from '../light/pilot';
import { lightQuality } from '../light/lightSwitch';
import type { MonolithView } from '../views/monolithView';
import type { PinnedLines } from './pinnedLines';
import { ENEMY_ART } from '../oldPictures/placeholder';
import type { RailView } from '../views/railView';
import type { SalvageMotes } from '../views/salvageView';
import { componentAnchors, hullToSim, trailerPartAt } from './statusFx';
import type { TrailerView } from '../views/trailerView';
import type { UnitViews } from '../views/unitViews';

/**
 * What each sim event draws in a battle (SPEC §11.3): the flashes, smoke, shake, and decals, the
 * views' reactions, the HUD's flashes, the salvage motes, the camera's flashes. A table by event
 * type, one handler a type (`EFFECTS`), beside the list of the types that draw nothing
 * (`DRAWS_NOTHING`). The two cover `SimEvent['type']` between them, and the typecheck says so: **a
 * new event type gets a handler here, or a line in the list saying where it is read instead.**
 *
 * The battle scene walks a frame's events through `drawEvent`, after the sound has read them and
 * before the views draw. What the scene does on an event that is not drawing (the banner, the
 * service record, the run's end, a discovery saved) is the scene's, not here.
 *
 * The effects roll `Math.random` (render-only randomness, never the sim's), so no picture repeats;
 * `tests/render/eventEffects.test.ts` pins the number of rolls an event makes.
 */

/**
 * What the handlers reach, handed in by the battle scene: one object for the scene's life, each
 * member read as an event is handled (the trailer's view, the Monolith's, the light, and the HUD
 * come and go with the battle, and a handler's getter for a later frame reads what is there then).
 */
export interface EffectContext {
  readonly world: World;
  /** The battle's camera: its shake and flashes, and its scroll (the top of the screen, for a bolt from the sky). */
  readonly cam: Phaser.Cameras.Scene2D.Camera;
  readonly interp: Interp;
  readonly fx: Effects;
  readonly hull: HullView;
  /** Null with no trailer in tow. */
  readonly trailer: TrailerView | null;
  readonly units: UnitViews;
  /** A Pursuit's Monolith (null in any other mode): whether its prow has been seen. */
  readonly monolith: Pick<MonolithView, 'seen'> | null;
  readonly lasers: LaserView;
  readonly rails: RailView;
  readonly pinned: PinnedLines;
  readonly fires: FireView;
  readonly salvage: SalvageMotes;
  /** Null without the light's pilot. */
  readonly light: BattleLight | null;
  /** Null in the title's attract mode. */
  readonly hud: Hud | null;
  /** Whether a sim point is in a river (shallows or deep water). */
  wet(x: number, y: number): boolean;
  /** The slot of the last bolt fired (its `fire` event comes just before its `arc` event). */
  boltSlot: string | null;
}

/** Blasts at least this wide (a ballistic missile's) get the big explosion and a heavy shake. */
const BIG_BLAST = 40;

/** The radius (sim units) a set charge's blast is drawn at on the deck: a hit's, not a shell's in the open. */
const CHARGE_BLAST_LOOK = 14;

/**
 * Screen shake with its amplitude in game pixels. Phaser's intensity is a fraction of the
 * camera size, applied with zoom twice over, so it's converted here to stay the same on every
 * render scale.
 */
function shake(c: EffectContext, ms: number, gamePx: number): void {
  const cam = c.cam;
  cam.shake(ms, gamePx / (cam.width * cam.zoom));
}

/** Troops on foot falling: a hit and a puff, and the body left on the ground for those who leave one (`EnemyArt.fallen`), lying as he faced. */
function troopDown(c: EffectContext, fallen: string | undefined, id: number, x: number, y: number): void {
  c.fx.impact(x, y);
  c.fx.smokePuff(x, y);
  if (fallen && !c.wet(x, y)) c.units.addDecal(fallen, x, y, c.units.enemyHeading(id), 1.6);
}

/**
 * Where a point-defense laser's line starts as drawn each frame. The event only says where the shot
 * came from, so this finds what fired it there: one of the hull's mounts (its muzzle), a unit's
 * point-defense gun, or a sentinel drone. Null from the getter once it's gone.
 */
function interceptRoot(c: EffectContext, ev: { weapon: string; x0: number; y0: number }): () => { x: number; y: number } | null {
  const w = c.world;
  const b = w.behemoth;
  // What fired is where the event says, give or take the sim steps run since in this frame.
  let best = 12;
  let root: () => { x: number; y: number } | null = () => null;
  const consider = (p: { x: number; y: number }, get: typeof root) => {
    const d = Math.hypot(p.x - ev.x0, p.y - ev.y0);
    if (d < best) [best, root] = [d, get];
  };
  for (const h of b.hardpoints) {
    const slot = h.slot.id;
    if (h.weapon?.id === ev.weapon) consider(mountPosition(b, h), () => c.hull.drawnMuzzle(b, slot));
  }
  for (const e of w.enemies) {
    const id = e.id;
    if (e.alive && e.def.pointDefense === ev.weapon) consider(e, () => c.units.pdMuzzle(id));
  }
  for (const d of w.drones) {
    const id = d.id;
    if (d.alive) consider(d, () => {
      const drone = c.world.drones.find((q) => q.id === id && q.alive);
      return drone ? pose(c.interp, drone) : null;
    });
  }
  return root;
}

/**
 * The event types that draw nothing, each with where it is read instead. A type here has no
 * handler in `EFFECTS` (the typecheck refuses one in both, and one in neither).
 */
export const DRAWS_NOTHING = {
  // Never had a case in the scene; ruled on Dec 23, 2026, each one drawing nothing on purpose.
  apcLost: 'the bench; the APC goes up by its enemyDestroyed, and its riders thrown off are units the unit views draw',
  charge: "the sound; the truck's strobe is drawn from its state (unitViews)",
  chargeDead: 'nothing; the charge views draw a dead charge from its state, its lamp out and its ring gone',
  chargeFired: 'the bench; its blast is the explosion that follows',
  chaserArrived: 'the bench; the tank is a unit the unit views draw',
  chaserGone: 'the bench; killed, it goes up by its enemyDestroyed; left behind, it was below the frame',
  chaserWarning: "the sound and the bench; the banner reads the warning from the world's state",
  ignition: "the sound; the scene's render draws the burn and the mark from the hardpoint's state",
  laserBeam: "the sound and the bench; the lanes view draws the beam from the world's lanes",
  laserLane: "the sound and the bench; the lanes view and the threat arrows draw it from the world's lanes",
  lastStand: "nothing; the banner, the HUD, and the music read the world's last stand",
  lightningMark: "the sound; the weather view draws the mark from the condition's state",
  lockBroken: 'nothing; the lock view stops drawing a lock whose windup is gone',
  lockOn: "the sound; the lock view draws the lock from the unit's windup",
  radarTrack: 'the sound; the radar traces are drawn from the tracks held',
  scramblerLocking: "the sound; the scrambler's line and the HUD are drawn from the locks being taken (`scramblerLocks`)",
  scramblerSwitch: 'the sound; the line and the HUD are drawn from the locks held and the switch (`scramblerLocks`, `controlsSwitched`)',
  scramblerRelease: 'the sound; the HUD reads the switch from the world (`controlsSwitched`)',
  reviveStarted: "nothing; the banner and the HUD read the world's revive, and the drone views draw the drones at the treads",
  sapperClimb: "the sound; the unit views draw the climb from the team's state",
  // Read by the banner (`scenes/battleBanner.ts` `eventCall`), and nothing drawn.
  reviveFailed: 'the banner',
  barrage: "the banner and the sound; the barrage views draw the zone from the world's barrages",
  wave: 'the banner and the sound',
  alert: 'the banner, the sound, and the music',
  squall: "the banner; the weather view draws the squall from the condition's state",
  objective: "the banner; the HUD reads the objective's count from the world",
  cityGun: 'the banner',
  trainStart: 'the banner and the sound',
  trainAbandoned: 'the banner and the sound',
  trainRaid: 'the banner and the sound',
  trainTunnel: 'the banner and the sound',
  raidsOver: 'the banner and the sound',
  trainStopped: 'the banner and the sound',
  convoyAlarm: 'the banner',
  trenchSighted: 'the banner; the terrain view draws the trench from its tiles',
  overpassSighted: 'the banner; the terrain view draws the overpass from its tiles, and it has no sound',
  genSighted: "the scene's own bookkeeping (the generation saved as seen), the banner; the unit views draw each unit's generation bars from its def",
  boarded: "the banner and the sound; the unit views draw the team on the deck from its state",
  chargeSet: "the banner and the sound; the charge views draw the set charge from the world's state",
  commandLost: 'the banner and the sound',
  trialPassed: "the banner; the HUD reads the trial from the world's state",
  // The scene's own bookkeeping (it reaches `scenes/` and `save/`, where `render/` may not).
  extracted: "the scene's own bookkeeping (the battle won and the run saved), the sound",
  supplyLine: "the scene's own bookkeeping (the supply lines' marks, the bot's log), the banner, the sound",
  sighted: "the scene's own bookkeeping (the discovery saved), the banner, the sound",
} as const satisfies Partial<Record<SimEvent['type'], string>>;

/** An event type with a handler: every type not in `DRAWS_NOTHING`. */
type Drawn = Exclude<SimEvent['type'], keyof typeof DRAWS_NOTHING>;

/** A type's handler: its own event (the member of `SimEvent` with that `type`), and the context. */
type Handler<K extends SimEvent['type']> = (ev: Extract<SimEvent, { type: K }>, c: EffectContext) => void;

/**
 * Whether a boat that dies here is in deep water (SPEC §W4): open water, or a bridge's deck standing
 * over it (the tile under its middle). Anything else it floats on (the shallows) keeps its wreck.
 */
function deepAt(w: World, x: number, y: number): boolean {
  const t = w.terrain.tileAt(x, y);
  return t?.mat === 'water' || t?.under === 'water';
}

/** A unit going up: a train's vehicle in a fireball, troops falling, a boat in deep water going down, any other leaving its wreck in a scorch (or a splash). */
const unitDown = (ev: Extract<SimEvent, { type: 'enemyDestroyed' | 'enemyBurned' }>, c: EffectContext): void => {
  const wreck = ENEMY_ART[ev.enemy].wreck;
  const afloat = ENEMY_ART[ev.enemy].afloat;
  if (afloat && wreck && deepAt(c.world, ev.x, ev.y)) {
    // A boat in deep water: a splash, and its burnt hull settles out of sight; nothing is left on the water.
    // A bigger boat's (the gunboat's, `afloat.sink`) splash is bigger and it takes longer going down; the patrol boat's call is as it was.
    c.fx.splash(ev.x, ev.y, 24 * (afloat.sink ?? 1));
    c.fx.sink(wreck, ev.x, ev.y, c.units.enemyHeading(ev.id), ...(afloat.sink ? [afloat.sink] : []));
    c.fx.bigExplosion(ev.x, ev.y);
    shake(c, 120, ev.cause === 'crushed' ? 1.5 : 2.5);
    return;
  }
  if (ENEMY_ART[ev.enemy].hulk) {
    // A train's vehicle: the fireball; its wreck lies where it left the rails (`TrainView`).
    c.fx.bigExplosion(ev.x, ev.y);
    shake(c, 140, ev.cause === 'crushed' ? 2 : 3);
    return;
  }
  if (!wreck) {
    // Infantry: no wreck, no fireball; a rifleman leaves his body.
    troopDown(c, ENEMY_ART[ev.enemy].fallen, ev.id, ev.x, ev.y);
    return;
  }
  // A boat is on water wherever it dies (under a bridge's deck too): a splash, never a scorch.
  if (c.wet(ev.x, ev.y) || ENEMY_ART[ev.enemy].afloat) c.fx.splash(ev.x, ev.y, 24);
  else c.units.addDecal('scorch', ev.x, ev.y, Math.random() * Math.PI * 2, 1.5);
  c.units.addDecal(wreck, ev.x, ev.y, c.units.enemyHeading(ev.id), 2);
  c.fx.bigExplosion(ev.x, ev.y);
  shake(c, 120, ev.cause === 'crushed' ? 1.5 : 2.5);
};

const smokePuff = (ev: { x: number; y: number }, c: EffectContext): void => c.fx.smokePuff(ev.x, ev.y);
const treadDust = (ev: { x: number; y: number }, c: EffectContext): void => c.fx.treadDust(ev.x, ev.y);

/** What each event type draws. A handler makes its `Math.random` rolls in a fixed number and order. */
export const EFFECTS: { [K in Drawn]: Handler<K> } = {
  fire(ev, c) {
    const role = WEAPONS[ev.weapon].role;
    if (ev.owner === 'player') c.hull.onFire(ev.slot ?? '', ev.weapon);
    const spec = WEAPONS[ev.weapon].projectile;
    const kind = spec.kind;
    const launched = spec.kind === 'shell' && (spec.look === 'rocket' || spec.look === 'ballistic');
    // Lasers, flames, slugs, lightning, and the EMP make no muzzle flash here: their own events draw
    // them, and a slug's flash rides the barrel it left (`RailView`).
    if (kind === 'beam' || kind === 'rail' || kind === 'arc') {
      if (role === 'main') shake(c, kind === 'rail' ? 120 : 50, kind === 'rail' ? 1.5 : 0.5);
      if (kind === 'rail' && ev.slot) c.rails.flash(ev.slot, WEAPONS[ev.weapon]);
      if (kind === 'arc') c.boltSlot = ev.slot ?? null;
    } else if (kind === 'flame' || kind === 'pulse') {
      // Drawn by the flame and emp events.
    } else if (launched) {
      // Rockets and missiles leave the rails in a puff of smoke.
      c.fx.smokePuff(ev.x, ev.y);
      if (spec.kind === 'shell' && spec.look === 'ballistic') shake(c, 150, 1);
    } else if (spec.kind === 'shell' && spec.look === 'bfr') {
      c.fx.bfrLaunch(ev.x, ev.y);
      shake(c, 260, 3);
    } else if (ev.owner === 'player' && role === 'main') {
      const m = (ev.slot && c.hull.muzzle(c.world.behemoth, ev.slot)) || ev;
      c.fx.muzzle(m.x, m.y, m.angle, true);
      shake(c, 80, 1);
    } else if (role === 'missile') {
      c.fx.smokePuff(ev.x, ev.y);
    } else if (ev.weapon === 'rifle') {
      c.fx.riflePop(ev.x, ev.y, ev.angle);
    } else {
      c.fx.muzzle(ev.x, ev.y, ev.angle, false);
    }
  },
  // A gun's point defense fires tracer rounds; a laser's, a beam.
  intercept(ev, c) {
    if (WEAPONS[ev.weapon].category === 'ballistic') c.fx.tracers(ev.x0, ev.y0, ev.x, ev.y, ev.hit);
    else c.pinned.pdLine({ x: ev.x, y: ev.y }, ev.hit, interceptRoot(c, ev), { x: ev.x0, y: ev.y0 });
  },
  // A convoy hauler's ECM broke a missile's lock: a crackle on the missile, a small pulse off the jammer.
  // The Behemoth's own ECM: the same, off its radome as drawn each frame.
  jammed(ev, c) {
    c.fx.jam(ev.x0, ev.y0, ev.x, ev.y, ev.own ? () => c.hull.radomeAt() : undefined);
  },
  beam(ev, c) {
    // Drawn from the barrel as it's drawn each frame, so it pivots with the mount.
    c.lasers.pulse(ev.slot, WEAPONS[ev.weapon], ev);
  },
  plasmaBurn(ev, c) {
    c.fx.plasmaBurn(ev.x, ev.y);
  },
  flame(ev, c) {
    c.fires.jet(ev);
  },
  emp(ev, c) {
    c.fx.empRing(ev.x, ev.y, ev.radius);
    shake(c, 160, 2);
  },
  mineFried(ev, c) {
    // Its fuze burnt out: a crackle, and the dead lid left lying (under the treads' marks).
    c.fx.sparks(ev.x, ev.y);
    c.units.addDecal('mine_dud', ev.x, ev.y, 0, 0.5);
  },
  rail(ev, c) {
    c.rails.wake(WEAPONS[ev.weapon], ev.x0, ev.y0, ev.x1, ev.y1);
    c.fx.railHits(ev.hits, WEAPONS[ev.weapon].size === 'L');
  },
  arc(ev, c) {
    const w = c.world;
    // Its first leg starts at the barrel as drawn each frame.
    const slot = c.boltSlot;
    c.pinned.bolt(ev.points, WEAPONS[ev.weapon].size === 'L', ev.hit, () => (slot ? c.hull.drawnMuzzle(w.behemoth, slot) : null));
  },
  lightning(ev, c) {
    // From the sky: a bolt from the very top of the screen down onto where it struck (slanting
    // a little), then its leaps. View y = -sim x, so the top edge is -scrollY (the scene's `syncCamera`).
    const at = ev.points[0]!;
    const sky = { x: Math.max(at.x, -c.cam.scrollY + 2), y: at.y + (Math.random() - 0.5) * 60 };
    c.pinned.bolt([sky, ...ev.points], true, true);
    // With the light worked, a light where it came down and along its leaps (none at off: nothing is worked).
    c.light?.lights.strike(ev.points);
    if (!ev.hit) c.units.addDecal('scorch', at.x, at.y, Math.random() * Math.PI * 2, 1.5, 0.6);
    shake(c, 140, 1.5);
  },
  explosion(ev, c) {
    // A shell landing in a river splashes; nothing to scorch.
    if (c.wet(ev.x, ev.y)) {
      c.fx.splash(ev.x, ev.y, ev.radius);
      return;
    }
    if (ev.plasma) c.fx.plasmaBurst(ev.x, ev.y, ev.radius);
    // A Scorcher's fuel going up is a fireball in the blue flame's colours (`hot`); every other as it was.
    else if (ev.fire && ev.hot) c.fx.fireball(ev.x, ev.y, ev.radius, true);
    else if (ev.fire) c.fx.fireball(ev.x, ev.y, ev.radius);
    else if (ev.huge) {
      // The BFR coming down: the biggest blast short of the reactor, and below it.
      c.fx.bfrBlast(ev.x, ev.y, ev.radius);
      for (let i = 0; i < 40; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = ev.radius * 0.8 * Math.sqrt(Math.random()) * (i < 12 ? 0.35 : 1);
        c.units.addDecal('scorch', ev.x + Math.cos(a) * d, ev.y + Math.sin(a) * d, Math.random() * Math.PI * 2, 1.5, i < 12 ? 1.8 : 1);
      }
      shake(c, 700, 8);
    } else if (ev.radius >= BIG_BLAST) {
      // A ballistic missile coming down: the biggest blast short of the reactor.
      c.fx.bigExplosion(ev.x, ev.y);
      c.fx.explosion(ev.x, ev.y, ev.radius);
      shake(c, 400, 3);
    } else c.fx.explosion(ev.x, ev.y, ev.radius);
    c.units.addDecal('scorch', ev.x, ev.y, Math.random() * Math.PI * 2, 1.5);
  },
  impact(ev, c) {
    c.fx.impact(ev.x, ev.y);
  },
  groundHit(ev, c) {
    c.fx.groundHit(ev.x, ev.y);
  },
  facingHit(ev, c) {
    c.fx.weakSpot(ev.x, ev.y, ev.facing === 'rear');
  },
  behemothHit(ev, c) {
    // A hit the fitted armor bore (its own kind, on a zone with armor) flashes duller (SPEC §5.7); the sparks are every hit's.
    const dull = armorBore(ev);
    c.hull.onHit(ev.arc, dull);
    c.fx.hullHit(ev.x, ev.y, ev.damage);
    c.hud?.flash(ev.arc, dull);
  },
  componentDamaged(ev, c) {
    c.hud?.flash(ev.component);
  },
  componentDestroyed(ev, c) {
    // Blows up where the part sits (one of the pods, for the treads; on the trailer, for its parts).
    const b = c.world.behemoth;
    const anchors = componentAnchors(b, ev.component);
    const at =
      trailerPartAt(b, ev.component) ??
      hullToSim({ x: b.x, y: b.y, heading: b.heading, turret: 0 }, anchors[Math.floor(Math.random() * anchors.length)]!);
    c.fx.bigExplosion(at.x, at.y);
    shake(c, 200, 4);
  },
  cookOff(ev, c) {
    // At the magazine: vented, a jet out of the deck; otherwise the hull is torn open from inside.
    const b = c.world.behemoth;
    const at = hullToSim({ x: b.x, y: b.y, heading: b.heading, turret: 0 }, componentAnchors(b, 'magazine')[0]!);
    if (ev.vented) {
      c.fx.vent(at.x, at.y);
      shake(c, 300, 5);
    } else {
      // The rounds going up across the hull, one after another (render-only randomness).
      const pose = { x: b.x, y: b.y, heading: b.heading, turret: 0 };
      const { length, width } = b.chassis;
      const pops = Array.from({ length: 10 }, () => hullToSim(pose, { x: (Math.random() - 0.5) * length * 0.8, y: (Math.random() - 0.5) * width * 0.7 }));
      c.fx.cookOff(at.x, at.y, pops);
      shake(c, 900, 10);
    }
    c.hud?.flash('magazine');
  },
  trailerHit(ev, c) {
    c.trailer?.onHit();
    c.fx.hullHit(ev.x, ev.y, ev.damage);
    c.hud?.flash('trailerArmor');
  },
  trailerLost(ev, c) {
    if (ev.how === 'jettisoned') c.trailer?.onJettison(ev.mine);
  },
  trailerBlast(ev, c) {
    const view = c.trailer;
    // The burnt-out bed stays where it went up, in a ring of scorch.
    if (view) c.units.addDecal(view.wreckKey, ev.x, ev.y, view.heading, 2);
    view?.onGone();
    c.fx.bigExplosion(ev.x, ev.y);
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = ev.radius * 0.8 * Math.sqrt(Math.random());
      c.units.addDecal('scorch', ev.x + Math.cos(a) * d, ev.y + Math.sin(a) * d, Math.random() * Math.PI * 2, 1.5);
    }
    shake(c, 500, 6 + ev.radius / 20);
  },
  reloaded(ev, c) {
    c.hud?.flash(ev.slot);
  },
  droneLost(ev, c) {
    c.fx.explosion(ev.x, ev.y, 6);
    c.fx.smokePuff(ev.x, ev.y);
  },
  revived(ev, c) {
    for (let i = 0; i < 12; i++) c.fx.sparks(ev.x + (Math.random() - 0.5) * 50, ev.y + (Math.random() - 0.5) * 40);
    c.cam.flash(200, 120, 255, 230);
    shake(c, 300, 4);
  },
  monolithDestroyed(ev, c) {
    const w = c.world;
    // Its self-destruct: seen at the foot of the frame if the prow is in it, felt if it isn't.
    const B = MONOLITH_BLAST;
    if (c.monolith?.seen) {
      c.fx.monolithBlast(ev.x, w.terrain.height);
      // The ground ahead of it scorched (behind its line is under the wreck).
      for (let i = 0; i < 30; i++) c.units.addDecal('scorch', ev.x + Math.random() * 50, Math.random() * w.terrain.height, Math.random() * Math.PI * 2, 1.5, 1 + Math.random());
      c.cam.flash(B.flash, 255, 255, 255);
      shake(c, B.shakeMs, B.shakePx);
    } else {
      c.cam.flash(B.feltFlash, 255, 190, 120);
      shake(c, B.feltShakeMs, B.feltShakePx);
    }
  },
  reactorCritical(ev, c) {
    shake(c, ev.fuse * 1000, 2);
  },
  // The blast itself; the run's end and the summary's still are the scene's, before this.
  detonation(ev, c) {
    const cam = c.cam;
    c.fx.detonation(ev.x, ev.y, ev.radius);
    // A scorched crater: dense at the center, thinning out toward the blast's edge.
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = ev.radius * 0.85 * Math.sqrt(Math.random()) * (i < 20 ? 0.35 : 1);
      c.units.addDecal('scorch', ev.x + Math.cos(a) * d, ev.y + Math.sin(a) * d, Math.random() * Math.PI * 2, 1.5, i < 20 ? 2 : 1);
    }
    // The white sheet: with the light worked, as strong as `LIGHT.detonation.sheet` (the detonation's light does the work); at off as before.
    if (lightQuality() !== 'off') {
      cam.flashEffect.alpha = LIGHT.detonation.sheet;
      cam.once(Phaser.Cameras.Scene2D.Events.FLASH_COMPLETE, () => (cam.flashEffect.alpha = 1));
    }
    cam.flash(250, 255, 255, 255);
    shake(c, 900, 14);
  },
  // A unit a laser tower's beam killed (SPEC §7.11) goes up as any does; it is only no kill of the player's.
  enemyBurned: unitDown,
  enemyDestroyed: unitDown,
  // A rifleman of a regiment not its last (SPEC §7.12): he falls as any of them does.
  riflemanDown(ev, c) {
    troopDown(c, ENEMY_ART.infantryRegiment.fallen, ev.id, ev.x, ev.y);
  },
  tileChanged(ev, c) {
    const ts = c.world.terrain.tileSize;
    const x = (ev.col + 0.5) * ts;
    const y = (ev.row + 0.5) * ts;
    const down = ev.state === 'destroyed' || ev.state === 'flattened';
    // Bridges have their own effect, once for the whole span (bridgeCollapse).
    if (MATERIALS[ev.mat].bearing?.give === 'span') return;
    const debris = MATERIALS[ev.mat].debris;
    if (debris === 'wood') ev.state === 'destroyed' ? c.fx.forestBurnt(x, y) : c.fx.forestFlattened(x, y);
    else if (debris === 'ice' && ev.state === 'destroyed') c.fx.splash(x, y, 10);
    else if (debris && debris !== 'ice' && down) c.fx.buildingCollapse(x, y);
  },
  bridgeCollapse(ev, c) {
    // A footbridge goes with a splash, not a jolt; a span that fell onto dry or frozen ground, with no splash.
    const slight = MATERIALS[ev.mat].bearing?.quiet;
    c.fx.buildingCollapse(ev.x, ev.y);
    if (!ev.dry) c.fx.splash(ev.x, ev.y, (slight ? 8 : 18) + ev.tiles * 1.5);
    if (!slight) shake(c, 220, 3);
  },
  civilian(ev, c) {
    // A car run down leaves its mark on the road.
    if (ev.what === 'crushed') c.units.addDecal('scorch', ev.x, ev.y, Math.random() * Math.PI * 2, 0.8);
  },
  collision(ev, c) {
    const jolt = OBSTACLE_CLASSES[ev.obstacle].shake;
    c.fx.plow(ev.x, ev.y, ev.obstacle === 'heavy' || ev.obstacle === 'medium' || ev.obstacle === 'rock');
    // The trailer's own contact jolts the trailer, not the plow.
    if (ev.trailer) {
      c.trailer?.onHit();
      c.hud?.flash('trailerArmor');
    } else {
      c.hull.onRam();
    }
    if (jolt > 0) shake(c, 140, 3.5 * jolt);
  },
  scrape(ev, c) {
    c.fx.scrape(ev.x, ev.y);
  },
  immobilized(_ev, c) {
    shake(c, 400, 5);
  },
  mineLaid: smokePuff,
  lidOpen: smokePuff,
  lidDuck: smokePuff,
  salvage(ev, c) {
    c.salvage.add(ev.x, ev.y, ev.amount, ev.source);
  },
  trainStrike(ev, c) {
    c.fx.buildingCollapse(ev.x, ev.y);
    if (ev.blast !== null) {
      // The engine going up against the hull: the biggest fireball a train makes.
      c.fx.bigExplosion(ev.x, ev.y);
      c.fx.fireball(ev.x, ev.y, ev.blast);
      for (let i = 0; i < 8; i++) c.fx.sparks(ev.x + (Math.random() - 0.5) * 50, ev.y + (Math.random() - 0.5) * 50);
      c.units.addDecal('scorch', ev.x, ev.y, Math.random() * Math.PI * 2, 3);
    }
    shake(c, ev.blast !== null ? 520 : 300, ev.blast !== null ? 8 : 5);
  },
  trainPlow(ev, c) {
    // An engine through a wreck on its track: plate and sparks thrown aside.
    c.fx.plow(ev.x, ev.y, true);
    c.fx.buildingCollapse(ev.x, ev.y);
    for (let i = 0; i < 5; i++) c.fx.sparks(ev.x + (Math.random() - 0.5) * 30, ev.y + (Math.random() - 0.5) * 30);
    shake(c, 160, 2.5);
  },
  unmask(ev, c) {
    // The side panels blown off toward the hull, along the car's length.
    for (const along of [-12, 0, 12]) {
      const x = ev.x + Math.cos(ev.heading) * along;
      const y = ev.y + Math.sin(ev.heading) * along + ev.side * 10;
      c.fx.smokePuff(x, y);
      c.fx.sparks(x, y + ev.side * 6);
    }
    c.fx.plow(ev.x, ev.y + ev.side * 14, false);
    shake(c, 120, 2);
  },
  hullBurn(ev, c) {
    // The projector's blue flame, where it plays on the armor.
    c.fx.flame(ev.x, ev.y, true);
    if (Math.random() < 0.3) c.fx.ember(ev.x, ev.y);
  },
  mineFlung(ev, c) {
    c.fx.smokePuff(ev.x0, ev.y0);
  },
  trainScuttle(_ev, c) {
    shake(c, 120, 2.5);
  },
  trainBroken(ev, c) {
    // Blown off the rails: a fireball, the wreck's scar, and what was coupled behind it coming on.
    c.fx.bigExplosion(ev.x, ev.y);
    c.fx.fireball(ev.x, ev.y, 26);
    c.fx.buildingCollapse(ev.x, ev.y);
    c.units.addDecal('scorch', ev.x, ev.y, ev.heading, 2);
    if (ev.behind > 0) {
      shake(c, 260, 4);
    }
  },
  trainDerail(ev, c) {
    if (ev.sunk) c.fx.splash(ev.x, ev.y, 30);
    else {
      // Each one that piles in goes up: fire, flying plate, a scar under it.
      c.fx.bigExplosion(ev.x, ev.y);
      c.fx.fireball(ev.x, ev.y, 30);
      c.fx.buildingCollapse(ev.x, ev.y);
      for (let i = 0; i < 4; i++) c.fx.sparks(ev.x + (Math.random() - 0.5) * 30, ev.y + (Math.random() - 0.5) * 30);
      c.units.addDecal('scorch', ev.x, ev.y, ev.heading, 2.2);
    }
    shake(c, 320, 5);
  },
  oilIgnite(ev, c) {
    c.fx.fireball(ev.x, ev.y, ev.radius + 6);
  },
  shieldBlock(ev, c) {
    c.fx.sparks(ev.x, ev.y);
    c.fx.impact(ev.x, ev.y);
  },
  // The battle's mobile command post pulling out (SPEC §7.9): its treads throw up dust.
  postRunning(ev, c) {
    for (let i = 0; i < 6; i++) c.fx.treadDust(ev.x + (Math.random() - 0.5) * 24, ev.y + (Math.random() - 0.5) * 20);
  },
  chargeBlast(ev, c) {
    // On the deck where it was set; the part's loss, if it goes, is called as any loss is (`componentDestroyed`).
    c.fx.explosion(ev.x, ev.y, CHARGE_BLAST_LOOK);
    c.fx.hullHit(ev.x, ev.y, 30);
    c.hull.onHit('top', false);
    shake(c, 250, 4);
  },
  // A charge laid ahead (SPEC §7.5): a puff where it went down.
  chargeLaid: smokePuff,
  // An EMP killed a charge (SPEC §7.5): its fuze burnt out with a crackle, as a mine's; one on the ground lies dead, one aboard is gone.
  chargeFried(ev, c) {
    c.fx.sparks(ev.x, ev.y);
  },
  sapperClear: treadDust,
  sapperFell: treadDust,
  // Jump troops (SPEC §7.7): the jets kick up dust going up, and the landing throws it.
  jumpTakeOff: treadDust,
  jumpLand: treadDust,
  // An APC (SPEC §7.10): its ramp slams down, and each team out of it kicks up dust.
  apcDrop: treadDust,
  apcUnload: treadDust,
};

/** Draws what one sim event draws: its type's handler, or nothing for a type in `DRAWS_NOTHING`. */
export function drawEvent(ev: SimEvent, c: EffectContext): void {
  (EFFECTS as { [type: string]: ((ev: SimEvent, c: EffectContext) => void) | undefined })[ev.type]?.(ev, c);
}
