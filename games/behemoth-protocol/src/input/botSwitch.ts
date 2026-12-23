import { BOT_STYLES, type BotStyleId } from '../content/botStyles';
import type { PlayerCommand } from '../sim/behemoth';
import type { World } from '../sim/world';
import { botCommand } from './demoBot';

/**
 * Watching a bot on the real page (dev; SPEC §12 "Playtest bots", FEATURES §1 "Dev console"): the
 * page's one switch saying which play style is at the controls, or null for the player. `?bot=<style>`
 * sets it as the page starts (only with the dev console on; `startBot`, handed the page's setup's by
 * main.ts: nothing here reads the address); the dev console's Bot lever hands the controls over and
 * takes them back, for the rest of the page's life.
 *
 * While it's on, a battle steps the sim with the bot's command (`commandFor`) in place of the
 * player's, and the map, depot, event, and summary screens make the bot's choices (`input/botRun.ts`)
 * through their own click and key handlers, one each pause (`BotPace`), so a watched run can do
 * nothing a player couldn't. Each choice goes to the browser console as `[bot <style>] <scene>:
 * <choice>` (`botLog`); the real-page playtest reads those lines.
 */

let driver: BotStyleId | null = null;
/** The sim speed the page was launched with (`?speed`): the screens between battles pace the bot by it. */
let pageSpeed = 1;

/**
 * The page starts (main.ts, before the game is made): the style its address puts at the controls
 * (`?bot=`; null, the player) and the sim speed it was launched with (`?speed`). Not the lever:
 * nothing is logged.
 */
export function startBot(style: BotStyleId | null, speed: number): void {
  driver = style;
  pageSpeed = speed;
}

/** The style at the controls; null while the player has them. */
export function botDriving(): BotStyleId | null {
  return driver;
}

/** Hands the controls to a bot of `style`, or back to the player (null). */
export function setBot(style: BotStyleId | null): void {
  if (style === driver) return;
  const was = driver;
  if (was) console.info(`[bot ${was}] lever: ${style ? `hands the controls to ${style}` : 'hands the controls back'}`);
  driver = style;
  if (!was && style) botLog('lever', 'takes the controls');
}

/** The command a sim step gets: the bot's while one drives (whatever the player is doing), else the player's own. */
export function commandFor(w: World, player: PlayerCommand): PlayerCommand {
  return driver ? botCommand(w, driver) : player;
}

/** One line to the browser console for a choice the bot made: `[bot standard] depot: ...`. Nothing while the player drives. */
export function botLog(scene: string, choice: string): void {
  if (driver) console.info(`[bot ${driver}] ${scene}: ${choice}`);
}

/** What the screen says while a bot drives: the tag naming the style, and the reason for its choice when it has one. Empty while the player drives. */
export function botLine(why: string | null): string {
  if (!driver) return '';
  const tag = `Bot: ${BOT_STYLES[driver].name}`;
  return why ? `${tag} - ${why}` : tag;
}

/**
 * The pause before each of the bot's choices off the battle, in real seconds: long enough to read at
 * normal speed, shorter at a higher sim speed, never under `floor`. Below normal speed it stays as
 * long as at normal (slow motion is for watching the battle).
 */
const BOT_PAUSE = { seconds: 1.5, floor: 0.25 } as const;

/** Paces a screen's bot: one choice each pause, counted from when the bot is (or comes) on. */
export class BotPace {
  /** Seconds to the next choice; null while no bot drives. */
  wait: number | null = null;

  /** Once a frame with its real seconds: true when the bot's next choice is due (the pause then starts over). */
  due(dt: number, speed: number = pageSpeed): boolean {
    if (!driver) {
      this.wait = null;
      return false;
    }
    this.wait ??= Math.max(BOT_PAUSE.floor, BOT_PAUSE.seconds / Math.max(1, speed));
    this.wait -= dt;
    if (this.wait > 1e-9) return false;
    this.wait = null;
    return true;
  }
}
