import { afterEach, describe, expect, it } from 'vitest';
import { COMMENDATION_IDS } from '../../src/content/commendations';
import { CONDITIONS, conditionName, type ConditionId } from '../../src/content/conditions';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import type { BattleModeId } from '../../src/content/modes';
import { TRIAL_IDS, TRIALS } from '../../src/content/trials';
import { DETONATION, TRAILER_MINE } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { loadoutOf } from '../../src/dev/scenario';
import { setDevice } from '../../src/input/gamepad';
import {
  alertBanner,
  BANNER_TIME,
  bannerState,
  carriedCalls,
  caughtCall,
  chaserBanner,
  commendationCall,
  conditionBanner,
  eventCall,
  messageOnTop,
  monolithCall,
  nextCall,
  objectiveBanner,
  objectiveCall,
  openingCall,
  OUTRO_TIME,
  partName,
  passedCall,
  scramblerWarning,
  SWITCHED_BLINK,
  startOutro,
  statusMessage,
  trialCall,
  type BannerState,
  type StatusFacts,
} from '../../src/scenes/battleBanner';
import { endlessRunLine } from '../../src/scenes/endless';
import { hitched } from '../../src/sim/behemoth';
import { endlessWorldOptions } from '../../src/sim/endless';
import type { SimEvent } from '../../src/sim/events';
import { objectiveBonus, type ObjectiveState } from '../../src/sim/objective';
import { practiceBehemoth } from '../../src/sim/practice';
import { newRun, type BattleReport, type RunState } from '../../src/sim/run';
import { objectiveNode } from '../../src/sim/sectorMap';
import { devScrambler } from '../../src/sim/dev';
import { createWorld, type World, type WorldOptions } from '../../src/sim/world';

/** What the battle's banner and status line say, and when (`scenes/battleBanner.ts`): the words pinned as the battle scene said them at 0.34.0. */

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const SEED = 7;
const RUN = newRun(SEED);

afterEach(() => setDevice('keys'));

/** A battle of this mode (normal strength), as the scene would be handed it. */
function world(mode: BattleModeId = 'assault', opts: Partial<WorldOptions> = {}, spec: { command?: boolean; mobile?: boolean } = {}): World {
  return createWorld({ ...OPTS, ...opts, objective: { mode, strength: 'normal', ...spec } });
}

/** A Class II towing a drone bay (its trailer, for the jettison bar and the drones' revive). */
const withTrailer = (): World => world('assault', { behemoth: practiceBehemoth(loadoutOf(new URLSearchParams('trailer=droneBay'))) });

/** The objective's tally set by hand. */
function tally(w: World, o: Partial<ObjectiveState>): World {
  Object.assign(w.objective, o);
  return w;
}

function facts(over: Partial<StatusFacts> = {}): StatusFacts {
  return { paused: false, blastHeld: false, run: RUN, real: true, won: null, outro: 0, shown: null, state: bannerState(), ...over };
}

/** The run after this battle was won: what comes next and the battle's report. */
const won = (next: RunState['next'], report: Partial<BattleReport> | null, battle = 2): RunState => ({ ...RUN, battle, next, lastBattle: report as BattleReport | null });

/** A run standing on sector `sector`'s objective battle, under Decapitation. */
function objectiveRun(sector: number): RunState {
  const run = newRun(SEED, 'class2', [], {}, [], undefined, 'decapitation', 'normal', 3);
  return { ...run, at: { sector, node: objectiveNode(run.map, sector)!.id }, next: 'battle' };
}

/** One event through the banner: what goes up now, what it queued, and the state it left. */
function say(w: World, ev: SimEvent, s: BannerState = bannerState(), goal: Parameters<typeof eventCall>[4] = null) {
  const queue: string[] = [];
  const now = eventCall(ev, w, s, queue, goal);
  return { now, queue, s };
}

describe('the status message', () => {
  it('paused: the key to resume, by the device last used', () => {
    const w = world();
    expect(statusMessage(w, facts({ paused: true }))).toBe('Paused - Esc to resume');
    setDevice('pad');
    expect(statusMessage(w, facts({ paused: true }))).toBe('Paused - Start to resume');
  });

  it('the reactor detonated: held off the field until the still is taken, then the death message', () => {
    const w = world();
    w.behemoth.destroyed = true;
    w.stats.blastKills = 7;
    expect(statusMessage(w, facts({ blastHeld: true }))).toBeNull();
    const head = `Reactor detonated\n${RUN.callsign} is lost\n7 destroyed in the blast`;
    expect(statusMessage(w, facts())).toBe(`${head}\nRun over after 0 battles won\nEnter - run summary`);
    expect(statusMessage(w, facts({ run: { ...RUN, battle: 1 } }))).toBe(`${head}\nRun over after 1 battle won\nEnter - run summary`);
    expect(statusMessage(w, facts({ run: { ...RUN, battle: 4 } }))).toBe(`${head}\nRun over after 4 battles won\nEnter - run summary`);
  });

  it('the death message: the last stand held, one wave and several', () => {
    const w = world();
    w.behemoth.destroyed = true;
    w.lastStand = { time: 41.7, wave: 1, nextWave: 0 };
    expect(statusMessage(w, facts())).toBe(`Reactor detonated\n${RUN.callsign} is lost\n0 destroyed in the blast\nHeld out 41s against 1 wave\nRun over after 0 battles won\nEnter - run summary`);
    w.lastStand = { time: 90, wave: 3, nextWave: 0 };
    expect(statusMessage(w, facts())).toContain('\nHeld out 90s against 3 waves\n');
  });

  it("the death message: an endless run's last line in place of the battles won", () => {
    const w = createWorld(endlessWorldOptions(3, 'class2', 324, 21, {}));
    w.behemoth.destroyed = true;
    expect(statusMessage(w, facts())).toBe(`Reactor detonated\n${RUN.callsign} is lost\n0 destroyed in the blast\n${endlessRunLine(w)}\nEnter - run summary`);
  });

  it('the death message: R restarts a practice run, and never shows on the pad', () => {
    const w = world();
    w.behemoth.destroyed = true;
    expect(statusMessage(w, facts({ real: false }))).toMatch(/\nEnter - run summary {3}R - restart$/);
    setDevice('pad');
    expect(statusMessage(w, facts({ real: false }))).toMatch(/\nA - run summary$/);
    expect(statusMessage(w, facts({ real: true }))).toMatch(/\nA - run summary$/);
  });

  it("extracted: the head by the run's next step and the sector objective", () => {
    const w = world();
    const out = (r: RunState) => statusMessage(w, facts({ won: r }));
    expect(out(won('won', { taken: true }))).toBe('Extracted\nDirective complete');
    expect(out(won('failed', { taken: false }))).toBe('Extracted\nDirective failed');
    expect(out(won('map', { taken: true }))).toBe('Extracted\nSector objective taken');
    expect(out(won('map', { taken: false, forfeit: 1240 }))).toBe('Extracted\nSector objective missed: -1240 salvage');
    expect(out(won('map', { taken: false }))).toBe('Extracted\nSector objective missed');
    expect(out(won('map', {}, 3))).toBe('Extracted\nBattle 3 won');
    expect(out(won('map', null, 3))).toBe('Extracted\nBattle 3 won');
  });

  it("extracted from a Pursuit: escaped while the Monolith lives, and the post's line", () => {
    const w = world('pursuit');
    const out = (o: BattleReport['objective']) => statusMessage(w, facts({ won: won('map', { objective: o }) }));
    expect(out({ mode: 'pursuit', destroyed: 0, total: 1, salvage: 0 })).toBe('Escaped the Monolith\nBattle 2 won\nCommand post missed: no bonus');
    w.objective.unpaid = true;
    expect(out({ mode: 'pursuit', destroyed: 0, total: 1 })).toBe('Escaped the Monolith\nBattle 2 won\nCommand post missed');
    w.objective.unpaid = false;
    w.monolith!.alive = false;
    expect(out({ mode: 'pursuit', destroyed: 1, total: 1, salvage: 300 })).toBe('Extracted\nBattle 2 won\nCommand post destroyed: +300');
    expect(out({ mode: 'pursuit', destroyed: 1, total: 1 })).toBe('Extracted\nBattle 2 won\nCommand post destroyed');
  });

  it('extracted: a share of the targets, with its figure and, in the run\'s last battle, without', () => {
    const w = world('chase');
    const out = (o: BattleReport['objective']) => statusMessage(w, facts({ won: won('map', { objective: o }) }));
    expect(out({ mode: 'chase', destroyed: 3, total: 5, salvage: 420 })).toBe('Extracted\nBattle 2 won\n3 of 5 haulers destroyed (60%): +420');
    expect(out({ mode: 'chase', destroyed: 3, total: 5 })).toBe('Extracted\nBattle 2 won\n3 of 5 haulers destroyed (60%)');
    // An Assault names no targets: the head alone.
    expect(statusMessage(world(), facts({ won: won('map', { objective: { mode: 'assault', destroyed: 0, total: 0 } }) }))).toBe('Extracted\nBattle 2 won');
  });

  it("extracted: the outro's commendation calls in their turn, after the extraction's own", () => {
    const w = world();
    const state = bannerState();
    state.outroCalls = ['First', 'Second'];
    const at = (outro: number) => statusMessage(w, facts({ won: won('map', {}), state, outro }));
    expect(at(OUTRO_TIME + 2 * BANNER_TIME)).toBe('Extracted\nBattle 2 won');
    expect(at(2 * BANNER_TIME + 0.01)).toBe('Extracted\nBattle 2 won');
    expect(at(2 * BANNER_TIME)).toBe('First');
    expect(at(BANNER_TIME + 0.01)).toBe('First');
    expect(at(BANNER_TIME)).toBe('Second');
    expect(at(0.5)).toBe('Second');
    expect(at(-0.1)).toBe('Extracted\nBattle 2 won');
  });

  it("the reactor's fuse: a blink, six times a second", () => {
    const w = world();
    w.behemoth.reactorFuse = 1;
    // Each sixth of a second, on and off.
    const shown = [0, 0.17, 0.34, 0.5, 0.67].map((t) => {
      w.time = t;
      return statusMessage(w, facts());
    });
    expect(shown).toEqual(['Reactor critical!', ' ', 'Reactor critical!', ' ', 'Reactor critical!']);
  });

  it("the drones' revive: 2.5 s of its call, over the banners", () => {
    const w = world();
    const state = bannerState();
    state.reviveShown = { at: 10, ok: true };
    state.alertShownAt = 10;
    w.time = 12.4;
    expect(statusMessage(w, facts({ state }))).toBe('Drones revived the treads\nGet moving!');
    w.time = 12.5;
    expect(statusMessage(w, facts({ state }))).toBe(alertBanner(w, state));
  });

  it("the revive's failure, in the last stand, for 2.5 s", () => {
    const w = world();
    w.behemoth.immobilized = true;
    w.lastStand = { time: 20, wave: 2, nextWave: 5 };
    const state = bannerState();
    state.reviveShown = { at: 18, ok: false };
    w.time = 20;
    expect(statusMessage(w, facts({ state }))).toBe('Drones lost - revive failed\nHold X - final protocol');
    w.time = 20.5;
    expect(statusMessage(w, facts({ state }))).toBe('Last stand - wave 2\nHold X - final protocol');
  });

  it('the cook-off: vented and not, for 3 s', () => {
    const w = world();
    const state = bannerState();
    state.cookOffShown = { at: 5, vented: true };
    w.time = 7.9;
    expect(statusMessage(w, facts({ state }))).toBe('Magazine cooked off\nBlowout panels vented it\nAll ammo lost');
    state.cookOffShown = { at: 5, vented: false };
    expect(statusMessage(w, facts({ state }))).toBe('Magazine cooked off!\nAll ammo lost');
    w.time = 8;
    expect(statusMessage(w, facts({ state }))).toBeNull();
  });

  it("the trailer's jettison: a bar of twelve as the key is held", () => {
    const w = withTrailer();
    const t = hitched(w.behemoth)!;
    t.jettisonHeld = TRAILER_MINE.jettisonHold / 2;
    expect(statusMessage(w, facts())).toBe('Jettison trailer\n######------');
    t.jettisonHeld = TRAILER_MINE.jettisonHold;
    expect(statusMessage(w, facts())).toBe('Jettison trailer\n############');
  });

  it('self-destruct: immobilized under the Monolith, or the reactor critical with no stand', () => {
    const p = world('pursuit');
    p.behemoth.immobilized = true;
    expect(statusMessage(p, facts())).toBe('Immobilized under the Monolith\nHold X - final protocol');
    const w = world();
    w.behemoth.immobilized = true;
    expect(statusMessage(w, facts())).toBe('Reactor critical\nHold X - final protocol');
  });

  it("self-destruct in the last stand: its first seconds, a wave incoming with its blink, the stand's wave line", () => {
    const w = world();
    w.behemoth.immobilized = true;
    w.lastStand = { time: 2.9, wave: 1, nextWave: 5 };
    expect(statusMessage(w, facts())).toBe('Immobilized - last stand\nHold X - final protocol');
    const state = bannerState();
    w.lastStand = { time: 10, wave: 2, nextWave: 5 };
    w.time = 20;
    state.waveShownAt = 18;
    expect(statusMessage(w, facts({ state }))).toBe('Wave 2 incoming\nHold X - final protocol');
    w.time = 20.2;
    expect(statusMessage(w, facts({ state }))).toBe(' \nHold X - final protocol');
    w.time = 20.5;
    expect(statusMessage(w, facts({ state }))).toBe('Last stand - wave 2\nHold X - final protocol');
  });

  it("self-destruct: the drones' work bar, and the hold's bar under it", () => {
    const w = withTrailer();
    w.behemoth.immobilized = true;
    w.lastStand = { time: 10, wave: 1, nextWave: 5 };
    const bay = hitched(w.behemoth)!.bays.find((b) => b?.def.kind === 'drones')!;
    if (bay.def.kind !== 'drones') throw new Error('no drone bay');
    w.revive = { work: bay.def.revive.work / 2 };
    expect(statusMessage(w, facts())).toBe('Immobilized - drones reviving\n######------\nHold X - final protocol');
    w.revive = { work: bay.def.revive.work * 2 };
    w.behemoth.selfDestructHeld = DETONATION.selfDestructHold / 4;
    expect(statusMessage(w, facts())).toBe('Immobilized - drones reviving\n############\nHold X - final protocol\n###---------');
  });

  it('otherwise the banners, in their order: the chaser, the objective, the alert, the condition', () => {
    const w = world('assault', { condition: 'night' });
    const state = bannerState();
    w.chaser.warning = { kind: 'siegeTank', left: 3 };
    state.alertShownAt = 0;
    const shown = { at: 0, text: 'The call' };
    // The objective's call at 0 puts the condition's back to 3 s; with none, it is called at once.
    expect(statusMessage(w, facts({ state, shown }))).toBe(`${ENEMIES.siegeTank.name} closing\nToo long on the brake`);
    w.chaser.warning = null;
    expect(statusMessage(w, facts({ state, shown }))).toBe('The call');
    expect(statusMessage(w, facts({ state }))).toBe(`Enemy reinforcements\nWave ${w.encounter.alert.wave}`);
    state.alertShownAt = null;
    expect(statusMessage(w, facts({ state }))).toBe('Night\nHold fire to stay dark');
    w.time = 3;
    expect(statusMessage(w, facts({ state }))).toBeNull();
  });
});

describe('the banners under the message', () => {
  it('the condition at the start: its name and words for 3 s, after the opening call if there is one', () => {
    const w = world('assault', { condition: 'storm' });
    const name = conditionName('storm', w.terrain.recipe.biome);
    const state = bannerState();
    expect(conditionBanner(w, null, state)).toBe(`${name}\nSqualls closing in`);
    w.time = 2.99;
    expect(conditionBanner(w, null, state)).toBe(`${name}\nSqualls closing in`);
    w.time = 3;
    expect(conditionBanner(w, null, state)).toBeNull();
    const opening = { at: 0, text: 'Assault' };
    w.time = 2.99;
    expect(conditionBanner(w, opening, state)).toBeNull();
    w.time = 3;
    expect(conditionBanner(w, opening, state)).toBe(`${name}\nSqualls closing in`);
    w.time = 6;
    expect(conditionBanner(w, opening, state)).toBeNull();
  });

  it("the condition put back by the Monolith's entrance", () => {
    const w = world('assault', { condition: 'storm' });
    const state = bannerState();
    state.conditionAt = 5;
    w.time = 4.9;
    expect(conditionBanner(w, { at: 0, text: 'x' }, state)).toBeNull();
    w.time = 5;
    expect(conditionBanner(w, { at: 0, text: 'x' }, state)).not.toBeNull();
    w.time = 8;
    expect(conditionBanner(w, { at: 0, text: 'x' }, state)).toBeNull();
  });

  it("night's own words, without its name over them", () => {
    expect(conditionBanner(world('assault', { condition: 'night' }), null, bannerState())).toBe(CONDITIONS.night.banner);
    expect(CONDITIONS.night.banner).toBe('Night\nHold fire to stay dark');
  });

  it('a squall building, for 2.5 s: sight closing in, or with lightning the glow to steer off', () => {
    for (const [id, words] of [
      ['storm', 'Sight closing in'],
      ['thunderstorm', 'Steer off the glow'],
    ] as [ConditionId, string][]) {
      const w = world('assault', { condition: id });
      const state = bannerState();
      state.squallShownAt = 10;
      w.time = 12.4;
      expect(conditionBanner(w, null, state), id).toBe(`${conditionName(id, w.terrain.recipe.biome)}: squall\n${words}`);
      w.time = 12.5;
      expect(conditionBanner(w, null, state), id).toBeNull();
    }
  });

  it('no condition banner in a last stand, after extraction, or in a clear battle', () => {
    const w = world('assault', { condition: 'night' });
    w.lastStand = { time: 0, wave: 0, nextWave: 5 };
    expect(conditionBanner(w, null, bannerState())).toBeNull();
    w.lastStand = null;
    w.extractedAt = 0;
    expect(conditionBanner(w, null, bannerState())).toBeNull();
    expect(conditionBanner(world(), null, bannerState())).toBeNull();
  });

  it("the objective's call holds for 3 s, and not in a last stand or after extraction", () => {
    const w = world();
    const shown = { at: 10, text: 'Gun destroyed' };
    w.time = 13;
    expect(objectiveBanner(w, shown)).toBe('Gun destroyed');
    w.time = 13.01;
    expect(objectiveBanner(w, shown)).toBeNull();
    w.time = 11;
    expect(objectiveBanner(w, null)).toBeNull();
    w.extractedAt = 11;
    expect(objectiveBanner(w, shown)).toBeNull();
    w.extractedAt = null;
    w.lastStand = { time: 0, wave: 0, nextWave: 5 };
    expect(objectiveBanner(w, shown)).toBeNull();
  });

  it("the alert's wave, for 2.5 s", () => {
    const w = world();
    const state = bannerState();
    expect(alertBanner(w, state)).toBeNull();
    state.alertShownAt = 10;
    w.encounter.alert.wave = 4;
    w.time = 12.5;
    expect(alertBanner(w, state)).toBe('Enemy reinforcements\nWave 4');
    w.time = 12.6;
    expect(alertBanner(w, state)).toBeNull();
    w.time = 11;
    w.lastStand = { time: 0, wave: 0, nextWave: 5 };
    expect(alertBanner(w, state)).toBeNull();
  });

  it("the chaser's banner while its warning is up, naming the kind", () => {
    const w = world();
    expect(chaserBanner(w)).toBeNull();
    w.chaser.warning = { kind: 'siegeTank', left: 3 };
    expect(chaserBanner(w)).toBe(`${ENEMIES.siegeTank.name} closing\nToo long on the brake`);
  });

  it("the message sits at the top of the field with a banner up or in a last stand, not paused or once the reactor's gone", () => {
    const w = world();
    const state = bannerState();
    expect(messageOnTop(w, false, null, state)).toBe(false);
    expect(messageOnTop(w, false, { at: 0, text: 'x' }, state)).toBe(true);
    expect(messageOnTop(w, true, { at: 0, text: 'x' }, state)).toBe(false);
    w.lastStand = { time: 10, wave: 1, nextWave: 5 };
    expect(messageOnTop(w, false, null, state)).toBe(true);
    w.behemoth.destroyed = true;
    expect(messageOnTop(w, false, null, state)).toBe(false);
    const c = world('assault', { condition: 'night' });
    expect(messageOnTop(c, false, null, state)).toBe(true);
    const a = world();
    state.alertShownAt = 0;
    expect(messageOnTop(a, false, null, state)).toBe(true);
    const k = world();
    k.chaser.warning = { kind: 'siegeTank', left: 3 };
    expect(messageOnTop(k, false, null, bannerState())).toBe(true);
  });
});

describe('the objective call', () => {
  it("a Pursuit's post: destroyed, paid and unpaid; escaped; missed", () => {
    const w = tally(world('pursuit'), { destroyed: 1 });
    const bonus = objectiveBonus(w.objective, w.salvageScale);
    expect(bonus).toBeGreaterThan(0);
    expect(objectiveCall(w, null, 'destroyed', true, 'mobilePost')).toBe(`Command post destroyed: +${bonus}\nThe Monolith destroys itself`);
    expect(objectiveCall(w, null, 'destroyed', true, 'commandPost')).toBe(`Command post destroyed: +${bonus}\nThe Monolith destroys itself`);
    w.objective.unpaid = true;
    expect(objectiveCall(w, null, 'destroyed', true, 'mobilePost')).toBe('Command post destroyed\nThe Monolith destroys itself');
    w.objective.command!.mobile = { state: 'escaped' };
    expect(objectiveCall(w, null, 'lost', true, 'mobilePost')).toBe('Mobile command post escaped\nThe Monolith keeps coming: make for the extraction line');
    w.objective.command!.mobile = { state: 'running' };
    expect(objectiveCall(w, null, 'lost', true, 'mobilePost')).toBe('Command post missed\nThe Monolith keeps coming: make for the extraction line');
  });

  it('the command post behind a wall: destroyed and bypassed', () => {
    const w = world('breach', {}, { command: true });
    expect(objectiveCall(w, null, 'destroyed', true, 'commandPost')).toBe('Command post destroyed\nReinforcements cut off');
    expect(objectiveCall(w, null, 'lost', true, 'commandPost')).toBe('Command post bypassed\nObjective missed');
  });

  it('the mobile command post: destroyed, escaped, bypassed', () => {
    const w = world('breach', {}, { command: true, mobile: true });
    expect(objectiveCall(w, null, 'destroyed', true, 'mobilePost')).toBe('Mobile command post destroyed\nReinforcements cut off');
    w.objective.command!.mobile = { state: 'escaped' };
    expect(objectiveCall(w, null, 'lost', true, 'mobilePost')).toBe('Mobile command post escaped\nObjective missed');
    w.objective.command!.mobile = { state: 'running' };
    expect(objectiveCall(w, null, 'lost', true, 'mobilePost')).toBe('Mobile command post bypassed\nObjective missed');
  });

  it("Interdiction's share of the convoy: the moment it's taken, and only that one", () => {
    const share = { kind: 'share' as const, share: 0.6 };
    const w = tally(world('chase'), { total: 5, destroyed: 3, lost: 0 });
    expect(objectiveCall(w, share, 'destroyed', false, 'hauler' as EnemyId)).toBe('Convoy stopped\nObjective taken - 2 haulers left');
    tally(w, { lost: 1 });
    expect(objectiveCall(w, share, 'destroyed', false, 'hauler' as EnemyId)).toBe('Convoy stopped\nObjective taken - 1 hauler left');
    // Without the Directive's share, or once the battle's done, or past it: the usual call.
    const bonus = objectiveBonus(w.objective, w.salvageScale);
    expect(objectiveCall(w, null, 'destroyed', false, 'hauler' as EnemyId)).toBe(`Hauler destroyed - 60%\n+${bonus} salvage - 1 hauler left`);
    tally(w, { destroyed: 4, lost: 0 });
    expect(objectiveCall(w, share, 'destroyed', false, 'hauler' as EnemyId)).toBe(`Hauler destroyed - 80%\n+${objectiveBonus(w.objective, w.salvageScale)} salvage - 1 hauler left`);
  });

  it("Intercept: an engine through, one left and several; the train through, paid and unpaid", () => {
    const w = tally(world('intercept'), { total: 3, destroyed: 1, lost: 1 });
    expect(objectiveCall(w, null, 'lost', false, 'trainEngine' as EnemyId)).toBe('An engine got through\n1 engine left on the field');
    tally(w, { lost: 0, destroyed: 0, total: 3 });
    tally(w, { lost: 1 });
    expect(objectiveCall(w, null, 'lost', false, 'trainEngine' as EnemyId)).toBe('An engine got through\n2 engines left on the field');
    tally(w, { destroyed: 1, lost: 2 });
    expect(objectiveCall(w, null, 'lost', true, 'trainEngine' as EnemyId)).toBe(`The train got through\n1 of 3 engines destroyed: +${objectiveBonus(w.objective, w.salvageScale)}`);
    w.objective.unpaid = true;
    expect(objectiveCall(w, null, 'lost', true, 'trainEngine' as EnemyId)).toBe('The train got through\n1 of 3 engines destroyed');
  });

  it('Intercept: an engine destroyed or stranded, one or several; the last one, paid and unpaid', () => {
    const w = tally(world('intercept'), { total: 3, destroyed: 1, lost: 0 });
    const bonus = () => objectiveBonus(w.objective, w.salvageScale);
    expect(objectiveCall(w, null, 'destroyed', false, 'trainEngine' as EnemyId)).toBe(`Engine destroyed - 33%\n+${bonus()} salvage - the train slows`);
    expect(objectiveCall(w, null, 'destroyed', false, 'trainEngine' as EnemyId, 1)).toBe(`Engine stranded - 33%\n+${bonus()} salvage - the train slows`);
    tally(w, { destroyed: 2 });
    expect(objectiveCall(w, null, 'destroyed', false, 'trainEngine' as EnemyId, 2)).toBe(`2 engines stranded - 67%\n+${bonus()} salvage - the train slows`);
    tally(w, { destroyed: 3 });
    expect(objectiveCall(w, null, 'destroyed', true, 'trainEngine' as EnemyId)).toBe(`Last engine destroyed - 100%\nThe train is stopped: +${bonus()}`);
    expect(objectiveCall(w, null, 'destroyed', true, 'trainEngine' as EnemyId, 1)).toBe(`Engine stranded - 100%\nThe train is stopped: +${bonus()}`);
    expect(objectiveCall(w, null, 'destroyed', true, 'trainEngine' as EnemyId, 2)).toBe(`2 engines stranded - 100%\nThe train is stopped: +${bonus()}`);
    w.objective.unpaid = true;
    expect(objectiveCall(w, null, 'destroyed', true, 'trainEngine' as EnemyId)).toBe('Last engine destroyed - 100%\nThe train is stopped');
    tally(w, { destroyed: 1 });
    expect(objectiveCall(w, null, 'destroyed', false, 'trainEngine' as EnemyId)).toBe('Engine destroyed - 33%\nThe train slows');
  });

  it("done: every mode's complete line, paid and unpaid", () => {
    for (const [mode, line] of [
      ['gauntlet', 'Line cleared - 100%\nEvery raider destroyed'],
      ['breach', 'Fortress breached - 100%\nEvery gun silenced'],
      ['chase', 'Convoy destroyed - 100%\nNothing got away'],
    ] as [BattleModeId, string][]) {
      const w = tally(world(mode), { total: 4, destroyed: 4, lost: 0 });
      expect(objectiveCall(w, null, 'destroyed', true, 'x' as EnemyId), mode).toBe(`${line}: +${objectiveBonus(w.objective, w.salvageScale)}`);
      w.objective.unpaid = true;
      expect(objectiveCall(w, null, 'destroyed', true, 'x' as EnemyId), mode).toBe(line);
    }
  });

  it('done short of all: the part destroyed with its salvage, or none destroyed', () => {
    for (const [mode, whole, names] of [
      ['breach', 'Fortress', 'guns'],
      ['gauntlet', 'Raiders', 'raiders'],
      ['chase', 'Convoy', 'haulers'],
    ] as [BattleModeId, string, string][]) {
      const w = tally(world(mode), { total: 4, destroyed: 2, lost: 2 });
      expect(objectiveCall(w, null, 'lost', true, 'x' as EnemyId), mode).toBe(`${whole} 50% destroyed\n+${objectiveBonus(w.objective, w.salvageScale)} salvage`);
      w.objective.unpaid = true;
      expect(objectiveCall(w, null, 'lost', true, 'x' as EnemyId), mode).toBe(`${whole} 50% destroyed`);
      tally(w, { destroyed: 0, lost: 4 });
      expect(objectiveCall(w, null, 'lost', true, 'x' as EnemyId), mode).toBe(`Objective failed\nNo ${names} destroyed`);
    }
  });

  it('each target down, one and several left, paid and unpaid', () => {
    const w = tally(world('breach'), { total: 4, destroyed: 1, lost: 0 });
    expect(objectiveCall(w, null, 'destroyed', false, 'x' as EnemyId)).toBe(`Gun destroyed - 25%\n+${objectiveBonus(w.objective, w.salvageScale)} salvage - 3 guns left`);
    tally(w, { destroyed: 3 });
    expect(objectiveCall(w, null, 'destroyed', false, 'x' as EnemyId)).toBe(`Gun destroyed - 75%\n+${objectiveBonus(w.objective, w.salvageScale)} salvage - 1 gun left`);
    w.objective.unpaid = true;
    expect(objectiveCall(w, null, 'destroyed', false, 'x' as EnemyId)).toBe('Gun destroyed - 75%\n1 gun left');
    // A mode that names no targets calls them targets.
    const a = tally(world(), { total: 2, destroyed: 1, lost: 0 });
    expect(objectiveCall(a, null, 'destroyed', false, 'x' as EnemyId)).toBe(`Target destroyed - 50%\n+${objectiveBonus(a.objective, a.salvageScale)} salvage - 1 target left`);
  });

  it('each target got away (a convoy, the raiders) or left behind (the rest), one and several left', () => {
    expect(objectiveCall(tally(world('chase'), { total: 5, destroyed: 1, lost: 1 }), null, 'lost', false, 'x' as EnemyId)).toBe('A hauler got away\n3 haulers left');
    expect(objectiveCall(tally(world('gauntlet'), { total: 3, destroyed: 1, lost: 1 }), null, 'lost', false, 'x' as EnemyId)).toBe('A raider got away\n1 raider left');
    expect(objectiveCall(tally(world('breach'), { total: 4, destroyed: 1, lost: 1 }), null, 'lost', false, 'x' as EnemyId)).toBe('A gun left behind\n2 guns left');
  });
});

describe('what each event says', () => {
  it('an event with nothing to say says nothing and notes nothing', () => {
    const w = world();
    const r = say(w, { type: 'fire', owner: 'player', weapon: 'mainGun' as never, x: 0, y: 0, angle: 0 });
    expect(r).toEqual({ now: null, queue: [], s: bannerState() });
  });

  it("the moments: the cook-off, the drones' revive and its failure, a wave that brought units, the alert, a squall building", () => {
    const w = world();
    w.time = 12;
    expect(say(w, { type: 'cookOff', damage: 10, vented: true }).s.cookOffShown).toEqual({ at: 12, vented: true });
    expect(say(w, { type: 'revived', x: 0, y: 0 }).s.reviveShown).toEqual({ at: 12, ok: true });
    expect(say(w, { type: 'reviveFailed' }).s.reviveShown).toEqual({ at: 12, ok: false });
    expect(say(w, { type: 'wave', wave: 2, units: 3 }).s.waveShownAt).toBe(12);
    expect(say(w, { type: 'wave', wave: 2, units: 0 }).s.waveShownAt).toBeNull();
    expect(say(w, { type: 'alert', wave: 2 }).s.alertShownAt).toBe(12);
    expect(say(w, { type: 'squall', rising: true }).s.squallShownAt).toBe(12);
    expect(say(w, { type: 'squall', rising: false }).s.squallShownAt).toBeNull();
    for (const ev of [{ type: 'cookOff', damage: 10, vented: true }, { type: 'wave', wave: 2, units: 3 }, { type: 'alert', wave: 2 }, { type: 'squall', rising: true }] as SimEvent[]) {
      const r = say(w, ev);
      expect([r.now, r.queue], ev.type).toEqual([null, []]);
    }
  });

  it("the Monolith's heavy rocket: called the first time only; a lighter barrage not at all", () => {
    const w = world('pursuit');
    const s = bannerState();
    const ev = (heavy?: true): SimEvent => ({ type: 'barrage', x: 0, y: 0, radius: 30, flight: 2, ...(heavy && { heavy }) });
    expect(say(w, ev(), s).now).toBeNull();
    expect(s.rocketCalled).toBe(false);
    expect(say(w, ev(true), s).now).toBe('Heavy rocket inbound\nGet clear of its mark');
    expect(s.rocketCalled).toBe(true);
    expect(say(w, ev(true), s).now).toBeNull();
  });

  it("the Monolith's end: called on its own only when its post wasn't the cause", () => {
    const w = world('pursuit');
    const ev: SimEvent = { type: 'monolithDestroyed', x: 0, y: 0 };
    expect(say(w, ev).now).toBe('The Monolith destroys itself');
    w.objective.command!.state = 'destroyed';
    expect(say(w, ev).now).toBeNull();
  });

  it("an objective event: the objective's call, with the Directive's goal", () => {
    const w = tally(world('chase'), { total: 5, destroyed: 3, lost: 0 });
    const ev: SimEvent = { type: 'objective', what: 'destroyed', enemy: 'x' as EnemyId, x: 0, y: 0, done: false };
    expect(say(w, ev, bannerState(), { kind: 'share', share: 0.6 }).now).toBe('Convoy stopped\nObjective taken - 2 haulers left');
    expect(say(w, ev).now).toBe(objectiveCall(w, null, 'destroyed', false, 'x' as EnemyId));
    const intercept = tally(world('intercept'), { total: 3, destroyed: 3, lost: 0 });
    expect(say(intercept, { ...ev, done: true, stranded: 2 }).now).toBe(`2 engines stranded - 100%\nThe train is stopped: +${objectiveBonus(intercept.objective, intercept.salvageScale)}`);
  });

  it('a supply line: what it gave, at once', () => {
    const r = say(world(), { type: 'supplyLine', line: 4, x: 20070, rearmed: 3, repaired: 7, threat: 7.95, doctrine: 'armoredFist' });
    expect(r.now).toBe('Supply line 4\nRearmed, 7 parts repaired\nAhead: armored fist');
  });

  it("the city's railway gun, a trial passed, and a sighting wait in the queue, in event order", () => {
    const w = world();
    const s = bannerState();
    const queue: string[] = [];
    const trial = TRIAL_IDS[0]!;
    const spotted = (Object.keys(ENEMIES) as EnemyId[]).find((id) => ENEMIES[id].callout)!;
    const quiet = (Object.keys(ENEMIES) as EnemyId[]).find((id) => !ENEMIES[id].callout)!;
    for (const ev of [
      { type: 'cityGun', x: 0, y: 0 },
      { type: 'trialPassed', weapon: trial },
      { type: 'sighted', enemy: spotted, x: 0, y: 0 },
      { type: 'sighted', enemy: quiet, x: 0, y: 0 },
    ] as SimEvent[]) {
      expect(eventCall(ev, w, s, queue, null), ev.type).toBeNull();
    }
    expect(queue).toEqual(['Railway gun up the line\nWatch the red rings', `Field trial passed\n${WEAPONS[trial].name} authorized`, ENEMIES[spotted].callout!.text, ENEMIES[quiet].name]);
  });

  it('the first unit of a generation above Gen 1: its banner in the spec’s words, two lines, waiting in the queue as a sighting does', () => {
    const w = world();
    const s = bannerState();
    const queue: string[] = [];
    for (const gen of [2, 3] as const) expect(eventCall({ type: 'genSighted', gen }, w, s, queue, null)).toBeNull();
    expect(queue).toEqual(['Gen 2 units\nTougher, and they hit harder. The enemy can field fewer of them.', 'Gen 3 units\nTougher, and they hit harder. The enemy can field fewer of them.']);
    for (const call of queue) expect(call.split('\n')).toHaveLength(2);
  });

  it("the armored train's calls, by their flags", () => {
    const w = world();
    const at = { x: 0, y: 0 };
    const now = (ev: SimEvent) => say(w, ev).now;
    expect(now({ type: 'trainStart', ...at, engines: 3, gun: false })).toBe('Armored train ahead\nDestroy its 3 engines');
    expect(now({ type: 'trainStart', ...at, engines: 2, gun: true })).toBe('Armored train ahead\nDestroy its 2 engines\nRailway gun: watch the red rings');
    expect(now({ type: 'trainStrike', ...at, raid: false, blast: 30 })).toBe('An engine blows up against the hull\nGet clear of the pileup');
    expect(now({ type: 'trainStrike', ...at, raid: false, blast: null })).toBe('Rammed by the train\nGet off the track');
    expect(now({ type: 'unmask', id: 1, ...at, heading: 0, side: 1 })).toBe('Ambush\nA boxcar drops its sides: guns');
    expect(now({ type: 'trainAbandoned', ...at, cars: 1 })).toBe('1 car abandoned behind the wreck\nScuttling charges set: get clear');
    expect(now({ type: 'trainAbandoned', ...at, cars: 3 })).toBe('3 cars abandoned behind the wreck\nScuttling charges set: get clear');
    expect(now({ type: 'trainBroken', ...at, heading: 0, behind: 0 })).toBeNull();
    expect(now({ type: 'trainBroken', ...at, heading: 0, behind: 1 })).toBe('The train is cut in two\n1 car piles into the wreck');
    expect(now({ type: 'trainBroken', ...at, heading: 0, behind: 2 })).toBe('The train is cut in two\n2 cars pile into the wreck');
    expect(now({ type: 'trainDerail', ...at, heading: 0, first: false, sunk: false })).toBeNull();
    expect(now({ type: 'trainDerail', ...at, heading: 0, first: true, sunk: true })).toBe('The bridge is down\nThe train goes into the river');
    expect(now({ type: 'trainDerail', ...at, heading: 0, first: true, sunk: false })).toBe('Track cut\nThe train is coming off the rails');
    expect(now({ type: 'trainTunnel', ...at, raid: true })).toBeNull();
    expect(now({ type: 'trainTunnel', ...at, raid: false })).toBe('The train is in a tunnel\nIt comes out on your other side');
    expect(now({ type: 'raidsOver', ...at })).toBe('The line is quiet\nMake for the extraction line');
  });

  it('an attack train behind: which track, beside an armored train, or coming up the line', () => {
    const at = { x: 0, y: 0 };
    expect(say(world('gauntlet'), { type: 'trainRaid', ...at, track: 1, cars: 2 }).now).toBe('Attack train behind\nComing up the line');
    const w = world('intercept');
    expect(w.train?.main).toBe(true);
    expect(say(w, { type: 'trainRaid', ...at, track: 1, cars: 2 }).now).toBe('Attack train behind\nOn the far track');
    expect(say(w, { type: 'trainRaid', ...at, track: 0, cars: 2 }).now).toBe('Attack train behind\nOn the near track');
  });

  it('the train stopped: derailed or stopped, its salvage, or none in the last battle', () => {
    const w = tally(world('intercept'), { total: 3, destroyed: 2 });
    expect(say(w, { type: 'trainStopped', x: 0, y: 0, derailed: true }).now).toBe(`Train derailed - objective taken\n+${objectiveBonus(w.objective, w.salvageScale)} salvage - make for the extraction line`);
    w.objective.unpaid = true;
    expect(say(w, { type: 'trainStopped', x: 0, y: 0, derailed: false }).now).toBe('Train stopped - objective taken\nMake for the extraction line');
  });

  it("the convoy scattering, the battle's post pulling out (not another's), a command jeep lost", () => {
    const w = world();
    expect(say(w, { type: 'convoyAlarm', x: 0, y: 0 }).now).toBe('The convoy scatters');
    expect(say(w, { type: 'postRunning', id: 1, x: 0, y: 0, objective: true }).now).toBe('Command post on the move\nRun it down before it escapes');
    expect(say(w, { type: 'postRunning', id: 1, x: 0, y: 0, objective: false }).now).toBeNull();
    expect(say(w, { type: 'commandLost', id: 1, x: 0, y: 0 }).now).toBe('Command jeep destroyed\nTheir fire slows');
  });

  it("sappers: boarders and a charge set name the part; only the first charge laid ahead is called", () => {
    const w = world();
    const mount = w.behemoth.hardpoints[0]!.slot;
    expect(say(w, { type: 'boarded', id: 1, component: 'reactor', x: 0, y: 0 }).now).toBe('Boarders on the hull\nReactor');
    expect(say(w, { type: 'boarded', id: 1, component: mount.id, x: 0, y: 0 }).now).toBe(`Boarders on the hull\n${mount.name}`);
    expect(say(w, { type: 'chargeSet', id: 1, component: 'sensors', x: 0, y: 0, fuse: 7.6 }).now).toBe('Charge set\nSensors: blast in 8 s');
    expect(say(w, { type: 'chargeLaid', id: 1, charge: 2, x: 0, y: 0, first: true }).now).toBe('Charge laid ahead\nSteer round it or shoot it');
    expect(say(w, { type: 'chargeLaid', id: 1, charge: 3, x: 0, y: 0 }).now).toBeNull();
  });

  it("the first trench in view: what it is and the answer to it (the sim sends it once a battle)", () => {
    const { now, queue } = say(world(), { type: 'trenchSighted' });
    expect(now).toBe("Trenches\nTroops in them can't be crushed. Shell them or burn them out.");
    expect(queue).toEqual([]);
  });

  it('the first overpass in view: what it is and the answer to it (the sim sends it once ever)', () => {
    const { now, queue } = say(world(), { type: 'overpassSighted' });
    expect(now).toBe('Overpass\nShoot it out or ram it down');
    expect(queue).toEqual([]);
  });

  it("a part's name: a mount by its slot's, the reactor and sensors by theirs, anything else by its id", () => {
    const b = world().behemoth;
    expect(b.hardpoints.map((h) => partName(b, h.slot.id))).toEqual(b.hardpoints.map((h) => h.slot.name));
    expect(partName(b, 'reactor')).toBe('Reactor');
    expect(partName(b, 'sensors')).toBe('Sensors');
    expect(partName(b, 'magazine')).toBe('magazine');
  });
});

describe('the queue', () => {
  it('the next call waits until the one shown has held its time; with none shown it goes up at once', () => {
    const w = world();
    const queue = ['First', 'Second'];
    w.time = 13;
    expect(nextCall(w, { at: 10, text: 'x' }, queue)).toBeNull();
    expect(queue).toEqual(['First', 'Second']);
    w.time = 13.01;
    expect(nextCall(w, { at: 10, text: 'x' }, queue)).toBe('First');
    expect(nextCall(w, null, queue)).toBe('Second');
    expect(nextCall(w, null, queue)).toBeNull();
  });

  it("the outro carries the record's own calls waiting and those the end earned, only when the run goes on to the map", () => {
    const [a, b] = COMMENDATION_IDS;
    const trial = TRIAL_IDS[0]!;
    const queue = [commendationCall(a!), 'Light tanks\nFast: they circle for your flanks', passedCall(trial)];
    const s = bannerState();
    expect(startOutro(s, queue, [b!], 'map')).toBe(OUTRO_TIME + 3 * BANNER_TIME);
    expect(s.outroCalls).toEqual([commendationCall(a!), passedCall(trial), commendationCall(b!)]);
    expect(OUTRO_TIME).toBe(2.5);
    for (const next of ['won', 'failed'] as const) {
      expect(startOutro(s, queue, [b!], next)).toBe(OUTRO_TIME);
      expect(s.outroCalls).toEqual([]);
    }
    expect(startOutro(s, [], [], 'map')).toBe(2.5);
  });

  it("a new start keeps only the discoveries' calls: no commendation's, trial's, or trial passed", () => {
    const trial = TRIAL_IDS[0]!;
    expect(carriedCalls([commendationCall(COMMENDATION_IDS[0]!), trialCall(trial), 'Light tanks\nFast', passedCall(trial), 'Railway gun up the line\nWatch the red rings'])).toEqual([
      'Light tanks\nFast',
      'Railway gun up the line\nWatch the red rings',
    ]);
  });

  it('the caught call: not on an immobilized hull, at most once in its gap, again after it', () => {
    const w = world('pursuit');
    const s = bannerState();
    const m = w.monolith!;
    m.caught = true;
    w.time = 10;
    expect(caughtCall(w, s)).toBe('The Monolith has you\nSpeed up to break free');
    expect(s.caughtShownAt).toBe(10);
    w.time = 11;
    expect(caughtCall(w, s)).toBeNull();
    m.caught = false;
    expect(caughtCall(w, s)).toBeNull();
    m.caught = true;
    w.time = 16;
    expect(caughtCall(w, s)).toBeNull();
    m.caught = false;
    caughtCall(w, s);
    m.caught = true;
    w.time = 16.01;
    expect(caughtCall(w, s)).toBe('The Monolith has you\nSpeed up to break free');
    m.caught = false;
    caughtCall(w, s);
    w.behemoth.immobilized = true;
    m.caught = true;
    w.time = 30;
    expect(caughtCall(w, s)).toBeNull();
    expect(s.wasCaught).toBe(false);
  });
});

describe('the Monolith on screen', () => {
  it('its prow back in the frame, while it lives and the hull does', () => {
    const w = world('pursuit');
    const s = bannerState();
    expect(monolithCall(w, s, false, true)).toBeNull();
    expect(monolithCall(w, s, true, true)).toBe('Monolith closing in\nSpeed up to pull away');
    w.behemoth.destroyed = true;
    expect(monolithCall(w, s, true, true)).toBeNull();
    w.behemoth.destroyed = false;
    w.monolith!.alive = false;
    expect(monolithCall(w, s, true, true)).toBeNull();
  });

  it("its entrance: the withheld call, once, and the condition's call put back after it if not made yet", () => {
    const w = world('pursuit');
    const s = bannerState();
    s.withheld = 'The Monolith is behind you\nOutrun it: destroy its command post ahead';
    w.time = 1;
    expect(monolithCall(w, s, false, false)).toBeNull();
    expect(s.withheld).not.toBeNull();
    expect(monolithCall(w, s, true, true)).toBe('The Monolith is behind you\nOutrun it: destroy its command post ahead');
    expect(s.withheld).toBeNull();
    expect(s.conditionAt).toBe(1 + BANNER_TIME);
    expect(monolithCall(w, s, false, true)).toBeNull();
    const late = bannerState();
    late.withheld = 'x';
    w.time = BANNER_TIME;
    expect(monolithCall(w, late, false, true)).toBe('x');
    expect(late.conditionAt).toBeNull();
  });
});

describe('the opening calls', () => {
  const open = (w: World, run: RunState = RUN, objectiveBattle = false, shown: BattleModeId = w.objective.mode) => {
    const s = bannerState();
    const queue: string[] = [];
    return { call: openingCall(w, { run, objectiveBattle, shown }, s, queue), withheld: s.withheld, queue };
  };

  it("a plain Assault has none; a mode with targets names its goal", () => {
    expect(open(world())).toEqual({ call: null, withheld: null, queue: [] });
    expect(open(world('breach')).call).toBe('Breach\nDestroy the fortress guns, then exit');
    expect(open(world('chase')).call).toBe('Chase\nRun down the convoy before it escapes');
  });

  it("a Pursuit names what's behind", () => {
    expect(open(world('pursuit'))).toEqual({ call: 'The Monolith is behind you\nOutrun it: destroy its command post ahead', withheld: null, queue: [] });
  });

  it("a sector's objective battle: its head and the Directive's ask, with the Monolith or without", () => {
    expect(open(world('breach', {}, { command: true }), objectiveRun(0), true).call).toBe('Sector 1 objective\nDestroy the command post');
    expect(open(world('breach', {}, { command: true, mobile: true }), objectiveRun(1), true).call).toBe('Sector 2 objective\nDestroy the mobile command post');
    expect(open(world('pursuit'), objectiveRun(2), true).call).toBe('Final objective: the Monolith is behind you\nOutrun it: destroy the high command ahead');
  });

  it('a Pursuit before the Monolith is identified: opens as its Directive would, its own call held back', () => {
    expect(open(world('pursuit'), RUN, false, 'breach')).toEqual({ call: 'Breach\nDestroy the command post ahead', withheld: 'The Monolith is behind you\nOutrun it: destroy its command post ahead', queue: [] });
    expect(open(world('pursuit'), objectiveRun(2), true, 'breach')).toEqual({
      call: 'Final objective\nDestroy the mobile command post',
      withheld: 'Final objective: the Monolith is behind you\nOutrun it: destroy the high command ahead',
      queue: [],
    });
  });

  it('No extraction, from line 0 and from a later line', () => {
    expect(open(createWorld(endlessWorldOptions(3, 'class2', 324, 21, {}))).call).toBe('No extraction\nA supply line every 2,500 m');
    expect(open(createWorld(endlessWorldOptions(3, 'class2', 324, 21, { startLine: 3 }))).call).toBe('No extraction: from supply line 3\nA supply line every 2,500 m');
  });

  it("a weapon on trial: its goal queued after the battle's own call", () => {
    const weapon = TRIAL_IDS[0]!;
    const r = open(world('breach', { trial: { weapon, have: 0 } }));
    expect(r.call).toBe('Breach\nDestroy the fortress guns, then exit');
    expect(r.queue).toEqual([`On trial: ${WEAPONS[weapon].name}\n${TRIALS[weapon]!.ask}`]);
    expect(r.queue).toEqual([trialCall(weapon)]);
  });
});

describe("the scrambler's warning (SPEC §7.15), on a line of its own", () => {
  /** A battle with one scrambler put down where it has the hull, taking its lock. */
  const locking = (): World => {
    const w = world();
    w.encounter.off = true;
    w.enemies = [];
    devScrambler(w);
    return w;
  };
  /** Its lock taken hold of: the controls switched. */
  const held = (w: World): World => {
    for (const e of w.enemies) if (e.ai.scrambler) e.ai.scrambler = { lock: e.def.scrambler!.warning, held: true };
    w.switched = true;
    return w;
  };

  it('none with no scrambler, nor with one taking no lock', () => {
    expect(scramblerWarning(world())).toBeNull();
    const w = locking();
    w.enemies[0]!.ai.scrambler!.lock = null;
    expect(scramblerWarning(w)).toBeNull();
  });

  it('SCRAMBLER LOCKING while one takes its lock and the controls are the player\'s own', () => {
    const w = locking();
    expect(w.switched ?? false).toBe(false);
    for (const t of [0, 0.2, 0.4, 0.45]) {
      w.time = t;
      expect(scramblerWarning(w)).toBe('SCRAMBLER LOCKING');
    }
  });

  it('CONTROLS SWITCHED, blinking, for as long as the controls are switched, and alone while another takes its lock', () => {
    const w = held(locking());
    const other = w.enemies[0]!;
    w.enemies.push({ ...other, id: 99, ai: { ...other.ai, scrambler: { lock: 0.3, held: false } } });
    const seen = new Set<string | null>();
    for (let t = 0; t < 2; t += 0.05) {
      w.time = t;
      const said = scramblerWarning(w);
      seen.add(said);
      expect(said).toBe(t % SWITCHED_BLINK.period < SWITCHED_BLINK.on ? 'CONTROLS SWITCHED' : null);
    }
    expect([...seen].sort()).toEqual(['CONTROLS SWITCHED', null].sort());
    w.switched = false;
    for (const e of w.enemies) e.ai.scrambler = { lock: null, held: false };
    expect(scramblerWarning(w)).toBeNull();
  });

  it("never takes the banner's slot: the status message and the siege tank's warning stand as they were beside it", () => {
    const w = held(locking());
    expect(statusMessage(w, facts())).toBeNull();
    w.chaser.warning = { kind: 'siegeTank', left: 3 };
    expect(statusMessage(w, facts())).toBe(chaserBanner(w));
    w.time = 0;
    expect(scramblerWarning(w)).toBe('CONTROLS SWITCHED');
  });

  it("first sight is the ordinary discovery: its two lines, queued as any sighting's", () => {
    const { now, queue } = say(world(), { type: 'sighted', enemy: 'scrambler', x: 0, y: 0 });
    expect(now).toBeNull();
    expect(queue).toEqual(['Scrambler\nSwitches your controls: kill it first']);
    expect(ENEMIES.scrambler.callout?.text.split('\n').every((l) => l.length <= 38)).toBe(true);
  });
});
