#include "Engine.h"

namespace snd {

namespace {
/** A key let go this recently still counts as the note before: joined notes in a MIDI file end a tick apart. */
constexpr double kJoined = 0.03;
/** Two notes started closer together than this are a chord being rolled, not a line. */
constexpr double kRolled = 0.06;
/** Seconds a change of voice takes to fade out and back. */
constexpr float kSwitch = 0.006f;

inline float fromDb(float db) { return std::pow(10.0f, db / 20); }
} // namespace

struct Engine::Slot {
  Voice* v = nullptr;
  bool active = false;
  /** The key is down (or the pedal is holding it). */
  bool held = false;
  bool pedalled = false;
  int key = 0;
  /** Ticks before it starts (its raggedness), and the ticks at which its key went down and came up. */
  int64_t wait = 0, on = 0, off = 0;
};

/**
 * `ensemble()` in the sound package: three short delay lines, each swept by a slow and a fast LFO a
 * third of a cycle apart, spread left, centre, and right.
 */
struct Engine::Ensemble {
  std::vector<float> buf[2];
  size_t mask = 0, write = 0;
  double time = 0;
  float delayed[3] = {0.011f, 0.0133f, 0.0156f};
  Pan pans[3];
  float mix = 0;

  void prepare(float sr) {
    size_t n = 64;
    while (n < size_t(0.05f * sr) + 8) n *= 2;
    buf[0].assign(n, 0.0f);
    buf[1].assign(n, 0.0f);
    mask = n - 1;
    for (int i = 0; i < 3; i++) pans[i].set(float(i - 1) * 0.6f);
    reset();
  }
  void reset() {
    std::fill(buf[0].begin(), buf[0].end(), 0.0f);
    std::fill(buf[1].begin(), buf[1].end(), 0.0f);
    write = 0;
  }
  static float sweep(int line, double t) {
    const double turn = line / 3.0;
    return float(0.011 + line * 0.0023 + 0.0018 * std::sin(2 * kPi * (0.61 * t + turn)) + 0.00012 * std::sin(2 * kPi * (5.9 * t + turn)));
  }
  void process(float* left, float* right, float sr, double tickSeconds) {
    float step[3];
    for (int k = 0; k < 3; k++) step[k] = (sweep(k, time + tickSeconds) - delayed[k]) * (1.0f / kTick);
    time += tickSeconds;
    const float level = mix / std::sqrt(3.0f);
    for (int i = 0; i < kTick; i++) {
      buf[0][write] = left[i];
      buf[1][write] = right[i];
      float l = left[i], r = right[i];
      for (int k = 0; k < 3; k++) {
        delayed[k] += step[k];
        const float back = delayed[k] * sr;
        const size_t whole = size_t(back);
        const float frac = back - float(whole);
        const size_t a = (write + mask + 1 - whole) & mask, b = (a + mask) & mask;
        float dl = (buf[0][a] + frac * (buf[0][b] - buf[0][a])) * level;
        float dr = (buf[1][a] + frac * (buf[1][b] - buf[1][a])) * level;
        pans[k].stereo(dl, dr);
        l += dl;
        r += dr;
      }
      left[i] = l;
      right[i] = r;
      write = (write + 1) & mask;
    }
  }
};

/** `echo()` in the sound package: a delay that feeds itself, mixed in under the part. */
struct Engine::Echo {
  std::vector<float> buf[2];
  size_t mask = 0, write = 0;
  /** Samples back it reads now; it glides to a new time rather than jump. */
  float back = 0;

  void prepare(float sr) {
    size_t n = 64;
    while (n < size_t(kLongest * sr) + 8) n *= 2;
    buf[0].assign(n, 0.0f);
    buf[1].assign(n, 0.0f);
    mask = n - 1;
    reset();
  }
  void reset() {
    std::fill(buf[0].begin(), buf[0].end(), 0.0f);
    std::fill(buf[1].begin(), buf[1].end(), 0.0f);
    write = 0;
    back = 0;
  }
  void process(float* left, float* right, float want, float feedback, float mix) {
    if (back <= 0) back = want;
    for (int i = 0; i < kTick; i++) {
      back += (want - back) * 0.0005f;
      const size_t whole = size_t(back);
      const float frac = back - float(whole);
      const size_t a = (write + mask + 1 - whole) & mask, b = (a + mask) & mask;
      const float dl = buf[0][a] + frac * (buf[0][b] - buf[0][a]);
      const float dr = buf[1][a] + frac * (buf[1][b] - buf[1][a]);
      buf[0][write] = left[i] + feedback * dl;
      buf[1][write] = right[i] + feedback * dr;
      left[i] += mix * dl;
      right[i] += mix * dr;
      write = (write + 1) & mask;
    }
  }
  /** The longest echo there is room for (s). */
  static constexpr float kLongest = 4;
};

Engine::Engine() : slots(new Slot[kPoly]), ensemble(new Ensemble), echo(new Echo) {}
Engine::~Engine() = default;

void Engine::prepare(const Band& b, double sampleRate, uint32_t hallSeed, int align) {
  band = &b;
  sr = float(sampleRate);
  tickSeconds = kTick / sampleRate;
  waves();
  pool.clear();
  pool.resize(size_t(b.voices));
  for (int id = 0; id < b.voices; id++)
    for (int i = 0; i < kPoly; i++) pool[size_t(id)].push_back(b.make(id));
  rings = 0;
  if (b.hall) {
    hall.prepare(b.hall(sr, hallSeed ? hallSeed : b.hallSeed), sr);
    rings = hall.seconds;
  }
  if (b.lowCut > 0) lowCut.set(Bq::Highpass, b.lowCut, 0.7f, 0, sr);
  if (b.glue) glue.prepare(sr, b.glueThreshold, b.glueKnee, b.glueRatio, b.glueAttack, b.glueRelease);
  ensemble->prepare(sr);
  echo->prepare(sr);
  for (auto& side : held) side.assign(b.glue ? 0 : size_t(std::max(align, 0)), 0.0f);
  heldAt = 0;
  now = 0;
  voice = -1;
  c.voice = std::min(std::max(c.voice, 0), b.voices - 1);
  seatVoice(c.voice);
  wanted = voice;
  fade = 1;
  fadingOut = false;
  settled = false;
  resting = true;
  quiet = 0;
  outAt = kTick;
}

void Engine::set(const Controls& controls) {
  c = controls;
  if (!band) return;
  c.voice = std::min(std::max(c.voice, 0), band->voices - 1);
  wanted = c.voice;
  // With nothing of the old voice left in its channel, the new one is seated at once.
  if (wanted != voice && active == 0 && (resting || double(quiet) * tickSeconds > 0.05)) seatVoice(wanted);
}

/** Puts a voice in the channel: its insert's filters and chorus, cleared of the last voice's sound. */
void Engine::seatVoice(int id) {
  voice = id;
  const Seat& s = band->seats[id];
  for (int b = 0; b < s.bands; b++) eq[b].set(s.eq[b].type, s.eq[b].f, s.eq[b].q, s.eq[b].gainDb, sr);
  for (auto& filter : eqState) filter[0] = filter[1] = BqState{};
  ensemble->mix = s.ensemble;
  ensemble->reset();
  echo->reset();
  for (int i = 0; i < kPoly; i++) {
    slots[i] = Slot{};
    slots[i].v = pool[size_t(id)][size_t(i)].get();
  }
  active = 0;
}

float Engine::heldSeconds(const Slot& slot) const { return float(double(now - slot.on) * tickSeconds); }

Engine::Slot* Engine::take() {
  Slot* oldest = &slots[0];
  for (int i = 0; i < kPoly; i++) {
    if (!slots[i].active) return &slots[i];
    if (slots[i].on < oldest->on) oldest = &slots[i];
  }
  return oldest;
}

void Engine::wake() {
  if (!resting) return;
  resting = false;
  // Nothing has sounded for longer than anything rings: start clean.
  if (band->hall) hall.reset();
  for (auto& stage : lowCutState) stage[0] = stage[1] = BqState{};
  for (auto& filter : eqState) filter[0] = filter[1] = BqState{};
  ensemble->reset();
  echo->reset();
  settled = false;
}

void Engine::begin(Slot& slot, const Shot& shot, int key, bool keyDown) {
  wake();
  quiet = 0;
  Shot s = shot;
  // No two players land together, or strike twice alike (MusicEngine.playBar).
  slot.wait = int64_t(std::lround(rng.range(0, band->seats[voice].loose * std::max(c.looseness, 0.0f)) / tickSeconds));
  const float touch = std::min(band->touch * std::max(c.touch, 0.0f), 0.9f);
  s.vel *= rng.range(1 - touch, 1 + touch);
  if (!slot.active) active++;
  slot.active = true;
  slot.held = keyDown;
  slot.pedalled = false;
  slot.key = key;
  slot.on = now;
  slot.off = now;
  slot.v->begin(s, rng, sr);
}

void Engine::letGo(Slot& slot) {
  slot.held = false;
  slot.pedalled = false;
  slot.off = now;
  slot.v->release(heldSeconds(slot));
}

void Engine::noteOn(int key, int velocity, bool chord) {
  if (!band || voice != wanted || fadingOut) return; // Mid-change: a few milliseconds.
  const VoiceInfo& info = band->info[voice];

  // The sound package's MIDI export writes a note's level as velocity = 127 * sqrt(level); this reads it back.
  const float v = float(std::min(std::max(velocity, 1), 127)) / 127.0f;
  const float level = v * v;
  const float gain = std::max(c.partGain, 0.01f);
  float dyn = c.velocityIsLevel ? level / gain : level;
  dyn = std::min(std::max(dyn, 0.05f), 1.0f);
  // Velocity has 127 steps: an accent written at a part's gain can come back a hair under 1.
  if (dyn >= 0.96f) dyn = 1;

  Shot s;
  s.f = hz(float(key + c.transpose));
  s.dyn = dyn;
  s.vel = dyn * gain;
  s.attackScale = std::min(std::max(c.attack, 0.05f), 1.0f);
  s.length = std::max(c.length, 0.05f);

  // Slurred (the director's `slurredFrom`): it starts as the one note before it ends, on another
  // pitch, unaccented, and neither is part of a chord.
  Slot* before = nullptr;
  int ending = 0;
  for (int i = 0; i < kPoly; i++) {
    Slot& o = slots[i];
    if (!o.active) continue;
    if (o.held && o.key == key) {
      // The same key struck again: the old note ends.
      letGo(o);
      ending += 2;
      continue;
    }
    if (o.held || double(now - o.off) * tickSeconds <= kJoined) {
      ending++;
      before = &o;
    }
  }
  if (c.slur && info.slurs && !chord && dyn < 1 && ending == 1 && before->key != key && double(now - before->on) * tickSeconds > kRolled) {
    s.slurred = true;
    s.slur = float(before->key - key);
  }
  begin(*take(), s, key, info.held);
}

void Engine::noteOff(int key) {
  for (int i = 0; i < kPoly; i++) {
    Slot& o = slots[i];
    if (!o.active || !o.held || o.key != key || o.pedalled) continue;
    if (pedal) o.pedalled = true;
    else letGo(o);
  }
}

void Engine::sustain(bool down) {
  pedal = down;
  if (down) return;
  for (int i = 0; i < kPoly; i++)
    if (slots[i].active && slots[i].pedalled) letGo(slots[i]);
}

void Engine::allNotesOff() {
  pedal = false;
  for (int i = 0; i < kPoly; i++)
    if (slots[i].active && slots[i].held) letGo(slots[i]);
}

void Engine::play(const Shot& shot) {
  if (!band) return;
  if (voice != wanted) seatVoice(wanted);
  begin(*take(), shot, 0, false);
}

void Engine::tickOnce() {
  if (!band) {
    std::fill(outL, outL + kTick, 0.0f);
    std::fill(outR, outR + kTick, 0.0f);
    return;
  }
  // A change of voice: fade the channel out, seat the new voice, fade back in.
  if (voice != wanted) fadingOut = true;
  const float fadeStep = float(tickSeconds / kSwitch);
  const float fadeFrom = fade;
  if (fadingOut) {
    fade = std::max(0.0f, fade - fadeStep);
    if (fade <= 0) {
      seatVoice(wanted);
      fadingOut = false;
    }
  } else if (fade < 1) {
    fade = std::min(1.0f, fade + fadeStep);
  }

  if (resting) {
    std::fill(outL, outL + kTick, 0.0f);
    std::fill(outR, outR + kTick, 0.0f);
    now++;
    return;
  }

  // The notes, into the channel.
  float l[kTick] = {}, r[kTick] = {};
  for (int i = 0; i < kPoly; i++) {
    Slot& o = slots[i];
    if (!o.active) continue;
    if (o.wait > 0) {
      o.wait--;
      continue;
    }
    if (!o.v->render(l, r)) {
      o.active = false;
      active--;
    }
  }
  // The channel: its level, its insert (lean, then the fixed filters, the ensemble, the echo), its seat.
  const Seat& s = band->seats[voice];
  // An echo the game times by its piece's beat follows the host's tempo.
  const float echoSeconds = std::min(s.echoBeats > 0 && c.tempo > 0 ? s.echoBeats * 60 / c.tempo : s.echoTime, Echo::kLongest);
  // Resting once nothing has sounded for longer than the hall rings and the echo takes to fall 80 dB.
  const double echoes = s.echoMix > 0 ? echoSeconds * (s.echoFeedback > 0 ? 1 + std::log(1e-4) / std::log(double(std::min(s.echoFeedback, 0.95f))) : 1) : 0;
  if (active > 0) quiet = 0;
  else if (double(++quiet) * tickSeconds > rings + echoes + 1.0) resting = true;

  const float fadeSlope = (fade - fadeFrom) * (1.0f / float(kTick));
  for (int i = 0; i < kTick; i++) {
    const float g = s.level * (fadeFrom + fadeSlope * float(i + 1));
    l[i] *= g;
    r[i] *= g;
  }
  if (s.lean >= 0) {
    for (int i = 0; i < kTick; i++) {
      const float a = l[i], b = r[i];
      l[i] = a + s.lean * b;
      r[i] = b + s.lean * a;
    }
  }
  for (int b = 0; b < s.bands; b++) {
    for (int i = 0; i < kTick; i++) {
      l[i] = eq[b].run(eqState[b][0], l[i]);
      r[i] = eq[b].run(eqState[b][1], r[i]);
    }
  }
  if (s.ensemble > 0) ensemble->process(l, r, sr, tickSeconds);
  if (s.echoMix > 0) echo->process(l, r, echoSeconds * sr, s.echoFeedback, s.echoMix);

  // Values a control moves are eased, so nothing jumps.
  const float ease = float(1 - std::exp(-tickSeconds / 0.02));
  const float wantPan = s.pan * std::min(std::max(c.stage, 0.0f), 1.0f);
  const float wantWet = std::max(c.hall, 0.0f);
  const float wantTotal = band->level * std::max(c.level, 0.0f) * fromDb(c.outputDb);
  const float wantDuck = 1 - std::min(std::max(c.duck, 0.0f), 1.0f);
  const float totalFrom = total * duckGain;
  if (!settled) {
    pan = wantPan, wet = wantWet, total = wantTotal, duckGain = wantDuck;
    lowCutMix = c.lowCut ? 1.0f : 0.0f;
    glueMix = c.glue ? 1.0f : 0.0f;
    settled = true;
  } else {
    pan += (wantPan - pan) * ease;
    wet += (wantWet - wet) * ease;
    total += (wantTotal - total) * ease;
    lowCutMix += ((c.lowCut ? 1.0f : 0.0f) - lowCutMix) * ease;
    glueMix += ((c.glue ? 1.0f : 0.0f) - glueMix) * ease;
    // The duck dips fast and comes back slowly (MusicEngine.duck).
    const float tau = wantDuck < duckGain ? band->duckAttack : band->duckRelease;
    duckGain += (wantDuck - duckGain) * float(1 - std::exp(-tickSeconds / tau));
  }
  Pan seatPan;
  seatPan.set(pan);
  for (int i = 0; i < kTick; i++) seatPan.stereo(l[i], r[i]);

  // The hall: the voice's send, the hall's return.
  if (band->hall) {
    float sendL[kTick], sendR[kTick], hallL[kTick], hallR[kTick];
    for (int i = 0; i < kTick; i++) {
      sendL[i] = l[i] * s.wet;
      sendR[i] = r[i] * s.wet;
    }
    hall.process(sendL, sendR, hallL, hallR);
    const float back = band->hallWet * wet;
    for (int i = 0; i < kTick; i++) {
      l[i] += hallL[i] * back;
      r[i] += hallR[i] * back;
    }
  }

  // The low cut: two stages, 24 dB an octave.
  if (band->lowCut > 0) {
    for (int i = 0; i < kTick; i++) {
      const float cutL = lowCut.run(lowCutState[1][0], lowCut.run(lowCutState[0][0], l[i]));
      const float cutR = lowCut.run(lowCutState[1][1], lowCut.run(lowCutState[0][1], r[i]));
      l[i] += lowCutMix * (cutL - l[i]);
      r[i] += lowCutMix * (cutR - r[i]);
    }
  }

  if (band->glue) glue.process(l, r, kTick, glueMix);

  // The bus's level, the duck, the trim.
  const float totalTo = total * duckGain;
  const float slope = (totalTo - totalFrom) * (1.0f / kTick);
  for (int i = 0; i < kTick; i++) {
    const float g = totalFrom + slope * float(i + 1);
    outL[i] = l[i] * g;
    outR[i] = r[i] * g;
  }
  if (!held[0].empty()) {
    for (int i = 0; i < kTick; i++) {
      std::swap(outL[i], held[0][heldAt]);
      std::swap(outR[i], held[1][heldAt]);
      heldAt = heldAt + 1 < held[0].size() ? heldAt + 1 : 0;
    }
  }
  now++;
}

void Engine::render(float* left, float* right, int n, bool add) {
  for (int i = 0; i < n; i++) {
    if (outAt == kTick) {
      tickOnce();
      outAt = 0;
    }
    left[i] = (add ? left[i] : 0.0f) + outL[outAt];
    right[i] = (add ? right[i] : 0.0f) + outR[outAt];
    outAt++;
  }
}

} // namespace snd
