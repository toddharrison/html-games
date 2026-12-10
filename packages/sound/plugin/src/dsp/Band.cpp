#include "Band.h"

#include <algorithm>
#include <cstring>

namespace snd {

namespace {
std::vector<const Band*>& all() {
  static std::vector<const Band*> list;
  return list;
}
} // namespace

BandEntry::BandEntry(const Band& band) {
  auto& list = all();
  // In order of id whatever order the files were linked in, so a voice keeps its place in the list.
  list.insert(std::upper_bound(list.begin(), list.end(), &band, [](const Band* a, const Band* b) { return std::strcmp(a->id, b->id) < 0; }), &band);
}

const std::vector<const Band*>& bands() { return all(); }

} // namespace snd
