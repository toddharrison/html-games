// Snowline's music as a band for the sound package's plugin (packages/sound/plugin): the two voices of
// src/platform/music.ts and the line's echo, ported to C++ by hand.
//
// KEEP IN STEP WITH THE GAME. When a voice, a level, or the echo changes in music.ts, make the same
// change here, then measure the two against each other (the plugin's README, "Checking a band against
// its game").
//
// What differs from the game, and why:
// - Both voices are shaped by a note's length (the line fades for 1.4 times it, the held note falls
//   away the whole of it). A keyboard doesn't know the length, so the plugin's Note length control
//   gives it, and letting go of a key changes nothing.
// - The game's levels are its layers' gains (`LINE`, `DRONE`). Here each voice takes its layer's gain
//   itself, so the plugin's Part gain at 1 is the game's own level. (It has to be in the note, not on
//   the channel: the line fades to a fixed floor, so how fast it falls depends on how loud it starts.)
// - The echo is three quarters of the piece's beat: here, of the host's tempo (0.41 s, the first
//   piece's, when the host has none).
// - Each piece is played a hair off concert pitch (`Tuned`: roots written in whole Hz; "snow" is 2
//   cents sharp). Here every note is at concert pitch.

#include "Patch.h"

namespace {

using namespace snd;

/** `LINE` and `DRONE` in music.ts: a note's level at its loudest. A plain note is 0.7, so the layers' gains are these over 0.7. */
constexpr float kLine = 0.045f / 0.7f, kDrone = 0.03f / 0.7f;

/** `line`: a soft note, a triangle wave that speaks quickly and fades for a while after its beat is over. */
class LineVoice : public Voice {
  Osc o;
  Param level;
  Line gain;
  double stop = 0;

  void start(const Shot& s, Rng&) override {
    const double dur = s.dur >= 0 ? s.dur : double(s.length);
    o.start(waves().triangle);
    o.freq(s.f, sr);
    level.reset(0);
    level.set(0, 0);
    level.lin(s.vel * kLine, 0.05);
    level.exp(0.0001f, std::max(dur * 1.4, 0.06));
    gain.begin(0);
    stop = dur * 1.5;
  }
  bool run(float* left, float* right) override {
    if (t >= stop) return false;
    float m[kTick];
    gain.to(level.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] = o.next() * gain.next();
    both(m, left, right);
    return true;
  }
};

/** `drone`: the held low note, which swells in and then falls away the whole length of the piece. */
class DroneVoice : public Voice {
  Sine o;
  Param level;
  Line gain;
  double stop = 0;

  void start(const Shot& s, Rng&) override {
    const double dur = s.dur >= 0 ? s.dur : double(s.length);
    o.start();
    o.freq(s.f, sr);
    level.reset(0);
    level.set(0, 0);
    level.lin(s.vel * kDrone, 1.5);
    level.lin(0, dur + 1.5);
    gain.begin(0);
    stop = dur + 1.6;
  }
  bool run(float* left, float* right) override {
    if (t >= stop) return false;
    float m[kTick];
    gain.to(level.at(t + tick));
    for (int i = 0; i < kTick; i++) m[i] = o.next() * gain.next();
    both(m, left, right);
    return true;
  }
};

enum { kTheLine, kTheDrone, kVoices };

std::unique_ptr<Voice> make(int voice) {
  if (voice == kTheLine) return std::make_unique<LineVoice>();
  return std::make_unique<DroneVoice>();
}

// `band()` in music.ts: level, pan, wet, loose; no lean, no filters, no ensemble; then the line's echo
// (`echo(beat * 0.75, 0.35, 0.4)`: its time for the first piece's beat of 0.55 s, and as beats).
const Seat kSeats[kVoices] = {
    /* line  */ {1, 0, 0, 0, -1, 0, {}, 0, 0.4125f, 0.75f, 0.35f, 0.4f},
    /* drone */ {1, 0, 0, 0, -1, 0, {}, 0},
};

const VoiceInfo kInfo[kVoices] = {
    {"line", "The line", "A slow line of soft notes: a triangle wave that speaks quickly and fades for a while after its beat is over, through a simple echo so it hangs in the air.",
     "Level only.", true, false, false, 0, true, 55, 74},
    {"drone", "The held note", "The low note held under the line: a sine that swells in over a second and a half and then falls away the whole length of the piece.", "Level only.", true, false, false, 0, true, 43,
     50},
};

/** The first piece, "fire", a part to a voice (one bar of thirteen beats, a beat 0.55 s), for the render tool. */
const char* const kAudition[kVoices] = {
    "G3:1 B3 D4:2 E4:1 D4 G4:3 F#4:1 D4:3 | .:13",
    "G2:13 | .:13",
};

// `band()` in music.ts: dry, every note as written (no touch), nothing on the bus.
const Band kBand = {
    "snowline",
    "Snowline",
    "A few short, quiet pieces: a slow line of soft notes over a held low note.",
    kVoices,
    kInfo,
    kSeats,
    make,
    /* level */ 1,
    /* touch */ 0,
    /* hall */ nullptr,
    0,
    0,
    /* low cut */ 0,
    /* glue */ false,
    0,
    0,
    1,
    0,
    0,
    /* duck (the music engine's own speeds) */ 0.015f,
    0.4f,
    kAudition,
    60 / 0.55,
    13,
    /* parts */ nullptr,
    0,
};

const BandEntry kEntry(kBand);

} // namespace
