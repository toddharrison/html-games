#include "Editor.h"

#include <cstring>

namespace {

constexpr int kWidth = 1180, kHeight = 732;
constexpr int kListX = 16, kListW = 196, kRightX = 228, kRightW = 936;
constexpr int kTop = 64, kInfoH = 140, kPanelH = 204, kPanelHead = 28, kCellW = 234, kCellH = 88, kGap = 12;
/** The Part picker, at the top right of the picked voice's panel. */
constexpr int kPartW = 300;
constexpr int kNoteY = kTop + kInfoH + kGap, kBusY = kNoteY + kPanelH + kGap, kKeysY = kBusY + kPanelH + 22;

namespace colour {
const juce::Colour back(0xff121417), panel(0xff1a1e23), raised(0xff232930), line(0xff2c333b);
const juce::Colour text(0xffe2e7ec), dim(0xff97a3ae), faint(0xff66717c);
/** The note's controls, and the bus's. */
const juce::Colour note(0xfff0a63a), bus(0xff5cc3d6);
} // namespace colour

// Written out byte by byte, so the source stays plain ASCII for every compiler.
const juce::String kDot = juce::String::fromUTF8(" \xc2\xb7 ");
const juce::String kPlusMinus = juce::String::fromUTF8("\xc2\xb1");
const juce::String kMinus = juce::String::fromUTF8("\xe2\x88\x92");
/** Between a piece and its part. */
const juce::String kOf = juce::String::fromUTF8(" \xe2\x80\xba ");

juce::Font font(float height, bool bold = false) { return juce::Font(juce::FontOptions(height, bold ? juce::Font::bold : juce::Font::plain)); }
juce::Font mono(float height) { return juce::Font(juce::FontOptions(juce::Font::getDefaultMonospacedFontName(), height, juce::Font::plain)); }

juce::String noteName(int midi) {
  static const char* const names[12] = {"C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"};
  return juce::String(names[((midi % 12) + 12) % 12]) + juce::String(midi / 12 - 1);
}

juce::String signedNumber(float v, int places) { return (v < 0 ? kMinus : juce::String("+")) + juce::String(std::abs(v), places); }

juce::String hertz(float f) { return juce::String(juce::roundToInt(f)) + " Hz"; }

/** A seat's insert in words. */
juce::String insertOf(const snd::Seat& s) {
  juce::StringArray parts;
  if (s.lean >= 0) parts.add("sides leaned in " + juce::String(s.lean, 1));
  for (int b = 0; b < s.bands; b++) {
    const snd::EqBand& e = s.eq[b];
    switch (e.type) {
      case snd::Bq::Peaking: parts.add("peak " + hertz(e.f) + " " + signedNumber(e.gainDb, std::abs(e.gainDb - std::round(e.gainDb)) < 0.05f ? 0 : 1) + " dB"); break;
      case snd::Bq::Highshelf: parts.add("shelf above " + hertz(e.f) + " " + signedNumber(e.gainDb, 0) + " dB"); break;
      case snd::Bq::Highpass: parts.add("high-pass " + hertz(e.f)); break;
      case snd::Bq::Lowpass: parts.add("low-pass " + hertz(e.f)); break;
      case snd::Bq::Bandpass: parts.add("band-pass " + hertz(e.f)); break;
    }
  }
  if (s.ensemble > 0) parts.add("ensemble chorus " + juce::String(s.ensemble, 1));
  if (s.echoMix > 0) parts.add("echo " + (s.echoBeats > 0 ? juce::String(s.echoBeats, 2) + " of a beat" : juce::String(s.echoTime, 2) + " s") + " behind");
  return parts.isEmpty() ? juce::String("none") : parts.joinIntoString(", ");
}

juce::String panOf(float pan) {
  if (std::abs(pan) < 0.005f) return "centre";
  return juce::String(std::abs(pan), 2) + (pan < 0 ? " left" : " right");
}

} // namespace

// ---------------------------------------------------------------------------------------------
// The look
// ---------------------------------------------------------------------------------------------

class BandstandEditor::Look final : public juce::LookAndFeel_V4 {
 public:
  Look() {
    // The Part menu.
    setColour(juce::PopupMenu::backgroundColourId, colour::panel);
    setColour(juce::PopupMenu::textColourId, colour::text);
    setColour(juce::PopupMenu::headerTextColourId, colour::faint);
    setColour(juce::PopupMenu::highlightedBackgroundColourId, colour::note.withAlpha(0.22f));
    setColour(juce::PopupMenu::highlightedTextColourId, colour::text);
  }

  void drawRotarySlider(juce::Graphics& g, int x, int y, int w, int h, float pos, float from, float to, juce::Slider& slider) override {
    const auto box = juce::Rectangle<int>(x, y, w, h).toFloat().reduced(4);
    const float radius = juce::jmin(box.getWidth(), box.getHeight()) / 2;
    const auto centre = box.getCentre();
    const float angle = from + pos * (to - from);
    const juce::Colour accent = slider.findColour(juce::Slider::rotarySliderFillColourId);
    const float dull = slider.isEnabled() ? 1.0f : 0.35f;

    juce::Path track, fill;
    track.addCentredArc(centre.x, centre.y, radius - 2, radius - 2, 0, from, to, true);
    g.setColour(colour::line);
    g.strokePath(track, juce::PathStrokeType(3.5f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));
    fill.addCentredArc(centre.x, centre.y, radius - 2, radius - 2, 0, from, angle, true);
    g.setColour(accent.withMultipliedAlpha(dull));
    g.strokePath(fill, juce::PathStrokeType(3.5f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));

    g.setColour(colour::raised);
    g.fillEllipse(juce::Rectangle<float>(radius * 2 - 16, radius * 2 - 16).withCentre(centre));
    g.setColour(colour::line.brighter(0.2f));
    g.drawEllipse(juce::Rectangle<float>(radius * 2 - 16, radius * 2 - 16).withCentre(centre), 1);
    const juce::Point<float> tip = centre.getPointOnCircumference(radius - 11, angle), root = centre.getPointOnCircumference(radius - 19, angle);
    g.setColour(colour::text.withMultipliedAlpha(dull));
    g.drawLine({root, tip}, 2.5f);
  }

  void drawToggleButton(juce::Graphics& g, juce::ToggleButton& button, bool over, bool) override {
    const auto pill = juce::Rectangle<float>(40, 20).withCentre(button.getLocalBounds().toFloat().getCentre());
    const bool on = button.getToggleState();
    const juce::Colour accent = button.findColour(juce::ToggleButton::tickColourId);
    const float dull = button.isEnabled() ? 1.0f : 0.35f;
    g.setColour((on ? accent.withAlpha(0.3f) : colour::raised).withMultipliedAlpha(dull));
    g.fillRoundedRectangle(pill, 10);
    g.setColour((on ? accent : colour::line.brighter(over ? 0.5f : 0.2f)).withMultipliedAlpha(dull));
    g.drawRoundedRectangle(pill, 10, 1.2f);
    g.setColour((on ? accent : colour::dim).withMultipliedAlpha(dull));
    g.fillEllipse(juce::Rectangle<float>(12, 12).withCentre({on ? pill.getRight() - 10 : pill.getX() + 10, pill.getCentreY()}));
  }
};

// ---------------------------------------------------------------------------------------------
// A control with its labels
// ---------------------------------------------------------------------------------------------

/** One control: the thing to turn on the left, and beside it its name, its value, and what it does. */
class BandstandEditor::Cell : public juce::Component {
 public:
  Cell(const juce::String& name, juce::Colour accentColour) : title(name.toUpperCase()), accent(accentColour) {}

  /** What the control does; and, when the voice doesn't use it, why not instead. */
  void describe(const juce::String& text) {
    caption = text;
    repaint();
  }
  void use(bool yes, const juce::String& whyNot = {}) {
    used = yes;
    unused = whyNot;
    if (auto* c = getChildComponent(0)) c->setEnabled(yes);
    repaint();
  }
  void show(const juce::String& text) {
    if (value == text) return;
    value = text;
    repaint();
  }
  /** Reads the value again (its text can depend on the voice). */
  virtual void refresh() {}

  void paint(juce::Graphics& g) override {
    const auto words = getLocalBounds().withTrimmedLeft(64).reduced(0, 6).withTrimmedRight(10);
    auto head = words.withHeight(16);
    g.setFont(font(11.5f, true));
    g.setColour(used ? colour::text : colour::faint);
    g.drawText(title, head, juce::Justification::centredLeft, false);
    g.setFont(font(12, true));
    g.setColour(used ? accent : colour::faint);
    g.drawText(used ? value : juce::String("not used"), head, juce::Justification::centredRight, false);
    g.setFont(font(11));
    g.setColour(used ? colour::dim : colour::faint);
    g.drawFittedText(used || unused.isEmpty() ? caption : unused, words.withTrimmedTop(19), juce::Justification::topLeft, 4, 1.0f);
  }

 protected:
  /** Where the control itself goes. */
  juce::Rectangle<int> controlArea() const { return {4, 6, 56, 56}; }
  const juce::String title;
  const juce::Colour accent;

 private:
  juce::String caption, unused, value;
  bool used = true;
};

class BandstandEditor::KnobCell final : public Cell {
 public:
  KnobCell(juce::AudioProcessorValueTreeState& params, const char* id, const juce::String& name, juce::Colour accentColour) : Cell(name, accentColour) {
    slider.setSliderStyle(juce::Slider::RotaryHorizontalVerticalDrag);
    slider.setTextBoxStyle(juce::Slider::NoTextBox, true, 0, 0);
    slider.setColour(juce::Slider::rotarySliderFillColourId, accent);
    slider.setTitle(name);
    addAndMakeVisible(slider);
    attachment = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(params, id, slider);
    if (auto* p = params.getParameter(id)) slider.setDoubleClickReturnValue(true, p->convertFrom0to1(p->getDefaultValue()));
    slider.onValueChange = [this] { refresh(); };
  }
  void resized() override { slider.setBounds(controlArea()); }
  void refresh() override {
    if (format) show(format(float(slider.getValue())));
  }
  /** The value as the cell prints it. */
  std::function<juce::String(float)> format;

 private:
  juce::Slider slider;
  std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> attachment;
};

class BandstandEditor::SwitchCell final : public Cell {
 public:
  SwitchCell(juce::AudioProcessorValueTreeState& params, const char* id, const juce::String& name, juce::Colour accentColour) : Cell(name, accentColour) {
    button.setColour(juce::ToggleButton::tickColourId, accent);
    button.setTitle(name);
    addAndMakeVisible(button);
    attachment = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(params, id, button);
    button.onStateChange = [this] { refresh(); };
  }
  void resized() override { button.setBounds(controlArea()); }
  void refresh() override {
    const bool on = button.getToggleState();
    show(format ? format(on) : juce::String(on ? "on" : "off"));
    if (explain) describe(explain(on));
  }
  std::function<juce::String(bool)> format;
  /** A caption that says what each position does, if the two need different words. */
  std::function<juce::String(bool)> explain;

 private:
  juce::ToggleButton button;
  std::unique_ptr<juce::AudioProcessorValueTreeState::ButtonAttachment> attachment;
};

/** What is coming out: each side's level, and the loudest it has been lately. */
class BandstandEditor::MeterCell final : public Cell {
 public:
  explicit MeterCell(juce::Colour accentColour) : Cell("Output level", accentColour) { describe("What the plugin is sending to the track, left and right, after everything on this panel."); }

  void feed(float left, float right) {
    const float in[2] = {left, right};
    bool moved = false;
    for (int ch = 0; ch < 2; ch++) {
      const float db = juce::Decibels::gainToDecibels(in[ch], -90.0f);
      const float next = juce::jmax(db, level[ch] - 1.5f);
      moved |= std::abs(next - level[ch]) > 0.01f;
      level[ch] = next;
    }
    const float loudest = juce::jmax(level[0], level[1]);
    if (loudest >= held) {
      held = loudest;
      holdFor = 45;
    } else if (--holdFor < 0) {
      held = juce::jmax(loudest, held - 0.5f);
    }
    show(held <= -89 ? juce::String("silent") : "peak " + signedNumber(held, 1) + " dB");
    if (moved) repaint(controlArea());
  }

  void paint(juce::Graphics& g) override {
    Cell::paint(g);
    const auto area = controlArea().reduced(12, 2);
    for (int ch = 0; ch < 2; ch++) {
      const auto bar = juce::Rectangle<int>(area.getX() + ch * 18, area.getY(), 14, area.getHeight()).toFloat();
      g.setColour(colour::raised);
      g.fillRoundedRectangle(bar, 2);
      const float share = juce::jlimit(0.0f, 1.0f, (level[ch] + 60) / 60);
      g.setColour(level[ch] > -0.1f ? juce::Colour(0xffe5553d) : accent);
      g.fillRoundedRectangle(bar.withTop(bar.getBottom() - bar.getHeight() * share), 2);
    }
  }

 private:
  float level[2] = {-90, -90}, held = -90;
  int holdFor = 0;
};

// ---------------------------------------------------------------------------------------------
// The voices
// ---------------------------------------------------------------------------------------------

/**
 * The bands, all of them always in sight at the top, and under them the voices of the one that is
 * open. Click a band to open it (it plays the voice last picked in it, or its first); click a voice to
 * play it.
 */
class BandstandEditor::VoiceList final : public juce::Component {
 public:
  explicit VoiceList(const BandstandProcessor& p) : entries(p.entries()) {
    for (size_t i = 0; i < entries.size(); i++) {
      if (entries[i].band >= int(first.size())) {
        first.push_back(int(i));
        last.push_back(int(i));
      }
    }
    layout();
  }
  void choose(int index) {
    if (selected == index) return;
    selected = index;
    if (index >= 0 && index < int(entries.size())) {
      open = entries[size_t(index)].band;
      last[size_t(open)] = index;
    }
    layout();
    repaint();
  }
  /** Where a voice's row is, for scrolling it into view. */
  juce::Rectangle<int> rowOf(int index) const {
    if (index < 0 || index >= int(entries.size()) || entries[size_t(index)].band != open) return {};
    return {0, voicesTop() + (index - first[size_t(open)]) * kRow, getWidth(), kRow};
  }
  std::function<void(int)> onPick;

  void paint(juce::Graphics& g) override {
    for (int b = 0; b < int(first.size()); b++) {
      const snd::Band& band = *snd::bands()[size_t(b)];
      const auto tab = juce::Rectangle<int>(4, 4 + b * kTab, getWidth() - 8, kTab - 3);
      const bool on = b == open, over = hovered == -2 - b;
      g.setColour(on ? colour::raised.brighter(0.08f) : over ? colour::raised : colour::panel.brighter(0.03f));
      g.fillRoundedRectangle(tab.toFloat(), 4);
      g.setColour(on ? colour::note : colour::line);
      g.drawRoundedRectangle(tab.toFloat().reduced(0.5f), 4, 1);
      g.setFont(font(10.5f, true));
      g.setColour(on ? colour::note : colour::dim);
      g.drawText(juce::String(band.title).toUpperCase(), tab.withTrimmedLeft(9).withTrimmedRight(30), juce::Justification::centredLeft, true);
      g.setFont(font(10.5f));
      g.setColour(on ? colour::note : colour::faint);
      g.drawText(juce::String(band.voices), tab.withTrimmedRight(9), juce::Justification::centredRight, false);
    }
    if (open < 0) return;
    for (int i = first[size_t(open)]; i < int(entries.size()) && entries[size_t(i)].band == open; i++) {
      const snd::VoiceInfo& info = snd::bands()[size_t(open)]->info[entries[size_t(i)].voice];
      const auto row = rowOf(i).reduced(4, 0).withTrimmedBottom(2);
      const bool on = i == selected, over = i == hovered;
      if (on || over) {
        g.setColour(on ? colour::note.withAlpha(0.16f) : colour::raised);
        g.fillRoundedRectangle(row.toFloat(), 4);
      }
      if (on) {
        g.setColour(colour::note);
        g.fillRoundedRectangle(row.withWidth(3).toFloat(), 1.5f);
      }
      g.setFont(mono(12.5f));
      g.setColour(on ? colour::note : colour::text);
      g.drawText(info.id, row.withTrimmedLeft(10).withHeight(15).translated(0, 1), juce::Justification::centredLeft, false);
      g.setFont(font(10));
      g.setColour(colour::dim);
      g.drawText(info.title, row.withTrimmedLeft(10).withTrimmedTop(14), juce::Justification::centredLeft, true);
    }
  }
  void mouseMove(const juce::MouseEvent& e) override { hover(at(e.y)); }
  void mouseExit(const juce::MouseEvent&) override { hover(-1); }
  void mouseDown(const juce::MouseEvent& e) override {
    const int hit = at(e.y);
    if (!onPick || hit == -1) return;
    // A band: the voice last picked in it. A voice: that voice.
    onPick(hit <= -2 ? last[size_t(-2 - hit)] : hit);
  }

 private:
  static constexpr int kRow = 28, kTab = 27;
  int voicesTop() const { return 4 + int(first.size()) * kTab + 6; }
  /** What is at a height: a voice's index, a band as -2 - band, or -1 for nothing. */
  int at(int y) const {
    if (y >= 4 && y < 4 + int(first.size()) * kTab) return -2 - (y - 4) / kTab;
    if (open < 0 || y < voicesTop()) return -1;
    const int row = (y - voicesTop()) / kRow;
    return row < snd::bands()[size_t(open)]->voices ? first[size_t(open)] + row : -1;
  }
  void layout() { setSize(kListW, voicesTop() + (open >= 0 ? snd::bands()[size_t(open)]->voices * kRow : 0) + 4); }
  void hover(int what) {
    if (hovered == what) return;
    hovered = what;
    repaint();
  }
  const std::vector<BandstandProcessor::Entry>& entries;
  /** Each band's first voice in the list, and the one last picked in it. */
  std::vector<int> first, last;
  int selected = -1, hovered = -1, open = -1;
};

/**
 * The part of a piece this track is set up as, and the way to set it up as another: a click opens the
 * open band's pieces, each with its parts. A band whose game lists no parts has no picker.
 */
class BandstandEditor::PartPicker final : public juce::Component {
 public:
  std::function<void()> onClick;
  void show(const juce::String& text, bool isPicked) {
    if (label == text && picked == isPicked) return;
    label = text;
    picked = isPicked;
    repaint();
  }

  void paint(juce::Graphics& g) override {
    const auto box = getLocalBounds().toFloat().reduced(0.5f);
    g.setColour(over ? colour::raised.brighter(0.08f) : colour::raised);
    g.fillRoundedRectangle(box, 4);
    g.setColour(picked ? colour::note : colour::line.brighter(0.3f));
    g.drawRoundedRectangle(box, 4, 1);
    g.setFont(font(10, true));
    g.setColour(colour::faint);
    g.drawText("PART", 10, 0, 36, getHeight(), juce::Justification::centredLeft, false);
    g.setFont(font(12));
    g.setColour(picked ? colour::note : colour::dim);
    g.drawText(label, 46, 0, getWidth() - 46 - 24, getHeight(), juce::Justification::centredLeft, true);
    juce::Path arrow;
    const float x = float(getWidth()) - 14, y = float(getHeight()) / 2;
    arrow.startNewSubPath(x - 4, y - 2);
    arrow.lineTo(x, y + 2);
    arrow.lineTo(x + 4, y - 2);
    g.setColour(colour::dim);
    g.strokePath(arrow, juce::PathStrokeType(1.5f));
  }
  void mouseEnter(const juce::MouseEvent&) override { hover(true); }
  void mouseExit(const juce::MouseEvent&) override { hover(false); }
  void mouseDown(const juce::MouseEvent&) override {
    if (onClick) onClick();
  }

 private:
  void hover(bool now) {
    if (over == now) return;
    over = now;
    repaint();
  }
  juce::String label;
  bool picked = false, over = false;
};

class BandstandEditor::Content final : public juce::Component {
 public:
  std::function<void(juce::Graphics&)> onPaint;
  void paint(juce::Graphics& g) override {
    if (onPaint) onPaint(g);
  }
};

// ---------------------------------------------------------------------------------------------
// The window
// ---------------------------------------------------------------------------------------------

BandstandEditor::KnobCell* BandstandEditor::knob(const char* id, const juce::String& title, bool busGroup) {
  auto* cell = new KnobCell(plugin.params, id, title, busGroup ? colour::bus : colour::note);
  cells.add(cell);
  content->addAndMakeVisible(cell);
  return cell;
}

BandstandEditor::SwitchCell* BandstandEditor::toggle(const char* id, const juce::String& title, bool busGroup) {
  auto* cell = new SwitchCell(plugin.params, id, title, busGroup ? colour::bus : colour::note);
  cells.add(cell);
  content->addAndMakeVisible(cell);
  return cell;
}

const snd::Band* BandstandEditor::band() const { return picked < 0 ? nullptr : snd::bands()[size_t(plugin.entries()[size_t(picked)].band)]; }

int BandstandEditor::voice() const { return picked < 0 ? 0 : plugin.entries()[size_t(picked)].voice; }

BandstandEditor::BandstandEditor(BandstandProcessor& p) : AudioProcessorEditor(&p), plugin(p) {
  look = std::make_unique<Look>();
  setLookAndFeel(look.get());
  content = std::make_unique<Content>();
  content->onPaint = [this](juce::Graphics& g) { paintContent(g); };
  addAndMakeVisible(*content);

  voices = std::make_unique<VoiceList>(plugin);
  voicesView = std::make_unique<juce::Viewport>();
  voicesView->setViewedComponent(voices.get(), false);
  voicesView->setScrollBarsShown(true, false);
  voicesView->setScrollBarThickness(8);
  voicesView->getVerticalScrollBar().setColour(juce::ScrollBar::thumbColourId, colour::faint);
  content->addAndMakeVisible(*voicesView);

  part = std::make_unique<PartPicker>();
  part->onClick = [this] { pickPart(); };
  content->addChildComponent(*part);

  const auto pct = [](float v) { return juce::String(juce::roundToInt(v)) + "%"; };

  // The note: what a score decides note by note. Two rows of four.
  auto* partGain = knob(ids::partGain, "Part gain", false);
  partGain->format = [](float v) { return juce::String(v, 2); };
  partGain->describe("The part's gain in the score. A note's level is its dynamic times this; its tone doesn't change.");

  auto* velocity = toggle(ids::velocityIsLevel, "Velocity is", false);
  velocity->format = [](bool on) { return juce::String(on ? "the level" : "the dynamic"); };
  velocity->explain = [](bool on) {
    return juce::String(on ? "For a game's exported .mid: its velocities are already dynamic times gain. Set Part gain to the layer's gain."
                           : "Velocity sets the dynamic, so the tone: ghost at 80, plain at 106, accent from 125. Level is that times Part gain.");
  };

  auto* slur = toggle(ids::slur, "Slur joined notes", false);
  slur->describe("A note joined to the one before it, on another pitch and unaccented, gets no new attack and slides in.");

  auto* transpose = knob(ids::transpose, "Transpose", false);
  transpose->format = [](float v) { return juce::roundToInt(v) == 0 ? juce::String("0 st") : signedNumber(v, 0) + " st"; };
  transpose->describe("Semitones added to every key played.");

  auto* touch = knob(ids::touch, "Touch", false);
  touch->format = [this, pct](float v) { return pct(v) + (band() ? kDot + kPlusMinus + juce::String(band()->touch * v, 1) + "%" : juce::String()); };
  touch->describe("How far each note's level strays from the last, so no two strokes are alike. 100% is the game's.");

  auto* loose = knob(ids::looseness, "Looseness", false);
  loose->format = [this, pct](float v) { return pct(v) + (band() ? kDot + juce::String(band()->seats[voice()].loose * v * 10, 1) + " ms" : juce::String()); };
  loose->describe("How late an entry may land: a section never lands together. 100% is this voice's seat in the game.");

  auto* attack = knob(ids::attack, "Attack", false);
  attack->format = [this, pct](float v) { return pct(v) + (band() ? kDot + juce::String(band()->info[voice()].attack * v / 100, 2) + " s" : juce::String()); };
  attack->describe("How much of a long note's swell-in is used. The game shortens it on short notes: lower it for quick lines.");

  auto* length = knob(ids::length, "Note length", false);
  length->format = [](float v) { return juce::String(v, 2) + " s"; };
  length->describe("Seconds this voice takes each note to last: the game shapes it by the note's written length, which a keyboard can't know.");

  // The bus: what a game changes while a piece plays, and its fixed mix.
  auto* duck = knob(ids::duck, "Duck", true);
  duck->format = pct;

  auto* level = knob(ids::level, "Music level", true);
  level->format = [this, pct](float v) { return pct(v) + (band() ? kDot + juce::String(band()->level * v / 100, band()->level < 0.1f ? 3 : 2) : juce::String()); };
  level->describe("The whole bus's level. 100% is the game's own; a game fades this for a pause or an ending.");

  auto* hall = knob(ids::hall, "Hall", true);
  hall->format = pct;

  auto* stage = knob(ids::stage, "Stage", true);
  stage->format = [this, pct](float v) { return pct(v) + (band() ? kDot + panOf(band()->seats[voice()].pan * v / 100) : juce::String()); };
  stage->describe("How far from the centre the voice sits: 100% is its seat in the game, 0% the centre.");

  auto* output = knob(ids::output, "Output", true);
  output->format = [](float v) { return signedNumber(v, 1) + " dB"; };
  output->describe("A trim after everything. A game's music sits low, under its sound effects: raise this to taste.");

  toggle(ids::lowCut, "Low cut", true);
  toggle(ids::glue, "Glue compressor", true);

  meter = new MeterCell(colour::bus);
  cells.add(meter);
  content->addAndMakeVisible(meter);

  keys = std::make_unique<juce::MidiKeyboardComponent>(plugin.keyboard, juce::MidiKeyboardComponent::horizontalKeyboard);
  keys->setAvailableRange(24, 96);
  // Middle C is C4, as the games' scores write it.
  keys->setOctaveForMiddleC(4);
  keys->setColour(juce::MidiKeyboardComponent::blackNoteColourId, juce::Colour(0xff16181b));
  keys->setColour(juce::MidiKeyboardComponent::whiteNoteColourId, juce::Colour(0xffe9ecef));
  keys->setKeyWidth(float(kWidth - 32) / 43.0f);
  keys->setVelocity(1.0f, true);
  keys->setColour(juce::MidiKeyboardComponent::keyDownOverlayColourId, colour::note);
  keys->setColour(juce::MidiKeyboardComponent::mouseOverKeyOverlayColourId, colour::note.withAlpha(0.35f));
  keys->setColour(juce::MidiKeyboardComponent::shadowColourId, juce::Colours::transparentBlack);
  keys->setColour(juce::MidiKeyboardComponent::keySeparatorLineColourId, colour::back);
  keys->setColour(juce::MidiKeyboardComponent::upDownButtonBackgroundColourId, colour::panel);
  content->addAndMakeVisible(*keys);

  // Laid out once: the content is a fixed drawing that the window scales.
  content->setSize(kWidth, kHeight);
  voicesView->setBounds(kListX, kTop + 4, kListW, kBusY + kPanelH - kTop - 8);
  for (int i = 0; i < cells.size(); i++) {
    const int group = i / 8, at = i % 8;
    cells[i]->setBounds(kRightX + (at % 4) * kCellW, (group == 0 ? kNoteY : kBusY) + kPanelHead + (at / 4) * kCellH, kCellW, kCellH);
  }
  keys->setBounds(16, kKeysY, kWidth - 32, kHeight - kKeysY - 10);
  part->setBounds(kRightX + kRightW - 14 - kPartW, kTop + 9, kPartW, 24);

  voices->onPick = [this](int index) {
    if (voiceParam) voiceParam->setValueAsCompleteGesture(float(index));
  };
  if (auto* param = plugin.params.getParameter(ids::voice)) {
    voiceParam = std::make_unique<juce::ParameterAttachment>(*param, [this](float index) { voiceChanged(juce::roundToInt(index)); });
  }
  voiceChanged(plugin.chosen());
  refreshPart();

  setResizable(true, true);
  getConstrainer()->setFixedAspectRatio(double(kWidth) / kHeight);
  setResizeLimits(kWidth * 7 / 10, kHeight * 7 / 10, kWidth * 2, kHeight * 2);
  setSize(kWidth, kHeight);
  startTimerHz(30);
}

BandstandEditor::~BandstandEditor() {
  stopTimer();
  setLookAndFeel(nullptr);
}

void BandstandEditor::resized() {
  if (content) content->setTransform(juce::AffineTransform::scale(float(getWidth()) / float(kWidth)));
}

void BandstandEditor::timerCallback() {
  if (meter) meter->feed(plugin.peak[0].exchange(0), plugin.peak[1].exchange(0));
  refreshPart();
}

void BandstandEditor::refreshPart() {
  const snd::Band* b = band();
  part->setVisible(b && b->partCount > 0);
  if (!part->isVisible()) return;
  if (const snd::Part* p = plugin.part()) part->show(juce::String(p->piece) + kOf + p->name, true);
  else part->show("set this track up as a part of a piece", false);
}

void BandstandEditor::pickPart() {
  if (picked < 0) return;
  const int bandIndex = plugin.entries()[size_t(picked)].band;
  const snd::Band& b = *snd::bands()[size_t(bandIndex)];
  const snd::Part* now = plugin.part();
  juce::PopupMenu menu;
  menu.setLookAndFeel(look.get());
  // A piece to each submenu: its layers, then its stingers' parts.
  for (int i = 0; i < b.partCount;) {
    const char* piece = b.parts[i].piece;
    auto parts = std::make_unique<juce::PopupMenu>();
    bool stingers = false, holdsIt = false;
    for (; i < b.partCount && std::strcmp(b.parts[i].piece, piece) == 0; i++) {
      const snd::Part& p = b.parts[i];
      if (p.stinger && !stingers) {
        parts->addSeparator();
        parts->addSectionHeader("Stingers");
        stingers = true;
      }
      parts->addItem(i + 1, juce::String(p.name) + "   (" + p.voice + ", gain " + juce::String(p.gain, 2) + ")", true, &p == now);
      holdsIt |= &p == now;
    }
    juce::PopupMenu::Item item(piece);
    item.subMenu = std::move(parts);
    item.isTicked = holdsIt;
    menu.addItem(std::move(item));
  }
  menu.showMenuAsync(juce::PopupMenu::Options().withTargetComponent(part.get()), [safe = juce::Component::SafePointer<BandstandEditor>(this), bandIndex](int chosen) {
    if (safe != nullptr && chosen > 0) safe->plugin.applyPart(bandIndex, chosen - 1);
  });
}

void BandstandEditor::voiceChanged(int index) {
  picked = plugin.entries().empty() ? -1 : juce::jlimit(0, int(plugin.entries().size()) - 1, index);
  voices->choose(picked);
  // A voice picked from outside the window (a session loaded, a host's automation) may be out of sight.
  const auto row = voices->rowOf(picked);
  if (!row.isEmpty() && !voicesView->getViewArea().contains(row)) voicesView->setViewPosition(0, juce::jmax(0, row.getCentreY() - voicesView->getHeight() / 2));
  const snd::Band* b = band();
  if (!b) {
    headId = "no band";
    headTitle = about = dynamics = keysLine = seatLine = {};
    content->repaint();
    return;
  }
  const snd::VoiceInfo& info = b->info[voice()];
  const snd::Seat& seat = b->seats[voice()];
  headId = info.id;
  headTitle = juce::String(info.title) + kDot + b->title;
  about = info.about;
  dynamics = info.dynamic;
  keysLine = (info.pitched ? "Pitched: the game's scores play it from " + noteName(info.low) + " to " + noteName(info.high) + "." : juce::String("One pitch, whatever key is played.")) +
             (info.held ? " It sounds for as long as the key is held." : " A strike: it rings out by itself, and letting go of the key changes nothing.");
  seatLine = "level " + juce::String(seat.level, 2) + kDot + "pan " + panOf(seat.pan) + kDot + "hall send " + juce::String(seat.wet, 2) + kDot + "entries up to " + juce::String(seat.loose * 1000, 0) +
             " ms late" + kDot + "insert: " + insertOf(seat);

  // Which controls this voice answers to, and the captions that quote its own numbers.
  const juce::String name = info.id;
  enum { PartGain, Velocity, Slur, Transpose, Touch, Loose, Attack, Length, Duck, Level, Hall, Stage, Output, LowCut, Glue };
  cells[Slur]->use(info.slurs, name + " doesn't slur: each note is a new stroke.");
  cells[Transpose]->use(info.pitched, name + " has one pitch, whatever key is played.");
  cells[Attack]->use(info.attack > 0, name + " speaks at once: the game doesn't shorten its attack for a short note.");
  cells[Length]->use(info.usesLength, name + " isn't shaped by a note's length.");
  cells[Duck]->describe("Dips the music as the game does under a big sound effect: down in " + juce::String(juce::roundToInt(b->duckAttack * 1000)) + " ms, back over " + juce::String(b->duckRelease, 1) +
                        " s. Automate it.");
  cells[Hall]->use(b->hall != nullptr, juce::String(b->title) + "'s band plays dry: it has no hall.");
  cells[Hall]->describe("The room the band plays in. 100% is the game's: this voice's send of " + juce::String(seat.wet, 2) + " into the hall's return of " + juce::String(b->hallWet, 2) + ".");
  cells[LowCut]->use(b->lowCut > 0, juce::String(b->title) + "'s bus has no low cut.");
  cells[LowCut]->describe("The bus's " + hertz(b->lowCut) + " high-pass, 24 dB an octave: the game leaves what is below it to its other sounds.");
  cells[Glue]->use(b->glue, juce::String(b->title) + "'s bus has no compressor.");
  cells[Glue]->describe("The bus's compressor (" + signedNumber(b->glueThreshold, 0) + " dB, " + juce::String(b->glueRatio, 0) + ":1), here on this voice alone. Off keeps its fixed " +
                        signedNumber(BandstandProcessor::makeupDb(*b), 1) + " dB make-up gain.");
  for (auto* cell : cells) cell->refresh();
  content->repaint();
}

void BandstandEditor::paintContent(juce::Graphics& g) {
  g.fillAll(colour::back);

  // The header.
  g.setFont(font(20, true));
  g.setColour(colour::text);
  g.drawText(juce::String(kPluginName).toUpperCase(), 18, 14, 300, 26, juce::Justification::centredLeft, false);
  g.setFont(font(12));
  g.setColour(colour::dim);
  g.drawText("the games' own instruments, played through the sound package's music bus", 18, 14, kWidth - 36, 26, juce::Justification::centredRight, false);
  g.setColour(colour::line);
  g.fillRect(16, 50, kWidth - 32, 1);

  const auto panel = [&](juce::Rectangle<int> area) {
    g.setColour(colour::panel);
    g.fillRoundedRectangle(area.toFloat(), 6);
    g.setColour(colour::line);
    g.drawRoundedRectangle(area.toFloat().reduced(0.5f), 6, 1);
  };
  const auto heading = [&](int y, const juce::String& name, const juce::String& what, juce::Colour accent) {
    g.setColour(accent);
    g.fillRoundedRectangle(float(kRightX + 12), float(y + 10), 3, 12, 1.5f);
    g.setFont(font(11.5f, true));
    g.drawText(name, kRightX + 22, y + 6, 120, 20, juce::Justification::centredLeft, false);
    g.setFont(font(11.5f));
    g.setColour(colour::dim);
    g.drawText(what, kRightX + 22 + juce::roundToInt(juce::GlyphArrangement::getStringWidth(g.getCurrentFont(), name)) + 22, y + 6, kRightW - 200, 20, juce::Justification::centredLeft, false);
  };

  // The voices.
  panel({kListX, kTop, kListW, kBusY + kPanelH - kTop});

  // The picked voice.
  const juce::Rectangle<int> info(kRightX, kTop, kRightW, kInfoH);
  panel(info);
  g.setFont(mono(21));
  g.setColour(colour::note);
  g.drawText(headId, info.getX() + 14, info.getY() + 8, 220, 26, juce::Justification::centredLeft, false);
  const int idWidth = juce::roundToInt(juce::GlyphArrangement::getStringWidth(g.getCurrentFont(), headId));
  g.setFont(font(13));
  g.setColour(colour::dim);
  g.drawText(headTitle, info.getX() + 14 + idWidth + 14, info.getY() + 10, 400, 24, juce::Justification::centredLeft, false);
  g.setFont(font(12));
  g.setColour(colour::text);
  g.drawFittedText(about, info.getX() + 14, info.getY() + 36, info.getWidth() - 28, 30, juce::Justification::topLeft, 2, 1.0f);
  const auto fact = [&](int y, const juce::String& label, const juce::String& text, int lines) {
    g.setFont(font(10, true));
    g.setColour(colour::faint);
    g.drawText(label, info.getX() + 14, y, 110, 15, juce::Justification::centredLeft, false);
    g.setFont(font(11.5f));
    g.setColour(colour::dim);
    g.drawFittedText(text, info.getX() + 128, y, info.getWidth() - 142, 15 * lines, juce::Justification::topLeft, lines, 1.0f);
  };
  fact(info.getY() + 68, "VELOCITY", dynamics, 1);
  fact(info.getY() + 86, "KEYS", keysLine, 1);
  fact(info.getY() + 104, "SEAT IN THE GAME", seatLine, 2);

  // The two groups of controls.
  panel({kRightX, kNoteY, kRightW, kPanelH});
  heading(kNoteY, "THE NOTE", "what a score decides for each note", colour::note);
  panel({kRightX, kBusY, kRightW, kPanelH});
  heading(kBusY, "THE BUS", "what a game changes while a piece plays, and its fixed mix", colour::bus);

  g.setFont(font(11));
  g.setColour(colour::faint);
  g.drawText("Click a key to hear the voice. Lower on the key is harder: a ghost note at the top, an accent at the bottom.", 18, kKeysY - 18, kWidth - 36, 15, juce::Justification::centredLeft, false);
}
