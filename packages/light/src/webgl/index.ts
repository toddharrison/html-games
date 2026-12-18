// `@html-games/light/webgl`: the drawing. It needs a browser with WebGL2; the field it agrees with is the root entry.

export { type Agreement, type Area, type Body, checkAgreement, createLightLayer, type LayerFrame, type LightLayer, type Overhead, type Prism, type Wake } from './layer.ts';
export { type Flicker, flickerOf } from './flame.ts';
export { type LayerLight, tileOf } from './prep.ts';
export { makeRelief, type Relief, RELIEF_TALL } from './relief.ts';
export { distanceAt, keepClear, rockField, type RockField, wayOut } from './rock.ts';
