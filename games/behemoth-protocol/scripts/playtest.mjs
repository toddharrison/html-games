// Headless bot playtest: starts a Vite dev server, opens the game in Playwright's headless Chromium
// shell over the DevTools protocol with the game's own bot switch on (`?bot=<style>`, dev only;
// src/input/botSwitch.ts), and lets that bot play real runs: it drives every battle and makes the
// choices at the map, depots, events, and summaries through the screens' own handlers, as it does
// for anyone watching from the dev console. The script only sets up each run on the title (the bot
// never acts there) and reads the page. Logs scene changes, battle snapshots, every choice the bot
// writes to the browser console (`[bot <style>] …`, its spending among them), and every page error,
// and saves screenshots.
//
// Every hull gets turns (src/dev/playtestTurns.ts): a run each, in the Hull row's order, the Class II
// first, round and round. Each run's hull is chosen on the title's run setup with the arrow keys, as
// a player does. A turn ends when its run ends or its even share of the playing time is up; a run
// cut short is dropped (its save deleted, the page reloaded) and the next hull starts a new one.
//
//   npm run playtest [-- [--minutes N] [--hull ID] [--style ID] [--title S] [--speed K] [--out dir] [path]]
//
//   --minutes  how long to play (default 15: two and a half minutes a hull, room for a whole battle each)
//   --hull     one hull to play for the whole time, by chassis id (class2, lance, strider, skimmer,
//              dreadnought, carrier); with a path, it's added to it as `chassis=ID`
//   --style    the bot's play style (cautious, standard, aggressive; default standard)
//   --title    seconds to watch the title's attract mode first, a screenshot every 4 s (default 0)
//   --speed    sim speed (default 2): the page's `?speed`, which also shortens the bot's pauses between battles
//   --out      where the log and screenshots go (default renders/playtest, git-ignored)
//   path       a page to open instead of taking turns (e.g. `/?seed=3&biome=desert` for a practice
//              run), with `bot` and `speed` added unless it names them: the bot plays from it, and
//              Enter carries on from the title, with no hull turns
//
// The log tags every line in a turn with its hull, and ends with a line a hull and a line a run (how
// it ended, how far it got, and what it earned and spent, by the run bench's classes). Screenshots
// are numbered and named `NNN-<hull>-<what>.png`. Exits non-zero if the page threw (on any hull), or
// a battle was on another hull than the turn's. Needs the headless shell (`npx playwright install
// chromium-headless-shell`), or set CHROME_HEADLESS to any Chromium binary.
//
// It patches nothing: the page exposes the game at `window.__ui.game` in dev. Editing a source file
// mid-run makes Vite reload the page; the title is back then, and the run is counted as cut short.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const [value] = args.splice(i, 2).slice(1);
  return value;
};
const minutes = Number(flag('minutes', 15));
const oneHull = flag('hull', undefined);
const style = flag('style', 'standard');
const titleSeconds = Number(flag('title', 0));
const speed = Number(flag('speed', 2));
const outDir = resolve(root, flag('out', 'renders/playtest'));
const pathArg = args.find((a) => !a.startsWith('--'));
/** No path: the hulls take turns from the title. */
const turns = pathArg === undefined;
let path = (pathArg ?? '/').replace(/^\//, '');
const addParam = (p) => (path += `${path.includes('?') ? '&' : '?'}${p}`);
if (oneHull !== undefined && !turns && !/[?&]chassis=/.test(path)) addParam(`chassis=${oneHull}`);
const hasParam = (key) => new RegExp(`[?&]${key}(=|&|$)`).test(path);
if (!hasParam('bot')) addParam(`bot=${style}`);
if (!hasParam('speed')) addParam(`speed=${speed}`);

function findShell() {
  if (process.env.CHROME_HEADLESS) return process.env.CHROME_HEADLESS;
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  const dirs = existsSync(cache) ? readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
  for (const d of dirs) {
    for (const sub of readdirSync(join(cache, d))) {
      const bin = join(cache, d, sub, 'chrome-headless-shell');
      if (existsSync(bin)) return bin;
    }
  }
  throw new Error('No headless Chromium found: run `npx playwright install chromium-headless-shell` or set CHROME_HEADLESS');
}

function launch(bin, profile) {
  // SwiftShader WebGL, or Phaser falls back to Canvas and every text tint shows white.
  const proc = spawn(bin, [
    '--remote-debugging-port=0',
    '--no-first-run',
    `--user-data-dir=${profile}`,
    '--autoplay-policy=no-user-gesture-required',
    // The game's sound plays, but nothing comes out of the speakers.
    '--mute-audio',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    'about:blank',
  ]);
  // The browser must not outlive this script, however it ends: a throw, Ctrl+C, or a timeout's kill.
  // Left alone it runs on for days.
  const reap = () => proc.kill('SIGKILL');
  process.once('exit', reap);
  proc.once('exit', () => process.off('exit', reap));
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => process.exit(1));
  return new Promise((ok, fail) => {
    let err = '';
    proc.stderr.on('data', (d) => {
      err += d;
      const m = /DevTools listening on (ws:\S+)/.exec(err);
      if (m) ok({ proc, ws: m[1] });
    });
    proc.on('exit', (code) => fail(new Error(`browser exited (${code}): ${err}`)));
  });
}

function devtools(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.method) return listeners.forEach((l) => l(msg));
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.error) p.fail(new Error(msg.error.message));
    else p.ok(msg.result);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      pending.set(++id, { ok, fail });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  return new Promise((ok) => (ws.onopen = () => ok({ send, on: (l) => listeners.push(l), close: () => ws.close() })));
}

/** In the page, once it has loaded: the HUD's drive figure (every set a hull has, the Skimmer's skirts and the Strider's legs, not the first alone), for reading. */
const READY = `(async () => {
  window.__treadIntegrity = (await import('/src/sim/behemoth.ts')).treadIntegrity;
  window.__playtest = true;
})()`;

/** In the page: the active scenes, and the battle's state while one runs (the game is at `window.__ui.game` in dev). */
const STATE = `(() => {
  const g = window.__ui.game;
  const scenes = g.scene.getScenes(true).map((s) => s.sys.settings.key).join(',');
  const atTitle = g.scene.isActive('title');
  const s = g.scene.isActive('battle') ? g.scene.getScene('battle') : null;
  if (!s || !s.world) return { scenes, atTitle, battle: null };
  const w = s.world;
  const b = w.behemoth;
  const pct = (i) => Math.round((100 * i.hp) / i.max);
  return {
    scenes,
    atTitle,
    battle: {
      hull: b.chassis.id,
      t: Math.round(w.time),
      x: Math.round(b.x),
      exit: w.exitX,
      enemies: w.enemies.filter((e) => e.alive).length,
      kills: w.stats.kills,
      treads: Math.round(100 * window.__treadIntegrity(b)),
      armor: Math.round(Object.values(b.armor).reduce((a, i) => a + pct(i), 0) / Object.keys(b.armor).length),
      state: b.destroyed ? 'destroyed' : b.immobilized ? 'immobilized' : w.extractedAt !== null ? 'extracted' : 'fighting',
      stand: w.lastStand !== null,
    },
  };
})()`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const deadline = t0 + minutes * 60_000;
const secs = (ms) => `${Math.round((ms - t0) / 1000)}s`;
const log = [];
let errors = 0;
let mismatches = 0;
/** The hull the log is on: the turn's, or with a path, the last battle's (null before one). */
let hull = null;
const note = (line) => {
  const s = `[${secs(Date.now()).padStart(5)}] ${(hull ?? '').padEnd(11)} ${line}`;
  log.push(s);
  console.log(s);
};
/** By hull (`none` before any): runs started, battles seen to their end and how, battles cut short, page errors. */
const tally = new Map();
const count = (h) => {
  if (!tally.has(h)) tally.set(h, { runs: 0, battles: 0, extracted: 0, lost: 0, cut: 0, errors: 0 });
  return tally.get(h);
};
/** Every run watched, in order (`PlaytestRun`), and the one under way, `played` (null between runs). */
const runs = [];
let played = null;

const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
// The hulls in the Hull row's order (its `HULL_CHOICES` is `Object.keys(CHASSIS)`), and the run save's key.
const { CHASSIS } = await server.ssrLoadModule('/src/content/chassis.ts');
const { RUN_SAVE_KEY } = await server.ssrLoadModule('/src/save/runSave.ts');
const { nextTurn, turnOver, newPlaytestRun, readBotLine, runRows } = await server.ssrLoadModule('/src/dev/playtestTurns.ts');
const { BOT_STYLE_IDS } = await server.ssrLoadModule('/src/content/botStyles.ts');
const { summarizeRun } = await server.ssrLoadModule('/src/sim/run.ts');
const ids = Object.keys(CHASSIS);
if (oneHull !== undefined && !ids.includes(oneHull)) {
  await server.close();
  console.error(`--hull: no chassis "${oneHull}" (${ids.join(', ')})`);
  process.exit(2);
}
if (!BOT_STYLE_IDS.includes(style)) {
  await server.close();
  console.error(`--style: no play style "${style}" (${BOT_STYLE_IDS.join(', ')})`);
  process.exit(2);
}
const order = oneHull !== undefined ? [oneHull] : ids;
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const name = (h) => CHASSIS[h]?.name ?? h;

const profile = mkdtempSync(join(tmpdir(), 'behemoth-playtest-'));
const { proc, ws } = await launch(findShell(), profile);
try {
  const cdp = await devtools(ws);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => cdp.send(method, params, sessionId);
  await page('Runtime.enable');
  await page('Page.enable');
  // 2× the 576×324 internal resolution.
  await page('Emulation.setDeviceMetricsOverride', { width: 1152, height: 648, deviceScaleFactor: 1, mobile: false });
  cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      errors++;
      count(hull ?? 'none').errors++;
      const d = msg.params.exceptionDetails;
      note(`EXCEPTION ${d.exception?.description ?? d.text}`);
    }
    // The bot's choices: logged as they come, and its spending and the run's figures read off them.
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'info' && String(msg.params.args[0]?.value).startsWith('[bot ')) {
      const line = msg.params.args[0].value;
      note(line);
      // A turn's run is begun with the turn; with a path, the page's runs are begun as the bot's lines show them.
      if (!played && !turns) runs.push((played = newPlaytestRun(hull ?? '')));
      if (played) readBotLine(played, line);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) {
      if (msg.params.type === 'error') {
        errors++;
        count(hull ?? 'none').errors++;
      }
      note(`console.${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    }
  });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  // A key press: Phaser needs it held for a few frames to see it (~250 ms), and reads its key code.
  const KEY_CODES = { Enter: 13, ArrowUp: 38, ArrowRight: 39 };
  const press = async (key) => {
    const k = { key, code: key, windowsVirtualKeyCode: KEY_CODES[key] };
    await page('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
    await sleep(250);
    await page('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
  };
  const enter = () => press('Enter');
  let shots = 0;
  const shot = async (what) => {
    const { data } = await page('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(outDir, `${String(++shots).padStart(3, '0')}-${hull ? `${hull}-` : ''}${what}.png`), Buffer.from(data, 'base64'));
  };
  /** Once the page has loaded: the game exposed (`window.__ui`), and what the script reads beside it. */
  const ready = async () => {
    for (let i = 0; i < 100 && !(await evaluate('!!window.__ui')); i++) await sleep(100);
    await evaluate(READY);
  };
  const open = async () => {
    await page('Page.navigate', { url: server.resolvedUrls.local[0] + path });
    await sleep(2500);
    await ready();
  };
  const savedRun = () => evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(RUN_SAVE_KEY)}) ?? 'null')?.run ?? null`);
  /** The run under way is over: a run that never reached its summary (cut short, or the page reloaded) takes its figures from its save, as banked. */
  const endRun = async () => {
    if (!played) return;
    const saved = played.outcome === null ? await savedRun() : null;
    if (saved) {
      const s = summarizeRun(saved);
      Object.assign(played, { battles: s.battles, reached: s.reached, sectors: s.sectors, kills: s.kills, earned: s.earned });
    }
    played = null;
  };

  /**
   * A turn's new run, its hull chosen on the title's run setup as a player does. The page is opened
   * afresh with no run saved (but on the first turn, which has it so already), so Enter opens the
   * setup; a run cut short is dropped this way. Up from the first Directive wraps round to the last
   * row (Sectors), then Difficulty, then Hull; right steps along the Hull row; Enter rolls out.
   */
  const startRun = async (id, fresh) => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      if (!fresh || attempt > 1) {
        await evaluate(`localStorage.removeItem(${JSON.stringify(RUN_SAVE_KEY)})`);
        await open();
      }
      await enter();
      await sleep(500);
      for (let i = 0; i < 3; i++) await press('ArrowUp');
      for (let i = 0; i < ids.indexOf(id); i++) await press('ArrowRight');
      await sleep(300);
      await shot('setup');
      await enter();
      await sleep(1000);
      const run = await savedRun();
      if (run) return run;
      note(`no run started (try ${attempt}): the page is opened again`);
    }
    throw new Error(`no run could be started on the ${name(id)}`);
  };

  await open();
  for (let s = 4; s <= titleSeconds; s += 4) {
    await sleep(4000);
    await shot(`title-${s}s`);
  }

  let scenes = '';
  let lastSnapshot = 0;
  let lastState = '';
  /** The battle in view (its hull as the battle has it, its last state and time), till it's left. */
  let battle = null;
  const endBattle = () => {
    const c = count(battle.hull);
    if (battle.state === 'fighting') {
      c.cut++;
      note(`battle cut short at t ${battle.t}s (not counted)`);
    } else {
      c.battles++;
      if (battle.state === 'extracted') c.extracted++;
      else c.lost++;
    }
    if (played) played.stand = battle.stand;
    battle = null;
  };
  const begin = Date.now();
  if (turns) note(`hull turns: ${order.map(name).join(', ')}; a share is ${Math.round((deadline - begin) / order.length / 1000)} s; bot: ${style}`);
  else note(`path: /${path}${oneHull !== undefined && !path.includes(`chassis=${oneHull}`) ? ` (it names its own chassis: --hull ${oneHull} ignored)` : ''}`);
  let turn = null;
  let runEnded = false;
  /** Whether the run has been seen off the title since it started (the title can linger a moment as it rolls out). */
  let leftTitle = false;
  for (;;) {
    const now = Date.now();
    if (turns && (turn === null || turnOver(turn, now, runEnded))) {
      if (battle) endBattle();
      if (turn && !runEnded) note('turn over: the run is cut short');
      await endRun();
      turn = nextTurn(order, turn, now, begin, deadline);
      if (!turn) break;
      hull = turn.hull;
      note(`turn ${turn.n + 1}: the ${name(hull)}, until ${secs(turn.end)} or its run ends`);
      runs.push((played = newPlaytestRun(hull)));
      const run = await startRun(hull, turn.n === 0);
      count(hull).runs++;
      note(`new run on the ${name(run.behemoth.chassis)}: ${run.callsign}, ${run.directive}, ${run.difficulty}, ${run.map.sectors.length} sectors`);
      if (run.behemoth.chassis !== hull) {
        mismatches++;
        note(`MISMATCH: the Hull row gave the ${name(run.behemoth.chassis)}, not the ${name(hull)}`);
      }
      runEnded = false;
      leftTitle = false;
      scenes = '';
      lastState = '';
    }
    if (!turns && now >= deadline) break;
    if (!(await evaluate('window.__playtest === true'))) {
      note('page reloaded (a source file changed?)');
      await ready();
    }
    const st = await evaluate(STATE);
    if (!st.atTitle) leftTitle = true;
    if (st.scenes !== scenes) {
      scenes = st.scenes;
      note(`scenes: ${scenes}`);
      await sleep(1200);
      await shot(scenes.replace(/,/g, '+'));
    }
    const b = st.battle;
    if (b) {
      if (!battle) {
        battle = { hull: b.hull, state: b.state, t: b.t, stand: b.stand };
        if (!turns) hull = b.hull;
        if (played && !played.hull) played.hull = b.hull;
        note(`battle on the ${name(b.hull)}`);
        if (turns && b.hull !== turn.hull) {
          mismatches++;
          note(`MISMATCH: a battle on the ${name(b.hull)} in the ${name(turn.hull)}'s turn`);
        }
      }
      battle.state = b.state;
      battle.t = b.t;
      battle.stand = b.stand;
      if (b.state !== lastState || Date.now() - lastSnapshot > 15_000) {
        lastSnapshot = Date.now();
        lastState = b.state;
        note(`battle t ${b.t}s  x ${b.x}/${b.exit}  enemies ${b.enemies}  kills ${b.kills}  treads ${b.treads}%  armor ${b.armor}%  ${b.state}`);
        await shot(`battle-t${b.t}-${b.state}`);
      }
    } else {
      if (battle) endBattle();
      lastState = '';
      if (st.atTitle && leftTitle && played) {
        // The run is over (lost, or won): the turn ends.
        note('the run is over: back at the title');
        await endRun();
        runEnded = true;
        leftTitle = false;
        if (turns) continue;
      }
      // The bot never acts on the title: with a path, Enter carries on from it (opens the run setup, then rolls out).
      // Everywhere else the bot moves on by itself.
      if (!turns && st.atTitle) await enter();
    }
    await sleep(1000);
  }
  if (battle) endBattle();
  await endRun();
  await shot('end');
  cdp.close();
} finally {
  // A line a hull, in the Hull row's order.
  const rows = [['hull', 'runs', 'battles', 'extracted', 'destroyed/immobilized', 'cut short', 'page errors']];
  for (const h of ids.filter((h) => tally.has(h) || (turns && order.includes(h)))) {
    const c = count(h);
    // With a path, the page starts its runs itself: they aren't counted.
    rows.push([name(h), turns ? c.runs : '-', c.battles, c.extracted, c.lost, c.cut, c.errors].map(String));
  }
  /** A table in the log: the first column left, the rest right-aligned. */
  const noteTable = (table) => {
    const widths = table[0].map((_, i) => Math.max(...table.map((r) => r[i].length)));
    for (const r of table) note(r.map((cell, i) => (i === 0 ? cell.padEnd(widths[i]) : cell.padStart(widths[i]))).join('  '));
  };
  hull = null;
  note(`summary (${turns ? 'runs started by hull turn; ' : ''}battles counted when seen to their end):`);
  noteTable(rows);
  if (runs.length > 0) {
    // A line a run, in the order played: the run bench's figures where the page can tell them.
    note(`runs (the ${style} bot; a line each, in the order played):`);
    noteTable(runRows(runs, name));
    note('ended: won or failed (lived to the end; the Directive complete or not), drive (destroyed in the last stand), reactor (destroyed with');
    note('the drive working), cut (the turn ran out first: its figures are what its save had banked). earned: the run summary\'s, the last');
    note("battle's salvage included. spent: from the bot's console lines, as the run bench counts it: each depot action at its quoted");
    note("price (an install net of what the part it replaced sold back for), and events' costs and losses net of their finds.");
  }
  if (tally.get('none')?.errors) note(`page errors before any hull: ${tally.get('none').errors}`);
  if (mismatches) note(`hull mismatches: ${mismatches}`);
  writeFileSync(join(outDir, 'log.txt'), `${log.join('\n')}\n`);
  proc.kill();
  await server.close();
  // The browser can still be writing its profile as it dies.
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
console.log(`${errors} error(s), ${mismatches} hull mismatch(es); log and screenshots in ${outDir}`);
process.exit(errors > 0 || mismatches > 0 ? 1 : 0);
