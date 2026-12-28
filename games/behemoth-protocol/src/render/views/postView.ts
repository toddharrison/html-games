import type Phaser from 'phaser';
import { lightPilot } from '../light/lightSwitch';
import { FOOT, LIT_POSTS } from '../lit/terrain/posts';
import { postFrame, type Post, type StreetPosts } from '../light/streetLamps';
import { viewX, viewY } from '../../viewTransform';

/** Standing posts: over the units (an arm reaches over a tank in the street) and under the trailer, the hull, and the Monolith. */
const STANDING_DEPTH = 3.5;
/** A felled post lies on the road: over the tiles and what lies on them, under the traffic. */
const LYING_DEPTH = 0.55;

/**
 * The battle's lamp posts (render/light/streetLamps.ts), drawn from `LIT_POSTS` (render/lit/terrain/
 * posts.ts) at their feet: standing, or lying where they were felled. Each is a still picture to
 * the light (`LightPilot.still`: worked once, not every frame), a floor once it lies. Drawn as far
 * ahead as the terrain is, so a post standing in the margin throws its shadow into the view. Never
 * turned or flipped: each way a post faces or lies is a frame of its own. Makes no texture: the
 * light pilot makes `LIT_POSTS`, lit or lit once; without that sheet the view draws nothing.
 */
export class PostView {
  private readonly shown = new Map<string, { img: Phaser.GameObjects.Image; frame: string }>();
  private readonly light = lightPilot()!;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly posts: StreetPosts,
  ) {}

  /** @param left the frame's trailing edge (sim x); @param length how far along the field to draw. */
  update(left: number, length: number): void {
    if (!this.scene.textures.exists(LIT_POSTS)) return;
    const [x0, x1] = [left - FOOT - 16, left + length + FOOT + 16];
    const seen = new Set<string>();
    for (const p of this.posts.lamps) {
      if (p.fx < x0 || p.fx > x1) continue;
      seen.add(p.key);
      const frame = postFrame(p);
      const had = this.shown.get(p.key);
      if (had?.frame === frame) continue;
      const img = had?.img ?? this.make(p);
      img.setFrame(frame).setDepth(p.standing ? STANDING_DEPTH : LYING_DEPTH);
      this.light.still(img, !p.standing);
      this.shown.set(p.key, { img, frame });
    }
    for (const [key, s] of this.shown) {
      if (seen.has(key)) continue;
      s.img.destroy();
      this.shown.delete(key);
    }
  }

  private make(p: Post): Phaser.GameObjects.Image {
    // The foot's pixel is the frame's middle one; whole pixels, so it never shimmers as the view scrolls.
    return this.scene.add.image(Math.floor(viewX(p.fx, p.fy)) - FOOT, Math.floor(viewY(p.fx)) - FOOT, LIT_POSTS, postFrame(p)).setOrigin(0, 0);
  }
}
