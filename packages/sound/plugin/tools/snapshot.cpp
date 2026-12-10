// Draws the control window to a PNG without opening it, at twice its size:
//
//   build/bandstand-snapshot out.png [voice index]
//
// For looking at a change to the window (and for anyone who can't see the screen: Claude).

#include "../src/plugin/Editor.h"

int main(int argc, char** argv) {
  if (argc < 2) {
    std::printf("usage: bandstand-snapshot out.png [voice index]\n");
    return 1;
  }
  const juce::ScopedJuceInitialiser_GUI gui;
  BandstandProcessor processor;
  if (argc > 2) {
    if (auto* voice = processor.params.getParameter(ids::voice)) voice->setValueNotifyingHost(voice->convertTo0to1(float(std::atoi(argv[2]))));
  }
  for (int i = 3; i + 1 < argc; i += 2) {
    if (auto* p = processor.params.getParameter(argv[i])) p->setValueNotifyingHost(p->convertTo0to1(float(std::atof(argv[i + 1]))));
  }
  const std::unique_ptr<juce::AudioProcessorEditor> editor(processor.createEditor());
  // Parameter changes reach the window on the message thread.
  juce::MessageManager::getInstance()->runDispatchLoopUntil(200);
  const juce::Image image = editor->createComponentSnapshot(editor->getLocalBounds(), true, 2.0f);
  const juce::File out = juce::File::getCurrentWorkingDirectory().getChildFile(argv[1]);
  out.deleteFile();
  juce::FileOutputStream stream(out);
  if (!stream.openedOk() || !juce::PNGImageFormat().writeImageToStream(image, stream)) {
    std::printf("could not write %s\n", out.getFullPathName().toRawUTF8());
    return 1;
  }
  std::printf("%s\n", out.getFullPathName().toRawUTF8());
  return 0;
}
