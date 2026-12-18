// `@html-games/light/webgl`: the drawing. The layer and `checkAgreement` need a browser with WebGL2; the rest runs in Node too. The field it agrees with is the root entry.

export { type Agreement, type Area, type Body, checkAgreement, createLightLayer, type LayerFrame, type LightLayer, type Overhead, type Prism, type Wake } from './layer.ts';
export { type Flicker, flickerOf } from './flame.ts';
export { type LayerLight, type ShareCache, tileOf } from './prep.ts';
export { makeRelief, type Relief, RELIEF_TALL } from './relief.ts';
export { lightSprite, type Sprite, type SpriteLighting, type SpriteStand } from './sprite.ts';
export { distanceAt, keepClear, rockField, type RockField, wayOut } from './rock.ts';
