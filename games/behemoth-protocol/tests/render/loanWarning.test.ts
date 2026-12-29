import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADDONS, type AddonId } from '../../src/content/addons';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DEPOT_WEAPONS } from '../../src/content/depot';
import { TRIAL_IDS, TRIALS } from '../../src/content/trials';
import { WEAPONS, type WeaponId } from '../../src/content/weapons';
import { loadoutFrom, trialFrom } from '../../src/config';
import { paramValues } from '../../src/params';
import { loanWarning, priceText, warningLayout, warningWords, type LoanWarning } from '../../src/render/text/loanWarning';
import { charsIn, LINE_H, wrapText } from '../../src/render/text/textLayout';
import { hardpointSlots } from '../../src/sim/behemoth';
import { applyAction, openDepot, quote, type DepotAction } from '../../src/sim/depot';
import { practiceRun, practiceTrial } from '../../src/sim/practice';
import { enterMapNode, leaveDepot, type RunState } from '../../src/sim/run';
import { reachable } from '../../src/sim/sectorMap';
import { DepotScene } from '../../src/scenes/DepotScene';
import { checkpoint, enterNode } from '../../src/scenes/flow';

/**
 * The depot's warning before a passed field trial's weapon goes back (SPEC §9.2 "The loan", §15 "A
 * warning before a passed trial's weapon goes back (Dec 26)"): when a roll-out asks it, what it says,
 * that it fits the smallest screen, and what each answer leaves the run as.
 */

vi.mock('phaser', () => ({ default: { Scene: class {}, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));
// What rolling out starts, watched (the depot's own decisions are what is tested).
vi.mock('../../src/scenes/flow', () => ({ checkpoint: vi.fn(), enterNode: vi.fn() }));

/**
 * A depot as the practice address `q` opens one (BootScene: the practice run, its salvage, the
 * trial, the opening battle entered, then the depot after `?depot=` battles).
 */
function pageDepot(q: string): RunState {
  const v = paramValues(new URLSearchParams(q));
  let run = practiceRun(v.seed ?? 1, loadoutFrom(v));
  if (v.salvage !== undefined) run = { ...run, salvage: v.salvage };
  const trial = trialFrom(v);
  if (trial) run = practiceTrial(run, trial.weapon, trial.have ?? null);
  run = enterMapNode(run, reachable(run.map, null)[0]!);
  const depot = v.depot!;
  return { ...run, battle: depot, next: 'depot', salvage: v.salvage ?? 1000, depot: openDepot({ ...run, battle: depot }, run.behemoth, depot, Math.floor((depot - 1) / 2)) };
}

/** The railgun's trial passed, on the Class II's turret over its heavy cannon. */
const PASSED = pageDepot('?seed=3&depot=3&trial=railgun&trialcount=3');
const act = (run: RunState, a: DepotAction): RunState => {
  const next = applyAction(run, a);
  expect(next).not.toBe(run);
  return next;
};

describe('when a roll-out asks first', () => {
  it('asks with a lent weapon whose trial is passed, neither kept nor handed back', () => {
    expect(PASSED.loan?.weapon).toBe('railgun');
    expect(loanWarning(PASSED)).not.toBeNull();
  });

  it('never asks with no loan, a trial still running, a loan kept, or one handed back, or away from a depot', () => {
    const none = { ...PASSED, loan: null };
    const running = pageDepot('?seed=3&depot=3&trial=railgun&trialcount=2');
    expect(running.loan?.weapon).toBe('railgun');
    const kept = act(PASSED, { kind: 'keepLoan' });
    const handedBack = act(PASSED, { kind: 'returnLoan' });
    for (const run of [none, running, kept, handedBack, { ...PASSED, depot: null }]) expect(loanWarning(run)).toBeNull();
  });
});

describe('what it says', () => {
  it('names the weapon, what goes back on the mount (the held gun), what keeping it costs as the depot writes it, and that it stays authorized', () => {
    const w = loanWarning(PASSED)!;
    const keep = quote(PASSED, { kind: 'keepLoan' });
    expect(keep.ok).toBe(true);
    expect(w).toEqual({
      title: 'Railgun: trial passed',
      lines: ['Roll out now and the depot takes it back.', 'Your heavy cannon goes back on the turret.', 'It stays authorized. Depots sell it from now on.'],
      price: priceText(keep.ok ? keep.salvage : NaN),
      canKeep: true,
      short: null,
    });
  });

  it('says the mount is left empty when nothing was held, and keeping it then costs half its price', () => {
    const run = pageDepot('?seed=3&depot=3&trial=railgun&trialcount=3&weapons=turret:-');
    expect(run.loan?.held.weapon).toBeNull();
    const w = loanWarning(run)!;
    expect(w.lines[1]).toBe('The turret is left empty.');
    expect(w.price).toBe(String(Math.ceil(DEPOT_WEAPONS.railgun!.price / 2)));
  });

  it('writes a payment as the depot does (a held gun worth more than half the price)', () => {
    const run: RunState = { ...PASSED, loan: { ...PASSED.loan!, held: { ...PASSED.loan!.held, weapon: 'titanCannon' } } };
    const keep = quote(run, { kind: 'keepLoan' });
    expect(keep.ok && keep.salvage).toBeLessThan(0);
    expect(loanWarning(run)!.price).toBe(`+${keep.ok ? -keep.salvage : NaN}`);
    expect(loanWarning(run)!.lines[1]).toBe('Your titan cannon goes back on the turret.');
  });

  it('with the salvage short: Keep it cannot be had, and a line says what it takes and what is held', () => {
    const run = pageDepot('?seed=3&depot=3&trial=railgun&trialcount=3&weapons=turret:-&salvage=40');
    expect(quote(run, { kind: 'keepLoan' })).toEqual({ ok: false, reason: 'Not enough salvage' });
    const w = loanWarning(run)!;
    expect(w.canKeep).toBe(false);
    expect(w.short).toBe('Keeping it takes 105. You hold 40.');
  });

  it('a plural name goes back; a singular one goes', () => {
    expect(warningWords('railgun', 'Left sponson', 'apGuns', 10, 99).lines[1]).toBe('Your anti-personnel guns go back on the left sponson.');
    expect(warningWords('railgun', 'Turret', 'pdLaser', 10, 99).lines[1]).toBe('Your point-defense laser goes back on the turret.');
  });
});

/** The longest of each name the warning can say: the lent weapon (any on trial), the held gun (any for sale), the mount (any hull's, with every add-on). */
const longest = (names: string[]) => names.reduce((a, b) => (b.length > a.length ? b : a));
const LONG_WEAPON = longest(TRIAL_IDS.map((id) => WEAPONS[id].name));
const LONG_HELD = (Object.keys(DEPOT_WEAPONS) as WeaponId[]).reduce((a, b) => (WEAPONS[b].name.length > WEAPONS[a].name.length ? b : a));
const LONG_MOUNT = longest((Object.keys(CHASSIS) as ChassisId[]).flatMap((c) => hardpointSlots(CHASSIS[c], Object.keys(ADDONS) as AddonId[]).map((s) => s.name)));
const LONG_TRIAL = TRIAL_IDS.find((id) => WEAPONS[id].name === LONG_WEAPON)!;

/** The longest warning of each kind: the held gun, the mount left empty, a payment, and the salvage short with five-figure sums. */
const CASES: Record<string, LoanWarning> = {
  held: warningWords(LONG_TRIAL, LONG_MOUNT, LONG_HELD, 9999, 99999),
  empty: warningWords(LONG_TRIAL, LONG_MOUNT, null, 9999, 99999),
  payment: warningWords(LONG_TRIAL, LONG_MOUNT, LONG_HELD, -9999, 0),
  short: warningWords(LONG_TRIAL, LONG_MOUNT, LONG_HELD, 99999, 99998),
};
const HINTS = ['Left/Right - choose    Enter - answer    Esc - stay', 'D-pad - choose    A - answer    B - stay'];

describe('it fits the screen', () => {
  it('is tested with the longest names the game has', () => {
    expect([LONG_WEAPON, WEAPONS[LONG_HELD].name, LONG_MOUNT]).toEqual(['Ballistic missile launcher', 'Ballistic missile launcher', 'Fore turret, 2nd gun']);
  });

  for (const [width, height] of [[480, 270], [576, 324]] as const) {
    it(`at ${width}x${height}: every line whole inside the panel, nothing over anything, the buttons in a row inside it`, () => {
      for (const [name, words] of Object.entries(CASES)) {
        for (const hint of HINTS) {
          const l = warningLayout(words, width, height, hint);
          const { panel } = l;
          expect(panel.x, name).toBeGreaterThanOrEqual(0);
          expect(panel.y).toBeGreaterThanOrEqual(0);
          expect(panel.x + panel.w).toBeLessThanOrEqual(width);
          expect(panel.y + panel.h).toBeLessThanOrEqual(height);
          // Each block of text: every line it wraps to is given room (nothing cut), inside the panel.
          const blocks = [...l.rows.map((r) => ({ top: r.y, bottom: r.y + r.lines * LINE_H, left: r.x, right: r.x + r.width })), ...l.buttons.map((b) => ({ top: b.y, bottom: b.y + 11, left: b.x, right: b.x + b.w }))];
          for (const r of l.rows) expect(wrapText(r.text, charsIn(r.width)).length).toBe(r.lines);
          for (const b of blocks) {
            expect(b.left).toBeGreaterThanOrEqual(panel.x);
            expect(b.right).toBeLessThanOrEqual(panel.x + panel.w);
            expect(b.top).toBeGreaterThanOrEqual(panel.y);
            expect(b.bottom).toBeLessThanOrEqual(panel.y + panel.h);
          }
          for (let i = 0; i < blocks.length; i++) {
            for (let j = i + 1; j < blocks.length; j++) {
              const [a, c] = [blocks[i]!, blocks[j]!];
              expect(a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom, `${name}: ${i} over ${j}`).toBe(false);
            }
          }
          // A button holds its label and its price whole (the depot's button: 3 px inside each side).
          for (const b of l.buttons) expect(charsIn(b.w - 6)).toBeGreaterThanOrEqual(b.label.length + (b.right ? 1 + b.right.length : 0));
          // The three answers in their order (the user, Dec 28, 2026: "instead of "stay", "stay in depot"").
          expect(l.buttons.map((b) => [b.choice, b.label])).toEqual([['keep', 'Keep it'], ['handBack', 'Hand it back'], ['stay', 'Stay in depot']]);
          expect(l.buttons[0]!.enabled).toBe(words.canKeep);
        }
      }
    });
  }
});

// The depot's screen, stood up without Phaser: what it does on a roll-out and on each answer.
type Depot = {
  ctx: { run: RunState; persist: boolean };
  warning: string | null;
  selection: unknown;
  confirmLeave: boolean;
  history: RunState[];
  refresh: () => void;
  leave: () => void;
  answer: (c: string) => void;
  moveWarning: (d: number) => void;
  undo: () => void;
  scrollStock: (rows: number) => void;
  botStep: () => void;
};

function depot(run: RunState): Depot {
  const d = new DepotScene() as unknown as Depot & { init: (c: unknown) => void; chooseWarning: (c: string) => void };
  d.init({ run, persist: false });
  // Nothing is drawn here: the warning's marking of the answer chosen is a drawing too.
  d.refresh = () => {};
  d.chooseWarning = function (this: Depot, c: string) {
    this.warning = c;
  };
  return d;
}

/** A depot with its actions spent, so Roll out isn't first asked about unused ones. */
const spent = (run: RunState): RunState => ({ ...run, depot: { ...run.depot!, actions: 0 } });

describe('the depot screen', () => {
  beforeEach(() => {
    vi.mocked(checkpoint).mockClear();
    vi.mocked(enterNode).mockClear();
  });

  it('a roll-out opens the warning on Stay in depot and the hull does not leave; a second roll-out does nothing, nor does Undo', () => {
    const d = depot(spent(PASSED));
    const before = d.ctx.run;
    d.history = [PASSED];
    d.leave();
    expect(d.warning).toBe('stay');
    d.leave();
    d.undo();
    d.scrollStock(3);
    expect(d.ctx.run).toBe(before);
    expect(d.history).toHaveLength(1);
    expect(enterNode).not.toHaveBeenCalled();
    expect(checkpoint).not.toHaveBeenCalled();
  });

  it('with unused actions, the roll-out first says what they trade in for, then warns', () => {
    const d = depot(PASSED);
    d.leave();
    expect([d.confirmLeave, d.warning]).toEqual([true, null]);
    d.leave();
    expect(d.warning).toBe('stay');
    expect(enterNode).not.toHaveBeenCalled();
  });

  it('Stay in depot closes it with the run and the depot untouched, the lent weapon’s mount selected', () => {
    const run = spent(PASSED);
    const copy = structuredClone(run);
    const d = depot(run);
    d.leave();
    d.answer('stay');
    expect(d.warning).toBeNull();
    expect(d.ctx.run).toBe(run);
    expect(d.ctx.run).toEqual(copy);
    expect(d.selection).toEqual({ kind: 'part', id: PASSED.loan!.slot });
    expect(d.confirmLeave).toBe(false);
    expect([checkpoint, enterNode].map((f) => vi.mocked(f).mock.calls.length)).toEqual([0, 0]);
  });

  it("Keep it leaves the run as the depot's own keep and then a leave would", () => {
    const d = depot(PASSED);
    d.leave();
    d.leave();
    d.answer('keep');
    const left = d.ctx.run;
    expect(left).toEqual(leaveDepot(applyAction(PASSED, { kind: 'keepLoan' })));
    expect(left.behemoth.hardpoints.find((h) => h.slot === PASSED.loan!.slot)!.weapon).toBe('railgun');
    expect(vi.mocked(enterNode).mock.calls).toHaveLength(1);
    expect(vi.mocked(checkpoint).mock.calls.at(-1)![0].run).toBe(left);
  });

  it('Hand it back leaves the run as a plain roll-out did before: the held gun back on', () => {
    const d = depot(PASSED);
    d.leave();
    d.leave();
    d.answer('handBack');
    expect(d.ctx.run).toEqual(leaveDepot(PASSED));
    expect(d.ctx.run.loan).toBeNull();
    expect(d.ctx.run.behemoth.hardpoints.find((h) => h.slot === PASSED.loan!.slot)!.weapon).toBe(PASSED.loan!.held.weapon);
    expect(vi.mocked(enterNode).mock.calls).toHaveLength(1);
  });

  it('with the salvage short, Keep it is refused and passed over by the keys', () => {
    const short = spent(pageDepot('?seed=3&depot=3&trial=railgun&trialcount=3&weapons=turret:-&salvage=40'));
    const d = depot(short);
    d.leave();
    // From Stay: on to Hand it back, then round past Keep it to Stay again, either way.
    d.moveWarning(1);
    expect(d.warning).toBe('handBack');
    d.moveWarning(1);
    expect(d.warning).toBe('stay');
    d.moveWarning(-1);
    expect(d.warning).toBe('handBack');
    d.moveWarning(-1);
    expect(d.warning).toBe('stay');
    d.answer('keep');
    expect(d.warning).toBe('stay');
    expect(d.ctx.run).toBe(short);
    expect(enterNode).not.toHaveBeenCalled();
  });

  it('rolls out as it always did with no loan, a trial still running, or after Hand back pressed on purpose', () => {
    const running = pageDepot('?seed=3&depot=3&trial=railgun&trialcount=2');
    for (const run of [{ ...PASSED, loan: null }, running, act(PASSED, { kind: 'returnLoan' }), act(PASSED, { kind: 'keepLoan' })]) {
      vi.mocked(enterNode).mockClear();
      const d = depot(spent(run));
      d.leave();
      expect(d.warning).toBeNull();
      expect(d.ctx.run).toEqual(leaveDepot(spent(run)));
      expect(vi.mocked(enterNode).mock.calls).toHaveLength(1);
    }
  });

  it('a playtest bot at the controls answers the warning by handing the weapon back, as rolling out did before', () => {
    const d = depot(spent(PASSED));
    d.leave();
    d.botStep();
    expect(d.ctx.run).toEqual(leaveDepot(spent(PASSED)));
    expect(vi.mocked(enterNode).mock.calls).toHaveLength(1);
  });
});

describe('the practice addresses', () => {
  it('?depot=3&trial=railgun&trialcount=3 opens a depot on the passed loan: the held gun, salvage enough; with &salvage=40 and the turret empty, short', () => {
    expect(TRIALS.railgun!.need).toBe(3);
    expect(loanWarning(PASSED)!.canKeep).toBe(true);
    expect(loanWarning(pageDepot('?seed=3&depot=3&trial=railgun&trialcount=3&weapons=turret:-&salvage=40'))!.canKeep).toBe(false);
  });
});
