import { COMMENDATION_IDS, type CommendationId } from '../content/commendations';
import { CONDITIONS, conditionName } from '../content/conditions';
import type { DirectiveGoal } from '../content/directives';
import { ENEMIES, type EnemyId } from '../content/enemies';
import { MODES, type BattleModeId } from '../content/modes';
import { TRIAL_IDS, TRIALS } from '../content/trials';
import { DETONATION, ENDLESS, SCALE, TRAILER_MINE } from '../content/tuning';
import { WEAPONS, type WeaponId } from '../content/weapons';
import { keyLabel, usingPad } from '../input/gamepad';
import { baySites, canSelfDestruct, hitched, type BehemothState } from '../sim/behemoth';
import type { SimEvent } from '../sim/events';
import { isCommandPost, objectiveBonus, objectiveComplete, objectivePercent } from '../sim/objective';
import { announceLines, trialLines } from '../sim/record';
import { controlsSwitched, scramblerLocks } from '../sim/scrambler';
import { battlePar, directiveAsk, isFinalBattle, requiredTargets, type RunNext, type RunState } from '../sim/run';
import { START_X, type World } from '../sim/world';
import { endlessRunLine, grouped, supplyLineCall } from './endless';

/**
 * What the battle's banner and status line say, and when (SPEC §4.4, §4.6, §5.1, §7, §9): the
 * status message over the field, the banners under it in their order (the chaser's, the objective's,
 * the alert's, the condition's), the calls each sim event makes, the queue they wait in, the outro's
 * calls, and the opening's. No Phaser, so tests can drive it. The battle scene notices the moments
 * (an event, the Monolith's view, the frame's end), puts the call on the HUD, and keeps the two
 * pieces of the banner the text audit reaches by name: the call on it now (`objectiveShown`, a
 * `Shown`) and the calls waiting their turn (`callQueue`). Everything else the words read is here,
 * in a `BannerState` the scene holds.
 */

/** How long a banner call holds (s). */
export const BANNER_TIME = 3;
/** Seconds the battle keeps running after extraction before the depot opens, before any commendation's call. */
export const OUTRO_TIME = 2.5;
/** The banner when a battle's mobile command post pulls out to run (SPEC §7.9). */
const POST_RUNNING_CALL = 'Command post on the move\nRun it down before it escapes';
/** A command jeep destroyed (SPEC §7.13): its units' fire slows at once. */
const COMMAND_LOST_CALL = 'Command jeep destroyed\nTheir fire slows';
/** A Pursuit's "caught" call comes at most once in this many seconds (s), however often the prow catches the hull. */
const CAUGHT_CALL_GAP = 6;

/** The call on the banner, and when it was made (sim time). */
export interface Shown {
  at: number;
  text: string;
}

/** What the banner's words read besides the world, the call shown, and the queue: the moments the battle's calls were made. One a start of the battle scene. */
export interface BannerState {
  /** Sim time the latest last-stand wave was announced. */
  waveShownAt: number | null;
  /** Sim time the alert clock's latest reinforcement wave was announced. */
  alertShownAt: number | null;
  /** When the latest squall began building (sim time), for its banner. */
  squallShownAt: number | null;
  /** When the drones' revive worked or failed (sim time), for the message over the field. */
  reviveShown: { at: number; ok: boolean } | null;
  /** The magazine's cook-off, called out for a few seconds. */
  cookOffShown: { at: number; vented: boolean } | null;
  /** Whether the Monolith's heavy rocket has been called out this battle (the first one is). */
  rocketCalled: boolean;
  /** A Pursuit's opening call, held back until the Monolith's entrance while it is unidentified (`shownMode`). */
  withheld: string | null;
  /** When the condition is called at the start, once a withheld call has pushed it back; null: as usual. */
  conditionAt: number | null;
  /** Whether the Monolith had the hull last frame, and when it was last called out (sim time). */
  wasCaught: boolean;
  caughtShownAt: number | null;
  /** Commendations called after the extraction call, each for `BANNER_TIME`, before the outro ends. */
  outroCalls: string[];
}

/** The banner's state at a battle's start: nothing called yet. */
export function bannerState(): BannerState {
  return { waveShownAt: null, alertShownAt: null, squallShownAt: null, reviveShown: null, cookOffShown: null, rocketCalled: false, withheld: null, conditionAt: null, wasCaught: false, caughtShownAt: null, outroCalls: [] };
}

/** What the status message reads of the scene besides the world. */
export interface StatusFacts {
  paused: boolean;
  /** The reactor has gone and the summary's still is not taken yet: the death message waits (the scene's clock decides). */
  blastHeld: boolean;
  /** The run as the battle began (`RunContext.run`), and whether it is a real one (`realFor`). */
  run: RunState;
  real: boolean;
  /** Once extracted, the run with this battle won (`completeBattle`); null until then. */
  won: RunState | null;
  /** Seconds of the outro left. */
  outro: number;
  shown: Shown | null;
  state: BannerState;
}

/** A bar of `n` cells, `filled` of them full. */
const bar = (filled: number, n = 12): string => `${'#'.repeat(filled)}${'-'.repeat(n - filled)}`;

/** The message over the field, in its order of precedence: paused, the death message, the extraction's, the reactor's fuse, the drones' revive, the cook-off, the jettison, self-destruct and the last stand, then the banners. */
export function statusMessage(w: World, f: StatusFacts): string | null {
  const b = w.behemoth;
  const s = f.state;
  if (f.paused) return `Paused - ${keyLabel('Esc', 'Start')} to resume`;
  const ls = w.lastStand;
  if (b.destroyed) {
    // Kept off the field until the summary's still has been taken.
    if (f.blastHeld) return null;
    const n = w.stats.blastKills;
    const stand = ls ? `\nHeld out ${Math.floor(ls.time)}s against ${ls.wave} ${ls.wave === 1 ? 'wave' : 'waves'}` : '';
    const battles = f.run.battle;
    const run = w.endless ? `\n${endlessRunLine(w)}` : `\nRun over after ${battles} ${battles === 1 ? 'battle' : 'battles'} won`;
    return `Reactor detonated\n${f.run.callsign} is lost\n${n} destroyed in the blast${stand}${run}\n${keyLabel('Enter', 'A')} - run summary${f.real || usingPad() ? '' : '   R - restart'}`;
  }
  if (f.won) {
    const call = outroCall(s, f.outro);
    if (call) return call;
    const r = f.won;
    const taken = r.lastBattle?.taken;
    // Over the line with the Monolith still coming (a Pursuit's post missed), it's an escape.
    const out = w.monolith?.alive ? 'Escaped the Monolith' : 'Extracted';
    // What a sector objective missed cost in extraction salvage (SPEC §3).
    const forfeit = r.lastBattle?.forfeit ? `: -${r.lastBattle.forfeit} salvage` : '';
    const head =
      r.next === 'won'
        ? `${out}\nDirective complete`
        : r.next === 'failed'
          ? `${out}\nDirective failed`
          : taken !== undefined
            ? `${out}\nSector objective ${taken ? 'taken' : `missed${forfeit}`}`
            : `${out}\nBattle ${r.battle} won`;
    const o = r.lastBattle?.objective;
    // The run's last battle pays no shares (SPEC §3): its report carries no figure, and the banner names none.
    const paid = o?.salvage !== undefined ? `: +${o.salvage}` : '';
    if (o && w.monolith) return `${head}\n${o.destroyed > 0 ? `Command post destroyed${paid}` : w.objective.unpaid ? 'Command post missed' : 'Command post missed: no bonus'}`;
    const names = MODES[w.objective.mode].target;
    return o && names ? `${head}\n${o.destroyed} of ${o.total} ${names[1]} destroyed (${objectivePercent(o)}%)${paid}` : head;
  }
  const blink = Math.floor(w.time * 6) % 2 === 0;
  if (b.reactorFuse !== null) return blink ? 'Reactor critical!' : ' ';
  const sinceRevive = s.reviveShown ? w.time - s.reviveShown.at : Infinity;
  if (s.reviveShown?.ok && sinceRevive < 2.5) return 'Drones revived the treads\nGet moving!';
  if (s.cookOffShown && w.time - s.cookOffShown.at < 3) {
    return s.cookOffShown.vented ? 'Magazine cooked off\nBlowout panels vented it\nAll ammo lost' : 'Magazine cooked off!\nAll ammo lost';
  }
  const t = hitched(b);
  if (t && t.jettisonHeld > 0) return `Jettison trailer\n${bar(Math.round((t.jettisonHeld / TRAILER_MINE.jettisonHold) * 12))}`;
  if (canSelfDestruct(b)) {
    let head = 'Reactor critical';
    if (ls) {
      // Announce each wave for a few seconds as it comes in.
      const sinceWave = s.waveShownAt === null ? Infinity : w.time - s.waveShownAt;
      if (w.revive) {
        // The drones are on it: the work bar instead of the wave call.
        const reviver = baySites(b).find((site) => site.live && site.bay?.def.kind === 'drones' && site.bay.integrity.hp > 0)?.bay;
        const need = reviver?.def.kind === 'drones' ? reviver.def.revive.work : 1;
        head = `Immobilized - drones reviving\n${bar(Math.min(12, Math.round((w.revive.work / need) * 12)))}`;
      } else if (s.reviveShown && !s.reviveShown.ok && sinceRevive < 2.5) head = 'Drones lost - revive failed';
      else if (ls.time < 3) head = 'Immobilized - last stand';
      else if (sinceWave < 2.5) head = blink ? `Wave ${ls.wave} incoming` : ' ';
      else head = `Last stand - wave ${ls.wave}`;
    } else if (b.immobilized && w.monolith?.alive) {
      // A Pursuit: no last stand while the Monolith lives. It rolls over the stopped hull.
      head = 'Immobilized under the Monolith';
    }
    const progress = b.selfDestructHeld > 0 ? `\n${bar(Math.round((b.selfDestructHeld / DETONATION.selfDestructHold) * 12))}` : '';
    return `${head}\nHold X - final protocol${progress}`;
  }
  return chaserBanner(w) ?? objectiveBanner(w, f.shown) ?? alertBanner(w, s) ?? conditionBanner(w, f.shown, s);
}

/** Whether the message sits at the top of the field, out of the fight's way: the last stand's messages, and the banners. */
export function messageOnTop(w: World, paused: boolean, shown: Shown | null, s: BannerState): boolean {
  return (
    (w.lastStand !== null || chaserBanner(w) !== null || alertBanner(w, s) !== null || objectiveBanner(w, shown) !== null || conditionBanner(w, shown, s) !== null) &&
    !w.behemoth.destroyed &&
    !paused
  );
}

/**
 * The condition (SPEC §4.6), called at the start (after the objective's call, if there is one),
 * and each squall as it builds.
 */
export function conditionBanner(w: World, shown: Shown | null, s: BannerState): string | null {
  const c = w.condition;
  if (!c || w.lastStand || w.extractedAt !== null) return null;
  const start = s.conditionAt ?? (shown?.at === 0 ? 3 : 0);
  const name = conditionName(c.id, w.terrain.recipe.biome);
  if (w.time >= start && w.time < start + 3) return c.id === 'night' ? CONDITIONS.night.banner : `${name}\n${CONDITIONS[c.id].banner}`;
  if (s.squallShownAt !== null && w.time - s.squallShownAt < 2.5) return `${name}: squall\n${c.lightning ? 'Steer off the glow' : 'Sight closing in'}`;
  return null;
}

/** For a few seconds after an objective call: the goal at the start, each target, the outcome. */
export function objectiveBanner(w: World, shown: Shown | null): string | null {
  if (!shown || w.time - shown.at > BANNER_TIME || w.lastStand || w.extractedAt !== null) return null;
  return shown.text;
}

/** While the brake's tank is on its way (SPEC §7.14, `sim/chaser.ts`): the kind, and what brought it. It ends as the tank drives on. */
export function chaserBanner(w: World): string | null {
  const c = w.chaser.warning;
  return c ? `${ENEMIES[c.kind].name} closing\nToo long on the brake` : null;
}

/** How `CONTROLS SWITCHED` blinks: shown the first `on` s of every `period` s. */
export const SWITCHED_BLINK = { period: 0.5, on: 0.35 };

/**
 * The scrambler's warning on the HUD (SPEC §7.15), on its own line under the banner, never in its
 * slot: `CONTROLS SWITCHED`, blinking, while any scrambler holds a lock (null in the blink's dark
 * part), whatever another is doing; else `SCRAMBLER LOCKING` while one takes its lock; else none.
 */
export function scramblerWarning(w: World): string | null {
  if (controlsSwitched(w)) return w.time % SWITCHED_BLINK.period < SWITCHED_BLINK.on ? 'CONTROLS SWITCHED' : null;
  return scramblerLocks(w).length > 0 ? 'SCRAMBLER LOCKING' : null;
}

/** For a few seconds after the alert clock sends a wave (SPEC §4.2): it's on its way. */
export function alertBanner(w: World, s: BannerState): string | null {
  if (s.alertShownAt === null || w.time - s.alertShownAt > 2.5 || w.lastStand || w.extractedAt !== null) return null;
  return `Enemy reinforcements\nWave ${w.encounter.alert.wave}`;
}

/** After the extraction call has had `OUTRO_TIME`, each commendation the battle earned has the banner for `BANNER_TIME`. `outro`: the outro's seconds left. */
export function outroCall(s: BannerState, outro: number): string | null {
  // The outro began at OUTRO_TIME + BANNER_TIME × calls: this is how long since the extraction's call ended.
  const since = BANNER_TIME * s.outroCalls.length - outro;
  return since >= 0 ? (s.outroCalls[Math.floor(since / BANNER_TIME)] ?? null) : null;
}

/**
 * The outro at extraction: the commendations still waiting for the banner, and those the battle's
 * end earned (`ended`), are called after the extraction's own call, the outro held long enough for
 * each; after the run's last battle (`next` not the map) its summary lists them instead, straight
 * after the usual outro. Sets the outro's calls; returns its length (s).
 */
export function startOutro(s: BannerState, queue: readonly string[], ended: readonly CommendationId[], next: RunNext): number {
  const waiting = queue.filter(isRecordCall);
  s.outroCalls = next === 'map' ? [...waiting, ...ended.map(commendationCall)] : [];
  return OUTRO_TIME + BANNER_TIME * s.outroCalls.length;
}

/**
 * The banner for an objective event (SPEC §4.4). `goal`: the Directive's, in a sector's objective
 * battle of a real run; null otherwise.
 */
export function objectiveCall(w: World, goal: DirectiveGoal | null, what: 'destroyed' | 'lost', done: boolean, enemy: EnemyId, stranded = 0): string {
  const o = w.objective;
  const names = MODES[o.mode].target ?? ['target', 'targets'];
  if (isCommandPost(enemy) && w.monolith) {
    // A Pursuit's post (the mobile one since Dec 22, 2026; the static one in practice): the Monolith was run from it.
    if (what === 'destroyed') return `Command post destroyed${o.unpaid ? '' : `: +${objectiveBonus(o, w.salvageScale)}`}\nThe Monolith destroys itself`;
    return `${o.command?.mobile?.state === 'escaped' ? 'Mobile command post escaped' : 'Command post missed'}\nThe Monolith keeps coming: make for the extraction line`;
  }
  if (enemy === 'commandPost') return what === 'destroyed' ? 'Command post destroyed\nReinforcements cut off' : 'Command post bypassed\nObjective missed';
  // The mobile one (SPEC §7.9): got away over the extraction line, or left behind.
  if (enemy === 'mobilePost') {
    if (what === 'destroyed') return 'Mobile command post destroyed\nReinforcements cut off';
    return o.command?.mobile?.state === 'escaped' ? 'Mobile command post escaped\nObjective missed' : 'Mobile command post bypassed\nObjective missed';
  }
  // A sector objective's share of the convoy (Interdiction): the moment it's taken.
  if (what === 'destroyed' && goal?.kind === 'share' && o.destroyed === requiredTargets(goal.share, o.total) && !done) {
    const left = o.total - o.destroyed - o.lost;
    return `Convoy stopped\nObjective taken - ${left} ${left === 1 ? names[0] : names[1]} left`;
  }
  // The objective is a share (SPEC §4.4): each target down raises the percentage and pays its part.
  const pct = objectivePercent(o);
  // What the shares have paid, in the three places a banner says it; nothing in the run's last battle, which pays none (SPEC §3).
  const sum = objectiveBonus(o, w.salvageScale);
  const paid = o.unpaid ? '' : `: +${sum}`;
  const gain = (then: string): string => (o.unpaid ? `${then[0]!.toUpperCase()}${then.slice(1)}` : `+${sum} salvage - ${then}`);
  const banked = o.unpaid ? '' : `\n+${sum} salvage`;
  if (o.mode === 'intercept') {
    const left = o.total - o.destroyed - o.lost;
    if (what === 'lost') return left > 0 ? `An engine got through\n${left} ${left === 1 ? names[0] : names[1]} left on the field` : `The train got through\n${o.destroyed} of ${o.total} engines destroyed${paid}`;
    // Left behind a wreck (SPEC §7.3): out of the fight, and counted.
    const fate = stranded > 0 ? (stranded === 1 ? 'Engine stranded' : `${stranded} engines stranded`) : 'Engine destroyed';
    if (done && objectiveComplete(o)) return `${stranded > 0 ? fate : 'Last engine destroyed'} - 100%\nThe train is stopped${paid}`;
    return `${fate} - ${pct}%\n${gain('the train slows')}`;
  }
  if (done) {
    if (objectiveComplete(o)) {
      if (o.mode === 'gauntlet') return `Line cleared - 100%\nEvery raider destroyed${paid}`;
      return o.mode === 'breach' ? `Fortress breached - 100%\nEvery gun silenced${paid}` : `Convoy destroyed - 100%\nNothing got away${paid}`;
    }
    const whole = o.mode === 'breach' ? 'Fortress' : o.mode === 'gauntlet' ? 'Raiders' : 'Convoy';
    return o.destroyed === 0 ? `Objective failed\nNo ${names[1]} destroyed` : `${whole} ${pct}% destroyed${banked}`;
  }
  const left = o.total - o.destroyed - o.lost;
  const tail = `${left} ${left === 1 ? names[0] : names[1]} left`;
  if (what === 'destroyed') return `${names[0][0]!.toUpperCase()}${names[0].slice(1)} destroyed - ${pct}%\n${gain(tail)}`;
  return o.mode === 'chase' || o.mode === 'gauntlet' ? `A ${names[0]} got away\n${tail}` : `A ${names[0]} left behind\n${tail}`;
}

/**
 * What one sim event does to the banner: the moments it starts are noted in `s`, a call that waits
 * its turn goes on the end of `queue`, and a call that goes up at once, over whatever the banner
 * holds, is returned (the scene shows it at the world's time). Called for each event of a frame in
 * order, so the last call of a frame wins and the queue fills in event order. `goal` as for `objectiveCall`.
 */
export function eventCall(ev: SimEvent, w: World, s: BannerState, queue: string[], goal: DirectiveGoal | null): string | null {
  switch (ev.type) {
    case 'cookOff':
      s.cookOffShown = { at: w.time, vented: ev.vented };
      return null;
    case 'revived':
      s.reviveShown = { at: w.time, ok: true };
      return null;
    case 'reviveFailed':
      s.reviveShown = { at: w.time, ok: false };
      return null;
    case 'barrage':
      // The Monolith's heavy rocket, called out the first time: its mark is the larger, amber one.
      if (!ev.heavy || s.rocketCalled) return null;
      s.rocketCalled = true;
      return 'Heavy rocket inbound\nGet clear of its mark';
    case 'monolithDestroyed':
      // Destroyed by the dev console, with its post still standing: its end called on its own.
      return w.objective.command?.state !== 'destroyed' ? 'The Monolith destroys itself' : null;
    case 'wave':
      // Late in a stand a wave can find the field full and bring nothing: nothing to announce.
      if (ev.units > 0) s.waveShownAt = w.time;
      return null;
    case 'alert':
      s.alertShownAt = w.time;
      return null;
    case 'squall':
      if (ev.rising) s.squallShownAt = w.time;
      return null;
    case 'objective':
      return objectiveCall(w, goal, ev.what, ev.done, ev.enemy, ev.stranded);
    case 'supplyLine':
      // No extraction (SPEC §3.2): the banner says what the line gave.
      return supplyLineCall(ev);
    case 'cityGun':
      // A railway gun standing in the city (SPEC §4.6 "Rail"): called after the battle's own call, as a trial's is.
      queue.push('Railway gun up the line\nWatch the red rings');
      return null;
    case 'trainStart':
      return `Armored train ahead\nDestroy its ${ev.engines} engines${ev.gun ? '\nRailway gun: watch the red rings' : ''}`;
    case 'trainStrike':
      return ev.blast !== null ? 'An engine blows up against the hull\nGet clear of the pileup' : 'Rammed by the train\nGet off the track';
    case 'unmask':
      return 'Ambush\nA boxcar drops its sides: guns';
    case 'trainAbandoned':
      return `${ev.cars} ${ev.cars === 1 ? 'car' : 'cars'} abandoned behind the wreck\nScuttling charges set: get clear`;
    case 'trainBroken':
      return ev.behind > 0 ? `The train is cut in two\n${ev.behind} ${ev.behind === 1 ? 'car piles' : 'cars pile'} into the wreck` : null;
    case 'trainDerail':
      if (!ev.first) return null;
      return ev.sunk ? 'The bridge is down\nThe train goes into the river' : 'Track cut\nThe train is coming off the rails';
    case 'trainRaid': {
      // Which side of the armored train's track it's on: beyond it from the lane, or this side.
      const where = w.train?.main ? (ev.track === 1 ? 'On the far track' : 'On the near track') : 'Coming up the line';
      return `Attack train behind\n${where}`;
    }
    case 'trainTunnel':
      return ev.raid ? null : 'The train is in a tunnel\nIt comes out on your other side';
    case 'raidsOver':
      return 'The line is quiet\nMake for the extraction line';
    case 'trainStopped':
      return `${ev.derailed ? 'Train derailed' : 'Train stopped'} - objective taken\n${w.objective.unpaid ? 'Make' : `+${objectiveBonus(w.objective, w.salvageScale)} salvage - make`} for the extraction line`;
    case 'convoyAlarm':
      return MODES.chase.convoy?.alarm.call ?? '';
    // The battle's mobile command post pulling out (SPEC §7.9).
    case 'postRunning':
      return ev.objective ? POST_RUNNING_CALL : null;
    // Sappers (SPEC §7.5): the calls go up at once, over whatever the banner holds.
    case 'boarded':
      return `Boarders on the hull\n${partName(w.behemoth, ev.component)}`;
    case 'chargeSet':
      return `Charge set\n${partName(w.behemoth, ev.component)}: blast in ${Math.round(ev.fuse)} s`;
    // Only the battle's first charge laid ahead is called (SPEC §7.5); the rest show by their mark.
    case 'chargeLaid':
      return ev.first ? 'Charge laid ahead\nSteer round it or shoot it' : null;
    // The first trench ever in view (SPEC §4.5 "Trenches"): the sim sends it once ever, a first sighting.
    case 'trenchSighted':
      return "Trenches\nTroops in them can't be crushed. Shell them or burn them out.";
    // The first overpass ever in view (SPEC §4.6 "Bridges that fall in a city"): the same, once ever.
    case 'overpassSighted':
      return 'Overpass\nShoot it out or ram it down';
    // A command jeep destroyed (SPEC §7.13): its ring and marks are already out; the call.
    case 'commandLost':
      return COMMAND_LOST_CALL;
    case 'trialPassed':
      queue.push(passedCall(ev.weapon));
      return null;
    // The first unit of a generation above Gen 1 ever in view (SPEC §8.2a): queued, as a first sighting is.
    case 'genSighted':
      queue.push(`Gen ${ev.gen} units\nTougher, and they hit harder. The enemy can field fewer of them.`);
      return null;
    case 'sighted':
      // Queued, so units met together are each called in turn.
      queue.push(ENEMIES[ev.enemy].callout?.text ?? ENEMIES[ev.enemy].name);
      return null;
    default:
      return null;
  }
}

/** A Pursuit, at a frame's end: the moment the Monolith's prow catches a hull that can still drive, called out (at most every `CAUGHT_CALL_GAP` s). */
export function caughtCall(w: World, s: BannerState): string | null {
  const caught = !!w.monolith?.caught && !w.behemoth.immobilized;
  let call: string | null = null;
  if (caught && !s.wasCaught && (s.caughtShownAt === null || w.time - s.caughtShownAt > CAUGHT_CALL_GAP)) {
    s.caughtShownAt = w.time;
    call = 'The Monolith has you\nSpeed up to break free';
  }
  s.wasCaught = caught;
  return call;
}

/** At a frame's end: the next call waiting takes the banner once the one on it has held its time. Taken off the queue and returned; null while it waits. */
export function nextCall(w: World, shown: Shown | null, queue: string[]): string | null {
  return queue.length && (!shown || w.time - shown.at > BANNER_TIME) ? queue.shift()! : null;
}

/**
 * The Monolith's calls as its view finds it each frame: its prow back in the frame after it had
 * been left behind (`back`), and its entrance (`seen`), where the opening didn't name it: what's
 * behind, and the ask, as they are called once it is known; the weather's call, not made yet,
 * waits for it. The last call made is returned.
 */
export function monolithCall(w: World, s: BannerState, back: boolean, seen: boolean): string | null {
  let call: string | null = null;
  if (back && w.monolith?.alive && !w.behemoth.destroyed) call = 'Monolith closing in\nSpeed up to pull away';
  if (s.withheld && seen) {
    call = s.withheld;
    s.withheld = null;
    if (w.time < BANNER_TIME) s.conditionAt = w.time + BANNER_TIME;
  }
  return call;
}

/** What the opening calls read of the run. */
export interface OpeningFacts {
  run: RunState;
  /** A sector's objective battle in a real run (not the attract mode, not an endless run). */
  objectiveBattle: boolean;
  /** The mode the battle is shown as until the Monolith is identified (`shownMode`). */
  shown: BattleModeId;
}

/**
 * The calls at a battle's start (SPEC §3, §4.4): the mode's goal, a Pursuit's Monolith, a sector's
 * objective and the Directive's ask, No extraction's; returned, shown at 0. Until the Monolith is
 * identified a Pursuit opens as its Directive's own objective would, and its call is held back in
 * `s.withheld` (a fresh `bannerState()`) for the Monolith's entrance. A weapon on trial (SPEC §9.2)
 * has its goal queued, after the battle's own call.
 */
export function openingCall(w: World, f: OpeningFacts, s: BannerState, queue: string[]): string | null {
  const run = f.run;
  const o = w.objective;
  const mode = MODES[o.mode];
  // The battle's par (Breakthrough), from its actual length (a practice `?exit` changes it).
  const par = (): number | null => battlePar(run, w.exitX - START_X);
  let call = o.total > 0 ? `${mode.name}\n${mode.goal}` : null;
  // A Pursuit names what's behind (its prow is already in the frame).
  if (w.monolith) call = 'The Monolith is behind you\nOutrun it: destroy its command post ahead';
  const head = isFinalBattle(run) ? 'Final objective' : `Sector ${(run.at?.sector ?? 0) + 1} objective`;
  if (f.objectiveBattle) {
    // A Directive that ends on the Monolith names both: what's behind, and the ask ahead.
    call = w.monolith ? `${head}: the Monolith is behind you\nOutrun it: destroy the high command ahead` : `${head}\n${directiveAsk(run.directive, run.behemoth.chassis, par(), o.mode, !!o.command?.mobile)}`;
  }
  if (f.shown !== o.mode) {
    s.withheld = call;
    call = f.objectiveBattle ? `${head}\n${directiveAsk(run.directive, run.behemoth.chassis, par(), f.shown, !!o.command?.mobile)}` : `${MODES[f.shown].name}\nDestroy the command post ahead`;
  }
  // No extraction: what it is, called at the start (from a later line, which one).
  const e = w.endless;
  if (e) call = `No extraction${e.startLine > 0 ? `: from supply line ${e.startLine}` : ''}\nA supply line every ${grouped(ENDLESS.lineSpacing / SCALE.unitsPerMetre)} m`;
  if (w.trial) queue.push(trialCall(w.trial.weapon));
  return call;
}

/**
 * The calls a new start of the battle scene keeps from the last: no commendation's or trial's, not
 * from an attempt abandoned with R (its kills are dropped, so nothing in it was earned), nor from a
 * battle won (its calls had the outro). Discovery calls still wait their turn, as they always have.
 */
export function carriedCalls(queue: readonly string[]): string[] {
  return queue.filter((c) => !isRecordCall(c) && !isTrialCall(c));
}

/** A part's name for a call: a mount by its slot's ("Turret", "Left flank"), the core parts by theirs. */
export function partName(b: BehemothState, id: string): string {
  return b.hardpoints.find((h) => h.slot.id === id)?.slot.name ?? (id === 'reactor' ? 'Reactor' : id === 'sensors' ? 'Sensors' : id);
}

/** A commendation earned, as the banner calls it. */
export function commendationCall(id: CommendationId): string {
  return announceLines(id).join('\n');
}

/** A call that the record has something new: a commendation earned, or a weapon's field trial passed. */
function isRecordCall(call: string): boolean {
  return COMMENDATION_IDS.some((id) => commendationCall(id) === call) || TRIAL_IDS.some((id) => passedCall(id) === call);
}

/** The opening call for a weapon on trial: its goal. */
export function trialCall(weapon: WeaponId): string {
  return `On trial: ${WEAPONS[weapon].name}\n${TRIALS[weapon]!.ask}`;
}

function isTrialCall(call: string): boolean {
  return TRIAL_IDS.some((id) => trialCall(id) === call);
}

/** A weapon's field trial passed, as the banner calls it. */
export function passedCall(weapon: WeaponId): string {
  return trialLines(weapon).join('\n');
}
