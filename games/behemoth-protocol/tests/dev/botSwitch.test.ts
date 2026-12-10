import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOT_STYLE_IDS } from '../../src/content/botStyles';
import { botCommand } from '../../src/input/demoBot';
import { BotPace, botDriving, botLine, botLog, commandFor, setBot } from '../../src/input/botSwitch';
import { IDLE_COMMAND, type PlayerCommand } from '../../src/sim/behemoth';
import { createWorld, stepWorld } from '../../src/sim/world';
import { paramDef } from '../../src/params';
import { put, toQuery } from '../../src/dev/scenario';

const OPTS = { seed: 4, frameWidth: 324, fieldRows: 36 };

/** A player leaning on everything: braking, hard right, both triggers, aiming behind. */
const PLAYER: PlayerCommand = { ...IDLE_COMMAND, throttle: -1, steer: 1, aimX: 0, aimY: 0, fireMain: true, fireSecondary: true, fireMissile: true, toggleAuto: 2, selfDestruct: true, jettison: true };

afterEach(() => {
  setBot(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the bot switch', () => {
  it('is off on a page without ?bot: the player\'s command reaches the sim untouched, nothing is paced or logged', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    expect(botDriving()).toBeNull();
    const w = createWorld(OPTS);
    for (let i = 0; i < 60; i++) {
      const player = { ...PLAYER };
      const cmd = commandFor(w, player);
      expect(cmd).toBe(player);
      stepWorld(w, cmd);
    }
    const pace = new BotPace();
    for (let i = 0; i < 300; i++) expect(pace.due(1 / 60, 1)).toBe(false);
    expect(pace.wait).toBeNull();
    botLog('map', 'route 1');
    expect(info).not.toHaveBeenCalled();
    expect(botLine('anything')).toBe('');
  });

  it('?bot=<style> sets it from the page\'s URL at load', async () => {
    vi.stubGlobal('window', { location: { search: '?bot=cautious' } });
    vi.resetModules();
    const fresh = await import('../../src/input/botSwitch');
    expect(fresh.botDriving()).toBe('cautious');
    vi.unstubAllGlobals();
    vi.resetModules();
    expect((await import('../../src/input/botSwitch')).botDriving()).toBeNull();
  });

  it("the builder's Bot control offers off (its blank default, no param) and every style, and launches with it", () => {
    const input = paramDef('bot')!.input;
    if (input.kind !== 'select') throw new Error('?bot is a select');
    expect(input.options().map(([id]) => id)).toEqual([...BOT_STYLE_IDS]);
    const p = new URLSearchParams('seed=5&depot=2');
    put(p, 'bot', 'aggressive');
    expect(toQuery(p)).toBe('?depot=2&seed=5&bot=aggressive');
    put(p, 'bot', '');
    expect(p.has('bot')).toBe(false);
  });

  it('the lever hands the controls to a style and takes them back; each change is logged', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    setBot('aggressive');
    expect(botDriving()).toBe('aggressive');
    setBot('cautious');
    expect(botDriving()).toBe('cautious');
    setBot(null);
    expect(botDriving()).toBeNull();
    expect(info.mock.calls.map(([line]) => line)).toEqual([
      '[bot aggressive] lever: takes the controls',
      '[bot aggressive] lever: hands the controls to cautious',
      '[bot cautious] lever: hands the controls back',
    ]);
  });

  it("while on, the sim gets the bot's command whatever the player does; taken back, the player's own", () => {
    const a = createWorld(OPTS);
    const b = createWorld(OPTS);
    setBot('aggressive');
    for (let i = 0; i < 180; i++) {
      const cmd = commandFor(a, PLAYER);
      expect(cmd).toEqual(botCommand(b, 'aggressive'));
      expect(cmd).not.toBe(PLAYER);
      stepWorld(a, cmd);
      stepWorld(b, cmd);
    }
    setBot(null);
    const player = { ...PLAYER };
    expect(commandFor(a, player)).toBe(player);
    expect(player).toEqual(PLAYER);
  }, 10_000);

  it('logs a choice as [bot <style>] scene: choice, and names the style on screen', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    setBot('standard');
    info.mockClear();
    botLog('depot', 'repair treads, 120 salvage, 1 action');
    expect(info).toHaveBeenCalledWith('[bot standard] depot: repair treads, 120 salvage, 1 action');
    expect(botLine(null)).toBe('Bot: Standard');
    expect(botLine('Repairs first')).toBe('Bot: Standard - Repairs first');
  });
});

describe('the pause on each of the bot\'s choices', () => {
  /** Seconds until `due` first says go, at sim speed `speed`, a 60 Hz frame at a time. */
  const firstDue = (speed: number) => {
    const pace = new BotPace();
    for (let f = 1; f < 60 * 60; f++) if (pace.due(1 / 60, speed)) return f / 60;
    return Infinity;
  };

  it('is long enough to read at normal speed, shorter when sped up, never under its floor', () => {
    setBot('standard');
    expect(firstDue(1)).toBeCloseTo(1.5, 1);
    // Slow motion is for watching the battle: the screens between keep the normal pause.
    expect(firstDue(0.25)).toBeCloseTo(1.5, 1);
    expect(firstDue(4)).toBeCloseTo(0.375, 1);
    expect(firstDue(100)).toBeCloseTo(0.25, 1);
  });

  it('starts over after each choice, and stops counting once the controls are taken back', () => {
    setBot('standard');
    const pace = new BotPace();
    let n = 0;
    // 3.1 s: a choice at 1.5 s and another at 3 s.
    for (let f = 0; f < 186; f++) if (pace.due(1 / 60, 1)) n++;
    expect(n).toBe(2);
    setBot(null);
    for (let f = 0; f < 60 * 3; f++) expect(pace.due(1 / 60, 1)).toBe(false);
    expect(pace.wait).toBeNull();
  });
});
