# Builds Bandstand on Windows: a VST3 and a standalone app, in build\cmake\Bandstand_artefacts\Release\.
#
#   .\build.ps1             build
#   .\build.ps1 -Install    build, and copy the VST3 into %CommonProgramFiles%\VST3 (run as administrator)
#
# Needs Visual Studio 2022 or later with "Desktop development with C++", CMake (it comes with Visual
# Studio; or `winget install Kitware.CMake`), and git.
param([switch]$Install)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$JuceTag = "9.0.7"
if (-not (Test-Path "build\JUCE\CMakeLists.txt")) {
  New-Item -ItemType Directory -Force build | Out-Null
  git clone --depth 1 --branch $JuceTag https://github.com/juce-framework/JUCE.git build\JUCE
  if ($LASTEXITCODE -ne 0) { throw "could not fetch JUCE" }
}

$installFlag = if ($Install) { "ON" } else { "OFF" }
cmake -S . -B build\cmake "-DBANDSTAND_INSTALL=$installFlag"
if ($LASTEXITCODE -ne 0) { throw "CMake could not configure the build" }
cmake --build build\cmake --config Release --parallel
if ($LASTEXITCODE -ne 0) { throw "the build failed" }
# Opens the plugin just built, as a DAW does, and plays every voice of every band through it.
cmake --build build\cmake --config Release --parallel --target bandstand-selftest
if ($LASTEXITCODE -ne 0) { throw "the self-test could not be built" }
build\cmake\bandstand-selftest_artefacts\Release\bandstand-selftest.exe --plugin build\cmake\Bandstand_artefacts\Release\VST3\Bandstand.vst3 | Select-Object -Last 3
if ($LASTEXITCODE -ne 0) { throw "the built plugin failed its self-test" }

Write-Host ""
Write-Host "Built:"
Get-ChildItem build\cmake\Bandstand_artefacts\Release -Recurse -Depth 2 -Include *.vst3, *.exe | ForEach-Object { Write-Host "  $($_.FullName)" }
if ($Install) { Write-Host "Installed into $env:CommonProgramFiles\VST3. Rescan plugins in the DAW to see it." }
else { Write-Host "To use it: copy the Bandstand.vst3 folder into $env:CommonProgramFiles\VST3 and rescan plugins in the DAW." }
