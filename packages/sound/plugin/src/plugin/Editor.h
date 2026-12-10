// The control window: the voices of every band to pick from, what the picked one is and how it answers
// the keyboard, and a labelled control for everything a game changes while a piece plays. Every control
// carries its name, its value, and a line saying what it does; one the picked voice doesn't use says so.

#pragma once

#include "Processor.h"

class BandstandEditor final : public juce::AudioProcessorEditor, private juce::Timer {
 public:
  explicit BandstandEditor(BandstandProcessor&);
  ~BandstandEditor() override;

  void resized() override;

 private:
  class Look;
  class Cell;
  class KnobCell;
  class SwitchCell;
  class MeterCell;
  class VoiceList;
  class PartPicker;
  class Content;

  void timerCallback() override;
  /**
   * Rewrites what depends on the voice: its description, values given in its own units, which controls it
   * uses. `index` is the voice's place in the processor's list, as the Voice parameter just gave it.
   */
  void voiceChanged(int index);
  /** Opens the menu of the open band's pieces' parts; picking one sets the track up as it. */
  void pickPart();
  /** Shows the part the instance is set up as. On the timer: a part is several controls, changed one after another. */
  void refreshPart();
  void paintContent(juce::Graphics&);
  KnobCell* knob(const char* id, const juce::String& title, bool busGroup);
  SwitchCell* toggle(const char* id, const juce::String& title, bool busGroup);

  const snd::Band* band() const;
  int voice() const;

  BandstandProcessor& plugin;
  std::unique_ptr<Look> look;
  std::unique_ptr<Content> content;
  std::unique_ptr<VoiceList> voices;
  std::unique_ptr<juce::Viewport> voicesView;
  std::unique_ptr<PartPicker> part;
  std::unique_ptr<juce::ParameterAttachment> voiceParam;
  /**
   * The voice the window shows: the last the Voice parameter told it of. Never `plugin.chosen()`: a
   * parameter tells its newest listener first, so word of a click reaches the window before the
   * processor's own copy of the value has changed, and the window drew the voice picked before.
   */
  int picked = -1;
  juce::OwnedArray<Cell> cells;
  MeterCell* meter = nullptr;
  std::unique_ptr<juce::MidiKeyboardComponent> keys;
  /** The picked voice's description, as the panel prints it. */
  juce::String headId, headTitle, about, dynamics, keysLine, seatLine;

  JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(BandstandEditor)
};
