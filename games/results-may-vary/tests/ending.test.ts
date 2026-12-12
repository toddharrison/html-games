// The run's end on the page (SPEC 4.6, 7.7, 18.7): withdrawing the application (the escape craft's stand-in) ends the
// run as fled, by a command refused once the run has ended; the file copy's lines come from the state; the notebook
// won't open below wits 4; and the pencilled guesses ride in the save and come back.

import { describe, expect, it } from 'vitest';
import { say } from '../src/content/text/index.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { sayLine } from '../src/sim/hook/notebook.ts';
import { newGame } from '../src/sim/newGame.ts';
import { readSave, writeSave } from '../src/sim/save.ts';
import { replay } from '../src/sim/step.ts';
import { endingView } from '../src/ui/ending.ts';
import { canRead, guessesOf, guessOf, pencil, setGuesses } from '../src/ui/papers/pages.ts';
import { testState } from './helpers.ts';

describe('withdrawing the application (SPEC 4.6, provisional)', () => {
  it('ends the run as fled at that tick, letting go of the keys, the walk, and the station', () => {
    const s = testState();
    s.tick = 4000;
    s.scientist.drive = { c: 'move', dir: 1 };
    s.scientist.at = 2;
    expect(applyCommand(s, { c: 'withdraw' })).toBe(true);
    expect(s.ending).toEqual({ kind: 'fled', tick: 4000 });
    expect(s.scientist.drive).toBeNull();
    expect(s.scientist.at).toBeNull();
  });

  it('is refused once the run has ended, as every command is', () => {
    const s = testState();
    s.ending = { kind: 'killed', tick: 10 };
    expect(applyCommand(s, { c: 'withdraw' })).toBe(false);
    expect(s.ending).toEqual({ kind: 'killed', tick: 10 });
  });

  it('is recorded and replays like any other command', () => {
    const setup = { seed: 'withdraw', applicant: '' };
    const s = replay(setup, [{ at: 30, cmd: { c: 'withdraw' } }], 40);
    expect(s.ending).toEqual({ kind: 'fled', tick: 30 });
  });
});

describe('the file copy at the end (SPEC 4.6)', () => {
  it('nothing while the run goes on', () => {
    expect(endingView(testState())).toBeNull();
  });

  it('killed: TERMINATED, the day and hour, and the notebook’s last line', () => {
    const s = testState();
    s.known.lines.push({ tick: 100, trial: null, phrases: [{ key: 'body.down', slots: { who: { key: 'hook.who.self' } } }] });
    const last = { tick: 7500, trial: null, phrases: [{ key: 'body.dead.fall', slots: { who: { key: 'hook.who.self' } } }] };
    s.known.lines.push(last);
    s.ending = { kind: 'killed', tick: 7500 };
    expect(endingView(s)).toEqual({ stamp: say('papers.ending.killed'), applicant: 'Test Applicant', reference: 'test', closed: 'Day 2, 07:00.', last: sayLine(last) });
  });

  it('fled: WITHDRAWN; an empty notebook says so', () => {
    const s = testState();
    s.ending = { kind: 'fled', tick: 0 };
    const v = endingView(s)!;
    expect(v.stamp).toBe(say('papers.ending.fled'));
    expect(v.closed).toBe('Day 1, 06:00.');
    expect(v.last).toBeNull();
  });
});

describe('the notebook swapped (SPEC 7.7)', () => {
  it('won’t open while the body the player drives has wits under 4', () => {
    const s = testState();
    expect(canRead(s)).toBe(true);
    s.scientist.body = 1;
    s.bodies[1]!.wits = 8;
    expect(canRead(s)).toBe(true);
    s.bodies[1]!.wits = 3;
    expect(canRead(s)).toBe(false);
  });
});

describe('the pencilled guesses in the save (SPEC 18.6, 18.7)', () => {
  it('go into the save and come back, for that run only', () => {
    const s = newGame({ seed: 'guesses', applicant: '' });
    pencil('guesses', 'violetCrystal', 'growth');
    pencil('guesses', 'copperCoil', 'amplify');
    pencil('other', 'violetCrystal', 'shrink');
    const text = writeSave(s, [], guessesOf('guesses'), 'test');
    setGuesses('guesses', {});
    expect(guessOf('guesses', 'violetCrystal')).toBeNull();
    const back = readSave(text);
    if (!back.ok) throw new Error(back.key);
    setGuesses(back.state.setup.seed, back.guesses);
    expect(guessOf('guesses', 'violetCrystal')).toBe('growth');
    expect(guessOf('guesses', 'copperCoil')).toBe('amplify');
    expect(guessesOf('guesses')).toEqual({ violetCrystal: 'growth', copperCoil: 'amplify' });
    expect(guessOf('other', 'violetCrystal')).toBe('shrink');
  });
});
