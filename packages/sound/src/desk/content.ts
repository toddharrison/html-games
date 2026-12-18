// What a game brings to the sound desk: its pieces, the band they play through, the tables of settings
// its sound is made from, and the things that happen in it that the music answers (a hit, a boss, an
// ending). The desk itself (`desk.ts`, `ui.ts`) knows no game.

import type { MusicInput } from '../music/director.ts';
import type { Band } from '../music/engine.ts';
import type { Piece } from '../music/score.ts';
import type { Desk } from './desk.ts';

export interface DeskPiece<Voice extends string> {
  id: string;
  /** Its name on the desk, and a line about it (where the game plays it). */
  label: string;
  note?: string;
  /** As the game ships it. The desk never changes it. */
  piece: Piece<Voice>;
}

/** A slider's range: least, most, and step. */
export type Range = readonly [min: number, max: number, step?: number];

/** A table of the game's settings (`Settings`): numbers and switches, edited in place. */
export interface DeskTable {
  /** Its name in a saved session. */
  id: string;
  label: string;
  hint?: string;
  root: object;
  /**
   * What a change takes to be heard. `note` (the default): nothing, it is read for every note or bar.
   * `retune`: the engine eases to it (a seat, the bus). `rebuild`: it is built once, so a new engine
   * takes over from the next bar (an insert, the hall).
   */
  takes?: 'note' | 'retune' | 'rebuild';
  /** Sliders' ranges, by a setting's whole path or its last name (`pan`). One with none gets a range from its default. */
  ranges?: Record<string, Range>;
}

/** Something the desk's user can do that is the game's own. */
export type DeskControl<Voice extends string> =
  | { kind: 'button'; label: string; hint?: string; press(desk: Desk<Voice>): void }
  | { kind: 'slider'; label: string; hint?: string; min: number; max: number; step: number; value: number; show?(value: number): string; set(desk: Desk<Voice>, value: number): void }
  | { kind: 'toggle'; label: string; hint?: string; value: boolean; set(desk: Desk<Voice>, on: boolean): void };

export interface DeskSection<Voice extends string> {
  title: string;
  hint?: string;
  controls: DeskControl<Voice>[];
}

/** A run of bars played from the top as the game would be telling it: the heat and themes of each bar, with whatever goes with them. */
export interface DeskScript<Voice extends string> {
  id: string;
  label: string;
  hint?: string;
  inputs: readonly MusicInput[];
  /** Called as the run starts. What it returns is called every frame with the seconds since the first downbeat (its sound effects, say). */
  start?(desk: Desk<Voice>): ((seconds: number) => void) | void;
}

/** An instrument's family, for its colour on the page. */
export type Family = 'strings' | 'brass' | 'percussion' | 'colour';

export interface DeskContent<Voice extends string> {
  /** The game's slug: what the desk keeps in the browser is under it (`<slug>/sound-desk`). */
  slug: string;
  title: string;
  pieces: DeskPiece<Voice>[];
  /** The band every piece plays through. Its numbers are read from the tables below, so a change is heard. */
  band: Band<Voice>;
  tables: DeskTable[];
  /** The voice a MIDI track new to the score plays on when its name says none of the band's (the band's first unless given). */
  newVoice?: Voice;
  family?(voice: Voice): Family;
  /** Each voice alone: a phrase in the score's notation, in 4/4, and the tempo to play them at. */
  audition?: { phrases: Partial<Record<Voice, string>>; tempo: number };
  /** How a bump of heat settles: the seconds it takes to fall to about a third, and the most bumps add up to. */
  bumps?(): { decay: number; most: number };
  /** The tempo the game would ask for, against the written one, asked once a bar. Without it the desk has a tempo slider of its own. */
  pace?(desk: Desk<Voice>): number;
  /**
   * The bytes of a sound file the shipped pieces' recordings play (a `Recording`'s `file`), or undefined
   * if the game has none of that name. Asked only for the piece on the stands, the first time its
   * recordings are wanted. A file of the same name the desk keeps (a session's) is played instead.
   */
  recordingFile?(file: string): Promise<ArrayBuffer | undefined>;
  /** The game's own controls, under the desk's. */
  sections?: DeskSection<Voice>[];
  scripts?: DeskScript<Voice>[];
  /** Ways out to the game itself with the session in it. */
  links?: { label: string; hint?: string; href(piece: string): string }[];
  /** Once there is sound (the first click that needs it): the game's own sound, into `desk.out`. */
  start?(desk: Desk<Voice>): void;
  /** Every frame while the page is open. */
  frame?(desk: Desk<Voice>): void;
}
