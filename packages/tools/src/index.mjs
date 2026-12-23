// What every game's Node scripts need (`@html-games/tools`): a headless browser that is killed however
// the script ends, a Vite dev server on a game, a game's TypeScript loaded in Node, tables printed, and a sleep.
//
//   const game = await serve(root);            // the game's own source, served by Vite
//   const b = await openBrowser();
//   await b.goto(game.url);                    // then `b.evaluate(...)` runs in the page
//   await b.close(); await game.close();
//
//   const game = await loadGame(root, { engine: '/scripts/engine-stand-in.mjs' });
//   const { thing } = await game.load('/src/thing.ts');   // compiled for Node, nothing served
//   printTable(['name', 'value'], [['a', 1]]);  // a markdown table; printColumns for plain text
//   await game.close();

export { findShell, openBrowser, sleep } from './browser.mjs';
export { loadGame } from './loader.mjs';
export { serve } from './serve.mjs';
export { printColumns, printTable } from './table.mjs';
