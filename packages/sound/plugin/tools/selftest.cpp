// Plays every voice through the plugin's processor as a host would (MIDI in blocks of 256 samples) and
// reports what came out and what it cost, then checks that a saved session comes back with its voice:
//
//   build/cmake/bandstand-selftest_artefacts/Release/bandstand-selftest
//
// Exits 1 if a voice is silent, clips, puts out a value that isn't a number, or rings on for ever.

#include <chrono>

#include "../src/plugin/Processor.h"

namespace {
void setParam(BandstandProcessor& p, const char* id, float value) {
  if (auto* param = p.params.getParameter(id)) param->setValueNotifyingHost(param->convertTo0to1(value));
}
} // namespace

int main() {
  const juce::ScopedJuceInitialiser_GUI gui;
  constexpr double rate = 48000;
  constexpr int block = 256;
  BandstandProcessor p;
  p.setPlayConfigDetails(0, 2, rate, block);
  p.prepareToPlay(rate, block);

  int failures = 0;
  std::printf("%-34s %8s %8s %10s %8s\n", "voice (a four-note chord, 1 s)", "rms dB", "peak dB", "silent at", "cpu");
  for (size_t i = 0; i < p.entries().size(); i++) {
    const auto entry = p.entries()[i];
    const snd::Band& band = *snd::bands()[size_t(entry.band)];
    const snd::VoiceInfo& info = band.info[entry.voice];
    setParam(p, ids::voice, float(i));

    // A chord in the middle of the voice's range, held a second; then until it has rung out.
    const int root = juce::jlimit(info.low, juce::jmax(info.low, info.high - 12), (info.low + info.high) / 2 - 6);
    const int keys[4] = {root, root + 4, root + 7, root + 12};
    juce::AudioBuffer<float> buffer(2, block);
    double sum = 0, loudest = 0;
    int64_t frames = 0, lastSound = 0;
    bool bad = false;
    const auto started = std::chrono::steady_clock::now();
    const int blocks = int(rate * 14 / block), offAt = int(rate / block);
    for (int b = 0; b < blocks; b++) {
      juce::MidiBuffer midi;
      if (b == 0)
        for (int key : keys) midi.addEvent(juce::MidiMessage::noteOn(1, key, juce::uint8(106)), 7);
      if (b == offAt)
        for (int key : keys) midi.addEvent(juce::MidiMessage::noteOff(1, key), 3);
      buffer.clear();
      p.processBlock(buffer, midi);
      for (int ch = 0; ch < 2; ch++) {
        for (int s = 0; s < block; s++) {
          const double v = buffer.getSample(ch, s);
          if (!std::isfinite(v)) bad = true;
          sum += v * v;
          loudest = std::max(loudest, std::abs(v));
          if (std::abs(v) > 1e-5) lastSound = frames + s;
        }
      }
      frames += block;
    }
    const double seconds = std::chrono::duration<double>(std::chrono::steady_clock::now() - started).count();
    const double sounding = double(lastSound) / rate;
    const double rms = 10 * std::log10(sum / double(2 * (lastSound + 1)) + 1e-20), peak = 20 * std::log10(loudest + 1e-20);
    // The cost while it sounds, as a share of one core in real time.
    const double cpu = 100 * seconds / std::max(sounding, 0.1);
    const bool ok = !bad && loudest > 1e-3 && loudest < 1.0 && sounding < 13;
    if (!ok) failures++;
    std::printf("%-34s %8.1f %8.1f %8.1f s %7.1f%%%s\n", (juce::String(band.id) + "/" + info.id).toRawUTF8(), rms, peak, sounding, cpu, ok ? "" : "   FAILED");
  }

  // A session saved on one voice comes back on it.
  if (p.entries().size() > 5) {
    setParam(p, ids::voice, 5);
    setParam(p, ids::partGain, 0.5f);
    juce::MemoryBlock saved;
    p.getStateInformation(saved);
    setParam(p, ids::voice, 0);
    setParam(p, ids::partGain, 1);
    p.setStateInformation(saved.getData(), int(saved.getSize()));
    const bool back = p.chosen() == 5 && std::abs(p.params.getRawParameterValue(ids::partGain)->load() - 0.5f) < 1e-4f;
    std::printf("a saved session restores its voice and controls: %s\n", back ? "yes" : "NO");
    if (!back) failures++;
  }
  std::printf(failures ? "%d FAILED\n" : "all passed\n", failures);
  return failures ? 1 : 0;
}
