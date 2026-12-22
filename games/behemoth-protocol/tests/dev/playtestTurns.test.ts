import { describe, expect, it } from 'vitest';
import { CHASSIS } from '../../src/content/chassis';
import { newPlaytestRun, nextTurn, readBotLine, runEnd, runRows, turnOver, type HullTurn } from '../../src/dev/playtestTurns';

const HULLS = Object.keys(CHASSIS);

/** A playtest from 0 to `deadline`, a second a tick: each turn's run lasts `runLength(turn)` (Infinity: never ends). */
function play(hulls: readonly string[], deadline: number, runLength: (t: HullTurn) => number): { hull: string; start: number; stop: number }[] {
  const turns: { hull: string; start: number; stop: number }[] = [];
  let now = 0;
  let turn = nextTurn(hulls, null, now, 0, deadline);
  while (turn) {
    const start = now;
    const length = runLength(turn);
    while (now < deadline && !turnOver(turn, now, now - start >= length)) now++;
    turns.push({ hull: turn.hull, start, stop: now });
    turn = nextTurn(hulls, turn, now, 0, deadline);
  }
  return turns;
}

describe('playtest hull turns', () => {
  it('gives the six hulls a turn each, in the Hull row order, the Class II first', () => {
    expect(HULLS).toEqual(['class2', 'lance', 'strider', 'skimmer', 'dreadnought', 'carrier']);
    const turns = play(HULLS, 600, () => Infinity);
    expect(turns.map((t) => t.hull)).toEqual(HULLS);
  });

  it('ends a turn at its share of the time when its run goes on', () => {
    const turns = play(HULLS, 600, () => Infinity);
    expect(turns.map((t) => t.stop - t.start)).toEqual([100, 100, 100, 100, 100, 100]);
  });

  it('ends a turn when its run ends, if that comes first, and starts the next hull then', () => {
    const turns = play(HULLS, 600, (t) => (t.hull === 'lance' ? 30 : Infinity));
    expect(turns[1]).toEqual({ hull: 'lance', start: 100, stop: 130 });
    expect(turns[2]).toEqual({ hull: 'strider', start: 130, stop: 230 });
  });

  it('goes round again after the sixth while time remains', () => {
    const turns = play(HULLS, 600, () => 40);
    expect(turns.map((t) => t.hull)).toEqual([...HULLS, ...HULLS, ...HULLS.slice(0, 3)]);
    expect(turns.at(-1)!.stop).toBe(600);
  });

  it('never runs a turn past the end of the playtest', () => {
    const turns = play(HULLS, 600, (t) => (t.n === 0 ? 50 : Infinity));
    expect(turns.map((t) => t.hull)).toEqual([...HULLS, 'class2']);
    expect(turns.at(-1)).toEqual({ hull: 'class2', start: 550, stop: 600 });
  });

  it('gives one named hull every turn, each to the end of the playtest unless its run ends', () => {
    const turns = play(['strider'], 600, (t) => (t.n < 2 ? 200 : Infinity));
    expect(turns).toEqual([
      { hull: 'strider', start: 0, stop: 200 },
      { hull: 'strider', start: 200, stop: 400 },
      { hull: 'strider', start: 400, stop: 600 },
    ]);
  });
});

describe("playtest runs read from the bot's console lines", () => {
  /** Lines as the page's bot writes them (scenes/DepotScene.ts, EventScene.ts, SummaryScene.ts). */
  const LINES = [
    '[bot standard] battle: starts battle 1, sector 1, assault, strider',
    '[bot standard] map: depot at sector 1 node 2, road 1 of 2: Treads at 40%',
    '[bot standard] depot: repair legFR for 120 salvage, 1 action; 880 salvage and 3 actions left: Legs first',
    '[bot standard] depot: repairArmor for 60 salvage, 1 action; 820 salvage and 2 actions left: Armor under half',
    '[bot standard] depot: rearmAll for 45 salvage, 1 action; 775 salvage and 1 action left: Ammo low',
    '[bot standard] depot: install railgun 0 turret for 300 salvage, 1 action; 475 salvage and 0 actions left: A bigger gun',
    '[bot standard] depot: remove spine for -40 salvage, 0 actions; 515 salvage and 0 actions left: Sold',
    '[bot standard] depot: installAddon ramPlow 1 for 150 salvage, 1 action; 365 salvage and 0 actions left: Rams',
    '[bot standard] depot: mod armor.front plate for 80 salvage, 1 action; 285 salvage and 0 actions left: Plate',
    '[bot standard] depot: trade for -100 salvage, 1 action; 385 salvage and 0 actions left: Spare',
    '[bot standard] depot: buyAction for 60 salvage, 0 actions; 325 salvage and 1 action left: Buys an action for salvage',
    '[bot standard] depot: rolls out with 1 action unused for +100 salvage, 485 salvage on hand',
    '[bot standard] event: hulk, option 2 of 3 (Strip it, 30 salvage) gave -30 salvage, Armor -10%, -20 salvage; 435 salvage left: Cheap',
    '[bot standard] event: dump, option 1 of 2 (Dig, 25 salvage) gave -25 salvage, +60 salvage; 470 salvage left: Finds pay',
    '[bot standard] event: relay, option 1 of 2 (Tap it) gave Treads: Grip +1 (traction, +2 t); 470 salvage left: Free',
    "[bot standard] event: vault: can't take option 1 (Crack it)",
  ];

  it('adds up what each depot action cost by the run bench\'s classes, and what events cost net of their finds', () => {
    const run = newPlaytestRun('strider');
    for (const line of LINES) readBotLine(run, line);
    expect(run.spent).toEqual({ repairs: 180, rearming: 45, guns: 300, kit: 150, upgrades: 80, actions: 60, events: 50 });
    expect(run.outcome).toBeNull();
  });

  it('takes the run\'s figures from the summary line', () => {
    const run = newPlaytestRun('strider');
    readBotLine(run, '[bot cautious] summary: destroyed, 2 battles won, sector 1 of 3, 47 kills, 1210 salvage earned');
    expect(run).toMatchObject({ outcome: 'destroyed', battles: 2, reached: 1, sectors: 3, kills: 47, earned: 1210 });
  });

  it('reads the summary line for one battle, worded singular', () => {
    const run = newPlaytestRun('strider');
    readBotLine(run, '[bot cautious] summary: failed, 1 battle won, sector 1 of 3, 9 kills, 300 salvage earned');
    expect(run).toMatchObject({ outcome: 'failed', battles: 1, kills: 9, earned: 300 });
  });

  it('ignores lines that are not the bot\'s', () => {
    const run = newPlaytestRun('class2');
    readBotLine(run, 'depot: repair treadL for 120 salvage, 1 action; 880 salvage and 3 actions left: x');
    readBotLine(run, '[vite] connected.');
    expect(run).toEqual(newPlaytestRun('class2'));
  });

  it('names what ended a run as the run bench does, and a run cut short as cut', () => {
    const run = newPlaytestRun('class2');
    expect(runEnd(run)).toBe('cut');
    for (const outcome of ['won', 'failed'] as const) expect(runEnd({ ...run, outcome })).toBe(outcome);
    expect(runEnd({ ...run, outcome: 'destroyed', stand: true })).toBe('drive');
    expect(runEnd({ ...run, outcome: 'destroyed', stand: false })).toBe('reactor');
  });

  it('lays out a line a run under a header, in the order they were played', () => {
    const a = { ...newPlaytestRun('lance'), outcome: 'destroyed' as const, stand: true, battles: 2, reached: 1, sectors: 3, kills: 40, earned: 900 };
    a.spent.repairs = 300;
    a.spent.guns = 250;
    a.spent.actions = 90;
    const b = { ...newPlaytestRun('carrier'), battles: 1, reached: 1, sectors: 3, kills: 12, earned: 300 };
    const rows = runRows([a, b], (h) => h.toUpperCase());
    expect(rows[0]).toEqual(['hull', 'ended', 'battles won', 'sector', 'kills', 'earned', 'spent', 'repairs', 'rearming', 'guns', 'kit', 'upgrades', 'actions', 'events']);
    expect(rows[1]).toEqual(['LANCE', 'drive', '2', '1 of 3', '40', '900', '640', '300', '0', '250', '0', '0', '90', '0']);
    expect(rows[2]).toEqual(['CARRIER', 'cut', '1', '1 of 3', '12', '300', '0', '0', '0', '0', '0', '0', '0', '0']);
  });
});
