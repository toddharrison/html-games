// What every game's Node scripts need (`@html-games/tools`): a headless browser that is killed however
// the script ends, a Vite dev server on a game, and a sleep.
//
//   const game = await serve(root);            // the game's own source, served by Vite
//   const b = await openBrowser();
//   await b.goto(game.url);                    // then `b.evaluate(...)` runs in the page
//   await b.close(); await game.close();

export { findShell, openBrowser, sleep } from './browser.mjs';
export { serve } from './serve.mjs';
