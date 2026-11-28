// The actions each later system adds (fire, materials, camp, and from M4 fishing and hunting), gathered
// in one place so sim/actions.ts can offer them all. Each system's file exports its own lists and imports
// only sim/actionKit.ts from the action machinery, which keeps imports free of cycles.

import type { ActionDef, ItemActionDef } from './actionKit.ts';
import { CAMP_ACTIONS } from './camp.ts';
import { BUILD_ACTIONS } from './craft.ts';
import { FIRE_ACTIONS, FIRE_ITEM_ACTIONS } from './fire.ts';
import { WILD_ACTIONS } from './wildfire.ts';
import { MATERIAL_ACTIONS } from './materials.ts';
import { HUNT_ACTIONS, HUNT_ITEM_ACTIONS } from './hunting.ts';
import { HAZARD_ITEM_ACTIONS } from './hazards.ts';
import { ARC_ACTIONS, ARC_ITEM_ACTIONS } from './arc.ts';
import { LOOSE_ACTIONS } from './loose.ts';
import { LISTEN_ACTIONS } from './listen.ts';

export const SYSTEM_ACTIONS: ActionDef[] = [...LOOSE_ACTIONS, ...ARC_ACTIONS, ...HUNT_ACTIONS, ...FIRE_ACTIONS, ...WILD_ACTIONS, ...MATERIAL_ACTIONS, ...CAMP_ACTIONS, ...BUILD_ACTIONS, ...LISTEN_ACTIONS];
export const SYSTEM_ITEM_ACTIONS: ItemActionDef[] = [...ARC_ITEM_ACTIONS, ...FIRE_ITEM_ACTIONS, ...HUNT_ITEM_ACTIONS, ...HAZARD_ITEM_ACTIONS];
