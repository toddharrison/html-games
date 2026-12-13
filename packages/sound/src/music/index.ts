// Music: scores as data, a director that plans each bar from the game's state, a bus of instruments
// the game supplies, and a player that keeps the bars coming (docs/FEATURES.md §18–§21).
// Imported as `@html-games/sound/music`.

export { barEvents, Director, HOLD_BARS, levelFor, timeline, type BarPlan, type MusicInput, type NoteEvent, type StingerPlay } from './director.ts';
export { MusicEngine, type Band, type Duck, type Instrument, type Seat, type Shot } from './engine.ts';
export { chain, echo, ensemble, eq, lean, type EqBand, type Insert } from './inserts.ts';
export { bandParts, layout, LOOP, partsTable, pieceMidi, readPieceMidi, readTrackName, titleOf, trackName, type Layout, type Part, type PartRead, type PieceRead, type Section } from './exchange.ts';
export { encodeMidi, readMidi, vlq, writeMidi, type GmVoice, type MidiFile, type MidiNote, type MidiTrack } from './midi.ts';
export { filter, hit, hz, osc, phased, tune, vibrato, wave } from './patch.ts';
export { MusicPlayer, type PlannedBar } from './player.ts';
export { barSeconds, dynamicOf, layer, midi, notate, parse, pitchName, rebar, transpose, velocityOf, voicesOf, type Layer, type Note, type Piece, type Stinger, type Theme } from './score.ts';
