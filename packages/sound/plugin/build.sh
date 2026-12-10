#!/bin/bash
# Builds Bandstand on macOS: a VST3, an Audio Unit, and a standalone app, in build/Bandstand_artefacts/.
#
#   ./build.sh              build
#   ./build.sh --install    build, and copy the plugins into ~/Library/Audio/Plug-Ins
#   ./build.sh --universal  build for Intel Macs too (takes twice as long)
#
# Needs Xcode's command line tools and git. CMake is used if installed (`brew install cmake`); if not,
# and `uvx` is, it is run from there without installing anything.
set -euo pipefail
cd "$(dirname "$0")"

JUCE_TAG=9.0.7
INSTALL=OFF
ARCHS=""
for arg in "$@"; do
  case "$arg" in
    --install) INSTALL=ON ;;
    --universal) ARCHS="-DCMAKE_OSX_ARCHITECTURES=arm64;x86_64" ;;
    *) echo "unknown option: $arg"; exit 1 ;;
  esac
done

if command -v cmake >/dev/null; then CMAKE=(cmake)
elif command -v uvx >/dev/null; then CMAKE=(uvx --from cmake cmake)
else echo "CMake is needed: brew install cmake"; exit 1
fi

if [ ! -f build/JUCE/CMakeLists.txt ]; then
  mkdir -p build
  git clone --depth 1 --branch "$JUCE_TAG" https://github.com/juce-framework/JUCE.git build/JUCE
fi

"${CMAKE[@]}" -S . -B build/cmake -DCMAKE_BUILD_TYPE=Release -DBANDSTAND_INSTALL=$INSTALL $ARCHS
"${CMAKE[@]}" --build build/cmake --config Release --parallel
# Opens the plugin just built, as a DAW does, and plays every voice of every band through it.
"${CMAKE[@]}" --build build/cmake --config Release --parallel --target bandstand-selftest
build/cmake/bandstand-selftest_artefacts/Release/bandstand-selftest --plugin build/cmake/Bandstand_artefacts/Release/VST3/Bandstand.vst3 | tail -3

echo
echo "Built:"
find build/cmake/Bandstand_artefacts -maxdepth 3 \( -name "*.vst3" -o -name "*.component" -o -name "*.app" \) -print
if [ "$INSTALL" = ON ]; then
  echo "Installed into ~/Library/Audio/Plug-Ins (VST3 and Components). Restart the DAW to see it."
fi
