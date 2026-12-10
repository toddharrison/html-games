// The plugin as a DAW sees it: its parameters, its MIDI in, its two channels out. The sound is all in
// src/dsp (snd::Engine, one for each band compiled in); this only carries the host's notes and control
// values to it.

#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_utils/juce_audio_utils.h>

#include "../dsp/Engine.h"

/** What the plugin is called, wherever a host or its window shows a name. */
inline constexpr const char* kPluginName = "Bandstand";

namespace ids {
inline constexpr const char* voice = "voice";
// The note.
inline constexpr const char* partGain = "partGain";
inline constexpr const char* velocityIsLevel = "velocityIsLevel";
inline constexpr const char* slur = "slur";
inline constexpr const char* touch = "touch";
inline constexpr const char* looseness = "looseness";
inline constexpr const char* attack = "attack";
inline constexpr const char* length = "length";
inline constexpr const char* transpose = "transpose";
// The bus.
inline constexpr const char* duck = "duck";
inline constexpr const char* level = "level";
inline constexpr const char* hall = "hall";
inline constexpr const char* stage = "stage";
inline constexpr const char* lowCut = "lowCut";
inline constexpr const char* glue = "glue";
inline constexpr const char* output = "output";
} // namespace ids

class BandstandProcessor final : public juce::AudioProcessor {
 public:
  /** One line of the voice list: a band, and one of its voices. */
  struct Entry {
    int band;
    int voice;
  };

  BandstandProcessor();

  void prepareToPlay(double sampleRate, int samplesPerBlock) override;
  void releaseResources() override {}
  bool isBusesLayoutSupported(const BusesLayout& layouts) const override;
  void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
  using AudioProcessor::processBlock;

  juce::AudioProcessorEditor* createEditor() override;
  bool hasEditor() const override { return true; }

  const juce::String getName() const override { return kPluginName; }
  bool acceptsMidi() const override { return true; }
  bool producesMidi() const override { return false; }
  bool isMidiEffect() const override { return false; }
  /** Longer than anything rings: a tolling bell's hum into a hall. */
  double getTailLengthSeconds() const override { return 10.0; }

  int getNumPrograms() override { return 1; }
  int getCurrentProgram() override { return 0; }
  void setCurrentProgram(int) override {}
  const juce::String getProgramName(int) override { return {}; }
  void changeProgramName(int, const juce::String&) override {}

  void getStateInformation(juce::MemoryBlock& destData) override;
  void setStateInformation(const void* data, int sizeInBytes) override;

  /** Every voice of every band, in the order of the Voice parameter's choices. */
  const std::vector<Entry>& entries() const { return list; }
  /** The Voice parameter's choice now. */
  int chosen() const;
  /**
   * Sets this instance up to play a part of one of a band's pieces (`snd::Band::parts`): its voice, its
   * gain in the score, velocity read as the dynamic, no transposing, and for a voice the game shapes by
   * a note's length, its commonest. On the message thread.
   */
  void applyPart(int band, int part);
  /**
   * The part this instance was last set up as, for as long as the voice and the part gain are still
   * that part's; null once either has been changed, or if none was picked. Saved with the session.
   */
  const snd::Part* part() const;
  /** A band's glue compressor's fixed make-up gain (dB), for its label. */
  static float makeupDb(const snd::Band& band);

  juce::AudioProcessorValueTreeState params;
  /** The control window's keyboard plays through this. */
  juce::MidiKeyboardState keyboard;
  /** The loudest sample of each side since the window last looked (it resets them). */
  std::atomic<float> peak[2] = {};

 private:
  static constexpr int kParams = 16;
  static std::vector<Entry> allEntries();
  static juce::AudioProcessorValueTreeState::ParameterLayout layout(const std::vector<Entry>&);
  static juce::String key(const Entry&);
  snd::Controls read() const;

  const std::vector<Entry> list;
  std::vector<std::unique_ptr<snd::Engine>> engines;
  int playing = -1;
  std::atomic<float>* value[kParams] = {};

  JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(BandstandProcessor)
};
