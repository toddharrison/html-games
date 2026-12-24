import { pageSetup, type PageSetup } from '../config';
import { startBot } from '../input/botSwitch';
import { startLightRate } from '../render/light/lightSwitch';

/**
 * The page's setup (`PageSetup`, config.ts), where the scenes and what runs under them (`record.ts`,
 * `recordHooks.ts`) find it: main.ts makes it from the address as the page starts and opens the page
 * with it, once, before the game is made. Nothing here reads the address. Before a page is opened
 * (a test that opens none), it is the setup of an address with nothing in it.
 *
 * It is kept here, not in config.ts, so that `audio/`, `input/`, and `render/` can't reach it (the
 * layers test keeps them out of `scenes/`): they are handed what they need, by a scene as it makes a
 * battle's sound and light, or here for the two that are the page's own state.
 */
let setup: PageSetup | null = null;

/**
 * The page starts with this setup (main.ts, once; a test, in the page's place): kept for the scenes,
 * and handed to the bot switch (the style at the controls, the page's speed) and to the light's rate
 * (the rate asked for, what its timing is pretended to find).
 */
export function openPage(as: PageSetup): void {
  setup = as;
  startBot(as.bot, as.values.speed);
  startLightRate(as.values.lightrate, as.values.lightratecheck);
}

/** What the page's address asked for. */
export function page(): PageSetup {
  return (setup ??= pageSetup(new URLSearchParams()));
}
