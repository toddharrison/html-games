// Sound effects (SPEC 12.3): about twenty small sounds for sim events, synthesized from noise and
// oscillators. Quiet, short, and never on top of each other for long: silence matters as much. They go
// through the same bus as the valley's sound, so snow softens them too.

import { T } from '../content/terrain.ts';
import type { SimEvent } from '../sim/state.ts';
import { blip, burst, rand, random, type Kit } from './synth.ts';

let lastStep = 0;

export function effect(kit: Kit, e: SimEvent): void {
  const now = kit.ctx.currentTime;
  const after = (s: number) => now + s;
  switch (e.type) {
    case 'step': {
      // Footsteps, by what's underfoot; not every step, so they don't patter.
      if (now - lastStep < 0.28) return;
      lastStep = now;
      const t = e.terrain;
      const pan = rand(-0.08, 0.08);
      if (t === T.shallows || t === T.stream || t === T.gravel) {
        burst(kit, { type: 'bandpass', freq: 900, q: 0.8, gain: 0.05, dur: 0.22, sweep: 400, pan });
        burst(kit, { at: after(0.05), type: 'highpass', freq: 2500, gain: 0.012, dur: 0.15, pan });
      } else if (t === T.talus || t === T.scree || t === T.boulders || t === T.rock) {
        burst(kit, { type: 'bandpass', freq: 2600, q: 2, gain: 0.03, dur: 0.07, pan });
        if (t !== T.rock && random() < 0.3) burst(kit, { at: after(0.08), type: 'bandpass', freq: rand(1800, 3500), q: 4, gain: 0.012, dur: 0.04, pan });
      } else if (t === T.snow) {
        // A squeaky crunch.
        burst(kit, { type: 'bandpass', freq: 1400, q: 1.5, gain: 0.035, dur: 0.14, attack: 0.03, pan });
        burst(kit, { at: after(0.02), type: 'highpass', freq: 3500, gain: 0.01, dur: 0.1, pan });
      } else if (t === T.sand || t === T.reeds || t === T.marsh) burst(kit, { type: 'highpass', freq: 2000, gain: 0.015, dur: 0.1, pan });
      else burst(kit, { buf: kit.pink, type: 'lowpass', freq: 600, gain: 0.04, dur: 0.08, pan });
      return;
    }
    case 'bump':
      burst(kit, { buf: kit.brown, type: 'lowpass', freq: 220, gain: 0.1, dur: 0.12 });
      return;
    case 'pickup':
      burst(kit, { type: 'bandpass', freq: 3000, q: 1.5, gain: 0.025, dur: 0.12 });
      return;
    case 'eat':
      for (let k = 0; k < 3; k++) burst(kit, { at: after(k * 0.16), type: 'bandpass', freq: 1500, q: 3, gain: 0.03, dur: 0.06 });
      return;
    case 'drink':
      for (let k = 0; k < 3; k++) blip(kit, { at: after(k * 0.22), freq: 420 + k * 40, to: 260, gain: 0.03, dur: 0.12 });
      return;
    case 'task-start':
      if (/wood|cut|boughs|bark|deadfall/.test(e.action)) for (let k = 0; k < 3; k++) burst(kit, { at: after(k * 0.5), type: 'bandpass', freq: 700, q: 4, gain: 0.06, dur: 0.09, verb: 0.2 });
      else if (/strike/.test(e.action)) burst(kit, { type: 'highpass', freq: 4000, gain: 0.05, dur: 0.05 });
      return;
    case 'fire-lit':
      burst(kit, { type: 'bandpass', freq: 300, q: 0.7, gain: 0.09, dur: 1.2, sweep: 1400, attack: 0.2 });
      return;
    case 'sick':
      blip(kit, { freq: 160, to: 110, gain: 0.04, dur: 0.8 });
      return;
    case 'discovery':
      blip(kit, { freq: 660, gain: 0.025, dur: 0.6 });
      blip(kit, { at: after(0.18), freq: 990, gain: 0.02, dur: 0.9 });
      return;
    case 'animal':
      if (e.what === 'warn') burst(kit, { buf: kit.brown, type: 'lowpass', freq: 220, q: 4, gain: 0.3, dur: 0.9, attack: 0.08 });
      else if (e.what === 'attack') burst(kit, { buf: kit.brown, type: 'lowpass', freq: 500, gain: 0.35, dur: 0.6 });
      return;
    case 'sleep':
    case 'wake':
      blip(kit, { freq: e.type === 'sleep' ? 330 : 440, to: e.type === 'sleep' ? 220 : 520, gain: 0.015, dur: 0.7 });
      return;
    case 'storm':
    case 'slide':
      burst(kit, { buf: kit.brown, type: 'lowpass', freq: 110, gain: 0.5, dur: 6, attack: 0.4, verb: 0.6 });
      return;
    default:
      return;
  }
}
