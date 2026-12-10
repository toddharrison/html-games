// Deadhead's band as a band for the sound package's plugin (packages/sound/plugin): the four players of
// src/platform/music.ts, where each sits, the open air they play in, and the bus's levels, ported to
// C++ by hand.
//
// KEEP IN STEP WITH THE GAME. Each voice here is the instrument of the same name in music.ts, patch for
// patch. When an instrument, a seat, the sky, or `bandOf` changes there, make the same change here, then
// measure the two against each other (the plugin's README, "Checking a band against its game").
//
// Times count from the note's start (the game's `t` is 0 here). What differs from the game, and why: a
// keyboard doesn't know how long a note will be, and each instrument uses the length.
// - The guitar and the bass ring for a time worked out from the note's length. The plugin's Note length
//   control gives it, and letting go of a key changes nothing.
// - The whistle and the mouth organ ease down a little (to 0.85 and 0.9 of their level) over the whole
//   of a note. Played from a keyboard they do it over `kSag` seconds and then hold, and end when the key
//   is let go.
// With the length known (`Shot::dur`, as the render tool gives it), a note plays exactly as the game
// schedules it.

#include "Bus.h"
#include "Patch.h"

namespace {

using namespace snd;

/** Seconds a held whistle or mouth organ note takes to ease down, when its length isn't known. */
constexpr double kSag = 1.0;

inline float clampTo(float v, float lo, float hi) { return std::min(hi, std::max(lo, v)); }

/** `stringWave`: a steel string picked a fifth of the way along it. */
const WaveTable& stringWave() {
  static const WaveTable table = [] {
    std::vector<float> none(25, 0.0f), sines(25, 0.0f);
    for (int n = 1; n <= 24; n++) sines[size_t(n)] = float(std::sin(n * kPi * 0.21) / std::pow(double(n), 1.1));
    WaveTable w;
    w.build(none, sines);
    return w;
  }();
  return table;
}

/** `reedWave`: a brass reed, all the harmonics, the even ones a little under. */
const WaveTable& reedWave() {
  static const WaveTable table = [] {
    std::vector<float> none(17, 0.0f), sines(17, 0.0f);
    for (int n = 1; n <= 16; n++) sines[size_t(n)] = float((n % 2 ? 1.0 : 0.6) / std::pow(double(n), 0.9));
    WaveTable w;
    w.build(none, sines);
    return w;
  }();
  return table;
}

// ---------------------------------------------------------------------------------------------
// guitar
// ---------------------------------------------------------------------------------------------

/** The guitar: a picked string. It starts bright and mellows within half a second while it rings on for much longer. */
class Guitar : public Voice {
  Osc o;
  Biquad tone;
  BqState st;
  Param cutoff;
  Hit env;
  Line gain;
  Burst pick;
  float ring = 1;

  void start(const Shot& s, Rng& rng) override {
    const float dur = s.dur >= 0 ? float(s.dur) : s.length;
    ring = clampTo(dur * 1.4f + 0.7f, 0.9f, 4) * clampTo(std::pow(196 / s.f, 0.35f), 0.7f, 1.4f);
    o.start(stringWave());
    o.freq(s.f, sr);
    st = BqState{};
    cutoff.reset(s.f * 2);
    cutoff.set(std::min(10000.0f, s.f * (8 + 10 * s.dyn)), 0);
    cutoff.exp(std::max(900.0f, s.f * 3), 0.6);
    env = Hit{s.vel, 0.003f, ring, 0};
    gain.begin(0);
    // The pick itself: a tick of noise as it lets go.
    pick.start(rng, sr, Bq::Bandpass, 3200, 0.9f, 0, s.vel * 0.3f * s.dyn, 0.001f, 0.035f);
  }
  bool run(float* left, float* right) override {
    if (t >= ring + 0.05) return false;
    float m[kTick];
    tone.set(Bq::Lowpass, cutoff.at(t), 0.8f, 0, sr);
    gain.to(env.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] = tone.run(st, o.next()) * gain.next();
    pick.render(t, tick, sr, m);
    both(m, left, right);
    return true;
  }
};

// ---------------------------------------------------------------------------------------------
// bass
// ---------------------------------------------------------------------------------------------

/** The bass: a fat string pulled with a finger. A thump, a short round note, and its octave. */
class Bass : public Voice {
  Osc low;
  Sine octave;
  Biquad tone;
  BqState st;
  Param cutoff;
  Hit env;
  Line gain;
  float ring = 1;

  void start(const Shot& s, Rng&) override {
    const float dur = s.dur >= 0 ? float(s.dur) : s.length;
    ring = clampTo(dur * 0.9f + 0.35f, 0.5f, 2.6f);
    low.start(waves().triangle);
    low.freq(s.f, sr);
    octave.start();
    octave.freq(s.f * 2, sr);
    st = BqState{};
    cutoff.reset(900);
    cutoff.set(1400, 0);
    cutoff.exp(420, 0.3);
    env = Hit{s.vel, 0.012f, ring, 0};
    gain.begin(0);
  }
  bool run(float* left, float* right) override {
    if (t >= ring + 0.05) return false;
    float m[kTick];
    tone.set(Bq::Lowpass, cutoff.at(t), 0.7f, 0, sr);
    gain.to(env.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] = tone.run(st, low.next() + 0.35f * octave.next()) * gain.next();
    both(m, left, right);
    return true;
  }
};

// ---------------------------------------------------------------------------------------------
// whistle
// ---------------------------------------------------------------------------------------------

/** Someone whistling: a pure note that slides up into pitch, a waver that comes in once it has settled, and breath round it. */
class Whistle : public Voice {
  Sine o;
  float f = 440, from = -40, glide = 0.09f;
  Vibrato waver;
  Noise noise;
  Biquad air;
  BqState airState;
  Param level;
  Line gain;
  double stop = kNever;

  void start(const Shot& s, Rng& rng) override {
    f = s.f;
    const bool tied = s.slurred;
    from = tied ? s.slur * 100 : -40;
    glide = tied ? 0.07f : 0.09f;
    const double attack = tied ? 0.03 : 0.07;
    level.reset(0);
    level.set(0, 0);
    level.lin(s.vel, attack);
    level.lin(s.vel * 0.85f, s.dur >= 0 ? std::max(s.dur, attack + 0.01) : attack + kSag);
    gain.begin(0);
    o.start();
    waver = Vibrato{5.3f, 16, 0.22f, 0.55f};
    noise.start(rng, sr);
    air.set(Bq::Bandpass, f, 12, 0, sr);
    airState = BqState{};
    stop = kNever;
  }
  void release(double end) override {
    level.cut(end);
    level.lin(0, end + 0.14);
    stop = end + 0.25;
  }
  bool run(float* left, float* right) override {
    if (t >= stop) return false;
    float m[kTick];
    o.freq(f * cents(tuned(0, from, glide, t) + waver.at(t)), sr);
    gain.to(level.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] = (o.next() + 2.5f * air.run(airState, noise.next())) * gain.next();
    both(m, left, right);
    return true;
  }
};

// ---------------------------------------------------------------------------------------------
// harp
// ---------------------------------------------------------------------------------------------

/** The mouth organ: two reeds a hair apart, bent up into the note, with the flutter of a cupped hand once it is held. */
class Harp : public Voice {
  Osc o[2];
  float f = 440, from = -30;
  Vibrato flutter;
  Biquad tone;
  BqState st;
  Param level;
  Line gain;
  double stop = kNever;

  void start(const Shot& s, Rng&) override {
    f = s.f;
    from = s.slurred ? 0.0f : -30.0f;
    level.reset(0);
    level.set(0, 0);
    level.lin(s.vel, 0.05);
    level.lin(s.vel * 0.9f, s.dur >= 0 ? std::max(s.dur, 0.06) : 0.05 + kSag);
    gain.begin(0);
    // The cupped hand: a flutter of the level itself.
    flutter = Vibrato{5.6f, 0.14f * s.vel, 0.3f, 0.7f};
    tone.set(Bq::Lowpass, 2600 + 1800 * s.dyn, 0.7f, 0, sr);
    st = BqState{};
    for (Osc& reed : o) reed.start(reedWave());
    stop = kNever;
  }
  void release(double end) override {
    level.cut(end);
    level.lin(0, end + 0.1);
    stop = end + 0.2;
  }
  bool run(float* left, float* right) override {
    if (t >= stop) return false;
    float m[kTick] = {};
    const float bend = tuned(0, from, 0.08f, t);
    const float tuning[2] = {-5, 6};
    for (int k = 0; k < 2; k++) {
      o[k].freq(f * cents(tuning[k] + bend), sr);
      for (int i = 0; i < kTick; i++) m[i] += 0.5f * o[k].next();
    }
    gain.to(level.at(t + tick) + flutter.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] = tone.run(st, m[i]) * gain.next();
    both(m, left, right);
    return true;
  }
};

// ---------------------------------------------------------------------------------------------
// The band
// ---------------------------------------------------------------------------------------------

enum { kGuitar, kBass, kWhistle, kHarp, kVoices };

std::unique_ptr<Voice> make(int voice) {
  switch (voice) {
    case kGuitar: return std::make_unique<Guitar>();
    case kBass: return std::make_unique<Bass>();
    case kWhistle: return std::make_unique<Whistle>();
    default: return std::make_unique<Harp>();
  }
}

// `bandOf().seats` in music.ts: level, pan, wet, loose; no lean; the eq's bands; no ensemble; the echo.
const Seat kSeats[kVoices] = {
    /* guitar  */ {1, -0.18f, 0.2f, 0.014f, -1, 5, {{Bq::Highpass, 75, 0, 0.7f}, {Bq::Peaking, 110, 3, 1.4f}, {Bq::Peaking, 230, 2.5f, 1.6f}, {Bq::Peaking, 2800, 2, 1}, {Bq::Highshelf, 6500, -4, 0.7f}}, 0},
    /* bass    */ {1, 0.05f, 0.06f, 0.006f, -1, 1, {{Bq::Highpass, 38, 0, 0.7f}}, 0},
    /* whistle */ {0.34f, 0.2f, 0.55f, 0.01f, -1, 0, {}, 0, 0.36f, 0, 0.3f, 0.22f},
    /* harp    */ {0.7f, 0.32f, 0.4f, 0.012f, -1, 3, {{Bq::Highpass, 180, 0, 0.7f}, {Bq::Peaking, 1150, 5, 2}, {Bq::Peaking, 2500, 3, 2.5f}}, 0},
};

// id, title, about, what the dynamic changes; pitched, held, slurs; no attack the game shortens; shaped
// by the note's length; the tunes' lowest and highest notes.
const VoiceInfo kInfo[kVoices] = {
    {"guitar", "Guitar", "A picked steel string: it starts bright and mellows within half a second while it rings on for much longer, a low string longer than a high one.",
     "Harder: brighter, with more of the pick's tick.", true, false, false, 0, true, 40, 69},
    {"bass", "Bass", "A fat string pulled with a finger: a thump, a short round note, and its octave so a small speaker has something to play.", "Level only.", true, false, false, 0, true, 33, 45},
    {"whistle", "Whistling", "A pure note that slides up into pitch, a waver that comes in once it has settled, and breath round it. Well back, and it comes round again in an echo.",
     "Level only.", true, true, true, 0, false, 74, 86},
    {"harp", "Mouth organ", "Two reeds a hair apart, bent up into the note, with the flutter of a cupped hand once it is held.", "Harder: brighter.", true, true, true, 0, false, 62, 79},
};

/** `sky()` in music.ts: no room. Open air with something far off to come back from, the highs gone first. */
HallImpulse sky(float sampleRate, uint32_t seed) {
  HallImpulse h;
  const auto len = size_t(sampleRate * 2.4f);
  h.pre = int(sampleRate * 0.018f);
  Rng rng(seed);
  for (std::vector<float>* side : {&h.left, &h.right}) {
    side->assign(len, 0.0f);
    bandedTail(*side, sampleRate, BandedTail{h.pre, 0.1f, 0.05f, 250, 3000, 0.8f, 1.6f, 1, 2, 0.7f, 1}, rng);
  }
  return h;
}

/** Each player alone, in the register the tunes give it (4/4 at 96), for the render tool. The game has no audition of its own. */
const char* const kAudition[kVoices] = {
    "G2:1 G3+B3+D4*2' D3:1 | E3:1/2 G3 B3 E4 G3+B3+E4:2!",
    "G2:1 D2:1 E2:2 | A1:1! A1:1 D2:2",
    "D5:1.5 E5:1/2 G5:1 B5:1 | A5:2! G5:1 D6:1",
    "D4:2 G4:1 B4:1 | A4:1! G4:1/2 A4 D5:2",
};

// `bandOf()` in music.ts.
const Band kBand = {
    "deadhead",
    "Don't Be a Deadhead",
    "Four players in the open air: a guitar, a bass, someone whistling, a mouth organ.",
    kVoices,
    kInfo,
    kSeats,
    make,
    /* level (MUSIC_LEVEL) */ 0.075f,
    /* touch (the music engine's own) */ 0.06f,
    sky,
    /* the sky's roll */ 7,
    /* hall wet */ 0.5f,
    /* low cut */ 45,
    /* glue */ false,
    0,
    0,
    1,
    0,
    0,
    /* duck (the music engine's own speeds) */ 0.015f,
    0.4f,
    kAudition,
    96,
    4,
    /* parts */ nullptr,
    0,
};

const BandEntry kEntry(kBand);

} // namespace
