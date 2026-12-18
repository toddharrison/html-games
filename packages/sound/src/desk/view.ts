// What the desk's page works out before it draws: why the director is at the level it is at, what it
// would play if started now, a slider's range for a setting. Pure, so it is tested without a page.

import { Director, levelFor, type BarPlan, type MusicInput } from '../music/director.ts';
import type { Piece } from '../music/score.ts';
import { db } from '../stats.ts';
import type { DeskTable } from './content.ts';

/** An id as words: `siegeTank` → "Siege tank", `lowBrass` → "Low brass", `siegeTank.march` → "Siege tank march". */
export function words(id: string): string {
  const s = id
    .replace(/[._-]+/g, ' ')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A part's name under its group's heading: `siegeTank.march` under the siege tank is "March", a stinger's `arrival.0` is "Part 1". */
export function partWords(name: string, group?: string): string {
  if (!group || !name.startsWith(`${group}.`)) return words(name);
  const rest = name.slice(group.length + 1);
  return /^\d+$/.test(rest) ? `Part ${Number(rest) + 1}` : words(rest);
}

const two = (v: number) => v.toFixed(2);

/** Why a bar was planned at its level, in a sentence: the heat against the thresholds, a theme's floor, or the hold on the way down. */
export function explain(piece: Pick<Piece, 'thresholds' | 'themes'>, input: MusicInput, plan: BarPlan): string {
  const themes = input.themes.filter((id) => piece.themes[id]);
  const asked = levelFor(input.heat, piece.thresholds);
  const floor = Math.max(0, ...themes.map((id) => piece.themes[id]!.floor));
  const target = Math.max(asked, floor);
  if (plan.leaving.length) {
    return `Level ${plan.level}, for the last bar: the heat (${two(input.heat)}) asks for level ${target}, so ${plan.leaving.map((l) => words(l).toLowerCase()).join(', ')} fade${plan.leaving.length > 1 ? '' : 's'} out over this bar's second half, and the next is at level ${plan.level - 1}.`;
  }
  if (plan.level > target) {
    return `Level ${plan.level}, on its way down: the heat (${two(input.heat)}) asks for level ${target}. After a cooler bar the parts that are going fade out over the next, and the level drops on the bar after.`;
  }
  if (floor > asked) {
    const holder = themes.find((id) => piece.themes[id]!.floor === floor)!;
    return `Level ${plan.level}: ${words(holder).toLowerCase()} holds it there, whatever the heat (${two(input.heat)}).`;
  }
  if (plan.level === 0) return piece.thresholds.length ? `Level 0: the heat (${two(input.heat)}) is under ${two(piece.thresholds[0]!)}.` : 'Level 0: the piece has one level.';
  return `Level ${plan.level}: the heat (${two(input.heat)}) has reached ${two(piece.thresholds[plan.level - 1]!)}.`;
}

/**
 * Why each part this bar would have is out of it: each layer and recording of its level and of the
 * present themes that the plan leaves out, with its cause in words: a present theme that replaces it
 * (another theme's own layer too; a theme never takes out its own), or a stinger silencing it while
 * it plays. As the director decides it (`Director.next`).
 */
export function outOf(piece: Pick<Piece, 'levels' | 'themes' | 'stingers'>, input: MusicInput, plan: BarPlan): { part: string; why: string }[] {
  const themes = input.themes.filter((id) => piece.themes[id]);
  const wanted = [...(piece.levels[plan.level] ?? [])];
  for (const id of themes) for (const l of piece.themes[id]!.layers) if (!wanted.includes(l)) wanted.push(l);
  const out: { part: string; why: string }[] = [];
  for (const part of wanted) {
    if (plan.layers.includes(part)) continue;
    const by = themes.filter((id) => piece.themes[id]!.replaces.includes(part) && !piece.themes[id]!.layers.includes(part));
    const silencing = plan.stingers.filter((s) => piece.stingers[s.id]?.mutes.includes(part)).map((s) => s.id);
    const why = [
      ...by.map((id) => `replaced while ${words(id).toLowerCase()} is present`),
      ...[...new Set(silencing)].map((id) => `silenced while the ${words(id).toLowerCase()} stinger plays`),
    ];
    if (why.length) out.push({ part, why: why.join('; ') });
  }
  return out;
}

/** A sound's peak: the largest sample, in any channel (1 is full scale). */
export function peakOf(sound: Pick<AudioBuffer, 'numberOfChannels' | 'getChannelData'>): number {
  let peak = 0;
  for (let c = 0; c < sound.numberOfChannels; c++) for (const v of sound.getChannelData(c)) peak = Math.max(peak, Math.abs(v));
  return peak;
}

/** What a waveform is drawn at so that its peak fills the row, whatever the file's level: a silent file is drawn as it is (a flat line). */
export const waveScale = (peak: number): number => (peak > 0 ? 1 / peak : 1);

/** How loud a sound file is, in words, since its waveform is drawn to its own peak: "it peaks at -30 dB", "it is silent". */
export const peakWords = (peak: number): string => (peak > 0 ? `it peaks at ${Math.round(db(peak))} dB${peak >= 1 ? ', at full scale' : ''}` : 'it is silent');

/** What a director starting now would play: the layers of the level this heat and these themes ask for. */
export function preview(piece: Piece, heat: number, themes: readonly string[]): BarPlan {
  return new Director(piece).next({ heat, themes: [...themes] });
}

/** A step of 1, 2, or 5 times a power of ten, near `rough`. */
function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  const lead = rough / power;
  return (lead < 1.5 ? 1 : lead < 3.5 ? 2 : lead < 7.5 ? 5 : 10) * power;
}

/**
 * A slider's range for a setting: the table's own for that path or for its last name, else one made
 * from the default (nothing to four times it, either side of nothing for a negative one).
 */
export function rangeFor(table: Pick<DeskTable, 'ranges'>, path: string, def: number): readonly [min: number, max: number, step: number] {
  const given = table.ranges?.[path] ?? table.ranges?.[path.slice(path.lastIndexOf('.') + 1)];
  if (given) return [given[0], given[1], given[2] ?? niceStep((given[1] - given[0]) / 200)] as const;
  if (def === 0) return [0, 1, 0.01] as const;
  const far = Math.abs(def) * 4;
  const step = niceStep(far / 200);
  const edge = Math.ceil(far / step) * step;
  return def > 0 ? ([0, edge, step] as const) : ([-edge, 0, step] as const);
}

/** A number as a slider's readout shows it: no more places than its step has. */
export function shown(value: number, step: number): string {
  const places = Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));
  return String(+value.toFixed(places));
}
