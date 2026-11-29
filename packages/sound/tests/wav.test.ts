import { describe, expect, it } from 'vitest';
import { decodeWav, encodeWav, mono, toBase64 } from '../src/wav.ts';

const ramp = (n: number, from: number, to: number) => Float32Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));

describe('WAV', () => {
  it('comes back as it went in, to 16 bits', () => {
    const left = ramp(1000, -1, 1);
    const right = ramp(1000, 0.5, -0.5);
    const back = decodeWav(encodeWav([left, right], 48000));
    expect(back.rate).toBe(48000);
    expect(back.channels).toHaveLength(2);
    expect(back.channels[0]).toHaveLength(1000);
    // Written at 32767 to full scale and cut short, read at 32768 (as both games' writers and readers did): within two steps.
    for (let i = 0; i < 1000; i++) {
      expect(Math.abs(back.channels[0]![i]! - left[i]!)).toBeLessThan(2 / 32768);
      expect(Math.abs(back.channels[1]![i]! - right[i]!)).toBeLessThan(2 / 32768);
    }
  });

  it('writes a plain 16-bit PCM header', () => {
    const bytes = encodeWav([new Float32Array(10)], 44100);
    const text = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
    const view = new DataView(bytes.buffer);
    expect(bytes).toHaveLength(44 + 10 * 2);
    expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(view.getUint32(4, true)).toBe(bytes.length - 8);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(20);
  });

  it('holds what is over full scale at full scale', () => {
    const back = decodeWav(encodeWav([Float32Array.of(3, -3, 0.25)], 8000));
    expect(back.channels[0]![0]).toBeCloseTo(1, 4);
    expect(back.channels[0]![1]).toBeCloseTo(-1, 4);
    expect(back.channels[0]![2]).toBeCloseTo(0.25, 4);
  });

  it('reads past chunks it has no use for, and from the middle of a larger buffer', () => {
    const plain = encodeWav([Float32Array.of(0.5, -0.5)], 22050);
    // What ffmpeg writes: a LIST chunk (odd length, so padded) between the format and the data.
    const list = Uint8Array.of(0x4c, 0x49, 0x53, 0x54, 3, 0, 0, 0, 1, 2, 3, 0);
    const bytes = new Uint8Array(7 + plain.length + list.length);
    bytes.set(plain.subarray(0, 36), 7);
    bytes.set(list, 7 + 36);
    bytes.set(plain.subarray(36), 7 + 36 + list.length);
    const back = decodeWav(bytes.subarray(7));
    expect(back.rate).toBe(22050);
    expect([...back.channels[0]!].map((v) => Math.round(v * 100) / 100)).toEqual([0.5, -0.5]);
  });

  it('says so when there is nothing to read', () => {
    expect(() => decodeWav(encodeWav([new Float32Array(4)], 8000).subarray(0, 36))).toThrow(/data/);
  });

  it('mixes the channels down', () => {
    expect([...mono({ channels: [Float32Array.of(1, 0), Float32Array.of(0, -0.5)], rate: 8000 })]).toEqual([0.5, -0.25]);
    const one = Float32Array.of(0.25);
    expect(mono({ channels: [one], rate: 8000 })).toBe(one);
  });

  it('encodes base64 as Node does, past one chunk', () => {
    const bytes = Uint8Array.from({ length: 100000 }, (_, i) => (i * 31) & 255);
    expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });
});
