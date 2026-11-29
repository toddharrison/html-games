// The valley's sound, all round and from each way (docs/spec/12-sound.md), played from what the
// simulation says can be heard (`sim/hearing.ts`). Wind by what it blows through and how exposed the
// kid is; water as voices placed toward each fall, stream, and shore, keeping their way as the kid walks;
// rain by what it falls on; insects, crickets, birds, thunder; and the animals' calls when they make them.
// Snow on the ground softens everything. How loud each thing plays is its loudness squared (loudness is
// the fourth root of power, so this is the amplitude), times a mix level per kind.
//
// Wind and rain are synthesized (the user's ear, 2026-11-28: wind in every kind is good, rain is good); most
// of the rest plays a recording when there is one (platform/samples.ts) and is synthesized only without.
// What keeps the synthesized parts from sounding like static (judged against real recordings with
// packages/sound/scripts/stats.mjs): wind is dark, and swells and dies by tens of decibels; rain is a
// matted wash with soft drops under it; nothing holds a steady level; and all of it sits under the kid's
// own sounds.
// The weather and water play into the background layer of the mix (`bed`), the living things into `life`.

import { Drift, Every, Gusts, type LiveSource, type Loop } from '@html-games/sound';
import type { Beds, Heard, Hearing, SourceKind } from '../sim/hearing.ts';
import * as call from './calls.ts';
import type { Samples } from './samples.ts';
import { blip, burst, clamp, filter, Layer, looped, panOf, rand, random, type Kit } from './synth.ts';
import { TUNE } from './tune.ts';

/** Mix levels: how loud each kind plays at loudness 1. */
const MIX = { falls: 1, stream: 0.6, lake: 0.5, wind: 1, rain: 1, swarm: 0.1, flies: 0.14, fire: 0.5 } as const;

/** How bright something sounds: duller far off, round a ridge, through trees. */
function cutoff(h: Heard): number {
  return 350 + (11000 * (1 - h.muffle * 0.85) * (1 - h.dull * 0.5)) / (1 + h.dist / 8);
}

/** Echo: more for far things. */
const verbOf = (h: Heard) => clamp(0.05 + h.dist / 60, 0.05, 0.6);

/**
 * A recording held under the scene (insects, a fire's crackle, the dawn chorus): a copy or two of its loop
 * started at different places, each coming and going in its own time and wandering a little left and right.
 */
class Held {
  private readonly parts: { layer: Layer; near: Drift; pan: Drift }[];
  private readonly spread: number;

  /** `near`: the range each copy's nearness drifts over (below 0 it's gone for a while); `every`, `ease`: how fast; `rate`: played faster and higher; `rates`: each copy at its own rate in this range instead. */
  constructor(kit: Kit, buf: AudioBuffer, o: { copies: number; near: [number, number]; every: [number, number]; ease: number; spread: number; verb?: number; rate?: number; rates?: [number, number] }) {
    this.spread = o.spread;
    this.parts = Array.from({ length: o.copies }, () => ({
      layer: new Layer(kit, looped(kit, buf, o.rates ? rand(o.rates[0], o.rates[1]) : (o.rate ?? 1) * rand(0.95, 1.07)), [filter(kit.ctx, 'lowpass', 12000)], 0, o.verb ?? 0),
      near: new Drift(random, o.near[0], o.near[1], o.every, o.ease),
      pan: new Drift(random, -1, 1, [0.6, 2.5], 0.8),
    }));
  }

  /** How loud (0 silences it), where, and how dull. */
  set(level: number, now: number, dt: number, pan = 0, cut = 12000): void {
    for (const p of this.parts) {
      const n = Math.max(0, p.near.step(now, dt));
      p.layer.set(level * n * n, 0.25);
      p.layer.panTo(pan + this.spread * p.pan.step(now, dt), 0.3);
      p.layer.tune(0, cut);
    }
  }
}

// ---- Water voices ----

interface WaterVoice {
  dir: number;
  update(h: Heard | null, now: number, dt: number): void;
}

class FallsVoice implements WaterVoice {
  dir = -2;
  private readonly rumble: Layer;
  private readonly roar: Layer;
  private readonly water: Layer;
  /** A fall is steadier than wind, but each part of it still comes and goes a little. */
  private readonly heave = [new Drift(random, 0.8, 1.08, [1.5, 5], 1.5), new Drift(random, 0.8, 1.08, [1, 4], 1.2), new Drift(random, 0.7, 1.1, [0.8, 3], 0.9)];

  constructor(kit: Kit, samples: Samples) {
    const c = kit.ctx;
    this.rumble = new Layer(kit, looped(kit, kit.brown), [filter(c, 'lowpass', 200)], 0, 0.3);
    this.roar = new Layer(kit, looped(kit, kit.pink), [filter(c, 'bandpass', 550, 0.3), filter(c, 'lowpass', 5000)], 0, 0.3);
    // The water itself, under the roar: a stream's sound played up (what tells a far fall from wind), and
    // close to, the water breaking at the foot of it.
    const buf = samples.loop('stream');
    this.water = new Layer(kit, looped(kit, buf ?? kit.riffle, buf ? 1.25 : 1.4), [filter(c, 'highpass', 300), filter(c, 'lowpass', 6000)], 0, 0.2);
  }

  update(h: Heard | null, now: number, dt: number): void {
    const a = h ? h.level * h.level * MIX.falls : 0;
    const cut = h ? cutoff(h) : 1000;
    const [x, y, z] = this.heave.map((d) => d.step(now, dt)) as [number, number, number];
    this.rumble.set(a * 0.9 * x);
    this.roar.set(a * 1.2 * y);
    this.roar.tune(1, cut * 0.6);
    this.water.set(h ? a * z * (0.7 + (h.dist < 14 ? 1.3 * (1 - h.dist / 14) : 0)) : 0);
    this.water.tune(1, Math.min(cut, 6000));
    if (h) for (const l of [this.rumble, this.roar, this.water]) l.panTo(panOf(h.dir, h.dist));
  }
}

class StreamVoice implements WaterVoice {
  dir = -2;
  /** The recording, when there is one. */
  private readonly rec: Layer | null;
  /** Or synthesized: a soft hush in two parts, and bubbles. */
  private readonly low: Layer | null = null;
  private readonly high: Layer | null = null;
  private readonly trickle: Layer | null = null;
  private readonly riffle: Layer | null = null;
  private readonly swell = new Drift(random, 0.75, 1.15, [3, 9], 2.5);
  /** Moving water shifts all the time: its low and high parts come and go apart, several times a second. */
  private readonly shift = [new Drift(random, 0.5, 1.2, [0.2, 0.9], 0.25), new Drift(random, 0.45, 1.25, [0.12, 0.6], 0.15)];

  constructor(kit: Kit, samples: Samples) {
    const c = kit.ctx;
    // Each stream has its own voice, a little higher or lower than the next one.
    const buf = samples.loop('stream');
    this.rec = buf ? new Layer(kit, looped(kit, buf, rand(0.9, 1.12)), [filter(c, 'lowpass', 6000)], 0, 0.1) : null;
    if (this.rec) return;
    this.low = new Layer(kit, looped(kit, kit.pink), [filter(c, 'bandpass', 420, 0.7), filter(c, 'lowpass', 3000)], 0, 0.1);
    this.high = new Layer(kit, looped(kit, kit.pink), [filter(c, 'bandpass', 1300, 0.6), filter(c, 'lowpass', 3000)], 0, 0.1);
    this.trickle = new Layer(kit, looped(kit, kit.trickle, rand(0.85, 1.2)), [filter(c, 'lowpass', 5000)], 0, 0.12);
    this.riffle = new Layer(kit, looped(kit, kit.riffle, rand(0.85, 1.15)), [filter(c, 'lowpass', 5000)], 0, 0.1);
  }

  update(h: Heard | null, now: number, dt: number): void {
    // A stream is a near sound: off a little way it's only just there, to be listened for.
    const near = h ? Math.min(1, h.level / 0.4) : 0;
    const a = h ? h.level * h.level * near * near * MIX.stream * this.swell.step(now, dt) : 0;
    const rough = h?.rough ?? 0;
    const cut = h ? cutoff(h) : 1000;
    const pan = h ? panOf(h.dir, h.dist) : 0;
    if (this.rec) {
      // Slow water is the same sound quieter and duller; steep water all of it.
      this.rec.set(a * 1.6 * (0.5 + 0.9 * rough));
      this.rec.tune(0, Math.min(cut, 1400 + 5200 * rough));
      if (h) this.rec.panTo(pan);
      return;
    }
    const [x, y] = this.shift.map((d) => d.step(now, dt)) as [number, number];
    const soft = a * (1 - TUNE.streamBubbles);
    const bub = a * TUNE.streamBubbles;
    this.low!.set(soft * 0.9 * (0.7 + 0.5 * rough) * x, 0.12);
    this.low!.tune(1, cut);
    this.high!.set(soft * 0.9 * (0.3 + 0.85 * rough) * y, 0.08);
    this.high!.tune(1, Math.min(cut, 1800 + 2200 * rough));
    this.trickle!.set(bub * 0.5 * (1 - 0.7 * rough));
    this.trickle!.tune(0, Math.min(cut, 5000));
    this.riffle!.set(bub * (0.5 + 0.75 * rough));
    this.riffle!.tune(0, Math.min(cut, 5000));
    if (h) for (const l of [this.low!, this.high!, this.trickle!, this.riffle!]) l.panTo(pan);
  }
}

class LakeVoice implements WaterVoice {
  dir = -2;
  private readonly kit: Kit;
  /** The recording (water lapping on a shore), when there is one; or else synthesized waves. */
  private readonly rec: Held | null;
  private readonly laps = new Every(random);
  /** Waves come in sets: a few close together, then a wait. */
  private readonly sets = new Drift(random, 0.2, 1, [4, 12], 2);

  constructor(kit: Kit, samples: Samples) {
    this.kit = kit;
    const buf = samples.loop('lake');
    this.rec = buf ? new Held(kit, buf, { copies: 1, near: [0.65, 1.1], every: [3, 9], ease: 2.5, spread: 0.2, verb: 0.05 }) : null;
  }

  update(h: Heard | null, now: number, dt: number): void {
    const a = h ? h.level * h.level * MIX.lake : 0;
    if (this.rec) return this.rec.set(a * 2, now, dt, h ? panOf(h.dir, h.dist) : 0, h ? cutoff(h) : undefined);
    const set = this.sets.step(now, dt);
    if (!h) return this.laps.stop();
    const pan = panOf(h.dir, h.dist);
    const cut = cutoff(h);
    // A wave: it rises, slaps, and draws back over the stones. No two the same size or the same time apart.
    this.laps.run(now, () => rand(0.9, 3) / (0.35 + 0.65 * set), (at) => {
      const g = a * rand(0.25, 1.2) * (0.5 + 0.5 * set);
      const p = pan + rand(-0.25, 0.25);
      burst(this.kit, { at, buf: this.kit.pink, type: 'lowpass', freq: Math.min(cut, rand(450, 900)), gain: g, dur: rand(0.5, 1.3), attack: rand(0.25, 0.6), pan: p });
      if (random() < 0.7) burst(this.kit, { at: at + rand(0.3, 0.6), buf: this.kit.pink, type: 'bandpass', freq: Math.min(cut, rand(900, 1900)), q: 0.7, gain: g * 0.6, dur: rand(0.08, 0.25), attack: 0.01, pan: p });
      burst(this.kit, { at: at + rand(0.6, 1), buf: this.kit.pink, type: 'bandpass', freq: 1800, q: 0.4, gain: g * 0.25, dur: rand(0.5, 1.1), attack: 0.15, pan: p, dull: Math.min(cut, 4000) });
    });
  }
}

/** Sounds of one kind from up to `n` ways, each kept on the same voice while its way holds. */
class Voices<V extends WaterVoice> {
  private readonly voices: V[];

  constructor(n: number, make: () => V) {
    this.voices = Array.from({ length: n }, make);
  }

  update(heard: Heard[], now: number, dt: number): void {
    const free = new Set(this.voices);
    const todo: Heard[] = [];
    for (const h of heard.slice(0, this.voices.length)) {
      const same = [...free].find((v) => v.dir === h.dir);
      if (same) {
        free.delete(same);
        same.update(h, now, dt);
      } else todo.push(h);
    }
    for (const h of todo) {
      const v = [...free][0]!;
      free.delete(v);
      v.dir = h.dir;
      v.update(h, now, dt);
    }
    for (const v of free) {
      v.dir = -2;
      v.update(null, now, dt);
    }
  }
}

// ---- Wind ----

/** Loops that sound together as one source: each into its own node, all of them heard at `out`. */
function both(out: AudioNode, ...parts: [Loop, AudioNode][]): () => LiveSource {
  return () => {
    const live = parts.map(([loop, into]) => {
      const src = loop.start();
      src.node.connect(into);
      return src;
    });
    return { node: out, stop: () => live.forEach((src) => src.stop()) };
  };
}

class Wind {
  private readonly kit: Kit;
  private readonly body: Layer;
  private readonly mid: Layer;
  private readonly whistles: Layer[];
  private readonly sough: Layer[];
  private readonly leaves: Layer[];
  private readonly gust = new Gusts(random);
  /** The trees on each side answer the same gust, one side more than the other as it passes. */
  private readonly sides = [new Gusts(random), new Gusts(random)];
  private readonly sway = new Drift(random, -0.5, 0.5, [3, 8], 3);
  private readonly whistleAt = [new Drift(random, 700, 1500, [2, 6], 2), new Drift(random, 1100, 1900, [2, 6], 2)];
  private readonly knocks = new Every(random);
  private readonly creaks = new Every(random);

  constructor(kit: Kit) {
    const c = kit.ctx;
    this.kit = kit;
    // Wind itself is low: a rush that opens up as it blows harder, with almost nothing above a few kHz.
    this.body = new Layer(kit, looped(kit, kit.brown), [filter(c, 'lowpass', 300, 0.5)]);
    this.mid = new Layer(kit, looped(kit, kit.pink), [filter(c, 'bandpass', 400, 0.5), filter(c, 'lowpass', 1600)]);
    this.whistles = [0, 1].map(() => new Layer(kit, looped(kit, kit.pink), [filter(c, 'bandpass', 1000, 22)]));
    // Evergreens: a soft sough like far surf, in two halves left and right that swell apart.
    this.sough = [-0.6, 0.6].map((p) => new Layer(kit, looped(kit, kit.pink), [filter(c, 'highpass', 220), filter(c, 'lowpass', 1500, 0.5)], p));
    // Aspen leaves: a soft rustle, with their pattering against each other slowed and kept low under it.
    this.leaves = [-0.5, 0.5].map((p) => {
      const sum = c.createGain();
      const rustle = c.createGain();
      rustle.gain.value = 0.55;
      const hiss = looped(kit, kit.pink);
      const band = filter(c, 'bandpass', 1500, 0.5);
      band.connect(rustle).connect(sum);
      const patter = c.createGain();
      patter.gain.value = 0.3;
      const taps = looped(kit, kit.drops, rand(0.4, 0.5));
      patter.connect(sum);
      return new Layer(kit, both(sum, [hiss, band], [taps, patter]), [filter(c, 'lowpass', 3200, 0.5)], p);
    });
  }

  update(h: Hearing | null, now: number, dt: number): void {
    if (!h) {
      for (const l of [this.body, this.mid, ...this.whistles, ...this.sough, ...this.leaves]) l.set(0);
      return;
    }
    const b = h.beds;
    const w = b.wind;
    const g = this.gust.step(now, dt);
    // A breeze is mostly lulls with a breath now and then; a gale lets up less.
    const lull = clamp(0.1 + 0.15 * (w - 0.3), 0.2, 0.25);
    const blow = w * (lull + (1 - lull) * g);
    // The deep, low tone of the wind itself is under every wind (the user's ear: the ridge gale has it, and
    // the others wanted it), strongest in the open and up high.
    const openness = 0.45 + 0.55 * b.open * (0.45 + 0.55 * b.exposed);
    // A breeze moves far less air than a gale, but it's still heard, mostly in the trees: lift the light
    // winds. (Second pass, 2026-11-28, the user: "low levels of wind are too strong sounding". The lift was
    // 1 + 6 light², and the mid band's 1 + 5 light on top: a breeze's hiss was as loud as a gale's. Now a
    // breeze of 0.2 is about 17 dB under a gale, 0.4 about 9 dB.)
    const light = 1 - Math.min(1, w);
    const lift = (1 + 2.5 * light * light) * MIX.wind;
    this.body.set(blow * blow * 0.55 * openness * lift * (1 + 0.4 * light), 0.3);
    this.body.tune(0, 140 + 600 * blow, 0.3);
    this.body.panTo(this.sway.step(now, dt));
    this.mid.set(blow * blow * 0.12 * (1 + 1 * light) * openness * lift, 0.3);
    this.mid.tune(0, 300 + 450 * blow, 0.3);
    this.whistles.forEach((l, k) => {
      l.set(b.exposed > 0.4 && blow > 0.6 ? (blow - 0.6) * b.exposed * 0.05 * g * MIX.wind : 0, 0.3);
      l.tune(0, this.whistleAt[k]!.step(now, dt) * (0.8 + 0.4 * blow), 0.8);
    });
    this.sides.forEach((side, k) => {
      const t = w * (lull + (1 - lull) * Math.min(1, g * (0.5 + 1.1 * side.step(now, dt))));
      this.sough[k]!.set(b.conifer * t * t * 1.1 * lift, 0.4);
      this.sough[k]!.tune(1, 800 + 1700 * t, 0.4);
      // Aspen leaves tremble in the slightest air, until they've fallen.
      this.leaves[k]!.set(b.aspen * (1 - b.bare) * t * (0.4 + 0.4 * light) * MIX.wind, 0.5);
    });
    const bareTrees = b.aspen * b.bare + (b.conifer > 0.2 ? 0.15 : 0);
    if (bareTrees > 0.1 && w > 0.3) {
      this.knocks.run(now, () => rand(0.5, 5) / (bareTrees * w * (0.3 + g)), (at) => call.knock(this.kit, { at, pan: rand(-0.8, 0.8), gain: 0.008 * w * rand(0.4, 1.2), verb: 0.2 }));
    } else this.knocks.stop();
    if (b.conifer + b.aspen > 0.35 && w > 0.6) {
      this.creaks.run(now, () => rand(5, 25) / w, (at) => call.creak(this.kit, { at, pan: rand(-0.7, 0.7), gain: 0.005 * w, verb: 0.3 }));
    } else this.creaks.stop();
  }
}

// ---- Rain ----

/** What rain sounds like by what it lands on: how much of each part, how dull, and how high the drops ring. */
const RAIN = {
  open: { wash: 1, cut: 3200, drops: 1, pitch: 1, plops: 0.4, low: 1 },
  canopy: { wash: 0.8, cut: 1900, drops: 0.7, pitch: 0.7, plops: 0.7, low: 0.8 },
  shelter: { wash: 0.6, cut: 1100, drops: 0.6, pitch: 0.45, plops: 0.9, low: 0.6 },
  lake: { wash: 1, cut: 4200, drops: 0.8, pitch: 1.2, plops: 0.2, low: 1 },
} as const;

/** How recorded rain is played by what it lands on: how much of the open rain, how dull, and which other recording. */
const WET = {
  open: { main: 1, cut: 12000, also: '' },
  canopy: { main: 0.45, cut: 2600, also: 'leaves' },
  shelter: { main: 0.3, cut: 1000, also: 'roof' },
  lake: { main: 1, cut: 12000, also: 'lake' },
} as const;

class Rain {
  /**
   * Recorded rain, when there is any: light, steady, and heavy, crossed over by how hard it's raining; and
   * rain on leaves, on a roof, and on water, for where the kid is.
   */
  private readonly rec: Partial<Record<'drizzle' | 'rain' | 'downpour' | 'leaves' | 'roof' | 'lake', Held>> = {};
  /** Or synthesized: a matted wash with soft drops under it. */
  private readonly wash: Layer;
  private readonly drops: Layer;
  private readonly plops: Layer;
  private readonly dropsLoop: Loop;
  private readonly plopsLoop: Loop;
  /** Rain comes in sheets: heavier and lighter over many seconds, with a shiver in it. */
  private readonly sheets = new Drift(random, 0.7, 1.15, [3, 10], 3);
  private readonly shiver = new Drift(random, 0.8, 1.1, [0.3, 1.2], 0.3);
  /**
   * The hiss of heavy rain out in the open: the downpour recording was made from indoors and has almost
   * nothing above 4 kHz (8 kHz band 6 dB under the steady rain's), so heavy rain sounded like being inside
   * (the user, 2026-11-28). A bright, matted wash over it puts the top back.
   */
  private readonly top: Layer;
  private readonly topShiver = new Drift(random, 0.75, 1.15, [0.2, 0.9], 0.25);
  /** Drops falling off the leaves and needles, and the overhang's lip, one by one. */
  private readonly drips = new Every(random);
  private readonly dripBursts = new Drift(random, 0.3, 1.4, [1, 5], 1.5);
  private readonly kit: Kit;

  constructor(kit: Kit, samples: Samples) {
    const c = kit.ctx;
    this.kit = kit;
    this.top = new Layer(kit, looped(kit, kit.pink), [filter(c, 'highpass', 2600, 0.6), filter(c, 'lowpass', 10000, 0.5)]);
    const keys = { drizzle: 'drizzle', rain: 'rain', downpour: 'downpour', leaves: 'rain-leaves', roof: 'rain-roof', lake: 'rain-lake' } as const;
    for (const [name, key] of Object.entries(keys) as [keyof typeof keys, string][]) {
      const buf = samples.loop(key);
      // Two copies of each, left and right, started at different places: wide, and never quite repeating.
      if (buf) this.rec[name] = new Held(kit, buf, { copies: 2, near: [0.8, 1.1], every: [2, 8], ease: 2.5, spread: 0.8 });
    }
    // Most of rain is the rain all round, where no one drop can be told from the next: a soft, matted wash.
    this.wash = new Layer(kit, looped(kit, kit.pink), [filter(c, 'bandpass', 800, 0.35), filter(c, 'lowpass', 3200)]);
    this.dropsLoop = looped(kit, kit.drops);
    this.drops = new Layer(kit, this.dropsLoop, [filter(c, 'lowpass', 4500)]);
    this.plopsLoop = looped(kit, kit.plops);
    this.plops = new Layer(kit, this.plopsLoop, [filter(c, 'lowpass', 2500)]);
  }

  update(h: Hearing | null, now: number, dt: number): void {
    const r = h?.beds.rain ?? 0;
    const s = h?.beds.surface ?? 'open';
    const heavy = clamp((r - 0.75) / 0.25, 0, 1);
    this.dripping(h?.beds.drip ?? 0, r, now, dt);
    if (this.rec.rain) return this.recorded(r, s, heavy, now, dt);
    const at = r * r * 0.45 * MIX.rain * this.sheets.step(now, dt);
    const m = RAIN[s];
    // Heavy rain isn't only louder: its big drops stand apart from the wash.
    const part = Math.min(0.8, TUNE.rainDrops + 0.25 * heavy);
    const sep = at * part;
    this.wash.set(at * (1 - part) * m.wash * 0.75 * this.shiver.step(now, dt), 0.4);
    this.wash.tune(1, m.cut, 0.8);
    this.drops.set(sep * m.drops * 0.7, 0.8);
    this.drops.tune(0, m.cut * 1.4, 0.8);
    this.dropsLoop.tune(m.pitch, 0.5, this.drops.live);
    this.plops.set(sep * m.plops * 0.5, 0.8);
    this.plopsLoop.tune(m.low, 0.5, this.plops.live);
  }

  /**
   * Recorded: drizzle up to about 0.45, steady rain round 0.7, a downpour from 0.9, each fading into the
   * next. A recording already sounds as hard as it rained, so the level moves much less than the rain does.
   */
  private recorded(r: number, s: Beds['surface'], heavy: number, now: number, dt: number): void {
    const w = WET[s];
    const light = this.rec.drizzle ? clamp((0.62 - r) / 0.25, 0, 1) : 0;
    const hard = this.rec.downpour ? heavy : 0;
    const level = r > 0 ? (0.03 + 0.18 * r * r) * MIX.rain * this.sheets.step(now, dt) : 0;
    const also = w.also ? this.rec[w.also] : undefined;
    // Under leaves or a roof, the rain all round is duller and farther, and the rain on them is what's heard.
    const main = also ? w.main : s === 'open' ? 1 : 0.8;
    const cut = also || s === 'open' ? w.cut : s === 'lake' ? 12000 : w.cut * 1.2;
    // Out in it, heavy rain keeps the steady rain's recording and only some of the (indoor) downpour's body,
    // with the bright hiss over both; under a roof the downpour is the right sound as it is.
    const under = s === 'shelter';
    this.rec.drizzle?.set(level * main * light * 1.6, now, dt, 0, cut);
    this.rec.rain!.set(level * main * (1 - light) * (1 - hard * (under ? 1 : 0.35)) * (1 + (under ? 0 : 0.25 * hard)), now, dt, 0, cut);
    this.rec.downpour?.set(level * main * hard * (under ? 1.2 : 0.55), now, dt, 0, cut);
    const open = s === 'open' || s === 'lake' ? 1 : s === 'canopy' ? 0.35 : 0;
    this.top.set(r > 0 ? level * TUNE.rainTop * open * (0.15 + 0.85 * hard) * r * this.topShiver.step(now, dt) : 0, 0.3);
    this.top.tune(1, s === 'canopy' ? 4000 : 10000);
    for (const name of ['leaves', 'roof', 'lake'] as const) this.rec[name]?.set(name === w.also ? level : 0, now, dt);
  }

  /**
   * Drips: from the leaves and needles round about while it rains and for a while after, and off the
   * overhang's lip. Mostly soft taps on leaves and litter, some heavier drops, now and then one into a
   * puddle; they come in little runs (a branch shedding its load) with lulls between.
   */
  private dripping(d: number, r: number, now: number, dt: number): void {
    const runs = this.dripBursts.step(now, dt);
    if (d < 0.03) return this.drips.stop();
    this.drips.run(now, () => rand(0.03, 0.45) / (d * 3 * runs + 0.15), (at) => {
      const far = rand(0, 1);
      // In rain, the drops close by stand out over it (big, gathered drops falling from the branches).
      const g = TUNE.drips * Math.sqrt(d) * (1 + 2 * r) * (1 - 0.7 * far) * rand(0.35, 1);
      const place = { at, pan: rand(-0.9, 0.9), verb: 0.05 + 0.2 * far, dull: 9000 - 5000 * far };
      const kind = random();
      if (kind < 0.72) burst(this.kit, { ...place, buf: this.kit.pink, type: 'bandpass', freq: rand(1400, 4200), q: rand(1.2, 2.5), gain: g, dur: rand(0.012, 0.035), attack: 0.001 });
      else if (kind < 0.94) burst(this.kit, { ...place, buf: this.kit.pink, type: 'bandpass', freq: rand(450, 1000), q: 1.4, gain: g * 1.3, dur: rand(0.035, 0.07), attack: 0.002 });
      else blip(this.kit, { ...place, freq: rand(1000, 1500), to: rand(1150, 1700), gain: g * 0.5, dur: rand(0.03, 0.05), attack: 0.002 });
    });
  }
}

// ---- Insects ----

/** Oscillators sounding together as one source (made afresh each time their layer wakes). */
type Tones = LiveSource & { oscs: OscillatorNode[] };

/** Sawtooths at these pitches, each into its own node (or straight out, when there is one and no `into`), all heard at `out`. */
function tones(ctx: BaseAudioContext, parts: { base: number; into?: AudioNode }[], out?: AudioNode): () => Tones {
  return () => {
    const oscs = parts.map(({ base, into }) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = base;
      if (into) o.connect(into);
      o.start();
      return o;
    });
    return {
      node: out ?? oscs[0]!,
      oscs,
      stop: () =>
        oscs.forEach((o) => {
          o.stop();
          o.disconnect();
        }),
    };
  };
}

class Insects {
  private readonly kit: Kit;
  /** Mosquitoes at the ear: each comes and goes, and wavers in pitch as it flies about. */
  private readonly whines: { layer: Layer<Tones>; near: Drift; pan: Drift; pitch: Drift; base: number }[];
  private readonly swarm: Layer<Tones>;
  private readonly cloud: { base: number; d: Drift }[];
  private readonly mill = new Drift(random, 0.45, 1.2, [0.8, 4], 1);
  private readonly flies: { base: number; d: Drift; g: GainNode; near: Drift }[];
  private readonly fly: Layer<Tones>;
  /** Crickets: each keeps its own time, sings a while, and stops a while. */
  private readonly chirps: { every: Every; pan: number; freq: number; pace: number; far: number; until: number; singing: boolean }[];
  private readonly samples: Samples;
  /** The recordings, where there are any: they play in place of the oscillators above. */
  private readonly whineRec: Held | null;
  private readonly swarmRec: Held | null;
  private readonly fliesRec: Held | null;

  constructor(kit: Kit, samples: Samples) {
    const c = kit.ctx;
    this.kit = kit;
    this.samples = samples;
    // With no recording of their own, mosquitoes and a swarm are the flies' recording played higher.
    const rec = (key: string, o: ConstructorParameters<typeof Held>[2], higher = 1) => {
      const own = samples.loop(key);
      const buf = own ?? (higher > 1 ? samples.loop('flies') : null);
      return buf ? new Held(kit, buf, { ...o, rate: own ? 1 : higher }) : null;
    };
    // Mosquitoes come right up to the ear and are gone again; flies circle; a swarm mills where it is.
    this.whineRec = rec('whine', { copies: 2, near: [-0.7, 1], every: [0.8, 3.5], ease: 0.8, spread: 0.9 }, 2.7);
    // A swarm is a cloud, not one insect (the user, 2026-11-28: "sounds like one insect not a bunch"): many
    // copies, each at its own pitch, each passing near and off again quickly, none ever all gone.
    const swarmBuf = samples.loop('swarm') ?? samples.loop('flies');
    this.swarmRec = swarmBuf ? new Held(kit, swarmBuf, { copies: 7, near: [0.25, 1], every: [0.25, 1.4], ease: 0.3, spread: 0.6, verb: 0.15, rates: [1.9, 3.4] }) : null;
    this.fliesRec = rec('flies', { copies: 2, near: [-0.4, 1], every: [0.4, 2.2], ease: 0.45, spread: 0.3 });
    this.whines = [0, 1, 2].map(() => {
      const base = rand(520, 700);
      return { base, layer: new Layer(kit, tones(c, [{ base }]), [filter(c, 'bandpass', 1400, 0.8), filter(c, 'lowpass', 5000)]), near: new Drift(random, -0.9, 1, [0.7, 3], 0.7), pan: new Drift(random, -1, 1, [0.4, 1.5], 0.5), pitch: new Drift(random, -1, 1, [0.1, 0.4], 0.15) };
    });
    // Under it, the hum of the cloud: a dozen thin whines, each wandering in pitch on its own, beating
    // against each other.
    const sum = c.createGain();
    sum.gain.value = 0.3;
    this.cloud = Array.from({ length: 12 }, () => ({ base: rand(430, 780), d: new Drift(random, -1, 1, [0.15, 0.9], 0.2) }));
    this.swarm = new Layer(kit, tones(c, this.cloud.map(({ base }) => ({ base, into: sum })), sum), [filter(c, 'bandpass', 1100, 0.9), filter(c, 'lowpass', 3000)], 0, 0.15);
    const fsum = c.createGain();
    this.flies = [0, 1, 2, 3].map(() => {
      const base = rand(160, 240);
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(fsum);
      // Each fly circles: near and loud, then off again.
      return { base, d: new Drift(random, -1, 1, [0.08, 0.5], 0.1), g, near: new Drift(random, 0, 1, [0.3, 1.8], 0.35) };
    });
    this.fly = new Layer(kit, tones(c, this.flies.map(({ base, g }) => ({ base, into: g })), fsum), [filter(c, 'lowpass', 1600), filter(c, 'highpass', 140)], 0, 0.05);
    this.chirps = [-0.7, 0.2, 0.75, -0.25, 0.5].map((pan) => ({ every: new Every(random), pan, freq: rand(3900, 4800), pace: rand(0.9, 1.1), far: rand(0.25, 1), until: 0, singing: random() < 0.6 }));
  }

  update(h: Hearing | null, now: number, dt: number): void {
    const whine = h?.beds.whine ?? 0;
    this.whineRec?.set(whine * 0.22, now, dt);
    for (const m of this.whines) {
      const near = Math.max(0, m.near.step(now, dt));
      m.layer.set(this.whineRec ? 0 : whine * 0.02 * near * near, 0.2);
      m.layer.panTo(m.pan.step(now, dt), 0.2);
      const pitch = m.base * (1 + 0.04 * m.pitch.step(now, dt) + 0.03 * near);
      m.layer.live?.oscs[0]!.frequency.setTargetAtTime(pitch, now, 0.05);
    }
    const sw = h?.sources.find((s) => s.kind === 'swarm') ?? null;
    // Seven copies at about a third each are about as loud as the old three.
    this.swarmRec?.set(sw ? sw.level * sw.level * MIX.swarm * 9 * 0.6 : 0, now, dt, sw ? panOf(sw.dir, sw.dist) : 0, sw ? cutoff(sw) : undefined);
    this.swarm.set(sw ? sw.level * sw.level * MIX.swarm * (this.swarmRec ? 0.35 : 1) * this.mill.step(now, dt) : 0, 0.4);
    if (sw) {
      this.swarm.panTo(panOf(sw.dir, sw.dist));
      this.swarm.tune(1, cutoff(sw));
      this.cloud.forEach((v, k) => {
        const pitch = v.base * (1 + 0.05 * v.d.step(now, dt));
        this.swarm.live?.oscs[k]!.frequency.setTargetAtTime(pitch, now, 0.08);
      });
    }
    const fl = h?.sources.find((s) => s.kind === 'flies') ?? null;
    this.fliesRec?.set(fl ? fl.level * fl.level * MIX.flies * 9 : 0, now, dt, fl ? panOf(fl.dir, fl.dist) : 0, fl ? cutoff(fl) : undefined);
    this.fly.set(fl && !this.fliesRec ? fl.level * fl.level * MIX.flies : 0, 0.3);
    if (fl) {
      this.fly.panTo(panOf(fl.dir, fl.dist));
      this.flies.forEach((f, k) => {
        const pitch = f.base * (1 + 0.12 * f.d.step(now, dt));
        this.fly.live?.oscs[k]!.frequency.setTargetAtTime(pitch, now, 0.05);
        const near = f.near.step(now, dt);
        f.g.gain.setTargetAtTime(near * near, now, 0.1);
      });
    }
    // Crickets: the warmer, the faster (about 7 chirps a minute a degree, plus 30).
    const cr = h?.beds.crickets ?? 0;
    for (const c of this.chirps) {
      if (now >= c.until) {
        c.singing = !c.singing;
        c.until = now + (c.singing ? rand(5, 35) : rand(2, 14));
      }
      if (cr < 0.1 || !c.singing) {
        c.every.stop();
        continue;
      }
      const gap = (60 / (7 * Math.max(4, h!.beds.temp) + 30)) * c.pace;
      c.every.run(now, () => gap * rand(0.94, 1.06), (at) => call.cricket(this.kit, this.samples, { at, pan: c.pan, gain: 0.03 * cr * c.far * rand(0.7, 1.1), freq: c.freq, verb: 0.1 + 0.2 * (1 - c.far), dull: 4000 + 8000 * c.far }));
    }
  }
}

// ---- Birds, thunder, and the animals' calls ----

/** How often each animal's call comes (seconds), and how loud it plays at loudness 1. */
const CALLS: Partial<Record<SourceKind, { gap: [number, number]; mix: number; first: [number, number] }>> = {
  jay: { gap: [3, 9], mix: 0.6, first: [0.2, 2] },
  whistle: { gap: [1.5, 4], mix: 1, first: [0, 0.2] },
  bear: { gap: [1.5, 6], mix: 0.6, first: [0.5, 3] },
  bugle: { gap: [20, 50], mix: 0.7, first: [2, 8] },
  gnaw: { gap: [2, 5], mix: 0.9, first: [0.5, 2] },
  scurry: { gap: [3, 8], mix: 1, first: [0.5, 3] },
  rockfall: { gap: [10, 35], mix: 1, first: [2, 10] },
  rise: { gap: [2, 6], mix: 0.45, first: [0.5, 3] },
  splash: { gap: [1, 4], mix: 0.6, first: [0.3, 2] },
};

export class Ambience {
  private readonly kit: Kit;
  private readonly life: Kit;
  private readonly samples: Samples;
  private readonly falls: Voices<FallsVoice>;
  private readonly streams: Voices<StreamVoice>;
  private readonly lakes: Voices<LakeVoice>;
  private readonly wind: Wind;
  private readonly rain: Rain;
  private readonly insects: Insects;
  private readonly fire: Layer;
  private readonly crackles = new Every(random);
  /** Recorded: a fire's crackle, and a dawn chorus to hold under the single songs. */
  private readonly fireRec: Held | null;
  private readonly crackleRec: Held | null;
  private readonly chorusRec: Held | null;
  private readonly flames = new Drift(random, 0.4, 1.2, [0.3, 1.4], 0.4);
  private readonly birds = new Every(random);
  private readonly thunders = new Every(random);
  private rumbling = false;
  private readonly calls = new Map<string, Every>();
  /** This valley's birds: a few of the song kinds. */
  private readonly chorus: number[];
  private last = 0;

  /** `bed` takes the weather, the water, and a fire; `life` the birds, insects, and animals. */
  constructor(bed: Kit, life: Kit, samples: Samples) {
    const kit = bed;
    this.kit = bed;
    this.life = life;
    this.samples = samples;
    this.falls = new Voices(2, () => new FallsVoice(kit, samples));
    this.streams = new Voices(3, () => new StreamVoice(kit, samples));
    this.lakes = new Voices(2, () => new LakeVoice(kit, samples));
    this.wind = new Wind(kit);
    this.rain = new Rain(kit, samples);
    this.insects = new Insects(life, samples);
    this.fire = new Layer(kit, looped(kit, kit.brown), [filter(kit.ctx, 'lowpass', 400)]);
    const flame = samples.loop('fire');
    this.fireRec = flame ? new Held(kit, flame, { copies: 2, near: [0.6, 1.15], every: [0.5, 2.5], ease: 0.6, spread: 0.12 }) : null;
    const crackle = samples.loop('crackle');
    this.crackleRec = crackle ? new Held(kit, crackle, { copies: 1, near: [0.4, 1.2], every: [0.5, 3], ease: 0.6, spread: 0.1 }) : null;
    const dawn = samples.loop('chorus');
    this.chorusRec = dawn ? new Held(life, dawn, { copies: 2, near: [0.75, 1.1], every: [2, 7], ease: 2, spread: 0.7, verb: 0.15 }) : null;
    const kinds = [0, 1, 2, 3, 4, 5].sort(() => random() - 0.5);
    this.chorus = kinds.slice(0, 4);
  }

  update(h: Hearing | null): void {
    const now = this.kit.ctx.currentTime;
    const dt = Math.min(0.5, Math.max(0, now - this.last));
    this.last = now;
    const of = (k: SourceKind) => (h ? h.sources.filter((s) => s.kind === k) : []);
    this.falls.update(of('falls'), now, dt);
    this.streams.update(of('stream'), now, dt);
    this.lakes.update(of('lake'), now, dt);
    this.wind.update(h, now, dt);
    this.rain.update(h, now, dt);
    this.insects.update(h, now, dt);
    // A fire: the low breath of the flames, and crackles.
    const fire = of('fire')[0];
    this.fire.set(fire && !this.fireRec ? fire.level * fire.level * MIX.fire * 0.5 * this.flames.step(now, dt) : 0, 0.2);
    this.fireRec?.set(fire ? fire.level * fire.level * MIX.fire * 3 : 0, now, dt, fire ? panOf(fire.dir, fire.dist) : 0, fire ? cutoff(fire) : undefined);
    this.crackleRec?.set(fire ? fire.level * fire.level * MIX.fire * 1.2 : 0, now, dt, fire ? panOf(fire.dir, fire.dist) : 0, fire ? cutoff(fire) : undefined);
    if (fire && this.fireRec) {
      this.fire.panTo(panOf(fire.dir, fire.dist));
      this.crackles.stop();
    } else if (fire) {
      const pan = panOf(fire.dir, fire.dist);
      this.fire.panTo(pan);
      const g = fire.level * fire.level * MIX.fire;
      // Crackles come in little runs, with quiet between.
      this.crackles.run(now, () => (random() < 0.3 ? rand(0.5, 2.2) : rand(0.02, 0.22)), (at) => call.crackle(this.kit, { at, pan: pan + rand(-0.1, 0.1), gain: g * rand(0.4, 2), dull: cutoff(fire) }));
    } else this.crackles.stop();
    // The dawn chorus, under the single songs: only when there are many birds.
    const many = h ? clamp((h.beds.birds - 0.3) / 0.7, 0, 1) : 0;
    this.chorusRec?.set(many * many * 0.4, now, dt);
    if (!h) {
      this.birds.stop();
      this.thunders.stop();
      this.rumbling = false;
      this.calls.clear();
      return;
    }
    const b = h.beds;
    // Small birds all round, each at its own distance.
    if (b.birds > 0.05) {
      // A chorus is many birds at once; a quiet afternoon, one now and then.
      // (A recorded song is a whole phrase, seconds long: fewer of them, over the recorded chorus.)
      const real = call.has(this.samples, 'bird');
      this.birds.run(now, () => (real ? rand(0.5, 3) / (Math.min(b.birds, 0.3) * 1.6 + 0.08) : rand(0.1, 0.9) / (b.birds * b.birds * 6 + 0.1)), (at) => {
        const far = rand(0, 1);
        call.bird(this.life, this.samples, { at, kind: this.chorus[Math.floor(rand(0, this.chorus.length))]!, pan: rand(-0.9, 0.9), gain: (real ? 0.12 : 0.07) * Math.sqrt(Math.min(b.birds, real ? 0.4 : 1)) * (1 - far * 0.75), dull: 12000 - far * 8000, verb: 0.1 + far * 0.4 });
      });
    } else this.birds.stop();
    // Thunder before a storm: far rumbles, nearer and more often as it comes.
    const rumbling = b.thunder > 0 || b.thunderNear;
    if (rumbling && !this.rumbling) this.thunders.from(now + rand(2, 7));
    this.rumbling = rumbling;
    if (b.thunder > 0 && !b.thunderNear) {
      this.thunders.run(now, () => rand(20, 70) / b.thunder, (at) => call.thunder(this.kit, this.samples, { at, near: false, gain: 0.18 * b.thunder, pan: rand(-0.6, 0.6) }));
    } else if (b.thunderNear) {
      this.thunders.run(now, () => rand(25, 60), (at) => call.thunder(this.kit, this.samples, { at, near: false, gain: 0.2, pan: rand(-0.8, 0.8) }));
    } else this.thunders.stop();
    // The animals, each way it's heard from.
    const live = new Set<string>();
    for (const s of h.sources) {
      const c = CALLS[s.kind];
      if (!c) continue;
      const key = `${s.kind}:${s.dir}`;
      live.add(key);
      let e = this.calls.get(key);
      if (!e) {
        e = new Every(random);
        this.calls.set(key, e);
        // The first call comes soon after it can be heard.
        e.from(now + rand(c.first[0], c.first[1]));
      }
      const o = { pan: panOf(s.dir, s.dist), gain: s.level * s.level * c.mix, dull: cutoff(s), verb: verbOf(s) };
      e.run(now, () => rand(c.gap[0], c.gap[1]), (at) => this.play(s.kind, { ...o, at }));
    }
    for (const k of [...this.calls.keys()]) if (!live.has(k)) this.calls.delete(k);
  }

  /** A close crack of thunder, a moment after the flash (`delay` seconds). */
  lightning(delay: number): void {
    call.thunder(this.kit, this.samples, { at: this.kit.ctx.currentTime + delay, near: delay < 1.5, gain: delay < 1.5 ? 0.4 : 0.25, pan: rand(-0.5, 0.5) });
  }

  private play(kind: SourceKind, o: call.Call): void {
    const k = this.life;
    const sm = this.samples;
    switch (kind) {
      case 'jay':
        return call.jay(k, sm, o);
      case 'whistle':
        return call.whistle(k, sm, o);
      case 'bear':
        return call.bear(k, sm, o);
      case 'bugle':
        return call.bugle(k, sm, o);
      case 'gnaw':
        return call.gnaw(k, sm, o);
      case 'scurry':
        return call.scurry(k, sm, o);
      case 'rockfall':
        return call.rockfall(k, sm, o);
      case 'rise':
        return call.rise(k, sm, o);
      case 'splash':
        return call.splash(k, sm, o);
      default:
        return;
    }
  }
}
