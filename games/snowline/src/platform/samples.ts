// Recorded sounds (docs/spec/12-sound.md, Q35): public-domain field recordings, cut and credited by
// scripts/sounds.mjs into assets/sound/ (CREDITS.md there lists each one's source). A file named
// `assets/sound/<key>-<n>.mp3` is a recording of `<key>` (variants are picked at random), and plays in
// place of that key's synthesized stand-in. Files are inlined into the build as data, so the single-file
// download still works from disk. With no file for a key, it's synthesized.
//
// Keys that play once (platform/calls.ts): `bird`, `jay`, `bugle`, `bear` (branches), `growl`, `rockfall`,
// `thunder` (close), `rumble` (far thunder), and `whistle`, `gnaw`, `scurry`, `rise`, `splash`, `cricket`
// if ever recorded. Keys that are held (`LOOPS`, platform/ambience.ts): `stream`, `lake`, `chorus`, `fire`
// and `crackle`, `flies`, `whine`, `swarm`, `plane` (the search aircraft), and rain (`drizzle`, `rain`, `downpour`, `rain-leaves`,
// `rain-roof`, `rain-lake`).

import { random } from './synth.ts';
import { TUNE } from './tune.ts';

const FILES = import.meta.glob('../../assets/sound/*.{ogg,mp3,m4a,wav,opus,webm}', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;

/** Which recordings each key has, as data URLs. */
const RECORDED: Record<string, string[]> = {};
for (const [path, url] of Object.entries(FILES)) {
  const m = /\/([a-z-]+?)(?:-\d+)?\.[a-z0-9]+$/.exec(path);
  if (!m) continue;
  (RECORDED[m[1]!] ??= []).push(url);
}

/** Held sounds: their ends are folded into each other on loading, so they loop without a seam. */
const LOOPS = new Set(['stream', 'lake', 'chorus', 'fire', 'crackle', 'whine', 'swarm', 'flies', 'plane', 'drizzle', 'rain', 'downpour', 'rain-leaves', 'rain-roof', 'rain-lake']);

/**
 * A recording made to loop: a little trimmed off each end (an MP3 has a moment of silence there), and the
 * last half second faded out over the first half second fading in.
 */
function seamless(ctx: BaseAudioContext, buf: AudioBuffer): AudioBuffer {
  const rate = buf.sampleRate;
  const trim = Math.floor(rate * 0.06);
  const fold = Math.floor(rate * 0.5);
  const n = buf.length - 2 * trim - fold;
  if (n < fold * 2) return buf;
  const out = ctx.createBuffer(buf.numberOfChannels, n, rate);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const from = buf.getChannelData(ch);
    const to = out.getChannelData(ch);
    for (let i = 0; i < n; i++) {
      const v = from[trim + i]!;
      to[i] = i < fold ? v * Math.sqrt(i / fold) + from[trim + n + i]! * Math.sqrt(1 - i / fold) : v;
    }
  }
  return out;
}

/** Decoded recordings, by key, once loaded. */
export class Samples {
  private readonly bufs: Record<string, AudioBuffer[]> = {};

  /**
   * Decode every recording. The ambience is built once this is done, so it knows what it has. Each key's
   * recordings are kept in their files' order, whichever was decoded first: a seeded render picks the same one.
   */
  load(ctx: BaseAudioContext): Promise<void> {
    const jobs = Object.entries(RECORDED).map(async ([key, urls]) => {
      const decoded = await Promise.all(
        urls.map((url) =>
          fetch(url)
            .then((r) => r.arrayBuffer())
            .then((b) => ctx.decodeAudioData(b))
            .then((buf) => (LOOPS.has(key) ? seamless(ctx, buf) : buf))
            .catch(() => null),
        ),
      );
      const got = decoded.filter((buf) => buf !== null);
      if (got.length) this.bufs[key] = got;
    });
    return Promise.all(jobs).then(() => undefined);
  }

  /** A recording of `key`, picked at random, or null to synthesize it. */
  get(key: string): AudioBuffer | null {
    const b = TUNE.real ? this.bufs[key] : undefined;
    return b?.length ? b[Math.floor(random() * b.length)]! : null;
  }

  /** A held recording of `key`, ready to loop, or null to synthesize it. */
  loop(key: string): AudioBuffer | null {
    return LOOPS.has(key) ? this.get(key) : null;
  }
}
