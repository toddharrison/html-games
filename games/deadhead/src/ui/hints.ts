// The slip's hints (SPEC 18.6): for the next step on the shipper's slip, the fixtures to ring in pencil on the
// deck and the control to mark (a menu item, a button, a tab). Pure over state, so tests can check it; shown
// only while the slip is out. Where each step points is data (content/tutorial.ts SLIP_HINTS).

import { POST_HINTS, SLIP_HINTS, type PostStep, type SlipStep } from '../content/tutorial.ts';
import { ashore } from '../sim/commands.ts';
import { fixture, fixturesOf, type Plan } from '../sim/deck.ts';
import { nextPostStep, nextStep } from '../sim/firstJob.ts';
import { postOfficeAt } from '../sim/mail.ts';
import type { GameState } from '../sim/state.ts';
import type { MenuItem } from './targets.ts';

export interface Hint {
  step: SlipStep | PostStep;
  /** Fixture ids to ring on the deck. */
  fixtures: string[];
  /** The control to mark, by name, or null for none just now. */
  control: string | null;
}

/** The hint for the step to do next, or null (no slip, the slip put away, every step done, or the run over). */
export function hintFor(s: GameState, plan: Plan): Hint | null {
  const step = nextStep(s);
  if (!step || s.first?.slip?.away || (s.ending && !s.ending.flyOn)) return null;
  const h = SLIP_HINTS[step];
  let fixtures = h.fixture ? plan.fixtures.filter((f) => f.kind === h.fixture && !f.external).map((f) => f.id) : [];
  let control: string | null = h.control ?? null;
  if (h.fault) {
    // The part at fault, once something has broken; until then the quiet hours (Lapse).
    const broken = s.ship.components.filter((c) => c.fault);
    fixtures = broken.flatMap((c) => fixturesOf(plan, c.id).filter((f) => !f.external).slice(0, 1).map((f) => f.id));
    if (!broken.length) control = s.flight && s.clock.pace === 'action' ? 'lapse' : null;
  }
  // Ashore, the airlock needs no ring: the tab does the pointing.
  if ((step === 'board' || step === 'hire') && ashore(s)) fixtures = [];
  if (step === 'handOver' && s.ship.docked !== s.first!.job.to) {
    fixtures = [];
    control = null;
  }
  // Lapse only means something under way with nothing urgent.
  if (control === 'lapse' && (!s.flight || s.clock.pace !== 'action' || s.alerts.length > 0)) control = null;
  return { step, fixtures, control };
}

/**
 * The postmaster's note's hint (SPEC 18.6, 7.6), for while it is in hand: the mail is hers to take or leave, so its
 * pencil marks never crowd the slip's unless she is reading it. The pigeonholes at a port with a post office (the
 * airlock, then the tab ashore); under way, Lapse.
 */
export function postHintFor(s: GameState, plan: Plan): Hint | null {
  const step = nextPostStep(s);
  if (!step || s.first?.post?.away || (s.ending && !s.ending.flyOn)) return null;
  const h = POST_HINTS[step];
  let fixtures = h.fixture ? plan.fixtures.filter((f) => f.kind === h.fixture && !f.external).map((f) => f.id) : [];
  let control: string | null = h.control ?? null;
  if (step !== 'deliver' && (s.ship.docked === null || !postOfficeAt(s, s.ship.docked))) {
    fixtures = [];
    control = null;
  }
  if (ashore(s)) fixtures = [];
  if (control === 'lapse' && (!s.flight || s.clock.pace !== 'action' || s.alerts.length > 0)) control = null;
  // Nothing to point at just now: the slip's hint shows instead.
  return fixtures.length || control ? { step, fixtures, control } : null;
}

/** Does this menu item do what the hint asks? */
export function itemHinted(s: GameState, plan: Plan, hint: Hint | null, item: MenuItem): boolean {
  if (!hint?.control || (item.cmd === null && !item.ok)) return false;
  const c = item.cmd;
  switch (hint.control) {
    case 'manHelm':
      return c?.c === 'man' && fixture(plan, c.station)?.kind === 'helm';
    case 'plot':
      return item.open === 'map';
    case 'depart':
      return c?.c === 'depart' && c.to === s.first?.job.to;
    case 'repair':
      return c?.c === 'repair';
    case 'ashore':
    case 'jobs':
    case 'hall':
    case 'post':
      return item.open === 'port';
    default:
      return false;
  }
}
