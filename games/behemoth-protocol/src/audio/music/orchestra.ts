import { bandedTail, noiseBuffer } from '@html-games/sound';
import { chain, ensemble, eq, filter, hit, lean, osc, tune, vibrato, wave, type Band, type GmVoice, type Insert, type Instrument, type Seat } from '@html-games/sound/music';
import { random } from '../random';
import type { VoiceId } from './score';

/**
 * The battle music's orchestra (SPEC §11.4 "Music"): its instruments, where each sits, the hall they
 * play in, and the levels. Synth-orchestral, after Tomita's Moog *Planets*: no samples, every voice an
 * analog-style patch (sawtooths through resonant filters, slow vibrato, pitch scoops), all in a
 * generated concert-hall reverb. The bus they play into, and what keeps the bars coming, are the sound
 * package's (`MusicEngine`, `MusicPlayer`).
 *
 * A voice has two halves. What changes with every note (pitch, envelope, the filter's sweep) is
 * built per note; what never changes (an instrument's body resonances, a vowel's formants, the
 * string machine's ensemble chorus) is built once, as its channel's insert. A note's *tone*
 * follows its dynamic (`dyn`: ghost, plain, accent), its *level* follows `vel` (the dynamic times
 * its part's gain), so turning a part down in the mix doesn't also dull it.
 *
 * Mixing levels: `BUS.level` for the whole bus, `SEATS` per voice, the layer gains in the score.
 */

/**
 * Every number below is in a table, read when it is used, so the sound desk (`../desk.ts`, FEATURES §13
 * "The sound desk") can change one while the music plays: `BUS`, `SEATS`, `BODY`, `HALL`, `PATCH`.
 */

/** The whole bus: its level under the sound effects, how much hall, the low cut, the glue, the duck. */
export const BUS = {
  /** The music bus's level, under the sound effects. */
  level: 0.34,
  /** How much of the hall is mixed in. */
  hallWet: 0.5,
  /** The bus's high-pass (Hz): the octaves below it belong to the engine's rumble (§11.4). */
  lowCut: 90,
  /** How far a note's level strays from the one before: no player strikes twice alike. */
  touch: 0.06,
  /** The compressor that holds a loud tutti together. */
  glue: { threshold: -16, knee: 8, ratio: 3, attack: 0.008, release: 0.3 },
  /** Ducking: how fast the music dips under a big sound, and how slowly it comes back (time constants, s). */
  duck: { attack: 0.015, release: 0.4 },
};

/** A voice's fixed processing, in the order it is applied: its two sides leaned together, its body's resonances, the string machine's ensemble. */
interface Body {
  lean?: number;
  eq?: { type: BiquadFilterType; f: number; gain: number; q: number }[];
  ensemble?: number;
}

const peak = (f: number, gain: number, q: number) => ({ type: 'peaking' as const, f, gain, q });
const cut = (type: 'highpass' | 'lowpass', f: number) => ({ type, f, gain: 0, q: 0.7 });

/** What never changes from note to note, built once on each voice's channel. A voice with nothing here has no insert. */
export const BODY: Record<VoiceId, Body> = {
  // Wood on string: a cello's body under the click.
  legno: { eq: [peak(260, 4, 2), peak(1150, 3, 3)] },
  strings: { lean: 0.5, eq: [peak(300, 2.5, 1.5), peak(2600, 2, 2)], ensemble: 0.6 },
  tremolo: { lean: 0.5, ensemble: 0.4 },
  basses: { lean: 0.7, eq: [peak(190, 3, 1.5)] },
  brass: { eq: [peak(1250, 4, 1.4)] },
  lowBrass: { eq: [peak(520, 4, 1.4)] },
  // Bells to the back wall: mellow and far.
  horn: { eq: [peak(450, 5, 1.5), { type: 'highshelf', f: 2200, gain: -6, q: 0.7 }] },
  timpani: {},
  snare: {},
  tamtam: {},
  cymbal: {},
  swell: {},
  bells: {},
  // "Ah": the formants a throat puts on any note it sings, then the choir's many throats.
  choir: { lean: 0.5, eq: [peak(700, 10, 4), peak(1150, 7, 6), peak(2700, 4, 8), peak(3400, 2, 8), cut('highpass', 160)], ensemble: 0.5 },
  anvil: {},
  // A double reed's nasal honk and its upper buzz.
  reed: { eq: [cut('highpass', 350), peak(1400, 8, 2.5), peak(2900, 5, 4), cut('lowpass', 4500)] },
};

/** A voice's insert, made from its body as the table stands when its channel is built. */
function body(voice: VoiceId): Insert | undefined {
  const has = BODY[voice];
  if (has.lean === undefined && !has.eq && has.ensemble === undefined) return undefined;
  return (ctx, input, running) => {
    const b = BODY[voice];
    const parts: Insert[] = [];
    if (b.lean !== undefined) parts.push(lean(b.lean));
    if (b.eq) parts.push(eq(...b.eq.map((e) => [e.type, e.f, e.gain, e.q] as const)));
    if (b.ensemble !== undefined) parts.push(ensemble(b.ensemble));
    return chain(...parts)(ctx, input, running);
  };
}

/** Per voice: level, stage position, reverb send, raggedness (and its fixed processing, from `BODY`). */
export const SEATS: Record<VoiceId, Seat> = {
  legno: { level: 0.45, pan: -0.1, wet: 0.25, loose: 0.003, insert: body('legno') },
  strings: { level: 0.18, pan: 0, wet: 0.6, loose: 0.012, insert: body('strings') },
  tremolo: { level: 0.3, pan: -0.1, wet: 0.7, loose: 0.02, insert: body('tremolo') },
  basses: { level: 0.32, pan: 0.35, wet: 0.35, loose: 0.008, insert: body('basses') },
  brass: { level: 0.26, pan: 0.2, wet: 0.4, loose: 0.006, insert: body('brass') },
  lowBrass: { level: 0.21, pan: 0.3, wet: 0.35, loose: 0.006, insert: body('lowBrass') },
  horn: { level: 0.22, pan: -0.35, wet: 0.65, loose: 0.008, insert: body('horn') },
  timpani: { level: 0.41, pan: -0.1, wet: 0.45, loose: 0.002 },
  snare: { level: 0.175, pan: 0.1, wet: 0.3, loose: 0.002 },
  tamtam: { level: 0.4, pan: -0.25, wet: 0.7, loose: 0.002 },
  cymbal: { level: 0.3, pan: 0.3, wet: 0.5, loose: 0.002 },
  swell: { level: 0.3, pan: 0.3, wet: 0.5, loose: 0.002 },
  bells: { level: 0.22, pan: 0.25, wet: 0.7, loose: 0.003 },
  choir: { level: 0.1, pan: 0, wet: 0.7, loose: 0.015, insert: body('choir') },
  anvil: { level: 0.1, pan: 0.4, wet: 0.35, loose: 0.002 },
  reed: { level: 0.19, pan: -0.2, wet: 0.45, loose: 0.004, insert: body('reed') },
};

/**
 * The hall: its reverb time (s, to -60 dB) in its low, middle, and high bands (the highs die first) and
 * where the bands divide (Hz); the impulse's length (s: the convolver levels it by its RMS, so a longer
 * one is also a louder one), the pre-delay before anything comes back (s), the tail's level and how
 * long it takes to build (s), and how many early echoes come off the stage walls.
 */
export const HALL = { low: 2.6, mid: 2.2, high: 1, lowBelow: 350, highAbove: 3200, seconds: 2.8, pre: 0.022, level: 0.07, fadeIn: 0.06, echoes: 12 };

/** A struck thing's modes: each one's ratio to the note, its level, and its seconds of ring. */
const mode = (ratio: number, level: number, ring: number) => ({ ratio, level, ring });
/** A string desk: its detune (cents) and its side (0 left, 1 right). */
const desk = (cents: number, side: number) => ({ cents, side });

/** What a string section is made of (`stringsVoice`). Times in seconds, pitches in Hz, detunes in cents. */
const STRINGS = {
  /** Seconds to full level: bowed afresh, and slurred from the note before; an accent's share of it. */
  attack: 0.35,
  slurAttack: 0.09,
  accentAttack: 0.6,
  release: 0.22,
  level: 0.3,
  /** How far the filter opens (Hz): a floor, more with the dynamic, and no further than the note's pitch times `openByPitch` plus `openOver`. */
  open: 900,
  openByDynamic: 1500,
  openByPitch: 10,
  openOver: 500,
  resonance: 0.6,
  /** Where the filter starts, against fully open: bowed afresh, slurred; and where it falls back to as the note is let go. */
  closed: 0.55,
  slurClosed: 0.85,
  letGo: 0.6,
  /** Each side's vibrato: its rate rolled between two (Hz), its depth, and when it starts and is full. */
  vibratoFrom: 4.8,
  vibratoTo: 5.8,
  vibrato: 7,
  vibratoIn: 0.15,
  vibratoFull: 0.55,
  /** How far a desk's tuning strays, note by note, and how long a slur's glide takes. */
  drift: 3,
  glide: 0.07,
  /** An accent's bite, against the note's level (none: 0). */
  bite: 0.12,
  /** The bows' shiver (tremolo only): its rate rolled between two (Hz), how deep, and the level it shivers around. */
  shiverFrom: 9.5,
  shiverTo: 12.5,
  shiver: 0.45,
  shiverLevel: 0.55,
  /** The cellos an octave over the basses (basses only): their detune either side. */
  cellos: 4,
  desks: [desk(-11, 0), desk(-4, 1), desk(5, 0), desk(12, 1)],
};

/** What a brass instrument is made of (`brassVoice`). */
const BRASS = {
  /** How far the filter opens, against the trumpets'. */
  bright: 1,
  /** Seconds to full level. */
  attack: 0.035,
  /** Cents below pitch a tongued note starts. */
  scoop: 35,
  /** The tongue's spit of air, against the note's level. */
  chiff: 0.18,
  /** Cents of vibrato on a long note, and its rate rolled between two (Hz). */
  vibrato: 4,
  vibratoFrom: 5,
  vibratoTo: 5.8,
  /** The two sawtooths' detune either side, and how far each strays. */
  detune: 6,
  drift: 2,
  /** The blare: how far the filter flies open on the attack, in multiples of the pitch (more with the dynamic), and its ceiling (Hz). */
  blare: 3.5,
  blareByDynamic: 4.5,
  blareMost: 7000,
  /** Where it settles while the note is held. */
  settle: 1.9,
  settleByDynamic: 1.4,
  settleMost: 5000,
  /** The held level against the attack's peak, and the release (a time constant). */
  sustain: 0.75,
  release: 0.09,
};

/**
 * Each instrument's own numbers, by voice: what a note is built from. `metal` is what the cymbal and
 * the swell share. Read for every note, so a change is heard on the next one.
 */
export const PATCH = {
  legno: {
    /** The second player: its level against the first, how far each sits to its side, how late it lands (rolled between two, s). */
    second: 0.6,
    spread: 0.45,
    lateFrom: 0.006,
    lateTo: 0.016,
    detune: 6,
    /** The filter that snaps shut: its resonance, how far open it starts in multiples of the pitch (more with the dynamic), its ceiling, and the seconds it takes to shut. */
    resonance: 9,
    open: 5,
    openByDynamic: 12,
    openMost: 9000,
    shut: 0.11,
    attack: 0.002,
    decay: 0.16,
    /** The wooden click: its level (more with the dynamic), its band rolled between two (Hz), and its length. */
    click: 0.3,
    clickByDynamic: 0.5,
    clickFrom: 2400,
    clickTo: 4200,
    clickDecay: 0.025,
  },
  strings: { ...STRINGS, desks: STRINGS.desks.map((d) => ({ ...d })) },
  tremolo: { ...STRINGS, attack: 0.9, bite: 0, desks: STRINGS.desks.map((d) => ({ ...d })) },
  // Cellos and basses: a quicker bow, a darker filter, two desks.
  basses: { ...STRINGS, attack: 0.1, release: 0.12, open: 700, openByDynamic: 1300, openOver: 300, vibrato: 4, desks: [desk(-6, 0), desk(6, 1)] },
  brass: { ...BRASS },
  lowBrass: { ...BRASS, bright: 0.65, chiff: 0.12, vibrato: 0 },
  horn: { ...BRASS, bright: 0.55, attack: 0.05, scoop: 15, chiff: 0.08, vibrato: 0 },
  timpani: {
    /** How long it rings against its modes' own times (longer for a harder stroke), how sharp it starts, and the seconds it takes to settle in pitch. */
    ring: 0.45,
    ringByDynamic: 0.5,
    sharp: 0.01,
    sharpByDynamic: 0.02,
    settle: 0.12,
    attack: 0.004,
    /** The mallet's thump and its knock (which grows with the square of the dynamic): level and band (Hz). */
    thump: 0.5,
    thumpAt: 140,
    knock: 0.3,
    knockAt: 1100,
    /** The head's modes; the first two are a pair that beats. */
    modes: [mode(1, 1, 1.5), mode(1.008, 0.4, 1.3), mode(1.5, 0.5, 0.85), mode(1.99, 0.28, 0.6), mode(2.44, 0.14, 0.42), mode(2.89, 0.07, 0.3)],
  },
  snare: {
    length: 0.1,
    lengthByDynamic: 0.1,
    /** The wires: their level, and their band rolled between two (Hz). The sizzle on a harder stroke: its level, and where it starts. */
    wires: 0.75,
    wiresFrom: 2000,
    wiresTo: 2600,
    sizzle: 0.35,
    sizzleAbove: 5000,
    /** The shell's two falling tones. */
    shell: [
      { from: 195, to: 160, level: 0.5, decay: 0.08 },
      { from: 340, to: 300, level: 0.25, decay: 0.05 },
    ],
  },
  tamtam: {
    pitch: 72,
    level: 0.13,
    /** The lowest partial's ring (s), and how much shorter each one above it is; how late the lowest blooms, and each one above it later still. */
    ring: 4.6,
    ringStep: 0.22,
    bloom: 0.02,
    bloomStep: 0.04,
    /** The wash of noise that swells behind: its level, the band it sweeps (Hz) and how long that takes, its attack and decay. */
    wash: 0.2,
    washFrom: 500,
    washTo: 2500,
    washRise: 1.2,
    washAttack: 0.4,
    washDecay: 3.5,
    ratios: [1, 1.42, 1.93, 2.31, 2.61, 3.17, 3.88, 4.52, 5.31, 6.07, 6.7, 8.1],
  },
  /** The cymbal's metal, as drum machines voice one: square waves at ratios that share no harmonics, and a hiss. */
  metal: { pitch: 410, partial: 0.12, hiss: 0.7, stray: 0.015, ratios: [1, 1.483, 1.932, 2.546, 2.63, 3.897] },
  cymbal: { length: 1.4, lengthByDynamic: 1.4, bodyAbove: 1800, shimmerAbove: 5000 },
  swell: { ring: 1.2, start: 0.02, above: 2500, openFrom: 3500, openTo: 13000 },
  bells: {
    /** Below this (Hz) a bell is a tolling bell; above, glass. */
    tollBelow: 380,
    glass: {
      level: 0.36,
      /** The modulator's ratio to the note, and how bright the strike is (more with the dynamic) and what it dies to. */
      ratio: 3.5,
      index: 0.5,
      indexByDynamic: 1,
      indexEnd: 0.05,
      /** The second bell a few cents off, rolled between two. */
      shimmerFrom: 4,
      shimmerTo: 8,
      ping: 0.1,
      pingRatio: 2.76,
      hum: 0.15,
      /** How long it rings (s): a floor, more the lower the note, and a ceiling. */
      ring: 1,
      ringByPitch: 900,
      ringMost: 4.5,
    },
    toll: {
      level: 0.3,
      knock: 0.2,
      /** Each partial's twin: how far off it is, rolled between two, and its level. */
      beatFrom: 0.0012,
      beatTo: 0.003,
      twin: 0.5,
      /** A church bell's partials against its strike note: the hum an octave under, the minor third that makes a bell sound like a bell, the nominal on top. */
      partials: [mode(0.5, 0.5, 6), mode(1, 0.7, 4.5), mode(1.2, 0.6, 3.6), mode(1.5, 0.25, 2.6), mode(2, 1, 2.6), mode(3, 0.4, 1.5), mode(4.07, 0.25, 1)],
    },
  },
  choir: {
    attack: 0.4,
    slurAttack: 0.1,
    release: 0.25,
    /** The throat: how far it opens in multiples of the pitch (more with the dynamic), and its ceiling (Hz). */
    throat: 2.5,
    throatByDynamic: 2,
    throatMost: 3500,
    vibratoFrom: 4.6,
    vibratoTo: 5.6,
    vibrato: 14,
    vibratoIn: 0.2,
    vibratoFull: 0.7,
    drift: 3,
    glide: 0.09,
    breath: 0.04,
    breathAt: 2200,
    desks: STRINGS.desks.map((d) => ({ ...d })),
  },
  anvil: {
    level: 0.5,
    ring: 0.5,
    ringByDynamic: 0.6,
    /** How far the bar's pitch and each mode's stray, strike by strike. */
    stray: 0.01,
    modeStray: 0.003,
    clank: 0.4,
    clankFrom: 3200,
    clankTo: 3900,
    modes: [mode(1, 1, 0.9), mode(2.76, 0.55, 0.5), mode(5.4, 0.35, 0.3), mode(8.93, 0.2, 0.18), mode(13.3, 0.1, 0.1)],
  },
  reed: {
    attack: 0.03,
    slurAttack: 0.015,
    sustain: 0.85,
    release: 0.05,
    /** The pulse's width: narrow is a double reed's buzz (every harmonic, the upper ones strong). */
    duty: 0.25,
    open: 4,
    openByDynamic: 5,
    openMost: 6000,
    vibratoFrom: 5.2,
    vibratoTo: 6,
    vibrato: 12,
    vibratoIn: 0.12,
    vibratoFull: 0.5,
    /** Cents below pitch a tongued note starts, and the second reed: its detune and its level. */
    scoop: 40,
    second: 0.4,
    secondDetune: 9,
    air: 0.1,
  },
};

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
const rand = (lo: number, hi: number) => lo + random() * (hi - lo);

function noise(ctx: BaseAudioContext): AudioBufferSourceNode {
  let buf = noises.get(ctx);
  if (!buf) {
    buf = noiseBuffer(ctx, 'white', { seconds: 2, random });
    noises.set(ctx, buf);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  return src;
}

/** A pulse wave of a given width, made once per width. */
const pulse = (ctx: BaseAudioContext, duty: number) => wave(ctx, `pulse${duty}`, 40, (n) => [0, Math.sin(Math.PI * n * duty) / n]);

/** A burst of noise through a filter: a click, a thump, a breath. */
function burst(ctx: BaseAudioContext, out: AudioNode, t: number, band: BiquadFilterNode, peak: number, attack: number, decay: number): void {
  const n = noise(ctx);
  n.connect(band).connect(hit(ctx, t, peak, attack, decay)).connect(out);
  n.start(t, rand(0, 1.5));
  n.stop(t + decay + 0.02);
}

/**
 * Col legno ostinato, a desk of players: each strike a sawtooth through a resonant low-pass
 * snapping shut plus a wooden click, a second player landing a moment late on the other side.
 */
const legno: Instrument = (ctx, out, { f, t, vel, dyn }) => {
  const p = PATCH.legno;
  const players = dyn < 0.6 ? 1 : 2;
  for (let i = 0; i < players; i++) {
    const at = i === 0 ? t : t + rand(p.lateFrom, p.lateTo);
    const level = vel * (i === 0 ? 1 : p.second);
    const side = ctx.createStereoPanner();
    side.pan.value = i === 0 ? -p.spread : p.spread;
    side.connect(out);
    const o = osc(ctx, 'sawtooth', f, rand(-p.detune, p.detune));
    const lp = filter(ctx, 'lowpass', f, p.resonance);
    lp.frequency.setValueAtTime(Math.min(f * (p.open + p.openByDynamic * dyn), p.openMost), at);
    lp.frequency.exponentialRampToValueAtTime(f * 1.1, at + p.shut);
    o.connect(lp).connect(hit(ctx, at, level, p.attack, p.decay)).connect(side);
    o.start(at);
    o.stop(at + p.decay + 0.02);
    burst(ctx, side, at, filter(ctx, 'bandpass', rand(p.clickFrom, p.clickTo), 1.2), level * (p.click + p.clickByDynamic * dyn), 0.001, p.clickDecay);
  }
};

/**
 * Strings: detuned sawtooths on either side, each side with its own vibrato, the filter opening
 * with the bow's swell. `tremolo`: the bows shiver, each side at its own speed (held tension).
 * `low`: cellos and basses, the cellos an octave over the basses.
 */
function stringsVoice(voice: 'strings' | 'tremolo' | 'basses', { tremolo = false, low = false } = {}): Instrument {
  return (ctx, out, { f, t, dur, vel, dyn, slur }) => {
    const p = PATCH[voice];
    const slurred = slur !== undefined;
    const attack = Math.min(slurred ? p.slurAttack : p.attack, dur * 0.4) * (dyn >= 1 ? p.accentAttack : 1);
    const release = p.release;
    const end = t + dur;
    const stop = end + release * 6;
    const open = Math.min(p.open + p.openByDynamic * dyn, f * p.openByPitch + p.openOver);
    const lp = filter(ctx, 'lowpass', open, p.resonance);
    lp.frequency.setValueAtTime(open * (slurred ? p.slurClosed : p.closed), t);
    lp.frequency.linearRampToValueAtTime(open, t + attack);
    lp.frequency.setTargetAtTime(open * p.letGo, end, release);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * p.level, t + attack);
    g.gain.setTargetAtTime(0, end, release);
    const sides = ctx.createChannelMerger(2);
    const inputs = [0, 1].map((side) => {
      const input = ctx.createGain();
      input.connect(sides, 0, side);
      if (tremolo) {
        input.gain.value = p.shiverLevel;
        const shiver = osc(ctx, 'triangle', rand(p.shiverFrom, p.shiverTo));
        const depth = ctx.createGain();
        depth.gain.value = p.shiver;
        shiver.connect(depth).connect(input.gain);
        shiver.start(t);
        shiver.stop(stop);
      }
      return { input, wobble: vibrato(ctx, t, stop, rand(p.vibratoFrom, p.vibratoTo), p.vibrato, p.vibratoIn, p.vibratoFull) };
    });
    const play = (cents: number, side: number, octave = 0) => {
      const o = osc(ctx, 'sawtooth', f * 2 ** octave);
      tune(o, t, cents + rand(-p.drift, p.drift), slurred ? slur * 100 : 0, p.glide);
      const { input, wobble } = inputs[side ? 1 : 0]!;
      wobble.connect(o.detune);
      o.connect(input);
      o.start(t);
      o.stop(stop);
    };
    for (const d of p.desks) play(d.cents, d.side);
    if (low) {
      // Cellos an octave up, quieter: they carry the line where the basses' own pitch is cut.
      inputs.forEach((_, side) => play(side ? p.cellos : -p.cellos, side, 1));
    }
    sides.connect(lp).connect(g).connect(out);
    // An accent bites: the bow's hair catching the string.
    if (dyn >= 1 && !slurred && p.bite > 0) {
      burst(ctx, out, t, filter(ctx, 'bandpass', Math.min(Math.max(f * 4, 800), 3000), 1.5), vel * p.bite, 0.005, 0.09);
    }
  };
}

/**
 * Brass: two sawtooths that scoop up into pitch while the filter blares open and settles, behind
 * a spit of air. A slurred note is only soft-tongued: no scoop, no blare. A louder note opens
 * further (a brass instrument gets brighter as it gets louder).
 */
function brassVoice(voice: 'brass' | 'lowBrass' | 'horn'): Instrument {
  return (ctx, out, { f, t, dur, vel, dyn, slur }) => {
    const k = PATCH[voice];
    const soft = slur !== undefined;
    const blown = t + k.attack * 2;
    // At least 10 ms after the blare, so a short note's release doesn't land inside it.
    const end = Math.max(t + dur, blown + 0.01);
    const settle = Math.min(f * (k.settle + k.settleByDynamic * dyn) * k.bright, k.settleMost);
    const lp = filter(ctx, 'lowpass', f * 1.3, 1.2);
    if (soft) {
      lp.frequency.setValueAtTime(settle * 0.8, t);
      lp.frequency.setTargetAtTime(settle, t, 0.05);
    } else {
      lp.frequency.setValueAtTime(f * 1.3, t);
      lp.frequency.exponentialRampToValueAtTime(Math.min(f * (k.blare + k.blareByDynamic * dyn) * k.bright, k.blareMost), blown);
      lp.frequency.setTargetAtTime(settle, blown, 0.18);
    }
    lp.frequency.setTargetAtTime(f * 1.2, end, 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + k.attack);
    g.gain.setTargetAtTime(vel * k.sustain, t + k.attack, 0.15);
    g.gain.setTargetAtTime(0, end, k.release);
    const wobble = k.vibrato > 0 && dur > 0.45 ? vibrato(ctx, t, end + 0.6, rand(k.vibratoFrom, k.vibratoTo), k.vibrato, 0.25, 0.6) : null;
    for (const cents of [-k.detune, k.detune]) {
      const o = osc(ctx, 'sawtooth', f);
      tune(o, t, cents + rand(-k.drift, k.drift), soft ? 0 : -k.scoop, 0.06);
      wobble?.connect(o.detune);
      o.connect(lp);
      o.start(t);
      o.stop(end + 0.6);
    }
    lp.connect(g).connect(out);
    if (!soft) {
      burst(ctx, out, t, filter(ctx, 'bandpass', Math.min(Math.max(f * 5, 900), 3500), 1.5), vel * k.chiff * (0.5 + 0.5 * dyn), 0.004, 0.05);
    }
  };
}

/**
 * Timpani: the head's modes settling in pitch as they ring, over the mallet's thump. A harder
 * stroke rings longer, starts sharper, and brings out the upper modes and the mallet's knock.
 */
const timpani: Instrument = (ctx, out, { f, t, vel, dyn }) => {
  const p = PATCH.timpani;
  const ring = p.ring + p.ringByDynamic * dyn;
  const sharp = 1 + p.sharp + p.sharpByDynamic * dyn;
  for (const m of p.modes) {
    const o = osc(ctx, 'sine', f * m.ratio);
    o.frequency.setValueAtTime(f * m.ratio * sharp, t);
    o.frequency.exponentialRampToValueAtTime(f * m.ratio, t + p.settle);
    const len = m.ring * ring;
    o.connect(hit(ctx, t, m.level * vel * (m.ratio > 1.4 ? 0.5 + 0.7 * dyn : 1), p.attack, len)).connect(out);
    o.start(t);
    o.stop(t + len + 0.05);
  }
  burst(ctx, out, t, filter(ctx, 'bandpass', p.thumpAt, 0.9), vel * p.thump, 0.002, 0.06);
  burst(ctx, out, t, filter(ctx, 'bandpass', p.knockAt, 1), vel * p.knock * dyn * dyn, 0.001, 0.02);
};

/**
 * A field drum: the wires' rattle (a band of noise, and a brighter sizzle on a harder stroke) over
 * the shell's two falling tones. No two strokes quite alike, so a roll doesn't stutter.
 */
const snare: Instrument = (ctx, out, { t, vel, dyn }) => {
  const p = PATCH.snare;
  const len = p.length + p.lengthByDynamic * dyn;
  burst(ctx, out, t, filter(ctx, 'bandpass', rand(p.wiresFrom, p.wiresTo) * (0.8 + 0.3 * dyn), 0.7), vel * p.wires, 0.001, len);
  burst(ctx, out, t, filter(ctx, 'highpass', p.sizzleAbove), vel * p.sizzle * dyn, 0.001, len * 0.7);
  for (const tone of p.shell) {
    const o = osc(ctx, 'triangle', tone.from);
    o.frequency.setValueAtTime(tone.from * rand(0.97, 1.03), t);
    o.frequency.exponentialRampToValueAtTime(tone.to, t + tone.decay);
    o.connect(hit(ctx, t, vel * tone.level, 0.001, tone.decay)).connect(out);
    o.start(t);
    o.stop(t + tone.decay + 0.02);
  }
};

/** Tam-tam: inharmonic partials on either side whose upper ones bloom late, over a swelling band of noise. */
const tamtam: Instrument = (ctx, out, { t, vel }) => {
  const p = PATCH.tamtam;
  const sides = ctx.createChannelMerger(2);
  sides.connect(out);
  p.ratios.forEach((ratio, i) => {
    const o = osc(ctx, 'sine', p.pitch * ratio * rand(0.99, 1.01));
    const len = p.ring - i * p.ringStep;
    const partial = hit(ctx, t, (vel * p.level) / Math.sqrt(i + 1), p.bloom + i * p.bloomStep, len);
    o.connect(partial);
    // The low partials in the middle, the upper ones alternating sides.
    if (i < 3 || i % 2 === 0) partial.connect(sides, 0, 0);
    if (i < 3 || i % 2 === 1) partial.connect(sides, 0, 1);
    o.start(t);
    o.stop(t + len + 0.05);
  });
  const bp = filter(ctx, 'bandpass', p.washFrom, 1.5);
  bp.frequency.setValueAtTime(p.washFrom, t);
  bp.frequency.exponentialRampToValueAtTime(p.washTo, t + p.washRise);
  burst(ctx, out, t, bp, vel * p.wash, p.washAttack, p.washDecay);
};

/** The cymbal's metal and its hiss, summed, until `stop`. */
function metal(ctx: BaseAudioContext, t: number, stop: number): GainNode {
  const p = PATCH.metal;
  const sum = ctx.createGain();
  for (const ratio of p.ratios) {
    const o = osc(ctx, 'square', p.pitch * ratio * rand(1 - p.stray, 1 + p.stray));
    const part = ctx.createGain();
    part.gain.value = p.partial;
    o.connect(part).connect(sum);
    o.start(t);
    o.stop(stop);
  }
  const n = noise(ctx);
  const hiss = ctx.createGain();
  hiss.gain.value = p.hiss;
  n.connect(hiss).connect(sum);
  n.start(t, rand(0, 1.5));
  n.stop(stop);
  return sum;
}

/** A crash: the whole plate at once, its body dying first and the shimmer after. */
const cymbal: Instrument = (ctx, out, { t, vel, dyn }) => {
  const p = PATCH.cymbal;
  const len = p.length + p.lengthByDynamic * dyn;
  const hp = filter(ctx, 'highpass', p.bodyAbove, 0.7);
  hp.frequency.setValueAtTime(p.bodyAbove, t);
  hp.frequency.exponentialRampToValueAtTime(p.shimmerAbove, t + len * 0.5);
  metal(ctx, t, t + len + 0.05)
    .connect(hp)
    .connect(hit(ctx, t, vel, 0.002, len))
    .connect(out);
};

/** A suspended cymbal rolled with soft sticks: it swells for the note's length, breaks at its end, and rings. */
const swell: Instrument = (ctx, out, { t, dur, vel }) => {
  const p = PATCH.swell;
  const top = t + dur;
  const lp = filter(ctx, 'lowpass', p.openFrom, 0.7);
  lp.frequency.setValueAtTime(p.openFrom, t);
  lp.frequency.exponentialRampToValueAtTime(p.openTo, top);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vel * p.start, t);
  g.gain.exponentialRampToValueAtTime(vel, top);
  g.gain.exponentialRampToValueAtTime(0.0003, top + p.ring);
  metal(ctx, t, top + p.ring + 0.05)
    .connect(filter(ctx, 'highpass', p.above, 0.7))
    .connect(lp)
    .connect(g)
    .connect(out);
};

/** Glass bells: a sine frequency-modulated at an inharmonic ratio, its brightness dying first, a second a few cents off so it shimmers, over a hum an octave down. */
const glass: Instrument = (ctx, out, { f, t, vel, dyn }) => {
  const p = PATCH.bells.glass;
  const len = Math.min(p.ringMost, p.ring + p.ringByPitch / f);
  const stop = t + len * 1.2 + 0.05;
  const mod = osc(ctx, 'sine', f * p.ratio);
  const index = ctx.createGain();
  index.gain.setValueAtTime(f * (p.index + p.indexByDynamic * dyn), t);
  index.gain.exponentialRampToValueAtTime(f * p.indexEnd, t + len * 0.5);
  mod.connect(index);
  const ringing = hit(ctx, t, vel * p.level, 0.002, len);
  ringing.connect(out);
  const cars = [0, rand(p.shimmerFrom, p.shimmerTo)].map((cents) => {
    const car = osc(ctx, 'sine', f, cents);
    index.connect(car.frequency);
    car.connect(ringing);
    return car;
  });
  // The bar's own first overtone: the ping of the strike.
  const ping = osc(ctx, 'sine', f * p.pingRatio);
  ping.connect(hit(ctx, t, vel * p.ping * dyn, 0.001, len * 0.2)).connect(out);
  const hum = osc(ctx, 'sine', f / 2);
  hum.connect(hit(ctx, t, vel * p.hum, 0.01, len * 1.2)).connect(out);
  for (const o of [mod, ping, hum, ...cars]) {
    o.start(t);
    o.stop(stop);
  }
};

/** A tolling bell: each partial a pair a hair apart, so it warbles as it rings, under the clapper's knock. */
const toll: Instrument = (ctx, out, { f, t, vel, dyn }) => {
  const p = PATCH.bells.toll;
  for (const m of p.partials) {
    const partial = hit(ctx, t, vel * p.level * m.level * (m.ratio > 1.6 ? 0.5 + 0.7 * dyn : 1), 0.003, m.ring);
    partial.connect(out);
    for (const [bend, level] of [
      [1, 1],
      [1 + rand(p.beatFrom, p.beatTo), p.twin],
    ] as const) {
      const o = osc(ctx, 'sine', f * m.ratio * bend);
      const part = ctx.createGain();
      part.gain.value = level;
      o.connect(part).connect(partial);
      o.start(t);
      o.stop(t + m.ring + 0.05);
    }
  }
  burst(ctx, out, t, filter(ctx, 'bandpass', 1800, 0.8), vel * p.knock * dyn, 0.001, 0.03);
};

const bells: Instrument = (ctx, out, note) => (note.f < PATCH.bells.tollBelow ? toll : glass)(ctx, out, note);

/**
 * A wordless choir, as Tomita voiced one: detuned sawtooths on either side, dulled as a throat
 * dulls them (less so the louder it sings), each side with its own vibrato, a little breath. The
 * vowel is its channel's. Slurred notes slide.
 */
const choir: Instrument = (ctx, out, { f, t, dur, vel, dyn, slur }) => {
  const p = PATCH.choir;
  const slurred = slur !== undefined;
  const attack = Math.min(slurred ? p.slurAttack : p.attack, dur * 0.4);
  const end = t + dur;
  const stop = end + 1.3;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + attack);
  g.gain.setTargetAtTime(0, end, p.release);
  g.connect(out);
  const throat = filter(ctx, 'lowpass', Math.min(f * (p.throat + p.throatByDynamic * dyn), p.throatMost), 0.5);
  const sides = ctx.createChannelMerger(2);
  sides.connect(throat).connect(g);
  const wobbles = [0, 1].map(() => vibrato(ctx, t, stop, rand(p.vibratoFrom, p.vibratoTo), p.vibrato, p.vibratoIn, p.vibratoFull));
  for (const d of p.desks) {
    const o = osc(ctx, 'sawtooth', f);
    tune(o, t, d.cents + rand(-p.drift, p.drift), slurred ? slur * 100 : 0, p.glide);
    wobbles[d.side ? 1 : 0]!.connect(o.detune);
    o.connect(sides, 0, d.side ? 1 : 0);
    o.start(t);
    o.stop(stop);
  }
  const breath = noise(ctx);
  const air = ctx.createGain();
  air.gain.value = p.breath;
  breath.connect(filter(ctx, 'bandpass', p.breathAt, 0.7)).connect(air).connect(g);
  breath.start(t, rand(0, 1.5));
  breath.stop(stop);
};

/** An anvil or a drop forge: a struck bar's inharmonic modes, the high ones dying fast, over a clank of noise. */
const anvil: Instrument = (ctx, out, { f, t, vel, dyn }) => {
  const p = PATCH.anvil;
  const bar = f * rand(1 - p.stray, 1 + p.stray);
  for (const m of p.modes) {
    const o = osc(ctx, 'sine', bar * m.ratio * rand(1 - p.modeStray, 1 + p.modeStray));
    const len = m.ring * (p.ring + p.ringByDynamic * dyn);
    o.connect(hit(ctx, t, m.level * vel * p.level * (m.ratio > 5 ? 0.4 + 0.8 * dyn : 1), 0.001, len)).connect(out);
    o.start(t);
    o.stop(t + len + 0.05);
  }
  burst(ctx, out, t, filter(ctx, 'bandpass', rand(p.clankFrom, p.clankTo), 1.2), vel * p.clank, 0.001, 0.04);
};

/**
 * A double reed (a shawm, an oboe): a narrow pulse and a second a few cents off, scooping into
 * pitch, the vibrato blooming late. Slurred notes slide into each other, so a run snakes. The
 * nasal honk is its channel's.
 */
const reed: Instrument = (ctx, out, { f, t, dur, vel, dyn, slur }) => {
  const p = PATCH.reed;
  const slurred = slur !== undefined;
  const attack = slurred ? p.slurAttack : p.attack;
  const end = Math.max(t + dur, t + 0.06);
  const stop = end + 0.4;
  const lp = filter(ctx, 'lowpass', Math.min(f * (p.open + p.openByDynamic * dyn), p.openMost), 0.7);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vel, t + attack);
  g.gain.setTargetAtTime(vel * p.sustain, t + attack, 0.1);
  g.gain.setTargetAtTime(0, end, p.release);
  lp.connect(g).connect(out);
  const wobble = vibrato(ctx, t, stop, rand(p.vibratoFrom, p.vibratoTo), p.vibrato, p.vibratoIn, p.vibratoFull);
  for (const [cents, level] of [
    [0, 1],
    [p.secondDetune, p.second],
  ] as const) {
    const o = ctx.createOscillator();
    o.setPeriodicWave(pulse(ctx, p.duty));
    o.frequency.value = f;
    tune(o, t, cents, slurred ? slur * 100 : -p.scoop, slurred ? 0.035 : 0.05);
    wobble.connect(o.detune);
    const part = ctx.createGain();
    part.gain.value = level;
    o.connect(part).connect(lp);
    o.start(t);
    o.stop(stop);
  }
  if (!slurred) burst(ctx, out, t, filter(ctx, 'bandpass', 2500, 1), vel * p.air, 0.005, 0.06);
};

const INSTRUMENTS: Record<VoiceId, Instrument> = {
  legno,
  strings: stringsVoice('strings'),
  tremolo: stringsVoice('tremolo', { tremolo: true }),
  basses: stringsVoice('basses', { low: true }),
  brass: brassVoice('brass'),
  lowBrass: brassVoice('lowBrass'),
  horn: brassVoice('horn'),
  timpani,
  snare,
  tamtam,
  cymbal,
  swell,
  bells,
  choir,
  anvil,
  reed,
};

/** The hall last made for each audio context, and the settings it was made from. */
const halls = new WeakMap<BaseAudioContext, { made: string; buf: AudioBuffer }>();

/**
 * A concert hall, made once per audio context (every battle's music shares it) and again only if
 * `HALL` has changed since. After a short pre-delay, a scatter of early echoes off the stage walls
 * (each ear its own), then the tail building up behind them: noise in three bands, each decaying
 * 60 dB over its own time, so the highs die first.
 */
function hall(ctx: BaseAudioContext): AudioBuffer {
  const made = JSON.stringify(HALL);
  const have = halls.get(ctx);
  if (have?.made === made) return have.buf;
  const sr = ctx.sampleRate;
  const len = Math.round(sr * HALL.seconds);
  const pre = Math.round(sr * HALL.pre);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    bandedTail(d, sr, { pre, level: HALL.level, fadeIn: HALL.fadeIn, lowBelow: HALL.lowBelow, highAbove: HALL.highAbove, low: [1, HALL.low], mid: [1, HALL.mid], high: [1, HALL.high] }, random);
    for (let k = 0; k < Math.round(HALL.echoes); k++) {
      const s = 0.003 + random() * 0.07;
      const at = pre + Math.round(s * sr);
      const amp = (random() < 0.5 ? -1 : 1) * (0.75 - 6 * s);
      if (at + 1 >= len) continue;
      d[at] = d[at]! + amp;
      d[at + 1] = d[at + 1]! + amp * 0.5;
    }
  }
  halls.set(ctx, { made, buf });
  return buf;
}

/** A General MIDI stand-in for each voice, for a score's MIDI file. */
export const GM: Record<VoiceId, GmVoice> = {
  legno: { program: 45 }, // pizzicato strings
  strings: { program: 48 }, // string ensemble
  tremolo: { program: 44 }, // tremolo strings
  basses: { program: 43 }, // contrabass
  brass: { program: 61 }, // brass section
  lowBrass: { program: 57 }, // trombone
  horn: { program: 60 }, // French horn
  timpani: { program: 47 },
  snare: { drum: 38 },
  tamtam: { drum: 52 }, // Chinese cymbal, the nearest GM has to a tam-tam
  cymbal: { drum: 49 }, // crash
  swell: { drum: 55 }, // splash, the nearest GM has to a suspended cymbal's roll
  bells: { program: 14 }, // tubular bells
  choir: { program: 52 }, // choir aahs
  anvil: { drum: 56 }, // cowbell, the nearest GM has to an anvil
  reed: { program: 68 }, // oboe
};

/** The orchestra, as the sound package's music engine takes it. What it says of the bus is `BUS` as it stands when it is asked. */
export const BAND: Band<VoiceId> = {
  get level() {
    return BUS.level;
  },
  seats: SEATS,
  instruments: INSTRUMENTS,
  hall: {
    impulse: hall,
    get wet() {
      return BUS.hallWet;
    },
  },
  get lowCut() {
    return BUS.lowCut;
  },
  glue: BUS.glue,
  duck: BUS.duck,
  get touch() {
    return BUS.touch;
  },
  random,
};
