import { MAX_LIGHTS, MAX_LINES, type OpenLight, type OpenLine } from '@html-games/light/webgl';
import { LIGHT } from '../../content/tuning';

/**
 * No light pops (SPEC §11.5 "The lights"; docs/features/12-battle-lights.md "The battle's own lights,
 * and no light that pops"): the one path every light and line goes through on its way to the
 * layer. Each is offered with a name it keeps from frame to frame, in the order the battle ranks
 * them, and the path hands on what the layer can take, easing each one's *place* (its share of its
 * own strength) and its *shade* (how much of its shadow it throws, the package's `shade`) toward
 * what the ranking wants by no more than a frame's share of `LIGHT.fade.seconds`. A light that
 * loses its place or its shadow to another, or whose source ends, eases out; one that gains them
 * eases in. Only a flash may come in at full, in its own first frame (and a light that comes up from
 * nothing by itself, a fire's, takes its place at once). No Phaser here.
 *
 * Places: the layer keeps 32 lights (`MAX_LIGHTS`) and 8 lines (`MAX_LINES`), and the path never
 * hands it more, so the package never cuts one. Of the 32, `LIGHT.fade.flashes` are kept for
 * flashes: lights that are not flashes take at most the rest, the first in the order offered, and a
 * flash takes whatever room is free (one that finds none is not lit at all, which is no pop). The
 * lines are the strongest beams, one already handed keeping its place until another is
 * `LIGHT.fade.keep` times stronger. A newcomer that is wanted waits for room while one that is no
 * longer wanted eases out.
 *
 * Shadows: of the lights and lines handed and wanted, those that ask (`cast`) are ranked by it, the
 * lowest first (ties in the order offered, lights before lines), and the first `cap` are given a
 * shadow; the rest's shade eases to nothing. So at rest no more than `cap` throw one, and only while
 * one eases out as another comes in do more, for the fade's length; the layer is handed a `casters`
 * never smaller than how many it is asked to shade.
 *
 * The first frame after the path is made or cleared (a battle's start, the light coming back from
 * off) has nothing before it to pop from: everything starts where the ranking wants it.
 */

/** A light or a line offered to the layer this frame. */
export interface Offer<T> {
  /** Its name from frame to frame: one name, one light. */
  key: string;
  light: T;
  /** A flash: it may come in at full in its own first frame, it is gone the frame its source is (its strength its source's own), and it takes the places kept for flashes. */
  flash?: boolean;
  /**
   * It comes up from nothing and goes down to nothing by itself (a fire's light): like a flash it
   * takes its place at once in its first frame and is gone the frame its source is, but it shares
   * the places that are not kept for flashes. Else the fade eases it in and out.
   */
  own?: boolean;
  /** Its claim on a shadow, the lowest first; left out, it never throws one. */
  cast?: number;
}

/** What the path hands the layer: the lights and lines, how many may throw shadows, and each one's name, in the same order (for the tests and the table). */
export interface Handed {
  lights: OpenLight[];
  lines: OpenLine[];
  casters: number;
  keys: { lights: string[]; lines: string[] };
}

interface State<T> {
  light: T;
  cast: number | undefined;
  flash: boolean;
  /** A flash, or a light that comes and goes by itself: in at full on its first frame, gone with its source. */
  own: boolean;
  place: number;
  shade: number;
  /** Offered this frame, and wanted (in its place). */
  here: boolean;
  want: boolean;
  /** Came in this frame, and how (at full: a flash's first frame, or the path's first). */
  fresh: 'full' | 'eased' | null;
  order: number;
}

const toward = (v: number, goal: number, step: number) => (goal > v ? Math.min(goal, v + step) : Math.max(goal, v - step));

export class Fade {
  private readonly lights = new Map<string, State<OpenLight>>();
  private readonly lines = new Map<string, State<OpenLine>>();
  /** What was offered last frame: a flash not among it is on its own first frame. */
  private offered = new Set<string>();
  private first = true;

  /** Forget everything (the light is not worked at off): the next frame starts where the ranking wants. */
  clear(): void {
    this.lights.clear();
    this.lines.clear();
    this.offered.clear();
    this.first = true;
  }

  /** A light's or a line's place and shade now (undefined: not handed). */
  stateOf(key: string): { place: number; shade: number } | undefined {
    const s = this.lights.get(key) ?? this.lines.get(key);
    return s && { place: s.place, shade: s.shade };
  }

  /** `dt` seconds on: what of `lights` and `lines` (each in the battle's order) is handed, with `cap` lights and lines at most throwing shadows at rest. */
  hand(dt: number, lights: readonly Offer<OpenLight>[], lines: readonly Offer<OpenLine>[], cap: number): Handed {
    const F = LIGHT.fade;
    const step = dt / F.seconds;
    // The lines: the strongest beams, one already handed holding its place against a newcomer until that one is `keep` times stronger.
    const ranked = lines
      .map((o, i) => ({ o, i, by: o.light.strength * (this.lines.has(o.key) ? F.keep : 1) }))
      .sort((a, b) => b.by - a.by || a.i - b.i)
      .map(({ o }) => o);
    const wantLine = new Set(ranked.slice(0, MAX_LINES).map((o) => o.key));
    this.pool(this.lines, ranked, (o) => wantLine.has(o.key), MAX_LINES, 0, step);
    // The lights: in the order offered, the first of those that are not flashes, and every flash, as room allows.
    const held = lights.filter((o) => !o.flash).slice(0, MAX_LIGHTS - F.flashes);
    const wantLight = new Set([...held.map((o) => o.key), ...lights.filter((o) => o.flash).map((o) => o.key)]);
    this.pool(this.lights, lights, (o) => wantLight.has(o.key), MAX_LIGHTS, F.flashes, step);

    // The shadows: of what is handed and wanted, those that ask, by their claim; the first `cap` are given one.
    const claims = [...this.lights.values(), ...this.lines.values()]
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => s.here && s.want && s.cast !== undefined)
      .sort((a, b) => a.s.cast! - b.s.cast! || a.s.order - b.s.order || a.i - b.i);
    const given = new Set(claims.slice(0, Math.max(0, cap)).map(({ s }) => s));
    for (const s of [...this.lights.values(), ...this.lines.values()]) {
      const goal = given.has(s) ? 1 : 0;
      s.shade = s.fresh === 'full' ? goal : toward(s.fresh === 'eased' ? 0 : s.shade, goal, step);
    }
    this.offered = new Set([...lights, ...lines].map((o) => o.key));
    this.first = false;

    const out = <T extends OpenLight | OpenLine>(states: Map<string, State<T>>) => {
      const list = [...states].sort(([, a], [, b]) => a.order - b.order);
      return {
        keys: list.map(([key]) => key),
        lights: list.map(([, s]): T => {
          const { shade: _, ...light } = s.light;
          // A shade of 1 is the package's own default: left out, as it is for a light that throws none.
          return { ...light, strength: light.strength * s.place, shadows: s.shade > 0, ...(s.shade > 0 && s.shade < 1 ? { shade: s.shade } : {}) } as T;
        }),
      };
    };
    const ls = out(this.lights);
    const ln = out(this.lines);
    const shading = [...ls.lights, ...ln.lights].filter((l) => l.shadows).length;
    return { lights: ls.lights, lines: ln.lights, casters: Math.max(cap, shading), keys: { lights: ls.keys, lines: ln.keys } };
  }

  /**
   * One kind's places: what is offered takes its state's light and order; a flash (or a light that
   * comes and goes by itself) whose source has gone goes with it; a newcomer that is wanted comes in while there is room (`size`, of which the
   * last `reserve` only for flashes); and every place eases toward 1 if wanted and offered, else
   * toward nothing, going when it gets there.
   */
  private pool<T extends OpenLight | OpenLine>(states: Map<string, State<T>>, offers: readonly Offer<T>[], want: (o: Offer<T>) => boolean, size: number, reserve: number, step: number): void {
    for (const s of states.values()) [s.here, s.want, s.fresh] = [false, false, null];
    for (const [i, o] of offers.entries()) {
      const s = states.get(o.key);
      if (!s) continue;
      [s.light, s.cast, s.here, s.want, s.order] = [o.light, o.cast, true, want(o), i];
    }
    for (const [key, s] of states) if (!s.here && s.own) states.delete(key);
    let all = states.size;
    let held = [...states.values()].filter((s) => !s.flash).length;
    for (const [i, o] of offers.entries()) {
      if (states.has(o.key) || !want(o)) continue;
      const flash = !!o.flash;
      if (all >= size || (!flash && held >= size - reserve)) continue;
      all++;
      if (!flash) held++;
      const own = flash || !!o.own;
      const full = this.first || (own && !this.offered.has(o.key));
      states.set(o.key, { light: o.light, cast: o.cast, flash, own, place: full ? 1 : 0, shade: 0, here: true, want: true, fresh: full ? 'full' : 'eased', order: i });
    }
    for (const [key, s] of states) {
      const goal = s.here && s.want ? 1 : 0;
      if (s.fresh !== 'full') s.place = toward(s.place, goal, step);
      // Gone from what was offered: last in the order, where it was.
      if (!s.here) s.order += offers.length;
      if (s.place <= 0 && goal === 0) states.delete(key);
    }
  }
}
