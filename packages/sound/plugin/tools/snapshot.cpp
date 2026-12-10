// Draws the control window to a PNG without opening it, at twice its size:
//
//   build/bandstand-snapshot out.png [voice index [parameter value | part n]...]
//
// For looking at a change to the window (and for anyone who can't see the screen: Claude).

#include <cstring>

#include "../src/plugin/Editor.h"

int main(int argc, char** argv) {
  if (argc < 2) {
    std::printf("usage: bandstand-snapshot out.png [voice index]\n");
    return 1;
  }
  const juce::ScopedJuceInitialiser_GUI gui;
  BandstandProcessor processor;
  // The window first, then the voice: a voice picked while the window is open, as a click in its list
  // picks one. (Picked before the window was made, a window that didn't follow a click still looked right.)
  const std::unique_ptr<juce::AudioProcessorEditor> editor(processor.createEditor());
  if (argc > 2) {
    if (auto* voice = processor.params.getParameter(ids::voice)) voice->setValueNotifyingHost(voice->convertTo0to1(float(std::atoi(argv[2]))));
  }
  for (int i = 3; i + 1 < argc; i += 2) {
    // `part n`: set up as the nth part of the picked voice's band, as the Part menu does.
    if (std::strcmp(argv[i], "part") == 0 && processor.chosen() >= 0) processor.applyPart(processor.entries()[size_t(processor.chosen())].band, std::atoi(argv[i + 1]));
    else if (auto* p = processor.params.getParameter(argv[i])) p->setValueNotifyingHost(p->convertTo0to1(float(std::atof(argv[i + 1]))));
  }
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
