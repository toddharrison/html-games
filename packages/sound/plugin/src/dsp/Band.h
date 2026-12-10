// A band: what a game's music is played by (`Band` in the sound package's music engine). Its voices,
// where each sits, the hall they play in, and the bus's levels.
//
// A game's instruments are code in the game (each builds a note out of Web Audio nodes), so a band here
// is a port of them by hand, kept in the game's own folder beside what it mirrors: games/<slug>/band/.
// The plugin's build compiles every band it finds there, and each adds itself with a `BandEntry`. The
// sound package names no game.

#pragma once

#include <cmath>
#include <cstdint>
#include <memory>
#include <vector>

#include "Primitives.h"

namespace snd {

/** One note, as an instrument plays it (`Shot` in the music engine). */
struct Shot {
  /** Hz. */
  float f = 440;
  /** Level: the dynamic times the part's gain. */
  float vel = 0.7f;
  /** The dynamic alone (0.4 ghost, 0.7 plain, 1 accent): shapes the tone. */
  float dyn = 0.7f;
  /** Slurred from the note before, `slur` semitones away: no new attack. */
  bool slurred = false;
  float slur = 0;
  /**
   * Seconds the note lasts, when that is known as it starts (a score knows; a keyboard doesn't).
   * Negative: unknown, and `Voice::release` says when it ends.
   */
  double dur = -1;
  /** With `dur` unknown: how much of a long note's attack a voice takes (0–1). A game shortens a short note's. */
  float attackScale = 1;
  /** With `dur` unknown: the seconds to take the note to last, for a voice shaped by its length. */
  float length = 1.25f;
};

/** A sounding note. It adds `kTick` samples a call to its channel's two sides until it has rung out. */
class Voice {
 public:
  virtual ~Voice() = default;

  void begin(const Shot& shot, Rng& rng, float sampleRate) {
    sr = sampleRate;
    tick = kTick / double(sampleRate);
    t = 0;
    start(shot, rng);
    if (shot.dur >= 0) release(shot.dur);
  }
  /** The note ends `end` seconds after it began (the key was let go). A strike ignores it. */
  virtual void release(double /*end*/) {}
  /** False once it has finished. */
  bool render(float* left, float* right) {
    const bool sounding = run(left, right);
    t += tick;
    return sounding;
  }

 protected:
  virtual void start(const Shot& shot, Rng& rng) = 0;
  virtual bool run(float* left, float* right) = 0;
  float sr = 44100;
  /** Seconds a tick lasts, and seconds since the note began. */
  double tick = 0, t = 0;
};

/** What a voice is and how it answers the keyboard: the control window's labels are written from this. */
struct VoiceInfo {
  /** The game's name for it. */
  const char* id;
  /** A plain name for the list. */
  const char* title;
  /** What it is, from the game's own notes on it. */
  const char* about;
  /** What a note's dynamic (velocity) changes. */
  const char* dynamic;
  /** False: it has one pitch whatever key is played. */
  bool pitched;
  /** True: it sounds for as long as the key is held. False: a strike that rings out by itself. */
  bool held;
  /** True: joined notes slur (no new attack, and for some a slide). */
  bool slurs;
  /** Seconds a long note takes to speak, when the game shortens that for a short note (the Attack control scales it); else 0. */
  float attack;
  /** True: the game shapes it by the note's length (a swell grows for it), so the Note length control supplies one. */
  bool usesLength;
  /** The lowest and highest notes the game's scores give it (MIDI). */
  int low, high;
};

/** One fixed filter of a channel's insert (`eq()` in the sound package). */
struct EqBand {
  Bq type;
  float f, gainDb, q;
};

/**
 * A voice's seat (`Seat` in the music engine): its level, its place on the stage, its reverb send, its
 * raggedness, and its channel's insert. The insert is `lean`, then the fixed filters, then `ensemble`,
 * then `echo`: the order every seat so far has used them in. Whatever is left off the end of a seat's
 * list isn't built.
 */
struct Seat {
  float level, pan, wet, loose;
  /** `lean(k)`: the two sides leaned toward each other; negative for none. */
  float lean;
  int bands;
  EqBand eq[5];
  /** `ensemble(mix)`: the string machine's chorus; 0 for none. */
  float ensemble;
  /**
   * `echo(time, feedback, mix)`: the part again `echoTime` seconds later at `echoMix` of its level, and
   * again at `echoFeedback` of that; a mix of 0 for none. `echoBeats`, if not 0: the game sets the time
   * from its piece's beat, so it is that many beats of the host's tempo, and `echoTime` only when the
   * host has none.
   */
  float echoTime = 0, echoBeats = 0, echoFeedback = 0, echoMix = 0;
};

struct HallImpulse;

/**
 * A part of one of the game's pieces (a layer, or one of a stinger's parts): what a track is set up as
 * to play it. A band's list of them is written from the game's scores (`bandParts` in the sound
 * package's `music/exchange.ts`), in the order the pieces' MIDI files have their tracks.
 */
struct Part {
  /** The piece's name, and the part's in it (`pulse`, `siegeTank.0`). */
  const char* piece;
  const char* name;
  /** Its voice, by `VoiceInfo::id`, and its gain in the score. */
  const char* voice;
  float gain;
  /** Seconds its commonest note lasts: the Note length for a voice the game shapes by a note's length. */
  float seconds;
  /** True for a stinger's part (a one-off phrase), false for a layer of the loop. */
  bool stinger;
};

struct Band {
  /** The game's slug, and its name. */
  const char* id;
  const char* title;
  /** A line on what kind of band it is. */
  const char* about;

  int voices;
  const VoiceInfo* info;
  const Seat* seats;
  std::unique_ptr<Voice> (*make)(int voice);

  /** The whole bus's level. */
  float level;
  /** How far a note's level strays from the one before (the music engine's `touch`, 0.06 unless a band says otherwise). */
  float touch;
  /** The room: its impulse from a roll of the dice, the roll every instance uses (so they share one room), and how much of it. Null: dry. */
  HallImpulse (*hall)(float sampleRate, uint32_t seed);
  uint32_t hallSeed;
  float hallWet;
  /** A high-pass on the whole bus (Hz, 24 dB an octave); 0 for none. */
  float lowCut;
  /** A compressor on the whole bus (`glue`): threshold and knee (dB), ratio, attack and release (s). */
  bool glue;
  float glueThreshold, glueKnee, glueRatio, glueAttack, glueRelease;
  /** How fast the music dips under a big sound and how slowly it comes back (time constants, s). */
  float duckAttack, duckRelease;

  /**
   * The game's audition of its instruments, for the render tool to play and measure against the game's
   * own render: a line of the sound package's score notation per voice (two bars), the tempo, and the
   * beats in a bar. Null if the game has none.
   */
  const char* const* audition;
  double auditionTempo;
  int auditionBeats;

  /** The parts of its pieces, for setting a track up as one; null and 0 if the game lists none. */
  const Part* parts;
  int partCount;
};

/** A band adds itself to the plugin by defining one of these at file scope. */
struct BandEntry {
  explicit BandEntry(const Band& band);
};

/** Every band compiled in, in order of `id`. */
const std::vector<const Band*>& bands();

/** MIDI note number to Hz. */
inline float hz(float pitch) { return 440.0f * std::pow(2.0f, (pitch - 69.0f) / 12.0f); }

} // namespace snd
