// How far the survivor sees (SPEC 6.4): daylight or moonlight, less in fog, less again with broken glasses.

import { DAY_SIGHT, MOON_LIGHT, MOON_MINUTES, MOON_START, NIGHT_SIGHT, SCREEN_H, SCREEN_W, TILE } from '../content/balance.ts';
import type { GameState } from './state.ts';
import { clock, daylight, totalMinutes } from './time.ts';
import { skyNow } from './weather.ts';

/**
 * The moon (2026-11-28): how far round its phases it is (0 new, 0.5 full, back to 1), and how much of it
 * shows (0 new to 1 full).
 */
export function moonPhase(tick: number): { phase: number; lit: number } {
  const turns = totalMinutes(tick) / MOON_MINUTES + MOON_START;
  const phase = turns - Math.floor(turns);
  return { phase, lit: 1 - Math.abs(1 - 2 * phase) };
}

/**
 * Moonlight now, 0–1: how much of the moon shows, how high it is, and how clear the sky. The moon is up
 * twelve hours a day, highest at midnight when full and at noon when new (so it rises about 50 minutes
 * later each day), dim for the first hours near the horizon. Cloud, fog, and rain hide it. Straight lines
 * only, no trigonometry (SPEC 11.3).
 */
export function moonlight(s: GameState): number {
  const { phase, lit } = moonPhase(s.tick);
  const minute = clock(s.tick).minute;
  const highest = (720 + phase * 1440) % 1440;
  const off = Math.abs(minute - highest);
  const fromHigh = Math.min(off, 1440 - off);
  const up = Math.max(0, Math.min(1, (1 - fromHigh / 360) * 2.5));
  const sky = skyNow(s);
  const clear = Math.max(0, Math.min(1, 1 - sky.gloom * 3.5)) * (1 - sky.fog) * (sky.wet ? 0.3 : 1);
  return lit * up * clear;
}

/** The light to see by, 0–100: daylight, or the moon's when it's brighter. */
export function lightNow(s: GameState): number {
  return Math.max(daylight(s.tick), Math.round(moonlight(s) * MOON_LIGHT));
}

/** How far the screen shows round the survivor, in tiles: across (to the side) and up and down. */
const VIEW_X = Math.floor(SCREEN_W / TILE / 2) - 1;
const VIEW_Y = Math.floor(SCREEN_H / TILE / 2);

/**
 * (x, y) is on the player's screen round the survivor (2026-11-28: the kid reported a bear's behaviour the
 * player couldn't see). The kid's sight reaches further up and down than the screen shows, and that's kept
 * for what they explore; but whatever the kid says they saw must be there for the player to see too.
 */
export function onScreen(s: GameState, x: number, y: number): boolean {
  return Math.abs(x - s.player.x) <= VIEW_X && Math.abs(y - s.player.y) <= VIEW_Y;
}

export function sightOf(s: GameState): number {
  let r = NIGHT_SIGHT + Math.floor(((DAY_SIGHT - NIGHT_SIGHT) * lightNow(s)) / 100);
  const fog = skyNow(s).fog;
  if (fog > 0) r = Math.max(2, Math.round(r * (1 - fog)));
  if (s.memory['glasses-broken'] && r > 5) r -= 3;
  return r;
}
