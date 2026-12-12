// The save envelope (Deadhead's `sim/save.ts`, made generic): a game's name, its save schema, and the build that
// wrote it, with the game's own fields beside them in one JSON text. Before 1.0 a game refuses a save of another
// schema rather than migrating it, so opening one only says which way it differs. What the fields are, which of
// them must be there, and what is left out of them to be rebuilt are the game's. Pure: the game's page stores it.

/** What every save says of itself: whose it is, the shape of what it holds, and the build that wrote it. */
export interface SaveHeader {
  game: string;
  /** The game's save schema, a whole number: a save is opened only by the schema that wrote it. */
  schema: number;
  version: string;
}

/** Why a text was not opened. */
export type Refusal =
  | { ok: false; why: 'notSave' }
  | { ok: false; why: 'otherGame'; game: string }
  | { ok: false; why: 'older' | 'newer'; version: string };

/** A save opened: the version that wrote it, and its fields, for the game to check (any may be missing). */
export type Opened<T> = { ok: true; version: string; fields: Partial<T> } | Refusal;

/** The fields may not carry the header's names. */
type NoHeader = { game?: never; schema?: never; version?: never };

/** A save as text: the header, then the fields, as one JSON object. */
export function sealEnvelope<T extends object & NoHeader>(header: SaveHeader, fields: T): string {
  return JSON.stringify({ game: header.game, schema: header.schema, version: header.version, ...fields });
}

/** Open a save written by `sealEnvelope`, if it is this game's and this schema's. */
export function openEnvelope<T extends object>(text: string, game: string, schema: number): Opened<T> {
  let r: unknown;
  try {
    r = JSON.parse(text);
  } catch {
    return { ok: false, why: 'notSave' };
  }
  if (r === null || typeof r !== 'object' || Array.isArray(r)) return { ok: false, why: 'notSave' };
  const { game: its, schema: itsSchema, version, ...fields } = r as Record<string, unknown>;
  if (typeof its !== 'string') return { ok: false, why: 'notSave' };
  if (its !== game) return { ok: false, why: 'otherGame', game: its };
  if (!Number.isInteger(itsSchema) || typeof version !== 'string') return { ok: false, why: 'notSave' };
  if ((itsSchema as number) < schema) return { ok: false, why: 'older', version };
  if ((itsSchema as number) > schema) return { ok: false, why: 'newer', version };
  return { ok: true, version, fields: fields as Partial<T> };
}
