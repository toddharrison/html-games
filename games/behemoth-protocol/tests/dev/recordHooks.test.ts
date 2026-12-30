import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SimEvent } from '../../src/sim/events';
import { RECOGNITION } from '../../src/content/recognition';
import type { TrainCarId } from '../../src/content/trainCars';
import { countTrial } from '../../src/sim/trials';
import { announceLines, arsenalOf, IDENTIFY_THREAT, isEarned, isSeen, killsOf, lockFor, progressOf } from '../../src/sim/record';
import { spawnEnemy } from '../../src/sim/enemies';
import type { EnemyId } from '../../src/content/enemies';
import { DIFFICULTIES } from '../../src/content/difficulties';
import { ENCOUNTER } from '../../src/content/tuning';
import { directiveAsk, newRun, type RunState } from '../../src/sim/run';
import { MODE_IDS } from '../../src/content/modes';
import { createWorld, type World } from '../../src/sim/world';
import type { DeedSetting } from '../../src/scenes/recordHooks';
import { pageSetup } from '../../src/config';
import { quietBattle } from '../sim/trainHelpers';
import { loadSurvivors, SURVIVORS_KEY } from '../../src/save/survivors';
import type { StorageLike } from '../../src/save/store';
import { sampleSurvivors } from '../../src/sim/survivors';

/** How the run tells the service record what happened (`scenes/recordHooks.ts`, SPEC §9.1 "What counts"). */

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const TRAIN_KINDS = RECOGNITION.find((g) => g.id === 'train')!.kinds;
const SEED = 7;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** A page opened at this URL (its setup handed down as main.ts hands it, `openPage`) in a browser with no storage: the record lives in memory, for the page. */
async function open(search = '') {
  vi.resetModules();
  vi.stubGlobal('localStorage', undefined);
  (await import('../../src/scenes/page')).openPage(pageSetup(new URLSearchParams(search)));
  return { ...(await import('../../src/scenes/recordHooks')), ...(await import('../../src/scenes/record')), ...(await import('../../src/input/botSwitch')) };
}

/** A run from the title, with the player at the controls and no dev switch on. */
const REAL: DeedSetting = { persist: true, bot: false, god: false, freeze: false, noSpawns: false, shaped: false };

const killed = (enemy: Extract<SimEvent, { type: 'enemyDestroyed' }>['enemy'], n: number, cause: 'shot' | 'blast' = 'shot'): SimEvent[] =>
  Array.from({ length: n }, (_, i) => ({ type: 'enemyDestroyed', id: i, enemy, x: 0, y: 0, cause }));

/** The world with these events, as a frame of the battle scene sees them (it clears them after). */
const withEvents = (w: World, events: SimEvent[]): World => {
  w.events.length = 0;
  w.events.push(...events);
  return w;
};

/** The run after a battle that didn't end it; a battle that did, won or failed, with its objective taken or not. */
const going = (): RunState => newRun(SEED);
const over = (next: 'won' | 'failed', taken: boolean): RunState => ({ ...newRun(SEED, 'class2', [], {}, [], undefined, 'decapitation', 'normal', 3), next, lastBattle: { taken } as RunState['lastBattle'] });

describe('what counts as a real run', () => {
  it('a run from the title, the player at the controls, no dev switch on: it counts', async () => {
    const { countsAsReal } = await open();
    expect(countsAsReal(REAL)).toBe(true);
  });

  it("a practice run doesn't, nor the title's preview: neither is kept in the run save", async () => {
    const { countsAsReal } = await open();
    expect(countsAsReal({ ...REAL, persist: false })).toBe(false);
  });

  it("a bot at the controls doesn't", async () => {
    const { countsAsReal } = await open();
    expect(countsAsReal({ ...REAL, bot: true })).toBe(false);
  });

  it("god mode, frozen enemies, and no spawns each stop it, and so does a URL that changes what a battle asks", async () => {
    const { countsAsReal } = await open();
    for (const k of ['god', 'freeze', 'noSpawns', 'shaped'] as const) expect(countsAsReal({ ...REAL, [k]: true }), k).toBe(false);
  });

  it('from the URL: the dev switches, the bot, and the params that reshape a battle stop it; params that only look or listen do not', async () => {
    for (const q of ['?god', '?freeze', '?nospawns', '?bot=standard', '?exit=10', '?train=engine,gunCar', '?lead=5', '?monolith=0.5', '?battery=0', '?bays=0', '?rocket=0']) {
      const { countsAsReal, pageSetting } = await open(q);
      expect(countsAsReal(pageSetting(true)), q).toBe(false);
    }
    for (const q of ['', '?speed=4', '?debug', '?look=autumn', '?discoveries=fresh', '?record=fresh', '?attract=lance', '?res=480', '?music=off']) {
      const { countsAsReal, pageSetting } = await open(q);
      expect(countsAsReal(pageSetting(true)), q).toBe(true);
      expect(countsAsReal(pageSetting(false)), `${q} practice`).toBe(false);
    }
  });

  it('in battle the world says which dev switches are on, whether the URL or the console set them', async () => {
    const { battleSetting, countsAsReal, setBot } = await open();
    const w = createWorld(OPTS);
    expect(countsAsReal(battleSetting(true, w))).toBe(true);
    w.behemoth.invulnerable = true;
    expect(battleSetting(true, w).god).toBe(true);
    w.behemoth.invulnerable = false;
    w.dev.frozen = true;
    expect(countsAsReal(battleSetting(true, w))).toBe(false);
    w.dev.frozen = false;
    w.encounter.off = true;
    expect(countsAsReal(battleSetting(true, w))).toBe(false);
    w.encounter.off = false;
    setBot('standard');
    expect(countsAsReal(battleSetting(true, w))).toBe(false);
    setBot(null);
    expect(countsAsReal(battleSetting(true, w))).toBe(true);
  });
});

describe("a battle's kills, its win, and the run's end", () => {
  it('reach the record once, when the battle is won: the kills by kind, the battle and its mode', async () => {
    const { BattleRecord, pageRecord } = await open();
    const w = createWorld(OPTS);
    const b = new BattleRecord(SEED, 'normal');
    b.frame(withEvents(w, [...killed('lightTank', 3), ...killed('hovercraft', 2)]), true, false);
    b.frame(withEvents(w, killed('lightTank', 1)), true, false);
    // Nothing but sightings is kept before the battle ends.
    expect(pageRecord().kills).toEqual({});
    expect(pageRecord().battles).toBe(0);
    expect(b.extracted('chase', going())).toEqual(['firstExtraction']);
    const r = pageRecord();
    expect(r.kills).toEqual({ lightTank: 4, hovercraft: 2 });
    expect([r.battles, r.battlesIn, r.objectives, r.runs]).toEqual([1, { chase: 1 }, 0, 0]);
    // Once: the battle is over.
    expect(b.extracted('chase', going())).toEqual([]);
    b.detonated(9, going());
    b.frame(withEvents(w, killed('lightTank', 5)), true, false);
    expect(pageRecord()).toBe(r);
  });

  it("the last battle won also ends the run: its objective, the Directive, and an Intercept's own commendation", async () => {
    const { BattleRecord, pageRecord } = await open();
    const earned = new BattleRecord(SEED, 'normal').extracted('intercept', over('won', true));
    expect(earned).toEqual(['firstExtraction', 'objectiveTaken', 'endOfTheLine', 'directiveComplete', 'fullMeasure', 'longCampaign', 'decapitation']);
    const r = pageRecord();
    expect([r.battles, r.objectives, r.runs]).toEqual([1, 1, 1]);
    expect(r.complete).toEqual([{ directive: 'decapitation', sectors: 3, difficulty: 'normal', runs: 1 }]);
    expect(r.earned.every((e) => e.run === SEED)).toBe(true);
  });

  it('a failed Directive ends the run with nothing complete', async () => {
    const { BattleRecord, pageRecord } = await open();
    expect(new BattleRecord(SEED, 'normal').extracted('assault', over('failed', false))).toEqual(['firstExtraction']);
    expect([pageRecord().runs, pageRecord().complete, pageRecord().objectives]).toEqual([1, [], 0]);
  });

  it("a detonation: its blast's kills with the rest of the battle's, the blast's own count, and the run's end", async () => {
    const { BattleRecord, pageRecord } = await open();
    const w = createWorld(OPTS);
    const b = new BattleRecord(SEED, 'normal');
    b.frame(withEvents(w, killed('infantry', 2)), true, false);
    // The blast's kills come in the same frame as the detonation, before it.
    b.frame(withEvents(w, [...killed('heavyTank', 3, 'blast'), ...killed('infantry', 2, 'blast'), { type: 'detonation', x: 0, y: 0, radius: 90, kills: 5 }]), true, false);
    b.detonated(5, going());
    const r = pageRecord();
    expect(r.kills).toEqual({ infantry: 4, heavyTank: 3 });
    expect([r.bestBlast, r.runs, r.battles, r.complete]).toEqual([5, 1, 0, []]);
    expect(r.earned).toEqual([{ id: 'partingGift', run: SEED }]);
    // Once.
    b.detonated(5, going());
    expect(b.extracted('assault', going())).toEqual([]);
    expect(pageRecord()).toBe(r);
  });

  it('a battle retried with R, or left by closing the tab, adds no kills and no battle; its sightings stay', async () => {
    const { BattleRecord, pageRecord } = await open();
    const w = createWorld(OPTS);
    w.sighted.push('gunTruck');
    new BattleRecord(SEED, 'normal').frame(withEvents(w, killed('gunTruck', 4)), true, false);
    // The retry is a new battle from its start; the first never ended.
    new BattleRecord(SEED, 'normal').frame(withEvents(createWorld(OPTS), []), true, false);
    const r = pageRecord();
    expect([r.kills, r.battles, r.seen]).toEqual([{}, 0, ['gunTruck']]);
  });

  it("a battle with one moment that didn't count (a bot, a dev switch) notes no kills, no win, no run end; its sightings still count", async () => {
    const { BattleRecord, pageRecord } = await open();
    const w = createWorld(OPTS);
    const b = new BattleRecord(SEED, 'normal');
    b.frame(withEvents(w, killed('hovercraft', 4)), true, false);
    b.frame(withEvents(w, killed('hovercraft', 4)), false, false);
    w.sighted.push('hovercraft');
    b.frame(withEvents(w, killed('hovercraft', 4)), true, false);
    expect(b.extracted('intercept', over('won', true))).toEqual([]);
    const r = pageRecord();
    expect([r.kills, r.battles, r.runs, r.earned, r.seen]).toEqual([{}, 0, 0, [], ['hovercraft']]);
  });

  it("a practice battle's sightings count; its kills and its win don't", async () => {
    const { BattleRecord, pageRecord } = await open();
    const w = createWorld(OPTS);
    w.sighted.push('lightTank', 'mineLayer');
    const b = new BattleRecord(SEED, 'normal');
    expect(b.frame(withEvents(w, killed('lightTank', 30)), false, false)).toEqual([]);
    expect(b.extracted('assault', going())).toEqual([]);
    expect(pageRecord().seen).toEqual(['lightTank', 'mineLayer']);
    expect([pageRecord().kills, pageRecord().battles]).toEqual([{}, 0]);
  });

  it('a commendation is called the moment its deed is met mid-battle, once, and kept only when the battle ends', async () => {
    const { BattleRecord, pageRecord } = await open();
    const w = createWorld(OPTS);
    const b = new BattleRecord(SEED, 'normal');
    expect(b.frame(withEvents(w, killed('hovercraft', 9)), true, false)).toEqual([]);
    expect(b.frame(withEvents(w, killed('hovercraft', 1)), true, false)).toEqual(['skirtChaser']);
    expect(b.frame(withEvents(w, killed('hovercraft', 1)), true, false)).toEqual([]);
    expect(pageRecord().earned).toEqual([]);
    // Already called: the extraction calls only what is new.
    expect(b.extracted('assault', going())).toEqual(['firstExtraction']);
    expect(pageRecord().earned).toEqual([
      { id: 'skirtChaser', run: SEED },
      { id: 'firstExtraction', run: SEED },
    ]);
    expect(killsOf(pageRecord(), 'hovercraft')).toBe(11);
  });

  it('a commendation earned by a sighting in a real battle is earned and called then', async () => {
    const { BattleRecord, noteDeed, pageRecord } = await open();
    noteDeed({ kind: 'sighted', kinds: TRAIN_KINDS.filter((k) => k !== 'trainCaboose'), difficulty: 'normal' }, null);
    const w = createWorld(OPTS);
    w.sighted.push('trainCaboose');
    expect(new BattleRecord(SEED, 'normal').frame(withEvents(w, []), true, false)).toEqual(['trainspotter']);
    expect(pageRecord().earned).toEqual([{ id: 'trainspotter', run: SEED }]);
  });
});

describe('sightings', () => {
  it('every kind the battle has seen is identified as it comes into view, the biome units and the siege tank included', async () => {
    const { BattleRecord, pageRecord } = await open();
    const w = createWorld(OPTS);
    const b = new BattleRecord(SEED, 'normal');
    w.sighted.push('siegeTank');
    b.frame(withEvents(w, []), true, false);
    w.sighted.push('spiderWalker', 'skiTroops');
    b.frame(withEvents(w, []), false, false);
    expect(pageRecord().seen).toEqual(['siegeTank', 'spiderWalker', 'skiTroops']);
  });

  it('a train met identifies every car it carries, not only the ones in view', async () => {
    const { BattleRecord, pageRecord } = await open();
    const w = quietBattle('intercept', ['engine', 'gunCar', 'troopCar', 'engine', 'boxcar', 'caboose']);
    const b = new BattleRecord(SEED, 'normal');
    b.frame(withEvents(w, []), true, false);
    const kinds = ['trainEngine', 'trainGunCar', 'trainTroopCar', 'trainBoxcar', 'trainCaboose'] as const;
    for (const k of kinds) expect(isSeen(pageRecord(), k), k).toBe(false);
    // The last car comes into view (as `sight` marks it).
    const vehicles = w.train!.vehicles;
    w.enemies.find((e) => e.id === vehicles[vehicles.length - 1]!.enemyId)!.ai.sighted = true;
    b.frame(withEvents(w, []), true, false);
    for (const k of kinds) expect(isSeen(pageRecord(), k), k).toBe(true);
  });

  it('at Easy nothing is identified, in a real battle or a practice one: not a kind, a train, or the Monolith', async () => {
    for (const real of [true, false]) {
      const { BattleRecord, pageRecord } = await open();
      const w = quietBattle('intercept', ['engine', 'gunCar', 'boxcar']);
      w.sighted.push('hovercraft', 'lightTank');
      for (const e of w.enemies) e.ai.sighted = true;
      const b = new BattleRecord(SEED, 'easy');
      b.frame(withEvents(w, killed('hovercraft', 2)), real, true);
      expect(pageRecord().seen, String(real)).toEqual([]);
      b.extracted('intercept', going());
      // The kills and the win count at Easy, in a real run.
      expect(killsOf(pageRecord(), 'hovercraft')).toBe(real ? 2 : 0);
      expect(pageRecord().seen).toEqual([]);
    }
  });

  it('at Normal and Hard a sighting identifies; a kind first seen at Easy is identified when next seen at Normal', async () => {
    const { BattleRecord, pageRecord } = await open();
    // A run at Easy meets the hovercraft (its banner is spent there: the discoveries save has it).
    const easy = createWorld(OPTS);
    easy.sighted.push('hovercraft');
    new BattleRecord(SEED, 'easy').frame(withEvents(easy, []), true, false);
    expect(isSeen(pageRecord(), 'hovercraft')).toBe(false);
    // The next run, at Normal: no banner, but the battle's sighted list has it, and that identifies it.
    const normal = createWorld(OPTS);
    normal.sighted.push('hovercraft');
    new BattleRecord(SEED + 1, 'normal').frame(withEvents(normal, []), false, false);
    expect(isSeen(pageRecord(), 'hovercraft')).toBe(true);
    const hard = createWorld(OPTS);
    hard.sighted.push('lightTank');
    new BattleRecord(SEED + 2, 'hard').frame(withEvents(hard, []), true, false);
    expect(isSeen(pageRecord(), 'lightTank')).toBe(true);
  });

  it('Trainspotter: every car kind met across several trains, 16 of 16; not at 15', async () => {
    const { BattleRecord, pageRecord } = await open();
    const meet = (layout: TrainCarId[], seed: number) => {
      const w = quietBattle('intercept', layout);
      for (const e of w.enemies) e.ai.sighted = true;
      return new BattleRecord(seed, 'normal').frame(withEvents(w, []), true, false);
    };
    meet(['engine', 'railwayGun', 'gunCar', 'twinGunCar', 'autocannonCar', 'ammoCar', 'boxcar'], 1);
    meet(['engine', 'howitzerCar', 'rocketCar', 'missileCar', 'laserCar', 'troopCar', 'boxcar'], 2);
    expect(meet(['engine', 'ambushCar', 'mineCar', 'shieldCar', 'gunCar'], 3)).toEqual([]);
    expect(progressOf(pageRecord(), 'trainspotter')).toEqual({ have: 15, need: 16 });
    expect(isEarned(pageRecord(), 'trainspotter')).toBe(false);
    // The caboose, on an attack train's tail.
    expect(meet(['engine', 'gunCar', 'caboose'], 4)).toEqual(['trainspotter']);
    expect(progressOf(pageRecord(), 'trainspotter')).toEqual({ have: 16, need: 16 });
  });

  it('the Monolith is identified once it is in view, and counted destroyed by its own event in a real battle', async () => {
    const { BattleRecord, pageRecord } = await open();
    const w = createWorld(OPTS);
    const b = new BattleRecord(SEED, 'normal');
    b.frame(withEvents(w, []), true, false);
    expect(isSeen(pageRecord(), 'monolith')).toBe(false);
    b.frame(withEvents(w, []), true, true);
    expect(isSeen(pageRecord(), 'monolith')).toBe(true);
    b.frame(withEvents(w, [{ type: 'monolithDestroyed', x: 0, y: 0 }]), true, false);
    b.extracted('pursuit', going());
    expect(killsOf(pageRecord(), 'monolith')).toBe(1);
  });
});

describe('the run between battles', () => {
  it('a sector reached counts as the run enters a node of it, in a real run only', async () => {
    const page = await open();
    const at = (sector: number) => ({ ...going(), at: { sector, node: 0 } });
    page.noteSectorReached({ run: at(2), persist: false });
    expect(page.pageRecord().deepest).toBe(0);
    page.setBot('standard');
    page.noteSectorReached({ run: at(2), persist: true });
    expect(page.pageRecord().deepest).toBe(0);
    page.setBot(null);
    page.noteSectorReached({ run: at(1), persist: true });
    expect(page.pageRecord().deepest).toBe(2);
    page.noteSectorReached({ run: at(2), persist: true });
    expect(page.pageRecord().deepest).toBe(3);
    expect(page.pageRecord().earned).toEqual([{ id: 'deepStrike', run: SEED }]);
    page.noteSectorReached({ run: { ...going(), at: null }, persist: true });
    expect(page.pageRecord().deepest).toBe(3);
  });

  it("the summary's list: what the run earned, in the order it did, and nothing from another run or a practice run", async () => {
    const { noteDeed, runEarned } = await open();
    noteDeed({ kind: 'kills', byKind: { hovercraft: 10 } }, { run: 99 });
    noteDeed({ kind: 'sectorReached', sector: 3 }, { run: SEED });
    noteDeed({ kind: 'battleWon', mode: 'assault', taken: true }, { run: SEED });
    expect(runEarned({ run: going(), persist: true })).toEqual(['deepStrike', 'firstExtraction', 'objectiveTaken']);
    expect(runEarned({ run: { ...going(), seed: 99 }, persist: true })).toEqual(['skirtChaser']);
    // A practice run on a seed a real run had earns nothing, and lists nothing.
    expect(runEarned({ run: going(), persist: false })).toEqual([]);
  });
});

describe('the Monolith kept out of sight until it is identified (no surprises)', () => {
  it("a Pursuit shows as its Directive's own objective until the record identifies the Monolith", async () => {
    const { shownMode } = await open('?record=fresh');
    expect(shownMode('pursuit', 'decapitation')).toBe('breach');
    expect(directiveAsk('decapitation', 'class2', null, shownMode('pursuit', 'decapitation'))).toBe('Destroy the command post');
    // Every other mode shows as itself.
    for (const mode of MODE_IDS.filter((m) => m !== 'pursuit')) expect(shownMode(mode, 'decapitation')).toBe(mode);
  });

  it('once identified (or with ?record=all), the Pursuit shows as itself', async () => {
    const { shownMode } = await open('?record=all');
    expect(shownMode('pursuit', 'decapitation')).toBe('pursuit');
    expect(directiveAsk('decapitation', 'class2', null, shownMode('pursuit', 'decapitation'))).toBe("Destroy the Monolith's command post");
  });

  it('seen at Normal it is identified from then on; seen at Easy it stays hidden', async () => {
    const { BattleRecord, shownMode } = await open();
    const w = createWorld(OPTS);
    new BattleRecord(SEED, 'easy').frame(withEvents(w, []), true, true);
    expect(shownMode('pursuit', 'decapitation')).toBe('breach');
    new BattleRecord(SEED, 'normal').frame(withEvents(w, []), true, true);
    expect(shownMode('pursuit', 'decapitation')).toBe('pursuit');
  });
});

describe('an endless battle (No extraction, SPEC §3.2)', () => {
  /** Threat where an endless run starts (Easy's opening battle), short of what identifies. */
  const START = ENCOUNTER.baseThreat * DIFFICULTIES.easy.threat;
  /** A unit of this kind comes into view, as `sight` marks it: the unit, and its kind on the run's list the first time. */
  const see = (w: World, kind: EnemyId) => {
    const e = spawnEnemy(w, kind, 100, 5);
    e.ai.sighted = true;
    if (!w.sighted.includes(kind)) w.sighted.push(kind);
    return e;
  };
  const endlessCtx = (real: boolean) => ({ run: going(), persist: false, endless: { real } });

  it('identifies nothing below Normal\u2019s opening strength, and from it on', async () => {
    const { BattleRecord, pageRecord } = await open();
    expect(START).toBeLessThan(IDENTIFY_THREAT);
    const w = createWorld(OPTS);
    const b = new BattleRecord(SEED, 'easy', { endless: true });
    w.threat = START;
    see(w, 'lightTank');
    b.frame(withEvents(w, []), true, false);
    w.threat = IDENTIFY_THREAT - 0.01;
    see(w, 'heavyTank');
    b.frame(withEvents(w, []), true, false);
    expect(pageRecord().seen).toEqual([]);
    // At the threshold exactly, a new kind is identified (whatever the run's difficulty says).
    w.threat = IDENTIFY_THREAT;
    see(w, 'hovercraft');
    b.frame(withEvents(w, []), true, false);
    expect(pageRecord().seen).toEqual(['hovercraft']);
  });

  it('a kind seen only below it is identified when one is next seen above it, not before', async () => {
    const { BattleRecord, pageRecord } = await open();
    const w = createWorld(OPTS);
    const b = new BattleRecord(SEED, 'normal', { endless: true });
    w.threat = START;
    see(w, 'lightTank');
    b.frame(withEvents(w, []), false, false);
    // The ramp passes it: the light tank still in view since before is no new sighting.
    w.threat = IDENTIFY_THREAT + 0.5;
    b.frame(withEvents(w, []), false, false);
    b.frame(withEvents(w, []), false, false);
    expect(isSeen(pageRecord(), 'lightTank')).toBe(false);
    // The next one to come into view is.
    see(w, 'lightTank');
    b.frame(withEvents(w, []), false, false);
    expect(pageRecord().seen).toEqual(['lightTank']);
  });

  it('a real one: its kills by kind, its detonation, and a run finished; no battle, objective, sector, or Directive', async () => {
    const { BattleRecord, pageRecord, realFor, battleSetting, countsAsReal } = await open();
    const ctx = endlessCtx(true);
    const w = createWorld(OPTS);
    const b = new BattleRecord(SEED, ctx.run.difficulty, { endless: true });
    const real = countsAsReal(battleSetting(realFor(ctx), w));
    expect(real).toBe(true);
    b.frame(withEvents(w, [...killed('lightTank', 6), ...killed('infantry', 3)]), real, false);
    b.frame(withEvents(w, [...killed('heavyTank', 2, 'blast'), ...killed('infantry', 3, 'blast'), { type: 'detonation', x: 0, y: 0, radius: 90, kills: 5 }]), real, false);
    // Never won.
    expect(b.extracted('assault', going())).toEqual([]);
    expect(pageRecord().runs).toBe(0);
    b.detonated(5, ctx.run);
    const r = pageRecord();
    expect(r.kills).toEqual({ lightTank: 6, infantry: 6, heavyTank: 2 });
    expect([r.bestBlast, r.runs, r.battles, r.battlesIn, r.objectives, r.deepest, r.complete]).toEqual([5, 1, 0, {}, 0, 0, []]);
    expect(r.earned).toEqual([{ id: 'partingGift', run: SEED }]);
    // Once.
    b.detonated(5, ctx.run);
    expect(pageRecord()).toBe(r);
  });

  it('a practice endless run, a bot, or a dev switch counts nothing but sightings', async () => {
    for (const how of ['practice', 'bot', 'god', 'freeze'] as const) {
      const { BattleRecord, pageRecord, realFor, battleSetting, countsAsReal, setBot, runEarned } = await open();
      const ctx = endlessCtx(how !== 'practice');
      const w = createWorld(OPTS);
      w.threat = IDENTIFY_THREAT;
      if (how === 'bot') setBot('standard');
      if (how === 'god') w.behemoth.invulnerable = true;
      if (how === 'freeze') w.dev.frozen = true;
      const b = new BattleRecord(SEED, ctx.run.difficulty, { endless: true });
      see(w, 'gunTruck');
      b.frame(withEvents(w, killed('gunTruck', 12)), countsAsReal(battleSetting(realFor(ctx), w)), false);
      b.detonated(4, ctx.run);
      const r = pageRecord();
      expect([r.kills, r.runs, r.bestBlast, r.earned], how).toEqual([{}, 0, 0, []]);
      expect(r.seen, how).toEqual(['gunTruck']);
      expect(runEarned(ctx), how).toEqual([]);
      setBot(null);
    }
  });

  it('Scrap merchant, earned in one, is called with "No extraction authorized" and listed for its summary', async () => {
    const { BattleRecord, noteDeed, pageRecord, runEarned } = await open();
    noteDeed({ kind: 'kills', byKind: { infantry: 499 } }, { run: 1 });
    expect(lockFor(pageRecord(), { noExtraction: true })!.line).toBe('Locked. Destroy 500 enemies in all: 499 of 500.');
    const ctx = endlessCtx(true);
    const w = createWorld(OPTS);
    const b = new BattleRecord(SEED, ctx.run.difficulty, { endless: true });
    const called = b.frame(withEvents(w, killed('lightTank', 1)), true, false);
    expect(called).toEqual(['scrapMerchant']);
    expect(announceLines('scrapMerchant')).toEqual(['Commendation: Scrap merchant', 'No extraction authorized']);
    b.detonated(0, ctx.run);
    expect(lockFor(pageRecord(), { noExtraction: true })).toBeNull();
    expect(runEarned(ctx)).toEqual(['scrapMerchant']);
    // A practice endless run on the same seed lists nothing.
    expect(runEarned(endlessCtx(false))).toEqual([]);
  });
});

describe('a field trial (SPEC §9.2)', () => {
  const onTrial = (have: number) => createWorld({ ...OPTS, trial: { weapon: 'railgun', have } });

  it("what a battle counted is the record's when it ends, won or lost, and passing it authorizes the weapon", async () => {
    const { BattleRecord, pageRecord, runAuthorized } = await open();
    const won = onTrial(0);
    const first = new BattleRecord(SEED, 'normal');
    first.frame(won, true, false);
    countTrial(won, 2);
    expect(pageRecord().trials).toEqual({});
    first.extracted('assault', going());
    expect(pageRecord().trials).toEqual({ railgun: 2 });
    const lost = onTrial(2);
    const second = new BattleRecord(SEED, 'normal');
    countTrial(lost, 1);
    second.frame(lost, true, false);
    second.detonated(0, going());
    expect(pageRecord().authorized).toEqual([{ id: 'railgun', run: SEED }]);
    expect(arsenalOf(pageRecord()).open).toContain('railgun');
    expect(runAuthorized({ run: going(), persist: true })).toEqual(['railgun']);
    expect(runAuthorized({ run: going(), persist: false })).toEqual([]);
  });

  it("counts nothing from a practice run, a bot's, or one a dev switch touched", async () => {
    const { BattleRecord, pageRecord } = await open();
    const w = onTrial(0);
    const r = new BattleRecord(SEED, 'normal');
    r.frame(w, false, false);
    countTrial(w, 3);
    r.extracted('assault', going());
    expect(pageRecord().trials).toEqual({});
    expect(pageRecord().authorized).toEqual([]);
  });
});

describe('survivors (SPEC §3.2 "Survivors"): a machine that comes through a real run alive is kept', () => {
  function memory(): StorageLike & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
  }

  /** A page opened at this URL over `storage`. */
  async function page(storage: StorageLike, search = '') {
    vi.resetModules();
    vi.stubGlobal('localStorage', storage);
    (await import('../../src/scenes/page')).openPage(pageSetup(new URLSearchParams(search)));
    return { ...(await import('../../src/scenes/recordHooks')), ...(await import('../../src/scenes/flow')) };
  }

  /** A run just ended alive, on a full and worn fit: the Dreadnought sample's (a trailer and its bays, grades, mods, shells, bindings, damage). */
  const FIT = sampleSurvivors(1)[0]!.behemoth;
  const ended = (next: 'won' | 'failed', seed = SEED): RunState => ({ ...over(next, next === 'won'), seed, callsign: 'Glasya-Labolas', behemoth: structuredClone(FIT) });
  const today = () => new Date().toISOString().slice(0, 10);

  it('a real run won, and one ended alive with its Directive failed, each leave a survivor with exactly the fit it ended on', async () => {
    for (const next of ['won', 'failed'] as const) {
      const s = memory();
      const { BattleRecord, pageSurvivors } = await page(s);
      const b = new BattleRecord(SEED, 'normal');
      b.frame(withEvents(createWorld(OPTS), killed('lightTank', 2)), true, false);
      expect(loadSurvivors(s)).toEqual([]);
      b.extracted('assault', ended(next));
      const kept = loadSurvivors(s);
      expect(kept).toEqual([{ callsign: 'Glasya-Labolas', seed: SEED, date: today(), outcome: next, behemoth: FIT }]);
      // Its weapons, bindings, shells, add-ons, trailer and bays, grades, mods, and the damage, as they were.
      expect(kept[0]!.behemoth.trailer!.bays.map((bay) => bay?.module)).toEqual(['ammoBunker', 'droneBay', 'hunterBay', 'missilePod']);
      expect(kept[0]!.behemoth.sensors).toBe(0);
      expect(pageSurvivors()).toEqual({ list: kept, samples: false });
    }
  });

  it('kept once: the battle is over, and a run resumed at its end goes to its summary without a battle', async () => {
    const s = memory();
    const { BattleRecord, enterNode } = await page(s);
    const b = new BattleRecord(SEED, 'normal');
    const run = ended('won');
    b.extracted('assault', run);
    const before = s.data.get(SURVIVORS_KEY);
    // A second call (and a changed machine with it) keeps nothing more.
    b.extracted('assault', { ...run, behemoth: { ...run.behemoth, reactor: 1 } });
    b.detonated(3, run);
    expect(s.data.get(SURVIVORS_KEY)).toBe(before);
    // The tab closed in the outro: the saved run is at its end, and continuing it shows the summary.
    const start = vi.fn();
    enterNode({ scene: { start } } as unknown as Parameters<typeof enterNode>[0], { run, persist: true });
    expect(start.mock.calls[0]![0]).toBe('summary');
    expect(s.data.get(SURVIVORS_KEY)).toBe(before);
    expect(loadSurvivors(s)).toHaveLength(1);
  });

  it('a later run goes to the head of the list', async () => {
    const s = memory();
    const { BattleRecord } = await page(s);
    new BattleRecord(1, 'normal').extracted('assault', ended('won', 1));
    new BattleRecord(2, 'normal').extracted('assault', ended('failed', 2));
    expect(loadSurvivors(s).map((v) => [v.seed, v.outcome])).toEqual([[2, 'failed'], [1, 'won']]);
  });

  it('a run lost leaves none, and neither does a battle that does not end the run', async () => {
    const s = memory();
    const { BattleRecord } = await page(s);
    new BattleRecord(SEED, 'normal').detonated(4, going());
    new BattleRecord(SEED, 'normal').extracted('assault', going());
    new BattleRecord(SEED, 'normal').extracted('assault', { ...going(), next: 'depot' });
    expect(s.data.has(SURVIVORS_KEY)).toBe(false);
  });

  it("a practice run, a bot's run, and a battle with a dev switch flipped mid-way leave none", async () => {
    const s = memory();
    const { BattleRecord, battleSetting, countsAsReal } = await page(s);
    const { setBot } = await import('../../src/input/botSwitch');
    const w = createWorld(OPTS);
    // Each frame's `real` as the battle scene works it out.
    const play = (settings: (() => boolean)[]) => {
      const b = new BattleRecord(SEED, 'normal');
      for (const real of settings) b.frame(withEvents(w, []), real(), false);
      b.extracted('assault', ended('won'));
    };
    const real = () => countsAsReal(battleSetting(true, w));
    // A practice run: never persisted.
    play([() => countsAsReal(battleSetting(false, w))]);
    // A bot at the controls.
    setBot('standard');
    play([real]);
    setBot(null);
    // God mode for one frame in the middle; enemies frozen for one.
    for (const flip of [() => (w.behemoth.invulnerable = !w.behemoth.invulnerable), () => (w.dev.frozen = !w.dev.frozen), () => (w.encounter.off = !w.encounter.off)]) {
      play([real, () => (flip(), real()), () => (flip(), real())]);
    }
    expect(s.data.has(SURVIVORS_KEY)).toBe(false);
    // The same battle untouched keeps its machine.
    play([real, real, real]);
    expect(loadSurvivors(s)).toHaveLength(1);
  });

  it('an endless run leaves none, however it ends', async () => {
    const s = memory();
    const { BattleRecord } = await page(s);
    const b = new BattleRecord(SEED, 'normal', { endless: true });
    b.extracted('assault', ended('won'));
    b.detonated(2, going());
    expect(s.data.has(SURVIVORS_KEY)).toBe(false);
  });

  it('?survivors=N: the page offers that many samples in place of the stored ones, reads and writes nothing, and no run on it keeps a survivor', async () => {
    const s = memory();
    const first = await page(s);
    new first.BattleRecord(1, 'normal').extracted('assault', ended('won', 1));
    const before = new Map(s.data);
    const { BattleRecord, pageSurvivors } = await page(s, '?survivors=3');
    expect(pageSurvivors()).toEqual({ list: sampleSurvivors(3), samples: true });
    new BattleRecord(2, 'normal').extracted('assault', ended('won', 2));
    expect(s.data.get(SURVIVORS_KEY)).toBe(before.get(SURVIVORS_KEY));
    // Without it the stored one is offered again.
    expect((await page(s)).pageSurvivors().list.map((v) => v.seed)).toEqual([1]);
  });

  it('a browser with no storage keeps none and never throws', async () => {
    vi.resetModules();
    vi.stubGlobal('localStorage', undefined);
    const { BattleRecord, pageSurvivors } = await import('../../src/scenes/recordHooks');
    expect(() => new BattleRecord(SEED, 'normal').extracted('assault', ended('won'))).not.toThrow();
    expect(pageSurvivors()).toEqual({ list: [], samples: false });
  });
});
