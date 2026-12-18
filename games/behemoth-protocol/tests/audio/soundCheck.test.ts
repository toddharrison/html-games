import { describe, expect, it } from 'vitest';
import { LIMITS, resultText, timingLine, verdict, VERDICT_WORDS } from '../../src/audio/soundCheck';

describe('the sound check', () => {
  it('judges a machine by the busiest moment of the last stand', () => {
    expect(verdict(0.33)).toBe('room');
    expect(verdict(LIMITS.close)).toBe('close');
    expect(verdict(0.69)).toBe('close');
    expect(verdict(LIMITS.slow)).toBe('slow');
    expect(verdict(1.4)).toBe('slow');
  });

  it('says a scene as two shares of one core', () => {
    expect(timingLine({ what: 'The last stand', share: 0.186, peak: 0.328 })).toBe('The last stand: 18.6% of one core, 32.8% at its busiest');
  });

  it('gives a result to send back: the version, every scene, the verdict of the first, and the machine', () => {
    const text = resultText(
      [
        { what: 'The last stand', share: 0.55, peak: 0.98 },
        { what: 'The hottest ordinary fight', share: 0.38, peak: 0.62 },
      ],
      { version: 'v0.24.0 abc1234', threads: 4, memory: 8, agent: 'A browser' },
    );
    expect(text.split('\n')).toEqual([
      'Behemoth Protocol sound check, v0.24.0 abc1234',
      'The last stand: 55.0% of one core, 98.0% at its busiest',
      'The hottest ordinary fight: 38.0% of one core, 62.0% at its busiest',
      `Verdict: ${VERDICT_WORDS.slow}`,
      'Machine: 4 threads, 8 GB or more of memory; A browser',
    ]);
  });

  it('says what it can of a machine that tells it little', () => {
    expect(resultText([], { version: 'v1', agent: 'A browser' })).toBe('Behemoth Protocol sound check, v1\nMachine: ? threads; A browser');
  });
});
