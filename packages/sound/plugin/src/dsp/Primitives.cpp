#include "Primitives.h"

namespace snd {

void fft(std::complex<float>* a, int n, bool inverse) {
  for (int i = 1, j = 0; i < n; i++) {
    int bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) std::swap(a[i], a[j]);
  }
  for (int len = 2; len <= n; len <<= 1) {
    const double angle = 2 * kPi / len * (inverse ? 1 : -1);
    const std::complex<float> step(float(std::cos(angle)), float(std::sin(angle)));
    for (int i = 0; i < n; i += len) {
      std::complex<float> w(1, 0);
      for (int k = 0; k < len / 2; k++) {
        const std::complex<float> u = a[i + k];
        const std::complex<float> v = a[i + k + len / 2] * w;
        a[i + k] = u + v;
        a[i + k + len / 2] = u - v;
        w *= step;
      }
    }
  }
}

void WaveTable::build(const std::vector<float>& cosAmp, const std::vector<float>& sinAmp) {
  const int half = kSize / 2;
  const int components = std::min(int(sinAmp.size()), half);
  data.assign(size_t(kRanges) * (kSize + 1), 0.0f);
  std::vector<std::complex<float>> bins(kSize);
  float scale = 1;
  for (int range = 0; range < kRanges; range++) {
    // Each range up, a third of an octave of partials is culled from the top, so none can fold over.
    const int partials = int(std::pow(2.0, -range / 3.0) * half);
    const int top = std::min(components, partials + 1);
    std::fill(bins.begin(), bins.end(), std::complex<float>(0, 0));
    for (int k = 1; k < top; k++) {
      // x[i] = sum of cos·cos(k) + sin·sin(k): half of each in bin k, its conjugate in bin N-k.
      bins[size_t(k)] = std::complex<float>(cosAmp[size_t(k)] * 0.5f, -sinAmp[size_t(k)] * 0.5f);
      bins[size_t(kSize - k)] = std::conj(bins[size_t(k)]);
    }
    fft(bins.data(), kSize, true);
    float* out = data.data() + size_t(range) * (kSize + 1);
    if (range == 0) {
      float peak = 0;
      for (int i = 0; i < kSize; i++) peak = std::max(peak, std::fabs(bins[size_t(i)].real()));
      if (peak > 0) scale = 1 / peak;
    }
    for (int i = 0; i < kSize; i++) out[i] = bins[size_t(i)].real() * scale;
    out[kSize] = out[0];
  }
}

Waves::Waves() {
  const int half = WaveTable::kSize / 2;
  std::vector<float> zero(size_t(half), 0.0f), b(size_t(half), 0.0f);
  // The standard waveforms' Fourier series, as OscillatorNode builds them.
  for (int n = 1; n < half; n++) b[size_t(n)] = float(2 / (n * kPi)) * (n & 1 ? 1.0f : -1.0f);
  saw.build(zero, b);
  for (int n = 1; n < half; n++) b[size_t(n)] = n & 1 ? float(4 / (n * kPi)) : 0.0f;
  square.build(zero, b);
  for (int n = 1; n < half; n++) {
    const double pf = 2 / (n * kPi);
    b[size_t(n)] = n & 1 ? float(2 * pf * pf) * ((((n - 1) >> 1) & 1) ? -1.0f : 1.0f) : 0.0f;
  }
  triangle.build(zero, b);
  for (int i = 0; i <= WaveTable::kSize; i++) sine[i] = float(std::sin(2 * kPi * i / WaveTable::kSize));
}

const Waves& waves() {
  static const Waves w;
  return w;
}

float Param::at(double t) const {
  // What is in force as the events are walked: a held value, or an approach to a target.
  float cur = base;
  double from = -1e30;
  bool easing = false;
  float goal = 0, tau = 1;
  const auto now = [&](double when) { return easing ? goal + (cur - goal) * float(std::exp(-(when - from) / tau)) : cur; };
  for (int i = 0; i < n; i++) {
    const Event& e = ev[i];
    switch (e.kind) {
      case Kind::Set:
        if (t < e.t) return now(t);
        cur = e.v;
        from = e.t;
        easing = false;
        break;
      case Kind::Lin:
      case Kind::Exp: {
        const float v0 = now(from);
        if (t < e.t) {
          if (t <= from) return v0;
          const float k = float((t - from) / (e.t - from));
          if (e.kind == Kind::Lin) return v0 + (e.v - v0) * k;
          // An exponential ramp can't leave zero or cross it: it holds, then jumps.
          if (v0 * e.v <= 0) return v0;
          return v0 * std::pow(e.v / v0, k);
        }
        cur = e.v;
        from = e.t;
        easing = false;
        break;
      }
      case Kind::Target:
        if (t < e.t) return now(t);
        cur = now(e.t);
        from = e.t;
        easing = true;
        goal = e.v;
        tau = std::max(e.tau, 1e-6f);
        break;
    }
  }
  return now(t);
}

void Biquad::set(Bq type, float f, float q, float gainDb, float sampleRate) {
  // Frequency as a fraction of Nyquist, as the node's kernel takes it.
  const double x = std::min(std::max(double(f) / (sampleRate * 0.5), 0.0), 1.0);
  const double w0 = kPi * x;
  const double cs = std::cos(w0), sn = std::sin(w0);
  double B0 = 1, B1 = 0, B2 = 0, A0 = 1, A1 = 0, A2 = 0;
  switch (type) {
    case Bq::Lowpass:
      if (x >= 1) break;
      if (x <= 0) {
        B0 = 0;
        break;
      }
      {
        const double alpha = sn / (2 * std::pow(10.0, q / 20.0));
        const double beta = (1 - cs) / 2;
        B0 = beta, B1 = 2 * beta, B2 = beta, A0 = 1 + alpha, A1 = -2 * cs, A2 = 1 - alpha;
      }
      break;
    case Bq::Highpass:
      if (x >= 1) {
        B0 = 0;
        break;
      }
      if (x <= 0) break;
      {
        const double alpha = sn / (2 * std::pow(10.0, q / 20.0));
        const double beta = (1 + cs) / 2;
        B0 = beta, B1 = -2 * beta, B2 = beta, A0 = 1 + alpha, A1 = -2 * cs, A2 = 1 - alpha;
      }
      break;
    case Bq::Bandpass:
      if (x <= 0 || x >= 1) {
        B0 = 0;
        break;
      }
      if (q <= 0) break;
      {
        const double alpha = sn / (2 * q);
        B0 = alpha, B1 = 0, B2 = -alpha, A0 = 1 + alpha, A1 = -2 * cs, A2 = 1 - alpha;
      }
      break;
    case Bq::Peaking:
      if (x <= 0 || x >= 1) break;
      {
        const double A = std::pow(10.0, gainDb / 40.0);
        if (q <= 0) {
          B0 = A * A;
          break;
        }
        const double alpha = sn / (2 * q);
        B0 = 1 + alpha * A, B1 = -2 * cs, B2 = 1 - alpha * A, A0 = 1 + alpha / A, A1 = -2 * cs, A2 = 1 - alpha / A;
      }
      break;
    case Bq::Highshelf: {
      const double A = std::pow(10.0, gainDb / 40.0);
      if (x >= 1) break;
      if (x <= 0) {
        B0 = A * A;
        break;
      }
      const double alpha = 0.5 * sn * std::sqrt(2.0);
      const double k2 = 2 * std::sqrt(A) * alpha;
      const double ap = A + 1, am = A - 1;
      B0 = A * (ap + am * cs + k2), B1 = -2 * A * (am + ap * cs), B2 = A * (ap + am * cs - k2);
      A0 = ap - am * cs + k2, A1 = 2 * (am - ap * cs), A2 = ap - am * cs - k2;
      break;
    }
  }
  b0 = float(B0 / A0), b1 = float(B1 / A0), b2 = float(B2 / A0), a1 = float(A1 / A0), a2 = float(A2 / A0);
}

} // namespace snd
