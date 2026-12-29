import { describe, expect, it } from 'vitest';
import {
  cannotJudgeWords,
  hopLine,
  judge,
  LIMITS,
  liveLines,
  MISSED,
  onTierWhat,
  outputLine,
  probeLine,
  probeMissedLine,
  resultText,
  tierOf,
  timingLine,
  verdict,
  verdictOf,
  verdictWords,
  type Check,
  type Live,
  type OnTier,
  type Scene,
  type Tier,
  type Timing,
} from '../../src/audio/soundCheck';
import { REFERENCE } from '../../src/audio/smallTimings';

/** The page's three scenes, as the first edition times them: the last stand, the hottest ordinary fight, the last stand at 32 kHz (averages, then busiest moments). */
const scenes = ([stand, fight, light]: number[], [standPeak, fightPeak, lightPeak]: number[]): Timing[] => [
  { what: 'The last stand', share: stand!, peak: standPeak! },
  { what: 'The hottest ordinary fight', share: fight!, peak: fightPeak! },
  { what: 'The last stand at 32 kHz', share: light!, peak: lightPeak!, rate: 32000 },
];
/** The music and the effects of the last stand as the game will play them on `tier` (average, busiest), and both on one thread where given. */
const onTier = (tier: Tier, music: [number, number] | string, effects: [number, number] | string, both?: [number, number]): OnTier => {
  const w = onTierWhat(tier);
  const scene = (what: string, x: [number, number] | string): Scene => (typeof x === 'string' ? { what, missed: x } : { what, share: x[0], peak: x[1] });
  return { tier, music: scene(w.music, music), effects: scene(w.effects, effects), ...(both ? { both: scene(w.both, both) } : {}) };
};
const health = (wall: number, short: number, dropouts?: [number, number]) => ({ clock: { wall, short }, ...(dropouts ? { dropouts: { events: dropouts[0], seconds: dropouts[1] } } : {}) });
const live = (o: Partial<Live> = {}): Live => ({
  device: 48000,
  tier: 'full',
  effects: { rate: 48000, base: 0.0213, output: 0.0559 },
  second: 'running',
  music: { rate: 48000, base: 0.0213, output: 0.0559 },
  offered: { playbackStats: true, renderCapacity: false },
  health: { effects: health(8.7, 0, [0, 0]), music: health(8.7, 0, [0, 0]) },
  ...o,
});
/** User agents as each browser gives its own: the small timings' reference is Chrome's, so only Chrome's line reads without saying so. */
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0';
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const about = { version: 'v0.30.0 abc1234', threads: 24, memory: 32, agent: CHROME };
const hops = { pauseMs: 0.15, hops: Array.from({ length: 340 }, (_, i) => (i % 10 === 9 ? 0.3 : 0.14)) };

/**
 * The first playtester's machine (24 threads, Edge; its result of Dec 21): the quick check 65.2%, the last stand
 * 35.2 / 100.8, the hottest fight 24.6 / 51.5, at 32 kHz 22.3 / 65.6. Made up for the test: on the lighter sound the
 * last stand's music 20.0 / 50.0 (the lead's estimate, notes.md), its effects 7.0 / 32.0; the small timings twice
 * this Mac's, but for the pitch moving five times and the cutoffs moving six; a device at 48 kHz.
 */
const PC1: Check = {
  scenes: scenes([0.352, 0.246, 0.223], [1.008, 0.515, 0.656]),
  probe: 0.652,
  onTier: onTier('light', [0.2, 0.5], [0.07, 0.32]),
  hops,
  small: { figures: { oscillators: 29, detune: 223.5, filters: 34.6, ramps: 483.6, convolver: 60.6, silence: 80.4, floor: 80.2 }, missed: {} },
  live: live({ tier: 'light', effects: { rate: 32000, base: 0.01, output: 0.04 }, music: { rate: 32000, base: 0.01, output: 0.04 } }),
  seconds: 61,
};
/**
 * The second playtester's (13 threads, Chrome): 54.0%; 35.6 / 92.8; 23.2 / 88.5; 25.4 / 45.6. Made up: the music on the
 * lighter sound 18.0 / 35.0, its effects 9.0 / 45.0 (over the music's: the effects decide); the small timings all twice
 * this Mac's but the tail into silence, eight times (denormal numbers); a device at 192 kHz.
 */
const PC2: Check = {
  scenes: scenes([0.356, 0.232, 0.254], [0.928, 0.885, 0.456]),
  probe: 0.54,
  onTier: onTier('light', [0.18, 0.35], [0.09, 0.45]),
  hops,
  small: { figures: { oscillators: 29, detune: 89.4, filters: 34.6, ramps: 161.2, convolver: 60.6, silence: 321.6, floor: 80.2 }, missed: {} },
  live: live({ device: 192000, tier: 'light', effects: { rate: 32000, base: 0.01, output: 0.04 }, music: { rate: 32000, base: 0.01, output: 0.04 } }),
};
/** This Mac (its result of Dec 22 on the bench's figures): 32.2%; 17.8 / 33.6; 12.3 / 22.7; 12.6 / 23.6; full, the music 14.8 / 25.3, the effects 4.8 / 10.8; the small timings its own reference. */
const MAC: Check = {
  scenes: scenes([0.178, 0.123, 0.126], [0.336, 0.227, 0.236]),
  probe: 0.322,
  onTier: onTier('full', [0.148, 0.253], [0.048, 0.108]),
  hops,
  small: { figures: { ...REFERENCE.figures }, missed: {} },
  live: live(),
};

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

  it('says a scene as two shares of one core, as the first edition did, and one not measured as why', () => {
    expect(timingLine({ what: 'The last stand', share: 0.186, peak: 0.328 })).toBe('The last stand: 18.6% of one core, 32.8% at its busiest');
    expect(timingLine({ what: 'The last stand', missed: MISSED.noPause })).toBe("The last stand: not measured: this browser can't pause a render, which this timing needs");
  });

  it("says what the game's quick check would pick, by the game's limit, as the first edition did", () => {
    expect(probeLine(0.341)).toBe("The game's quick check at start: 34.1% at its busiest. This computer would play the game at full quality.");
    expect(probeLine(0.449)).toBe("The game's quick check at start: 44.9% at its busiest. This computer would play the game at full quality.");
    expect(probeLine(LIMITS.tier)).toBe("The game's quick check at start: 45.0% at its busiest. This computer would play the game at a lighter sound quality (32 kHz).");
    expect(probeMissedLine(MISSED.late(20))).toBe("The game's quick check at start: not measured: it did not finish within 20 s, so the page went on without it. The game would play at full quality, as it does when its check fails.");
  });
});

describe('the verdict, a thread at a time', () => {
  it('two contexts, the music over and the effects under: the music names it', () => {
    const said = judge(onTier('light', [0.2, 0.5], [0.07, 0.32]), 'two', 0.652);
    expect(said).toEqual({ tier: 'light', verdict: 'close', judged: { by: 'threads', worse: 'music', peak: 0.5, other: 0.32 } });
    expect(verdictWords(said.tier, said.verdict!, said.judged!)).toBe(
      "The game will play at a lighter sound quality (32 kHz) on this computer, and the music may still crackle when a battle is at its hottest. Judged a thread at a time, as the game plays the music and the effects on two: the music's 50.0% at its busiest, the effects' 32.0%.",
    );
  });

  it('two contexts, the effects over and the music under: the effects name it', () => {
    const said = judge(onTier('full', [0.15, 0.3], [0.1, 0.75]), 'two', 0.3);
    expect(said).toEqual({ tier: 'full', verdict: 'slow', judged: { by: 'threads', worse: 'effects', peak: 0.75, other: 0.3 } });
    expect(verdictWords(said.tier, said.verdict!, said.judged!)).toBe(
      "The game will play at full quality on this computer, but this computer is too slow for it: expect the sound effects to crackle or break up when a battle is at its hottest. Judged a thread at a time, as the game plays the music and the effects on two: the effects' 75.0% at its busiest, the music's 30.0%.",
    );
  });

  it('two contexts, both under: clean, the busier named', () => {
    const said = judge(onTier('full', [0.148, 0.253], [0.048, 0.108]), 'two', 0.322);
    expect(verdictWords(said.tier, said.verdict!, said.judged!)).toBe(
      "The game will play at full quality on this computer, and its sound should play cleanly. Judged a thread at a time, as the game plays the music and the effects on two: the music's 25.3% at its busiest, the effects' 10.8%.",
    );
  });

  it('one context: judged on the two timed together, though each alone is under', () => {
    const said = judge(onTier('light', [0.2, 0.3], [0.07, 0.25], [0.27, 0.48]), 'one', 0.5);
    expect(said).toEqual({ tier: 'light', verdict: 'close', judged: { by: 'together', peak: 0.48 } });
    expect(verdictWords(said.tier, said.verdict!, said.judged!)).toBe(
      'The game will play at a lighter sound quality (32 kHz) on this computer, and the sound may still crackle when a battle is at its hottest. Judged on one thread, as this browser would play the music and the effects together: 48.0% at its busiest, the two timed together.',
    );
  });

  it('one context with the two not timed together: their busiest added, said as at most', () => {
    const said = judge(onTier('full', [0.15, 0.3], [0.05, 0.12], 'x' as never), 'one', 0.3);
    expect(said.judged).toEqual({ by: 'added', peak: 0.42 });
    expect(verdictWords(said.tier, said.verdict!, said.judged!)).toContain('at most 42.0% at its busiest, the music\'s busiest and the effects\' added (they were not timed together)');
  });

  it('two contexts with only the effects measured: judged on them alone, said so', () => {
    const said = judge(onTier('full', MISSED.late(120), [0.05, 0.12]), 'two', 0.3);
    expect(said.judged).toEqual({ by: 'alone', thread: 'effects', peak: 0.12 });
    expect(verdictWords(said.tier, said.verdict!, said.judged!)).toContain("Judged on the effects' thread alone, 12.0% at its busiest: the music's could not be measured here.");
  });

  it('without the quick check, judges the sound the game plays when its check fails: full', () => {
    expect(judge(onTier('full', [0.2, 0.5], [0.1, 0.2]), 'two').tier).toBe('full');
  });
});

describe("a browser that can't pause a render (Firefox)", () => {
  const firefox: Check = {
    scenes: ['The last stand', 'The hottest ordinary fight', 'The last stand at 32 kHz'].map((what) => ({ what, missed: MISSED.noPause })),
    probe: 0.422,
    onTier: onTier('full', MISSED.noPause, MISSED.noPause),
    hops: MISSED.noPause,
    small: { figures: { ...REFERENCE.figures }, missed: {} },
    live: live({ offered: { playbackStats: false, renderCapacity: false }, health: { effects: health(3, 0), music: health(3, 0) } }),
  };

  it("can't judge, and says the quick check's reading and the sound the game will pick", () => {
    expect(judge(firefox.onTier, 'two', 0.422)).toEqual({ tier: 'full' });
    expect(verdictOf(firefox)).toEqual({
      verdict: 'none',
      text: "This page can't judge the sound on this browser: neither the music's thread nor the effects' could be measured (this browser can't pause a render, which this timing needs). All it can say: the game's quick check at start read 42.2%, so the game will play at full quality.",
    });
    expect(cannotJudgeWords('why')).toBe("This page can't judge the sound on this browser: why. All it can say: its quick check could not be measured either, so the game would play at full quality, as it does when its check fails.");
  });

  it('every line it could not measure says so and why; every line it could is there', () => {
    const lines = resultText(firefox, about).split('\n');
    expect(lines[1]).toBe(`Verdict: ${verdictOf(firefox).text}`);
    expect(lines.slice(2, 5)).toEqual([
      "The last stand: not measured: this browser can't pause a render, which this timing needs",
      "The hottest ordinary fight: not measured: this browser can't pause a render, which this timing needs",
      "The last stand at 32 kHz: not measured: this browser can't pause a render, which this timing needs",
    ]);
    expect(lines[5]).toBe(probeLine(0.422));
    expect(lines[6]).toMatch(/^The music as the game will play it here .*: not measured: this browser can't pause a render/);
    expect(lines[7]).toMatch(/^The sound effects .*: not measured: this browser can't pause a render/);
    expect(lines[8]).toBe("The pause the busiest figures take off: not measured: this browser can't pause a render, which this timing needs.");
    expect(lines[9]).toMatch(/^Small timings .*: oscillators 14\.5 ×1\.0;/);
    expect(lines.at(-2)).toBe("Live contexts (silent, opened and closed by the page): a second context was had and ran, so the game would play the music and the effects on two threads; buffers: the effects' context 21 ms and 56 ms to the speaker, the music's 48 kHz, 21 ms and 56 ms to the speaker; this browser counts no dropouts and gives no load reading.");
    expect(lines.at(-1)).toBe("Over 3.0 s, against the wall's clock: the effects' context fell 0 ms short; the music's fell 0 ms short.");
    expect(lines.join('\n')).not.toMatch(/undefined|NaN|: $/);
  });
});

describe('the result to send back', () => {
  it('the first playtester: the verdict first, the old lines in their old words, then the new', () => {
    expect(resultText(PC1, about).split('\n')).toEqual([
      'Behemoth Protocol sound check, v0.30.0 abc1234',
      "Verdict: The game will play at a lighter sound quality (32 kHz) on this computer, and the music may still crackle when a battle is at its hottest. Judged a thread at a time, as the game plays the music and the effects on two: the music's 50.0% at its busiest, the effects' 32.0%.",
      'The last stand: 35.2% of one core, 100.8% at its busiest',
      'The hottest ordinary fight: 24.6% of one core, 51.5% at its busiest',
      'The last stand at 32 kHz: 22.3% of one core, 65.6% at its busiest',
      "The game's quick check at start: 65.2% at its busiest. This computer would play the game at a lighter sound quality (32 kHz).",
      'The music as the game will play it here (the lighter sound: 32 kHz, every struck voice baked), the last stand: 20.0% of one core, 50.0% at its busiest',
      "The sound effects of the last stand's fight as the game will play them here (the machine running, at 32 kHz): 7.0% of one core, 32.0% at its busiest",
      'The pause the busiest figures take off: 0.15 ms a pause; of 340 pauses timed, the middle 0.14 ms, 9 in 10 under 0.30 ms, the longest 0.30 ms: pauses that long could move a busiest figure by about 0.9 points.',
      "Small timings (ms, the best of 6 in 2 rounds; then × the M5 Pro's of Dec 22): oscillators 29.0 ×2.0; their pitch moving 223.5 ×5.0; filters 34.6 ×2.0; their cutoffs moving 483.6 ×6.0; the hall's convolver 60.6 ×2.0; a tail into silence 80.4 ×2.0; the same over a floor 120 dB down 80.2 ×2.0.",
      "Against this machine's overall speed (×2.0 the M5 Pro's time, by the oscillators): out of line, their pitch moving (2.5 times what that speed would say), their cutoffs moving (3.0 times what that speed would say).",
      `Machine: 24 threads, 32 GB or more of memory; ${CHROME}`,
      'Sound output: the device runs at 48 kHz; the game would open its sound at 32 kHz (the lighter sound quality).',
      "Live contexts (silent, opened and closed by the page): a second context was had and ran, so the game would play the music and the effects on two threads; buffers: the effects' context 10 ms and 40 ms to the speaker, the music's 32 kHz, 10 ms and 40 ms to the speaker; this browser counts dropouts (playbackStats) and gives no load reading.",
      "Over 8.7 s, against the wall's clock: the effects' context fell 0 ms short, ran dry 0 times (0 ms); the music's fell 0 ms short, ran dry 0 times (0 ms).",
      'The check took 61 s.',
    ]);
  });

  it('the second playtester: the effects decide; the tail into silence out of line; a device at 192 kHz', () => {
    const lines = resultText(PC2, about).split('\n');
    expect(lines[1]).toBe(
      "Verdict: The game will play at a lighter sound quality (32 kHz) on this computer, and the sound effects may still crackle when a battle is at its hottest. Judged a thread at a time, as the game plays the music and the effects on two: the effects' 45.0% at its busiest, the music's 35.0%.",
    );
    expect(lines.slice(2, 6)).toEqual([
      'The last stand: 35.6% of one core, 92.8% at its busiest',
      'The hottest ordinary fight: 23.2% of one core, 88.5% at its busiest',
      'The last stand at 32 kHz: 25.4% of one core, 45.6% at its busiest',
      "The game's quick check at start: 54.0% at its busiest. This computer would play the game at a lighter sound quality (32 kHz).",
    ]);
    expect(lines[10]).toBe("Against this machine's overall speed (×2.0 the M5 Pro's time, by the oscillators): out of line, a tail into silence (4.0 times what that speed would say).");
    expect(lines[12]).toBe('Sound output: the device runs at 192 kHz; the game would open its sound at 32 kHz (the lighter sound quality).');
  });

  it('this Mac: full, clean, every small timing ×1.0 and none out of line', () => {
    const lines = resultText(MAC, about).split('\n');
    expect(lines[1]).toBe("Verdict: The game will play at full quality on this computer, and its sound should play cleanly. Judged a thread at a time, as the game plays the music and the effects on two: the music's 25.3% at its busiest, the effects' 10.8%.");
    expect(lines.slice(2, 6)).toEqual([
      'The last stand: 17.8% of one core, 33.6% at its busiest',
      'The hottest ordinary fight: 12.3% of one core, 22.7% at its busiest',
      'The last stand at 32 kHz: 12.6% of one core, 23.6% at its busiest',
      "The game's quick check at start: 32.2% at its busiest. This computer would play the game at full quality.",
    ]);
    expect(lines[6]).toBe("The music as the game will play it here (full quality, timed at 44.1 kHz, the bench's rate; the col legno baked), the last stand: 14.8% of one core, 25.3% at its busiest");
    expect(lines[9]).toBe(
      "Small timings (ms, the best of 6 in 2 rounds; then × the M5 Pro's of Dec 22): oscillators 14.5 ×1.0; their pitch moving 44.7 ×1.0; filters 17.3 ×1.0; their cutoffs moving 80.6 ×1.0; the hall's convolver 30.3 ×1.0; a tail into silence 40.2 ×1.0; the same over a floor 120 dB down 40.1 ×1.0.",
    );
    expect(lines[10]).toBe("Against this machine's overall speed (×1.0 the M5 Pro's time, by the oscillators): none out of line (each within 1.5 times of it).");
  });

  it('no line contradicts another: the verdict names the sound the quick check names, on every machine', () => {
    for (const check of [PC1, PC2, MAC]) {
      const text = resultText(check, about);
      const picked = probeLine(check.probe as number).split('would play the game at ')[1]!.replace(/\.$/, '');
      expect(text.split('\n')[1]).toContain(`The game will play at ${picked} on this computer`);
      expect(text).not.toMatch(/undefined|NaN/);
    }
  });

  it("on Firefox and Safari the small timings say the M5 Pro's figures they are read against are Chrome's; every other line is Chrome's own", () => {
    const chrome = resultText(MAC, about).split('\n');
    for (const agent of [FIREFOX, SAFARI]) {
      const lines = resultText(MAC, { ...about, agent }).split('\n');
      expect(lines[9]).toBe(
        "Small timings (ms, the best of 6 in 2 rounds; then × the M5 Pro's of Dec 22, timed in Chrome): oscillators 14.5 ×1.0; their pitch moving 44.7 ×1.0; filters 17.3 ×1.0; their cutoffs moving 80.6 ×1.0; the hall's convolver 30.3 ×1.0; a tail into silence 40.2 ×1.0; the same over a floor 120 dB down 40.1 ×1.0.",
      );
      expect(lines.filter((_, i) => i !== 9 && !lines[i]!.startsWith('Machine:'))).toEqual(chrome.filter((_, i) => i !== 9 && !chrome[i]!.startsWith('Machine:')));
    }
  });

  it('one context: the two timed together are a line of their own, after the music and the effects', () => {
    const one: Check = { ...MAC, onTier: onTier('full', [0.148, 0.253], [0.048, 0.108], [0.2, 0.33]), live: live({ second: 'unmade', music: undefined }) };
    const lines = resultText(one, about).split('\n');
    expect(lines[1]).toContain('Judged on one thread, as this browser would play the music and the effects together: 33.0% at its busiest, the two timed together.');
    expect(lines[8]).toBe('The music and the effects together on one thread, timed together: 20.0% of one core, 33.0% at its busiest');
  });

  it('a run that stopped early says so, after what it measured', () => {
    const lines = resultText({ scenes: MAC.scenes, probe: 0.322, stopped: 'x is not a function' }, about).split('\n');
    expect(lines.slice(-2)).toEqual(['The check stopped early (x is not a function): what is above is what it measured before that.', `Machine: 24 threads, 32 GB or more of memory; ${CHROME}`]);
    expect(lines[1]).toContain("This page can't judge the sound on this browser");
  });

  it('says what it can of a machine that tells it little', () => {
    expect(resultText({ scenes: [] }, { version: 'v1', agent: 'A browser' })).toBe(
      "Behemoth Protocol sound check, v1\nVerdict: This page can't judge the sound on this browser: the music and the effects were not timed. All it can say: its quick check could not be measured either, so the game would play at full quality, as it does when its check fails.\nMachine: ? threads; A browser",
    );
  });
});

describe('the pause and its spread', () => {
  it('says what a pause takes off, its middle, nine in ten, the longest, and what that could move a busiest figure by', () => {
    // Six pauses in a busiest window of 104.5 ms, each 0.5 ms over the middle at nine in ten: about 2.9 points.
    const line = hopLine(0.2, [...Array.from({ length: 90 }, () => 0.2), ...Array.from({ length: 10 }, () => 0.7)]);
    expect(line).toBe('The pause the busiest figures take off: 0.20 ms a pause; of 100 pauses timed, the middle 0.20 ms, 9 in 10 under 0.70 ms, the longest 0.70 ms: pauses that long could move a busiest figure by about 2.9 points.');
    expect(hopLine(0.2, [])).toBe('The pause the busiest figures take off: 0.20 ms a pause; its spread not measured.');
  });
});

describe('the live contexts', () => {
  it('a second context had', () => {
    expect(liveLines(live())[1]).toContain('a second context was had and ran, so the game would play the music and the effects on two threads');
  });

  it('a second context not had: not made, or made and silent; and judged on one thread then', () => {
    const unmade = live({ second: 'unmade', music: undefined, health: { effects: health(8, 0.04, [2, 0.04]) } });
    expect(liveLines(unmade).slice(1)).toEqual([
      "Live contexts (silent, opened and closed by the page): this browser would not make a second context, so the game would play the music and the effects on one; buffers: the effects' context 21 ms and 56 ms to the speaker; this browser counts dropouts (playbackStats) and gives no load reading.",
      "Over 8.0 s, against the wall's clock: the effects' context fell 40 ms short, ran dry 2 times (40 ms).",
    ]);
    expect(liveLines(live({ second: 'silent' }))[1]).toContain("a second context was made but would not start, so the game would put the music on the effects' context, one thread");
    expect(verdictOf({ ...MAC, onTier: onTier('full', [0.15, 0.3], [0.05, 0.12]), live: unmade }).text).toContain('Judged on one thread');
  });

  it('a first context that would not start here: no readings, said why', () => {
    const lines = liveLines(live({ second: 'untried', health: undefined }));
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('this browser would not start a context from this page (the game starts its sound on a click in it), so whether a second would start could not be tried');
  });

  it('a load reading offered, and not', () => {
    const loaded = live({ offered: { playbackStats: false, renderCapacity: true }, health: { effects: { ...health(5, 0), load: { mean: 0.12, peak: 0.4, late: 0 } } } });
    const lines = liveLines(loaded);
    expect(lines[1]).toContain('this browser counts no dropouts and gives a load (renderCapacity).');
    expect(lines[2]).toBe("Over 5.0 s, against the wall's clock: the effects' context fell 0 ms short, its load 12% on average, 40% at most.");
    expect(liveLines(live())[1]).toContain('gives no load reading');
  });

  it('a device above 48 kHz: the game opens its sound at 48', () => {
    expect(liveLines(live({ device: 96000 }))[0]).toBe('Sound output: the device runs at 96 kHz; the game would open its sound at 48 kHz (full quality).');
    expect(outputLine(192000, 48000, 'full')).toBe('Sound output: the device runs at 192 kHz; the game would open its sound at 48 kHz (full quality).');
  });

  it('a browser with no audio context', () => {
    expect(liveLines(null)).toEqual(['Live sound: this browser made no audio context, so the game would play no sound here.']);
  });
});
