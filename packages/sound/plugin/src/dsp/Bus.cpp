#include "Bus.h"

namespace snd {

void bandedTail(std::vector<float>& d, float sampleRate, const BandedTail& o, Rng& rng) {
  const double kLow = 1 - std::exp(-2 * kPi * o.lowBelow / sampleRate);
  const double kMid = 1 - std::exp(-2 * kPi * o.highAbove / sampleRate);
  const auto fall = [](double t, double t60) { return std::exp(-6.9 * t / t60); };
  double low = 0, mid = 0;
  for (size_t i = size_t(o.pre); i < d.size(); i++) {
    const double t = double(i - size_t(o.pre)) / sampleRate;
    const double x = rng.next() * 2 - 1;
    low += kLow * (x - low);
    mid += kMid * (x - mid);
    d[i] = float(o.level * std::min(1.0, t / o.fadeIn) * (low * o.lowGain * fall(t, o.lowT60) + (mid - low) * o.midGain * fall(t, o.midT60) + (x - mid) * o.highGain * fall(t, o.highT60)));
  }
}

// ---------------------------------------------------------------------------------------------
// The convolver
// ---------------------------------------------------------------------------------------------

void Convolver::prepare(const HallImpulse& impulse, float sampleRate) {
  const int len = int(impulse.left.size());
  seconds = len / double(sampleRate);

  // The node levels its impulse by its power (Chromium's Reverb::CalculateNormalizationScale).
  double power = 0;
  for (int i = 0; i < len; i++) power += double(impulse.left[size_t(i)]) * impulse.left[size_t(i)] + double(impulse.right[size_t(i)]) * impulse.right[size_t(i)];
  power = std::sqrt(power / (2.0 * len));
  if (!(power >= 0.000125)) power = 0.000125;
  const float scale = float(1 / power * std::pow(10.0, -58.0 / 20.0) * (44100.0 / sampleRate));

  // A block has to be gathered before it can be convolved: that long a wait is taken out of the
  // impulse's opening silence, so nothing arrives late. The block is the largest that fits in it.
  size = 64;
  while (size * 2 <= impulse.pre && size < 4096) size *= 2;
  const int skip = size <= impulse.pre ? size : 0;
  bins = size + 1;
  parts = (len - skip + size - 1) / size;
  work.assign(size_t(size) * 2, {});
  accR.assign(size_t(bins), 0.0f);
  accI.assign(size_t(bins), 0.0f);
  for (int ch = 0; ch < 2; ch++) {
    const std::vector<float>& src = ch == 0 ? impulse.left : impulse.right;
    hr[ch].assign(size_t(parts) * bins, 0.0f);
    hi[ch].assign(size_t(parts) * bins, 0.0f);
    for (int p = 0; p < parts; p++) {
      std::fill(work.begin(), work.end(), std::complex<float>(0, 0));
      for (int i = 0; i < size; i++) {
        const int at2 = skip + p * size + i;
        if (at2 < len) work[size_t(i)] = std::complex<float>(src[size_t(at2)] * scale, 0);
      }
      fft(work.data(), size * 2, false);
      for (int b = 0; b < bins; b++) {
        hr[ch][size_t(p) * bins + b] = work[size_t(b)].real();
        hi[ch][size_t(p) * bins + b] = work[size_t(b)].imag();
      }
    }
    xr[ch].assign(size_t(parts) * bins, 0.0f);
    xi[ch].assign(size_t(parts) * bins, 0.0f);
    in[ch].assign(size_t(size), 0.0f);
    last[ch].assign(size_t(size), 0.0f);
    out[ch].assign(size_t(size), 0.0f);
  }
  reset();
}

void Convolver::reset() {
  for (int ch = 0; ch < 2; ch++) {
    std::fill(xr[ch].begin(), xr[ch].end(), 0.0f);
    std::fill(xi[ch].begin(), xi[ch].end(), 0.0f);
    std::fill(in[ch].begin(), in[ch].end(), 0.0f);
    std::fill(last[ch].begin(), last[ch].end(), 0.0f);
    std::fill(out[ch].begin(), out[ch].end(), 0.0f);
  }
  at = 0;
  head = 0;
}

void Convolver::block() {
  const int n = size * 2;
  const float norm = 1.0f / float(n);
  for (int ch = 0; ch < 2; ch++) {
    // The last block and this one, transformed together (overlap-save).
    for (int i = 0; i < size; i++) {
      work[size_t(i)] = std::complex<float>(last[ch][size_t(i)], 0);
      work[size_t(size + i)] = std::complex<float>(in[ch][size_t(i)], 0);
    }
    last[ch] = in[ch];
    fft(work.data(), n, false);
    float* xrNow = xr[ch].data() + size_t(head) * bins;
    float* xiNow = xi[ch].data() + size_t(head) * bins;
    for (int b = 0; b < bins; b++) {
      xrNow[b] = work[size_t(b)].real();
      xiNow[b] = work[size_t(b)].imag();
    }
    std::fill(accR.begin(), accR.end(), 0.0f);
    std::fill(accI.begin(), accI.end(), 0.0f);
    float* ar = accR.data();
    float* ai = accI.data();
    for (int p = 0; p < parts; p++) {
      // Part p of the impulse meets the input from p blocks ago.
      int slot = head - p;
      if (slot < 0) slot += parts;
      const float* a = xr[ch].data() + size_t(slot) * bins;
      const float* b2 = xi[ch].data() + size_t(slot) * bins;
      const float* c = hr[ch].data() + size_t(p) * bins;
      const float* d = hi[ch].data() + size_t(p) * bins;
      for (int b = 0; b < bins; b++) {
        ar[b] += a[b] * c[b] - b2[b] * d[b];
        ai[b] += a[b] * d[b] + b2[b] * c[b];
      }
    }
    for (int b = 0; b < bins; b++) work[size_t(b)] = std::complex<float>(ar[b], ai[b]);
    for (int b = 1; b < size; b++) work[size_t(n - b)] = std::conj(work[size_t(b)]);
    fft(work.data(), n, true);
    for (int i = 0; i < size; i++) out[ch][size_t(i)] = work[size_t(size + i)].real() * norm;
  }
  head = head + 1 < parts ? head + 1 : 0;
}

void Convolver::process(const float* inL, const float* inR, float* outL, float* outR) {
  for (int i = 0; i < kTick; i++) {
    // What comes out now was worked out from the block before: the wait the impulse's trim pays for.
    outL[i] = out[0][size_t(at)];
    outR[i] = out[1][size_t(at)];
    in[0][size_t(at)] = inL[i];
    in[1][size_t(at)] = inR[i];
    if (++at == size) {
      block();
      at = 0;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// The compressor
// ---------------------------------------------------------------------------------------------

namespace {
inline float toDb(float x) { return 20 * std::log10(std::max(x, 1e-30f)); }
inline float fromDb(float db) { return std::pow(10.0f, db / 20); }
constexpr float kHalfPi = float(kPi / 2);
constexpr int kDivision = 32;
} // namespace

float Compressor::kneeCurve(float x, float curve) const {
  if (x < linearThreshold) return x;
  return linearThreshold + (1 - std::exp(-curve * (x - linearThreshold))) / curve;
}

float Compressor::saturate(float x) const {
  if (x < kneeThreshold) return kneeCurve(x, k);
  return fromDb(yKneeThresholdDb + slope * (toDb(x) - kneeThresholdDb));
}

float Compressor::slopeAt(float x, float curve) const {
  if (x < linearThreshold) return 1;
  const float x2 = x * 1.001f;
  return (toDb(kneeCurve(x2, curve)) - toDb(kneeCurve(x, curve))) / (toDb(x2) - toDb(x));
}

void Compressor::prepare(float sampleRate, float thresholdDb, float kneeDb, float ratio, float attack, float release) {
  sr = sampleRate;
  linearThreshold = fromDb(thresholdDb);
  slope = 1 / ratio;
  // The knee's curve is found by search: the one whose slope at the knee's end is the ratio's.
  {
    const float x = fromDb(thresholdDb + kneeDb);
    float minK = 0.1f, maxK = 10000, tryK = 5;
    for (int i = 0; i < 15; i++) {
      if (slopeAt(x, tryK) < slope) maxK = tryK;
      else minK = tryK;
      tryK = std::sqrt(minK * maxK);
    }
    k = tryK;
  }
  kneeThresholdDb = thresholdDb + kneeDb;
  kneeThreshold = fromDb(kneeThresholdDb);
  yKneeThresholdDb = toDb(kneeCurve(kneeThreshold, k));
  // A fixed make-up gain: what full scale loses, most of the way back.
  makeupGain = std::pow(1 / saturate(1), 0.6f);

  attackFrames = std::max(0.001f, attack) * sr;
  const float releaseFrames = sr * release;
  satReleaseFrames = 0.0025f * sr;
  // The release adapts to how hard it is compressing: a curve through four points (Chromium's fit).
  const float y1 = releaseFrames * 0.09f, y2 = releaseFrames * 0.16f, y3 = releaseFrames * 0.42f, y4 = releaseFrames * 0.98f;
  ka = 0.9999999999999998f * y1 + 1.8432219684323923e-16f * y2 - 1.9373394351676423e-16f * y3 + 8.824516011816245e-18f * y4;
  kb = -1.5788320352845888f * y1 + 2.3305837032074286f * y2 - 0.9141194204840429f * y3 + 0.1623677525612032f * y4;
  kc = 0.5334142869106424f * y1 - 1.272736789213631f * y2 + 0.9258856042207512f * y3 - 0.18656310191776226f * y4;
  kd = 0.08783463138207234f * y1 - 0.1694162967925622f * y2 + 0.08588057951595272f * y3 - 0.00429891410546283f * y4;
  ke = -0.042416883008123074f * y1 + 0.1115693827987602f * y2 - 0.09764676325265872f * y3 + 0.028494263462021576f * y4;

  preDelay = lookAhead(sr);
  int cap = 1024;
  while (cap <= preDelay) cap *= 2;
  delay[0].assign(size_t(cap), 0.0f);
  delay[1].assign(size_t(cap), 0.0f);
  write = 0;
  detectorAverage = 0;
  compressorGain = 1;
  maxAttackDiffDb = -1;
  division = 0;

  // The node dips as it first wakes (its detector starts at zero). The game's has long settled before
  // the first bar; settle this one the same way.
  std::vector<float> l(size_t(kDivision), 0.0f), r(size_t(kDivision), 0.0f);
  for (int i = 0; i < int(sr) / kDivision; i++) process(l.data(), r.data(), kDivision, 1);
}

void Compressor::envelope() {
  if (!std::isfinite(detectorAverage)) detectorAverage = 1;
  const float desiredGain = detectorAverage;
  // Pre-warped, so the sine below lands on the gain wanted.
  scaledDesiredGain = std::asin(desiredGain) / kHalfPi;
  const bool releasing = scaledDesiredGain > compressorGain;
  float diffDb = toDb(compressorGain / scaledDesiredGain);
  if (releasing) {
    maxAttackDiffDb = -1;
    if (!std::isfinite(diffDb)) diffDb = -1;
    // Harder compression lets go faster.
    float x = std::min(std::max(diffDb, -12.0f), 0.0f);
    x = 0.25f * (x + 12);
    const float x2 = x * x, x3 = x2 * x, x4 = x2 * x2;
    const float frames = ka + kb * x + kc * x2 + kd * x3 + ke * x4;
    envelopeRate = fromDb(5 / frames);
  } else {
    if (!std::isfinite(diffDb)) diffDb = 1;
    if (maxAttackDiffDb == -1 || maxAttackDiffDb < diffDb) maxAttackDiffDb = diffDb;
    const float x = 0.25f / std::max(0.5f, maxAttackDiffDb);
    envelopeRate = 1 - std::pow(x, 1 / attackFrames);
  }
}

void Compressor::process(float* left, float* right, int n, float amount) {
  const size_t mask = delay[0].size() - 1;
  for (int i = 0; i < n; i++) {
    if (division == 0) envelope();
    if (++division == kDivision) division = 0;

    const float inL = left[i], inR = right[i];
    delay[0][size_t(write)] = inL;
    delay[1][size_t(write)] = inR;
    const float absInput = std::max(std::fabs(inL), std::fabs(inR));

    // How much the curve would take off this sample, followed fast up and slowly back.
    const float shaped = saturate(absInput);
    const float attenuation = absInput <= 0.0001f ? 1 : shaped / absInput;
    const float attenuationDb = std::max(2.0f, -toDb(attenuation));
    const float satReleaseRate = fromDb(attenuationDb / satReleaseFrames) - 1;
    const float rate = attenuation > detectorAverage ? satReleaseRate : 1;
    detectorAverage += (attenuation - detectorAverage) * rate;
    detectorAverage = std::min(1.0f, detectorAverage);
    if (!std::isfinite(detectorAverage)) detectorAverage = 1;

    if (envelopeRate < 1) {
      compressorGain += (scaledDesiredGain - compressorGain) * envelopeRate;
    } else {
      compressorGain *= envelopeRate;
      compressorGain = std::min(1.0f, compressorGain);
    }
    const float reduction = std::sin(kHalfPi * compressorGain);
    const float gain = makeupGain * (1 + amount * (reduction - 1));

    const size_t read = (size_t(write) + delay[0].size() - size_t(preDelay)) & mask;
    left[i] = delay[0][read] * gain;
    right[i] = delay[1][read] * gain;
    write = int((size_t(write) + 1) & mask);
  }
}

} // namespace snd
