// Plays a band's audition (a game's own audition of its instruments: each voice alone, two bars and a
// bar to ring out) through the band's port, and writes it as a WAV laid out like the game's own render
// of it, so the two can be measured side by side:
//
//   build/cmake/band-render <band> out.wav            each note's length known as it starts, as the game schedules it
//   build/cmake/band-render <band> out.wav --keys     the same notes as key presses and releases, as a DAW sends them
//   node ../scripts/stats.mjs out.wav --from 30 --first 7.5                       (the fifth voice's slot, say)
//
// No two renders of a game's are alike sample for sample (every note rolls its own detune and timing,
// and the hall is rolled too), so the comparison is of levels and spectra, not samples. `--hall n` and
// `--seed n` roll the hall and the notes again, to see how much of a difference is only the dice.

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <string>
#include <vector>

#include "../src/dsp/Engine.h"

using namespace snd;

namespace {

/** Bars each voice gets: two to play, one to ring. */
constexpr int kSlotBars = 3;

struct Note {
  double beat, dur;
  int pitch;
  float vel;
  bool slurred = false;
  float slur = 0;
};

int midi(const std::string& name) {
  static const std::map<char, int> pc = {{'C', 0}, {'D', 2}, {'E', 4}, {'F', 5}, {'G', 7}, {'A', 9}, {'B', 11}};
  size_t i = 1;
  int acc = 0;
  if (name[i] == '#') acc = 1, i++;
  else if (name[i] == 'b') acc = -1, i++;
  return 12 * (std::stoi(name.substr(i)) + 1) + pc.at(name[0]) + acc;
}

double duration(const std::string& s) {
  const size_t slash = s.find('/');
  return slash == std::string::npos ? std::stod(s) : std::stod(s.substr(0, slash)) / std::stod(s.substr(slash + 1));
}

/** The sound package's score notation (`parse` in music/score.ts), as far as the audition uses it. */
std::vector<std::vector<Note>> parse(const std::string& src) {
  std::vector<std::vector<Note>> bars;
  double dur = 1;
  size_t at = 0;
  while (at <= src.size()) {
    size_t end = src.find('|', at);
    if (end == std::string::npos) end = src.size();
    std::vector<Note> bar;
    double beat = 0;
    size_t i = at;
    while (i < end) {
      while (i < end && src[i] == ' ') i++;
      size_t j = i;
      while (j < end && src[j] != ' ') j++;
      if (j == i) break;
      std::string token = src.substr(i, j - i);
      i = j;
      float vel = 0.7f;
      if (token.back() == '!') vel = 1, token.pop_back();
      else if (token.back() == '\'') vel = 0.4f, token.pop_back();
      int times = 1;
      const size_t star = token.find('*');
      if (star != std::string::npos) times = std::stoi(token.substr(star + 1)), token.resize(star);
      const size_t colon = token.find(':');
      if (colon != std::string::npos) dur = duration(token.substr(colon + 1)), token.resize(colon);
      for (int k = 0; k < times; k++) {
        if (token != ".") {
          size_t p = 0;
          while (p <= token.size()) {
            size_t plus = token.find('+', p);
            if (plus == std::string::npos) plus = token.size();
            bar.push_back(Note{beat, dur, midi(token.substr(p, plus - p)), vel});
            p = plus + 1;
          }
        }
        beat += dur;
      }
    }
    bars.push_back(bar);
    at = end + 1;
  }
  return bars;
}

/** `slurredFrom` in the sound package's music/director.ts. */
void slur(Note& n, const std::vector<Note>& bar, const std::vector<Note>* before, double beatsPerBar) {
  if (n.vel >= 1) return;
  std::vector<const Note*> ending;
  bool alone = true;
  for (const Note& o : bar) {
    if (&o == &n) continue;
    if (std::fabs(o.beat - n.beat) < 1e-3) alone = false;
    else if (std::fabs(o.beat + o.dur - n.beat) < 1e-3) ending.push_back(&o);
  }
  if (before)
    for (const Note& o : *before)
      if (std::fabs(o.beat + o.dur - beatsPerBar - n.beat) < 1e-3) ending.push_back(&o);
  if (!alone || ending.size() != 1 || ending[0]->pitch == n.pitch) return;
  n.slurred = true;
  n.slur = float(ending[0]->pitch - n.pitch);
}

void writeWav(const char* path, const std::vector<float>& l, const std::vector<float>& r, int rate) {
  FILE* f = std::fopen(path, "wb");
  if (!f) {
    std::perror(path);
    std::exit(1);
  }
  const uint32_t frames = uint32_t(l.size()), bytes = frames * 4;
  const auto u32 = [&](uint32_t v) { std::fwrite(&v, 4, 1, f); };
  const auto u16 = [&](uint16_t v) { std::fwrite(&v, 2, 1, f); };
  std::fwrite("RIFF", 1, 4, f), u32(36 + bytes), std::fwrite("WAVEfmt ", 1, 8, f);
  u32(16), u16(1), u16(2), u32(uint32_t(rate)), u32(uint32_t(rate) * 4), u16(4), u16(16);
  std::fwrite("data", 1, 4, f), u32(bytes);
  for (uint32_t i = 0; i < frames; i++) {
    for (const float v : {l[i], r[i]}) u16(uint16_t(int16_t(std::lround(std::min(std::max(v, -1.0f), 1.0f) * 32767))));
  }
  std::fclose(f);
}

} // namespace

int main(int argc, char** argv) {
  const Band* band = nullptr;
  for (const Band* b : bands())
    if (argc > 1 && !std::strcmp(b->id, argv[1])) band = b;
  if (!band || argc < 3) {
    std::printf("usage: band-render <band> out.wav [--keys] [--rate hz] [--hall seed] [--seed seed]\nbands:");
    for (const Band* b : bands()) std::printf(" %s", b->id);
    std::printf("\n");
    return 1;
  }
  if (!band->audition) {
    std::printf("%s has no audition\n", band->id);
    return 1;
  }
  bool keys = false;
  int rate = 44100;
  uint32_t hallSeed = 0, noteSeed = 0;
  for (int i = 3; i < argc; i++) {
    if (!std::strcmp(argv[i], "--keys")) keys = true;
    if (!std::strcmp(argv[i], "--rate") && i + 1 < argc) rate = std::atoi(argv[++i]);
    if (!std::strcmp(argv[i], "--hall") && i + 1 < argc) hallSeed = uint32_t(std::atoi(argv[++i]));
    if (!std::strcmp(argv[i], "--seed") && i + 1 < argc) noteSeed = uint32_t(std::atoi(argv[++i]));
  }
  const double beatsPerBar = band->auditionBeats;
  const double beat = 60 / band->auditionTempo, slot = kSlotBars * beatsPerBar * beat;
  const int slotFrames = int(std::lround(slot * rate)), tail = 4 * rate;
  std::vector<float> left(size_t(slotFrames) * size_t(band->voices) + size_t(tail), 0.0f), right(left.size(), 0.0f);

  for (int id = 0; id < band->voices; id++) {
    Engine engine;
    Controls c;
    c.voice = id;
    c.tempo = float(band->auditionTempo);
    engine.set(c);
    engine.prepare(*band, rate, hallSeed);
    if (noteSeed) engine.seed(noteSeed + uint32_t(id) * 7919u);

    // Every note and release of the voice's two bars, in order.
    struct Event {
      double t;
      bool on;
      Note n;
    };
    std::vector<Event> events;
    auto bars = parse(band->audition[id]);
    for (size_t b = 0; b < bars.size(); b++) {
      for (Note& n : bars[b]) {
        slur(n, bars[b], b > 0 ? &bars[b - 1] : nullptr, beatsPerBar);
        const double t = (double(b) * beatsPerBar + n.beat) * beat;
        events.push_back({t, true, n});
        // The game's MIDI export ends a note a tick (1/480 of a beat) early, so joined notes don't overlap.
        if (keys) events.push_back({t + n.dur * beat - beat / 480, false, n});
      }
    }
    std::stable_sort(events.begin(), events.end(), [](const Event& a, const Event& b) { return a.t < b.t; });

    // The slot, and as much of the tail as is left in the file: a voice rings on under the next one's slot in the game too.
    const size_t base = size_t(id) * size_t(slotFrames);
    const int frames = slotFrames + tail;
    std::vector<float> l(static_cast<size_t>(frames), 0.0f), r(static_cast<size_t>(frames), 0.0f);
    int at = 0;
    for (size_t e = 0; e <= events.size(); e++) {
      const int until = e < events.size() ? std::min(frames, int(std::lround(events[e].t * rate))) : frames;
      if (until > at) engine.render(l.data() + at, r.data() + at, until - at), at = until;
      if (e == events.size()) break;
      const Note& n = events[e].n;
      if (!keys) {
        Shot s;
        s.f = hz(float(n.pitch));
        s.dyn = n.vel;
        s.vel = n.vel;
        s.slurred = n.slurred;
        s.slur = n.slur;
        s.dur = n.dur * beat;
        engine.play(s);
      } else if (events[e].on) {
        // Chords are flagged as the plugin flags them: another note starts at the same moment.
        bool chord = false;
        for (const Event& o : events) chord |= o.on && &o != &events[e] && std::fabs(o.t - events[e].t) < 1e-4;
        engine.noteOn(n.pitch, int(std::lround(std::sqrt(n.vel) * 127)), chord);
      } else {
        engine.noteOff(n.pitch);
      }
    }
    for (int i = 0; i < frames && base + size_t(i) < left.size(); i++) {
      left[base + size_t(i)] += l[size_t(i)];
      right[base + size_t(i)] += r[size_t(i)];
    }
    std::printf("%6.1f s  %s\n", id * slot, band->info[id].id);
  }
  writeWav(argv[2], left, right, rate);
  return 0;
}
