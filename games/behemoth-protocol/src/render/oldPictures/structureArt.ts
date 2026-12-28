/**
 * A helper the lit pictures of settlements share (render/lit/terrain/buildings.ts, city.ts, roads.ts),
 * left where the old settlements' art was.
 */

/** A hex color lightened (positive) or darkened by `amount` per channel. */
export function shadeOf(color: string, amount: number): string {
  const n = parseInt(color.slice(1), 16);
  const ch = (s: number) => Math.max(0, Math.min(255, ((n >> s) & 255) + amount));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}
