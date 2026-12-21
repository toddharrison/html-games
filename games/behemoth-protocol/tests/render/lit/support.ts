import type { LitPicture } from '../../../src/render/lit';

/** Helpers for the family tests of the enemy's troops and fixed positions (not tests themselves). */

/** The enemy's rust-red tones, as `#rrggbb`. */
export const ENEMY_TONES = { enemy: '#b04a35', enemyDark: '#7a2e22' } as const;

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** The highest a picture stands. */
export const top = (p: LitPicture): number => p.height.reduce((a, b) => Math.max(a, b), 0);

/** The places in a picture (or an old one: any `w`, `h`, `rgba`) where anything is painted, by index. */
export const opaque = (p: { w: number; h: number; rgba: Uint8ClampedArray }): number[] => Array.from({ length: p.w * p.h }, (_, i) => i).filter((i) => p.rgba[i * 4 + 3]! > 0);

/** How many pixels of a picture are exactly this colour. */
export const withTone = (p: LitPicture, color: string): number => hexOf(p).colors.get(color) ?? 0;

/** Every colour in a picture and how many pixels have it, and the commonest but the outline. */
export function hexOf(p: LitPicture): { colors: Map<string, number>; dominant: string } {
  const colors = new Map<string, number>();
  for (const i of opaque(p)) {
    const c = hex(p.rgba[i * 4]!, p.rgba[i * 4 + 1]!, p.rgba[i * 4 + 2]!);
    colors.set(c, (colors.get(c) ?? 0) + 1);
  }
  const [dominant] = [...colors].filter(([c]) => c !== '#12161a').sort((a, b) => b[1] - a[1])[0] ?? [''];
  return { colors, dominant: dominant! };
}

/** Whether no pixel is the player's cyan (the glow and the torch's blue-whites): green and blue both well over the red. */
export function noCyan(p: LitPicture): boolean {
  return opaque(p).every((i) => !(p.rgba[i * 4 + 1]! > p.rgba[i * 4]! + 60 && p.rgba[i * 4 + 2]! > p.rgba[i * 4]! + 60));
}
