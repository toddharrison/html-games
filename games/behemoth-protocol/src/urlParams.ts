/**
 * URL params as a table of rows that parse themselves: a row names its key and says how the text the
 * address gives for that key (or its absence) becomes a typed value, so a table of rows is the one
 * place a param is declared, parsed, and typed. A row reads its own key and nothing else, so a whole
 * table can be read into one record keyed by param (`readUrlParams`).
 *
 * Nothing here names a game's own things: a game's rows add what it shows them with (its builder's
 * groups and controls) beside `key` and `parse`. The game's table is `params.ts` (`PARAM_DEFS`).
 */

/** One URL param: its key, and how the address's text for it becomes its value. */
export interface UrlParam<K extends string = string, T = unknown> {
  readonly key: K;
  /** The text the address gives for the key (the first, when it is given twice), or null when it is not there. */
  readonly parse: (text: string | null) => T;
}

/** What a table of rows reads to: one value a key, each of its row's type. */
export type UrlValues<Rows extends readonly UrlParam[]> = { -readonly [R in Rows[number] as R['key']]: ReturnType<R['parse']> };

/** One row's value in these params. */
export function readUrlParam<T>(row: UrlParam<string, T>, p: URLSearchParams): T {
  return row.parse(p.get(row.key));
}

/** The whole table read into one record keyed by param. */
export function readUrlParams<const Rows extends readonly UrlParam[]>(rows: Rows, p: URLSearchParams): UrlValues<Rows> {
  return Object.fromEntries(rows.map((row) => [row.key, readUrlParam(row, p)])) as UrlValues<Rows>;
}

// ── Parsers a row can take ─────────────────────────────────────────────────────────────────────

/** Present or not (`?god`): any value, or none, is present. */
export const flag = (text: string | null): boolean => text !== null;

/** One of these values exactly, else `otherwise` (absent, empty, and anything else alike). */
export function oneOf<const V extends string, const O = undefined>(values: readonly V[], otherwise?: O): (text: string | null) => V | NoInfer<O> {
  return (text) => values.find((v) => v === text) ?? (otherwise as O);
}

/** The values of this list that the text names, by commas (spaces round each ignored), in the list's order, each once. */
export function someOf<const V extends string>(values: readonly V[]): (text: string | null) => NoInfer<V>[] {
  return (text) => {
    const asked = (text ?? '').split(',').map((s) => s.trim());
    return values.filter((v) => asked.includes(v));
  };
}

/** The text by commas, each item trimmed; nothing (absent or empty) is none. */
export function list(text: string | null): string[] {
  return text ? text.split(',').map((x) => x.trim()) : [];
}

/**
 * `a:1,b:2` as a record of strings, by commas: each side of a colon trimmed, a pair without both sides
 * dropped, a key given twice taking the last, anything after a second colon ignored. Nothing (absent
 * or empty) is none.
 */
export function pairs(text: string | null): Record<string, string> {
  if (!text) return {};
  return Object.fromEntries(text.split(',').map((pair) => pair.split(':').map((x) => x.trim()) as [string, string]).filter(([k, v]) => k && v));
}

interface NumberRule<A, B> {
  /** The value when the key is not there (undefined if not given). */
  absent?: A;
  /** The value when the text is not a finite number, is under its range (unless `below` clamps), or is blank where `blank` says so (`absent`'s if not given). */
  bad?: B;
  /**
   * Blank text (empty, or nothing but spaces: `?seed=`, the bare `?seed`) reads as the key not given
   * (`absent`), unless this says it is bad, or 0 (`Number`'s reading) for a row whose bare key means something.
   */
  blank?: 'bad' | 'zero';
  /** Rounded down before the range is checked. */
  whole?: boolean;
  /** The least it can be; under it, bad, or the least with `below: 'clamp'`. */
  min?: number;
  below?: 'bad' | 'clamp';
  /** It must be over this (under or at it, bad). */
  over?: number;
  /** The most it can be; over it, the most. */
  max?: number;
}

/**
 * A number, as `Number` reads the text (so `0x10`, `1e3`, and spaces round it are numbers; blank text
 * is the key not given unless `blank` says), then rounded and held to its range by the rule.
 */
export function number<const A = undefined, const B = A>(rule: NumberRule<A, B>): (text: string | null) => number | NoInfer<A> | NoInfer<B> {
  const absent = rule.absent as A;
  const bad = ('bad' in rule ? rule.bad : rule.absent) as B;
  return (text) => {
    if (text === null || (text.trim() === '' && rule.blank === undefined)) return absent;
    if (rule.blank === 'bad' && text.trim() === '') return bad;
    let n = Number(text);
    if (rule.whole) n = Math.floor(n);
    if (!Number.isFinite(n)) return bad;
    if (rule.over !== undefined && !(n > rule.over)) return bad;
    if (rule.min !== undefined) {
      if (rule.below === 'clamp') n = Math.max(rule.min, n);
      else if (n < rule.min) return bad;
    }
    return rule.max !== undefined ? Math.min(rule.max, n) : n;
  };
}
