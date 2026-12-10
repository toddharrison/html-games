// What an instrument is patched together from, one note at a time: the sound package's music/patch.ts
// (`hit`, `vibrato`, `tune`) and the pieces every band ends up wanting beside them (a burst of noise, a
// ringing partial). A band's voices are built from these and from Primitives.h.

#pragma once

#include "Band.h"
#include "Primitives.h"

namespace snd {

/** A note that has no end yet. */
constexpr double kNever = 1e30;

/** A detune in cents, as a frequency ratio. */
inline float cents(float c) { return std::exp2(c / 1200.0f); }

/** Adds a mono tick to both sides (a mono source into a two-channel input). */
inline void both(const float* m, float* left, float* right) {
  for (int i = 0; i < kTick; i++) {
    left[i] += m[i];
    right[i] += m[i];
  }
}

/** A value read once a tick and run straight between readings, so a gain never steps. */
struct Line {
  float prev = 0, v = 0, d = 0;
  void begin(float first) { prev = first; }
  void to(float next) {
    v = prev;
    d = (next - prev) * (1.0f / kTick);
    prev = next;
  }
  float next() {
    const float out = v;
    v += d;
    return out;
  }
};

/** Noise through a filter under a `hit`: a click, a thump, a breath. */
struct Burst {
  Biquad bq;
  BqState st;
  Hit env;
  Line gain;
  double stop = 0;
  Noise noise;
  bool on = false;
  Bq type = Bq::Bandpass;
  float q = 1;
  /** A cutoff that sweeps exponentially: from, to, and the seconds it takes; 0 for none. */
  float f0 = 0, f1 = 0, sweep = 0;

  void start(Rng& rng, float sr, Bq type_, float f, float q_, double t0, float peak, float attack, float decay) {
    on = peak > 0;
    type = type_;
    q = q_;
    sweep = 0;
    bq.set(type, f, q, 0, sr);
    st = BqState{};
    env = Hit{peak, attack, decay, t0};
    gain.begin(0);
    stop = t0 + decay + 0.02;
    noise.start(rng, sr);
  }
  void render(double t, double tick, float sr, float* m) {
    if (!on) return;
    if (t >= stop) {
      on = false;
      return;
    }
    if (t + tick <= env.t0) return;
    if (sweep > 0) bq.set(type, f0 * std::pow(f1 / f0, float(std::min(t / sweep, 1.0))), q, 0, sr);
    gain.to(env.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] += bq.run(st, noise.next()) * gain.next();
  }
};

/** `vibrato()`: an LFO (cents) whose depth opens between `from` and `full` seconds in. */
struct Vibrato {
  float rate = 5, depth = 0, from = 0, full = 1;
  float at(double t) const {
    if (depth <= 0 || t <= from) return 0;
    const float open = t >= full ? 1.0f : float((t - from) / (full - from));
    return depth * open * float(std::sin(2 * kPi * rate * t));
  }
};

/** `tune()`: an oscillator's detune (cents), gliding in from `from` cents off over `glide` seconds. */
inline float tuned(float c, float from, float glide, double t) { return t >= glide ? c : c + from * float(1 - t / glide); }

/** A sine partial under a `hit`: a drumhead's mode, a bell's partial, a bar's. */
struct Partial {
  Sine o;
  Hit env;
  Line gain;
  double stop = 0;
  void start(float f, float sr, float peak, float attack, float decay) {
    o.start();
    o.freq(f, sr);
    env = Hit{peak, attack, decay, 0};
    gain.begin(0);
    stop = decay + 0.05;
  }
  bool render(double t, double tick, float* m) {
    if (t >= stop) return false;
    gain.to(env.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] += o.next() * gain.next();
    return true;
  }
};

} // namespace snd
