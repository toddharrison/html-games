// Text audit: opens every screen in Playwright's headless Chromium, stages the states that put the
// most text on it (every weapon, add-on, module, and upgrade for sale in the depot, and each one
// selected; every map node's intel; every event, option, and outcome; the title's run setup and its
// locks, and the banners of every lock opened and put back; the service record; the title's attract mode on each hull; the title's notice of the light off by itself, for
// each cause; the summaries, an endless run's
// too; battles in each mode, a Pursuit's calls and outcomes, the map after one, and an endless battle; a playtest bot's tag and its choices
// on each screen it plays), and runs the page's text audit (src/dev/textAudit.ts) on each:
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

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openBrowser, serve, sleep } from '@html-games/tools';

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

/** SwiftShader WebGL, or Phaser falls back to Canvas and every text tint shows white. */
const WEBGL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'];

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
      armorOffer: { gen: 2, sold },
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
    // Two actions bought (the pips past the depot's own, and Buy action's price at its third, -120), too little for the first is the short and broke states.
    bought: (() => { const r = stocked(worn(base)); return { ...r, salvage: 500, depot: { ...r.depot, actions: 3, bought: 2 } }; })(),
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
    state(name + ' armor grade', () => { open(); d.select({ kind: 'armorGrade' }); });
  }
  // The armor's grade over Plate on every zone (the warning that the Plate goes), and a Gen 3 offer over a Gen 2 armor with Plate.
  const plated = (run, fit) => ({ ...run, behemoth: { ...run.behemoth, ...fit, mods: { ...run.behemoth.mods, 'armor.front': { plate: 3 }, 'armor.left': { plate: 3 }, 'armor.right': { plate: 3 }, 'armor.rear': { plate: 3 } } } });
  for (const [name, run] of [['plated', plated(runs.rich, {})], ['plated gen 2', plated({ ...runs.rich, depot: { ...runs.rich.depot, armorOffer: { gen: 3, sold: false } } }, { armorFit: { gen: 2 } })]]) {
    const open = () => { d.ctx = { ...d.ctx, run }; d.history = []; d.confirmLeave = false; };
    state(name + ' armor grade', () => { open(); d.select({ kind: 'armorGrade' }); });
    state(name + ' part armor', () => { open(); d.select({ kind: 'part', id: 'armor' }); });
  }
  // Kinds of armor (SPEC §5.7): reactive at Gen 3 for sale (the tallest offer panel, its two lines), face-hardened
  // at Gen 3 (the widest name, in the list and selected); a hull fitted with reactive armor (its armor panel, a
  // face-hardened Gen 3 to replace it with); a plain higher grade over a plated reactive armor (both amber lines).
  const offered = (run, offer) => ({ ...run, depot: { ...run.depot, armorOffer: { ...offer, sold: false } } });
  const kinds = [
    ['kind reactive', offered(runs.rich, { gen: 3, kind: 'reactive' })],
    ['kind face-hardened', offered(runs.rich, { gen: 3, kind: 'faceHardened' })],
    ['kind fitted', { ...offered(runs.rich, { gen: 3, kind: 'faceHardened' }), behemoth: { ...runs.rich.behemoth, armorFit: { gen: 2, kind: 'reactive' } } }],
    ['kind given up', plated(offered(runs.rich, { gen: 3 }), { armorFit: { gen: 2, kind: 'reactive' } })],
  ];
  for (const [name, run] of kinds) {
    const open = () => { d.ctx = { ...d.ctx, run }; d.history = []; d.confirmLeave = false; };
    state(name + ' list scrolled', () => { open(); d.select(null); d.scrollStock(999); });
    state(name + ' armor grade', () => { open(); d.scrollStock(999); d.select({ kind: 'armorGrade' }); });
    state(name + ' part armor', () => { open(); d.select({ kind: 'part', id: 'armor' }); });
  }
  // Weapon generations (SPEC §8.2a): every weapon for sale at Gen 3 (the widest name, "Gen 3 ballistic missile
  // launcher", in the list and its panel), and every weapon fitted at Gen 3 (its panel, its Install list).
  const stepped = (() => {
    const r = stocked(worn(base));
    const b = structuredClone(r.behemoth);
    for (const h of b.hardpoints) if (h.weapon && DEPOT_WEAPONS[h.weapon]) h.gen = 3;
    return { ...r, behemoth: b, depot: { ...r.depot, stock: r.depot.stock.map((i) => ({ ...i, gen: 3 })) } };
  })();
  {
    const open = () => { d.ctx = { ...d.ctx, run: stepped }; d.history = []; d.confirmLeave = false; };
    state('stepped nothing selected', () => { open(); d.stockScroll = 0; d.select(null); });
    for (const id of d.parts.map((p) => p.id)) state('stepped part ' + id, () => { open(); d.select({ kind: 'part', id }); });
    stepped.depot.stock.forEach((item, index) => state('stepped stock ' + item.weapon, () => { open(); d.select({ kind: 'stock', index }); }));
  }
`;

/**
 * Field trials at the depot (SPEC §9.2): every weapon with one that fits the hull, offered, on loan
 * part way, on loan and passed (with and without the salvage to keep it), leaving with it, and the
 * warning a roll-out stops at (with the held gun, salvage short, and over an empty mount).
 */
const DEPOT_TRIAL_STAGE = `
  const { TRIAL_IDS, TRIALS } = await load('/src/content/trials.ts');
  const { practiceTrial } = await load('/src/sim/practice.ts');
  const { openDepot } = await load('/src/sim/depot.ts');
  const d = scene('depot');
  const base = d.ctx.run;
  const open = (run) => { d.ctx = { ...d.ctx, run }; d.history = []; d.confirmLeave = false; d.warning = null; };
  const at = (run) => ({ ...run, depot: openDepot(run, run.behemoth, 1, 3) });
  for (const id of TRIAL_IDS) {
    const offered = at(practiceTrial(base, id, null));
    if (offered.depot.trial) state('offered ' + id, () => { open(offered); d.select({ kind: 'trial' }); });
    const need = TRIALS[id].need;
    for (const [name, have, salvage] of [['begun', need - 1, 400], ['passed', need, 99999], ['passed, broke', need, 3]]) {
      const run = { ...at(practiceTrial(base, id, have)), salvage };
      if (!run.loan) continue;
      state(name + ' ' + id, () => { open(run); d.select({ kind: 'part', id: run.loan.slot }); });
      if (name === 'passed') state('leaving ' + id, () => { open(run); d.selection = null; d.confirmLeave = true; d.refresh(); });
      // The warning a roll-out stops at while the weapon is neither kept nor handed back: with the held gun, salvage short, and over an empty mount.
      if (name !== 'begun') state('warning ' + name + ' ' + id, () => { open(run); d.selection = null; d.warning = 'stay'; d.refresh(); });
      if (name === 'passed') {
        const empty = { ...run, loan: { ...run.loan, held: { ...run.loan.held, weapon: null, ammo: null } } };
        state('warning empty mount ' + id, () => { open(empty); d.selection = null; d.warning = 'stay'; d.refresh(); });
      }
    }
  }
`;

/** A weapon on trial in battle: each one's opening call, its HUD row, and the call that it's passed. */
const BATTLE_TRIAL_STAGE = `
  const { TRIAL_IDS, TRIALS } = await load('/src/content/trials.ts');
  const { trialLines } = await load('/src/sim/record.ts');
  const { WEAPONS } = await load('/src/content/weapons.ts');
  const b = scene('battle');
  const w = b.world;
  const show = async (weapon, have, text) => { w.trial = { weapon, from: 0, have, need: TRIALS[weapon].need }; b.callQueue.length = 0; b.objectiveShown = { at: w.time, text }; await frames(2); };
  for (const id of TRIAL_IDS) {
    state('on trial ' + id, () => show(id, TRIALS[id].need - 1, 'On trial: ' + WEAPONS[id].name + '\\n' + TRIALS[id].ask));
    state('passed ' + id, () => show(id, TRIALS[id].need, trialLines(id).join('\\n')));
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
  // Each depot as if it were the next choice, so its weapons for sale show, at their generations (SPEC §8.2a).
  for (const n of nodes.filter((n) => n.kind === 'depot')) state('intel node ' + n.id + ' depot near', () => { const options = m.options; m.options = [{ sector: m.sector, node: n.id }]; m.hover = m.options[0]; m.drawIntel(); m.options = options; });
  const battle = nodes.find((n) => n.kind === 'battle');
  const at = { sector: m.sector, node: battle.id };
  // A missed objective says what it cost (the longest figure the extraction pay could lose).
  // What the armor took, at its widest: every figure at three or four digits, other shown (SPEC §5.7).
  const armorTaken = { kinetic: 4321.4, blast: 2876.2, heat: 1543.3, none: 987.1 };
  const report = (mode, taken) => ({ battle: 12, kills: 148, salvage: 1260, bonus: 240, time: 754, objective: { mode, destroyed: 11, total: 12, lost: 1, salvage: 1100 }, ...(taken === undefined ? {} : { taken }), ...(taken === false ? { forfeit: 1240 } : {}), armorTaken });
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

/**
 * The run summary's Commendations list (SPEC §9.1), from `?commend=` (listed as the run's): the
 * summary's states with the URL's four, then every commendation at once, past what fits (the "+N
 * more" line), with and without the still.
 */
const SUMMARY_COMMEND_STAGE = `${SUMMARY_STAGE}
  const { COMMENDATION_IDS } = await load('/src/content/commendations.ts');
  state('every commendation', () => restart('summary', { ...data, summary: long, earned: COMMENDATION_IDS }));
  state('every commendation, with the still', () => restart('summary', { ...data, summary: long, rank: 7, shot: 'font_pixel', earned: COMMENDATION_IDS }));
  const { TRIAL_IDS } = await load('/src/content/trials.ts');
  state('field trials alone', () => restart('summary', { ...data, summary: long, earned: [], authorized: TRIAL_IDS.slice(0, 3) }));
  state('a commendation and field trials, with the still', () => restart('summary', { ...data, summary: long, rank: 7, shot: 'font_pixel', earned: COMMENDATION_IDS.slice(0, 1), authorized: TRIAL_IDS }));
`;

/** The title: the prompt for a saved run, the score list, and the run setup with every choice. */
const TITLE_STAGE = `
  const t = scene('title');
  const { DIRECTIVE_IDS } = await load('/src/content/directives.ts');
  const { DIFFICULTY_IDS } = await load('/src/content/difficulties.ts');
  const { SECTOR_MAP } = await load('/src/content/tuning.ts');
  state('title', () => {});
  state('abandon the saved run? (at roll-out, keep under the cursor)', () => { t.choose(0); t.abandoning = 0; t.refresh(); });
  state('abandon the saved run? (abandon under the cursor)', () => { t.choose(0); t.abandoning = 1; t.refresh(); });
  for (let i = 0; i < DIRECTIVE_IDS.length; i++) {
    for (const d of DIFFICULTY_IDS) {
      for (const n of SECTOR_MAP.sectorChoices) state('setup ' + DIRECTIVE_IDS[i] + ' ' + d + ' ' + n, () => { t.abandoning = null; t.choose(i); t.setHull('class2'); t.setDifficulty(d); t.setSectors(n); });
    }
  }
  // Each hull, its line, and the summary naming it, with the cursor on the hull's row.
  const { HULL_CHOICES, SETUP_ENTRIES } = await load('/src/scenes/TitleScene.ts');
  for (const h of HULL_CHOICES) {
    for (const d of DIFFICULTY_IDS) {
      for (const n of SECTOR_MAP.sectorChoices) state('setup hull ' + h + ' ' + d + ' ' + n, () => { t.abandoning = null; t.choose(0); t.setHull(h); t.setDifficulty(d); t.setSectors(n); t.setFocus(SETUP_ENTRIES); });
    }
  }
  // The service record's entry with nothing new in it (the states above have it marked: never opened).
  state('record entry, nothing new', async () => { (await load('/src/scenes/record.ts')).markRecordViewed(); t.abandoning = null; t.choosing = null; t.refresh(); });
`;

/**
 * The run setup on an empty service record (`?record=fresh`, SPEC §9.1): every Directive, hull,
 * difficulty, and run length with the cursor on it, the locked ones' lines under the rows, and a start refused on each locked one.
 */
const TITLE_LOCKS_STAGE = `
  const t = scene('title');
  const { DIRECTIVE_IDS } = await load('/src/content/directives.ts');
  const { HULL_CHOICES, SETUP_ENTRIES } = await load('/src/scenes/TitleScene.ts');
  state('title, record marked', () => {});
  for (let i = 0; i < DIRECTIVE_IDS.length; i++) {
    state('setup ' + DIRECTIVE_IDS[i], () => { t.choose(i); t.setHull('class2'); });
    // A start on an open one would leave the title: only the locked ones are tried.
    if (i > 0) state('setup ' + DIRECTIVE_IDS[i] + ' refused', () => { t.choose(i); t.setHull('class2'); t.startRun(); });
  }
  for (const h of HULL_CHOICES) {
    state('setup hull ' + h, () => { t.choose(0); t.setHull(h); t.setFocus(SETUP_ENTRIES); });
    if (h !== 'class2') state('setup hull ' + h + ' refused', () => { t.choose(0); t.setHull(h); t.startRun(); });
  }
  // Last, so the states above keep the setup's Normal and 3 sectors. Hard, Very hard, Impossible, and 5 are the ones locked.
  const { DIFFICULTY_IDS } = await load('/src/content/difficulties.ts');
  const { SECTOR_MAP } = await load('/src/content/tuning.ts');
  for (const d of DIFFICULTY_IDS) {
    state('setup difficulty ' + d, () => { t.choose(0); t.setHull('class2'); t.setDifficulty(d); t.setFocus(SETUP_ENTRIES + 1); });
    if (d !== 'easy' && d !== 'normal') state('setup difficulty ' + d + ' refused', () => { t.choose(0); t.setHull('class2'); t.setDifficulty(d); t.startRun(); });
  }
  for (const n of SECTOR_MAP.sectorChoices) {
    state('setup sectors ' + n, () => { t.choose(0); t.setHull('class2'); t.setDifficulty('normal'); t.setSectors(n); t.setFocus(SETUP_ENTRIES + 2); });
    if (n === 5) state('setup sectors ' + n + ' refused', () => { t.choose(0); t.setHull('class2'); t.setDifficulty('normal'); t.setSectors(n); t.startRun(); });
  }
`;

/**
 * The service record's screen (SPEC §9.1), opened from the title: each page at every scroll
 * position, the erase confirm with each answer under the cursor, and the page once erased.
 */
const RECORD_STAGE = `
  const { lastFirst, PAGE_HEIGHTS, recordFrame } = await load('/src/render/text/recordLayout.ts');
  const { RESOLUTION } = await load('/src/config.ts');
  const view = recordFrame(RESOLUTION.width, RESOLUTION.height).list.h;
  const record = async (fn) => {
    if (!scene('record').sys.isActive()) { scene('title').openRecord(); await frames(4); }
    const r = scene('record');
    r.asking = null;
    fn(r);
    r.draw();
  };
  for (const page of ['recognition', 'commendations', 'trials']) {
    for (let k = 0; k <= lastFirst(PAGE_HEIGHTS[page], view); k++) state(page + ' from row ' + k, () => record((r) => { r.page = page; r.first[page] = k; }));
  }
  state('erase confirm', () => record((r) => { r.asking = 0; }));
  state('erase confirm, erase under the cursor', () => record((r) => { r.asking = 1; }));
  state('erased', () => record((r) => { r.answer(1); }));
`;

/**
 * The title with its attract mode held on one hull (`?attract=`): a dozen clips in turn (every biome,
 * the modes, night and a storm), each under the title and under the run setup, so the hull's caption
 * is checked against both.
 */
const TITLE_PREVIEW_STAGE = `
  const t = scene('title');
  const { SETUP_ENTRIES } = await load('/src/scenes/TitleScene.ts');
  const demo = scene('demo');
  for (let k = 0; k < 12; k++) {
    const clip = async () => { demo.constructor.next = k; await restart('demo'); };
    state('clip ' + k, async () => { await clip(); t.abandoning = null; t.choosing = null; t.refresh(); });
    state('clip ' + k + ' run setup', async () => { await clip(); t.choose(0); t.setFocus(SETUP_ENTRIES); });
  }
`;

/** The title with the light off by itself and its notice saying why (render/light/lightChoice.ts), beside the attract mode's caption, and under the run setup. */
const TITLE_NOTICE_STAGE = `
  const t = scene('title');
  const { SETUP_ENTRIES } = await load('/src/scenes/TitleScene.ts');
  state('the light off by itself, and why', () => {});
  state('the light off by itself, under the run setup', () => { t.choose(0); t.setFocus(SETUP_ENTRIES); });
`;

/** A saved run and a full score list for the title to show (then it's reloaded). */
const TITLE_SAVES = `(async () => {
  const { newRun } = await import('/src/sim/run.ts');
  const { saveRun } = await import('/src/save/runSave.ts');
  const { SCORES_KEY, SCORES_VERSION } = await import('/src/save/scores.ts');
  // The longest difficulty's name, in the continue line and the score list's Level column.
  const run = newRun(7, 'class2', [], {}, [], undefined, 'decapitation', 'impossible', 5);
  saveRun({ ...run, callsign: 'Glasya-Labolas', battle: 47, salvage: 123456 });
  const outcomes = ['won', 'failed', 'destroyed'];
  const scores = Array.from({ length: 10 }, (_, i) => ({ callsign: i % 2 ? 'Mephistopheles' : 'Glasya-Labolas', score: 12345678 - i * 1111111, outcome: outcomes[i % 3], reached: 5, sectors: 5, directive: 'decapitation', difficulty: ['normal', 'impossible'][i % 2], seed: i, date: '2026-11-24' }));
  localStorage.setItem(SCORES_KEY, JSON.stringify({ version: SCORES_VERSION, scores }));
})()`;

/** A battle: the HUD as it opens, with the debug readout, in the last stand, each kind of message, and the machine damaged all over. */
const BATTLE_STAGE = `
  const b = scene('battle');
  state('opening', () => {});
  state('debug readout', () => { b.showDebug = true; });
  state('a long message', () => { b.statusMessage = () => 'Extracted\\nSector objective missed: -1240 salvage\\n11 of 12 engines destroyed (92%): +1100\\nEnter - run summary   R - restart'; });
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
 * lead's CAUGHT and its call); its mobile command post (every Pursuit's since Dec 22, 2026) parked in
 * view with its first-sight banner, pulling out (its banner, the HUD's row running), and got away
 * over the line (its banner and row); the post missed (its banner), the escape over the line
 * with the post missed, the extraction with it destroyed (the Monolith gone: the lead's row says so),
 * and the post destroyed's banner. The hull can't be hurt (the Monolith would grind it down in the
 * states before), and the outro is held so the battle stays put.
 */
const PURSUIT_STAGE = `${BATTLE_STAGE}
  const { devMonolith, devMobilePost, setInvulnerable } = await load('/src/sim/dev.ts');
  const { ENEMIES } = await load('/src/content/enemies.ts');
  setInvulnerable(b.world, true);
  const { completeBattle } = await load('/src/sim/run.ts');
  const c = b.world.objective.command;
  const call = (what) => { b.objectiveShown = { at: b.world.time, text: b.objectiveCall(what, true, c.mobile ? 'mobilePost' : 'commandPost') }; };
  const over = () => { b.won = { ...b.ctx, run: completeBattle(b.ctx.run, b.world) }; b.outro = Infinity; };
  state('caught', () => { b.paused = false; devMonolith(b.world, 'up'); });
  state('post parked, first sight', async () => { devMobilePost(b.world, 'here'); b.objectiveShown = { at: b.world.time, text: ENEMIES.mobilePost.callout.text }; await frames(2); });
  state('post pulling out', async () => { devMobilePost(b.world, 'run'); await frames(4); });
  state('post escaped', () => { c.state = 'lost'; c.mobile.state = 'escaped'; b.world.objective.lost = 1; call('lost'); });
  state('post missed', () => { c.state = 'lost'; c.mobile.state = 'running'; b.world.objective.lost = 1; call('lost'); });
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

/**
 * Sappers (SPEC §7.5): a team aboard going for each part it can (the banner names the part), a
 * charge set (its banner, and the fuse round the part on the schematic), and a charge laid ahead;
 * beside them a trench's first-sight banner (SPEC §4.5 "Trenches"). Enemies held and the hull unhurt, so each state stays as staged.
 */
const SAPPER_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devSappers, devTrench, setInvulnerable } = await load('/src/sim/dev.ts');
  const { sapperTargetKind } = await load('/src/sim/sappers.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  const m = w.behemoth;
  const parts = [...m.hardpoints.map((h) => h.slot.id), 'sensors', 'reactor'].filter((id) => sapperTargetKind(m, id));
  for (const id of parts) state('boarders for ' + id, async () => { devSappers(w, 'aboard', id); await frames(2); });
  state('charge set', async () => { devSappers(w, 'set'); await frames(2); });
  state('charge laid', async () => { devSappers(w, 'laid'); await frames(2); });
  // The first trench in view (SPEC §4.5 "Trenches"): one dug ahead with squads, its banner called at once.
  state('trench banner', async () => { devTrench(w, 3); w.trenchCall = 0; await frames(2); });
`;

/**
 * Enemy generations (SPEC §8.2a): each generation's first-sight banner (the sim's event put through the
 * banner's own words) over a Gen 2 and a Gen 3 heavy weapons team (the widest name, "Gen 3 heavy weapons
 * team", is the dev console's, not the screen's: no unit's name is drawn on the battlefield) with their bars.
 * Enemies held and the hull unhurt, so each state stays as staged.
 */
const GENS_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devSpawn, setInvulnerable } = await load('/src/sim/dev.ts');
  const { eventCall } = await load('/src/scenes/battleBanner.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  for (const gen of [2, 3]) {
    state('gen ' + gen + ' banner', async () => {
      devSpawn(w, 'weaponsTeam', 'near', gen);
      const queue = [];
      eventCall({ type: 'genSighted', gen }, w, b.banner, queue, null);
      b.objectiveShown = { at: w.time, text: queue[0] };
      await frames(2);
    });
  }
`;

/**
 * Jump troops (SPEC §7.7): the first-sight banner (the callout's text, over a pair with one in the
 * air), then the pair held on the ground. Enemies held and the hull unhurt, so each state stays.
 */
const JUMP_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devJumpTroops, setInvulnerable } = await load('/src/sim/dev.ts');
  const { ENEMIES } = await load('/src/content/enemies.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  state('jump troops first sight, one in the air', async () => { devJumpTroops(w, 'air'); b.objectiveShown = { at: w.time, text: ENEMIES.jumpTroops.callout.text }; await frames(2); });
  state('jump troops on the ground', async () => { devJumpTroops(w, 'ground'); await frames(2); });
`;

/**
 * The mobile radar (SPEC §7.8): the first-sight banner (the callout's text) over a radar beside a
 * field battery, tracking, then one beside a missile launcher and one alone. Enemies held and the
 * hull unhurt, so each state stays as staged.
 */
const RADAR_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devRadar, setInvulnerable } = await load('/src/sim/dev.ts');
  const { ENEMIES } = await load('/src/content/enemies.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  state('radar first sight, beside a battery', async () => { devRadar(w, 'battery'); b.objectiveShown = { at: w.time, text: ENEMIES.mobileRadar.callout.text }; await frames(2); });
  state('radar beside a launcher', async () => { devRadar(w, 'launcher'); await frames(2); });
  state('radar alone', async () => { devRadar(w, 'none'); await frames(2); });
`;

/**
 * The siege tanks (SPEC §7.1): each one's first-sight banner (its callout's text) over it, put on
 * screen ahead, the siege tank first, then the twin and the barrage tank beside the ones before.
 * Enemies held and the hull unhurt, so each state stays as staged.
 */
const SIEGE_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devSpawn, setInvulnerable } = await load('/src/sim/dev.ts');
  const { ENEMIES } = await load('/src/content/enemies.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  for (const id of ['siegeTank', 'twinSiegeTank', 'barrageTank']) {
    state(ENEMIES[id].name.toLowerCase() + ' first sight', async () => { devSpawn(w, id, 'near'); b.objectiveShown = { at: w.time, text: ENEMIES[id].callout.text }; await frames(2); });
  }
`;

/**
 * The tank the brake brings (SPEC §7.14): its warning banner for each kind (`devChaser`), the siege
 * tank, then the twin and the barrage tank. Enemies held and the hull unhurt, so each state stays as staged.
 */
const CHASER_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devChaser, setInvulnerable } = await load('/src/sim/dev.ts');
  const { ENEMIES } = await load('/src/content/enemies.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  for (const id of ['siegeTank', 'twinSiegeTank', 'barrageTank']) {
    state(ENEMIES[id].name.toLowerCase() + ' closing', async () => { w.chaser.warning = null; devChaser(w, id); await frames(2); });
  }
`;

/**
 * The scrambler (SPEC §7.15): its first-sight banner (the callout's text) over one put down where it
 * has the hull, with `SCRAMBLER LOCKING` under it; that line alone, a fresh one taking its lock; then
 * `CONTROLS SWITCHED` once a lock takes hold, alone and beside the brake's tank warning. The switched
 * line blinks: each of its states waits for it to be shown (the audit reads only what is shown).
 * Enemies held (their locks are stepped all the same) and the hull unhurt.
 */
const SCRAMBLER_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devChaser, devScrambler, setInvulnerable } = await load('/src/sim/dev.ts');
  const { ENEMIES } = await load('/src/content/enemies.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  const shown = async (words) => { for (let i = 0; i < 240 && !(b.hud.warning.visible && b.hud.warning.text === words); i++) await frames(1); };
  state('scrambler first sight, taking its lock', async () => { devScrambler(w); b.objectiveShown = { at: w.time, text: ENEMIES.scrambler.callout.text }; await frames(2); });
  state('scrambler locking', async () => { w.enemies = w.enemies.filter((e) => !e.def.scrambler); b.objectiveShown = null; await frames(2); devScrambler(w); await shown('SCRAMBLER LOCKING'); });
  state('controls switched', async () => { await shown('CONTROLS SWITCHED'); });
  state('controls switched beside the brake tank', async () => { w.chaser.warning = null; devChaser(w, 'siegeTank'); await frames(2); await shown('CONTROLS SWITCHED'); });
`;

/**
 * The heavy laser tower (SPEC §7.11): its first-sight banner (its callout's text) over it, set in
 * view ahead (`devLaser`'s near). Enemies held and the hull unhurt, so the state stays as staged.
 */
const LASER_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devLaser, setInvulnerable } = await load('/src/sim/dev.ts');
  const { ENEMIES } = await load('/src/content/enemies.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  state('laser tower first sight', async () => { devLaser(w, 'near'); b.objectiveShown = { at: w.time, text: ENEMIES.laserTower.callout.text }; await frames(2); });
`;

/**
 * The APC (SPEC §7.10): its first-sight banner (its callout's text) over one on its run with a full
 * load, its riders on its deck; then one stopped at its drop point beside it. Enemies held and the
 * hull unhurt, so each state stays as staged.
 */
const APC_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devApc, setInvulnerable } = await load('/src/sim/dev.ts');
  const { ENEMIES } = await load('/src/content/enemies.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  state('apc first sight, on its run', async () => { devApc(w, 'run', { inside: ['infantry', 'sappers'], riders: 'infantry' }); b.objectiveShown = { at: w.time, text: ENEMIES.apc.callout.text }; await frames(2); });
  state('apc at its drop point', async () => { devApc(w, 'drop', { inside: ['weaponsTeam'], riders: 'jumpTroops' }); await frames(2); });
`;

/**
 * The infantry regiment (SPEC §7.12): its first-sight banner (its callout's text) over its sixteen
 * riflemen in a line across the field ahead (\`devRegiment\`'s near). Enemies held and the hull
 * unhurt, so the state stays as staged.
 */
const REGIMENT_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devRegiment, setInvulnerable } = await load('/src/sim/dev.ts');
  const { ENEMIES } = await load('/src/content/enemies.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  state('regiment first sight, packed', async () => { devRegiment(w, 'near'); b.objectiveShown = { at: w.time, text: ENEMIES.infantryRegiment.callout.text }; await frames(2); });
`;

/**
 * The command jeep (SPEC §7.13): its first-sight banner (its callout's text) over it behind a gun, a
 * tank, and a squad, its ring and their marks shown (\`devJeep\`'s guns); then the call when it is
 * destroyed (the scene's own, from its \`commandLost\`). Enemies held and the hull unhurt, so each
 * state stays as staged.
 */
const JEEP_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devJeep, setInvulnerable } = await load('/src/sim/dev.ts');
  const { destroyEnemy } = await load('/src/sim/enemies.ts');
  const { ENEMIES } = await load('/src/content/enemies.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  state('command jeep first sight, behind its units', async () => { devJeep(w, 'guns'); b.objectiveShown = { at: w.time, text: ENEMIES.commandJeep.callout.text }; await frames(2); });
  state('command jeep destroyed', async () => { for (const e of w.enemies) if (e.def.command && e.alive) destroyEnemy(w, e, 'shot'); await frames(3); });
`;

/**
 * The mobile command post (SPEC §7.9), in a Decapitation objective battle that has it: its first-sight
 * banner over it, parked in view (`devMobilePost`'s here); its pull-out's banner (the event's own call)
 * and the HUD's row with it running; then the row and the calls as it is destroyed, escapes, and is
 * bypassed. Enemies held and the hull unhurt, so each state stays as staged.
 */
const MOBILE_POST_STAGE = `
  const b = scene('battle');
  const w = b.world;
  const { devMobilePost, setInvulnerable } = await load('/src/sim/dev.ts');
  const { ENEMIES } = await load('/src/content/enemies.ts');
  setInvulnerable(w, true);
  w.dev.frozen = true;
  const c = w.objective.command;
  const call = (what) => { b.objectiveShown = { at: w.time, text: b.objectiveCall(what, true, 'mobilePost') }; };
  state('mobile post first sight, parked', async () => { devMobilePost(w, 'here'); b.objectiveShown = { at: w.time, text: ENEMIES.mobilePost.callout.text }; await frames(2); });
  state('mobile post pulling out', async () => { devMobilePost(w, 'run'); await frames(4); });
  state('mobile post destroyed', () => { c.state = 'destroyed'; call('destroyed'); });
  state('mobile post escaped', () => { c.state = 'lost'; c.mobile.state = 'escaped'; call('lost'); });
  state('mobile post bypassed', () => { c.state = 'lost'; c.mobile.state = 'running'; call('lost'); });
`;

// ── No extraction on the title (SPEC §3.2) ──────────────────────────────────────────────────────

/**
 * The run setup's fourth entry: with the cursor on it, refused, and refused for a locked hull with
 * it (locked, `?record=fresh`); or chosen, its Difficulty and Sectors dimmed and the line under the
 * rows saying why, the cursor on it and on the Hull row with each hull (open, `?commend=scrapMerchant`).
 */
const TITLE_ENDLESS_STAGE = `
  const t = scene('title');
  const { HULL_CHOICES, NO_EXTRACTION_ENTRY, SETUP_ENTRIES } = await load('/src/scenes/TitleScene.ts');
  const { pageRecord } = await load('/src/scenes/record.ts');
  const { lockFor } = await load('/src/sim/record.ts');
  const open = () => { t.abandoning = null; t.choose(NO_EXTRACTION_ENTRY); t.setHull('class2'); };
  state('no extraction, cursor on it', open);
  if (lockFor(pageRecord(), { noExtraction: true })) {
    state('no extraction refused', () => { open(); t.startRun(); });
    state('no extraction refused, locked hull', () => { open(); t.setHull('skimmer'); t.startRun(); });
  } else {
    for (const h of HULL_CHOICES) state('no extraction hull ' + h, () => { open(); t.setHull(h); t.setFocus(SETUP_ENTRIES); });
    // The other two rows' choices as a Directive left them: dimmed whatever they are.
    state('no extraction over very hard, 5 sectors', () => { t.choose(0); t.setDifficulty('veryHard'); t.setSectors(5); open(); t.setFocus(SETUP_ENTRIES); });
  }
`;

/**
 * The Select machine window (SPEC §3.2 "Survivors"): confirming No extraction opens it. First with
 * the cursor on the first survivor (or, with none, as it opens), then on every row in turn, each
 * with its lines under the list; then closed, the setup as it was. `?survivors=N` puts N samples
 * on it (the first and the last share the longest callsign and hull); `?record=all` opens every hull.
 */
const TITLE_MACHINES_STAGE = `
  const t = scene('title');
  const { NO_EXTRACTION_ENTRY } = await load('/src/scenes/TitleScene.ts');
  const open = () => { t.closeMachines(); t.abandoning = null; t.choose(NO_EXTRACTION_ENTRY); t.setHull('class2'); t.startRun(); };
  const on = (i) => { open(); t.moveMachine(i); };
  open();
  const n = t.machines.length;
  const hulls = t.machines.filter((m) => typeof m === 'string').length;
  if (hulls < n) state('select machine, cursor on the first survivor', () => on(hulls));
  for (let i = 0; i < n; i++) state('select machine, cursor on row ' + (i + 1), () => on(i));
  // The first survivor (the fullest fit) with a Gen 3 face-hardened armor: the longest name of an armor on its line.
  if (hulls < n) state('select machine, a survivor with an armor of a kind', () => { open(); const m = t.machines[hulls]; t.machines[hulls] = { ...m, behemoth: { ...m.behemoth, armorFit: { gen: 3, kind: 'faceHardened' } } }; t.moveMachine(hulls); });
  state('select machine, opened on the last hull', () => { t.closeMachines(); t.choose(NO_EXTRACTION_ENTRY); t.setHull(t.machines[hulls - 1]); t.startRun(); });
  state('select machine closed, the setup as it was', () => { open(); t.closeMachines(); t.refresh(); });
`;

/** The title with an endless best: its line alone, or under a full score list (and a saved run). */
const TITLE_BEST_STAGE = `
  const t = scene('title');
  state('title', () => {});
  state('record entry, nothing new', async () => { (await load('/src/scenes/record.ts')).markRecordViewed(); t.abandoning = null; t.choosing = null; t.refresh(); });
`;

/**
 * The secret phrase's banner on the title (SPEC §9.1 "The secret phrase"), over a saved run's prompt
 * and the score list: the phrase typed key by key through the title (`typePhrase`), on a page whose
 * locks `?locks=` set, so what the browser keeps is never touched.
 */
const TITLE_PHRASE_STAGE = `
  const t = scene('title');
  const { PHRASE } = await load('/src/scenes/phrase.ts');
  state('the phrase typed', () => { for (const k of PHRASE) t.typePhrase(k); });
`;

/**
 * An endless battle (SPEC §3.2): a battle's states with the endless tally on the HUD, then a supply
 * line crossed (its banner), the tally's salvage at its widest, the longest banner a line can call, and the death message's endless
 * line at its longest. The hull can't be hurt, so it stays put for each. The death line's distance is the
 * farthest a real run shows: from line 400, just short of line 401, 1,002,499 m at two units a metre
 * (`SCALE`; it was 200,499 on the old scale of ten).
 */
const ENDLESS_BATTLE_STAGE = `${BATTLE_STAGE}
  const { devSupplyLine, setInvulnerable } = await load('/src/sim/dev.ts');
  const { supplyLineCall } = await load('/src/scenes/endless.ts');
  setInvulnerable(b.world, true);
  const live = () => { b.paused = false; b.statusMessage = Object.getPrototypeOf(b).statusMessage; };
  state('supply line crossed', async () => { live(); devSupplyLine(b.world); await frames(4); });
  state('the most salvage a tally shows', async () => { live(); b.world.stats.salvage = 12345678; await frames(4); });
  state('the longest supply line call', () => { live(); b.objectiveShown = { at: b.world.time, text: supplyLineCall({ type: 'supplyLine', line: 1234, x: 0, rearmed: 0, repaired: 25, threat: 0, doctrine: 'raiders' }) }; });
  state('the death message', () => { b.statusMessage = () => 'Reactor detonated\\nGlasya-Labolas is lost\\n1234 destroyed in the blast\\nHeld out 999s against 99 waves\\nRun over at 1,002,499 m, 1234 supply lines crossed\\nEnter - run summary   R - restart'; });
`;

/**
 * The endless summary (SPEC §3.2): as previewed (a new best), then at the widest it gets (a long
 * callsign and hull, a run from a late line with the biggest numbers, a storm), its best beaten, the
 * first ever, short of it, and a practice run's; with and without the still; with every commendation.
 */
const ENDLESS_SUMMARY_STAGE = `
  const s = scene('summary');
  const data = s.summaryData;
  const { COMMENDATION_IDS } = await load('/src/content/commendations.ts');
  const { endlessScore } = await load('/src/sim/endless.ts');
  const { ENDLESS, SCALE } = await load('/src/content/tuning.ts');
  const e = data.endless;
  // The longest a real summary shows, not longer (tests/render/metres.test.ts): a run from line 400 stopped just
  // short of line 401, with 999,999 salvage (its row, 34 characters, fills the three-column width at 480 exactly;
  // 1,234,567 would clip the row's label) and 1,234 blast kills, scored by the game's own rule. Its best is that score.
  const far = { distance: (401 * ENDLESS.lineSpacing) / SCALE.unitsPerMetre - 1, salvage: 999999, blastKills: 1234 };
  const score = endlessScore(far);
  const previous = { ...e.best.previous, score: score.total, callsign: 'Glasya-Labolas' };
  const long = { ...e, callsign: 'Glasya-Labolas', hull: 'dreadnought', biome: 'wasteland', condition: 'thunderstorm', distance: far.distance, startLine: 400, lines: 1234, kills: 123456, salvage: far.salvage, time: 35999, blast: { kills: far.blastKills, best: 'heavyTank', stand: { time: 999, waves: 99 } }, score, best: { counted: true, beaten: true, previous } };
  const as = (best, more = {}) => restart('summary', { ...data, endless: { ...long, best }, ...more });
  state('as it is', () => {});
  state('long names, new best', () => as(long.best));
  state('the first best', () => as({ counted: true, beaten: true, previous: null }));
  state('short of the best', () => as({ counted: true, beaten: false, previous }));
  state('practice', () => as({ counted: false, beaten: false, previous }));
  state('with the still', () => as(long.best, { shot: 'font_pixel' }));
  state('every commendation', () => as(long.best, { earned: COMMENDATION_IDS }));
  state('every commendation, with the still', () => as(long.best, { shot: 'font_pixel', earned: COMMENDATION_IDS }));
`;

/**
 * The longest endless best there could be on the title: the widest numbers (the farthest real run's, as the endless
 * summary's stage has it: 1,002,499 m and its score), callsign, and hull. Written as the game writes one, with the
 * scale its metres are counted at (`save/endless.ts`), so it is read as written.
 */
const ENDLESS_BEST = `(async () => {
  const { ENDLESS_KEY, ENDLESS_VERSION } = await import('/src/save/endless.ts');
  const { endlessScore } = await import('/src/sim/endless.ts');
  const { ENDLESS, SCALE } = await import('/src/content/tuning.ts');
  const distance = (401 * ENDLESS.lineSpacing) / SCALE.unitsPerMetre - 1;
  const score = endlessScore({ distance, salvage: 999999, blastKills: 1234 }).total;
  localStorage.setItem(ENDLESS_KEY, JSON.stringify({ version: ENDLESS_VERSION, unitsPerMetre: SCALE.unitsPerMetre, best: { score, distance, callsign: 'Glasya-Labolas', hull: 'dreadnought', seed: 7, date: '2026-12-15' } }));
})()`;

/** The hulls besides the Class II (`CHASSIS` order). */
const HULLS = ['lance', 'strider', 'skimmer', 'dreadnought', 'carrier'];

const visits = [
  { name: 'title', path: '/', before: TITLE_SAVES, stage: TITLE_STAGE },
  { name: 'title locks', path: '/?record=fresh', stage: TITLE_LOCKS_STAGE },
  // No extraction (SPEC §3.2): locked, and open; the endless best's line alone, and under five top runs.
  { name: 'title endless locked', path: '/?record=fresh', stage: TITLE_ENDLESS_STAGE },
  { name: 'title endless open', path: '/?commend=scrapMerchant', stage: TITLE_ENDLESS_STAGE },
  // The Select machine window: no survivors (every hull open), three, and eight under every hull (its tallest).
  { name: 'title machines none', path: '/?record=all', stage: TITLE_MACHINES_STAGE },
  { name: 'title machines three', path: '/?commend=scrapMerchant&survivors=3', stage: TITLE_MACHINES_STAGE },
  { name: 'title machines eight', path: '/?record=all&survivors=8', stage: TITLE_MACHINES_STAGE },
  { name: 'title endless best alone', path: '/', before: `(async () => { localStorage.removeItem((await import('/src/save/scores.ts')).SCORES_KEY); localStorage.removeItem((await import('/src/save/runSave.ts')).RUN_SAVE_KEY); await ${ENDLESS_BEST}; })()`, stage: TITLE_BEST_STAGE },
  { name: 'title endless best under top runs', path: '/', before: `(async () => { await ${TITLE_SAVES}; await ${ENDLESS_BEST}; })()`, stage: TITLE_BEST_STAGE },
  // The secret phrase's banners: every lock opened (from earned), and put back (from open).
  { name: 'title phrase opens', path: '/?locks=earned', before: TITLE_SAVES, stage: TITLE_PHRASE_STAGE },
  { name: 'title phrase closes', path: '/?locks=open', before: TITLE_SAVES, stage: TITLE_PHRASE_STAGE },
  // The service record: every kind and commendation's text (all), and every silhouette (fresh).
  ...['all', 'fresh'].map((r) => ({ name: `record ${r}`, path: `/?record=${r}`, stage: RECORD_STAGE })),
  // The light off by itself (render/light/lightChoice.ts), each cause's notice pretended (`?lightcheck=`), beside the widest hull's caption and over the score list.
  ...['software', 'slow', 'nowebgl2'].map((cause) => ({ name: `title light off ${cause}`, path: `/?lightcheck=${cause}&attract=carrier`, before: TITLE_SAVES, stage: TITLE_NOTICE_STAGE })),
  // The attract mode held on each hull, its caption naming it (SPEC §10).
  ...['class2', ...HULLS].map((id) => ({ name: `title preview ${id}`, path: `/?attract=${id}`, before: TITLE_SAVES, stage: TITLE_PREVIEW_STAGE })),
  ...[3, 11].flatMap((seed) => [1, 2, 3].map((n) => ({ name: `map sector ${n} seed ${seed}`, path: `/?seed=${seed}&map=${n}&sectors=5`, stage: MAP_STAGE }))),
  // Decapitation's last sector: its Pursuit shown as a Breach until the Monolith is identified (fresh), and as itself (all).
  ...['fresh', 'all'].map((r) => ({ name: `map final decapitation record ${r}`, path: `/?seed=3&map=3&sectors=3&directive=decapitation&record=${r}`, stage: MAP_STAGE })),
  // On Easy the Monolith does not come: the last objective is the high command behind a Breach wall.
  { name: 'map final decapitation easy', path: '/?seed=3&map=3&sectors=3&directive=decapitation&difficulty=easy&record=all', stage: MAP_STAGE },
  // A Decapitation objective whose command post is the mobile one (SPEC §7.9): seed 3's first two are.
  { name: 'map decapitation mobile post', path: '/?seed=3&map=1&sectors=3&directive=decapitation', stage: MAP_STAGE },
  ...['convoy', 'orders', 'hulk', 'dump', 'drop', 'scavengers', 'workshop', 'relay', 'deserters', 'vault'].map((id) => ({ name: `event ${id}`, path: `/?seed=3&event=${id}`, stage: EVENT_STAGE })),
  { name: 'depot stock hull', path: '/?seed=3&depot=3', stage: DEPOT_STAGE },
  { name: 'depot full hull', path: `/?seed=5&depot=6&${FULL}&grades=reactor:2,fireControl:2&mods=turret.traverse:2,reactor.capacitor:1`, stage: DEPOT_STAGE },
  { name: 'depot new parts', path: `/?seed=5&depot=6&${NEW_PARTS}`, stage: DEPOT_STAGE },
  // Field trials (SPEC §9.2), on the stock hull and on the one with the longest mount names.
  ...['class2', 'dreadnought'].flatMap((id) => [
    { name: `depot trial ${id}`, path: `/?seed=3&depot=3&chassis=${id}`, stage: DEPOT_TRIAL_STAGE },
    { name: `battle trial ${id}`, path: `/?seed=3&chassis=${id}&trial=railgun&${id === 'class2' ? FULL : ''}`, stage: BATTLE_TRIAL_STAGE },
  ]),
  { name: 'map trial', path: '/?seed=3&map=1&sectors=5&trial=ballisticMissile', stage: MAP_STAGE },
  ...['won', 'failed', 'destroyed'].map((o) => ({ name: `summary ${o}`, path: `/?seed=3&summary=${o}&sectors=5`, stage: SUMMARY_STAGE })),
  ...['won', 'destroyed'].map((o) => ({ name: `summary commendations ${o}`, path: `/?seed=3&summary=${o}&sectors=5&commend=firstExtraction,objectiveTaken,skirtChaser,deepStrike`, stage: SUMMARY_COMMEND_STAGE })),
  { name: 'battle stock hull', path: '/?seed=3', stage: BATTLE_STAGE },
  // Weapon generations on the HUD's strip (SPEC §8.2a): a stepped gun on every trigger, a Gen 1 and a Gen 3 of the AP guns
  // on one, and the widest rows (a Gen 3 howitzer on incendiary, two Gen 3 autocannon on one trigger).
  { name: 'battle stepped weapons', path: '/?seed=3&gens=turret:3,prow:2,spine:3,flankR:3,pd:2&shells=turret:canister', stage: BATTLE_STAGE },
  { name: 'battle stepped widest', path: '/?seed=3&weapons=turret:siegeHowitzer,prow:autocannon,spine:autocannon&shells=turret:incendiary&gens=turret:3,prow:3,spine:3', stage: BATTLE_STAGE },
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
  // Sappers' calls (SPEC §7.5), on the hull with the most mounts named and on the one with the longest names.
  { name: 'battle sappers full hull', path: `/?seed=3&${FULL}`, stage: SAPPER_STAGE },
  { name: 'battle sappers dreadnought', path: '/?seed=3&chassis=dreadnought', stage: SAPPER_STAGE },
  // Enemy generations' first-sight banners (SPEC §8.2a), beside the stock hull and the widest.
  { name: 'battle enemy generations', path: '/?seed=3', stage: GENS_STAGE },
  { name: 'battle enemy generations dreadnought', path: '/?seed=3&chassis=dreadnought', stage: GENS_STAGE },
  // Jump troops' first-sight banner (SPEC §7.7), beside the stock hull and the widest.
  { name: 'battle jump troops', path: '/?seed=3', stage: JUMP_STAGE },
  { name: 'battle jump troops dreadnought', path: '/?seed=3&chassis=dreadnought', stage: JUMP_STAGE },
  // The mobile radar's first-sight banner (SPEC §7.8), beside the stock hull and the widest, at night too.
  { name: 'battle radar', path: '/?seed=3', stage: RADAR_STAGE },
  { name: 'battle radar dreadnought night', path: '/?seed=3&chassis=dreadnought&condition=night', stage: RADAR_STAGE },
  // The siege tanks' first-sight banners (SPEC §7.1), beside the stock hull and the widest.
  { name: 'battle siege tanks', path: '/?seed=3', stage: SIEGE_STAGE },
  { name: 'battle siege tanks dreadnought', path: '/?seed=3&chassis=dreadnought', stage: SIEGE_STAGE },
  // The brake's tank warning (SPEC §7.14), each kind, beside the stock hull and the widest.
  { name: 'battle brake tank', path: '/?seed=3', stage: CHASER_STAGE },
  { name: 'battle brake tank dreadnought', path: '/?seed=3&chassis=dreadnought', stage: CHASER_STAGE },
  // The scrambler's first-sight banner and its two HUD lines (SPEC §7.15), beside the stock hull, and by night on the widest.
  { name: 'battle scrambler', path: '/?seed=3', stage: SCRAMBLER_STAGE },
  { name: 'battle scrambler dreadnought night', path: '/?seed=3&chassis=dreadnought&condition=night', stage: SCRAMBLER_STAGE },
  { name: 'battle laser tower', path: '/?seed=3', stage: LASER_STAGE },
  { name: 'battle laser tower dreadnought', path: '/?seed=3&chassis=dreadnought', stage: LASER_STAGE },
  { name: 'battle apc', path: '/?seed=3', stage: APC_STAGE },
  { name: 'battle apc dreadnought', path: '/?seed=3&chassis=dreadnought', stage: APC_STAGE },
  { name: 'battle regiment', path: '/?seed=3', stage: REGIMENT_STAGE },
  { name: 'battle regiment dreadnought', path: '/?seed=3&chassis=dreadnought', stage: REGIMENT_STAGE },
  { name: 'battle command jeep', path: '/?seed=3', stage: JEEP_STAGE },
  { name: 'battle command jeep dreadnought', path: '/?seed=3&chassis=dreadnought', stage: JEEP_STAGE },
  // The mobile command post (SPEC §7.9) in a Decapitation objective battle, on the stock hull and the widest.
  { name: 'battle mobile post', path: '/?seed=4&objective=1&directive=decapitation&post=mobile', stage: MOBILE_POST_STAGE },
  { name: 'battle mobile post dreadnought', path: `/?seed=4&objective=1&directive=decapitation&post=mobile&chassis=dreadnought&condition=thunderstorm&${FULL}`, stage: MOBILE_POST_STAGE },
  { name: 'battle last stand', path: `/?seed=6&immobilize=1&condition=storm&biome=wasteland&approach=urban&${FULL}`, stage: BATTLE_STAGE },
  // A playtest bot at the controls: its tag over the battle, and its choices between battles.
  { name: 'battle bot', path: `/?seed=3&bot=aggressive&${FULL}`, stage: BATTLE_STAGE },
  { name: 'map bot', path: '/?seed=3&map=1&sectors=5', stage: MAP_BOT_STAGE },
  { name: 'event bot', path: '/?seed=3&event=hulk', stage: EVENT_BOT_STAGE },
  { name: 'depot bot', path: '/?seed=3&depot=3&wear=treads:40,armor:50,ammo:0', stage: DEPOT_BOT_STAGE },
  { name: 'summary bot', path: '/?seed=3&summary=destroyed&sectors=5', stage: SUMMARY_BOT_STAGE },
  // No extraction (SPEC §3.2): the battle from the start and from a late line on a full hull, and its summary.
  { name: 'battle endless', path: '/?seed=3&endless', stage: ENDLESS_BATTLE_STAGE },
  { name: 'battle endless far full hull', path: `/?seed=4&endless=400&condition=thunderstorm&biome=wasteland&${FULL}`, stage: ENDLESS_BATTLE_STAGE },
  // The practice start as a survivor (`?survivor=K`, SPEC §3.2 "Survivors"): the first sample, the longest callsign on a full Dreadnought.
  { name: 'battle endless as survivor', path: '/?seed=4&survivors=8&survivor=1&endless=3', stage: ENDLESS_BATTLE_STAGE },
  { name: 'summary endless', path: '/?seed=3&summary=endless', stage: ENDLESS_SUMMARY_STAGE },
  { name: 'summary endless bot', path: '/?seed=3&summary=endless', stage: SUMMARY_BOT_STAGE },
].filter((v) => v.name.startsWith(only));

// ── The run ──────────────────────────────────────────────────────────────────────────────────────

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

const server = await serve(root);
// Twice the internal resolution, so the game draws at an integer scale of 2. The browser is the
// shared helper's: it kills its browser however this script ends.
const browser = await openBrowser({ width: gameW * 2, height: gameH * 2, args: WEBGL, name: 'behemoth-text-audit' });
try {
  const { evaluate } = browser;
  browser.on((msg) => {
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
  let shots = 0;
  const shot = async (name) => {
    writeFileSync(join(outDir, `${String(++shots).padStart(3, '0')}-${name.replace(/[^a-z0-9]+/gi, '-')}.png`), await browser.screenshot());
  };
  const base = server.url.replace(/\/$/, '');
  const open = async (path) => {
    // In SwiftShader a page with no quality starts with the light off by itself, its title saying why (render/light/lightChoice.ts):
    // each visit asks for full, as it was audited before, but the ones that pretend a cause (`lightcheck`) to see that notice.
    // And at the light's rate every (render/light/rate.ts): with none asked, SwiftShader's hand-over may read slow and choose late, a frame behind in the screenshots it keeps.
    const full = /[?&](quality|lightcheck)=/.test(path) ? path : `${path}${path.includes('?') ? '&' : '?'}quality=full`;
    const asked = `${full}${full.includes('?') ? '&' : '?'}lightrate=every`;
    await browser.send('Page.navigate', { url: `${base}${asked}&res=${res}` });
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
} finally {
  await browser.close();
  await server.close();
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
