// Jump-to scenes (SPEC 18.10), dev server only: `/?scene=<name>&seed=<seed>` plays the scene's real commands from
// the seed (tools/scenes.ts), never writing state, and starts the run there with its record, view, paper, and pause.
// With no seed the scene plays on its own; a scene that needs something of the deal may move on to a later seed in
// its search, and says which here (the console is the dev server's; nothing here is shown to the player).
// And the dev panel on backquote (platform/devPanel.ts), listened for as this module loads, in the dev server only.

import { playScene } from '../tools/scenes.ts';
import { startRun } from './app.ts';
import { installDevPanel } from './devPanel.ts';

if (import.meta.env.DEV) installDevPanel();

export async function startScene(root: HTMLElement, name: string, seed?: string): Promise<void> {
  const r = playScene(name, seed);
  if (seed !== undefined && r.setup.seed !== seed) console.info(`scene ${name}: played on ${r.setup.seed}, the first seed from ${seed} that suits it`);
  startRun(root, { setup: r.setup, state: r.state, record: r.recorded, view: r.view, paper: r.paper ?? undefined, paused: r.paused });
}
