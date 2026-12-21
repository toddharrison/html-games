import type { LitFamily } from './family';

/**
 * The armored trains as lit pictures (SPEC §11.5): the engine, every car, each one's hulk, and their
 * turrets and mounts (the howitzer's gun is the howitzer pit's: render/lit/emplacements.ts); the
 * riders' nest, and the mines a flinger throws. Nothing redrawn yet: `pending` is everything it is
 * to redraw.
 */
export const FAMILY: LitFamily = {
  id: 'trains',
  title: 'The armored trains',
  pending: [
    'train_engine*',
    'train_boxcar*',
    'train_gun*',
    'train_twin*',
    'train_auto*',
    'train_howitzer',
    'train_howitzer_hulk',
    'train_rockets*',
    'train_missile*',
    'train_troop*',
    'train_mines*',
    'train_ammo*',
    'train_shield*',
    'train_ambush*',
    'train_caboose*',
    'train_railgun*',
    'train_rack',
    'train_biggun',
    'train_rocket_rack',
    'train_flamer',
    'rider_nest',
    'flung_mine',
  ],
  exempt: {},
};
