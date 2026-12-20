// `@html-games/core/platform`: what a game's page is built on. Browser only; never imported by a game's sim.

export { frameSteps, MAX_FRAME_MS, startLoop, stepCap, type LoopHooks } from './loop.ts';
export { inField, trackKeys, type KeyHandlers, type Keys, type KeyTarget } from './keys.ts';
export { bindPointer, DRAG_SLOP, movedPast, wheelFactor, type PointerHandlers } from './pointer.ts';
export { makeStore, type StorageLike, type Store } from './store.ts';
export { HASTE, hasteAfter, makeTurnClock, runFrame, startTurnLoop, switchMode, turnsDue, type ClockMode, type TurnClock, type TurnHooks } from './turns.ts';
