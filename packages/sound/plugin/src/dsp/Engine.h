// One voice of a band, played from a keyboard through that band's music bus: the voice's channel (its
// level, its insert, its seat on the stage, its send to the hall), then the hall, the low cut, the glue
// compressor, the bus's level, and the duck. It is the sound package's MusicEngine, for one voice at a
// time and for notes whose end isn't known when they start.
//
// Portable C++17 with no framework calls. Nothing here allocates once `prepare` has run.

#pragma once

#include <cstdint>
#include <memory>
#include <vector>

#include "Band.h"
#include "Bus.h"

namespace snd {

/**
 * Everything the control window sets. The defaults are the game's: where the game's own value differs
 * from band to band or voice to voice (a seat's raggedness, the bus's level), the control is a share of
 * it, and 1 is "as the game".
 */
struct Controls {
  int voice = 0;

  // The note: what the score decides note by note.
  /** The part's gain in the score (a layer's `gain`): a note's level is its dynamic times this. */
  float partGain = 1;
  /** True: velocities are levels as the sound package's MIDI export writes them (dynamic times gain), so the dynamic is the level over `partGain`. */
  bool velocityIsLevel = false;
  /** Joined notes slur, as the score slurs them. */
  bool slur = true;
  /** How far a note's level strays, against the band's touch (1: as the game). */
  float touch = 1;
  /** How ragged entries are, against the voice's seat (1: as the game). */
  float looseness = 1;
  /** How much of a long note's attack a voice takes, where the game shortens it for a short note (1: all of it). */
  float attack = 1;
  /** Seconds a note is taken to last, for a voice the game shapes by the note's length. */
  float length = 1.25f;
  /** Semitones added to every key. */
  int transpose = 0;

  // The bus: what the game changes while a piece plays, and its fixed mix.
  /** 0–1: the share of the music's level taken away (a game ducks its music under big sound effects). */
  float duck = 0;
  /** The whole bus's level, against the band's (1: as the game; a game fades it for a pause or an ending). */
  float level = 1;
  /** The hall, against the game's (1: the voice's send and the hall's return as they are). */
  float hall = 1;
  /** How far from the centre the voice sits, against its seat (1: its seat; 0: the centre). */
  float stage = 1;
  /** The bus's high-pass, if the band has one. */
  bool lowCut = true;
  /** The bus's compressor, if the band has one. Off, its fixed make-up gain stays, so the level doesn't jump. */
  bool glue = true;
  /** A trim after everything (dB): a game's music sits low, under its sound effects. */
  float outputDb = 0;
  /** The host's tempo (beats a minute), for an echo a game times by its piece's beat; 0 if it has none. */
  float tempo = 0;
};

class Engine {
 public:
  Engine();
  ~Engine();

  /**
   * Builds everything for a band at a sample rate. Not for the audio thread. `hallSeed` 0: the band's
   * own roll. `align`: samples to hold the output back by if the band has no compressor of its own, so
   * that every band in a plugin comes out as late as the one that looks ahead.
   */
  void prepare(const Band& band, double sampleRate, uint32_t hallSeed = 0, int align = 0);
  /** Rolls the notes' own variety (detune, raggedness, touch) from `seed` on. */
  void seed(uint32_t seed) { rng = Rng(seed); }
  void set(const Controls& controls);

  /** `chord`: another note starts with this one, so neither slurs. */
  void noteOn(int key, int velocity, bool chord = false);
  void noteOff(int key);
  void sustain(bool down);
  /** Lets go of every key. */
  void allNotesOff();

  /**
   * A note whose length is known as it starts, as a game's scores know it (`shot.dur` in seconds): it
   * plays exactly as the game schedules it. For the render tool.
   */
  void play(const Shot& shot);

  /** Overwrites `n` samples of each buffer; `add`: adds to them instead. */
  void render(float* left, float* right, int n, bool add = false);

  /** Samples everything is delayed (the compressor's look-ahead). */
  int latency() const { return band && band->glue ? glue.latency() : int(held[0].size()); }
  /** True when nothing has sounded for longer than anything rings: rendering it gives silence, for nothing. */
  bool idle() const { return resting && fade >= 1 && voice == wanted; }

 private:
  struct Slot;
  struct Ensemble;
  struct Echo;

  void tickOnce();
  Slot* take();
  void begin(Slot& slot, const Shot& shot, int key, bool keyDown);
  void letGo(Slot& slot);
  void seatVoice(int voice);
  void wake();
  float heldSeconds(const Slot& slot) const;

  const Band* band = nullptr;
  float sr = 44100;
  double tickSeconds = 0;
  int64_t now = 0;
  Controls c;
  Rng rng{0x1f2e3d4c};

  // The voices: a pool of each kind, and the notes of the one seated.
  static constexpr int kPoly = 32;
  std::vector<std::vector<std::unique_ptr<Voice>>> pool;
  std::unique_ptr<Slot[]> slots;
  int voice = -1, wanted = 0, active = 0;
  bool pedal = false;
  /** 1 while playing; runs to 0 and back to change voice without a click. */
  float fade = 1;
  bool fadingOut = false;

  // The channel.
  Biquad eq[5];
  BqState eqState[5][2];
  std::unique_ptr<Ensemble> ensemble;
  std::unique_ptr<Echo> echo;
  float pan = 0, wet = 0, total = 0, duckGain = 1, lowCutMix = 1, glueMix = 1;
  bool settled = false;

  // The bus.
  Convolver hall;
  double rings = 0;
  Biquad lowCut;
  BqState lowCutState[2][2];
  Compressor glue;
  /** The output held back (`align`), when there is no compressor doing it. */
  std::vector<float> held[2];
  size_t heldAt = 0;

  // Resting when nothing has sounded for longer than the hall rings.
  int64_t quiet = 0;
  bool resting = true;

  float outL[kTick] = {}, outR[kTick] = {};
  int outAt = kTick;
};

} // namespace snd
