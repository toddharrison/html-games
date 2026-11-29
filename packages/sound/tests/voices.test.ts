import { describe, expect, it } from 'vitest';
import { Voices } from '../src/voices.ts';

/** A voice that says what was done to it. */
const voice = (end: number, weight: number, log: string[], name: string) => ({
  end,
  weight,
  release: () => void log.push(`release ${name}`),
  cut: () => void log.push(`cut ${name}`),
});

describe('Voices', () => {
  it('lets a voice go when its time is up on the clock it is given', () => {
    const log: string[] = [];
    const v = new Voices(4);
    v.add(voice(1, 0.5, log, 'a'));
    v.add(voice(2, 0.5, log, 'b'));
    v.sweep(0.99);
    expect(log).toEqual([]);
    expect(v.count).toBe(2);
    v.sweep(1);
    expect(log).toEqual(['release a']);
    expect(v.count).toBe(1);
    v.sweep(10);
    expect(log).toEqual(['release a', 'release b']);
    expect(v.count).toBe(0);
  });

  it('has room until it is full', () => {
    const v = new Voices(2);
    expect(v.room(0, 0.1)).toBe(true);
    v.add(voice(5, 0.3, [], 'a'));
    expect(v.room(0, 0.1)).toBe(true);
    v.add(voice(5, 0.3, [], 'b'));
    expect(v.count).toBe(2);
  });

  it('full, makes room for a louder sound by cutting the quietest short', () => {
    const log: string[] = [];
    const v = new Voices(3);
    v.add(voice(5, 0.6, log, 'gun'));
    v.add(voice(5, 0.1, log, 'far tick'));
    v.add(voice(5, 0.4, log, 'blast'));
    expect(v.room(1, 0.5)).toBe(true);
    expect(log).toEqual(['cut far tick']);
    // The one cut short no longer holds a place, and is let go once its quick fade is done.
    expect(v.count).toBe(2);
    v.sweep(1.01);
    expect(log).toEqual(['cut far tick']);
    v.sweep(1.06);
    expect(log).toEqual(['cut far tick', 'release far tick']);
    expect(v.cut).toBe(1);
  });

  it('full, refuses a sound quieter than everything playing', () => {
    const log: string[] = [];
    const v = new Voices(2);
    v.add(voice(5, 0.6, log, 'a'));
    v.add(voice(5, 0.4, log, 'b'));
    expect(v.room(1, 0.2)).toBe(false);
    expect(v.room(1, 0.4)).toBe(false);
    expect(log).toEqual([]);
    expect(v.refused).toBe(2);
  });

  it('never refuses a sound that must be heard, and never cuts one short', () => {
    const log: string[] = [];
    const v = new Voices(2);
    v.add(voice(5, Infinity, log, 'alarm'));
    v.add(voice(5, Infinity, log, 'radio'));
    // Full of what must be heard: a blast is refused, another alarm is not.
    expect(v.room(1, 0.9)).toBe(false);
    expect(v.room(1, Infinity)).toBe(true);
    v.add(voice(5, Infinity, log, 'warning'));
    expect(log).toEqual([]);
    expect(v.count).toBe(3);
  });

  it('with an alarm among them, cuts the quietest of the rest', () => {
    const log: string[] = [];
    const v = new Voices(3);
    v.add(voice(5, Infinity, log, 'alarm'));
    v.add(voice(5, 0.3, log, 'a'));
    v.add(voice(5, 0.2, log, 'b'));
    expect(v.room(1, Infinity)).toBe(true);
    expect(log).toEqual(['cut b']);
  });

  it('sweeps before it judges: a voice whose time is up is not in the way', () => {
    const log: string[] = [];
    const v = new Voices(1);
    v.add(voice(2, 0.9, log, 'old'));
    expect(v.room(3, 0.1)).toBe(true);
    expect(log).toEqual(['release old']);
  });

  it('remembers the most it held at once', () => {
    const v = new Voices(8);
    for (let k = 0; k < 5; k++) v.add(voice(k + 1, 0.5, [], String(k)));
    v.sweep(4.5);
    v.add(voice(9, 0.5, [], 'x'));
    expect(v.count).toBe(2);
    expect(v.most).toBe(5);
  });
});
