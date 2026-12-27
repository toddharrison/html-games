import { describe, expect, it, vi } from 'vitest';
import { DIRECTIVES } from '../../src/content/directives';
import { MODES } from '../../src/content/modes';
import { RUN, SCALE } from '../../src/content/tuning';
import { exitMetres, progressReadout } from '../../src/render/hud/progressBar';
import { damageComponent, IDLE_COMMAND } from '../../src/sim/behemoth';
import { endlessWorldOptions } from '../../src/sim/endless';
import { createWorld, START_X, stepWorld, type World } from '../../src/sim/world';

/** The progress bar across the top of the battlefield (render/hud/progressBar.ts): how far along, and how far to go. */

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };

function steps(w: World, n: number): void {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    w.events.length = 0;
  }
}

/** The right panel's `Exit Nm` figure as the tally has always worked it out (render/hud/hud.ts `updateReadouts`), at `SCALE`. */
const tallyFigure = (w: World) => Math.max(0, Math.ceil((w.exitX - w.behemoth.x) / SCALE.unitsPerMetre));

describe('the progress bar (render/hud/progressBar.ts)', () => {
  it('fills from the start to the extraction line in a standard Assault, and stays full once extracted', () => {
    const w = createWorld(OPTS);
    expect(w.behemoth.x).toBe(START_X);
    expect(progressReadout(w)).toEqual({ fill: 0, metres: 2500 });
    w.behemoth.x = START_X + 0.4 * RUN.battleLength;
    expect(progressReadout(w)).toEqual({ fill: 0.4, metres: 1500 });
    w.behemoth.x = w.exitX;
    expect(progressReadout(w)).toEqual({ fill: 1, metres: 0 });
    w.behemoth.x = w.exitX + 250;
    expect(progressReadout(w)).toEqual({ fill: 1, metres: 0 });

    // Over the line in play: extracted, and it reads full however the hull goes on.
    const x = createWorld(OPTS);
    x.encounter.off = true;
    x.behemoth.x = x.exitX - 5;
    steps(x, 30);
    expect(x.extractedAt).not.toBeNull();
    expect(progressReadout(x)).toEqual({ fill: 1, metres: 0 });
  });

  it("measures a longer battle against its own length: a Breakthrough objective battle's 1.3x and an Intercept's 2.5x", () => {
    const long = RUN.battleLength * DIRECTIVES.breakthrough.length;
    const w = createWorld({ ...OPTS, battleLength: long });
    expect(progressReadout(w)).toEqual({ fill: 0, metres: 3250 });
    w.behemoth.x = START_X + long / 2;
    expect(progressReadout(w)).toEqual({ fill: 0.5, metres: 1625 });

    const train = createWorld({ ...OPTS, objective: { mode: 'intercept', strength: 'normal' } });
    expect(train.exitX - START_X).toBe(RUN.battleLength * MODES.intercept.length!);
    expect(progressReadout(train)).toEqual({ fill: 0, metres: 6250 });
    train.behemoth.x = START_X + RUN.battleLength;
    expect(progressReadout(train)).toEqual({ fill: 0.4, metres: 3750 });
  });

  it("says the same metres as the right panel's Exit Nm at the start, part way, and near the line", () => {
    const w = createWorld(OPTS);
    for (const x of [START_X, START_X + 1234.5, START_X + 2501, w.exitX - 123.4, w.exitX - 9.9, w.exitX - 0.1]) {
      w.behemoth.x = x;
      expect(progressReadout(w)!.metres, `at ${x}`).toBe(tallyFigure(w));
      expect(exitMetres(w), `at ${x}`).toBe(tallyFigure(w));
    }
    w.behemoth.x = w.exitX - 0.1;
    expect(progressReadout(w)!.metres).toBe(1);
  });

  it('is not shown in the endless run, which has no extraction line', () => {
    const w = createWorld(endlessWorldOptions(5, 'class2', 324, 21));
    expect(progressReadout(w)).toBeNull();
    w.behemoth.x += 3000;
    expect(progressReadout(w)).toBeNull();
  });

  it('stays, and holds still, in the last stand', { timeout: 20_000 }, () => {
    const w = createWorld(OPTS);
    w.encounter.off = true;
    steps(w, 60);
    damageComponent(w.behemoth, 'treads', 1e6, w.events, 'none');
    steps(w, 60 * 6);
    expect(w.lastStand).not.toBeNull();
    const held = progressReadout(w);
    expect(held).not.toBeNull();
    expect(held!.fill).toBeGreaterThan(0);
    expect(held!.fill).toBeLessThan(1);
    steps(w, 60 * 5);
    expect(progressReadout(w)).toEqual(held);
  });

  it('shows in the other modes that end at a line: a Breach and a Pursuit', () => {
    const breach = createWorld({ ...OPTS, objective: { mode: 'breach', strength: 'normal' } });
    const pursuit = createWorld({ ...OPTS, objective: { mode: 'pursuit', strength: 'normal', monolith: { battery: 0, bays: 0, rocket: 0 } } });
    for (const [w, mode] of [[breach, 'breach'], [pursuit, 'pursuit']] as const) {
      const length = RUN.battleLength * (MODES[mode].length ?? 1);
      expect(progressReadout(w), mode).toEqual({ fill: 0, metres: length / SCALE.unitsPerMetre });
      w.behemoth.x = START_X + length / 4;
      expect(progressReadout(w)!.fill, mode).toBe(0.25);
    }
  });
});
