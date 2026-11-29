// 16-bit PCM WAV, in and out. Pure, with no browser or Node API beyond typed arrays, so the same code
// writes a render in the page and reads it back in a script.

/** Sound as numbers: a channel each of samples in -1 to 1, and how many a second. */
export interface Pcm {
  channels: Float32Array[];
  rate: number;
}

export function encodeWav(channels: readonly Float32Array[], rate: number): Uint8Array<ArrayBuffer> {
  const chans = channels.length;
  const len = channels[0]?.length ?? 0;
  const out = new DataView(new ArrayBuffer(44 + len * chans * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  out.setUint32(4, 36 + len * chans * 2, true);
  text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, chans, true);
  out.setUint32(24, rate, true);
  out.setUint32(28, rate * chans * 2, true);
  out.setUint16(32, chans * 2, true);
  out.setUint16(34, 16, true);
  text(36, 'data');
  out.setUint32(40, len * chans * 2, true);
  for (let i = 0, at = 44; i < len; i++) {
    for (let c = 0; c < chans; c++, at += 2) out.setInt16(at, Math.max(-1, Math.min(1, channels[c]![i]!)) * 0x7fff, true);
  }
  return new Uint8Array(out.buffer);
}

/** Reads a 16-bit PCM WAV, skipping the chunks it has no use for (ffmpeg writes a `LIST` before the data). */
export function decodeWav(bytes: Uint8Array): Pcm {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let chans = 2;
  let rate = 44100;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);
    const size = view.getUint32(at + 4, true);
    if (id === 'fmt ') {
      chans = view.getUint16(at + 10, true);
      rate = view.getUint32(at + 12, true);
      const bits = view.getUint16(at + 22, true);
      if (bits !== 16) throw new Error(`a ${bits}-bit WAV: only 16-bit PCM is read`);
    } else if (id === 'data') {
      const n = Math.floor(Math.min(size, bytes.length - at - 8) / (2 * chans));
      const channels = Array.from({ length: chans }, () => new Float32Array(n));
      for (let i = 0, from = at + 8; i < n; i++) {
        for (let c = 0; c < chans; c++, from += 2) channels[c]![i] = view.getInt16(from, true) / 0x8000;
      }
      return { channels, rate };
    }
    at += 8 + size + (size & 1);
  }
  throw new Error('no data chunk');
}

/** Every channel mixed to one (the channel itself when there is only one). */
export function mono(pcm: Pcm): Float32Array {
  const chans = pcm.channels;
  if (chans.length === 1) return chans[0]!;
  const out = new Float32Array(chans[0]?.length ?? 0);
  for (const d of chans) for (let i = 0; i < out.length; i++) out[i] = out[i]! + d[i]! / chans.length;
  return out;
}

/** For handing bytes out of a page as text. In pieces: one call with a long render's bytes overflows the stack. */
export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
