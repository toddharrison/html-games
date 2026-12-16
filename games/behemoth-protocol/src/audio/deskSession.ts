import { browserRecordings, filesOf, revise, Settings, storedSession, type DeskSession } from '@html-games/sound/desk';
import { BAND } from './music/orchestra';
import type { Piece } from './music/score';
import { DESK_GAME, SOUND_TABLES } from './music/tables';

/**
 * The sound desk's session in the game (SPEC §11.4 "Music", FEATURES §13 "The sound desk"): with
 * `?desk` in the URL, a battle plays its music with what the desk (`sound.html`) last saved in this
 * browser: its settings on the sound's tables, each piece with its changed parts, and the recordings
 * that play along. Without the param nothing here runs, and the game is the game as shipped.
 */

let session: DeskSession | null | undefined;
/** What of the session couldn't be used: settings the game no longer has, parts a piece can't play. */
const problems: string[] = [];

/**
 * The session the desk has saved, its settings put onto the tables the first time it is asked for
 * (so: once a page load, before the first battle's music is made). Null if the desk has saved none.
 */
export function deskSession(): DeskSession | null {
  if (session !== undefined) return session;
  session = storedSession(DESK_GAME);
  if (session) for (const dropped of new Settings(SOUND_TABLES).apply(session.settings)) problems.push(`setting ${dropped} is not the game's`);
  return session;
}

/** A piece with the session's changes to it in. */
export function deskPiece(piece: Piece, from: DeskSession): Piece {
  // Said once, however many battles play the piece.
  const found: string[] = [];
  const revised = revise(piece, from.pieces[piece.id], { voices: Object.keys(BAND.seats), problems: found });
  for (const problem of found) if (!problems.includes(problem)) problems.push(problem);
  return revised;
}

/** The sounds of the session's recordings, by file, as each is read from the desk's store and decoded. */
const sounds = new Map<string, AudioBuffer>();
let asked = false;

/**
 * The session's recordings for a battle's music: the sound files the desk kept in this browser, decoded
 * the first time a battle asks. A recording joins the music on the bar after its sound is ready (the
 * player asks every bar), so the battle never waits for one.
 */
export function deskRecordings(ctx: BaseAudioContext, from: DeskSession): (file: string) => AudioBuffer | undefined {
  if (!asked) {
    asked = true;
    const store = browserRecordings(DESK_GAME);
    for (const { file } of filesOf(from)) {
      const lost = () => void problems.push(`recording ${file} is not in this browser, or can't be played`);
      if (!store) lost();
      else
        void store
          .get(file)
          // A copy: decoding takes the bytes it is given away.
          .then((bytes) => (bytes ? ctx.decodeAudioData(bytes.slice().buffer).then((sound) => void sounds.set(file, sound)) : lost()))
          .catch(lost);
    }
  }
  return (file) => sounds.get(file);
}

/** For the debug overlay: that the desk's session is playing, and how much of it couldn't be used. */
export function deskStatus(): string {
  if (!session) return 'DESK: NO SESSION SAVED';
  return `DESK${problems.length ? ` (${problems.length} NOT USED)` : ''}`;
}

/** What couldn't be used, for the browser's console. */
export const deskProblems = (): readonly string[] => problems;
