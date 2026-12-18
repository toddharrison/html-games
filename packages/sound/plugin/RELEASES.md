# Bandstand releases

<!-- What stands here, above the first version, opens every release's notes. Each version below is
`## X.Y.Z: a headline` (the headline goes in the release's title) and what is new in it, written for
whoever uses the plugin. Releasing is in README.md. -->

Bandstand is the instruments of the games at https://toddharrison.github.io/html-games/ as a plugin for a DAW: a VST3 for Windows and macOS, and an Audio Unit for macOS. Pick an instrument, play it from a MIDI track, and it sounds as it does in the game: the same patch, in the same seat, through the same hall. It has three bands so far: Behemoth Protocol's battle orchestra (sixteen instruments), Don't Be a Deadhead's four players, and Snowline's two voices.

This is an early build. It has been measured against the games' own sound and passes its own checks on both systems.

## 0.2.2: the composer's revised parts

- **Behemoth Protocol's Part list follows the revised score.** *PART* lists thirteen parts it didn't have: a siege tank alarm in each of the five battle pieces, a high harmony in *Advance* and *Whiteout*, and new last stand parts in *Advance* and *Foundry*, among others.
- **Levels and note lengths as the game now plays them.** Picking a part that was already listed sets the level and note length the revised score gives it, where those changed (*Foundry*'s snare and *Ashes*' brass are a little louder; many parts' notes are shorter or longer).

No instrument has changed, and a session saved with 0.2.1 loads unchanged.

## 0.2.1: Juggernaut in the Part list

- **Behemoth Protocol's sixth piece.** *PART* now lists *Juggernaut*, the piece that plays when the Monolith hunts the Behemoth, with every part of it, beside the five battle pieces.

No instrument has changed, and a session saved with 0.2.0 loads unchanged.

## 0.2.0: set a track up as a part

- **Set a track up as a part of a piece.** *PART*, at the top right of the window, lists Behemoth Protocol's five battle pieces and every part of each. Picking one chooses the instrument and sets its level and note length as the game's score has them.
- **The instrument list follows a click.** Clicking an instrument or a band used to show only after the window was closed and opened again.

A session saved with the first build loads unchanged.
