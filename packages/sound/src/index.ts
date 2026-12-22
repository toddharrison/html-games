// The sound engine the games share (docs/TODO.md has the plan). So far: what renders a game's sound for
// listening and measuring, and the core both games' sound is built on (noise, placement, the master chain
// and the mix's layers, scheduling, a live context's life and what it says of its own work, held sounds, one-shots). Music is its own
// entry, `@html-games/sound/music` (src/music/index.ts).

export { bench, benchLines, median, pauseCost, peakShare, summarize, type BenchResult, type BenchRun } from './bench.ts';
export { Drift, Gusts, Layer, Loop, type LiveSource } from './held.ts';
export { bandedTail, type BandedTail } from './impulse.ts';
export { follow, quietWhenHidden, type FollowOptions } from './life.ts';
export { bus, compressor, master, type Bus, type LimiterSpec, type Master } from './mix.ts';
export { fillNoise, foldLoop, noiseBuffer, type NoiseColour } from './noise.ts';
export { everyStep, pauseAt, quantumFrame, ranFrom, stopwatch, QUANTUM, type Stopwatch } from './offline.ts';
export { channel, type Channel, type ChannelSpec, type SendSpec } from './place.ts';
export { dice, seeded, type Dice, type Random } from './random.ts';
export { Every } from './schedule.ts';
export { BANDS, correlation, db, difference, flaws, rmsDb, same, slice, soundStats, statLines, summaryLine, type BandStats, type Difference, type SoundStats } from './stats.ts';
export { levelSpread, pitchSpread, Spacing } from './vary.ts';
export { Voice, type FilterSpec, type NoiseLayer, type Shape, type ToneLayer, type VoiceKit } from './voice.ts';
export { Voices, type PoolVoice } from './voices.ts';
export { decodeWav, encodeWav, mono, toBase64, type Pcm } from './wav.ts';
export { clockGap, watchContext, type ContextHealth, type ContextWatch } from './watch.ts';
