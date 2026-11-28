// For `npm run listen` (scripts/listen.mjs), in debug only: render what the kid hears now, held still,
// offline into a 16-bit stereo WAV, returned as base64 with what the simulation says is heard. Or render a
// hearing made up by hand (`given`: one sound on its own, `--solo`), with the knobs in `TUNE` set as asked.

import { hear, type Hearing } from '../sim/hearing.ts';
import { listenLines } from '../sim/listen.ts';
import type { SimEvent } from '../sim/state.ts';
import { Sound } from './audio.ts';
import type { Session } from './session.ts';
import { TUNE } from './tune.ts';

function wav(buf: AudioBuffer): string {
  const n = buf.length;
  const ch = buf.numberOfChannels;
  const bytes = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (at: number, s: string) => [...s].forEach((c, k) => bytes.setUint8(at + k, c.charCodeAt(0)));
  str(0, 'RIFF');
  bytes.setUint32(4, 36 + n * ch * 2, true);
  str(8, 'WAVEfmt ');
  bytes.setUint32(16, 16, true);
  bytes.setUint16(20, 1, true);
  bytes.setUint16(22, ch, true);
  bytes.setUint32(24, buf.sampleRate, true);
  bytes.setUint32(28, buf.sampleRate * ch * 2, true);
  bytes.setUint16(32, ch * 2, true);
  bytes.setUint16(34, 16, true);
  str(36, 'data');
  bytes.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch).keys()].map((c) => buf.getChannelData(c));
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) bytes.setInt16(44 + (i * ch + c) * 2, Math.max(-1, Math.min(1, data[c]![i]!)) * 32767, true);
  const u8 = new Uint8Array(bytes.buffer);
  let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function installListenHook(session: () => Session | null): void {
  (window as unknown as { __snowlineListen: unknown }).__snowlineListen = async (seconds: number, events: { at: number; e: SimEvent }[] = [], given?: Hearing, tune: Partial<typeof TUNE> = {}) => {
    const s = session();
    if (!s) throw new Error('no run');
    const heard = given ?? hear(s.state, s.world);
    const was = { ...TUNE };
    Object.assign(TUNE, tune);
    try {
      const buf = await Sound.render(s.state, heard, seconds, events);
      return { wav: wav(buf), heard, lines: given ? [] : listenLines(s.state, s.world) };
    } finally {
      Object.assign(TUNE, was);
    }
  };
}
