// The run's save (SPEC 4.7, 18.7), in `@html-games/core`'s envelope: the game, this schema, the edition that wrote
// it (passed in: the sim has no build stamp), the state, the command record, and the player's pencilled guesses
// (the page's, never the sim's: they ride along here and nothing in sim/ reads them). Pure: platform/saves.ts
// stores it and makes it a file.
//
// Left out, because the seed rebuilds it: the grid's cells (only those that differ from `madeCells(seed)` are kept,
// as index and kind), the site, and the dealt cores, modifiers, feeds, and pairings. Everything else is kept as it is, a field added
// later included, so a field nobody here has heard of is carried, not dropped. Loading makes a new game from the
// setup and takes from it only those three things.
//
// Before 1.0 a save of another schema is refused, never migrated (SPEC 18.7): raise SCHEMA with any change to the
// state's shape that an older save can't be read into, and with any change to what a seed makes.

import { openEnvelope, sealEnvelope } from '@html-games/core';
import type { Laws } from './laws.ts';
import { madeCells } from './made.ts';
import { newGame } from './newGame.ts';
import type { GameState, Recorded } from './state.ts';
import type { World } from './world.ts';

export const GAME = 'results-may-vary';
export const SCHEMA = 5;

/** The player's pencilled guesses for this run: a kind (its look) → the principle or modifier id pencilled. */
export type Guesses = Record<string, string>;

/** The state as saved: the world without its cells and site, `changed` instead; the deal without what the seed deals. */
type SavedState = Omit<GameState, 'world' | 'laws'> & {
  world: Omit<World, 'cells' | 'site'> & {
    /** The cells play changed, as pairs: index, kind, index, kind, ... in index order. */
    changed: number[];
  };
  laws: Omit<Laws, 'cores' | 'mods' | 'feeds' | 'pairings'>;
};

interface SaveFields {
  state: SavedState;
  record: Recorded[];
  guesses: Guesses;
}

/** A save read: the run, or a text key (and its slots) saying why it was refused. */
export type Loaded =
  | { ok: true; state: GameState; record: Recorded[]; guesses: Guesses; version: string }
  | { ok: false; key: string; slots: Record<string, string> };

/** The run as save text. `version` is the edition (platform/version.ts `VERSION`). */
export function writeSave(s: GameState, record: readonly Recorded[], guesses: Guesses, version: string): string {
  const { cells, site: _site, ...world } = s.world;
  const { cores: _cores, mods: _mods, feeds: _feeds, pairings: _pairings, ...laws } = s.laws;
  const made = madeCells(s.setup.seed);
  const changed: number[] = [];
  for (let i = 0; i < cells.length; i++) if (cells[i] !== made[i]) changed.push(i, cells[i]!);
  const state: SavedState = { ...s, world: { ...world, changed }, laws };
  return sealEnvelope({ game: GAME, schema: SCHEMA, version }, { state, record: [...record], guesses: { ...guesses } });
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Does this look like a saved state: its setup, its world's changed cells, its deal? */
function savedState(v: unknown): v is SavedState {
  if (!isObject(v) || !isObject(v.setup) || typeof v.setup.seed !== 'string' || typeof v.setup.applicant !== 'string') return false;
  if (!isObject(v.world) || !Array.isArray(v.world.changed) || v.world.changed.length % 2 !== 0) return false;
  return isObject(v.laws);
}

const notSave: Loaded = { ok: false, key: 'save.refused.notSave', slots: {} };

/** Read save text (from the store or a file): the run as it was saved, or why it is refused. */
export function readSave(text: string): Loaded {
  const o = openEnvelope<SaveFields>(text, GAME, SCHEMA);
  if (!o.ok) {
    if (o.why === 'otherGame') return { ok: false, key: 'save.refused.otherGame', slots: { game: o.game } };
    if (o.why === 'older' || o.why === 'newer') return { ok: false, key: `save.refused.${o.why}`, slots: { version: o.version } };
    return notSave;
  }
  const { state, record, guesses } = o.fields;
  if (!savedState(state) || !Array.isArray(record) || !isObject(guesses)) return notSave;
  if (!Object.values(guesses).every((g) => typeof g === 'string')) return notSave;

  const made = newGame(state.setup);
  const { changed, ...world } = state.world;
  const cells = made.world.cells;
  for (let i = 0; i < changed.length; i += 2) cells[changed[i]!] = changed[i + 1]!;
  const s: GameState = {
    ...state,
    world: { ...world, cells, site: made.world.site },
    laws: { ...state.laws, cores: made.laws.cores, mods: made.laws.mods, feeds: made.laws.feeds, pairings: made.laws.pairings },
  };
  return { ok: true, state: s, record, guesses, version: o.version };
}
