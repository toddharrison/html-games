// Phaser in Node, for the scripts that load the game's render code with no page (`loadGame` from @html-games/tools,
// given `{ phaser: '/scripts/phaser-stand-in.mjs' }`): what that code reads of Phaser as it loads and as the scripts
// run it, and nothing that draws. The constants have Phaser's values; the classes are empty, there to be extended or
// tested with `instanceof` (render/lit/old.ts makes its stand-in canvases of `CanvasTexture`). A script that reaches
// for a name not here fails on it: add the name here, for every script.

export default {
  Textures: { CanvasTexture: class {}, FilterMode: { LINEAR: 1 } },
  GameObjects: { Image: class {} },
  BlendModes: { ADD: 1, NORMAL: 0, MULTIPLY: 2, SCREEN: 3 },
  TintModes: { FILL: 1, MULTIPLY: 0 },
  Scenes: { Events: { POST_UPDATE: 'postupdate', SHUTDOWN: 'shutdown' } },
  Scene: class {},
};
