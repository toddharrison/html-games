// Plays every voice through the plugin's processor as a host would (MIDI in blocks of 256 samples) and
// reports what came out and what it cost, then checks that a saved session comes back with its voice:
//
//   build/cmake/bandstand-selftest_artefacts/Release/bandstand-selftest [--plugin <Bandstand.vst3>]
//
// Exits 1 if a voice is silent, clips, puts out a value that isn't a number, or rings on for ever.
//
// `--plugin` then opens the built VST3 itself, the way a DAW does, and checks that every voice of every
// band is in it and sounds. This program has the bands linked into it; the plugin is linked separately,
// and was once built with none (the build's `with_bands`). Only opening the real thing shows that.

#include <chrono>

#include "../src/plugin/Processor.h"

namespace {
void setParam(BandstandProcessor& p, const char* id, float value) {
  if (auto* param = p.params.getParameter(id)) param->setValueNotifyingHost(param->convertTo0to1(value));
}
} // namespace

/** Opens a built VST3 as a host does. False if a voice this program has is missing from it, or silent. */
bool checkPlugin(const juce::String& path, const BandstandProcessor& mine) {
  constexpr double rate = 48000;
  constexpr int block = 256;
  juce::VST3PluginFormat format;
  juce::OwnedArray<juce::PluginDescription> found;
  format.findAllTypesForFile(found, path);
  if (found.isEmpty()) {
    std::printf("%s: no plugin found in it\n", path.toRawUTF8());
    return false;
  }
  juce::String error;
  const auto plugin = format.createInstanceFromDescription(*found[0], rate, block, error);
  if (!plugin) {
    std::printf("%s: could not be opened: %s\n", path.toRawUTF8(), error.toRawUTF8());
    return false;
  }
  juce::AudioProcessorParameter* voice = nullptr;
  for (auto* p : plugin->getParameters())
    if (p->getName(64) == "Voice") voice = p;
  const int wanted = int(mine.entries().size());
  if (!voice || voice->getNumSteps() != wanted) {
    std::printf("%s: it has %d voices, not the %d of the bands in games/*/band\n", path.toRawUTF8(), voice ? voice->getNumSteps() : 0, wanted);
    return false;
  }
  plugin->setPlayConfigDetails(0, 2, rate, block);
  plugin->prepareToPlay(rate, block);
  int silent = 0;
  for (int i = 0; i < wanted; i++) {
    voice->setValue(wanted > 1 ? float(i) / float(wanted - 1) : 0.0f);
    juce::AudioBuffer<float> buffer(2, block);
    float loudest = 0;
    // Two seconds: a note struck in the first block, in the middle of the keyboard.
    for (int b = 0; b < int(rate * 2 / block); b++) {
      juce::MidiBuffer midi;
      if (b == 1) midi.addEvent(juce::MidiMessage::noteOn(1, 60, juce::uint8(106)), 0);
      buffer.clear();
      plugin->processBlock(buffer, midi);
      loudest = juce::jmax(loudest, buffer.getMagnitude(0, block));
    }
    const juce::String name = voice->getText(voice->getValue(), 64);
    if (!(loudest > 1e-4f) || !std::isfinite(loudest)) {
      std::printf("  %s: SILENT\n", name.toRawUTF8());
      silent++;
    }
    // Let it ring out before the next voice.
    for (int b = 0; b < int(rate * 9 / block); b++) {
      juce::MidiBuffer midi;
      if (b == 0) midi.addEvent(juce::MidiMessage::allNotesOff(1), 0);
      buffer.clear();
      plugin->processBlock(buffer, midi);
    }
  }
  plugin->releaseResources();
  std::printf("%s: %d voices, as the bands have%s\n", path.toRawUTF8(), wanted, silent ? juce::String(", " + juce::String(silent) + " SILENT").toRawUTF8() : ", and each one sounds");
  return silent == 0;
}

int main(int argc, char** argv) {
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
  // Every part of every band's pieces sets the instance up as itself, and a saved session keeps it.
  for (size_t b = 0; b < snd::bands().size(); b++) {
    const snd::Band& band = *snd::bands()[b];
    if (!band.partCount) continue;
    int wrong = 0;
    for (int i = 0; i < band.partCount; i++) {
      const snd::Part& wanted = band.parts[i];
      setParam(p, ids::transpose, 7);
      setParam(p, ids::velocityIsLevel, 1);
      p.applyPart(int(b), i);
      const snd::Part* got = p.part();
      const auto entry = p.chosen() >= 0 ? p.entries()[size_t(p.chosen())] : BandstandProcessor::Entry{-1, 0};
      const bool ok = got == &wanted && entry.band == int(b) && juce::String(band.info[entry.voice].id) == wanted.voice &&
                      std::abs(p.params.getRawParameterValue(ids::partGain)->load() - wanted.gain) < 0.006f && p.params.getRawParameterValue(ids::transpose)->load() == 0 &&
                      p.params.getRawParameterValue(ids::velocityIsLevel)->load() < 0.5f;
      if (!ok) {
        std::printf("  %s/%s/%s: NOT SET UP\n", band.id, wanted.piece, wanted.name);
        wrong++;
      }
    }
    // The last of them, through a save: still that part; and not once its gain is moved.
    juce::MemoryBlock saved;
    p.getStateInformation(saved);
    p.applyPart(int(b), 0);
    p.setStateInformation(saved.getData(), int(saved.getSize()));
    const bool kept = p.part() == &band.parts[band.partCount - 1];
    setParam(p, ids::partGain, band.parts[band.partCount - 1].gain > 0.5f ? 0.1f : 0.9f);
    const bool let = p.part() == nullptr;
    std::printf("%s: %d parts, each sets a track up as itself: %s; a saved session keeps its part: %s; a changed gain lets go of it: %s\n", band.id, band.partCount, wrong ? "NO" : "yes",
                kept ? "yes" : "NO", let ? "yes" : "NO");
    failures += wrong + (kept ? 0 : 1) + (let ? 0 : 1);
  }
  for (int i = 1; i + 1 < argc; i++)
    if (juce::String(argv[i]) == "--plugin" && !checkPlugin(juce::File::getCurrentWorkingDirectory().getChildFile(argv[i + 1]).getFullPathName(), p)) failures++;
  std::printf(failures ? "%d FAILED\n" : "all passed\n", failures);
  return failures ? 1 : 0;
}
