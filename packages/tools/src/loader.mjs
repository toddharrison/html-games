import { join } from 'node:path';
import { createServer } from 'vite';

/**
 * A game's TypeScript, loaded in Node: a Vite server in middleware mode that serves nothing (no port, no hot reload, no
 * socket) and compiles the game's source for Node as it is loaded. `standIns` maps a bare module id that can't load in
 * Node (an engine that needs a page) to the game's own file standing for it, as a path in the game (`/scripts/…`):
 * every import of that id, in anything loaded, gets that file, whether the package is installed or not.
 *
 *   const game = await loadGame(root, { engine: '/scripts/engine-stand-in.mjs' });
 *   const { thing } = await game.load('/src/thing.ts');
 *   game.forget();                             // the next load runs every module afresh
 *   await game.close();
 */
export async function loadGame(root, standIns = {}) {
  const server = await createServer({
    root,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    plugins: [{ name: 'stand-ins', enforce: 'pre', resolveId: (id) => (Object.hasOwn(standIns, id) ? join(root, standIns[id]) : null) }],
    // An installed package is handed to Node as it is unless it is named here, and then the stand-in is never asked for.
    ssr: { noExternal: Object.keys(standIns) },
  });
  return {
    load: (path) => server.ssrLoadModule(path),
    forget: () => server.moduleGraph.invalidateAll(),
    close: () => server.close(),
  };
}
