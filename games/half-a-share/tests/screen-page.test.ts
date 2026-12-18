// M0's screen on the page (item 12, SPEC 12.7, 12.6, 5.2): every key's button, shown exactly when its key would be
// taken and doing what the key does; 1 and 2; settings kept, read back, and applied; the captions under the bearer's
// hands and figure and under each face; where the strips go in a window. All as data, without a browser.

import { makeStore, type StorageLike } from '@html-games/core/platform';
import { describe, expect, it } from 'vitest';
import { OVERHEAD } from '../src/content/light.ts';
import { say } from '../src/content/text/index.ts';
import { type Body, hurt, inHand, type Item } from '../src/sim/body.ts';
import { applyCommand, canStir, type Command, hirelingBusy, refusal } from '../src/sim/commands.ts';
import { addCreature } from '../src/sim/creatures.ts';
import { walkable } from '../src/sim/deep/level.ts';
import { fieldOf, seen, sightOf } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import { giveOrder } from '../src/sim/orders.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { captionsOf, createWayUp, FLAME_KEYS } from '../src/ui/hands.ts';
import { type ClockNow, DIRS, keyAct, keysShown, type Shown } from '../src/ui/keys.ts';
import { toldOf } from '../src/ui/messages.ts';
import { faceWordsOf } from '../src/ui/party.ts';
import { layoutOf } from '../src/ui/screen.ts';
import { dropsFor, keepSetting, lessMotion, readSettings } from '../src/ui/settings.ts';

const TURNS: ClockNow = { mode: 'turns', held: false, pace: 1 };
const RUNNING: ClockNow = { mode: 'running', held: false, pace: 1 };
const HELD: ClockNow = { mode: 'running', held: true, pace: 1 };
const CLOCKS = [TURNS, RUNNING, HELD, { mode: 'turns', held: true, pace: 2 }] as const;

/** Every key the page has but the steps. */
const KEYS = [...FLAME_KEYS, 'KeyX', 'KeyJ', 'KeyI', 'KeyF', 'Period', 'Space', 'Escape', 'Tab', 'Digit1', 'Digit2'];

/** Seed 42 with no creatures but those put in by hand, the party held where it stands and giving no order of its own. */
function start(seed = '42'): GameState {
  const s = newGame({ seed, creatures: false });
  s.party.stage = 'start';
  s.party.halt = 100000;
  return s;
}

function put(b: Body, x: number, y: number): void {
  Object.assign(b, { x, y, px: x, py: y, moved: -1, stride: 1 });
}

/** Apply a command and play its turns out. */
function act(s: GameState, cmd: Command): void {
  expect(applyCommand(s, cmd), `${JSON.stringify(cmd)}: ${refusal(s, cmd)}`).toBe(true);
  for (let n = 0; hirelingBusy(s) && n < 50; n++) step(s);
}

const mine = (s: GameState, kind: Item['kind']) => s.items.find((it) => it.kind === kind && it.at.on !== 'floor' && it.at.body === 0)!;
const shown = (s: GameState, clock: ClockNow = TURNS) => keysShown(s, clock);
const button = (s: GameState, code: string, clock: ClockNow = TURNS) => shown(s, clock).find((k) => k.code === code);

/**
 * Would this key be taken now (the sim takes its command; a clock key always): what the button list must show, by
 * the button's code. Space in turns waits as `.` does, and shares its button.
 */
function taken(s: GameState, code: string, clock: ClockNow): string | null {
  if (s.end) return null;
  const a = keyAct(s, code, clock, createWayUp());
  if (!a || 'tell' in a || 'step' in a) return null;
  if ('clock' in a || 'pace' in a) return code;
  const cmd = 'give' in a ? a.give : a.now;
  // Down but awake, a wait lets the turn pass: taken, though the sim takes no wait from someone lying down.
  const ok = refusal(s, cmd) === null || (cmd.c === 'wait' && canStir(s));
  return ok ? (code === 'Space' ? 'Period' : code) : null;
}

/** The buttons shown are exactly the keys taken, each with its key's label first, and each sends what its key sends. */
function agrees(s: GameState, what: string): void {
  for (const clock of CLOCKS) {
    const want = new Set(KEYS.map((k) => taken(s, k, clock)).filter((k) => k !== null));
    const have = shown(s, clock).filter((k) => !(k.code in DIRS));
    expect(new Set(have.map((k) => k.code)), `${what} ${JSON.stringify(clock)}`).toEqual(want);
    for (const k of have) {
      const a = keyAct(s, k.code, clock, createWayUp());
      if (a && ('give' in a || 'now' in a)) {
        const cmd = 'give' in a ? a.give : a.now;
        // Down but awake, the wait lets the turn pass without one (the page's): taken all the same.
        if (!(cmd.c === 'wait' && canStir(s))) expect(refusal(s, cmd), `${what} ${k.code}`).toBeNull();
      }
      // The label says its key.
      const key = k.code.replace(/^Key|^Digit/, '').replace('Period', '.').replace('Escape', 'Esc');
      expect(k.label.startsWith(key) || (k.code === 'Period' && k.label.startsWith('Space or .')), `${k.code} ${k.label}`).toBe(true);
    }
  }
}

describe('a button for every key', () => {
  it('at the start: the flame keys by the torch in the left hand and L by the free right; X, the wait, F, and the clock', () => {
    const s = start();
    agrees(s, 'start');
    const at = (k: Shown) => `${k.label} @${k.at}`;
    expect(shown(s).map(at)).toEqual([
      'L light @right', 'R raise @left', 'V lower @left', 'G set down @left', 'O put out @left', 'X change hands @right',
      'Space or . wait @figure', 'F follow them @party', 'Tab running @clock', '1 ×1 @clock', '2 ×2 @clock',
    ]);
    // Each flame key's button sends what the key does: the same command.
    const torch = inHand(s, 0, 0)!;
    expect(keyAct(s, 'KeyR', TURNS, createWayUp())).toEqual({ give: { c: 'raise', item: torch.id } });
    expect(keyAct(s, 'KeyG', TURNS, createWayUp())).toEqual({ give: { c: 'drop', hand: 0 } });
    expect(keyAct(s, 'KeyO', TURNS, createWayUp())).toEqual({ give: { c: 'putOut', item: torch.id } });
    expect(keyAct(s, 'KeyL', TURNS, createWayUp())).toEqual({ give: { c: 'light' } });
    // A key with nothing to act on says so, and has no button.
    expect(keyAct(s, 'KeyH', TURNS, createWayUp())).toEqual({ tell: 'hands.none.lantern' });
    expect(button(s, 'KeyH')).toBeUndefined();
  });

  it('each flame key in the states that pick each of its commands, by the hand or the hook it acts on', () => {
    const s = start();
    const torch = inHand(s, 0, 0)!;
    // Set down: G takes it up again, by the hand it goes into (the sim's: the right first).
    act(s, { c: 'drop', hand: 0 });
    expect(button(s, 'KeyG')).toMatchObject({ label: 'G take up', at: 'right' });
    agrees(s, 'set down');
    act(s, { c: 'take', item: torch.id });
    expect(inHand(s, 0, 1)).toBe(torch);
    // The lantern in the left hand, lit: H, T, K by it; P only once it is out.
    const lantern = mine(s, 'lantern');
    act(s, { c: 'draw', item: lantern.id });
    act(s, { c: 'lightFrom', item: lantern.id, from: torch.id });
    expect(['KeyH', 'KeyT', 'KeyK'].map((c) => [button(s, c)?.label, button(s, c)?.at])).toEqual([
      ['H slit', 'left'], ['T wick up', 'left'], ['K hang on the hook', 'left'],
    ]);
    expect(button(s, 'KeyP')).toBeUndefined();
    // Two flames: R the main one (the torch, right), G and O the lesser (the lantern, left).
    expect([button(s, 'KeyR')?.at, button(s, 'KeyG')?.at, button(s, 'KeyO')?.at]).toEqual(['right', 'left', 'left']);
    agrees(s, 'two flames');
    // On the hook: H, T, and K (off the hook) by the hook.
    act(s, { c: 'hang', item: lantern.id });
    expect(['KeyH', 'KeyT', 'KeyK'].map((c) => button(s, c)?.at)).toEqual(['hook', 'hook', 'hook']);
    expect(button(s, 'KeyK')?.label).toBe('K off the hook');
    // O puts out the burning one in hand first (the torch); with none, the hooked lantern, by the hook.
    expect(button(s, 'KeyO')).toMatchObject({ at: 'right' });
    agrees(s, 'hooked');
    act(s, { c: 'putOut', item: torch.id });
    expect(button(s, 'KeyO')).toMatchObject({ at: 'hook' });
    act(s, { c: 'putOut', item: lantern.id });
    lantern.life = 10;
    expect(button(s, 'KeyP')).toMatchObject({ label: 'P fill', at: 'hook' });
    agrees(s, 'to fill');
  });

  it('X with something in hand, not with both hands empty', () => {
    const s = start();
    expect(button(s, 'KeyX')).toBeDefined();
    expect(keyAct(s, 'KeyX', TURNS, createWayUp())).toEqual({ give: { c: 'swap' } });
    act(s, { c: 'drop', hand: 0 });
    expect(button(s, 'KeyX')).toBeUndefined();
    expect(refusal(s, { c: 'swap' })).toBe('flames.refuse.emptyHands');
  });

  it('J with a knife in hand and a creature in reach, I with a wound to bind; both by the figure', () => {
    const s = start();
    act(s, { c: 'draw', item: mine(s, 'knife').id });
    expect(button(s, 'KeyJ')).toBeUndefined();
    const l = s.level;
    const me = s.bodies[0]!;
    const field = fieldOf(s);
    const sight = sightOf(s, 0);
    let near = { x: -1, y: -1 };
    for (let i = 0; i < l.kind.length && near.x < 0; i++) {
      const x = i % l.w;
      const y = Math.floor(i / l.w);
      if (walkable(l, i) && seen(field, sight, i) && Math.max(Math.abs(x - me.x), Math.abs(y - me.y)) === 1) near = { x, y };
    }
    addCreature(s, 'tapper', near.x, near.y);
    expect(button(s, 'KeyJ')).toMatchObject({ label: 'J strike', at: 'figure' });
    expect(keyAct(s, 'KeyJ', TURNS, createWayUp())).toEqual({ give: { c: 'stab' } });
    agrees(s, 'a creature in reach');
    hurt(s, me, 'leftLeg', 2);
    expect(button(s, 'KeyI')).toMatchObject({ label: 'I bind', at: 'figure' });
    agrees(s, 'wounded');
  });

  it('F while not following them already, by the party', () => {
    const s = start();
    expect(button(s, 'KeyF')).toMatchObject({ label: 'F follow them', at: 'party' });
    act(s, { c: 'followParty' });
    applyCommand(s, { c: 'followParty' });
    expect(button(s, 'KeyF')).toBeUndefined();
    agrees(s, 'following');
  });

  it('the wait and Space by the clock: in turns, one wait for both; running, . waits and Space holds, held, goes on', () => {
    const s = start();
    expect([button(s, 'Period', TURNS)?.label, button(s, 'Space', TURNS)]).toEqual(['Space or . wait', undefined]);
    expect(keyAct(s, 'Space', TURNS, createWayUp())).toEqual({ give: { c: 'wait' }, held: true });
    expect(keyAct(s, 'Period', TURNS, createWayUp())).toEqual({ give: { c: 'wait' }, held: true });
    expect([button(s, 'Period', RUNNING)?.label, button(s, 'Space', RUNNING)?.label]).toEqual(['. wait', 'Space hold']);
    expect(button(s, 'Space', RUNNING)?.at).toBe('clock');
    expect(keyAct(s, 'Space', RUNNING, createWayUp())).toEqual({ clock: 'hold' });
    expect(button(s, 'Space', HELD)?.label).toBe('Space go on');
    // Busy with an action: no wait, and Space still holds the clock running.
    applyCommand(s, { c: 'putOut', item: inHand(s, 0, 0)!.id });
    expect(button(s, 'Period', TURNS)).toBeUndefined();
    expect(button(s, 'Space', RUNNING)?.label).toBe('Space hold');
    agrees(s, 'busy');
  });

  it('Escape while an order is under way, and not otherwise; it stops at once', () => {
    const s = start();
    expect(button(s, 'Escape')).toBeUndefined();
    act(s, { c: 'followParty' });
    expect(button(s, 'Escape')).toMatchObject({ label: 'Esc stop', at: 'figure' });
    expect(keyAct(s, 'Escape', TURNS, createWayUp())).toEqual({ now: { c: 'stop' } });
    agrees(s, 'following');
    applyCommand(s, { c: 'stop' });
    expect(button(s, 'Escape')).toBeUndefined();
  });

  it('Tab names what it switches to; 1 and 2 set the pace, dim in turns, the one chosen marked', () => {
    const s = start();
    expect(button(s, 'Tab', TURNS)?.label).toBe('Tab running');
    expect(button(s, 'Tab', RUNNING)?.label).toBe('Tab turns');
    expect(keyAct(s, 'Tab', TURNS, createWayUp())).toEqual({ clock: 'switch' });
    expect(keyAct(s, 'Digit1', RUNNING, createWayUp())).toEqual({ pace: 1 });
    expect(keyAct(s, 'Digit2', TURNS, createWayUp())).toEqual({ pace: 2 });
    const pace = (clock: ClockNow) => ['Digit1', 'Digit2'].map((c) => button(s, c, clock)).map((k) => [k?.label, !!k?.dim, !!k?.on]);
    expect(pace(TURNS)).toEqual([['1 ×1', true, true], ['2 ×2', true, false]]);
    expect(pace({ ...RUNNING, pace: 2 })).toEqual([['1 ×1', false, false], ['2 ×2', false, true]]);
  });

  it('the way up on a tile of the mouth and nowhere else, labelled as the keys line said; a first press tells, a second goes up', () => {
    const s = start();
    const l = s.level;
    for (let i = 0; i < l.kind.length; i++) {
      if (!walkable(l, i)) continue;
      put(s.bodies[0]!, i % l.w, Math.floor(i / l.w));
      const up = shown(s).filter((k) => k.code in DIRS);
      if (refusal(s, { c: 'leave' }) === null) expect(up.map((k) => [k.code, k.label, k.at])).toEqual([['ArrowLeft', '← or A go up', 'figure']]);
      else expect(up).toEqual([]);
    }
    put(s.bodies[0]!, l.mouth.x, l.mouth.y);
    agrees(s, 'the mouth');
    // The button is the key: pressed twice, freshly, it tells and then goes up.
    const way = createWayUp();
    expect(keyAct(s, 'ArrowLeft', TURNS, way)).toHaveProperty('tell');
    expect(keyAct(s, 'ArrowLeft', TURNS, way)).toEqual({ give: { c: 'leave' } });
    // Anything else between forgets the first push.
    const again = createWayUp();
    expect(keyAct(s, 'ArrowLeft', TURNS, again)).toHaveProperty('tell');
    keyAct(s, 'Tab', TURNS, again);
    expect(keyAct(s, 'ArrowLeft', TURNS, again)).toHaveProperty('tell');
    // Down but awake, it crawls up.
    hurt(s, s.bodies[0]!, 'body', 3);
    expect(button(s, 'ArrowLeft')?.label).toBe('← or A crawl up');
    agrees(s, 'down at the mouth');
  });

  it('nothing once the expedition has ended', () => {
    const s = start();
    put(s.bodies[0]!, s.level.mouth.x, s.level.mouth.y);
    expect(applyCommand(s, { c: 'leave' })).toBe(true);
    for (const clock of CLOCKS) expect(keysShown(s, clock)).toEqual([]);
  });

  it('down but awake: I, the wait, and the crawl said under the figure (no button: a click beside them crawls); out cold, nothing but the clock', () => {
    const s = start();
    hurt(s, s.bodies[0]!, 'body', 3);
    expect(shown(s).filter((k) => k.at !== 'clock').map((k) => k.label)).toEqual(['I bind', 'Space or . wait']);
    expect(captionsOf(s).crawl).toBe('arrows crawl');
    agrees(s, 'down');
    s.bodies[0]!.cold = true;
    expect(shown(s).filter((k) => k.at !== 'clock')).toEqual([]);
    expect(captionsOf(s).crawl).toBeNull();
  });
});

describe('settings', () => {
  /** A store over a stand-in storage, and what it holds. */
  function storage(): { store: ReturnType<typeof makeStore>; kept: Map<string, string> } {
    const kept = new Map<string, string>();
    const backing: StorageLike = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) };
    return { store: makeStore('half-a-share', () => backing), kept };
  }

  it('by default: every drop on, the drawing’s own overhead, less motion as the machine asks', () => {
    const { store, kept } = storage();
    expect(readSettings(store, null)).toEqual({ drops: { seen: true, order: true, hurt: true }, overhead: OVERHEAD.solid, motion: 'system' });
    expect(kept.size).toBe(0);
  });

  it('kept under half-a-share/ keys and read back on the next visit; anything unbelievable kept is not believed', () => {
    const { store, kept } = storage();
    const set = readSettings(store, null);
    set.drops.order = false;
    keepSetting(store, set, 'drops');
    set.motion = 'less';
    keepSetting(store, set, 'motion');
    set.overhead = 0.4;
    keepSetting(store, set, 'overhead');
    expect([...kept.keys()].sort()).toEqual(['half-a-share/drops', 'half-a-share/motion', 'half-a-share/overhead']);
    expect(readSettings(store, null)).toEqual({ drops: { seen: true, order: false, hurt: true }, overhead: 0.4, motion: 'less' });
    kept.set('half-a-share/drops', '{"seen":"no","hurt":false}');
    kept.set('half-a-share/motion', '"wobbly"');
    expect(readSettings(store, null)).toMatchObject({ drops: { seen: true, order: true, hurt: false }, motion: 'system' });
  });

  it("the overhead's is the same value ?overhead= sets: the URL sets what the control shows, and the control what the next visit reads", () => {
    const { store, kept } = storage();
    expect(readSettings(store, '30').overhead).toBe(0.3);
    expect(kept.get('half-a-share/overhead')).toBe('30');
    expect(readSettings(store, null).overhead).toBe(0.3);
    const set = readSettings(store, null);
    set.overhead = 0.75;
    keepSetting(store, set, 'overhead');
    expect(readSettings(store, null).overhead).toBe(0.75);
    // `?overhead=` with no value forgets it, as ever.
    expect(readSettings(store, '').overhead).toBe(OVERHEAD.solid);
  });

  it('less motion: as the machine asks, on, or off', () => {
    const { store } = storage();
    const set = readSettings(store, null);
    expect([lessMotion(set, true), lessMotion(set, false)]).toEqual([true, false]);
    set.motion = 'less';
    expect([lessMotion(set, true), lessMotion(set, false)]).toEqual([true, true]);
    set.motion = 'full';
    expect([lessMotion(set, true), lessMotion(set, false)]).toEqual([false, false]);
  });

  it('applied: a drop switched off does not drop for its cause, the others still do; a flame going out and a fall always do', () => {
    const { store } = storage();
    const set = readSettings(store, null);
    const s = start();
    const all = () => true;
    const sighted = toldOf(s, [{ kind: 'sighted', body: 9, why: 'creatures.sighted.moth' }], all).drop;
    const a = s.bodies[1]!;
    giveOrder(s, 'closer', a, 'party.stop.order');
    const order = toldOf(s, s.events, all).drop;
    const out = toldOf(s, [{ kind: 'out', item: inHand(s, 0, 0)!.id, body: 0, cause: 'spent', why: 'flames.out.spent.torch' }], all).drop;
    const fall = toldOf(s, [{ kind: 'down', body: 1, cold: false, why: 'fight.down.them' }], all).drop;
    expect([sighted, order, out, fall]).toEqual([['seen'], ['order'], ['out'], ['fall']]);
    for (const c of [sighted, order, out, fall, ['hurt'] as const]) expect(dropsFor(set, c)).toBe(true);
    set.drops = { seen: false, order: false, hurt: false };
    expect([sighted, order, ['hurt'] as const].map((c) => dropsFor(set, c))).toEqual([false, false, false]);
    expect([out, fall].map((c) => dropsFor(set, c))).toEqual([true, true]);
    // One off, the others on: a turn with both drops for the other.
    set.drops = { seen: false, order: true, hurt: true };
    expect(dropsFor(set, sighted)).toBe(false);
    expect(dropsFor(set, [...sighted, 'hurt'])).toBe(true);
    expect(dropsFor(set, order)).toBe(true);
    expect(dropsFor(set, [])).toBe(false);
  });
});

describe('the captions', () => {
  it("under each hand: what is there, how it is held, what is left, in the old readout's words; never a number", () => {
    const s = start();
    const torch = inHand(s, 0, 0)!;
    expect(captionsOf(s)).toEqual({ left: ['torch', 'whole'], right: ['empty'], hook: [], figure: null, crawl: null });
    act(s, { c: 'lower', item: torch.id });
    torch.life = Math.floor((torch.life ?? 0) / 2);
    expect(captionsOf(s).left).toEqual(['torch, held low', 'half left']);
    act(s, { c: 'putOut', item: torch.id });
    expect(captionsOf(s).left).toEqual(['torch, unlit, held low', 'half left']);
    const candle = mine(s, 'candle');
    act(s, { c: 'draw', item: candle.id });
    expect(captionsOf(s).right).toEqual(['candle, unlit', 'whole']);
    for (const line of Object.values(captionsOf(s)).flat()) expect(line ?? '').not.toMatch(/\d/);
  });

  it('under the figure, only when there is something to say: how they are and their wounds', () => {
    const s = start();
    expect(captionsOf(s).figure).toBeNull();
    hurt(s, s.bodies[0]!, 'leftArm', 1);
    expect(captionsOf(s).figure).toBe('Hurt: a graze to the left arm.');
    hurt(s, s.bodies[0]!, 'body', 3);
    expect(captionsOf(s).figure).toBe('You are down. Hurt: a grave wound to the body, bleeding; a graze to the left arm.');
  });

  it("under each face: the name, the old foot line's words without it, and the order's words under its speaker", () => {
    const s = start();
    const [a, b, v] = s.party.members;
    a!.opinion = 90;
    b!.opinion = 50;
    v!.opinion = 5;
    expect(faceWordsOf(s)).toEqual([
      { name: 'Aldith Corrow', words: 'thinks well of you', order: null },
      { name: 'Bram Tolley', words: 'has no opinion of you', order: null },
      { name: 'Ivaine Sedge', words: 'has had enough of you', order: null },
    ]);
    giveOrder(s, 'wait', s.bodies[3]!, 'party.stop.order');
    const words = faceWordsOf(s);
    expect(words.map((w) => w.order)).toEqual([null, null, say(s.party.order!.line)]);
    // Down, out cold, bound, dead, gone up: the old words for each; never a number.
    Object.assign(s.bodies[1]!, { down: true, cold: true });
    Object.assign(s.bodies[2]!, { down: true, dead: true });
    s.party.members[2]!.up = true;
    expect(faceWordsOf(s).map((w) => `${w.name}: ${w.words}`)).toEqual(['Aldith Corrow: is down, out cold', 'Bram Tolley: is dead', 'Ivaine Sedge: has gone up']);
    for (const w of faceWordsOf(s)) expect(`${w.name} ${w.words}`).not.toMatch(/\d/);
  });
});

describe('where the strips go', () => {
  it('whole scales: 3 at 800 × 600 and 1280 × 800, 4 at 1920 × 1080; narrow below a width, the party then above the bearer', () => {
    const at = (w: number, h: number) => layoutOf(w, h, 26);
    expect([at(800, 600).scale, at(1280, 800).scale, at(1920, 1080).scale]).toEqual([3, 3, 4]);
    expect([at(800, 600).narrow, at(1280, 800).narrow, at(1920, 1080).narrow]).toEqual([true, false, false]);
    for (const [w, h] of [[800, 600], [1024, 700], [1280, 800], [1440, 900], [1920, 1080]] as const) {
      const l = at(w, h);
      // The hireling is kept in the clear between the strips, at the view's middle height.
      expect(l.keep.x, `${w}`).toBeGreaterThanOrEqual(l.clear.left + 60);
      expect(l.keep.x, `${w}`).toBeLessThanOrEqual(l.clear.right - 60);
      expect(l.keep.y).toBe(Math.round(26 + (h - 26) / 2));
      expect(Number.isInteger(l.scale)).toBe(true);
      expect(l.bearer).toBeLessThanOrEqual(w - 20);
    }
  });
});
