// The small pieces an instrument is patched from, each one doing what its Web Audio node does in a
// game. The games play their instruments through Web Audio; a band (Band.h) plays the same patches in
// C++, out of these.
//
// Where a node's behaviour is particular (a low-pass's Q is in decibels, a sawtooth is scaled to its
// band-limited peak, a panner treats mono and stereo differently) the code here follows the Web Audio
// specification and Chromium's implementation, because that is what a game's sound was tuned through.
//
// Portable C++17, no platform or framework calls: the plugin and the offline render tool share it.

#pragma once

#include <algorithm>
#include <cmath>
#include <complex>
#include <cstdint>
#include <vector>

namespace snd {

constexpr double kPi = 3.14159265358979323846;

/** Samples worked out together. Notes start, and slow-moving values (pitch, a filter's cutoff) step, on this grid. */
constexpr int kTick = 8;

/** The sound package's seeded generator (mulberry32), so the hall is the same hall in every instance. */
struct Rng {
  uint32_t s;
  explicit Rng(uint32_t seed = 1) : s(seed) {}
  double next() {
    s += 0x6d2b79f5u;
    uint32_t t = (s ^ (s >> 15)) * (1u | s);
    t = (t + ((t ^ (t >> 7)) * (61u | t))) ^ t;
    return double(t ^ (t >> 14)) / 4294967296.0;
  }
  float range(float lo, float hi) { return lo + float(next()) * (hi - lo); }
  uint32_t seed() { return uint32_t(next() * 4294967295.0) | 1u; }
};

/** White noise, -1 to 1, one roll a sample (xorshift). */
inline float white(uint32_t& s) {
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  return float(int32_t(s)) * (1.0f / 2147483648.0f);
}

/**
 * A noise source as the game's is heard. The game loops one buffer of white noise, and a note starts
 * between two of the audio clock's samples, so the browser reads the buffer between two of its own:
 * every burst is the noise run through its own two-point average, anywhere from untouched to an
 * octave duller at the very top. Leave that out and every noise in the orchestra is about 1 dB bright.
 */
struct Noise {
  uint32_t s = 1;
  float at = 0, step = 1, last = 0, now = 0;
  void start(Rng& rng, float sampleRate) {
    s = rng.seed();
    at = float(rng.next());
    // The game's sound was made at 44.1 and 48 kHz. At twice that, white noise would spread half its
    // power above hearing and every cymbal would thin out: so the noise is rolled at half the rate
    // (a quarter at four times) and read between its samples, which the game's already is.
    step = 1.0f / std::ceil(sampleRate / 50000.0f);
    last = white(s);
    now = white(s);
  }
  float next() {
    const float v = last + at * (now - last);
    at += step;
    if (at >= 1) {
      at -= 1;
      last = now;
      now = white(s);
    }
    return v;
  }
};

/** In-place radix-2 FFT, not scaled either way. `n` is a power of two. */
void fft(std::complex<float>* a, int n, bool inverse);

// ---------------------------------------------------------------------------------------------
// Oscillators
// ---------------------------------------------------------------------------------------------

/**
 * A waveform as Web Audio's OscillatorNode holds one: band-limited tables, three to the octave, each
 * with fewer partials than the last, the whole scaled so the fullest table peaks at 1.
 */
class WaveTable {
 public:
  static constexpr int kSize = 4096;
  static constexpr int kRanges = 36;

  /**
   * `cosAmp[n]`, `sinAmp[n]`: harmonic n's parts (index 0 unused), as `createPeriodicWave` takes
   * them. A band builds its own waveforms with this (the sound package's `wave()`).
   */
  void build(const std::vector<float>& cosAmp, const std::vector<float>& sinAmp);

  /** The two tables a fundamental reads from, and how far toward the one with fewer partials. */
  void pick(float f, float sampleRate, const float*& fuller, const float*& leaner, float& mix) const {
    const float lowest = (sampleRate * 0.5f) / float(kSize / 2);
    const float ratio = f > 0 ? f / lowest : 0.5f;
    float range = 1.0f + 3.0f * std::log2(ratio);
    range = std::min(std::max(range, 0.0f), float(kRanges - 1));
    const int i1 = int(range);
    const int i2 = i1 < kRanges - 1 ? i1 + 1 : i1;
    fuller = table(i1);
    leaner = table(i2);
    mix = range - float(i1);
  }

 private:
  const float* table(int range) const { return data.data() + size_t(range) * (kSize + 1); }
  std::vector<float> data;
};

/** The standard waveforms, built once. */
struct Waves {
  WaveTable saw, square, triangle;
  /** One cycle of a sine, with a guard sample. */
  float sine[WaveTable::kSize + 1];
  Waves();
};
const Waves& waves();

/** A table oscillator: sawtooth, square, triangle, or a band's own wave. Starts at the top of its cycle (phase 0). */
struct Osc {
  const WaveTable* wave = nullptr;
  double phase = 0, inc = 0;
  const float* fuller = nullptr;
  const float* leaner = nullptr;
  float mix = 0;

  void start(const WaveTable& w) {
    wave = &w;
    phase = 0;
  }
  void freq(float f, float sampleRate) {
    inc = double(f) / sampleRate;
    wave->pick(std::fabs(f), sampleRate, fuller, leaner, mix);
  }
  float next() {
    const double x = phase * WaveTable::kSize;
    const int i = int(x);
    const float fr = float(x - i);
    const float a = fuller[i] + fr * (fuller[i + 1] - fuller[i]);
    const float b = leaner[i] + fr * (leaner[i + 1] - leaner[i]);
    phase += inc;
    if (phase >= 1.0) phase -= 1.0;
    return a + mix * (b - a);
  }
};

/** A sine oscillator. `step` takes the cycles to advance, so its frequency can move every sample (FM). */
struct Sine {
  double phase = 0, inc = 0;
  void start() { phase = 0; }
  void freq(float f, float sampleRate) { inc = double(f) / sampleRate; }
  float next() { return step(inc); }
  float step(double cycles) {
    const double x = phase * WaveTable::kSize;
    const int i = int(x);
    const float fr = float(x - i);
    const float* s = waves().sine;
    const float v = s[i] + fr * (s[i + 1] - s[i]);
    phase += cycles;
    phase -= std::floor(phase);
    return v;
  }
};

/** A triangle LFO's value `turns` cycles in (rising from zero, as an oscillator's does). */
inline float triangleAt(double turns) {
  const double p = turns - std::floor(turns);
  return float(p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4);
}

// ---------------------------------------------------------------------------------------------
// Values that move in time
// ---------------------------------------------------------------------------------------------

/**
 * An AudioParam's timeline: the value is set, ramped (straight or exponential) to arrive at a time,
 * or eased toward a target from a time on. Times are seconds from the note's start. `at` reads it.
 */
class Param {
 public:
  void reset(float value) {
    n = 0;
    base = value;
  }
  void set(float v, double t) { push(Kind::Set, v, t, 0); }
  void lin(float v, double t) { push(Kind::Lin, v, t, 0); }
  void exp(float v, double t) { push(Kind::Exp, v, t, 0); }
  void target(float v, double t, float tau) { push(Kind::Target, v, t, tau); }

  /** Holds whatever the value is at `t` and forgets what was to come after: where a note's release takes over. */
  void cut(double t) {
    const float v = at(t);
    int keep = 0;
    while (keep < n && ev[keep].t <= t) keep++;
    n = keep;
    push(Kind::Set, v, t, 0);
  }

  float at(double t) const;

 private:
  enum class Kind : uint8_t { Set, Lin, Exp, Target };
  struct Event {
    Kind kind;
    double t;
    float v, tau;
  };
  void push(Kind kind, float v, double t, float tau) {
    if (n == kMax) n--; // Never in practice: no patch schedules this many.
    ev[n++] = Event{kind, t, v, tau};
  }
  static constexpr int kMax = 8;
  Event ev[kMax];
  int n = 0;
  float base = 0;
};

/** `hit()`: a gain that jumps to `peak` over `attack` and decays exponentially to silence by `decay` (from `t0`). */
struct Hit {
  float peak = 0, attack = 0, decay = 0;
  double t0 = 0;
  float at(double t) const {
    const double u = t - t0;
    if (u <= 0 || peak <= 0) return 0;
    if (u < attack) return peak * float(u / attack);
    if (u >= decay) return 0.0003f;
    return peak * std::pow(0.0003f / peak, float((u - attack) / (decay - attack)));
  }
};

// ---------------------------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------------------------

enum class Bq : uint8_t { Lowpass, Highpass, Bandpass, Peaking, Highshelf };

struct BqState {
  float x1 = 0, x2 = 0, y1 = 0, y2 = 0;
};

/**
 * A BiquadFilterNode's coefficients. As there: a low-pass's or high-pass's `q` is its resonance in
 * decibels, a band-pass's or peak's is a plain Q, and a shelf has none.
 */
struct Biquad {
  float b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  void set(Bq type, float f, float q, float gainDb, float sampleRate);
  float run(BqState& s, float x) const {
    const float y = b0 * x + b1 * s.x1 + b2 * s.x2 - a1 * s.y1 - a2 * s.y2;
    s.x2 = s.x1;
    s.x1 = x;
    s.y2 = s.y1;
    s.y1 = y;
    return y;
  }
};

/** A StereoPannerNode's gains: equal power, and one law for a mono input, another for a stereo one. */
struct Pan {
  float gl = 1, gr = 1;
  bool left = true;
  void set(float pan) {
    pan = std::min(std::max(pan, -1.0f), 1.0f);
    left = pan <= 0;
    const float x = left ? pan + 1 : pan;
    gl = float(std::cos(x * kPi / 2));
    gr = float(std::sin(x * kPi / 2));
  }
  /** A mono source placed on the stage: its left and right gains. */
  static void mono(float pan, float& l, float& r) {
    const float x = (std::min(std::max(pan, -1.0f), 1.0f) + 1) / 2;
    l = float(std::cos(x * kPi / 2));
    r = float(std::sin(x * kPi / 2));
  }
  void stereo(float& l, float& r) const {
    if (left) {
      l += r * gl;
      r *= gr;
    } else {
      r += l * gr;
      l *= gl;
    }
  }
};

} // namespace snd
