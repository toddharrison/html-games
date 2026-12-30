import { describe, expect, it } from 'vitest';
import { CHASSIS } from '../../src/content/chassis';
import { WEAPONS, type BulletSpec, type WeaponId } from '../../src/content/weapons';
import {
  AlarmWatch,
  CueLimiter,
  cuesFor,
  DANGER,
  engineState,
  HEARING,
  levelFactor,
  LEVEL_SPREAD,
  MIN_GAP,
  MONOLITH_SOUND,
  MonolithWatch,
  monolithSound,
  PITCH_SPREAD,
  pitchFactor,
  place,
  reactorState,
  trainSound,
  TUNNEL_SOUND,
  VITAL,
  WAVE_HORN_GAP,
  WaveHorn,
  WEAPON_SOUNDS,
  WHISTLE_RUN,
  WHISTLE_SIGNALS,
  WhistleClock,
  type Cue,
  type CueContext,
} from '../../src/audio/cues';
import { duckFor } from '../../src/audio/music/duck';
import { regimentFire } from '../../src/audio/music/render';
import { plainTrain, type TrainCarId } from '../../src/content/trainCars';
import { STEREO } from '../../src/content/tuning';
import { createBehemoth, damageComponent, IDLE_COMMAND } from '../../src/sim/behemoth';
import { destroyEnemy } from '../../src/sim/enemies';
import type { SimEvent } from '../../src/sim/events';
import { destroyMonolith } from '../../src/sim/monolith';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from '../sim/hush';

const c = CHASSIS.class2;
const make = () =>
  createBehemoth(c, Object.fromEntries(Object.entries(c.loadout).map(([slot, id]) => [slot, WEAPONS[id]])), 100, 50);

function context(opts: { wet?: boolean } = {}): CueContext {
  return { tileSize: 8, wet: () => opts.wet ?? false };
}

const sounds = (ev: SimEvent, ctx = context()) => cuesFor(ev, ctx).map((q) => q.sound);

describe('cuesFor', () => {
  it('gives every weapon a report at the muzzle', () => {
    for (const id of Object.keys(WEAPONS) as WeaponId[]) {
      const cues = cuesFor({ type: 'fire', owner: 'player', weapon: id, x: 5, y: 6, angle: 0 }, context());
      expect(cues[0]).toMatchObject({ sound: WEAPON_SOUNDS[id].sound, x: 5, y: 6 });
    }
  });

  it('sounds a lock warning in the cab for enemy missiles only', () => {
    expect(sounds({ type: 'fire', owner: 'enemy', weapon: 'launcherMissiles', x: 0, y: 0, angle: 0 })).toEqual(['missile', 'missileWarning']);
    expect(sounds({ type: 'fire', owner: 'player', weapon: 'missileRack', x: 0, y: 0, angle: 0 })).toEqual(['missile']);
    expect(sounds({ type: 'fire', owner: 'enemy', weapon: 'lightTankGun', x: 0, y: 0, angle: 0 })).toEqual(['cannon']);
  });

  it('adds an airburst when point defense kills a round', () => {
    const ev = { type: 'intercept', weapon: 'pdGuns', x0: 0, y0: 0, x: 30, y: 0 } as const;
    expect(sounds({ ...ev, hit: false })).toEqual(['machineGun']);
    expect(cuesFor({ ...ev, hit: true }, context())[1]).toMatchObject({ sound: 'airburst', x: 30 });
  });

  it('splashes in water, sizes blasts by radius, and clamps them', () => {
    expect(sounds({ type: 'explosion', x: 0, y: 0, radius: 18 }, context({ wet: true }))).toEqual(['splash']);
    expect(sounds({ type: 'explosion', x: 0, y: 0, radius: 14, plasma: true })).toEqual(['plasmaSplash']);
    const small = cuesFor({ type: 'explosion', x: 0, y: 0, radius: 10 }, context())[0]!;
    const big = cuesFor({ type: 'explosion', x: 0, y: 0, radius: 34 }, context())[0]!;
    expect(big.size).toBeGreaterThan(small.size);
    expect(cuesFor({ type: 'explosion', x: 0, y: 0, radius: 0 }, context())[0]!.size).toBeGreaterThan(0);
    expect(cuesFor({ type: 'explosion', x: 0, y: 0, radius: 900 }, context())[0]!.size).toBeLessThanOrEqual(1.5);
  });

  it("plays the BFR's launch from its ignition, and its own roll on top of its blast", () => {
    const lit = cuesFor({ type: 'ignition', weapon: 'bfr', slot: 'bay0', x: 3, y: 4, time: 0 }, context());
    expect(lit).toEqual([{ sound: 'bfrLaunch', size: 1, x: 3, y: 4 }]);
    const blast = cuesFor({ type: 'explosion', x: 5, y: 6, radius: 90, huge: true }, context());
    expect(blast.map((c) => c.sound)).toEqual(['explosion', 'bfrBlast']);
    expect(blast[0]!.size).toBe(1.5);
    expect(blast[1]).toMatchObject({ x: 5, y: 6 });
    // An ordinary blast as big has no roll of its own.
    expect(sounds({ type: 'explosion', x: 0, y: 0, radius: 90 })).toEqual(['explosion']);
  });

  it('rings thin armor on flank and rear hits, louder from behind', () => {
    const flank = cuesFor({ type: 'facingHit', facing: 'flank', x: 3, y: 4 }, context())[0]!;
    const rear = cuesFor({ type: 'facingHit', facing: 'rear', x: 3, y: 4 }, context())[0]!;
    expect(flank).toMatchObject({ sound: 'pierce', x: 3, y: 4 });
    expect(rear.size).toBeGreaterThan(flank.size);
  });

  it('a bullet glances off front armor, and leaves flank and rear hits to the pierce', () => {
    expect(sounds({ type: 'impact', x: 0, y: 0 })).toEqual(['impact']);
    expect(sounds({ type: 'impact', x: 0, y: 0, armor: 'front' })).toEqual(['ricochet']);
    expect(sounds({ type: 'impact', x: 0, y: 0, armor: 'flank' })).toEqual([]);
    expect(sounds({ type: 'impact', x: 0, y: 0, armor: 'rear' })).toEqual([]);
  });

  it('makes no fireball for infantry, and crunches crushed vehicles', () => {
    expect(sounds({ type: 'enemyDestroyed', id: 1, enemy: 'infantry', x: 0, y: 0, cause: 'shot' })).toEqual([]);
    expect(sounds({ type: 'enemyDestroyed', id: 1, enemy: 'lightTank', x: 0, y: 0, cause: 'shot' })).toEqual(['vehicleKill']);
    expect(sounds({ type: 'enemyDestroyed', id: 1, enemy: 'lightTank', x: 0, y: 0, cause: 'crushed' })).toEqual(['crush', 'vehicleKill']);
  });

  it('hears trees, buildings, and rock giving way at the tile center', () => {
    const ev = { type: 'tileChanged', col: 2, row: 3, state: 'flattened', mat: 'building' } as const;
    expect(cuesFor({ ...ev, mat: 'forest' }, context())[0]).toMatchObject({ sound: 'wood', x: 20, y: 28 });
    expect(sounds(ev)).toEqual(['collapse']);
    expect(sounds({ ...ev, state: 'damaged' })).toEqual([]);
    expect(sounds({ ...ev, mat: 'ground' })).toEqual([]);
    // A bridge giving way under the hull: masonry or girders, then the splash.
    expect(sounds({ type: 'bridgeCollapse', x: 0, y: 0, tiles: 9, mat: 'bridge' })).toEqual(['collapse', 'splash']);
    // Onto dry or frozen ground: the same collapse, no splash.
    expect(sounds({ type: 'bridgeCollapse', x: 0, y: 0, tiles: 9, mat: 'bridge', dry: true })).toEqual(['collapse']);
    expect(cuesFor({ type: 'bridgeCollapse', x: 0, y: 0, tiles: 9, mat: 'bridge', dry: true }, context())[0]).toEqual(cuesFor({ type: 'bridgeCollapse', x: 0, y: 0, tiles: 9, mat: 'bridge' }, context())[0]);
  });

  it('plays harder rams louder and ignores trivial ones', () => {
    const size = (obstacle: 'light' | 'heavy' | 'trivial') => cuesFor({ type: 'collision', obstacle, x: 0, y: 0 }, context())[0]?.size ?? 0;
    expect(size('heavy')).toBeGreaterThan(size('light'));
    expect(size('trivial')).toBe(0);
  });

  it('keeps on-board sounds unplaced', () => {
    for (const ev of [{ type: 'componentDestroyed', component: 'reactor' }, { type: 'reloaded', slot: 'x' }, { type: 'wave', wave: 2, units: 5 }, { type: 'alert', wave: 1 }] as SimEvent[]) {
      const cue = cuesFor(ev, context())[0]!;
      expect(cue.x).toBeUndefined();
    }
  });

  it('calls sappers on the radio as they board and lay, sounds the alarm on a set charge, and blasts the hull', () => {
    const at = { x: 5, y: 6 };
    // Grapples on the side as a team starts up it.
    expect(cuesFor({ type: 'sapperClimb', id: 1, ...at }, context())).toEqual([{ sound: 'clank', size: 0.4, ...at }]);
    // Boots on the deck, in the cab, and the call on the radio.
    const boarded = cuesFor({ type: 'boarded', id: 1, component: 'turret', ...at }, context());
    expect(boarded.map((q) => q.sound)).toEqual(['radio', 'clank']);
    expect(boarded.every((q) => q.x === undefined)).toBe(true);
    expect(sounds({ type: 'chargeSet', id: 1, component: 'turret', ...at, fuse: 4 })).toEqual(['alarm']);
    expect(cuesFor({ type: 'chargeSet', id: 1, component: 'turret', ...at, fuse: 4 }, context())[0]!.x).toBeUndefined();
    // The blast on the hull, where it sits; the part's loss sounds as any loss does (componentDestroyed).
    const blast = cuesFor({ type: 'chargeBlast', component: 'turret', ...at, destroyed: true }, context());
    expect(blast.map((q) => q.sound)).toEqual(['explosion', 'hullHit']);
    expect(blast.every((q) => q.x === at.x && q.y === at.y)).toBe(true);
    // Only the battle's first charge laid ahead is called (SPEC §7.5); a later one is quiet.
    expect(sounds({ type: 'chargeLaid', id: 1, charge: 2, ...at, first: true })).toEqual(['radio']);
    expect(sounds({ type: 'chargeLaid', id: 1, charge: 3, ...at })).toEqual([]);
    // A laid charge going off is its blast's own explosion; jumping clear, falling off, and a dead charge are quiet.
    for (const ev of [
      { type: 'chargeFired', charge: 2, ...at, radius: 24, by: 'hand' },
      { type: 'sapperClear', id: 1, ...at },
      { type: 'sapperFell', id: 1, ...at },
      { type: 'chargeDead', charge: 2, ...at },
    ] as SimEvent[])
      expect(sounds(ev)).toEqual([]);
    // The calls are heard whatever else is sounding.
    for (const s of ['radio', 'alarm'] as const) expect(VITAL.has(s)).toBe(true);
  });

  it("sounds a jump trooper's jets as it takes off and its armor as it lands, where it is", () => {
    const at = { x: 5, y: 6 };
    expect(cuesFor({ type: 'jumpTakeOff', id: 1, ...at, toX: 120, toY: 6, time: 1.2 }, context())).toEqual([{ sound: 'missile', size: 0.2, ...at }]);
    expect(cuesFor({ type: 'jumpLand', id: 1, ...at }, context())).toEqual([{ sound: 'clank', size: 0.5, ...at }]);
    // Neither is the cab's missile warning: that is for missiles fired at the hull.
    expect(sounds({ type: 'jumpTakeOff', id: 1, ...at, toX: 120, toY: 6, time: 1.2 })).not.toContain('missileWarning');
    // Point defense's shot at a soldier in the air sounds as its shot at a round does.
    const pd = { type: 'intercept', weapon: 'pdLaser', x0: 0, y0: 0, x: 40, y: 10, hit: true } as const;
    expect(sounds({ ...pd, unit: 7 })).toEqual(sounds(pd));
  });

  it("calls a battle's first radar track on the radio, in the cab; a radar's later tracks are quiet", () => {
    const at = { x: 5, y: 6 };
    const first = cuesFor({ type: 'radarTrack', id: 1, ...at, first: true }, context());
    expect(first).toEqual([{ sound: 'radio', size: 1 }]);
    expect(sounds({ type: 'radarTrack', id: 1, ...at })).toEqual([]);
    expect(VITAL.has('radio')).toBe(true);
  });

  it("calls a battle's first scrambler lock on the radio, in the cab; its later locks are quiet; the switch and the return each a warble in the cab, never lost under other sounds", () => {
    const at = { x: 5, y: 6 };
    expect(cuesFor({ type: 'scramblerLocking', id: 1, ...at, first: true }, context())).toEqual([{ sound: 'radio', size: 1 }]);
    expect(sounds({ type: 'scramblerLocking', id: 2, ...at })).toEqual([]);
    expect(cuesFor({ type: 'scramblerSwitch', id: 1, ...at }, context())).toEqual([{ sound: 'scramble', size: 1 }]);
    expect(cuesFor({ type: 'scramblerRelease' }, context())).toEqual([{ sound: 'unscramble', size: 1 }]);
    for (const s of ['scramble', 'unscramble'] as const) {
      expect(VITAL.has(s), s).toBe(true);
      // A cab warning: always the same pitch and level, so it is known at once.
      expect(PITCH_SPREAD[s]).toBe(0);
      expect(levelFactor(s, 0.9)).toBe(1);
      // Never held back by its own gap: the controls can't switch twice within a warning (1.5 s).
      expect(MIN_GAP[s]).toBeLessThan(1.5);
    }
  });

  it("calls a command jeep's death on the radio, in the cab; its wreck goes up as any light vehicle's", () => {
    const at = { x: 500, y: 100 };
    expect(cuesFor({ type: 'commandLost', id: 1, ...at }, context())).toEqual([{ sound: 'radio', size: 1 }]);
    expect(sounds({ type: 'enemyDestroyed', id: 1, enemy: 'commandJeep', ...at, cause: 'shot' })).toEqual(['vehicleKill']);
  });

  it("calls a battle's mobile command post pulling out on the radio, its treads clanking where it stood; a bare one only clanks", () => {
    const at = { x: 5, y: 6 };
    expect(cuesFor({ type: 'postRunning', id: 1, ...at, objective: true }, context())).toEqual([{ sound: 'radio', size: 1 }, { sound: 'clank', size: 0.8, ...at }]);
    expect(sounds({ type: 'postRunning', id: 1, ...at, objective: false })).toEqual(['clank']);
  });

  it("whines in the cab as a laser tower's targeting laser is laid, never lost under other sounds; its beam heard where it strikes; a unit it kills goes up as any does", () => {
    const lane = { id: 3, x0: 900, y0: 40, sx: 100, sy: 60, x1: -200, y1: 70 };
    expect(cuesFor({ type: 'laserLane', ...lane, time: 2 }, context())).toEqual([{ sound: 'laserLock', size: 2 }]);
    expect(VITAL.has('laserLock')).toBe(true);
    expect(cuesFor({ type: 'laserBeam', ...lane, time: 1 }, context())).toEqual([{ sound: 'laserBeam', size: 1, x: 100, y: 60 }]);
    const kill = { id: 4, enemy: 'heavyTank' as const, x: 10, y: 20 };
    expect(cuesFor({ type: 'enemyBurned', ...kill, cause: 'laser' }, context())).toEqual(cuesFor({ type: 'enemyDestroyed', ...kill, cause: 'shot' }, context()));
  });

  it("gives an infantry regiment's rifle a report of its own, and its rounds on the hull a patter of their own", () => {
    expect(cuesFor({ type: 'fire', owner: 'enemy', weapon: 'rifle', x: 5, y: 6, angle: 0 }, context())).toEqual([{ sound: 'rifle', size: WEAPON_SOUNDS.rifle.size, x: 5, y: 6 }]);
    // A rifle round's 0.35 on the hull is a small round's tick, not the frame ringing; anything heavier rings it as before.
    expect(cuesFor({ type: 'behemothHit', arc: 'left', damage: (WEAPONS.rifle.projectile as BulletSpec).damage, x: 3, y: 4 }, context())).toEqual([{ sound: 'rifleHit', size: 1, x: 3, y: 4 }]);
    expect(cuesFor({ type: 'behemothHit', arc: 'left', damage: 0.8, x: 3, y: 4 }, context())).toEqual([{ sound: 'hullHit', size: 0.15, x: 3, y: 4 }]);
    expect(cuesFor({ type: 'behemothHit', arc: 'left', damage: 20, x: 3, y: 4 }, context())).toEqual([{ sound: 'hullHit', size: 1, x: 3, y: 4 }]);
    // A rifleman's fall makes no sound of its own (the round that killed him made its noise), nor does the last one's.
    expect(sounds({ type: 'riflemanDown', id: 2, x: 0, y: 0, cause: 'shot' })).toEqual([]);
    expect(sounds({ type: 'enemyDestroyed', id: 1, enemy: 'infantryRegiment', x: 0, y: 0, cause: 'shot' })).toEqual([]);
  });

  it("leaves the hull's own guns' reports as they were", () => {
    expect(WEAPON_SOUNDS.apGuns).toEqual({ sound: 'machineGun', size: 0.3 });
    expect(WEAPON_SOUNDS.pdGuns).toEqual({ sound: 'machineGun', size: 0.25 });
    expect(WEAPON_SOUNDS.rotaryGun).toEqual({ sound: 'rotary', size: 0.5 });
    expect([MIN_GAP.machineGun, MIN_GAP.rotary, PITCH_SPREAD.machineGun, PITCH_SPREAD.rotary]).toEqual([0.03, 0.03, 0.7, 0.6]);
  });

  it("calls an endless run's supply line on the radio, the racks clanking as they fill, in the cab", () => {
    const cues = cuesFor({ type: 'supplyLine', line: 4, x: 20070, rearmed: 3, repaired: 7, threat: 7.95, doctrine: 'armoredFist' }, context());
    expect(cues.map((q) => q.sound)).toEqual(['radio', 'clank']);
    expect(cues.every((q) => q.x === undefined)).toBe(true);
  });
});

describe('place', () => {
  const listener = { x: 100, y: 50 };

  it('plays on-board and close sounds at full volume, centered', () => {
    expect(place(listener, {})).toEqual({ gain: 1, pan: 0, distance: 0 });
    expect(place(listener, { x: 100 + HEARING.near - 1, y: 50 }).gain).toBe(1);
  });

  it('falls off with distance', () => {
    const near = place(listener, { x: 200, y: 50 }).gain;
    const far = place(listener, { x: 600, y: 50 }).gain;
    expect(near).toBeLessThan(1);
    expect(far).toBeLessThan(near);
  });

  it('pans by screen side: sim +y is screen right', () => {
    expect(place(listener, { x: 100, y: 150 }).pan).toBeGreaterThan(0);
    expect(place(listener, { x: 100, y: -50 }).pan).toBeLessThan(0);
    expect(Math.abs(place(listener, { x: 100, y: 5000 }).pan)).toBe(STEREO.pan);
    // Straight ahead (up the screen) is centered.
    expect(place(listener, { x: 400, y: 50 }).pan).toBe(0);
  });

  it('pans by the side of the screen when it knows its middle, and by the side of the Behemoth when told to', () => {
    const onLeft = { x: 100, y: 50, center: 150 };
    // Its own gun, left of the screen's middle: from the left.
    expect(place(onLeft, { x: 110, y: 50 }).pan).toBeLessThan(0);
    expect(place(onLeft, { x: 300, y: 150 }).pan).toBe(0);
    // Loudness is still by distance from the Behemoth.
    expect(place(onLeft, { x: 110, y: 50 }).gain).toBe(1);
    const was = STEREO.screen;
    STEREO.screen = 0;
    expect(place(onLeft, { x: 110, y: 50 }).pan).toBe(0);
    expect(place(onLeft, { x: 300, y: 150 }).pan).toBeGreaterThan(0);
    STEREO.screen = was;
  });

  it('puts everything in the middle with the pan turned off', () => {
    const was = STEREO.pan;
    STEREO.pan = 0;
    expect(place(listener, { x: 100, y: 5000 }).pan).toBe(0);
    STEREO.pan = was;
  });
});

describe('pitch and level variation', () => {
  it('shifts each play up or down within the spread, centered on the recipe pitch', () => {
    const semis = (f: number) => 12 * Math.log2(f);
    expect(pitchFactor('hullHit', 0.5)).toBe(1);
    expect(semis(pitchFactor('hullHit', 0))).toBeCloseTo(-PITCH_SPREAD.hullHit);
    expect(semis(pitchFactor('hullHit', 0.999999))).toBeCloseTo(PITCH_SPREAD.hullHit);
    expect(pitchFactor('cannon', 0.9)).toBeGreaterThan(1);
    expect(pitchFactor('cannon', 0.1)).toBeLessThan(1);
  });

  it('keeps cab alarms fixed so they stay recognizable', () => {
    for (const r of [0, 0.3, 0.99]) {
      expect(pitchFactor('alarm', r)).toBe(1);
      expect(levelFactor('alarm', r)).toBe(1);
      expect(pitchFactor('missileWarning', r)).toBe(1);
    }
  });

  it('varies weapon levels a little', () => {
    expect(levelFactor('cannon', 0)).toBeCloseTo(1 - LEVEL_SPREAD);
    expect(levelFactor('cannon', 0.5)).toBe(1);
  });
});

describe('CueLimiter', () => {
  const item = (sound: Cue['sound'], gain = 1, size = 1) => ({ cue: { sound, size } as Cue, at: { gain, pan: 0, distance: 0 } });

  it('drops a repeat within the gap, keeping the loudest', () => {
    const lim = new CueLimiter();
    const out = lim.filter([item('cannon', 0.3), item('cannon', 0.9)], 0);
    expect(out).toHaveLength(1);
    expect(out[0]!.at.gain).toBe(0.9);
    expect(lim.filter([item('cannon')], MIN_GAP.cannon / 2)).toHaveLength(0);
    expect(lim.filter([item('cannon')], MIN_GAP.cannon * 1.5)).toHaveLength(1);
  });

  it('lets holds through and drops what is too quiet to hear', () => {
    const lim = new CueLimiter();
    expect(lim.filter([item('beam'), item('beam')], 0)).toHaveLength(2);
    expect(lim.filter([item('impact', 0.01, 0.4)], 0)).toHaveLength(0);
  });

  describe("a full infantry regiment's rifles (SPEC §7.12)", () => {
    const FRAME = 1 / 60;
    const SECONDS = 6;
    const listener = { x: 0, y: 0 };

    /** A full regiment's fire as the sim has it (`regimentFire`: 7.7 rounds a second, 9.7 commanded), as the events it makes: each round fired, and on the hull. */
    const regiment = (commanded: boolean) =>
      regimentFire(SECONDS, commanded).map(({ t, sound, x, y }) => ({
        t,
        ev: (sound === 'rifle' ? { type: 'fire', owner: 'enemy', weapon: 'rifle', x, y, angle: 0 } : { type: 'behemothHit', arc: 'left', damage: (WEAPONS.rifle.projectile as BulletSpec).damage, x, y }) as SimEvent,
      }));

    /** What passes the limiter frame by frame, as `BattleAudio.sound` plays it, with the AP guns' bursts and an alarm beside it. */
    function play(fire: { t: number; ev: SimEvent }[]) {
      const lim = new CueLimiter();
      const ap: SimEvent = { type: 'fire', owner: 'player', weapon: 'apGuns', x: 9, y: 6, angle: 0 };
      const heard: { t: number; sound: string }[] = [];
      let next = 0;
      for (let f = 0; f * FRAME < SECONDS; f++) {
        const t = f * FRAME;
        const events: SimEvent[] = [];
        for (; next < fire.length && fire[next]!.t < t + FRAME; next++) events.push(fire[next]!.ev);
        // The AP guns firing every 0.08 s (five frames), and an alarm every 1.5 s.
        if (f % 5 === 0) events.push(ap);
        if (f % 90 === 45) events.push({ type: 'componentDestroyed', component: 'treads' });
        const cues = events.flatMap((ev) => cuesFor(ev, context()));
        for (const { cue } of lim.filter(cues.map((cue) => ({ cue, at: place(listener, cue) })), t)) heard.push({ t, sound: cue.sound });
      }
      const count = (sound: string) => heard.filter((h) => h.sound === sound).length;
      const rounds = fire.filter((f) => f.ev.type === 'fire').length;
      return { rounds: rounds / SECONDS, rifles: count('rifle') / SECONDS, hits: count('rifleHit') / SECONDS, ap: count('machineGun'), blown: count('componentBlown'), heard };
    }

    it('passes as a bounded number of cracks a second however fast it fires, never crowding out the AP guns or a vital sound', () => {
      const bound = 1 / MIN_GAP.rifle;
      expect(bound).toBeLessThanOrEqual(8.5);
      for (const commanded of [false, true]) {
        const r = play(regiment(commanded));
        // The line fires about as the sim measures it.
        expect(r.rounds).toBeGreaterThan(commanded ? 8.5 : 6.8);
        expect(r.rounds).toBeLessThan(commanded ? 10.8 : 8.6);
        // Fewer cracks than rounds, still enough to read as many rifles, never past the bound in any second.
        expect(r.rifles).toBeLessThan(r.rounds * 0.6);
        expect(r.rifles).toBeGreaterThan(3);
        // Their rounds on the hull: a patter, thinned by its own gap, never the frame's ring.
        expect(r.hits).toBeGreaterThan(3);
        expect(r.hits).toBeLessThanOrEqual(1 / MIN_GAP.rifleHit);
        expect(r.heard.some((h) => h.sound === 'hullHit')).toBe(false);
        for (let s = 0; s < SECONDS; s++) expect(r.heard.filter((h) => h.sound === 'rifle' && h.t >= s && h.t < s + 1).length).toBeLessThanOrEqual(bound);
        // Every AP round the guns fire is heard, as with no rifles about; so is every component lost.
        expect(r.ap).toBe(play([]).ap);
        expect(r.blown).toBe(4);
        expect(VITAL.has('componentBlown')).toBe(true);
      }
    });

    it('sixteen rifles in one frame are one crack', () => {
      const volley = regiment(false).filter(({ ev }) => ev.type === 'fire').slice(0, 16).map(({ ev }) => ({ t: 0, ev }));
      const first = play(volley).heard.filter((h) => h.t === 0);
      expect(first.filter((h) => h.sound === 'rifle')).toHaveLength(1);
      expect(first.filter((h) => h.sound === 'machineGun')).toHaveLength(1);
    });
  });
});

describe('AlarmWatch', () => {
  it('sounds once when a component goes critical', () => {
    const b = make();
    const watch = new AlarmWatch();
    const hit = (frac: number) => {
      damageComponent(b, 'treads', b.treads.max * frac, [], 'none');
      return watch.check(b, 'treads');
    };
    expect(hit(0.5)).toBeNull();
    expect(hit(0.4)).toMatchObject({ sound: 'alarm' });
    expect(hit(0.02)).toBeNull();
  });

  it('uses the urgent alarm for the reactor and ignores unknown parts', () => {
    const b = make();
    const watch = new AlarmWatch();
    damageComponent(b, 'reactor', b.reactor.max * 0.9, [], 'none');
    expect(watch.check(b, 'reactor')?.size).toBe(1);
    expect(watch.check(b, 'front')).toBeNull();
  });
});

describe('engineState and reactorState', () => {
  /** A battle with `b` as its hull. */
  const holding = (b = make()) => {
    const w = createWorld({ seed: 3, frameWidth: 324, fieldRows: 21 });
    w.behemoth = b;
    return w;
  };
  const throttle = (t: -1 | 0 | 1) => ({ ...IDLE_COMMAND, throttle: t });

  it('works harder on the throttle and stops when Immobilized', () => {
    const b = make();
    const w = holding(b);
    const surge = engineState(w, throttle(1));
    const brake = engineState(w, throttle(-1));
    expect(surge.load).toBeGreaterThan(brake.load);
    expect(surge.speed).toBeCloseTo(b.vx / c.speed.top);
    b.immobilized = true;
    expect(engineState(w, throttle(1))).toMatchObject({ running: false, load: 0 });
  });

  it("follows what the hull was told: while a scrambler holds the controls, the surge key's load is the brake's, and the brake's the surge's", () => {
    const w = holding();
    const [surge, brake, idle] = [engineState(w, throttle(1)), engineState(w, throttle(-1)), engineState(w, throttle(0))];
    w.switched = true;
    expect(engineState(w, throttle(1))).toEqual(brake);
    expect(engineState(w, throttle(-1))).toEqual(surge);
    expect(engineState(w, throttle(0))).toEqual(idle);
    w.switched = false;
    expect(engineState(w, throttle(1))).toEqual(surge);
  });

  it('rises toward meltdown as the fuse burns down', () => {
    const b = make();
    expect(reactorState(b, null).meltdown).toBe(0);
    b.reactorFuse = 4;
    const early = reactorState(b, 5).meltdown;
    b.reactorFuse = 1;
    expect(reactorState(b, 5).meltdown).toBeGreaterThan(early);
    b.power.stored = 0;
    expect(reactorState(b, 5).charge).toBe(0);
  });
});

describe('an armored train (SPEC §7.3)', () => {
  const battle = (train: TrainCarId[] = plainTrain('normal')) => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21, objective: { mode: 'intercept', strength: 'normal', train } });
    w.encounter.posts = [];
    w.encounter.alert.next = 1e9;
    w.enemies = w.enemies.filter((e) => e.train);
    w.behemoth.invulnerable = true;
    w.train!.raid = null;
    return w;
  };
  const run = (w: ReturnType<typeof battle>, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      w.behemoth.y = w.terrain.laneY(w.behemoth.x);
      stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
      w.events.length = 0;
    }
  };
  const ears = (w: ReturnType<typeof battle>) => ({ x: w.behemoth.x, y: w.behemoth.y });

  it('is silent at a stand, and rolls and works once it is under way', () => {
    expect(trainSound(createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 }), { x: 0, y: 0 })).toBeNull();
    const w = battle();
    const still = trainSound(w, ears(w))!;
    expect(still.roll).toBe(0);
    expect(still.work).toBe(0);
    run(w, 10);
    const moving = trainSound(w, ears(w))!;
    expect(moving.roll).toBeGreaterThan(0.5);
    expect(moving.rolling.gain).toBeGreaterThan(0);
    expect(moving.work).toBeGreaterThan(0.5);
    // The whistle's engine is the one at the front.
    expect(moving.lead!.x).toBeCloseTo(w.train!.vehicles[0]!.x);
  });

  it('loses its engines\' beat once none is pulling, and its wheels once it stands', () => {
    const w = battle();
    run(w, 10);
    // The lead engine destroyed: everything behind it piles in or is abandoned.
    destroyEnemy(w, w.enemies.find((e) => e.id === w.train!.vehicles[0]!.enemyId)!, 'shot');
    expect(trainSound(w, ears(w))!.work).toBe(0);
    expect(trainSound(w, ears(w))!.lead).toBeNull();
    run(w, 6);
    expect(trainSound(w, ears(w))!.roll).toBe(0);
  });

  it('whistles as it pulls out, shrieks off the rails, and squeals to a stand', () => {
    const sounds = (ev: SimEvent) => cuesFor(ev, context()).map((cue) => cue.sound);
    expect(sounds({ type: 'trainStart', x: 500, y: 40, engines: 4, gun: true })).toEqual(['radio', 'trainWhistle']);
    expect(sounds({ type: 'trainBroken', x: 500, y: 40, heading: 0, behind: 5 })).toEqual(['derail']);
    expect(sounds({ type: 'trainDerail', x: 500, y: 40, heading: 0, first: false, sunk: true })).toEqual(['derail', 'splash']);
    expect(sounds({ type: 'trainStopped', x: 500, y: 40, derailed: false })).toContain('trainBrakes');
    expect(sounds({ type: 'trainStopped', x: 500, y: 40, derailed: true })).not.toContain('trainBrakes');
  });

  it('says different things with its whistle: pulling out, and into a tunnel', () => {
    const whistle = (ev: SimEvent) => cuesFor(ev, context()).find((cue) => cue.sound === 'trainWhistle' || cue.sound === 'raidWhistle')!;
    expect(whistle({ type: 'trainStart', x: 500, y: 40, engines: 4, gun: true }).signal).toBe('depart');
    expect(whistle({ type: 'trainTunnel', x: 500, y: 40, raid: false })).toMatchObject({ sound: 'trainWhistle', signal: 'long' });
    // Every signal is a run of blasts.
    for (const blasts of Object.values(WHISTLE_SIGNALS)) {
      expect(blasts.length).toBeGreaterThan(0);
      for (const seconds of blasts) expect(seconds).toBeGreaterThan(0);
    }
  });

  it('gives an attack train a whistle of its own', () => {
    const sounds = (ev: SimEvent) => cuesFor(ev, context()).map((cue) => cue.sound);
    expect(sounds({ type: 'trainRaid', x: 500, y: 40, track: 1, cars: 4 })).toEqual(['radio', 'raidWhistle']);
    expect(sounds({ type: 'trainTunnel', x: 500, y: 40, raid: true })).toEqual(['raidWhistle']);
    expect(sounds({ type: 'trainStrike', x: 500, y: 40, raid: true, blast: null })).toEqual(['ram', 'couplings']);
  });

  it('shrieks the danger signal as an engine bears down on a hull standing in its track', () => {
    const w = battle(['engine', 'boxcar', 'boxcar']);
    run(w, 10);
    const front = w.train!.vehicles[0]!;
    const b = w.behemoth;
    // In the lane, clear of the line: no danger.
    expect(trainSound(w, ears(w))!.danger).toBeNull();
    // Standing on the rails a little ahead of its nose, slower than it.
    b.x = front.x + front.car.length / 2 + b.chassis.length / 2 + 60;
    b.y = w.terrain.trackY(b.x, 0);
    b.vx = 0;
    expect(trainSound(w, ears(w))!.danger).toMatchObject({ raid: false });
    expect(trainSound(w, ears(w))!.danger!.x).toBeCloseTo(front.x);
    // Far up the line it hasn't seen the hull yet; behind it there's nothing to warn of.
    b.x = front.x + DANGER.ahead + 200;
    b.y = w.terrain.trackY(b.x, 0);
    expect(trainSound(w, ears(w))!.danger).toBeNull();
    b.x = front.x - 100;
    b.y = w.terrain.trackY(b.x, 0);
    expect(trainSound(w, ears(w))!.danger).toBeNull();
  });

  it('roars with an engine\'s flamethrowers, sears the hull, and bangs an ambush car\'s sides off', () => {
    const sounds = (ev: SimEvent) => cuesFor(ev, context()).map((cue) => cue.sound);
    expect(sounds({ type: 'fire', owner: 'enemy', weapon: 'trainFlamer', x: 500, y: 40, angle: 0, slot: 'enemy1.0' })).toEqual(['flame']);
    expect(sounds({ type: 'hullBurn', x: 10, y: 10 })).toEqual(['burn']);
    expect(sounds({ type: 'unmask', id: 1, x: 500, y: 40, heading: 0, side: 1 })).toEqual(['explosion', 'clank']);
    expect(sounds({ type: 'trainPlow', x: 500, y: 40, heading: 0, raid: true })).toEqual(['derail']);
  });

  it('runs its slack in when it is struck or left standing, and an engine destroyed blows off its steam', () => {
    const sounds = (ev: SimEvent) => cuesFor(ev, context()).map((cue) => cue.sound);
    expect(sounds({ type: 'trainStrike', x: 500, y: 40, raid: false, blast: 90 })).toContain('couplings');
    const few = cuesFor({ type: 'trainAbandoned', x: 500, y: 40, cars: 2 }, context()).find((cue) => cue.sound === 'couplings')!;
    const many = cuesFor({ type: 'trainAbandoned', x: 500, y: 40, cars: 12 }, context()).find((cue) => cue.sound === 'couplings')!;
    expect(many.size).toBeGreaterThan(few.size);
    expect(sounds({ type: 'enemyDestroyed', id: 1, enemy: 'trainEngine', x: 500, y: 40, cause: 'shot' })).toContain('steam');
    expect(sounds({ type: 'enemyDestroyed', id: 1, enemy: 'lightTank', x: 500, y: 40, cause: 'shot' })).not.toContain('steam');
  });

  it('is a dull rumble in a tunnel, where its whistle is not heard', () => {
    const w = battle(['engine', 'boxcar', 'boxcar', 'boxcar', 'boxcar']);
    const [front, , , , last] = w.train!.vehicles;
    for (let t = 0; t < 120 && !w.terrain.underground(front!.x); t += 0.1) run(w, 0.1);
    expect(w.terrain.underground(front!.x)).toBe(true);
    expect(w.terrain.underground(last!.x)).toBe(false);
    // Standing right over the engine under ground: it's heard as if far off, and has no whistle.
    const heard = trainSound(w, { x: front!.x, y: front!.y })!;
    expect(heard.work).toBeGreaterThan(0);
    expect(heard.engine.gain).toBeLessThanOrEqual(TUNNEL_SOUND.gain);
    expect(heard.engine.distance).toBeGreaterThanOrEqual(TUNNEL_SOUND.muffle);
    expect(heard.lead).toBeNull();
    // The wheels heard are the cars' still in the open.
    expect(heard.rolling.distance).toBeLessThan(TUNNEL_SOUND.muffle);
    expect(heard.rolling.gain).toBeGreaterThan(heard.engine.gain);
  });

  it('whistles on the run from its lead engine, and an attack train from its own', () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21, objective: { mode: 'gauntlet', strength: 'normal' } });
    w.encounter.posts = [];
    w.encounter.alert.next = 1e9;
    w.enemies = w.enemies.filter((e) => e.train);
    w.behemoth.invulnerable = true;
    hush(w);
    // No attack train yet: nothing to whistle.
    expect(trainSound(w, ears(w))!.raider).toBeNull();
    for (let t = 0; t < 120 && !w.train!.pieces.some((p) => p.raid); t += 0.1) run(w, 0.1);
    run(w, 1);
    const heard = trainSound(w, ears(w))!;
    const piece = w.train!.pieces.find((p) => p.raid)!;
    expect(heard.raider!.x).toBeCloseTo(w.train!.vehicles[piece.first]!.x);
    // A Gauntlet has no armored train.
    expect(heard.lead).toBeNull();
  });

  it('times its whistles: none until an engine pulls, then one every so often, a signal drawn each time', () => {
    const clock = new WhistleClock(WHISTLE_RUN.main);
    const [lo, hi] = WHISTLE_RUN.main.every;
    const engine = { x: 900, y: 40 };
    expect(clock.tick(0, null, () => 0)).toBeNull();
    // The count starts when an engine is there.
    expect(clock.tick(100, engine, () => 0)).toBeNull();
    expect(clock.tick(100 + lo - 0.1, engine, () => 0)).toBeNull();
    const first = clock.tick(100 + lo, engine, () => 0.999)!;
    expect(first).toMatchObject({ sound: 'trainWhistle', x: 900, y: 40, carry: WHISTLE_RUN.main.carry, signal: WHISTLE_RUN.main.signals.at(-1) });
    // The next wait was drawn long.
    expect(clock.tick(100 + lo + hi - 1, engine, () => 0)).toBeNull();
    expect(clock.tick(100 + lo + hi, engine, () => 0)!.signal).toBe(WHISTLE_RUN.main.signals[0]);
    // No engine: the count stops, and starts over when one is back.
    expect(clock.tick(500, null, () => 0)).toBeNull();
    expect(clock.tick(900, engine, () => 0)).toBeNull();
    expect(clock.tick(900 + lo, engine, () => 0)).not.toBeNull();
    expect(new WhistleClock(WHISTLE_RUN.raid).tick(0, engine, () => 0)).toBeNull();
  });

  it('is heard from far off: a whistle carries', () => {
    const far = place({ x: 0, y: 0 }, { x: 3000, y: 0 });
    const whistle = place({ x: 0, y: 0 }, { x: 3000, y: 0, carry: 0.5 });
    expect(far.gain).toBeLessThan(0.1);
    expect(whistle.gain).toBe(0.5);
    expect(place({ x: 0, y: 0 }, { x: 10, y: 0, carry: 0.5 }).gain).toBe(1);
  });
});

describe("the last stand's wave horn", () => {
  it('sounds for a wave that brings something, and not on top of the last horn', () => {
    const horn = new WaveHorn();
    expect(horn.sounds(3, 4)).toBe(true);
    expect(horn.sounds(4, 18)).toBe(true);
    // Late in a stand the waves are 3 s apart: one horn in every stretch of the gap.
    expect(horn.sounds(5, 18 + WAVE_HORN_GAP / 2)).toBe(false);
    expect(horn.sounds(5, 18 + WAVE_HORN_GAP)).toBe(true);
  });

  it('is silent for a wave that found the field full, and that silence does not put off the next horn', () => {
    const horn = new WaveHorn();
    expect(horn.sounds(2, 60)).toBe(true);
    expect(horn.sounds(0, 70)).toBe(false);
    expect(horn.sounds(1, 73)).toBe(true);
  });
});

describe('a Pursuit\'s Monolith', () => {
  function pursuit(): World {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21, behemoth: newRun(1, 'class2', []).behemoth, objective: { mode: 'pursuit', strength: 'normal', monolith: { battery: 0, bays: 0 } } });
    w.encounter.off = true;
    return w;
  }
  const hearing = (w: World) => ({ x: w.behemoth.x, y: w.behemoth.y, center: w.terrain.height / 2 });

  it('is silent with no Monolith, and once it has destroyed itself', () => {
    const plain = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
    expect(monolithSound(plain, hearing(plain))).toBeNull();
    const w = pursuit();
    expect(monolithSound(w, hearing(w))).not.toBeNull();
    destroyMonolith(w);
    expect(monolithSound(w, hearing(w))).toBeNull();
  });

  it('is heard from straight behind the hull, louder as the lead closes, and never unheard', () => {
    const w = pursuit();
    const m = w.monolith!;
    const close = monolithSound(w, hearing(w))!;
    expect(close).toMatchObject({ x: m.x, y: w.behemoth.y, grind: false, bays: false });
    expect(close.at.pan).toBe(0);
    m.x -= 400;
    const far = monolithSound(w, hearing(w))!;
    expect(far.at.gain).toBeLessThan(close.at.gain);
    m.x -= 5000;
    expect(monolithSound(w, hearing(w))!.at.gain).toBe(MONOLITH_SOUND.carry);
  });

  it('grinds while it has the hull, and says when a bay is open', () => {
    const w = pursuit();
    w.monolith!.caught = true;
    w.monolith!.doors = [0, 0.4];
    expect(monolithSound(w, hearing(w))).toMatchObject({ grind: true, bays: true });
  });

  it('sounds its horn as its prow comes into the frame, the opening included, and a klaxon as its bays open: each once', () => {
    const watch = new MonolithWatch();
    const at = { gain: 1, pan: 0, distance: 0 };
    const m = { x: 10, y: 20, at, grind: false, near: true, bays: false };
    expect(watch.check(m)).toEqual([{ sound: 'monolithHorn', size: 1, x: 10, y: 20, carry: MONOLITH_SOUND.horn }]);
    expect(watch.check(m)).toEqual([]);
    expect(watch.check({ ...m, bays: true })).toEqual([{ sound: 'klaxon', size: 1, x: 10, y: 20, carry: MONOLITH_SOUND.klaxon }]);
    expect(watch.check({ ...m, bays: true })).toEqual([]);
    // Out of the frame and back: the horn again. Destroyed: nothing more.
    expect(watch.check({ ...m, near: false })).toEqual([]);
    expect(watch.check(m).map((c) => c.sound)).toEqual(['monolithHorn']);
    expect(watch.check(null)).toEqual([]);
  });

  it('gives its heavy rocket sounds of its own: the launch heard from its deck however far, and a howl down onto the mark', () => {
    const launch = cuesFor({ type: 'fire', owner: 'enemy', weapon: 'monolithRocket', x: 5, y: 6, angle: 0 }, context());
    expect(launch).toEqual([{ sound: 'heavyRocket', size: 1, x: 5, y: 6, carry: MONOLITH_SOUND.rocket }]);
    // Its mark: the howl for as long as it flies, and the cab's lock tone. A volley's mark keeps the shell whistle.
    expect(cuesFor({ type: 'barrage', x: 7, y: 8, radius: 40, flight: 3.4, heavy: true }, context())).toEqual([
      { sound: 'heavyInbound', size: 3.4, x: 7, y: 8 },
      { sound: 'missileWarning', size: 1 },
    ]);
    expect(cuesFor({ type: 'barrage', x: 7, y: 8, radius: 20, flight: 2 }, context())).toEqual([{ sound: 'incoming', size: 2, x: 7, y: 8 }]);
    // A warning: never refused for want of a voice, and the music gives way to it.
    expect(VITAL.has('heavyInbound')).toBe(true);
    expect(duckFor('heavyInbound', 3.4, { gain: 1, pan: 0, distance: 0 })).not.toBeNull();
    expect(duckFor('heavyRocket', 1, { gain: 1, pan: 0, distance: 0 })).toBeNull();
  });

  it('goes down with its own long sound, heard however far behind it stood', () => {
    expect(cuesFor({ type: 'monolithDestroyed', x: 5, y: 6 }, context())).toEqual([{ sound: 'monolithFall', size: 1, x: 5, y: 6, carry: MONOLITH_SOUND.fall }]);
    expect(MIN_GAP.monolithHorn).toBeGreaterThanOrEqual(5);
  });
});
