// `@html-games/light/webgl`: the drawing. The layers and `checkAgreement` need a browser with WebGL2; the rest runs in Node too. The light layer agrees
// with the root entry's field (a tile game); the open layer lights a picture of heights with no grid and no field (an open, outdoor scene).

export { type Agreement, type Area, type Body, checkAgreement, createLightLayer, type LayerFrame, type LightLayer, type Overhead, type Prism, type Wake } from './layer.ts';
export { type Flicker, flickerOf } from './flame.ts';
export {
  addedOf, decodeLight, encodeLight, type Heights, LIGHT_MAX, lightHeights, lightSize, LONGEST_SHADOW, MAX_LIGHTS, MAX_LINES, type OpenLight, type OpenLine, type OpenScene, type Rgb, type Spot,
  shadowCasters, shadowLength, stackHeight, stepOf, type Sun,
} from './open.ts';
export { createOpenLayer, type OpenFrame, type OpenLayer, type OpenLook, type OpenPicture, SMOOTH_FINE } from './open-layer.ts';
export { type LayerLight, type ShareCache, tileOf } from './prep.ts';
export { makeRelief, type Relief, RELIEF_TALL } from './relief.ts';
export { lightSprite, type Sprite, type SpriteLighting, type SpriteStand } from './sprite.ts';
export { distanceAt, keepClear, rockField, type RockField, wayOut } from './rock.ts';
