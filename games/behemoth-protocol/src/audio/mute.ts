import Phaser from 'phaser';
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

/**
 * Mute and volume as Phaser's own gains have them, on a gain of another context (the music's own, audio/context.ts
 * `makeAudioContexts`): set now, and again whenever either is set, by this file or anything else. Set as Phaser sets
 * its own, at once, so the two never differ by a moment.
 */
export function followMute(sound: Phaser.Sound.BaseSoundManager, gain: GainNode): void {
  let mute = muted;
  let volume = sound.volume;
  const set = () => gain.gain.setValueAtTime(mute ? 0 : volume, 0);
  sound.on(Phaser.Sound.Events.GLOBAL_MUTE, (_: unknown, value: boolean) => {
    mute = value;
    set();
  });
  sound.on(Phaser.Sound.Events.GLOBAL_VOLUME, (_: unknown, value: number) => {
    volume = value;
    set();
  });
  set();
}
