import type Phaser from 'phaser';
import { gameStore } from '../save/store';

/** Mute is a per-browser convenience, kept apart from the run and profile saves: `behemoth-protocol/muted`, 1 or 0. */
const KEY = 'muted';
/** Where builds before Nov 2026 kept it; moved to `KEY` on the first load. */
const OLD_KEY = 'behemoth-protocol.muted';

/**
 * The mute state lives here, not in Phaser: its Web Audio `mute` getter reads a gain node's
 * value, which only catches up with the setter on the next audio render block.
 */
let muted = false;

/** Applies the saved mute setting (at boot). */
export function applySavedMute(sound: Phaser.Sound.BaseSoundManager): void {
  const store = gameStore();
  try {
    const old = localStorage.getItem(OLD_KEY);
    if (old !== null) {
      if (store.get<unknown>(KEY, null) === null) store.set(KEY, old === '1' ? 1 : 0);
      localStorage.removeItem(OLD_KEY);
    }
  } catch {
    // No storage to move it in: nothing was saved either.
  }
  muted = store.get<unknown>(KEY, 0) === 1;
  sound.mute = muted;
}

/** Flips mute and remembers it. Returns the new state. */
export function toggleMute(sound: Phaser.Sound.BaseSoundManager): boolean {
  muted = !muted;
  sound.mute = muted;
  // Storage blocked: the setting just won't stick.
  gameStore().set(KEY, muted ? 1 : 0);
  return muted;
}
