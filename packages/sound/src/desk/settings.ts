// The settings a desk can move: a game's own tables of numbers and switches (an instrument's attack, a
// seat's place, the hall's length), edited where they are, so whatever reads a table next gets the new
// value. Pure: no storage and no audio here. What was changed is kept as overrides by table and dotted
// path, which is what a saved session holds and what a game puts back before it plays.

export type SettingValue = number | boolean;

export interface Leaf {
  path: string;
  value: SettingValue;
}

/** What is changed from the tables as shipped: by table, then by dotted path. */
export type Overrides = Record<string, Record<string, SettingValue>>;

/** Every number and boolean under `root`, by dotted path (array items by index). An object reached twice is listed once. */
export function leaves(root: object): Leaf[] {
  const out: Leaf[] = [];
  const seen = new Set<object>();
  const walk = (o: object, prefix: string) => {
    if (seen.has(o)) return;
    seen.add(o);
    for (const [k, v] of Object.entries(o)) {
      const path = prefix ? `${prefix}.${k}` : k;
      if (typeof v === 'number' || typeof v === 'boolean') out.push({ path, value: v });
      else if (v && typeof v === 'object') walk(v, path);
    }
  };
  walk(root, '');
  return out;
}

function holder(root: object, path: string): { in: Record<string, unknown>; key: string } | null {
  const keys = path.split('.');
  const key = keys.pop()!;
  let o: unknown = root;
  for (const k of keys) o = o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined;
  return o && typeof o === 'object' ? { in: o as Record<string, unknown>, key } : null;
}

export class Settings {
  readonly tables: Record<string, object>;
  /** Each table's values as the game shipped them. */
  private readonly defaults: Record<string, Map<string, SettingValue>> = {};
  private changes: Overrides = {};

  /** Made before anything is changed: the tables as they are now are the defaults. */
  constructor(tables: Record<string, object>) {
    this.tables = tables;
    for (const [name, t] of Object.entries(tables)) this.defaults[name] = new Map(leaves(t).map((l) => [l.path, l.value]));
  }

  /** A table's settings as they stand, in the table's own order. */
  list(table: string): Leaf[] {
    const t = this.tables[table];
    return t ? leaves(t).filter((l) => this.defaults[table]!.has(l.path)) : [];
  }

  defaultOf(table: string, path: string): SettingValue | undefined {
    return this.defaults[table]?.get(path);
  }

  get(table: string, path: string): SettingValue | undefined {
    const t = this.tables[table];
    const h = t && holder(t, path);
    const v = h ? h.in[h.key] : undefined;
    return typeof v === 'number' || typeof v === 'boolean' ? v : undefined;
  }

  /** Sets one. False (and nothing changed) for a path the table doesn't have, or a value of another kind than its default. */
  set(table: string, path: string, value: SettingValue): boolean {
    const def = this.defaults[table]?.get(path);
    if (def === undefined || typeof def !== typeof value || (typeof value === 'number' && !Number.isFinite(value))) return false;
    const h = holder(this.tables[table]!, path);
    if (!h) return false;
    h.in[h.key] = value;
    const o = (this.changes[table] ??= {});
    if (value === def) delete o[path];
    else o[path] = value;
    if (Object.keys(o).length === 0) delete this.changes[table];
    return true;
  }

  /** The paths changed in a table, in the order they were changed. */
  changed(table: string): string[] {
    return Object.keys(this.changes[table] ?? {});
  }

  /** How many settings are changed, in every table. */
  count(): number {
    return Object.values(this.changes).reduce((n, o) => n + Object.keys(o).length, 0);
  }

  /** Back to the defaults: one setting, one table, or everything. */
  reset(table?: string, path?: string): void {
    for (const name of table ? [table] : Object.keys(this.changes)) {
      for (const p of path ? [path] : this.changed(name)) {
        const def = this.defaults[name]?.get(p);
        if (def !== undefined) this.set(name, p, def);
      }
    }
  }

  /** What is changed now: a copy, for a session to keep. */
  overrides(): Overrides {
    return Object.fromEntries(Object.entries(this.changes).map(([table, o]) => [table, { ...o }]));
  }

  /**
   * Everything back to its default, then these overrides on top (a saved session's). One whose table or
   * path the game no longer has, or whose kind has changed, is left out, and named in the list returned.
   */
  apply(overrides: unknown): string[] {
    this.reset();
    const dropped: string[] = [];
    if (!overrides || typeof overrides !== 'object') return dropped;
    for (const [table, paths] of Object.entries(overrides as Record<string, unknown>)) {
      if (!paths || typeof paths !== 'object') continue;
      for (const [path, value] of Object.entries(paths as Record<string, unknown>)) {
        if ((typeof value !== 'number' && typeof value !== 'boolean') || !this.set(table, path, value)) dropped.push(`${table}: ${path}`);
      }
    }
    return dropped;
  }
}
