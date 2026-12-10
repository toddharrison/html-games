// Behemoth Protocol's battle orchestra as a band for the sound package's plugin
// (packages/sound/plugin): the sixteen voices of src/audio/music/orchestra.ts, their seats, the hall, and
// the bus's levels, ported to C++ by hand. The voices' names and order are the game's
// (renders/music/voices.txt).
//
// KEEP IN STEP WITH THE GAME. Each voice here is the instrument of the same name in orchestra.ts, patch
// for patch: the same oscillators, filters, envelopes, and numbers. When an instrument, a seat, the hall,
// or `BAND` changes there, make the same change here, then measure the two against each other (the
// plugin's README, "Checking a band against its game").
//
// Times count from the note's start (the game's `t` is 0 here). One difference runs through the held
// voices. The game knows a note's length as it starts; a keyboard doesn't. So what the game schedules for
// the note's end is scheduled by `release` instead, when the key is let go, and what the game derives
// from the length (a short note's quicker attack, the swell's growth) comes from a control. When the
// length is known (`Shot::dur`, as the render tool gives it), a note plays exactly as the game schedules
// it.

#include "Bus.h"
#include "Patch.h"

namespace {

using namespace snd;

/** `pulse` in orchestra.ts: a narrow pulse (`REED_DUTY` 0.25, 40 harmonics), a double reed's buzz. */
const WaveTable& pulse() {
  static const WaveTable table = [] {
    std::vector<float> none(41, 0.0f), sines(41, 0.0f);
    for (int n = 1; n <= 40; n++) sines[size_t(n)] = float(std::sin(kPi * n * 0.25) / n);
    WaveTable w;
    w.build(none, sines);
    return w;
  }();
  return table;
}

// ---------------------------------------------------------------------------------------------
// legno
// ---------------------------------------------------------------------------------------------

/** Col legno: each strike a sawtooth through a resonant low-pass snapping shut plus a wooden click, a second player a moment late on the other side. */
class Legno : public Voice {
  struct Player {
    double at = 0, stop = 0;
    Osc o;
    Biquad lp;
    BqState st;
    Param cutoff;
    Hit env;
    Line gain;
    Burst click;
    float gl = 1, gr = 1;
  };
  Player players[2];
  int count = 1;

  void start(const Shot& s, Rng& rng) override {
    count = s.dyn < 0.6f ? 1 : 2;
    for (int i = 0; i < count; i++) {
      Player& p = players[i];
      // On the tick grid, so the strike's first sample is the oscillator's first.
      p.at = i == 0 ? 0 : std::round(rng.range(0.006f, 0.016f) / tick) * tick;
      const float level = s.vel * (i == 0 ? 1.0f : 0.6f);
      Pan::mono(i == 0 ? -0.45f : 0.45f, p.gl, p.gr);
      p.o.start(waves().saw);
      p.o.freq(s.f * cents(rng.range(-6, 6)), sr);
      p.st = BqState{};
      p.cutoff.reset(s.f);
      p.cutoff.set(std::min(s.f * (5 + 12 * s.dyn), 9000.0f), p.at);
      p.cutoff.exp(s.f * 1.1f, p.at + 0.11);
      p.env = Hit{level, 0.002f, 0.16f, p.at};
      p.gain.begin(0);
      p.stop = p.at + 0.18;
      p.click.start(rng, sr, Bq::Bandpass, rng.range(2400, 4200), 1.2f, p.at, level * (0.3f + 0.5f * s.dyn), 0.001f, 0.025f);
    }
  }
  bool run(float* left, float* right) override {
    bool sounding = false;
    for (int k = 0; k < count; k++) {
      Player& p = players[k];
      if (t >= p.stop) continue;
      sounding = true;
      if (t < p.at) continue;
      float m[kTick] = {};
      p.lp.set(Bq::Lowpass, p.cutoff.at(t), 9, 0, sr);
      p.gain.to(p.env.at(t + tick));
      for (int i = 0; i < kTick; i++) m[i] = p.lp.run(p.st, p.o.next()) * p.gain.next();
      p.click.render(t, tick, sr, m);
      for (int i = 0; i < kTick; i++) {
        left[i] += m[i] * p.gl;
        right[i] += m[i] * p.gr;
      }
    }
    return sounding;
  }
};

// ---------------------------------------------------------------------------------------------
// strings, tremolo, basses
// ---------------------------------------------------------------------------------------------

/** A string section's desks: detune (cents) and side (0 left, 1 right). */
const float kDesks[4][2] = {{-11, 0}, {-4, 1}, {5, 0}, {12, 1}};
const float kLowDesks[2][2] = {{-6, 0}, {6, 1}};

/** Strings: detuned sawtooths on either side, each side its own vibrato, the filter opening with the bow. */
class Strings : public Voice {
 public:
  Strings(bool tremolo_, bool low_) : tremolo(tremolo_), low(low_) {}

 private:
  struct Desk {
    Osc o;
    float f = 0, detune = 0;
    int side = 0;
  };
  const bool tremolo, low;
  Desk desks[4];
  int count = 4;
  Vibrato wobble[2];
  float shiver[2] = {10, 11};
  Line sideGain[2];
  Biquad lp;
  BqState st[2];
  Param cutoff, level;
  Line gain;
  Burst bite;
  float open = 1000, release_ = 0.22f, slide = 0;
  bool slurred = false;
  double stop = kNever;

  void start(const Shot& s, Rng& rng) override {
    slurred = s.slurred;
    const float full = slurred ? 0.09f : tremolo ? 0.9f : low ? 0.1f : 0.35f;
    // The game takes a short note's attack from its length; a keyboard takes it from the control.
    const float attack = (s.dur >= 0 ? std::min(full, float(s.dur) * 0.4f) : full * s.attackScale) * (s.dyn >= 1 ? 0.6f : 1.0f);
    release_ = low ? 0.12f : 0.22f;
    open = low ? std::min(700 + 1300 * s.dyn, s.f * 10 + 300) : std::min(900 + 1500 * s.dyn, s.f * 10 + 500);
    cutoff.reset(open);
    cutoff.set(open * (slurred ? 0.85f : 0.55f), 0);
    cutoff.lin(open, attack);
    level.reset(0);
    level.set(0, 0);
    level.lin(s.vel * 0.3f, attack);
    gain.begin(0);
    st[0] = st[1] = BqState{};
    stop = kNever;
    slide = slurred ? s.slur * 100 : 0;
    for (int side = 0; side < 2; side++) {
      shiver[side] = rng.range(9.5f, 12.5f);
      sideGain[side].begin(tremolo ? 0.55f : 1.0f);
      wobble[side] = Vibrato{rng.range(4.8f, 5.8f), low ? 4.0f : 7.0f, 0.15f, 0.55f};
    }
    count = 0;
    const auto play = [&](float c, int side, int octave) {
      Desk& d = desks[count++];
      d.o.start(waves().saw);
      d.f = s.f * float(1 << octave);
      d.detune = c + rng.range(-3, 3);
      d.side = side;
    };
    if (low) {
      for (const auto& d : kLowDesks) play(d[0], int(d[1]), 0);
      // Cellos an octave up: they carry the line where the basses' own pitch is cut.
      for (int side = 0; side < 2; side++) play(side ? 4.0f : -4.0f, side, 1);
    } else {
      for (const auto& d : kDesks) play(d[0], int(d[1]), 0);
    }
    // An accent bites: the bow's hair catching the string.
    bite.on = false;
    if (s.dyn >= 1 && !slurred && !tremolo) bite.start(rng, sr, Bq::Bandpass, std::min(std::max(s.f * 4, 800.0f), 3000.0f), 1.5f, 0, s.vel * 0.12f, 0.005f, 0.09f);
  }
  void release(double end) override {
    cutoff.cut(end);
    cutoff.target(open * 0.6f, end, release_);
    level.cut(end);
    level.target(0, end, release_);
    stop = end + release_ * 6;
  }
  bool run(float* left, float* right) override {
    if (t >= stop) return false;
    float sides[2][kTick] = {};
    const float wob[2] = {wobble[0].at(t), wobble[1].at(t)};
    const float glide = tuned(0, slide, 0.07f, t);
    for (int k = 0; k < count; k++) {
      Desk& d = desks[k];
      d.o.freq(d.f * cents(d.detune + glide + wob[d.side]), sr);
      float* out = sides[d.side];
      for (int i = 0; i < kTick; i++) out[i] += d.o.next();
    }
    if (tremolo) {
      // The bows shiver, each side at its own speed.
      for (int side = 0; side < 2; side++) {
        sideGain[side].to(0.55f + 0.45f * triangleAt(shiver[side] * (t + tick)));
        for (int i = 0; i < kTick; i++) sides[side][i] *= sideGain[side].next();
      }
    }
    lp.set(Bq::Lowpass, cutoff.at(t), 0.6f, 0, sr);
    gain.to(level.at(t + tick));
    for (int i = 0; i < kTick; i++) {
      const float g = gain.next();
      left[i] += lp.run(st[0], sides[0][i]) * g;
      right[i] += lp.run(st[1], sides[1][i]) * g;
    }
    float m[kTick] = {};
    bite.render(t, tick, sr, m);
    both(m, left, right);
    return true;
  }
};

// ---------------------------------------------------------------------------------------------
// brass, lowBrass, horn
// ---------------------------------------------------------------------------------------------

/** `Bell` in orchestra.ts: what tells a trumpet from a trombone from a horn. */
struct Bell {
  float bright, attack, scoop, chiff, vibrato;
};

/** Brass: two sawtooths that scoop up into pitch while the filter blares open and settles, behind a spit of air. */
class Brass : public Voice {
 public:
  explicit Brass(Bell bell) : k(bell) {}

 private:
  const Bell k;
  Osc o[2];
  float detune[2] = {-6, 6};
  float f = 440, scoop = 0;
  Vibrato wobble;
  Biquad lp;
  BqState st;
  Param cutoff, level;
  Line gain;
  Burst chiff;
  double blown = 0, stop = kNever;

  void start(const Shot& s, Rng& rng) override {
    f = s.f;
    const bool soft = s.slurred;
    blown = k.attack * 2;
    const float settle = std::min(f * (1.9f + 1.4f * s.dyn) * k.bright, 5000.0f);
    cutoff.reset(f * 1.3f);
    if (soft) {
      cutoff.set(settle * 0.8f, 0);
      cutoff.target(settle, 0, 0.05f);
    } else {
      cutoff.set(f * 1.3f, 0);
      cutoff.exp(std::min(f * (3.5f + 4.5f * s.dyn) * k.bright, 7000.0f), blown);
      cutoff.target(settle, blown, 0.18f);
    }
    level.reset(0);
    level.set(0, 0);
    level.lin(s.vel, k.attack);
    level.target(s.vel * 0.75f, k.attack, 0.15f);
    gain.begin(0);
    st = BqState{};
    stop = kNever;
    wobble = Vibrato{rng.range(5, 5.8f), k.vibrato, 0.25f, 0.6f};
    scoop = soft ? 0 : -k.scoop;
    for (int i = 0; i < 2; i++) {
      o[i].start(waves().saw);
      detune[i] = (i == 0 ? -6.0f : 6.0f) + rng.range(-2, 2);
    }
    chiff.on = false;
    if (!soft) chiff.start(rng, sr, Bq::Bandpass, std::min(std::max(f * 5, 900.0f), 3500.0f), 1.5f, 0, s.vel * k.chiff * (0.5f + 0.5f * s.dyn), 0.004f, 0.05f);
  }
  void release(double wanted) override {
    // At least 10 ms after the blare, so a short note's release doesn't land inside it.
    const double end = std::max(wanted, blown + 0.01);
    cutoff.cut(end);
    cutoff.target(f * 1.2f, end, 0.08f);
    level.cut(end);
    level.target(0, end, 0.09f);
    // Only a long note has vibrato.
    if (wanted <= 0.45) wobble.depth = 0;
    stop = end + 0.6;
  }
  bool run(float* left, float* right) override {
    if (t >= stop) return false;
    float m[kTick] = {};
    const float bend = tuned(0, scoop, 0.06f, t) + wobble.at(t);
    for (int k2 = 0; k2 < 2; k2++) {
      o[k2].freq(f * cents(detune[k2] + bend), sr);
      for (int i = 0; i < kTick; i++) m[i] += o[k2].next();
    }
    lp.set(Bq::Lowpass, cutoff.at(t), 1.2f, 0, sr);
    gain.to(level.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] = lp.run(st, m[i]) * gain.next();
    chiff.render(t, tick, sr, m);
    both(m, left, right);
    return true;
  }
};

// ---------------------------------------------------------------------------------------------
// timpani
// ---------------------------------------------------------------------------------------------

/** A kettledrum's modes (ratio to its note, level, seconds of ring); the first is a pair that beats. */
const float kDrumhead[6][3] = {{1, 1, 1.5f}, {1.008f, 0.4f, 1.3f}, {1.5f, 0.5f, 0.85f}, {1.99f, 0.28f, 0.6f}, {2.44f, 0.14f, 0.42f}, {2.89f, 0.07f, 0.3f}};

/** Timpani: the head's modes settling in pitch as they ring, over the mallet's thump. */
class Timpani : public Voice {
  Partial modes[6];
  float pitch[6] = {};
  float sharp = 1;
  Burst thump, knock;

  void start(const Shot& s, Rng& rng) override {
    const float ring = 0.45f + 0.5f * s.dyn;
    sharp = 1.01f + 0.02f * s.dyn;
    for (int k = 0; k < 6; k++) {
      const float ratio = kDrumhead[k][0];
      pitch[k] = s.f * ratio;
      modes[k].start(pitch[k] * sharp, sr, kDrumhead[k][1] * s.vel * (ratio > 1.4f ? 0.5f + 0.7f * s.dyn : 1.0f), 0.004f, kDrumhead[k][2] * ring);
    }
    thump.start(rng, sr, Bq::Bandpass, 140, 0.9f, 0, s.vel * 0.5f, 0.002f, 0.06f);
    knock.start(rng, sr, Bq::Bandpass, 1100, 1, 0, s.vel * 0.3f * s.dyn * s.dyn, 0.001f, 0.02f);
  }
  bool run(float* left, float* right) override {
    float m[kTick] = {};
    bool sounding = false;
    // The head starts sharp and settles over the first 120 ms.
    const float settle = t < 0.12 ? std::pow(sharp, float(1 - t / 0.12)) : 1.0f;
    for (int k = 0; k < 6; k++) {
      modes[k].o.freq(pitch[k] * settle, sr);
      sounding |= modes[k].render(t, tick, m);
    }
    thump.render(t, tick, sr, m);
    knock.render(t, tick, sr, m);
    both(m, left, right);
    return sounding;
  }
};

// ---------------------------------------------------------------------------------------------
// snare
// ---------------------------------------------------------------------------------------------

/** A field drum: the wires' rattle, and a brighter sizzle on a harder stroke, over the shell's two falling tones. */
class Snare : public Voice {
  struct Shell {
    Osc o;
    float from = 0, to = 0, decay = 0;
    Hit env;
    Line gain;
  };
  Shell shell[2];
  Burst wires, sizzle;
  double stop = 0;

  void start(const Shot& s, Rng& rng) override {
    const float len = 0.1f + 0.1f * s.dyn;
    wires.start(rng, sr, Bq::Bandpass, rng.range(2000, 2600) * (0.8f + 0.3f * s.dyn), 0.7f, 0, s.vel * 0.75f, 0.001f, len);
    sizzle.start(rng, sr, Bq::Highpass, 5000, 0.7f, 0, s.vel * 0.35f * s.dyn, 0.001f, len * 0.7f);
    const float tones[2][4] = {{195, 160, 0.5f, 0.08f}, {340, 300, 0.25f, 0.05f}};
    for (int k = 0; k < 2; k++) {
      Shell& h = shell[k];
      h.o.start(waves().triangle);
      h.from = tones[k][0] * rng.range(0.97f, 1.03f);
      h.to = tones[k][1];
      h.decay = tones[k][3];
      h.env = Hit{s.vel * tones[k][2], 0.001f, h.decay, 0};
      h.gain.begin(0);
    }
    stop = len + 0.02;
  }
  bool run(float* left, float* right) override {
    if (t >= stop) return false;
    float m[kTick] = {};
    wires.render(t, tick, sr, m);
    sizzle.render(t, tick, sr, m);
    for (Shell& h : shell) {
      if (t >= h.decay + 0.02) continue;
      h.o.freq(h.from * std::pow(h.to / h.from, float(std::min(t / h.decay, 1.0))), sr);
      h.gain.to(h.env.at(t + tick));
      for (int i = 0; i < kTick; i++) m[i] += h.o.next() * h.gain.next();
    }
    both(m, left, right);
    return true;
  }
};

// ---------------------------------------------------------------------------------------------
// tamtam
// ---------------------------------------------------------------------------------------------

/** Tam-tam: inharmonic partials on either side whose upper ones bloom late, over a swelling band of noise. */
class Tamtam : public Voice {
  static constexpr int kPartials = 12;
  Partial partials[kPartials];
  Burst wash;

  void start(const Shot& s, Rng& rng) override {
    const float ratios[kPartials] = {1, 1.42f, 1.93f, 2.31f, 2.61f, 3.17f, 3.88f, 4.52f, 5.31f, 6.07f, 6.7f, 8.1f};
    for (int i = 0; i < kPartials; i++) {
      partials[i].start(72 * ratios[i] * rng.range(0.99f, 1.01f), sr, (s.vel * 0.13f) / std::sqrt(float(i + 1)), 0.02f + float(i) * 0.04f, 4.6f - float(i) * 0.22f);
    }
    wash.start(rng, sr, Bq::Bandpass, 500, 1.5f, 0, s.vel * 0.2f, 0.4f, 3.5f);
    wash.f0 = 500;
    wash.f1 = 2500;
    wash.sweep = 1.2f;
  }
  bool run(float* left, float* right) override {
    bool sounding = false;
    for (int k = 0; k < kPartials; k++) {
      float m[kTick] = {};
      if (!partials[k].render(t, tick, m)) continue;
      sounding = true;
      // The low partials in the middle, the upper ones alternating sides.
      for (int i = 0; i < kTick; i++) {
        if (k < 3 || k % 2 == 0) left[i] += m[i];
        if (k < 3 || k % 2 == 1) right[i] += m[i];
      }
    }
    float m[kTick] = {};
    wash.render(t, tick, sr, m);
    both(m, left, right);
    return sounding || wash.on;
  }
};

// ---------------------------------------------------------------------------------------------
// cymbal, swell
// ---------------------------------------------------------------------------------------------

/** `metal()`: a cymbal's clangour (square waves at ratios that share no harmonics) and its hiss. */
struct Metal {
  Osc o[6];
  Noise noise;
  void start(Rng& rng, float sr) {
    const float clang[6] = {1, 1.483f, 1.932f, 2.546f, 2.63f, 3.897f};
    for (int k = 0; k < 6; k++) {
      o[k].start(waves().square);
      o[k].freq(410 * clang[k] * rng.range(0.985f, 1.015f), sr);
    }
    noise.start(rng, sr);
  }
  void render(float* m) {
    for (int i = 0; i < kTick; i++) {
      float sum = 0.7f * noise.next();
      for (Osc& osc : o) sum += 0.12f * osc.next();
      m[i] = sum;
    }
  }
};

/** A crash: the whole plate at once, its body dying first and the shimmer after. */
class Cymbal : public Voice {
  Metal metal;
  Biquad hp;
  BqState st;
  Hit env;
  Line gain;
  float len = 2;

  void start(const Shot& s, Rng& rng) override {
    len = 1.4f + 1.4f * s.dyn;
    metal.start(rng, sr);
    st = BqState{};
    env = Hit{s.vel, 0.002f, len, 0};
    gain.begin(0);
  }
  bool run(float* left, float* right) override {
    if (t >= len + 0.05) return false;
    float m[kTick];
    metal.render(m);
    hp.set(Bq::Highpass, 1800 * std::pow(5000.0f / 1800.0f, float(std::min(t / (len * 0.5), 1.0))), 0.7f, 0, sr);
    gain.to(env.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] = hp.run(st, m[i]) * gain.next();
    both(m, left, right);
    return true;
  }
};

/** A suspended cymbal rolled with soft sticks: it swells for the note's length, breaks at its end, and rings. */
class Swell : public Voice {
  static constexpr float kRing = 1.2f;
  Metal metal;
  Biquad hp, lp;
  BqState hpState, lpState;
  Param cutoff, level;
  Line gain;
  double stop = 0;

  void start(const Shot& s, Rng& rng) override {
    // The game's swell grows for the note's length. A keyboard's note has no length yet, so it grows
    // for the length the control gives it, and letting go of the key changes nothing.
    const double top = s.dur >= 0 ? s.dur : double(s.length);
    metal.start(rng, sr);
    hp.set(Bq::Highpass, 2500, 0.7f, 0, sr);
    hpState = lpState = BqState{};
    cutoff.reset(3500);
    cutoff.set(3500, 0);
    cutoff.exp(13000, top);
    level.reset(s.vel * 0.02f);
    level.set(s.vel * 0.02f, 0);
    level.exp(s.vel, top);
    level.exp(0.0003f, top + kRing);
    gain.begin(s.vel * 0.02f);
    stop = top + kRing + 0.05;
  }
  bool run(float* left, float* right) override {
    if (t >= stop) return false;
    float m[kTick];
    metal.render(m);
    lp.set(Bq::Lowpass, cutoff.at(t), 0.7f, 0, sr);
    gain.to(level.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] = lp.run(lpState, hp.run(hpState, m[i])) * gain.next();
    both(m, left, right);
    return true;
  }
};

// ---------------------------------------------------------------------------------------------
// bells
// ---------------------------------------------------------------------------------------------

/** Below this (Hz) a bell is a tolling bell; above, glass. */
constexpr float kTollBelow = 380;

/** A church bell's partials against its strike note (ratio, level, seconds of ring). */
const float kBell[7][3] = {{0.5f, 0.5f, 6}, {1, 0.7f, 4.5f}, {1.2f, 0.6f, 3.6f}, {1.5f, 0.25f, 2.6f}, {2, 1, 2.6f}, {3, 0.4f, 1.5f}, {4.07f, 0.25f, 1}};

/**
 * Bells. High notes are glass: a sine frequency-modulated at an inharmonic ratio, its brightness dying
 * first, a second a few cents off so it shimmers, over a hum an octave down. Low notes toll: each
 * partial a pair a hair apart, so it warbles as it rings, under the clapper's knock.
 */
class Bells : public Voice {
  bool tolling = false;
  // Glass.
  Sine mod, car[2];
  float f = 440, ratio2 = 1, len = 1;
  Param index;
  Line depth, gain;
  Hit ringing;
  Partial ping, hum;
  // Toll.
  struct Pair {
    Sine a, b;
    Hit env;
    Line gain;
    double stop = 0;
  };
  Pair pairs[7];
  Burst knock;

  void start(const Shot& s, Rng& rng) override {
    f = s.f;
    tolling = f < kTollBelow;
    if (tolling) {
      for (int k = 0; k < 7; k++) {
        const float ratio = kBell[k][0], ring = kBell[k][2];
        Pair& p = pairs[k];
        p.a.start();
        p.b.start();
        p.a.freq(f * ratio, sr);
        p.b.freq(f * ratio * (1 + rng.range(0.0012f, 0.003f)), sr);
        p.env = Hit{s.vel * 0.3f * kBell[k][1] * (ratio > 1.6f ? 0.5f + 0.7f * s.dyn : 1.0f), 0.003f, ring, 0};
        p.gain.begin(0);
        p.stop = ring + 0.05;
      }
      knock.start(rng, sr, Bq::Bandpass, 1800, 0.8f, 0, s.vel * 0.2f * s.dyn, 0.001f, 0.03f);
      return;
    }
    len = std::min(4.5f, 1 + 900 / f);
    mod.start();
    mod.freq(f * 3.5f, sr);
    index.reset(0);
    index.set(f * (0.5f + 1.0f * s.dyn), 0);
    index.exp(f * 0.05f, len * 0.5);
    depth.begin(index.at(0));
    ringing = Hit{s.vel * 0.36f, 0.002f, len, 0};
    gain.begin(0);
    car[0].start();
    car[1].start();
    ratio2 = cents(rng.range(4, 8));
    // The bar's own first overtone: the ping of the strike.
    ping.start(f * 2.76f, sr, s.vel * 0.1f * s.dyn, 0.001f, len * 0.2f);
    hum.start(f / 2, sr, s.vel * 0.15f, 0.01f, len * 1.2f);
    ping.stop = hum.stop = len * 1.2 + 0.05;
  }
  bool run(float* left, float* right) override {
    float m[kTick] = {};
    bool sounding = false;
    if (tolling) {
      for (Pair& p : pairs) {
        if (t >= p.stop) continue;
        sounding = true;
        p.gain.to(p.env.at(t + tick));
        for (int i = 0; i < kTick; i++) m[i] += (p.a.next() + 0.5f * p.b.next()) * p.gain.next();
      }
      knock.render(t, tick, sr, m);
    } else {
      if (t >= len * 1.2 + 0.05) return false;
      sounding = true;
      depth.to(index.at(t + tick));
      gain.to(ringing.at(t + tick));
      const double perHz = 1.0 / sr;
      for (int i = 0; i < kTick; i++) {
        // The modulator moves the carriers' frequency itself, in Hz.
        const double hzNow = double(f) + double(depth.next()) * mod.next();
        m[i] = (car[0].step(hzNow * perHz) + car[1].step(hzNow * ratio2 * perHz)) * gain.next();
      }
      ping.render(t, tick, m);
      hum.render(t, tick, m);
    }
    both(m, left, right);
    return sounding;
  }
};

// ---------------------------------------------------------------------------------------------
// choir
// ---------------------------------------------------------------------------------------------

/** A wordless choir: detuned sawtooths on either side, dulled as a throat dulls them, each side its own vibrato, a little breath. */
class Choir : public Voice {
  struct Desk {
    Osc o;
    float detune = 0;
    int side = 0;
  };
  Desk desks[4];
  Vibrato wobble[2];
  float f = 440, slide = 0;
  Biquad throat, air;
  BqState st[2], airState;
  Noise noise;
  Param level;
  Line gain;
  double stop = kNever;

  void start(const Shot& s, Rng& rng) override {
    f = s.f;
    const float full = s.slurred ? 0.1f : 0.4f;
    const float attack = s.dur >= 0 ? std::min(full, float(s.dur) * 0.4f) : full * s.attackScale;
    level.reset(0);
    level.set(0, 0);
    level.lin(s.vel, attack);
    gain.begin(0);
    throat.set(Bq::Lowpass, std::min(f * (2.5f + 2 * s.dyn), 3500.0f), 0.5f, 0, sr);
    air.set(Bq::Bandpass, 2200, 0.7f, 0, sr);
    st[0] = st[1] = airState = BqState{};
    for (Vibrato& w : wobble) w = Vibrato{rng.range(4.6f, 5.6f), 14, 0.2f, 0.7f};
    slide = s.slurred ? s.slur * 100 : 0;
    for (int k = 0; k < 4; k++) {
      desks[k].o.start(waves().saw);
      desks[k].detune = kDesks[k][0] + rng.range(-3, 3);
      desks[k].side = int(kDesks[k][1]);
    }
    noise.start(rng, sr);
    stop = kNever;
  }
  void release(double end) override {
    level.cut(end);
    level.target(0, end, 0.25f);
    stop = end + 1.3;
  }
  bool run(float* left, float* right) override {
    if (t >= stop) return false;
    float sides[2][kTick] = {};
    const float wob[2] = {wobble[0].at(t), wobble[1].at(t)};
    const float glide = tuned(0, slide, 0.09f, t);
    for (Desk& d : desks) {
      d.o.freq(f * cents(d.detune + glide + wob[d.side]), sr);
      float* out = sides[d.side];
      for (int i = 0; i < kTick; i++) out[i] += d.o.next();
    }
    gain.to(level.at(t + tick));
    for (int i = 0; i < kTick; i++) {
      const float g = gain.next();
      const float breath = 0.04f * air.run(airState, noise.next());
      left[i] += (throat.run(st[0], sides[0][i]) + breath) * g;
      right[i] += (throat.run(st[1], sides[1][i]) + breath) * g;
    }
    return true;
  }
};

// ---------------------------------------------------------------------------------------------
// anvil
// ---------------------------------------------------------------------------------------------

/** An anvil or a drop forge: a struck bar's inharmonic modes, the high ones dying fast, over a clank of noise. */
class Anvil : public Voice {
  Partial modes[5];
  Burst clank;

  void start(const Shot& s, Rng& rng) override {
    const float table[5][3] = {{1, 1, 0.9f}, {2.76f, 0.55f, 0.5f}, {5.4f, 0.35f, 0.3f}, {8.93f, 0.2f, 0.18f}, {13.3f, 0.1f, 0.1f}};
    const float bar = s.f * rng.range(0.99f, 1.01f);
    for (int k = 0; k < 5; k++) {
      const float ratio = table[k][0];
      modes[k].start(bar * ratio * rng.range(0.997f, 1.003f), sr, table[k][1] * s.vel * 0.5f * (ratio > 5 ? 0.4f + 0.8f * s.dyn : 1.0f), 0.001f, table[k][2] * (0.5f + 0.6f * s.dyn));
    }
    clank.start(rng, sr, Bq::Bandpass, rng.range(3200, 3900), 1.2f, 0, s.vel * 0.4f, 0.001f, 0.04f);
  }
  bool run(float* left, float* right) override {
    float m[kTick] = {};
    bool sounding = false;
    for (Partial& p : modes) sounding |= p.render(t, tick, m);
    clank.render(t, tick, sr, m);
    both(m, left, right);
    return sounding || clank.on;
  }
};

// ---------------------------------------------------------------------------------------------
// reed
// ---------------------------------------------------------------------------------------------

/** A double reed: a narrow pulse and a second a few cents off, scooping into pitch, the vibrato blooming late. */
class Reed : public Voice {
  Osc o[2];
  float f = 440, from = 0, glide = 0.05f;
  Vibrato wobble;
  Biquad lp;
  BqState st;
  Param level;
  Line gain;
  Burst chiff;
  double stop = kNever;

  void start(const Shot& s, Rng& rng) override {
    f = s.f;
    const float attack = s.slurred ? 0.015f : 0.03f;
    lp.set(Bq::Lowpass, std::min(f * (4 + 5 * s.dyn), 6000.0f), 0.7f, 0, sr);
    st = BqState{};
    level.reset(0);
    level.set(0, 0);
    level.lin(s.vel, attack);
    level.target(s.vel * 0.85f, attack, 0.1f);
    gain.begin(0);
    wobble = Vibrato{rng.range(5.2f, 6), 12, 0.12f, 0.5f};
    from = s.slurred ? s.slur * 100 : -40;
    glide = s.slurred ? 0.035f : 0.05f;
    for (Osc& osc : o) osc.start(pulse());
    chiff.on = false;
    if (!s.slurred) chiff.start(rng, sr, Bq::Bandpass, 2500, 1, 0, s.vel * 0.1f, 0.005f, 0.06f);
    stop = kNever;
  }
  void release(double wanted) override {
    const double end = std::max(wanted, 0.06);
    level.cut(end);
    level.target(0, end, 0.05f);
    stop = end + 0.4;
  }
  bool run(float* left, float* right) override {
    if (t >= stop) return false;
    float m[kTick] = {};
    const float bend = tuned(0, from, glide, t) + wobble.at(t);
    const float tuning[2] = {0, 9}, part[2] = {1, 0.4f};
    for (int k = 0; k < 2; k++) {
      o[k].freq(f * cents(tuning[k] + bend), sr);
      for (int i = 0; i < kTick; i++) m[i] += part[k] * o[k].next();
    }
    gain.to(level.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] = lp.run(st, m[i]) * gain.next();
    chiff.render(t, tick, sr, m);
    both(m, left, right);
    return true;
  }
};

// ---------------------------------------------------------------------------------------------
// The band
// ---------------------------------------------------------------------------------------------

enum {
  kLegno,
  kStrings,
  kTremolo,
  kBasses,
  kBrass,
  kLowBrass,
  kHorn,
  kTimpani,
  kSnare,
  kTamtam,
  kCymbal,
  kSwell,
  kBells,
  kChoir,
  kAnvil,
  kReed,
  kVoices
};

std::unique_ptr<Voice> make(int voice) {
  switch (voice) {
    case kLegno: return std::make_unique<Legno>();
    case kStrings: return std::make_unique<Strings>(false, false);
    case kTremolo: return std::make_unique<Strings>(true, false);
    case kBasses: return std::make_unique<Strings>(false, true);
    // `INSTRUMENTS` in orchestra.ts: bright, attack, scoop, chiff, vibrato.
    case kBrass: return std::make_unique<Brass>(Bell{1, 0.035f, 35, 0.18f, 4});
    case kLowBrass: return std::make_unique<Brass>(Bell{0.65f, 0.035f, 35, 0.12f, 0});
    case kHorn: return std::make_unique<Brass>(Bell{0.55f, 0.05f, 15, 0.08f, 0});
    case kTimpani: return std::make_unique<Timpani>();
    case kSnare: return std::make_unique<Snare>();
    case kTamtam: return std::make_unique<Tamtam>();
    case kCymbal: return std::make_unique<Cymbal>();
    case kSwell: return std::make_unique<Swell>();
    case kBells: return std::make_unique<Bells>();
    case kChoir: return std::make_unique<Choir>();
    case kAnvil: return std::make_unique<Anvil>();
    default: return std::make_unique<Reed>();
  }
}

const float kNone = -1;

// `SEATS` in orchestra.ts: level, pan, wet, loose; then the insert (lean, the eq's bands, the ensemble).
const Seat kSeats[kVoices] = {
    /* legno    */ {0.45f, -0.1f, 0.25f, 0.003f, kNone, 2, {{Bq::Peaking, 260, 4, 2}, {Bq::Peaking, 1150, 3, 3}}, 0},
    /* strings  */ {0.18f, 0, 0.6f, 0.012f, 0.5f, 2, {{Bq::Peaking, 300, 2.5f, 1.5f}, {Bq::Peaking, 2600, 2, 2}}, 0.6f},
    /* tremolo  */ {0.3f, -0.1f, 0.7f, 0.02f, 0.5f, 0, {}, 0.4f},
    /* basses   */ {0.32f, 0.35f, 0.35f, 0.008f, 0.7f, 1, {{Bq::Peaking, 190, 3, 1.5f}}, 0},
    /* brass    */ {0.26f, 0.2f, 0.4f, 0.006f, kNone, 1, {{Bq::Peaking, 1250, 4, 1.4f}}, 0},
    /* lowBrass */ {0.21f, 0.3f, 0.35f, 0.006f, kNone, 1, {{Bq::Peaking, 520, 4, 1.4f}}, 0},
    /* horn     */ {0.22f, -0.35f, 0.65f, 0.008f, kNone, 2, {{Bq::Peaking, 450, 5, 1.5f}, {Bq::Highshelf, 2200, -6, 0.7f}}, 0},
    /* timpani  */ {0.41f, -0.1f, 0.45f, 0.002f, kNone, 0, {}, 0},
    /* snare    */ {0.175f, 0.1f, 0.3f, 0.002f, kNone, 0, {}, 0},
    /* tamtam   */ {0.4f, -0.25f, 0.7f, 0.002f, kNone, 0, {}, 0},
    /* cymbal   */ {0.3f, 0.3f, 0.5f, 0.002f, kNone, 0, {}, 0},
    /* swell    */ {0.3f, 0.3f, 0.5f, 0.002f, kNone, 0, {}, 0},
    /* bells    */ {0.22f, 0.25f, 0.7f, 0.003f, kNone, 0, {}, 0},
    /* choir    */ {0.1f, 0, 0.7f, 0.015f, 0.5f, 5, {{Bq::Peaking, 700, 10, 4}, {Bq::Peaking, 1150, 7, 6}, {Bq::Peaking, 2700, 4, 8}, {Bq::Peaking, 3400, 2, 8}, {Bq::Highpass, 160, 0, 0.7f}}, 0.5f},
    /* anvil    */ {0.1f, 0.4f, 0.35f, 0.002f, kNone, 0, {}, 0},
    /* reed     */ {0.19f, -0.2f, 0.45f, 0.004f, kNone, 4, {{Bq::Highpass, 350, 0, 0.7f}, {Bq::Peaking, 1400, 8, 2.5f}, {Bq::Peaking, 2900, 5, 4}, {Bq::Lowpass, 4500, 0, 0.7f}}, 0},
};

// id, title, about, what the dynamic changes; pitched, held, slurs; the long note's attack (s) where the
// game shortens it for a short note; shaped by the note's length; the scores' lowest and highest notes.
const VoiceInfo kInfo[kVoices] = {
    {"legno", "Col legno strings", "The ostinato: the wood of the bow struck on the string. A sawtooth through a resonant filter snapping shut, plus a wooden click.",
     "Harder: the filter opens further and the click is louder. From a plain note up, a second player lands a moment late on the other side.", true, false, false, 0, false, 43, 55},
    {"strings", "String section", "Four desks of detuned sawtooths, two a side, each side with its own vibrato, the filter opening with the bow, in the string machine's ensemble chorus.",
     "Harder: brighter. An accent bows faster and bites (a scrape of bow noise).", true, true, true, 0.35f, false, 43, 88},
    {"tremolo", "Tremolo strings", "The same section with the bows shivering, each side at its own speed, and a slow swell in: held tension.", "Harder: brighter.", true, true, true, 0.9f, false, 48, 71},
    {"basses", "Cellos and basses", "Two desks of basses with cellos an octave above them, a quicker bow.", "Harder: brighter. An accent bows faster and bites.", true, true, true, 0.1f, false, 37, 51},
    {"brass", "Trumpets", "Two sawtooths that scoop up into pitch while the filter blares open and settles, behind a spit of air. Vibrato on long notes.",
     "Harder: the blare opens further and settles brighter, and the tongue spits more.", true, true, true, 0, false, 43, 78},
    {"lowBrass", "Trombones", "The brass patch darker (0.65 of the trumpets' brightness) and without vibrato.", "Harder: the blare opens further and settles brighter.", true, true, true, 0, false, 31, 68},
    {"horn", "Horn", "The brass patch dark, slow to speak, barely scooped, and far back in the hall.", "Harder: opens further and settles brighter.", true, true, true, 0, false, 47, 66},
    {"timpani", "Timpani", "Six modes of a kettledrum head, the lowest a pair that beats, settling in pitch as they ring, over the mallet's thump.",
     "Harder: rings longer, starts sharper, and brings out the upper modes and the mallet's knock.", true, false, false, 0, false, 38, 62},
    {"snare", "Field drum", "The wires' rattle over the shell's two falling tones. No two strokes quite alike, so a roll doesn't stutter.", "Harder: longer, brighter, with more sizzle from the wires.", false, false, false, 0, false, 33, 42},
    {"tamtam", "Tam-tam", "Twelve inharmonic partials spread across the stage, the upper ones blooming late, over a swelling band of noise.", "Level only: every stroke has the same tone.", false, false, false, 0, false, 47, 56},
    {"cymbal", "Crash cymbal", "Six square waves at ratios that share no harmonics, plus hiss: the whole plate at once, its body dying before its shimmer.", "Harder: rings longer (2 to 2.8 seconds).", false, false, false, 0, false, 59, 68},
    {"swell", "Cymbal swell", "The same metal rolled with soft sticks: it grows for the note's length, breaks, and rings for 1.2 seconds.", "Level only.", false, false, false, 0, true, 59, 68},
    {"bells", "Bells", "From G4 up, glass: a frequency-modulated sine that shimmers, over a hum an octave down. Below, a tolling church bell: seven partials, each a pair that warbles.",
     "Harder: glass is brighter with more ping; a toll brings out its upper partials and the clapper's knock.", true, false, false, 0, false, 49, 88},
    {"choir", "Choir", "Wordless: four desks of sawtooths through a throat's low-pass and the formants of \"ah\", each side with its own vibrato, a little breath.", "Harder: the throat opens (brighter).", true, true, true, 0.4f, false, 54, 76},
    {"anvil", "Anvil", "A struck bar's five inharmonic modes, the high ones dying fast, over a clank of noise. The game strikes it at D5.", "Harder: rings longer and brings out the upper modes.", true, false, false, 0, false, 74, 74},
    {"reed", "Double reed", "A shawm or an oboe: a narrow pulse and a second a few cents off, scooping into pitch through a nasal honk, the vibrato blooming late.", "Harder: brighter.", true, true, true, 0, false, 54, 78},
};

/**
 * `hall()` in orchestra.ts: after a short pre-delay, a scatter of early echoes off the stage walls
 * (each ear its own), then the tail building up behind them, its highs dying first (`HALL`).
 */
HallImpulse hall(float sampleRate, uint32_t seed) {
  HallImpulse h;
  const auto len = size_t(std::lround(sampleRate * 2.8f)); // HALL_SECONDS
  h.pre = int(std::lround(sampleRate * 0.022f));
  Rng rng(seed);
  for (std::vector<float>* side : {&h.left, &h.right}) {
    std::vector<float>& d = *side;
    d.assign(len, 0.0f);
    bandedTail(d, sampleRate, BandedTail{h.pre, 0.07f, 0.06f, 350, 3200, 1, 2.6f, 1, 2.2f, 1, 1.0f}, rng);
    for (int k = 0; k < 12; k++) {
      const double s = 0.003 + rng.next() * 0.07;
      const size_t at = size_t(h.pre) + size_t(std::lround(s * sampleRate));
      const float amp = float((rng.next() < 0.5 ? -1 : 1) * (0.75 - 6 * s));
      d[at] += amp;
      d[at + 1] += amp * 0.5f;
    }
  }
  return h;
}

/** `AUDITION` in src/audio/music/render.ts: each voice alone, in its register (4/4 at 96). */
const char* const kAudition[kVoices] = {
    "C3:1/3! C3' C3' C3:1 C3:1/2 C3' C3:1! | G2:1/2! G2' G3 G2' G2! G2' G3 G2'",
    "C3+G3+C4:4 | C3+Ab3+Db4+F4:2 G4:1 C5:1",
    "C4+G4:4 | C4+Gb4:4",
    "C3:1! G2:1 Ab2:1 Bb2:1 | C3:2! G2:2",
    "G3:3! C4:1 | D4:1 Eb4:1 F4:2!",
    "C3+C4:3! Gb2+Gb3:1 | G2+G3:4",
    ".:3 G3:1/3 G3 G3 | C4:2! Bb3:1 G3:1",
    "C3:1! G2:1 C3:1/3! C3 C3 C3:1! | G2:1/6*12 C3:2!",
    "D2:1/3! D2' D2' D2:1 D2:1/2' D2' D2:1! | D2:1/6*18 D2:1!",
    "E3:4! | .:4",
    "E4:2! E4:2' | .:4",
    ".:2 E4:2 | .:4",
    "B5:1/2! E5 C6 F5 .:2 | Bb3:4!",
    "B4:3! G4:1 | A4:2 B4:2",
    "D5:1! D5:1 D5:1/2' D5' D5:1! | .:4",
    "A4:1.5! Bb4:1/2 A4 G4 F#4 G4 | F#4:2 G4:1/2 A4 Bb4 C5",
};

// Every part of every piece in src/audio/music/scores.ts, for the plugin's Part menu. `npm run band:parts`
// writes the file, and a test fails when it has fallen behind the scores.
const Part kParts[] = {
#include "Parts.inc"
};

// `BAND` in orchestra.ts. The hall's roll (44) is the one whose tam-tam measures nearest the game's
// seeded render: its few low partials are the only sound here that tells one roll of the hall from another.
const Band kBand = {
    "behemoth-protocol",
    "Behemoth Protocol",
    "The battle orchestra: synth-orchestral, after Tomita's Moog Planets. No samples, every voice an analog-style patch, in a generated concert hall.",
    kVoices,
    kInfo,
    kSeats,
    make,
    /* level (MUSIC_LEVEL) */ 0.34f,
    /* touch */ 0.06f,
    hall,
    /* hall seed */ 44,
    /* hall wet (WET) */ 0.5f,
    /* low cut (LOW_CUT) */ 90,
    /* glue */ true,
    -16,
    8,
    3,
    0.008f,
    0.3f,
    /* duck (DUCK_ATTACK, DUCK_RELEASE) */ 0.015f,
    0.4f,
    kAudition,
    96,
    4,
    kParts,
    int(sizeof(kParts) / sizeof(kParts[0])),
};

const BandEntry kEntry(kBand);

} // namespace
