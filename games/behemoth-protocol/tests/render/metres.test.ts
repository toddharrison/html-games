import { describe, expect, it, vi } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DIRECTIVES } from '../../src/content/directives';
import { MODES } from '../../src/content/modes';
import { ENDLESS, PURSUIT, RUN, SCALE } from '../../src/content/tuning';
import { battleLayout } from '../../src/config';
import { paramValue } from '../../src/params';
import { endlessTally } from '../../src/render/hud/hud';
import { exitMetres } from '../../src/render/hud/progressBar';
import { charsIn, fitRow } from '../../src/render/text/textLayout';
import { leadReadout } from '../../src/render/views/monolithView';
import { bannerState, openingCall } from '../../src/scenes/battleBanner';
import { endEndless, endlessRunLine, endlessScoreRows, grouped } from '../../src/scenes/endless';
import { endlessDistance, endlessScore, endlessWorldOptions } from '../../src/sim/endless';
import { newRun } from '../../src/sim/run';
import { createWorld, START_X, type World } from '../../src/sim/world';

/**
 * Every figure in metres the game shows, on one scale (SPEC §5.0, §10 "Metres"): `SCALE.unitsPerMetre`
 * world units a metre, two since Dec 26, 2026 (ten before). Play is in world units and never moves
 * with it; only the figures shown are worked from it.
 */

vi.mock('phaser', () => ({ default: { Scene: class {}, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };

/** A battle with its extraction line `units` ahead of the hull. */
function toExit(units: number): World {
  const w = createWorld(OPTS);
  w.behemoth.x = w.exitX - units;
  return w;
}

/** An endless world `units` past the run's start. */
function endlessAt(units: number, startLine = 0): World {
  const w = createWorld(endlessWorldOptions(5, 'class2', 324, 21, { startLine }));
  w.behemoth.x = START_X + units;
  return w;
}

/** Every figure in metres the game shows for a fixed set of situations, each given in world units. */
function figures() {
  const w = endlessAt(9000);
  return {
    exit: exitMetres(toExit(9000)),
    lead: leadReadout(1800, 4000, false).value,
    distance: endlessDistance(w),
    tally: endlessTally(endlessAt(0), 0),
    banner: openingCall(endlessAt(0), { run: newRun(5, 'class2'), objectiveBattle: false, shown: 'assault' }, bannerState(), []),
    deathLine: endlessRunLine(w),
    score: endlessScore({ distance: endlessDistance(w), salvage: 400, blastKills: 6 }),
    exitParam: paramValue('exit', new URLSearchParams('exit=900')),
    leadParam: paramValue('lead', new URLSearchParams('lead=60')),
  };
}

describe('one scale', () => {
  it('is two world units a metre, kept once, in the content: a tile is 8 m and the Class II 32 m by 20 m', () => {
    expect(SCALE.unitsPerMetre).toBe(2);
    expect(16 / SCALE.unitsPerMetre).toBe(8);
    expect([CHASSIS.class2.length, CHASSIS.class2.width].map((u) => u / SCALE.unitsPerMetre)).toEqual([32, 20]);
    expect(Object.keys(ENDLESS)).not.toContain('unitsPerMetre');
  });

  it('has no second copy in the source: every other mention reads `SCALE.unitsPerMetre`', () => {
    const files = Object.entries(import.meta.glob<string>('../../src/**/*.ts', { query: '?raw', import: 'default', eager: true }));
    const defined: string[] = [];
    for (const [f, text] of files) {
      for (const line of text.split('\n')) {
        if (/unitsPerMetre\s*:\s*\d/.test(line)) {
          defined.push(f);
          continue;
        }
        // A mention that is not `SCALE.unitsPerMetre`, nor the endless best's own field (the scale a file was written at).
        const loose = line.replace(/\['unitsPerMetre'\]|unitsPerMetre: (?=SCALE)/g, '').replace(/SCALE\.unitsPerMetre/g, '');
        if (/unitsPerMetre/.test(loose) && !/^\s*(\*|\/\/)/.test(line)) throw new Error(`${f}: ${line.trim()}`);
      }
    }
    expect(defined.map((f) => f.slice(f.indexOf('src/')))).toEqual(['src/content/tuning.ts']);
  });
});

describe('each figure, at known world units', () => {
  it('reads five times what it read on the old scale of ten', () => {
    const f = figures();
    // 9,000 units to the exit: 4,500 m (900 before), rounded up.
    expect(f.exit).toBe(4500);
    expect(exitMetres(toExit(9001))).toBe(4501);
    // A lead of 1,800 units: 900 m (180 before).
    expect(f.lead).toBe('900m');
    // 9,000 units from the start: 4,500 m (900 before), rounded down.
    expect(f.distance).toBe(4500);
    expect(endlessDistance(endlessAt(9001))).toBe(4500);
    expect(f.deathLine).toBe('Run over at 4,500 m, 0 supply lines crossed');
    // A supply line every 5,000 units: 2,500 m (500 before), on the tally and in the opening call.
    expect(f.tally).toEqual(['Salvage 0', 'Distance 0m', 'Line 1 in 2500m']);
    expect(f.banner).toBe('No extraction\nA supply line every 2,500 m');
    // The score: the distance, 400 points at 3.75 m, 6 blast kills at 250 m.
    expect(f.score).toEqual({ distance: 4500, salvage: 1500, blast: 1500, total: 7500 });
    // A practice address means what it meant: ?exit=900 is 1,800 units now (?exit=180 was), ?lead=60 is 120 (?lead=12 was).
    expect([f.exitParam, f.leadParam]).toEqual([1800, 120]);
  });

  it('follows the one number: set back to ten, every figure reads what it read before Dec 26, 2026', () => {
    const was = SCALE.unitsPerMetre;
    try {
      SCALE.unitsPerMetre = 10;
      const f = figures();
      expect(f.exit).toBe(900);
      expect(f.lead).toBe('180m');
      expect(f.distance).toBe(900);
      expect(f.deathLine).toBe('Run over at 900 m, 0 supply lines crossed');
      expect(f.tally).toEqual(['Salvage 0', 'Distance 0m', 'Line 1 in 500m']);
      expect(f.banner).toBe('No extraction\nA supply line every 500 m');
      // 400 points at 0.75 m, 6 blast kills at 50 m: the score as it was.
      expect(f.score).toEqual({ distance: 900, salvage: 300, blast: 300, total: 1500 });
      expect([f.exitParam, f.leadParam]).toEqual([9000, 600]);
    } finally {
      SCALE.unitsPerMetre = was;
    }
  });
});

describe('the longest figures fit, by the game’s own text layout', () => {
  const SIZES = [
    [480, 270],
    [576, 324],
  ] as const;

  /** The farthest a run goes (start line 400, just short of the next line) with the most it banks in figures as long as its distance. */
  function farthest() {
    const w = endlessAt(400 * ENDLESS.lineSpacing + 2499.9 * SCALE.unitsPerMetre, 400);
    w.endless!.line = 400;
    w.stats.salvage = 999_999;
    w.stats.blastKills = 1234;
    w.stats.kills = 123_456;
    return { w, e: endEndless({ seed: 7, callsign: 'Glasya-Labolas' }, w, false, null) };
  }

  it('farthest is a million metres and more: its figures are the longest each place shows', () => {
    const { w, e } = farthest();
    expect(endlessDistance(w)).toBe(1_002_499);
    expect(endlessScoreRows(e)).toEqual([
      ['Distance', '1,002,499 m'],
      ['Salvage 999,999 x 3.75', '3,749,996 m'],
      ['Blast kills 1,234 x 250', '308,500 m'],
    ]);
  });

  for (const [width, height] of SIZES) {
    it(`at ${width}×${height}`, () => {
      const { fieldX, fieldW } = battleLayout({ width, height }, 16);
      // The side panels' rows (render/hud/hud.ts): 6 px in from either side.
      const panel = charsIn(fieldX - 12);

      // The battle tally's `Exit Nm`, at the start of the longest battle: an Intercept's length in a Breakthrough objective's.
      const longest = RUN.battleLength * Math.max(...Object.values(MODES).map((m) => m.length ?? 1)) * Math.max(...Object.values(DIRECTIVES).map((d) => d.length));
      const exit = `Exit ${exitMetres(toExit(longest))}m`;
      expect(exit).toBe('Exit 8125m');
      expect(exit.length).toBeLessThanOrEqual(panel);

      // The Pursuit's lead at its ceiling on the fastest hull, in the left panel's row.
      const fastest = Math.max(...(Object.keys(CHASSIS) as ChassisId[]).map((id) => CHASSIS[id].speed.cruise));
      const lead = leadReadout(PURSUIT.ceiling * fastest, PURSUIT.ceiling * fastest, false);
      expect(fitRow(lead.label, lead.value, panel)).toEqual([lead.label, lead.value]);

      // The endless tally in the right panel, at the farthest run and at a line's start there.
      const { w, e } = farthest();
      const atLine = endlessTally(endlessAt(400 * ENDLESS.lineSpacing, 400), 0)[2]!;
      expect(atLine).toBe('Line 401 in 2500m');
      for (const line of [...endlessTally(w, 0), atLine]) expect(line.length, line).toBeLessThanOrEqual(panel);

      // The death message's line, inside the message's box (fieldW - 24).
      expect(endlessRunLine(w).length).toBeLessThanOrEqual(charsIn(fieldW - 24));

      // The summary (scenes/SummaryScene.ts): two columns, or three with the detonation's picture, 16 px apart.
      for (const cols of [2, 3]) {
        const colW = Math.floor((width - 16 * (cols + 1)) / cols);
        const chars = charsIn(colW);
        for (const [label, value] of [...endlessScoreRows(e), ['Distance', `${grouped(e.distance)} m`] as const]) expect(fitRow(label, value, chars), `${label} ${value} in ${cols} columns`).toEqual([label, value]);
        expect(`Detonation at ${grouped(e.distance)} m`.length).toBeLessThanOrEqual(chars);
      }
      expect(`Glasya-Labolas is lost ${grouped(e.distance)} m out`.length).toBeLessThanOrEqual(charsIn(width - 32));

      // The title's endless best: its label, three spaces, and the run, on one line (scenes/TitleScene.ts).
      const hull = Object.values(CHASSIS).reduce((a, c) => (c.name.length > a.length ? c.name : a), '');
      const best = `Endless best   ${[grouped(e.score.total), `${grouped(e.distance)} m`, 'Glasya-Labolas', hull, '2026-12-26'].join('  ')}`;
      expect(best.length).toBeLessThanOrEqual(charsIn(width));
    });
  }
});
