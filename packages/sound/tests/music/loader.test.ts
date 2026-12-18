import { describe, expect, it } from 'vitest';
import { recordingLoader } from '../../src/music/loader.ts';

/** A decoder that makes a "sound" of a second to every thousand bytes, and refuses bytes that start with 0. */
const decoder = () => {
  const decoded: number[] = [];
  const ctx = {
    decodeAudioData: async (bytes: ArrayBuffer) => {
      decoded.push(bytes.byteLength);
      if (new Uint8Array(bytes)[0] === 0) throw new Error('Unable to decode audio data');
      return { duration: bytes.byteLength / 1000 } as AudioBuffer;
    },
  } as unknown as BaseAudioContext;
  return { ctx, decoded };
};

/** Files by name, each a promise the test settles when it likes. */
const fetcher = () => {
  const asked: string[] = [];
  const waiting = new Map<string, { resolve: (b: ArrayBuffer | Uint8Array | undefined) => void; reject: (e: Error) => void }>();
  const bytes = (file: string) => {
    asked.push(file);
    return new Promise<ArrayBuffer | Uint8Array | undefined>((resolve, reject) => waiting.set(file, { resolve, reject }));
  };
  return { asked, waiting, bytes };
};

const filled = (n: number, v = 7) => new Uint8Array(n).fill(v);

describe('recordingLoader', () => {
  it('fetches nothing until a file is first asked for, then gives nothing while it loads and the sound once decoded', async () => {
    const { ctx, decoded } = decoder();
    const f = fetcher();
    const loader = recordingLoader(ctx, f.bytes);
    expect(f.asked).toEqual([]);
    expect(loader.state('wind.mp3')).toBeUndefined();
    expect(loader.sound('wind.mp3')).toBeUndefined();
    expect(f.asked).toEqual(['wind.mp3']);
    expect(loader.state('wind.mp3')).toBe('loading');
    f.waiting.get('wind.mp3')!.resolve(filled(4000).buffer);
    await loader.ready(['wind.mp3']);
    expect(loader.state('wind.mp3')).toBe('ready');
    expect(loader.sound('wind.mp3')).toMatchObject({ duration: 4 });
    expect(decoded).toEqual([4000]);
  });

  it('fetches a file asked for twice once', async () => {
    const { ctx } = decoder();
    const f = fetcher();
    const loader = recordingLoader(ctx, f.bytes);
    loader.sound('wind.mp3');
    loader.sound('wind.mp3');
    const both = loader.ready(['wind.mp3', 'wind.mp3']);
    f.waiting.get('wind.mp3')!.resolve(filled(1000));
    await both;
    loader.sound('wind.mp3');
    expect(f.asked).toEqual(['wind.mp3']);
  });

  it('ends a fetch that rejects, a file that is not there, and bytes that do not decode as failed, says so once each, and never throws', async () => {
    const { ctx } = decoder();
    const f = fetcher();
    const told: [string, string][] = [];
    const loader = recordingLoader(ctx, f.bytes, (file, why) => told.push([file, why]));
    const files = ['offline.mp3', 'gone.mp3', 'noise.mp3'];
    for (const file of files) expect(loader.sound(file)).toBeUndefined();
    f.waiting.get('offline.mp3')!.reject(new Error('Failed to fetch'));
    f.waiting.get('gone.mp3')!.resolve(undefined);
    f.waiting.get('noise.mp3')!.resolve(filled(500, 0));
    await loader.ready(files);
    expect(files.map((file) => loader.state(file))).toEqual(['failed', 'failed', 'failed']);
    expect(told).toEqual([
      ['offline.mp3', 'it could not be fetched (Failed to fetch)'],
      ['gone.mp3', 'there is no such file'],
      ['noise.mp3', 'it could not be decoded (Unable to decode audio data)'],
    ]);
    // Asked again, a failed file is not tried again, and is not told again.
    for (const file of files) expect(loader.sound(file)).toBeUndefined();
    await loader.ready(files);
    expect(f.asked).toEqual(files);
    expect(told).toHaveLength(3);
  });

  it('never throws when the fetch itself throws, or the listener does', async () => {
    const { ctx } = decoder();
    const loader = recordingLoader(
      ctx,
      () => {
        throw new Error('no network');
      },
      () => {
        throw new Error('a careless listener');
      },
    );
    expect(loader.sound('wind.mp3')).toBeUndefined();
    await loader.ready(['wind.mp3']);
    expect(loader.state('wind.mp3')).toBe('failed');
  });

  it('readies a mix of good and failed files, resolving once each is settled', async () => {
    const { ctx } = decoder();
    const f = fetcher();
    const loader = recordingLoader(ctx, f.bytes);
    let done = false;
    const all = loader.ready(['a.wav', 'b.wav', 'c.wav']).then(() => (done = true));
    expect(f.asked).toEqual(['a.wav', 'b.wav', 'c.wav']);
    f.waiting.get('a.wav')!.resolve(filled(2000));
    f.waiting.get('b.wav')!.reject(new Error('404'));
    await Promise.resolve();
    expect(done).toBe(false);
    f.waiting.get('c.wav')!.resolve(filled(10, 0));
    await all;
    expect(['a.wav', 'b.wav', 'c.wav'].map((file) => loader.state(file))).toEqual(['ready', 'failed', 'failed']);
    expect(loader.sound('a.wav')).toMatchObject({ duration: 2 });
  });

  it('decodes a copy of what it is given, so bytes kept elsewhere are left whole', async () => {
    const kept = filled(3000);
    const loader = recordingLoader({ decodeAudioData: async (b: ArrayBuffer) => (structuredClone(b, { transfer: [b] }), { duration: 1 }) } as unknown as BaseAudioContext, async () => kept);
    await loader.ready(['bed.wav']);
    expect(loader.state('bed.wav')).toBe('ready');
    expect(kept.byteLength).toBe(3000);
  });
});
