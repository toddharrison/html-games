// Numbers for judging a sound without hearing it (docs/spec/12-sound.md): for a WAV file, per octave band,
// how loud it is, how much it swells and dies over seconds, and how much it's made of separate events
// (bubbles, drops) rather than a steady hiss. Static is flat across the bands, steady, and smooth; a stream
// is low and speckled; wind is low and swells. Used by `npm run listen` for its report, and on its own to
// measure a real recording to aim at:
//
//   node scripts/soundstats.mjs file.wav [file.wav ...]

import { readFileSync } from 'node:fs';

export const BANDS = [125, 250, 500, 1000, 2000, 4000, 8000];

/** 16-bit PCM WAV -> mono samples and the rate. */
export function readWav(buf) {
  let at = 12;
  let rate = 44100;
  let ch = 2;
  while (at < buf.length - 8) {
    const id = buf.toString('latin1', at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    if (id === 'fmt ') {
      ch = buf.readUInt16LE(at + 10);
      rate = buf.readUInt32LE(at + 12);
    } else if (id === 'data') {
      const n = Math.floor(Math.min(size, buf.length - at - 8) / (2 * ch));
      const x = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let v = 0;
        for (let c = 0; c < ch; c++) v += buf.readInt16LE(at + 8 + (i * ch + c) * 2);
        x[i] = v / ch / 32768;
      }
      return { x, rate };
    }
    at += 8 + size + (size & 1);
  }
  throw new Error('no data chunk');
}

function bandpass(x, rate, f, q = 1.41) {
  const w = (2 * Math.PI * f) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] - b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/** RMS of each frame of `len` samples. */
function frames(y, len) {
  const out = [];
  for (let i = 0; i + len <= y.length; i += len) {
    let s = 0;
    for (let k = 0; k < len; k++) s += y[i + k] * y[i + k];
    out.push(Math.sqrt(s / len));
  }
  return out;
}

const db = (v) => (v > 1e-9 ? 20 * Math.log10(v) : -180);

/**
 * Per band: `level` (dB), `swell` (how far the loudness moves over seconds: the spread, in dB, of
 * quarter-second frames), and `events` (how far the loud moments stand above the usual, in dB, over 6 ms
 * frames: about 5 for steady noise, more when it's made of separate sounds).
 */
export function soundStats({ x, rate }) {
  let s = 0;
  let peak = 0;
  for (const v of x) {
    s += v * v;
    peak = Math.max(peak, Math.abs(v));
  }
  const bands = BANDS.map((f) => {
    const y = bandpass(x, rate, f);
    const slow = frames(y, Math.floor(rate * 0.25)).map(db).sort((a, b) => a - b);
    const fast = frames(y, Math.floor(rate * 0.006)).map(db).sort((a, b) => a - b);
    const q = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(arr.length * p))];
    let e = 0;
    for (const v of y) e += v * v;
    return { f, level: db(Math.sqrt(e / y.length)), swell: q(slow, 0.9) - q(slow, 0.1), events: q(fast, 0.99) - q(fast, 0.5) };
  });
  return { rms: db(Math.sqrt(s / x.length)), peak: db(peak), bands };
}

export function statLines(st) {
  const row = (name, fn) => `    ${name.padEnd(7)}${st.bands.map((b) => fn(b).toFixed(0).padStart(5)).join('')}`;
  return [`    Hz     ${BANDS.map((f) => String(f).padStart(5)).join('')}`, row('level', (b) => b.level), row('swell', (b) => b.swell), row('events', (b) => b.events)].join('\n');
}

if (import.meta.filename === process.argv[1]) {
  for (const file of process.argv.slice(2)) {
    const st = soundStats(readWav(readFileSync(file)));
    console.log(`${file}\n    rms ${st.rms.toFixed(1)} dB, peak ${st.peak.toFixed(1)} dB\n${statLines(st)}`);
  }
}
