import type { BattleModeId } from './modes';

/**
 * Directives (SPEC §3): the run's orders. A Directive is picked at the start of a run and sets what
 * every sector's **objective battle** asks for: its mode, what counts as taking it, and how it's
 * shaped. Taking a sector's objective earns extra depot actions (`DIRECTIVE.sectorReward`); the last
 * sector's objective decides the run: taken, the Directive is complete; missed, it has failed (the
 * Behemoth can't turn back for it). M3: three Directives built on the M3 modes. A Directive's last
 * objective may be fought in a mode of its own (`finalMode`): Decapitation's is the Pursuit, the
 * high command run from behind the Monolith (SPEC §4.4; the user's call, Dec 14, 2026).
 */

export type DirectiveId = 'decapitation' | 'interdiction' | 'breakthrough';
export const DIRECTIVE_IDS: readonly DirectiveId[] = ['decapitation', 'interdiction', 'breakthrough'];

/** What takes a sector's objective battle (beyond reaching the extraction line, which every battle needs). */
export type DirectiveGoal =
  /** Destroy the command post that stands behind the fortress wall (Breach). */
  | { kind: 'command' }
  /** Destroy at least this share of the battle's targets, rounded up (Chase: 3 of 5 haulers). */
  | { kind: 'share'; share: number }
  /**
   * Extract within par: the time the battle's length takes at the chassis' rated cruise, times
   * `slack`. Surging beats it; braking, worn treads, or an overload eat into it.
   */
  | { kind: 'par'; slack: number };

export interface DirectiveDef {
  id: DirectiveId;
  name: string;
  /** One line for the picker. */
  brief: string;
  /** The orders: a few sentences for the picker. */
  orders: string;
  /** Every sector's objective battle is fought in this mode. */
  mode: BattleModeId;
  /** The last sector's objective is fought in this mode instead; the goal is judged the same way. */
  finalMode?: BattleModeId;
  goal: DirectiveGoal;
  /** What a sector's objective is called (map intel, banners, the summary), and the last sector's. */
  objective: string;
  final: string;
  /** The objective battle's length, as a multiple of `RUN.battleLength`. */
  length: number;
  /** How fast the objective battle's alert clock runs (×; 1.25 = waves 25% sooner). */
  alertPace: number;
}

export const DIRECTIVES: Record<DirectiveId, DirectiveDef> = {
  decapitation: {
    id: 'decapitation',
    name: 'Decapitation',
    brief: 'Destroy the enemy high command.',
    orders:
      'Each sector is run from a command post behind a fortress wall. Break in and destroy it: with it go their orders, and the reinforcements stop. The last is the high command.',
    mode: 'breach',
    finalMode: 'pursuit',
    goal: { kind: 'command' },
    objective: 'Command post',
    final: 'High command',
    length: 1,
    alertPace: 1,
  },
  interdiction: {
    id: 'interdiction',
    name: 'Interdiction',
    brief: 'Cut the enemy supply line.',
    orders:
      "A supply convoy crosses each sector. Run it down before it escapes: stop at least three of every five haulers. The last convoy carries the front line's fuel.",
    mode: 'chase',
    goal: { kind: 'share', share: 0.6 },
    objective: 'Supply convoy',
    final: 'Fuel convoy',
    length: 1,
    alertPace: 1,
  },
  breakthrough: {
    id: 'breakthrough',
    name: 'Breakthrough',
    brief: 'Smash through to the coast.',
    orders:
      'Each sector is held by a deep defensive line. Punch through it before it closes behind you: extract within par time. The last line holds the coast road.',
    mode: 'assault',
    goal: { kind: 'par', slack: 1.2 },
    objective: 'Defensive line',
    final: 'Coast line',
    length: 1.3,
    alertPace: 1.25,
  },
};

/**
 * No extraction (SPEC §3.2): the run setup's fourth entry, under the three Directives. Not a
 * Directive (it has no objective, no map, and no way out: one battlefield without end), so it is in
 * none of their tables; only its words are here, as the setup shows a Directive's.
 */
export const NO_EXTRACTION: Pick<DirectiveDef, 'name' | 'brief' | 'orders'> = {
  name: 'No extraction',
  brief: 'Drive until the machine is stopped.',
  orders: 'No objective and no way out: one battlefield without end, its defenders stronger the farther you go. Supply lines across it rearm you and patch what still works. Drive until the machine is stopped.',
};

/** The mode a Directive's objective battle is fought in: its own, or the last sector's (`finalMode`). */
export function objectiveMode(directive: DirectiveId, final: boolean): BattleModeId {
  const def = DIRECTIVES[directive];
  return final ? (def.finalMode ?? def.mode) : def.mode;
}
