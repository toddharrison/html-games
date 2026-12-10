# Bandstand: the games' own instruments as a VST3 (and, on a Mac, an Audio Unit) for a DAW.
# Build it with ./build.sh (macOS) or .\build.ps1 (Windows): they fetch JUCE and run this. See README.md.

cmake_minimum_required(VERSION 3.22)

# Before project(): the oldest macOS the plugin loads on, and a C runtime linked in on Windows, so the
# plugin needs nothing installed beside it.
set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "")
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE Release CACHE STRING "" FORCE)
endif()

project(Bandstand VERSION 0.1.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(BANDSTAND_INSTALL "Copy the built plugins into this user's plug-in folders" OFF)
set(JUCE_PATH "${CMAKE_CURRENT_SOURCE_DIR}/build/JUCE" CACHE PATH "A checkout of JUCE (the build scripts put one here)")

# --- The sound: portable C++, no framework. ---------------------------------------------------

# Every band the games have: games/<slug>/band/*.cpp, each adding itself with a BandEntry. An object
# library, so no band is dropped by the linker for being named nowhere.
get_filename_component(REPO "${CMAKE_CURRENT_SOURCE_DIR}/../../.." ABSOLUTE)
file(GLOB BANDS CONFIGURE_DEPENDS "${REPO}/games/*/band/*.cpp")
if(NOT BANDS)
  message(WARNING "No band found in ${REPO}/games/*/band: the plugin will have no voices.")
endif()

add_library(bandstand_dsp OBJECT
  src/dsp/Band.cpp
  src/dsp/Bus.cpp
  src/dsp/Engine.cpp
  src/dsp/Primitives.cpp
  ${BANDS})
target_include_directories(bandstand_dsp PUBLIC src/dsp)
set_target_properties(bandstand_dsp PROPERTIES POSITION_INDEPENDENT_CODE ON)
# No fast-math: the port was measured against the games' renders with exact arithmetic.
if(MSVC)
  target_compile_options(bandstand_dsp PRIVATE /W4)
else()
  target_compile_options(bandstand_dsp PRIVATE -Wall -Wextra -Wpedantic)
endif()

# Plays a band's audition to a WAV, to measure against the game's own render (README, "Checking a band").
add_executable(band-render tools/render.cpp)
target_link_libraries(band-render PRIVATE bandstand_dsp)

# --- The plugin. ------------------------------------------------------------------------------

if(NOT EXISTS "${JUCE_PATH}/CMakeLists.txt")
  message(STATUS "No JUCE at ${JUCE_PATH}: building band-render only. The build scripts fetch JUCE.")
  return()
endif()
add_subdirectory("${JUCE_PATH}" juce EXCLUDE_FROM_ALL)

if(APPLE)
  # GarageBand and Logic load only Audio Units.
  set(FORMATS VST3 AU Standalone)
else()
  set(FORMATS VST3 Standalone)
endif()

juce_add_plugin(Bandstand
  PRODUCT_NAME "Bandstand"
  COMPANY_NAME "html-games"
  BUNDLE_ID "io.github.toddharrison.html-games.bandstand"
  # Four characters each. GarageBand wants the first upper-case and the rest lower-case.
  PLUGIN_MANUFACTURER_CODE Htmg
  PLUGIN_CODE Bnds
  FORMATS ${FORMATS}
  IS_SYNTH TRUE
  NEEDS_MIDI_INPUT TRUE
  NEEDS_MIDI_OUTPUT FALSE
  IS_MIDI_EFFECT FALSE
  EDITOR_WANTS_KEYBOARD_FOCUS FALSE
  VST3_CATEGORIES Instrument Synth
  AU_MAIN_TYPE kAudioUnitType_MusicDevice
  COPY_PLUGIN_AFTER_BUILD ${BANDSTAND_INSTALL}
  NEEDS_WEB_BROWSER FALSE
  NEEDS_CURL FALSE)

target_sources(Bandstand PRIVATE src/plugin/Processor.cpp src/plugin/Editor.cpp)
target_compile_definitions(Bandstand PUBLIC
  JUCE_WEB_BROWSER=0
  JUCE_USE_CURL=0
  JUCE_VST3_CAN_REPLACE_VST2=0)
target_link_libraries(Bandstand
  PRIVATE bandstand_dsp juce::juce_audio_utils
  PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)

# Draws the control window to a PNG without opening it: for looking at a change to the window.
juce_add_console_app(bandstand-snapshot PRODUCT_NAME "bandstand-snapshot")
target_sources(bandstand-snapshot PRIVATE tools/snapshot.cpp src/plugin/Processor.cpp src/plugin/Editor.cpp)
target_compile_definitions(bandstand-snapshot PRIVATE JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_MODAL_LOOPS_PERMITTED=1 JucePlugin_Build_Standalone=1)
target_link_libraries(bandstand-snapshot PRIVATE bandstand_dsp juce::juce_audio_utils juce::juce_recommended_config_flags)
set_target_properties(bandstand-snapshot PROPERTIES EXCLUDE_FROM_ALL TRUE)

# Plays every voice through the processor as a host would, and reports its level and its cost.
juce_add_console_app(bandstand-selftest PRODUCT_NAME "bandstand-selftest")
target_sources(bandstand-selftest PRIVATE tools/selftest.cpp src/plugin/Processor.cpp src/plugin/Editor.cpp)
target_compile_definitions(bandstand-selftest PRIVATE JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JucePlugin_Build_Standalone=1)
target_link_libraries(bandstand-selftest PRIVATE bandstand_dsp juce::juce_audio_utils juce::juce_recommended_config_flags)
set_target_properties(bandstand-selftest PROPERTIES EXCLUDE_FROM_ALL TRUE)
