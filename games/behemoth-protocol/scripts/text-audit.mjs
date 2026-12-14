// Text audit: opens every screen in Playwright's headless Chromium, stages the states that put the
// most text on it (every weapon, add-on, module, and upgrade for sale in the depot, and each one
// selected; every map node's intel; every event, option, and outcome; the title's run setup; the
// title's attract mode on each hull; the summaries; battles in each mode, a Pursuit's calls and outcomes,
// and the map after one; a playtest bot's tag and its choices on each screen it plays), and runs the
// page's text audit (src/dev/textAudit.ts) on each:
// text off the screen, outside the box it was fitted to, or over other text.
//
//   npm run audit:text [-- [--res 480|576|640] [--only name] [--all] [--out dir]]
//
//   --res   the internal resolution to check (default 576)
//   --only  just the screens whose name starts with this (title, map, event, depot, summary, battle)
//   --all   a screenshot of every state, not only the first of each screen and the ones with problems
//   --out   where the report and screenshots go (default renders/text-audit, git-ignored)
//
// Exits non-zero if it found a problem or the page threw. Needs the headless shell (`npx playwright
// install chromium-headless-shell`), or set CHROME_HEADLESS to any Chromium binary.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const res = Number(flag('res', 576));
const only = flag('only', '');
const everyShot = args.includes('--all');
const outDir = resolve(root, flag('out', 'renders/text-audit'));
const SIZES = { 480: [480, 270], 576: [576, 324], 640: [640, 360] };
const [gameW, gameH] = SIZES[res] ?? SIZES[576];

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

// ── The screens ──────────────────────────────────────────────────────────────────────────────────
// Each visit opens `path` and runs `stage` in the page, which lists the states to check as
// `state(name, fn)`; `fn` puts the screen in that state. In `stage`: `game`, `scene(key)`, and
// `load(path)` for a source module. Scenes' private fields are fair game here (it's JavaScript).

/** In the page, before a visit's `stage`: the helpers it's written with. */
const PRELUDE = `
  const game = window.__ui.game;
  const scene = (key) => game.scene.getScene(key);
  const load = (path) => import(path);
  const states = (window.__states = []);
  const state = (name, fn) => states.push([name, fn]);
  const frames = (n) => new Promise((ok) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : ok()); step(); });
  // A scene restarted with new data, once it's drawn.
  const restart = async (key, data) => { scene(key).scene.restart(data); await frames(3); };
`;

/** A Behemoth with every add-on, a full trailer, and a gun on every mount: the most parts and rows. */
const FULL = 'addons=all&trailer=missilePod,droneBay&weapons=sponsonL:autocannon,sponsonR:rotaryGun,flankL:pulseLaser,flankR:flamethrower';

/** Every add-on and the four-bay trailer holding the Dec 7 modules, so their panels and the profile's labels are checked. */
const NEW_PARTS = 'addons=all&trailer=sentinelBay,hunterBay,bfrCradle,missileErector&grades=reactor:2,fireControl:2';

/** The depot with everything in the game for sale, and every part and stock item selected in turn. */
const DEPOT_STAGE = `
  const { DEPOT_WEAPONS, DEPOT_ADDONS, DEPOT_MODULES, DEPOT_GRADES } = await load('/src/content/depot.ts');
  const d = scene('depot');
  const base = d.ctx.run;
  const stocked = (run, sold = false) => ({
    ...run,
    depot: {
      ...run.depot,
      stock: Object.keys(DEPOT_WEAPONS).map((weapon) => ({ weapon, sold })),
      addons: Object.keys(DEPOT_ADDONS).map((addon) => ({ addon, sold })),
      modules: Object.keys(DEPOT_MODULES).map((module) => ({ module, sold })),
      grades: Object.entries(DEPOT_GRADES).flatMap(([component, gens]) => Object.keys(gens).map((gen) => ({ component, gen: Number(gen), sold }))),
    },
  });
  // Worn all over, so every repair has something to say.
  const worn = (run) => {
    const b = structuredClone(run.behemoth);
    for (const k of ['treads', 'sensors', 'fireControl', 'magazine', 'reactor']) b[k] *= 0.37;
    // One set wrecked: its "Offline" beside the longest set name.
    if (b.drive) b.drive = b.drive.map((hp, i) => (i === 0 ? 0 : hp * 0.37));
    for (const arc of Object.keys(b.armor)) b.armor[arc] *= 0.37;
    for (const h of b.hardpoints) { h.hp *= 0.37; if (h.ammo !== null) h.ammo = 0; }
    for (const a of b.addons) if (a.hp !== null) a.hp *= 0.37;
    if (b.trailer) b.trailer.armor *= 0.37;
    for (const bay of [...(b.trailer?.bays ?? []), ...(b.deck ?? [])]) if (bay) { if (bay.hp !== null) bay.hp *= 0.37; if (bay.loads != null) bay.loads = 0; if (bay.magazines !== undefined) bay.magazines = 0; }
    return { ...run, behemoth: b };
  };
  const runs = {
    rich: stocked(worn(base)),
    broke: { ...stocked(worn(base)), salvage: 7 },
    // Past the flat fee but short of most jobs: the drive's, the outboard treads', and the armor's partial labels, and Rearm all greyed.
    short: { ...stocked(worn(base)), salvage: 40 },
    spent: (() => { const r = stocked(worn(base)); return { ...r, depot: { ...r.depot, actions: 0 } }; })(),
    caches: (() => { const r = stocked(base, true); return { ...r, salvage: 123456, cache: 3, depot: { ...r.depot, actions: 9, total: 9 } }; })(),
  };
  for (const [name, run] of Object.entries(runs)) {
    const open = () => { d.ctx = { ...d.ctx, run }; d.history = []; d.confirmLeave = false; };
    state(name + ' nothing selected', () => { open(); d.stockScroll = 0; d.select(null); });
    state(name + ' leaving', () => { open(); d.selection = null; d.confirmLeave = true; d.refresh(); });
    state(name + ' list scrolled', () => { open(); d.select(null); d.scrollStock(999); });
    for (const id of ['armor', ...d.parts.map((p) => p.id)]) state(name + ' part ' + id, () => { open(); d.select({ kind: 'part', id }); });
    for (const [kind, list] of [['stock', run.depot.stock], ['addon', run.depot.addons], ['module', run.depot.modules], ['grade', run.depot.grades]]) {
      list.forEach((item, index) => state(name + ' ' + kind + ' ' + (item.weapon ?? item.addon ?? item.module ?? item.component + item.gen), () => { open(); d.select({ kind, index }); }));
    }
  }
`;

/**
 * The depot's load line on a hull with lift (the Skimmer, SPEC §5.5): as it stands, and with the
 * pointer on each button that previews a change in load (`before>after`), for each part and for a
 * few heavy and light weapons for sale.
 */
const DEPOT_LIFT_STAGE = `
  const { DEPOT_WEAPONS } = await load('/src/content/depot.ts');
  const d = scene('depot');
  const base = d.ctx.run;
  const run = { ...base, salvage: 123456, depot: { ...base.depot, stock: Object.keys(DEPOT_WEAPONS).map((weapon) => ({ weapon, sold: false })) } };
  const open = () => { d.ctx = { ...d.ctx, run }; d.history = []; d.confirmLeave = false; };
  // The selection panel's buttons (right of the profile and the For sale list): the ones that preview.
  const hoverable = () => d.ui.filter((o) => o.type === 'Rectangle' && o.listenerCount('pointerover') > 0 && o.x > 320);
  state('load line', () => { open(); d.select(null); });
  const picks = [
    ...d.parts.map((p) => ({ kind: 'part', id: p.id })),
    ...['titanCannon', 'bunkerBuster', 'autocannon', 'pulseLaser'].map((w) => ({ kind: 'stock', index: run.depot.stock.findIndex((item) => item.weapon === w) })),
  ];
  for (const sel of picks) {
    open();
    d.select(sel);
    const count = hoverable().length;
    for (let i = 0; i < count; i++) {
      state((sel.id ?? 'stock ' + run.depot.stock[sel.index].weapon) + ' hover ' + i, () => { open(); d.select(sel); hoverable()[i]?.emit('pointerover'); });
    }
  }
`;

/** The map: every node's intel, then the left panel after a battle and after an event. */
const MAP_STAGE = `
  const m = scene('map');
  const run = m.ctx.run;
  const nodes = run.map.sectors[m.sector].nodes;
  for (const n of nodes) state('intel node ' + n.id + ' ' + n.kind, () => { m.hover = { sector: m.sector, node: n.id }; m.drawIntel(); });
  const battle = nodes.find((n) => n.kind === 'battle');
  const at = { sector: m.sector, node: battle.id };
  const report = (mode, taken) => ({ battle: 12, kills: 148, salvage: 1260, bonus: 240, time: 754, objective: { mode, destroyed: 11, total: 12, lost: 1, salvage: 1100 }, ...(taken === undefined ? {} : { taken }) });
  for (const mode of ['breach', 'chase', 'intercept', 'gauntlet']) {
    state('after a ' + mode + ' battle', () => restart('map', { ...m.ctx, run: { ...run, at, path: [at], cache: 3, salvage: 123456, kills: 1480, battle: 12, lastBattle: report(mode, mode === 'chase' ? false : true) } }));
  }
  // A Pursuit's one target, the Monolith's command post: destroyed, or missed and the battle an escape.
  for (const [fate, objective] of [['post destroyed', { mode: 'pursuit', destroyed: 1, total: 1, lost: 0, salvage: 100 }], ['post missed', { mode: 'pursuit', destroyed: 0, total: 1, lost: 1, salvage: 0 }]]) {
    state('after a pursuit battle, ' + fate, () => restart('map', { ...m.ctx, run: { ...run, at, path: [at], cache: 3, salvage: 123456, kills: 1480, battle: 12, lastBattle: { ...report('pursuit', true), objective } } }));
  }
  const event = nodes.find((n) => n.kind === 'event');
  if (event) {
    const { MAP_EVENTS } = await load('/src/content/mapEvents.ts');
    // Every outcome of every option, as the map's panel reports it (set straight into the run: an
    // option is only offered to a Behemoth it's of use to, and this one is whole).
    for (const id of Object.keys(MAP_EVENTS)) {
      MAP_EVENTS[id].options.forEach((opt, i) => opt.outcomes.forEach((_, k) => state('after event ' + id + ' option ' + (i + 1) + ' outcome ' + (k + 1), async () => {
        const map = structuredClone(run.map);
        map.sectors[m.sector].nodes[event.id].event = { ...event.event, id };
        const here = { sector: m.sector, node: event.id };
        await restart('map', { ...m.ctx, run: { ...run, map, at: here, path: [here], next: 'map', salvage: 500, lastEvent: { id, option: i, outcome: k } } });
      })));
    }
  }
`;

/**
 * An event: each option on offer selected, with and without the salvage for it, then its outcome;
 * for the Behemoth as it is, and again worn down with empty racks (the repairs and rearming are
 * only offered to a hull that needs them).
 */
const EVENT_STAGE = `
  const e = scene('event');
  const ctx = e.ctx;
  const worn = structuredClone(ctx.run);
  worn.behemoth.treads *= 0.3;
  for (const arc of Object.keys(worn.behemoth.armor)) worn.behemoth.armor[arc] = 0;
  for (const h of worn.behemoth.hardpoints) if (h.ammo !== null) h.ammo = 0;
  for (const [label, run] of [['', ctx.run], [', worn hull', worn]]) {
    await restart('event', { ...ctx, run });
    const count = scene('event').offered.length;
    for (let i = 0; i < count; i++) {
      state('option ' + (i + 1) + label, async () => { await restart('event', { ...ctx, run }); scene('event').pick(i); });
      state('option ' + (i + 1) + label + ', no salvage', async () => { await restart('event', { ...ctx, run: { ...run, salvage: 0 } }); scene('event').pick(i); });
      state('outcome ' + (i + 1) + label, async () => { await restart('event', { ...ctx, run: { ...run, salvage: 9999 } }); scene('event').pick(i); scene('event').confirm(); });
    }
  }
`;

/** The run summary, with and without the still of the blast (three columns, or two). */
const SUMMARY_STAGE = `
  const s = scene('summary');
  const data = s.summaryData;
  const long = { ...data.summary, callsign: 'Glasya-Labolas', kills: 12480, earned: 123456, time: 35999, battles: 48 };
  state('as it is', () => {});
  state('long names', () => restart('summary', { ...data, summary: long, rank: 1 }));
  state('with the still', () => restart('summary', { ...data, summary: long, rank: 7, shot: 'font_pixel' }));
`;

/** The title: the prompt for a saved run, the score list, and the run setup with every choice. */
const TITLE_STAGE = `
  const t = scene('title');
  const { DIRECTIVE_IDS } = await load('/src/content/directives.ts');
  const { DIFFICULTY_IDS } = await load('/src/content/difficulties.ts');
  const { SECTOR_MAP } = await load('/src/content/tuning.ts');
  state('title', () => {});
  state('abandon the saved run?', () => { t.confirmNew = true; t.refresh(); });
  for (let i = 0; i < DIRECTIVE_IDS.length; i++) {
    for (const d of DIFFICULTY_IDS) {
      for (const n of SECTOR_MAP.sectorChoices) state('setup ' + DIRECTIVE_IDS[i] + ' ' + d + ' ' + n, () => { t.confirmNew = false; t.choose(i); t.setHull('class2'); t.setDifficulty(d); t.setSectors(n); });
    }
  }
  // Each hull, its line, and the summary naming it, with the cursor on the hull's row.
  const { HULL_CHOICES } = await load('/src/scenes/TitleScene.ts');
  for (const h of HULL_CHOICES) {
    for (const d of DIFFICULTY_IDS) {
      for (const n of SECTOR_MAP.sectorChoices) state('setup hull ' + h + ' ' + d + ' ' + n, () => { t.confirmNew = false; t.choose(0); t.setHull(h); t.setDifficulty(d); t.setSectors(n); t.setFocus(DIRECTIVE_IDS.length); });
    }
  }
`;

/**
 * The title with its attract mode held on one hull (`?attract=`): a dozen clips in turn (every biome,
 * the modes, night and a storm), each under the title and under the run setup, so the hull's caption
 * is checked against both.
 */
const TITLE_PREVIEW_STAGE = `
  const t = scene('title');
  const { DIRECTIVE_IDS } = await load('/src/content/directives.ts');
  const demo = scene('demo');
  for (let k = 0; k < 12; k++) {
    const clip = async () => { demo.constructor.next = k; await restart('demo'); };
    state('clip ' + k, async () => { await clip(); t.confirmNew = false; t.choosing = null; t.refresh(); });
    state('clip ' + k + ' run setup', async () => { await clip(); t.choose(0); t.setFocus(DIRECTIVE_IDS.length); });
  }
`;

/** A saved run and a full score list for the title to show (then it's reloaded). */
const TITLE_SAVES = `(async () => {
  const { newRun } = await import('/src/sim/run.ts');
  const { saveRun } = await import('/src/save/runSave.ts');
  const { SCORES_KEY, SCORES_VERSION } = await import('/src/save/scores.ts');
  const run = newRun(7, 'class2', [], {}, [], undefined, 'decapitation', 'normal', 5);
  saveRun({ ...run, callsign: 'Glasya-Labolas', battle: 47, salvage: 123456 });
  const outcomes = ['won', 'failed', 'destroyed'];
  const scores = Array.from({ length: 10 }, (_, i) => ({ callsign: i % 2 ? 'Mephistopheles' : 'Glasya-Labolas', score: 12345678 - i * 1111111, outcome: outcomes[i % 3], reached: 5, sectors: 5, directive: 'decapitation', difficulty: 'normal', seed: i, date: '2026-11-24' }));
  localStorage.setItem(SCORES_KEY, JSON.stringify({ version: SCORES_VERSION, scores }));
})()`;

/** A battle: the HUD as it opens, with the debug readout, in the last stand, each kind of message, and the machine damaged all over. */
const BATTLE_STAGE = `
  const b = scene('battle');
  state('opening', () => {});
  state('debug readout', () => { b.showDebug = true; });
  state('a long message', () => { b.statusMessage = () => 'Extracted\\nSector objective missed\\n11 of 12 engines destroyed (92%): +1100\\nEnter - run summary   R - restart'; });
  state('later', async () => { b.statusMessage = Object.getPrototypeOf(b).statusMessage; b.devTimeScale = 8; await new Promise((ok) => setTimeout(ok, 6000)); b.devTimeScale = 1; });
  // Every part hurt, some of them gone: the machine at its worst, over the status rows and the tally.
  state('damaged', () => {
    const m = b.world.behemoth;
    const set = (integrity, f) => { if (integrity) integrity.hp = integrity.max * f; };
    for (const k of ['sensors', 'fireControl', 'magazine']) set(m[k], 0.4);
    set(m.reactor, 0.7);
    m.hardpoints.forEach((h, i) => set(h.integrity, [0.5, 0.28, 0.12, 0][i % 4]));
    m.addons.forEach((a, i) => set(a.integrity, [0.55, 0][i % 2]));
    for (const arc of Object.keys(m.armor)) set(m.armor[arc], 0.2);
    m.deck.forEach((bay, i) => bay && set(bay.integrity, [0.4, 0][i % 2]));
    if (m.trailer) { set(m.trailer.armor, 0.3); set(m.trailer.frame, 0.5); m.trailer.bays.forEach((bay) => bay && set(bay.integrity, 0.14)); }
  });
  state('paused', () => { b.paused = true; });
`;

/**
 * A Pursuit (SPEC §4.4): a battle's states with the lead on the HUD, then the Monolith's: caught (the
 * lead's CAUGHT and its call), the post missed (its banner), the escape over the line with the post
 * missed, the extraction with it destroyed (the Monolith gone: the lead's row says so), and the post
 * destroyed's banner. The hull can't be hurt (the Monolith would grind it down in the states before),
 * and the outro is held so the battle stays put.
 */
const PURSUIT_STAGE = `${BATTLE_STAGE}
  const { devMonolith, setInvulnerable } = await load('/src/sim/dev.ts');
  setInvulnerable(b.world, true);
  const { completeBattle } = await load('/src/sim/run.ts');
  const call = (what) => { b.objectiveShown = { at: b.world.time, text: b.objectiveCall(what, true, 'commandPost') }; };
  const over = () => { b.won = { ...b.ctx, run: completeBattle(b.ctx.run, b.world) }; b.outro = Infinity; };
  state('caught', () => { b.paused = false; devMonolith(b.world, 'up'); });
  state('post missed', () => { b.world.objective.command.state = 'lost'; b.world.objective.lost = 1; call('lost'); });
  state('escaped, post missed', over);
  state('extracted, post destroyed', () => { const o = b.world.objective; o.lost = 0; o.destroyed = 1; o.command.state = 'destroyed'; devMonolith(b.world, 'kill'); over(); });
  state('post destroyed', () => { b.won = null; call('destroyed'); });
`;

/**
 * A playtest bot at the controls (dev, src/input/botSwitch.ts), off the battle: handed the controls
 * (the longest style name), the screen opened afresh with its pause held so it stays put while it's
 * checked, then each of its moves there in turn: the choice shown with its reason, then taken.
 */
const botStage = (key, moves) => `
  const { setBot } = await load('/src/input/botSwitch.ts');
  const data = scene('${key}').ctx ?? scene('${key}').summaryData;
  const held = async () => { setBot('aggressive'); await restart('${key}', data); scene('${key}').botPace.wait = Infinity; };
  state('bot on', held);
  ${moves}
`;
const MAP_BOT_STAGE = botStage('map', `state('bot selects a road', async () => { await held(); scene('map').botStep(); });`);
const EVENT_BOT_STAGE = botStage('event', `
  state('bot selects an option', async () => { await held(); scene('event').botStep(); });
  state('bot took it', () => scene('event').botStep());
`);
// The first action its policy takes here, shown; then rolling out (asked first, with actions left).
const DEPOT_BOT_STAGE = botStage('depot', `
  state('bot shows its choice', async () => { await held(); scene('depot').botStep(); });
  state('bot rolls out', async () => { await held(); scene('depot').botRefused = true; scene('depot').botStep(); });
`);
const SUMMARY_BOT_STAGE = botStage('summary', '');

/** The hulls besides the Class II (`CHASSIS` order). */
const HULLS = ['lance', 'strider', 'skimmer', 'dreadnought', 'carrier'];

const visits = [
  { name: 'title', path: '/', before: TITLE_SAVES, stage: TITLE_STAGE },
  // The attract mode held on each hull, its caption naming it (SPEC §10).
  ...['class2', ...HULLS].map((id) => ({ name: `title preview ${id}`, path: `/?attract=${id}`, before: TITLE_SAVES, stage: TITLE_PREVIEW_STAGE })),
  ...[3, 11].flatMap((seed) => [1, 2, 3].map((n) => ({ name: `map sector ${n} seed ${seed}`, path: `/?seed=${seed}&map=${n}&sectors=5`, stage: MAP_STAGE }))),
  ...['convoy', 'orders', 'hulk', 'dump', 'drop', 'scavengers', 'workshop', 'relay', 'deserters', 'vault'].map((id) => ({ name: `event ${id}`, path: `/?seed=3&event=${id}`, stage: EVENT_STAGE })),
  { name: 'depot stock hull', path: '/?seed=3&depot=3', stage: DEPOT_STAGE },
  { name: 'depot full hull', path: `/?seed=5&depot=6&${FULL}&grades=reactor:2,fireControl:2&mods=turret.traverse:2,reactor.capacitor:1`, stage: DEPOT_STAGE },
  { name: 'depot new parts', path: `/?seed=5&depot=6&${NEW_PARTS}`, stage: DEPOT_STAGE },
  ...['won', 'failed', 'destroyed'].map((o) => ({ name: `summary ${o}`, path: `/?seed=3&summary=${o}&sectors=5`, stage: SUMMARY_STAGE })),
  { name: 'battle stock hull', path: '/?seed=3', stage: BATTLE_STAGE },
  ...['breach', 'chase', 'intercept', 'gauntlet'].map((mode) => ({
    name: `battle ${mode} full hull`,
    path: `/?seed=4&mode=${mode}&objective=1&directive=${mode === 'chase' ? 'interdiction' : 'decapitation'}&condition=thunderstorm&biome=wasteland&${FULL}`,
    stage: BATTLE_STAGE,
  })),
  // A Pursuit (SPEC §4.4): the lead and the post on the HUD, plain and with a Directive's row over them.
  { name: 'battle pursuit stock hull', path: '/?seed=3&mode=pursuit', stage: PURSUIT_STAGE },
  { name: 'battle pursuit full hull', path: `/?seed=4&mode=pursuit&objective=1&directive=decapitation&condition=thunderstorm&biome=wasteland&${FULL}`, stage: PURSUIT_STAGE },
  // Each hull besides the Class II, in the depot and in battle (SPEC §5.5).
  ...HULLS.flatMap((id) => [
    { name: `depot hull ${id}`, path: `/?seed=3&depot=3&chassis=${id}`, stage: DEPOT_STAGE },
    { name: `battle hull ${id}`, path: `/?seed=3&chassis=${id}`, stage: BATTLE_STAGE },
  ]),
  // The Dreadnought's drive panel at its fullest: two areas and the outboard treads.
  { name: 'depot hull dreadnought outboard', path: '/?seed=3&depot=3&chassis=dreadnought&addons=outerTreads', stage: DEPOT_STAGE },
  // The Skimmer's lift (SPEC §5.5): carried in full on a big reactor (the longest numbers), and past its
  // ceiling on a damaged one, in the depot (the load line and its previews) and in battle (LIFT, OVERLOAD).
  ...[
    ['lift', 'weapons=spine:autocannon&grades=reactor:3&mods=reactor.capacitor:3'],
    ['overload', 'weapons=turret:titanCannon,spine:bunkerBuster&wear=reactor:40'],
  ].flatMap(([name, q]) => [
    { name: `depot hull skimmer ${name}`, path: `/?seed=3&depot=3&chassis=skimmer&${q}`, stage: DEPOT_LIFT_STAGE },
    { name: `battle hull skimmer ${name}`, path: `/?seed=3&chassis=skimmer&${q}`, stage: BATTLE_STAGE },
  ]),
  { name: 'battle last stand', path: `/?seed=6&immobilize=1&condition=storm&biome=wasteland&approach=urban&${FULL}`, stage: BATTLE_STAGE },
  // A playtest bot at the controls: its tag over the battle, and its choices between battles.
  { name: 'battle bot', path: `/?seed=3&bot=aggressive&${FULL}`, stage: BATTLE_STAGE },
  { name: 'map bot', path: '/?seed=3&map=1&sectors=5', stage: MAP_BOT_STAGE },
  { name: 'event bot', path: '/?seed=3&event=hulk', stage: EVENT_BOT_STAGE },
  { name: 'depot bot', path: '/?seed=3&depot=3&wear=treads:40,armor:50,ammo:0', stage: DEPOT_BOT_STAGE },
  { name: 'summary bot', path: '/?seed=3&summary=destroyed&sectors=5', stage: SUMMARY_BOT_STAGE },
].filter((v) => v.name.startsWith(only));

// ── The run ──────────────────────────────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const report = [];
const note = (line) => {
  report.push(line);
  console.log(line);
};
let errors = 0;
/** Each distinct problem, with the first state it showed in and how many states had it. */
const found = new Map();
let checked = 0;

const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
const profile = mkdtempSync(join(tmpdir(), 'behemoth-text-audit-'));
const { proc, ws } = await launch(findShell(), profile);
try {
  const cdp = await devtools(ws);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const page = (method, params) => cdp.send(method, params, sessionId);
  await page('Runtime.enable');
  await page('Page.enable');
  // Twice the internal resolution, so the game draws at an integer scale of 2.
  await page('Emulation.setDeviceMetricsOverride', { width: gameW * 2, height: gameH * 2, deviceScaleFactor: 1, mobile: false });
  cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      errors++;
      const d = msg.params.exceptionDetails;
      note(`EXCEPTION ${d.exception?.description ?? d.text}`);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors++;
      note(`console.error: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    }
  });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  let shots = 0;
  const shot = async (name) => {
    const { data } = await page('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(outDir, `${String(++shots).padStart(3, '0')}-${name.replace(/[^a-z0-9]+/gi, '-')}.png`), Buffer.from(data, 'base64'));
  };
  const base = server.resolvedUrls.local[0].replace(/\/$/, '');
  const open = async (path) => {
    const url = `${base}${path}${path.includes('?') ? '&' : '?'}res=${res}`;
    await page('Page.navigate', { url: path === '/' && res === 576 ? `${base}/` : url });
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      if (await evaluate('!!window.__ui && window.__ui.game.scene.getScenes(true).some((s) => s.sys.settings.key !== "boot")').catch(() => false)) break;
    }
    await sleep(600);
  };

  for (const visit of visits) {
    await open(visit.path);
    if (visit.before) {
      await evaluate(visit.before);
      await open(visit.path);
    }
    let count;
    try {
      count = await evaluate(`(async () => { ${PRELUDE} ${visit.stage} return states.length; })()`);
    } catch (e) {
      errors++;
      note(`${visit.name}: could not stage it: ${e.message.split('\n')[0]}`);
      continue;
    }
    let bad = 0;
    for (let i = 0; i < count; i++) {
      let name;
      try {
        name = await evaluate(`(async () => { const [name, fn] = window.__states[${i}]; await fn(); await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); return name; })()`);
      } catch (e) {
        errors++;
        note(`${visit.name} state ${i}: ${e.message.split('\n')[0]}`);
        continue;
      }
      const problems = await evaluate('window.__ui.audit()');
      checked++;
      let fresh = false;
      for (const p of problems) {
        const key = `${p.scene}|${p.kind}|${p.text}|${p.other ?? ''}`;
        const seen = found.get(key);
        if (seen) seen.count++;
        else {
          fresh = true;
          found.set(key, { ...p, where: `${visit.name}: ${name}`, count: 1 });
        }
      }
      if (problems.length > 0) bad++;
      if (everyShot || i === 0 || fresh) await shot(`${visit.name}-${name}${fresh ? '-PROBLEM' : ''}`);
    }
    note(`${visit.name}: ${count} states, ${bad} with problems`);
  }
  cdp.close();
} finally {
  // The browser is still writing its profile until it's gone.
  const gone = new Promise((ok) => proc.once('exit', ok));
  proc.kill();
  await gone;
  await server.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

note('');
for (const kind of ['off-screen', 'outside-box', 'overlap']) {
  const list = [...found.values()].filter((p) => p.kind === kind);
  if (list.length === 0) continue;
  note(`${kind} (${list.length}):`);
  for (const p of list) {
    const what = kind === 'overlap' ? `"${p.text}" over "${p.other}"` : `"${p.text}"`;
    note(`  ${what}  at ${p.x},${p.y} ${p.w}x${p.h}  [${p.scene}; first in ${p.where}; ${p.count} state${p.count === 1 ? '' : 's'}]`);
  }
}
note(`${checked} states checked at ${gameW}x${gameH}: ${found.size} distinct text problem(s), ${errors} error(s). Report and screenshots in ${outDir}`);
writeFileSync(join(outDir, 'report.txt'), `${report.join('\n')}\n`);
process.exit(found.size > 0 || errors > 0 ? 1 : 0);
