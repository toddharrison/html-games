import { describe, expect, it } from 'vitest';
import { conclusion, CONCLUSION_WORDS, LIMITS, outputLine, probeLine, resultText, tierOf, timingLine, verdict, type Timing } from '../../src/audio/soundCheck';

/** The page's three scenes, as it times them: the last stand, the hottest ordinary fight, the last stand at 32 kHz (busiest moments given). */
const scenes = (stand: number, fight: number, light: number): Timing[] => [
  { what: 'The last stand', share: stand / 2, peak: stand },
  { what: 'The hottest ordinary fight', share: fight / 2, peak: fight },
  { what: 'The last stand at 32 kHz', share: light / 2, peak: light, rate: 32000 },
];
const about = { version: 'v0.29.0 abc1234', threads: 24, memory: 32, agent: 'A browser' };

describe('the sound check', () => {
  it('judges a busiest moment by its own limits, apart from the limit the game picks its sound by', () => {
    expect(verdict(0.33)).toBe('room');
    expect(verdict(LIMITS.close)).toBe('close');
    expect(verdict(0.69)).toBe('close');
    expect(verdict(LIMITS.slow)).toBe('slow');
    expect(verdict(1.4)).toBe('slow');
    expect([LIMITS.close, LIMITS.slow, LIMITS.tier]).toEqual([0.4, 0.7, 0.45]);
    expect(tierOf(LIMITS.tier - 0.001)).toBe('full');
    expect(tierOf(LIMITS.tier)).toBe('light');
  });

  it('says a scene as two shares of one core', () => {
    expect(timingLine({ what: 'The last stand', share: 0.186, peak: 0.328 })).toBe('The last stand: 18.6% of one core, 32.8% at its busiest');
  });

  it("says what the game's quick check would pick, by the game's limit", () => {
    expect(probeLine(0.341)).toBe("The game's quick check at start: 34.1% at its busiest. This computer would play the game at full quality.");
    expect(probeLine(0.449)).toBe("The game's quick check at start: 44.9% at its busiest. This computer would play the game at full quality.");
    expect(probeLine(LIMITS.tier)).toBe("The game's quick check at start: 45.0% at its busiest. This computer would play the game at a lighter sound quality (32 kHz).");
  });
});

describe("the page's conclusion: judged by the sound the game will pick", () => {
  it('the first playtester (65.2%; the last stand 100.8%, at 32 kHz 65.6%): the lighter sound, may still crackle', () => {
    expect(conclusion(scenes(1.008, 0.515, 0.656), 0.652)).toEqual({ tier: 'light', verdict: 'close' });
  });

  it('the second playtester (54.0%; 92.8%, at 32 kHz 45.6%): the lighter sound, may still crackle', () => {
    expect(conclusion(scenes(0.928, 0.885, 0.456), 0.54)).toEqual({ tier: 'light', verdict: 'close' });
  });

  it('this Mac (32.2%; 33.6%, at 32 kHz 23.6%): full, clean', () => {
    expect(conclusion(scenes(0.336, 0.227, 0.236), 0.322)).toEqual({ tier: 'full', verdict: 'room' });
  });

  it('a machine under the limit whose full-rate busiest is over 70%: full, too slow, said plainly', () => {
    const said = conclusion(scenes(0.75, 0.5, 0.45), 0.4)!;
    expect(said).toEqual({ tier: 'full', verdict: 'slow' });
    expect(CONCLUSION_WORDS[said.tier][said.verdict]).toBe(
      'The game will play at full quality on this computer, but this computer is too slow for it: expect the music to crackle or break up when a battle is at its hottest.',
    );
  });

  it('the lighter sound too much even so', () => {
    expect(conclusion(scenes(1.2, 0.9, 0.8), 0.7)).toEqual({ tier: 'light', verdict: 'slow' });
  });

  it('names in every conclusion the sound the quick check names', () => {
    for (const [tier, reading] of [
      ['full', 0.3],
      ['light', 0.6],
    ] as const)
      for (const words of Object.values(CONCLUSION_WORDS[tier])) {
        const picked = probeLine(reading).split('would play the game at ')[1]!.replace(/\.$/, '');
        expect(words).toContain(`The game will play at ${picked} on this computer`);
      }
  });
});

describe('the result to send back', () => {
  it('the first playtester: every line in its place, the verdict by the lighter sound, the rates last', () => {
    expect(resultText(scenes(1.008, 0.515, 0.656), about, 0.652, { device: 48000, rate: 32000 }).split('\n')).toEqual([
      'Behemoth Protocol sound check, v0.29.0 abc1234',
      'The last stand: 50.4% of one core, 100.8% at its busiest',
      'The hottest ordinary fight: 25.8% of one core, 51.5% at its busiest',
      'The last stand at 32 kHz: 32.8% of one core, 65.6% at its busiest',
      "The game's quick check at start: 65.2% at its busiest. This computer would play the game at a lighter sound quality (32 kHz).",
      'Verdict: The game will play at a lighter sound quality (32 kHz) on this computer, and the music may still crackle when a battle is at its hottest.',
      'Machine: 24 threads, 32 GB or more of memory; A browser',
      'Sound output: the device runs at 48 kHz; the game would open its sound at 32 kHz (the lighter sound quality).',
    ]);
  });

  it('the second playtester, on a device set to 192 kHz', () => {
    const lines = resultText(scenes(0.928, 0.885, 0.456), about, 0.54, { device: 192000, rate: 32000 }).split('\n');
    expect(lines[4]).toBe("The game's quick check at start: 54.0% at its busiest. This computer would play the game at a lighter sound quality (32 kHz).");
    expect(lines[5]).toBe('Verdict: The game will play at a lighter sound quality (32 kHz) on this computer, and the music may still crackle when a battle is at its hottest.');
    expect(lines[7]).toBe('Sound output: the device runs at 192 kHz; the game would open its sound at 32 kHz (the lighter sound quality).');
  });

  it('this Mac: full, clean, at the device rate', () => {
    const lines = resultText(scenes(0.336, 0.227, 0.236), about, 0.322, { device: 44100, rate: 44100 }).split('\n');
    expect(lines.slice(4)).toEqual([
      "The game's quick check at start: 32.2% at its busiest. This computer would play the game at full quality.",
      'Verdict: The game will play at full quality on this computer, and the music should play cleanly.',
      'Machine: 24 threads, 32 GB or more of memory; A browser',
      'Sound output: the device runs at 44.1 kHz; the game would open its sound at 44.1 kHz (full quality).',
    ]);
  });

  it('a full sound capped at 48 kHz', () => {
    expect(outputLine(96000, 48000, 'full')).toBe('Sound output: the device runs at 96 kHz; the game would open its sound at 48 kHz (full quality).');
  });

  it('without the quick check, judges as the game plays when its check fails: full, by the full-rate last stand', () => {
    expect(resultText(scenes(0.98, 0.62, 0.6), about).split('\n')[4]).toBe(`Verdict: ${CONCLUSION_WORDS.full.slow}`);
  });

  it('leaves the rates out where the browser has no audio context', () => {
    expect(resultText(scenes(0.3, 0.2, 0.2), about, 0.3).split('\n').at(-1)).toBe('Machine: 24 threads, 32 GB or more of memory; A browser');
  });

  it('says what it can of a machine that tells it little', () => {
    expect(resultText([], { version: 'v1', agent: 'A browser' })).toBe('Behemoth Protocol sound check, v1\nMachine: ? threads; A browser');
  });
});
