import Phaser from 'phaser';

/**
 * Every shader program Phaser can link for the game, linked under the start-up screen, so none is
 * linked on first use in play (docs/features/01-project-and-deploy.md "The start-up screen"). Phaser 4.2 links
 * a program the first time a batch needs it: its picture batch (images, sprites, text) one for each
 * count of textures a batch can hold (1 to the card's units, 16 on this Mac), the shapes' batch
 * one, and the tile sprite's (the Monolith's tread links) one. A first visit to a slow linker (an M1 in
 * Firefox: 76 to 88 ms each) froze the picture for that long each time something was first drawn.
 *
 * Each is linked the way play links it: by drawing, under the screen, a batch of that many distinct
 * textures (blank ones of a pixel, made for it), a shape between batches to close each, and a tile
 * sprite; a few at a time, a frame each, as many as fit in `BUDGET` by the frame before, the bar
 * moved between. Nothing is kept: the objects and the textures go after their frame. The light's own
 * program is made with its layer, at the start (render/light/lightSwitch.ts). `done` is told the share
 * made after each frame.
 *
 * It runs before the boot draws its pictures: the first link waits for whatever the graphics process
 * has queued, and the boot's hundreds of textures, uploaded while the title is set out, would be
 * waited for here instead.
 */
export async function warmShaders(scene: Phaser.Scene, done: (part: number) => Promise<void>): Promise<void> {
  const renderer = scene.game.renderer;
  if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return;
  // The textures a picture batch may hold: the card's units (fewer on a phone, where Phaser keeps one).
  const keys = Array.from({ length: renderer.renderNodes.maxParallelTextureUnits }, (_, i) => `~warm${i}`);
  for (const key of keys) scene.textures.createCanvas(key, 1, 1);
  let at = 0;
  let each = 0;
  while (at < keys.length) {
    // Two batches the first frame, with the shapes' and the tile sprite's programs; then as many as the frame before says fit.
    const n = Math.min(keys.length - at, at === 0 ? 2 : Math.max(1, Math.floor(BUDGET / Math.max(each, 0.1))));
    const made: Phaser.GameObjects.GameObject[] = [];
    if (at === 0) made.push(scene.add.tileSprite(0, 0, 2, 2, keys[0]!));
    for (let count = at + 1; count <= at + n; count++) {
      for (const key of keys.slice(0, count)) made.push(scene.add.image(0, 0, key).setOrigin(0, 0));
      made.push(scene.add.graphics().fillStyle(0x000000).fillRect(0, 0, 1, 1));
    }
    each = (await drawnIn(scene.game)) / n;
    for (const o of made) o.destroy();
    at += n;
    await done(at / keys.length);
  }
  for (const key of keys) scene.textures.remove(key);
}

/** The links one frame of warming may take, by the frame before, in ms: the bar moves a few times a second however slow the linker. */
const BUDGET = 100;

/** The time the game's next frame took to draw, in ms. */
function drawnIn(game: Phaser.Game): Promise<number> {
  return new Promise((ok) => {
    game.events.once(Phaser.Core.Events.PRE_RENDER, () => {
      const t = performance.now();
      game.events.once(Phaser.Core.Events.POST_RENDER, () => ok(performance.now() - t));
    });
  });
}
