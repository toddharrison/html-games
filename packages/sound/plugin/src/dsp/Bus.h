// What a whole band plays through (the sound package's MusicEngine): the room, and the compressor that
// holds the parts together.

#pragma once

#include "Primitives.h"

namespace snd {

/** A room's impulse response: two channels, each its own. */
struct HallImpulse {
  std::vector<float> left, right;
  /** Samples of silence before anything sounds (the pre-delay). */
  int pre = 0;
};

/** `BandedTail` in the sound package's impulse.ts. */
struct BandedTail {
  /** Samples of silence before the tail starts. */
  int pre;
  /** The whole tail's level, and the seconds it takes to build up behind the early reflections. */
  float level, fadeIn;
  /** The bands' edges (Hz): low is below the first, high is above the second. */
  float lowBelow, highAbove;
  /** Each band's level, and the seconds it takes to fall 60 dB. */
  float lowGain, lowT60, midGain, midT60, highGain, highT60;
};

/** Fills one channel of an impulse with a three-band decaying tail, one roll a sample from `pre` on (`bandedTail`). */
void bandedTail(std::vector<float>& d, float sampleRate, const BandedTail& o, Rng& rng);

/**
 * A ConvolverNode with a two-channel impulse: each side of the input through its own side of the
 * impulse, the impulse levelled by its power as the node levels it (so the hall is as loud as the
 * game's). It adds no delay: the block it needs to gather is taken out of the impulse's opening
 * silence.
 */
class Convolver {
 public:
  void prepare(const HallImpulse& impulse, float sampleRate);
  void reset();
  /** `kTick` samples in, `kTick` out. */
  void process(const float* inL, const float* inR, float* outL, float* outR);
  /** Seconds the impulse lasts. */
  double seconds = 0;

 private:
  void block();
  int size = 0, parts = 0, bins = 0, at = 0, head = 0;
  // Per side: the impulse's parts' spectra, the input's last `parts` spectra, each as real and imaginary planes.
  std::vector<float> hr[2], hi[2], xr[2], xi[2];
  std::vector<float> in[2], last[2], out[2], accR, accI;
  std::vector<std::complex<float>> work;
};

/**
 * A DynamicsCompressorNode, as Chromium implements one: a soft knee, an adaptive release, 6 ms of
 * look-ahead, and a fixed make-up gain worked out from the threshold, knee, and ratio.
 */
class Compressor {
 public:
  void prepare(float sampleRate, float thresholdDb, float kneeDb, float ratio, float attack, float release);
  /** In place. `amount` 0–1 blends the gain reduction in; the look-ahead delay and make-up gain are always there. */
  void process(float* left, float* right, int n, float amount);
  /** Samples the signal is delayed (the look-ahead). */
  int latency() const { return preDelay; }
  static int lookAhead(float sampleRate) { return int(0.006f * sampleRate); }
  /** The fixed make-up gain (a ratio). */
  float makeup() const { return makeupGain; }

 private:
  float kneeCurve(float x, float curve) const;
  float saturate(float x) const;
  float slopeAt(float x, float curve) const;
  void envelope();

  float sr = 44100;
  float linearThreshold = 1, kneeThreshold = 1, kneeThresholdDb = 0, yKneeThresholdDb = 0, slope = 1, k = 1;
  float makeupGain = 1, attackFrames = 1, satReleaseFrames = 1;
  float ka = 0, kb = 0, kc = 0, kd = 0, ke = 0;
  float detectorAverage = 0, compressorGain = 1, maxAttackDiffDb = -1;
  float envelopeRate = 0, scaledDesiredGain = 1;
  int division = 0, preDelay = 0, write = 0;
  std::vector<float> delay[2];
};

} // namespace snd
