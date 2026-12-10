#include "Processor.h"

#include <cstring>

#include "Editor.h"

namespace {

using Range = juce::NormalisableRange<float>;

juce::String percent(float v, int) { return juce::String(juce::roundToInt(v)) + "%"; }

/** Where a session keeps the part it was set up as. */
const juce::Identifier kPart("part");

/** A part's name in a saved session. */
juce::String partKey(const snd::Band& band, const snd::Part& part) { return juce::String(band.id) + "/" + part.piece + "/" + part.name; }

/** The order the audio thread reads them in (`read`). */
const char* const kOrder[] = {ids::voice,     ids::partGain, ids::velocityIsLevel, ids::slur, ids::touch, ids::looseness, ids::attack, ids::length,
                              ids::transpose, ids::duck,     ids::level,           ids::hall, ids::stage, ids::lowCut,    ids::glue,   ids::output};

} // namespace

std::vector<BandstandProcessor::Entry> BandstandProcessor::allEntries() {
  std::vector<Entry> out;
  const auto& all = snd::bands();
  for (int b = 0; b < int(all.size()); b++)
    for (int v = 0; v < all[size_t(b)]->voices; v++) out.push_back({b, v});
  return out;
}

/** A voice's name in a saved session: it outlives a change to the list's order (a band added, a voice added). */
juce::String BandstandProcessor::key(const Entry& e) {
  const snd::Band& band = *snd::bands()[size_t(e.band)];
  return juce::String(band.id) + "/" + band.info[e.voice].id;
}

juce::AudioProcessorValueTreeState::ParameterLayout BandstandProcessor::layout(const std::vector<Entry>& entries) {
  using Float = juce::AudioParameterFloat;
  using Bool = juce::AudioParameterBool;
  using Attr = juce::AudioParameterFloatAttributes;
  const auto id = [](const char* name) { return juce::ParameterID{name, 1}; };

  juce::StringArray voices;
  for (const Entry& e : entries) {
    const snd::Band& band = *snd::bands()[size_t(e.band)];
    voices.add(juce::String(band.title) + ": " + band.info[e.voice].id);
  }
  // A choice needs two to choose between; a build with no band at all still has to load.
  while (voices.size() < 2) voices.add("(no voice)");

  // Names a host shows in its own lists (automation lanes, a generic editor) say which group a control is in.
  auto note = std::make_unique<juce::AudioProcessorParameterGroup>("note", "The note", " | ");
  note->addChild(std::make_unique<Float>(id(ids::partGain), "Part gain", Range(0.05f, 1.0f, 0.01f), 1.0f, Attr().withStringFromValueFunction([](float v, int) { return juce::String(v, 2); })));
  note->addChild(std::make_unique<Bool>(id(ids::velocityIsLevel), "Velocity is level (game MIDI)", false));
  note->addChild(std::make_unique<Bool>(id(ids::slur), "Slur joined notes", true));
  note->addChild(std::make_unique<Float>(id(ids::touch), "Touch", Range(0.0f, 300.0f, 1.0f), 100.0f, Attr().withStringFromValueFunction(percent)));
  note->addChild(std::make_unique<Float>(id(ids::looseness), "Looseness", Range(0.0f, 300.0f, 1.0f), 100.0f, Attr().withStringFromValueFunction(percent)));
  note->addChild(std::make_unique<Float>(id(ids::attack), "Attack", Range(10.0f, 100.0f, 1.0f), 100.0f, Attr().withStringFromValueFunction(percent)));
  {
    Range seconds(0.1f, 16.0f, 0.01f);
    seconds.setSkewForCentre(1.5f);
    note->addChild(std::make_unique<Float>(id(ids::length), "Note length", seconds, 1.25f, Attr().withLabel("s")));
  }
  note->addChild(std::make_unique<juce::AudioParameterInt>(id(ids::transpose), "Transpose", -24, 24, 0, juce::AudioParameterIntAttributes().withLabel("st")));

  auto bus = std::make_unique<juce::AudioProcessorParameterGroup>("bus", "The bus", " | ");
  bus->addChild(std::make_unique<Float>(id(ids::duck), "Duck", Range(0.0f, 100.0f, 0.5f), 0.0f, Attr().withStringFromValueFunction(percent)));
  bus->addChild(std::make_unique<Float>(id(ids::level), "Music level", Range(0.0f, 100.0f, 0.5f), 100.0f, Attr().withStringFromValueFunction(percent)));
  bus->addChild(std::make_unique<Float>(id(ids::hall), "Hall", Range(0.0f, 200.0f, 1.0f), 100.0f, Attr().withStringFromValueFunction(percent)));
  bus->addChild(std::make_unique<Float>(id(ids::stage), "Stage", Range(0.0f, 100.0f, 1.0f), 100.0f, Attr().withStringFromValueFunction(percent)));
  bus->addChild(std::make_unique<Bool>(id(ids::lowCut), "Low cut", true));
  bus->addChild(std::make_unique<Bool>(id(ids::glue), "Glue compressor", true));
  bus->addChild(std::make_unique<Float>(id(ids::output), "Output", Range(-24.0f, 24.0f, 0.1f), 0.0f, Attr().withLabel("dB")));

  juce::AudioProcessorValueTreeState::ParameterLayout all;
  all.add(std::make_unique<juce::AudioParameterChoice>(id(ids::voice), "Voice", voices, 0));
  all.add(std::move(note));
  all.add(std::move(bus));
  return all;
}

BandstandProcessor::BandstandProcessor()
    : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)), params(*this, nullptr, "Bandstand", layout(allEntries())), list(allEntries()) {
  for (int i = 0; i < kParams; i++) value[i] = params.getRawParameterValue(kOrder[i]);
  for (size_t b = 0; b < snd::bands().size(); b++) engines.push_back(std::make_unique<snd::Engine>());
}

float BandstandProcessor::makeupDb(const snd::Band& band) {
  if (!band.glue) return 0;
  snd::Compressor glue;
  glue.prepare(44100, band.glueThreshold, band.glueKnee, band.glueRatio, band.glueAttack, band.glueRelease);
  return juce::Decibels::gainToDecibels(glue.makeup());
}

void BandstandProcessor::applyPart(int bandIndex, int partIndex) {
  const auto& all = snd::bands();
  if (bandIndex < 0 || bandIndex >= int(all.size())) return;
  const snd::Band& band = *all[size_t(bandIndex)];
  if (partIndex < 0 || partIndex >= band.partCount) return;
  const snd::Part& wanted = band.parts[partIndex];
  int voice = -1;
  for (int v = 0; v < band.voices; v++)
    if (std::strcmp(band.info[v].id, wanted.voice) == 0) voice = v;
  if (voice < 0) return;

  // As a hand on the control would: the host hears of each, and can undo or record it.
  const auto set = [this](const char* id, float to) {
    if (auto* p = params.getParameter(id)) {
      p->beginChangeGesture();
      p->setValueNotifyingHost(p->convertTo0to1(to));
      p->endChangeGesture();
    }
  };
  for (size_t i = 0; i < list.size(); i++)
    if (list[i].band == bandIndex && list[i].voice == voice) set(ids::voice, float(i));
  set(ids::partGain, wanted.gain);
  set(ids::velocityIsLevel, 0);
  set(ids::transpose, 0);
  if (band.info[voice].usesLength && wanted.seconds > 0) set(ids::length, wanted.seconds);
  params.state.setProperty(kPart, partKey(band, wanted), nullptr);
}

const snd::Part* BandstandProcessor::part() const {
  const juce::String key = params.state.getProperty(kPart).toString();
  const int at = chosen();
  if (key.isEmpty() || at < 0) return nullptr;
  const Entry entry = list[size_t(at)];
  const snd::Band& band = *snd::bands()[size_t(entry.band)];
  for (int i = 0; i < band.partCount; i++) {
    const snd::Part& p = band.parts[i];
    if (partKey(band, p) != key) continue;
    // Still that part only while it is played by its voice at its gain.
    const bool own = std::strcmp(band.info[entry.voice].id, p.voice) == 0 && std::abs(value[1]->load(std::memory_order_relaxed) - p.gain) < 0.006f;
    return own ? &p : nullptr;
  }
  return nullptr;
}

int BandstandProcessor::chosen() const { return list.empty() ? -1 : juce::jlimit(0, int(list.size()) - 1, juce::roundToInt(value[0]->load(std::memory_order_relaxed))); }

snd::Controls BandstandProcessor::read() const {
  const auto v = [this](int i) { return value[i]->load(std::memory_order_relaxed); };
  snd::Controls c;
  c.partGain = v(1);
  c.velocityIsLevel = v(2) > 0.5f;
  c.slur = v(3) > 0.5f;
  c.touch = v(4) / 100;
  c.looseness = v(5) / 100;
  c.attack = v(6) / 100;
  c.length = v(7);
  c.transpose = juce::roundToInt(v(8));
  c.duck = v(9) / 100;
  c.level = v(10) / 100;
  c.hall = v(11) / 100;
  c.stage = v(12) / 100;
  c.lowCut = v(13) > 0.5f;
  c.glue = v(14) > 0.5f;
  c.outputDb = v(15);
  return c;
}

void BandstandProcessor::prepareToPlay(double sampleRate, int) {
  // A glue compressor looks 6 ms ahead. A band without one is held back as long, so the host can line
  // the track up with the others whichever band it plays.
  int latency = 0;
  for (const snd::Band* band : snd::bands())
    if (band->glue) latency = snd::Compressor::lookAhead(float(sampleRate));
  for (size_t b = 0; b < engines.size(); b++) engines[b]->prepare(*snd::bands()[b], sampleRate, 0, latency);
  setLatencySamples(latency);
  keyboard.reset();
  playing = -1;
}

bool BandstandProcessor::isBusesLayoutSupported(const BusesLayout& layouts) const { return layouts.getMainOutputChannelSet() == juce::AudioChannelSet::stereo(); }

void BandstandProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi) {
  juce::ScopedNoDenormals noDenormals;
  const int frames = buffer.getNumSamples();
  // The window's keyboard joins the host's notes.
  keyboard.processNextMidiBuffer(midi, 0, frames, true);

  // Stereo out is the only layout taken (isBusesLayoutSupported).
  float* left = buffer.getWritePointer(0);
  float* right = buffer.getWritePointer(1);

  const int choice = chosen();
  if (choice < 0) {
    buffer.clear();
    midi.clear();
    return;
  }
  const Entry entry = list[size_t(choice)];
  // A voice of another band: that band's engine takes over, and the last one's notes ring out in their own hall.
  if (playing >= 0 && playing != entry.band) engines[size_t(playing)]->allNotesOff();
  playing = entry.band;
  snd::Engine& engine = *engines[size_t(playing)];
  snd::Controls controls = read();
  controls.voice = entry.voice;
  if (const auto* head = getPlayHead())
    if (const auto position = head->getPosition())
      if (const auto bpm = position->getBpm()) controls.tempo = float(*bpm);
  engine.set(controls);

  const auto render = [&](int from, int count) {
    engine.render(left + from, right + from, count);
    for (size_t b = 0; b < engines.size(); b++)
      if (int(b) != playing && !engines[b]->idle()) engines[b]->render(left + from, right + from, count, true);
  };

  int at = 0;
  for (const juce::MidiMessageMetadata event : midi) {
    const int when = juce::jlimit(0, frames, event.samplePosition);
    if (when > at) {
      render(at, when - at);
      at = when;
    }
    const juce::MidiMessage m = event.getMessage();
    if (m.isNoteOn()) {
      // A chord: another note starting within a millisecond of this one. Neither slurs.
      bool chord = false;
      for (const juce::MidiMessageMetadata other : midi) {
        if (other.samplePosition > event.samplePosition + 48) break;
        if (other.samplePosition < event.samplePosition - 48) continue;
        const juce::MidiMessage o = other.getMessage();
        chord |= o.isNoteOn() && o.getNoteNumber() != m.getNoteNumber();
      }
      engine.noteOn(m.getNoteNumber(), m.getVelocity(), chord);
    } else if (m.isNoteOff()) {
      engine.noteOff(m.getNoteNumber());
    } else if (m.isSustainPedalOn() || m.isSustainPedalOff()) {
      engine.sustain(m.isSustainPedalOn());
    } else if (m.isAllNotesOff() || m.isAllSoundOff()) {
      engine.allNotesOff();
    }
  }
  if (frames > at) render(at, frames - at);
  midi.clear();

  const float* sides[2] = {left, right};
  for (int ch = 0; ch < 2; ch++) {
    const juce::Range<float> range = juce::FloatVectorOperations::findMinAndMax(sides[ch], frames);
    const float loudest = juce::jmax(-range.getStart(), range.getEnd());
    if (loudest > peak[ch].load(std::memory_order_relaxed)) peak[ch].store(loudest, std::memory_order_relaxed);
  }
}

juce::AudioProcessorEditor* BandstandProcessor::createEditor() { return new BandstandEditor(*this); }

void BandstandProcessor::getStateInformation(juce::MemoryBlock& destData) {
  juce::ValueTree state = params.copyState();
  if (chosen() >= 0) state.setProperty("voiceKey", key(list[size_t(chosen())]), nullptr);
  if (const auto xml = state.createXml()) copyXmlToBinary(*xml, destData);
}

void BandstandProcessor::setStateInformation(const void* data, int sizeInBytes) {
  const auto xml = getXmlFromBinary(data, sizeInBytes);
  if (!xml || !xml->hasTagName(params.state.getType())) return;
  const juce::ValueTree state = juce::ValueTree::fromXml(*xml);
  params.replaceState(state);
  // The voice by name, wherever it now is in the list.
  const juce::String wanted = state.getProperty("voiceKey").toString();
  for (size_t i = 0; i < list.size(); i++) {
    if (key(list[i]) != wanted) continue;
    if (auto* p = params.getParameter(ids::voice)) p->setValueNotifyingHost(p->convertTo0to1(float(i)));
    break;
  }
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new BandstandProcessor(); }
