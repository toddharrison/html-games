// A tour (SPEC 17.6): drives the real page in headless Chromium through the lender's application, the
// generation screen, the chart, the gazetteer, the logbook, and the first job by the shipper's slip (the helm,
// the course, casting off, the watch bill, the fault seen from a zoomed view, the repair, docking, the slip put
// away and taken out, the cargo signed for, the job board, a hand signed on), an event, a customs check with
// the sheet in the dock office, crew, the win, then the ship builder on each ship, and saves a screenshot of
// each step to renders/tour/. Exits non-zero if the page threw. A smoke test as much as a picture book.
//
// It is in sections. With none named it plays them all in one run from the form, as a player would. Named,
// each starts from its jump-to scene (src/tools/scenes.ts, the dev server's `?scene=`), so one part of the
// game can be looked at in seconds. Lapses run at the dev panel's 6 h a second.
//
//   npm run tour [-- <section...>] [--changed [--threshold P]] [--out dir]
//     sections: form deck port slip fault handover event customs crew win builder upkeep debt law trouble sector legacy mail sky fleet trade
//     --changed: keep the last run's shots aside (<out>-prev) and list only the shots that differ from them by
//       more than P percent of their pixels (default 0.5), decoded in the browser; renders/tour/changed.txt.
//   TOUR_W and TOUR_H set the window (1366x768 by default); TOUR_SEED the sector; PIRATE_SEED, SKY_SEED, and RAID_SEED the pirates', the sky's, and the raids' (each the pin in src/tools/pins.ts by default); the distress and the ship trade's scenes play on their pins.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';
import { PINS } from '../src/tools/pins.ts';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const valueOf = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const outDir = resolve(root, valueOf('--out') ?? 'renders/tour');
const changed = args.includes('--changed');
const threshold = Number(valueOf('--threshold') ?? 0.5);
const named = args.filter((a, i) => !a.startsWith('--') && !['--out', '--threshold'].includes(args[i - 1]));

const seed = process.env.TOUR_SEED ?? PINS.scene;
const SHIPS = ['dray', 'whippet', 'bullock', 'sumpter', 'hackney', 'tun', 'mule', 'cutter', 'mastiff', 'palfrey'];
const t0 = Date.now();

// No file watching: another hand's edit to the source mid-run would reload the page under the tour; each module is read once, when first asked for.
const server = await createServer({ root, logLevel: 'error', server: { port: 0, watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0];
const width = Number(process.env.TOUR_W ?? 1366);
const height = Number(process.env.TOUR_H ?? 768);
const b = await openBrowser({ width, height, name: 'deadhead' });

/** The section being played, and its shot count: files are `<section>-<shot>-<name>.png`, so a section's are the same named or not. */
let sectionAt = 0;
let n = 0;
const pad = (x) => String(x).padStart(2, '0');
// The deck's motion held still (`deadhead/still`, read by the page every 200 ms), so shots compare between runs.
const still = () => b.evaluate("localStorage.setItem('deadhead/still', '1')").catch(() => {});
const shot = async (name) => {
  await still();
  await sleep(250);
  const file = join(outDir, `${pad(sectionAt)}-${pad(++n)}-${name}.png`);
  writeFileSync(file, await b.screenshot());
  console.log(file);
};
const state = (expr) => b.evaluate(`(() => { const s = window.deadhead.state(); return ${expr}; })()`);
/** Move the mouse to a tile, and click it if asked. */
const at = async (deck, x, y, click = true) => {
  await b.evaluate(`(() => {
    const p = window.deadhead.tile(${deck}, ${x}, ${y});
    const c = document.querySelector('.centre canvas');
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: p.x, clientY: p.y, bubbles: true }));
    if (${click}) c.dispatchEvent(new MouseEvent('click', { clientX: p.x, clientY: p.y, bubbles: true }));
  })()`);
};
const menu = (text) =>
  b.evaluate(`[...document.querySelectorAll('.menu button')].find((x) => x.textContent.startsWith(${JSON.stringify(text)})).click()`);
const button = (cls) => b.evaluate(`document.querySelector('.top button.${cls}').click()`);
/** Pick a thing up off the desk (SPEC 18.6): the chart, the gazetteer, the notebook, the articles, the watch bill. */
const onDesk = (item) => b.evaluate(`document.querySelector('.desk-thing.thing-${item}').click()`);
/** Zoom the deck view at a tile by wheel notches (negative zooms in). */
const wheel = async (deck, x, y, notches) => {
  await b.evaluate(`(() => {
    const p = window.deadhead.tile(${deck}, ${x}, ${y});
    const c = document.querySelector('.centre canvas');
    for (let i = 0; i < ${Math.abs(notches)}; i++) c.dispatchEvent(new WheelEvent('wheel', { clientX: p.x, clientY: p.y, deltaY: ${notches < 0 ? -100 : 100}, deltaMode: 0, bubbles: true, cancelable: true }));
  })()`);
};
const key = (k) => b.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true }))`);
/** A tab of the port's papers, by name: dock, market, jobs, post, lender, hall, bar, yard, outfitter, back. */
const tab = (name) => b.evaluate(`document.querySelector('.port-panel .tab[data-tab="${name}"]').click()`);
const papersShut = () => b.evaluate("document.querySelector('.overlay.port-panel')?.hidden !== false");
/** The port's papers: the Ashore button walks her to the airlock, or opens them if she is there. */
const papers = async () => {
  if (await papersShut()) await button('port');
  await waitFast("!document.querySelector('.overlay.port-panel').hidden", 30000);
};
const closePapers = async () => {
  if (!(await papersShut())) await b.evaluate("document.querySelector('.port-panel button.close').click()");
};
const slipNext = () => b.evaluate(`document.querySelector('[data-thing="slip"] .slip-card-next')?.textContent ?? '(still in its envelope)'`);
/** Pick the shipper's slip up off the desk if it is lying there, then click something on it. */
const onSlip = (sel) => b.evaluate(`(() => {
  if (document.querySelector('.slip-overlay').hidden) document.querySelector('[data-thing="slip"]').click();
  document.querySelector('.slip-overlay ${sel}').click();
})()`);
/** Drag a thing on the desk onto the drawer's bar or the bin (SPEC 18.6), with the pointer. */
const deskDrag = (from, to) => b.evaluate(`(() => {
  const a = document.querySelector('${from}').getBoundingClientRect();
  const t = document.querySelector('${to}').getBoundingClientRect();
  const o = { bubbles: true, pointerId: 7, button: 0, isPrimary: true };
  const at = (r) => ({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
  document.querySelector('${from}').dispatchEvent(new PointerEvent('pointerdown', { ...o, ...at(a) }));
  window.dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: at(a).clientX + 10, clientY: at(a).clientY + 10 }));
  window.dispatchEvent(new PointerEvent('pointermove', { ...o, ...at(t) }));
  window.dispatchEvent(new PointerEvent('pointerup', { ...o, ...at(t) }));
})()`);
/** The dev panel's extra speed for lapses (6 h a second): the sim is the same, only sooner. */
const fastLapse = (on) => b.evaluate(`window.deadhead.boost(0, ${on})`);
/** Wait for something the sim has to walk or work its way to, at the dev panel's 32x action and 6 h/s lapse. */
const waitFast = async (expr, ms = 60000) => {
  await b.evaluate('window.deadhead.boost(32, true)');
  try {
    await b.waitFor(expr, ms);
  } finally {
    await b.evaluate('window.deadhead.boost(0, false)');
  }
};
const lockSpot = () => b.evaluate("window.deadhead.spot('lock')");

/** Customs at a berth (SPEC 13.4): the declaration signed with everything ticked, the inspectors let aboard and waited out; a notice read. */
const clearLaw = async () => {
  for (let k = 0; k < 8; k++) {
    if (!(await b.evaluate('!!window.deadhead?.state'))) return;
    // An event is answered before any paper (SPEC 14.1): the first choice, as under way.
    if (await state('!!s.event')) {
      await b.evaluate("document.querySelectorAll('.event-slip .event-choice:not(:disabled)')[0]?.click()");
      await sleep(300);
      continue;
    }
    const stage = await state("s.law.inspection?.stage ?? ''");
    if (stage === 'declare' || stage === 'called') {
      // The click is a command, taken at the sim's next step: wait for this page of it to be done before going round.
      await b.evaluate("document.querySelector('.customs-notice button.sign').click()");
      await waitFast(`window.deadhead.state().law.inspection?.stage !== '${stage}'`, 60000);
      if (await state("s.law.inspection?.stage === 'called'")) continue;
      await waitFast('!window.deadhead.state().law.inspection', 60000);
    } else if (await state('!!s.law.notice || s.deliveries.length > 0')) {
      await b.evaluate("document.querySelector('.customs-notice button.sign').click()");
      await sleep(200);
    } else return;
  }
};

/** Open the page on a jump-to scene, with the deck view fitted. */
const scene = async (name, on = seed) => {
  await b.evaluate("localStorage.removeItem('deadhead/view')").catch(() => {});
  await b.goto(`${base}?scene=${name}&seed=${encodeURIComponent(on)}`);
  await b.waitFor('window.deadhead && document.querySelector(".centre canvas") && !document.querySelector(".dev-scene-note")', 30000);
  await still();
  await sleep(300);
};

const SECTIONS = [
  {
    // The lender's application (SPEC 4.5) and the clerk (SPEC 5.2.8), on a fixed reference.
    name: 'form',
    scene: null,
    run: async () => {
      await b.goto(base);
      await b.waitFor('document.querySelector(".application") || window.deadhead');
      await b.evaluate("localStorage.removeItem('deadhead/run'); localStorage.removeItem('deadhead/settings'); localStorage.removeItem('deadhead/view'); localStorage.removeItem('deadhead/dev')");
      await b.goto(base);
      await b.waitFor('document.querySelector(".application")');
      await b.evaluate(`(() => { const i = document.querySelector('input.seed'); i.value = ${JSON.stringify(seed)}; i.dispatchEvent(new Event('input')); })()`);
      await shot('application');
      await b.evaluate("document.querySelectorAll('.application fieldset')[3]?.scrollIntoView()");
      await shot('application-help');
      await b.evaluate("document.querySelector('.sign-here button.sign').click()");
      // The clerk looks it up: part way, then skipped to the present.
      await b.waitFor('document.querySelector(".generating")');
      await sleep(3000);
      await shot('generating');
      // A history that fails the sector's checks is dropped as soon as the clerk has read ahead, with the reason;
      // the one she watches is the one that stands (SPEC 5.2.8).
      await sleep(1500);
      const again = await b.evaluate("document.querySelector('.generating .headlines .again')?.textContent ?? ''");
      const years = await b.evaluate("[...document.querySelectorAll('.generating .headlines li .num')].map((x) => Number(x.textContent))");
      if (years.some((y, i) => i > 0 && y < years[i - 1])) throw new Error('the history on the generation screen went back on itself');
      console.log(`generation: ${again || 'the first history stands'}`);
      await b.evaluate("[...document.querySelectorAll('.generating button')].find((x) => x.textContent.startsWith('Skip'))?.click()");
      await b.waitFor("!document.querySelector('.generating button.sign').hidden", 30000);
      await shot('present');
      await b.evaluate("document.querySelector('.generating button.sign').click()");
      await b.waitFor('window.deadhead && document.querySelector(".centre canvas")');
      await shot('start');
    },
  },
  {
    // The camera (SPEC 18.2), the chart, a system, the gazetteer, and the logbook at the desk (SPEC 5.8, 8.11).
    name: 'deck',
    scene: 'start',
    run: async () => {
      await wheel(0, 12, 17, -6);
      await shot('zoomed-gallery');
      await wheel(1, 15, 22, -4);
      await shot('zoomed-engine');
      await key('Home');
      // The log made taller by its arrow and folded by the other (SPEC 18.2), then put back as it was.
      await b.evaluate("document.querySelector('.log-up').click()");
      await sleep(200);
      await shot('log-taller');
      await b.evaluate("document.querySelector('.log-down').click(); document.querySelector('.log-down').click()");
      await sleep(200);
      if (!(await b.evaluate("document.querySelector('.screen').classList.contains('fold-log')"))) throw new Error('the log did not fold from its usual size');
      await shot('log-folded');
      await b.evaluate("document.querySelector('.log-up').click()");
      await sleep(200);
      if ((await b.evaluate("Math.round(document.querySelector('.bottom').getBoundingClientRect().height)")) !== 124) throw new Error('the log did not open again at its usual size');
      await onDesk('chart');
      await shot('map');
      await b.evaluate(`(() => {
        const s = window.deadhead.state().sector;
        const c = document.querySelector('.map-panel canvas');
        const r = c.getBoundingClientRect();
        const sc = Math.min(r.width / 1000, r.height / 700);
        const y = s.systems[s.places[s.start.port].system];
        const x = r.left + (r.width - 1000 * sc) / 2 + y.x * sc, yy = r.top + (r.height - 700 * sc) / 2 + y.y * sc;
        c.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: yy, bubbles: true }));
        c.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: yy, bubbles: true }));
      })()`);
      await shot('map-system');
      await b.evaluate("document.querySelector('.map-panel button.close').click()");
      await onDesk('gazetteer');
      await shot('gazetteer');
      await b.evaluate("[...document.querySelectorAll('.almanac .tab')][1].click()");
      await b.evaluate("document.querySelector('.almanac .index a')?.click()");
      await b.evaluate("document.querySelector('.almanac button.why')?.click()");
      await shot('government');
      // The sky (SPEC 5.10.6): each charted system's star, the regions named between them that she knows of.
      await b.evaluate("[...document.querySelectorAll('.almanac .tab')].at(-1).click()");
      await shot('gazetteer-sky');
      await b.evaluate("document.querySelector('.almanac button.close').click()");
      await at(0, 9, 6);
      await menu('Read the logbook');
      await waitFast("!document.querySelector('.overlay.logbook').hidden", 30000);
      await shot('logbook');
      await b.evaluate("document.querySelector('.overlay.logbook button.close').click()");
    },
  },
  {
    // Ashore through the airlock (SPEC 4.2, 18.6): the dock office, the market board, the back room, the job
    // board, the lender.
    name: 'port',
    scene: 'start',
    run: async () => {
      const lock = await lockSpot();
      await at(lock.deck, lock.x, lock.y);
      await shot('lock-menu');
      await menu('Go ashore');
      await waitFast("!document.querySelector('.overlay.port-panel').hidden", 30000);
      await shot('port-dock');
      await tab('market');
      await shot('port-market');
      // The back room (SPEC 6, 13; 18.6): a pencilled note in the market board's margin, where a good is banned.
      const margin = await b.evaluate("(() => { const x = document.querySelector('.port-panel .margin-note button'); x?.click(); return !!x; })()");
      if (margin) {
        await b.waitFor('window.deadhead.state().law.rooms.length > 0', 10000);
        await sleep(300);
        await shot('port-backroom');
      } else console.log('no back room at the start port');
      await tab('jobs');
      await shot('port-jobs');
      // A job going the first job's way is taken too (anything else would be left undone).
      const along = await b.evaluate(`(() => {
        const s = window.deadhead.state();
        const i = s.board.findIndex((j) => j.to === s.first.job.to);
        const x = i >= 0 ? [...document.querySelectorAll('.port-panel .slip button')][i] : null;
        if (x && !x.disabled) x.click();
        return !!(x && !x.disabled);
      })()`);
      if (along) {
        await sleep(300);
        await shot('port-job-taken');
      } else console.log("nothing on the board goes the first job's way");
      await tab('lender');
      await shot('port-lender');
      // The papers are drawn again only when what they show changes (FEATURES §141): with a fault outstanding the
      // clock runs in port, and a page drawn again each step is a new button under the pointer every time.
      if (named.includes('port')) {
        await tab('market');
        await b.evaluate("window.deadhead.cheat({ k: 'fault', part: 'cooling' })");
        // The fault itself is news (the yard's part of the key), and so is an hour going by: a few drawings, not sixty a second.
        await sleep(300);
        await b.evaluate("(() => { window.__drawn = 0; new MutationObserver(() => window.__drawn++).observe(document.querySelector('.port-panel .page'), { childList: true }); })()");
        await sleep(1000);
        const drawn = await b.evaluate('window.__drawn');
        if (drawn > 3) throw new Error(`the port's papers were drawn again ${drawn} times in a second while nothing on them changed`);
      }
      await closePapers();
    },
  },
  {
    // The first job by the shipper's slip (SPEC 4.5, 18.6), to casting off: 1, the helm, ringed in pencil, its
    // menu marking Take the helm; 2, the course from the slip's own line; 3, Cast off; 4, the watch bill.
    name: 'slip',
    scene: 'start',
    run: async () => {
      await at(0, 11, 3, false);
      await shot('slip-start');
      await at(0, 11, 2);
      await shot('slip-helm-menu');
      await menu('Take the helm');
      await waitFast('window.deadhead.state().first.slip.done[0]', 30000);
      await sleep(300);
      console.log(`slip: next is "${await slipNext()}"`);
      // The slip open before the cargo is handed over: it points at the contracts held for the terms (SPEC 4.5).
      await b.evaluate(`document.querySelector('[data-thing="slip"]').click()`);
      await sleep(300);
      await shot('slip-open');
      await b.evaluate(`document.querySelector('[data-thing="slip"]').click()`);
      await sleep(200);
      await onSlip('.slip-link:not(.to-contracts)');
      await sleep(300);
      await shot('course');
      await b.evaluate("document.querySelector('.course-slip button.sign').click()");
      await sleep(200);
      await b.evaluate("document.querySelector('.map-panel button.close').click()");
      await b.waitFor('window.deadhead.state().first.slip.done[1]', 10000);
      // The captain stands at the helm's use spot now: the console itself is the tile above.
      await at(0, 11, 2, false);
      await shot('hover-helm');
      await at(0, 11, 2);
      await shot('helm-menu');
      await menu('Cast off');
      await b.evaluate("document.querySelectorAll('.top button.speed')[2].click()");
      await waitFast('window.deadhead.state().flight !== null', 30000);
      // The watch bill comes up as she casts off (SPEC 10.3); the slip marks Fill it for me, then Go.
      await b.waitFor("!document.querySelector('.overlay.planner').hidden", 10000);
      await shot('planner');
      await b.evaluate("[...document.querySelectorAll('.planner button')].find((x) => x.textContent.startsWith('Fill')).click()");
      await shot('planner-filled');
      await b.evaluate("[...document.querySelectorAll('.planner button')].find((x) => x.textContent.startsWith('Go to')).click()");
      await b.evaluate("document.querySelectorAll('.top button.speed')[2].click()");
      await sleep(600);
      await shot('cast-off');
      console.log(`slip: next is "${await slipNext()}"`);
    },
  },
  {
    // The drive's fault (SPEC 9.5): seen zoomed in on the bridge (marked at the edge), centred by clicking the
    // alert, repaired; the broken watch bill comes back (SPEC 10.4); lapse to the dock.
    name: 'fault',
    scene: 'fault',
    run: async () => {
      await waitFast('window.deadhead.state().alerts.length > 0', 120000);
      await shot('fault');
      await wheel(0, 11, 3, -8);
      await shot('fault-offscreen');
      await b.evaluate("document.querySelector('.alerts .alert').click()");
      await shot('fault-centred');
      await key('Home');
      await at(1, 15, 24, false);
      await shot('hover-drive');
      await at(1, 15, 24);
      await shot('drive-menu');
      await menu('Repair');
      await button('pause');
      await waitFast("window.deadhead.state().people[0].task?.kind === 'repair' && window.deadhead.state().people[0].task.doing", 60000);
      await shot('repairing');
      await waitFast('window.deadhead.state().alerts.length === 0', 120000);
      await b.waitFor("!document.querySelector('.overlay.planner').hidden", 10000);
      await shot('replan');
      await b.evaluate("[...document.querySelectorAll('.planner button')].find((x) => x.textContent.startsWith('Go to')).click()");
      await waitFast('window.deadhead.state().flight === null', 180000);
      await sleep(400);
      await shot('docked');
      console.log(`slip: next is "${await slipNext()}"`);
      // Customs at the first cargo's port (SPEC 13.4, 18.6): the declaration with the shipper's pencil, signed; they look.
      await b.waitFor("window.deadhead.state().law.inspection?.stage === 'declare'", 10000);
      await shot('declaration');
      await b.evaluate("document.querySelector('.customs-notice button.sign').click()");
      await b.waitFor("window.deadhead.state().law.inspection?.stage === 'called'", 10000);
      await shot('customs-called');
      await b.evaluate("document.querySelector('.customs-notice button.sign').click()");
      await waitFast("window.deadhead.state().law.inspection?.stage === 'search' && window.deadhead.state().law.inspection.look > 0", 60000);
      await shot('inspectors-aboard');
      await waitFast('!window.deadhead.state().law.inspection', 120000);
      console.log(`customs: ${await state("JSON.stringify(s.log.slice(-4).map((l) => l.key))")}; next is "${await slipNext()}"`);
    },
  },
  {
    // The slip dragged into the desk's drawer and taken out at the desk on the deck; 7, ashore through the ringed airlock, the
    // cargo signed for; 8, the job board; 9, the hiring hall, a hand signed on. Then a reload resumes the run.
    name: 'handover',
    scene: 'arrived',
    run: async () => {
      await deskDrag('[data-thing="slip"]', '.drawer-bar');
      await b.waitFor('window.deadhead.state().first.slip.away', 10000);
      await sleep(200);
      await shot('slip-drawer');
      await at(0, 9, 6);
      await shot('desk-menu-slip');
      await menu('Take out the shipper');
      await waitFast('!window.deadhead.state().first.slip.away', 30000);
      await sleep(300);
      await shot('slip-out-again');
      const lock = await lockSpot();
      await at(lock.deck, lock.x, lock.y);
      await shot('slip-lock-menu');
      await menu('Go ashore');
      await waitFast("!document.querySelector('.overlay.port-panel').hidden", 30000);
      await b.waitFor('window.deadhead.state().first.handed', 10000);
      // The consignee's receipt (SPEC 7.1, 18.6): signed, into the shoebox.
      await b.waitFor('window.deadhead.state().deliveries.length > 0', 10000);
      await sleep(300);
      await shot('receipt');
      await b.evaluate("document.querySelector('.customs-notice button.sign').click()");
      await b.waitFor('window.deadhead.state().deliveries.length === 0', 10000);
      // The ledger on the desk (SPEC 18.6): the shoebox's papers, and the book once the accounts are done.
      await onDesk('ledger');
      await sleep(300);
      if (await b.evaluate("document.querySelector('.overlay.ledger-book').hidden")) throw new Error('the ledger did not open from the desk');
      await shot('ledger');
      await b.evaluate("document.querySelector('.ledger-book .close').click()");
      await tab('dock');
      await sleep(300);
      await shot('slip-handed');
      await tab('jobs');
      await b.waitFor('window.deadhead.state().first.slip.done[8]', 10000);
      await sleep(300);
      await shot('slip-board');
      await tab('hall');
      await sleep(200);
      await shot('slip-hall');
      await b.evaluate("[...document.querySelectorAll('.port-panel .book-foot button')].find((x) => x.textContent.startsWith('Sign for a wage') && !x.disabled)?.click()");
      await b.waitFor('window.deadhead.state().first.slip.done.every((d) => d)', 10000);
      await closePapers();
      await sleep(1200);
      await shot('slip-done');
      console.log(`slip: ${await state('s.first.slip.done.filter((d) => d).length')} of 10 ticked; handed ${await state('s.first.handed')}; crew ${await state("s.people.filter((p) => p.role === 'crew').length")}`);
      // Docking autosaved: a reload resumes the run where it was.
      await b.goto(base);
      await b.waitFor('window.deadhead');
      await shot('resumed');
    },
  },
  {
    // An event (SPEC 14.1), called up for the picture (the dev panel's cheat), and a choice.
    name: 'event',
    scene: 'docked',
    run: async () => {
      await closePapers();
      await b.evaluate("window.deadhead.fireEvent('harbourFee')");
      await b.waitFor("!document.querySelector('.event-overlay').hidden", 10000);
      await shot('event');
      await b.evaluate("document.querySelectorAll('.event-slip .event-choice')[1].click()");
      await sleep(300);
      await shot('event-chosen');
    },
  },
  {
    // Customs on arrival (SPEC 13.4's stand-in, 13.6): the cheat puts a load of something banned here in the
    // hold and calls a check that comes; the paper, then the sheet in the dock office, and the fine paid.
    name: 'customs',
    scene: 'docked',
    run: async () => {
      await closePapers();
      const arrested = await b.evaluate('window.deadhead.customs(6)');
      if (arrested) {
        await b.waitFor("!document.querySelector('.notice-overlay').hidden", 10000);
        // The declaration (SPEC 13.4): everything ticked, signed, the inspectors let aboard and waited out.
        if (await state('!!s.law.inspection')) {
          await shot('customs-declaration');
          // An event is answered before any paper (SPEC 14.1): a harbour fee come with the arrival puts the
          // declaration by, and it comes back to be signed once the fee is answered.
          if (await b.evaluate("window.deadhead.fireEvent('harbourFee')")) {
            await sleep(300);
            if ((await b.evaluate("getComputedStyle(document.querySelector('.notice-overlay')).visibility")) !== 'hidden' || (await b.evaluate("document.querySelector('.event-first').hidden"))) throw new Error('the declaration did not step aside for an event');
            await shot('customs-event-first');
            await b.evaluate("document.querySelector('.event-first .event-choice:not([disabled])').click()");
            await sleep(300);
            if ((await b.evaluate("getComputedStyle(document.querySelector('.notice-overlay')).visibility")) !== 'visible') throw new Error('the declaration did not come back after the event');
          }
          await b.evaluate("document.querySelector('.customs-notice button.sign').click()");
          // Signed, and they mean to look (the second page): let them aboard.
          await sleep(300);
          if (await state("s.law.inspection?.stage === 'called'")) {
            await shot('customs-called');
            await b.evaluate("document.querySelector('.customs-notice button.sign').click()");
          }
          await waitFast('window.deadhead.state().law.notice !== null', 60000);
          await b.waitFor("!document.querySelector('.notice-overlay').hidden", 10000);
        }
        await shot('customs-notice');
        await b.evaluate("document.querySelector('.customs-notice button.sign').click()");
        await b.evaluate("window.deadhead.cheat({ k: 'money', amount: 5000 })");
        await papers();
        await tab('dock');
        await b.evaluate("document.querySelector('.port-panel .sheet-slip')?.scrollIntoView()");
        await shot('port-sheet');
        await b.evaluate("[...document.querySelectorAll('.port-panel .sheet-slip button')].find((x) => !x.disabled)?.click()");
        await sleep(400);
        await shot('port-sheet-paid');
        console.log(`customs: held ${await state('s.law.held')}, fines paid ${await state('s.tally.spent.fines')}`);
      } else console.log('no government authority with a ban at this port: no customs picture');
    },
  },
  {
    // Crew (SPEC 12): the hiring hall's service books, two hands aboard, the articles and a book, a talk, a crew
    // event, the pay packets on the mess table, and the watch bill with crew rows; then a trip with them aboard.
    name: 'crew',
    scene: 'docked',
    run: async () => {
      await papers();
      await tab('hall');
      await shot('hall-book');
      await b.evaluate("[...document.querySelectorAll('.port-panel .book-foot button')].find((x) => x.textContent.startsWith('Haggle'))?.click()");
      await sleep(300);
      const sign = "[...document.querySelectorAll('.port-panel .book-foot button')].find((x) => x.textContent.startsWith('Sign for a wage') && !x.disabled)?.click()";
      // Played through, one hand is aboard from the slip's last step; from the scene, none. Two sign on in all.
      await b.evaluate(sign);
      await sleep(400);
      if ((await state('s.hall.length')) > 0) await shot('hall-book-next');
      if ((await state("s.people.filter((p) => p.role === 'crew').length")) < 2) {
        await b.evaluate(sign);
        await sleep(400);
      }
      console.log(`crew: ${await state("s.people.filter((p) => p.role === 'crew').length")} signed on`);
      await closePapers();
      await sleep(1500);
      await shot('crew-aboard');
      await onDesk('articles');
      await shot('articles');
      await b.evaluate("[...document.querySelectorAll('.articles .article-card button')].find((x) => x.textContent === 'Their book')?.click()");
      await sleep(300);
      await shot('articles-book');
      await b.evaluate("[...document.querySelectorAll('.articles .article-card button')].find((x) => x.textContent.startsWith('Talk'))?.click()");
      // The talk is the sitting (SPEC 12.3): the top bar says who she is going to and then who she is with, and
      // the slip comes after with what was said.
      await b.evaluate("document.querySelector('.articles button.close')?.click()");
      await b.evaluate('window.deadhead.boost(4, true)');
      await b.waitFor("/Talking with/.test(document.querySelector('.voyage')?.textContent ?? '') || window.deadhead.state().event?.id === 'talk'", 60000);
      await b.evaluate('window.deadhead.boost(0, false)');
      console.log(`talk: ${await b.evaluate("(document.querySelector('.voyage')?.textContent ?? '').match(/(Going to sit down|Talking) with [^·]*/)?.[0] ?? 'no word on the top bar'")}`);
      await shot('talk-going');
      await waitFast("window.deadhead.state().event?.id === 'talk'", 60000);
      await b.waitFor("!document.querySelector('.event-overlay').hidden", 10000);
      await shot('talk');
      await b.evaluate("document.querySelectorAll('.event-slip .event-choice')[0].click()");
      await sleep(300);
      // A crew event: the two at odds (the tour's shortcut sets the bond), and the argument called up.
      await b.evaluate('(() => { const s = window.deadhead.state(); if (s.bonds[0]) s.bonds[0].n = -60; })()');
      await b.evaluate("window.deadhead.fireEvent('argument')");
      await b.waitFor("!document.querySelector('.event-overlay').hidden", 10000);
      await shot('crew-event');
      await b.evaluate("document.querySelectorAll('.event-slip .event-choice')[0].click()");
      await sleep(300);
      // The pay packets: wages due (the tour's shortcut stands in for the 1st), made up at the mess table.
      await b.evaluate('(() => { const s = window.deadhead.state(); for (const p of s.people) if (p.crew) p.crew.owed = p.crew.wage; })()');
      const table = await b.evaluate("window.deadhead.spot('table')");
      await at(table.deck, table.x + 2, table.y);
      await menu('Make up the pay packets');
      await waitFast("!document.querySelector('.overlay.packets').hidden", 30000);
      await shot('packets');
      await b.evaluate("document.querySelector('.packets-sheet button.sign')?.click()");
      await sleep(400);
      await shot('packets-paid');
      await b.evaluate("document.querySelector('.packets-sheet button.close')?.click()");
      // Cast off with crew: the watch bill has their rows, chalked up from the rota.
      await b.evaluate("(() => { const s = window.deadhead.state(); const h = s.ship.docked; const d = s.sector.distances.filter((x) => x.a === h || x.b === h).sort((x, y) => x.hours - y.hours)[0]; window.deadhead.course(d.a === h ? d.b : d.a); })()");
      await b.evaluate("document.querySelector('.course-slip button.sign')?.click()");
      await sleep(200);
      await b.evaluate("document.querySelector('.map-panel button.close')?.click()");
      await at(0, 11, 2);
      await menu('Cast off');
      await waitFast('window.deadhead.state().flight !== null', 60000);
      await b.waitFor("!document.querySelector('.overlay.planner').hidden", 10000);
      await shot('bill-crew');
      await b.evaluate("[...document.querySelectorAll('.planner button')].find((x) => x.textContent.startsWith('Fill')).click()");
      await shot('bill-crew-filled');
      await b.evaluate("[...document.querySelectorAll('.planner button')].find((x) => x.textContent.startsWith('Go to')).click()");
      await b.evaluate("document.querySelectorAll('.top button.speed')[0].click()");
      await sleep(2500);
      await shot('crew-lapse');
      await wheel(0, 12, 14, -5);
      await sleep(800);
      await shot('crew-lapse-zoomed');
      await key('Home');
      await b.evaluate("document.querySelectorAll('.top button.speed')[2].click()");
      // Under way, answer whatever comes (an event: the first choice; an alert: lapse again), until she docks.
      await fastLapse(true);
      for (let i = 0; i < 1200 && (await state('s.flight !== null')); i++) {
        await b.evaluate(`(() => {
          const s = window.deadhead.state();
          if (s.event) document.querySelectorAll('.event-slip .event-choice:not(:disabled)')[0]?.click();
          else if (!document.querySelector('.overlay.planner').hidden) [...document.querySelectorAll('.planner button')].find((x) => x.textContent.startsWith('Go to'))?.click();
          else if (s.clock.paused) document.querySelector('.top button.pause').click();
          else if (s.clock.pace === 'action' && s.alerts.length === 0 && s.flight) document.querySelector('.top button.pace').click();
        })()`);
        await sleep(200);
      }
      await fastLapse(false);
      await shot('crew-docked');
      console.log(`crew docked at ${await state('s.ship.docked')}; ${await state('s.people.length')} aboard; said ${await state('s.said.length')}`);
    },
  },
  {
    // The win (SPEC 4.4, 4.6): the tour's shortcut leaves a small sum owing, and it is paid at the desk.
    name: 'win',
    scene: 'docked',
    run: async () => {
      await b.evaluate('(() => { const s = window.deadhead.state(); s.debt.principal = 500; s.debt.due = 500; s.money += 1000; })()');
      await papers();
      await tab('lender');
      await shot('port-lender-docked');
      const paid = await b.evaluate("(() => { const x = [...document.querySelectorAll('.port-panel button')].find((x) => x.textContent.startsWith('Pay it all') && !x.disabled); x?.click(); return !!x; })()");
      if (!paid) {
        // No desk or wire office at this port: the shortcut closes the file itself, for the picture.
        console.log('no desk or wire office here: the ending is written in');
        await closePapers();
        await b.evaluate('(() => { const s = window.deadhead.state(); s.debt.paid += s.debt.principal; s.debt.principal = 0; s.debt.due = 0; s.ending = { kind: "free", t: s.time, flyOn: false }; })()');
      }
      await b.waitFor("document.querySelector('.overlay.ending')", 10000);
      await shot('paid-in-full');
      console.log(`docked at ${await state('s.ship.docked')}; ${await state('s.log.length')} log lines; save: ${await b.evaluate("localStorage.getItem('deadhead/run')?.length ?? 0")} chars`);
    },
  },
  {
    // The ship builder (SPEC 8.12), dev server only: each ship, with its checks.
    name: 'builder',
    scene: null,
    run: async () => {
      for (const ship of SHIPS) {
        await b.goto(`${base}builder.html?ship=${ship}`);
        await b.waitFor(`window.builder && window.builder.data().id === ${JSON.stringify(ship)}`, 30000);
        await shot(`builder-${ship}`);
        console.log(`builder ${ship}: ${await b.evaluate('window.builder.problems().length')} problems`);
      }
      await b.evaluate("[...document.querySelectorAll('.tools-row button')].find((x) => x.dataset.tool === 'fixtures').click()");
      await shot('builder-fixtures');
    },
  },
  {
    // Upkeep (M3, SPEC 8.4-8.11, 18.5): a tell, fire, vacuum, EVA, a yard, adrift, the Whippet and the Bullock, each
    // from its scene; and a seeded render of what is heard, twice, to show it repeats.
    name: 'upkeep',
    scene: null,
    run: async () => {
      await scene('tell');
      const told = await state("(() => { const c = s.ship.components.find((x) => x.tell && x.tell.seen); return c ? c.tell.fixture : ''; })()");
      await shot('tell');
      console.log(`tell: caught at ${told || 'the hull'}`);
      await scene('fire');
      await wheel(1, 15, 22, -3);
      await shot('fire');
      console.log(`fire: ${await state('s.fires.length')} tiles burning`);
      await scene('vacuum');
      await wheel(1, 15, 22, -3);
      await shot('vacuum');
      await scene('eva');
      await shot('eva');
      const me = await state('s.people[0].at');
      await wheel(me.deck, me.x, me.y, -4);
      await shot('eva-zoomed');
      await scene('yard');
      await shot('yard');
      // A refit (SPEC 8.12): the quarters made a hold, and the seam where a bulkhead came out.
      await scene('refit');
      await shot('refit');
      // The drawing table (SPEC 8.12): a refit pencilled and not signed, two lines in red pencil.
      await scene('drawing');
      await shot('drawing');
      await scene('adrift');
      await shot('adrift');
      // What is heard (SPEC 18.5): the same seed renders the same samples.
      const one = await b.evaluate('window.deadhead.renderSound(3, 7)');
      const two = await b.evaluate('window.deadhead.renderSound(3, 7)');
      const dir = resolve(root, 'renders/sound');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'adrift.wav'), Buffer.from(one, 'base64'));
      console.log(`sound: a seeded render of ${one.length} base64 chars, ${one === two ? 'the same twice' : 'DIFFERENT twice'}`);
      // The ten classes in play, the Dray first: under way on the first job, on the seed of every class.
      await scene('underway', PINS.everyClass);
      await shot('dray');
      for (const cls of ['whippet', 'bullock', 'sumpter', 'hackney', 'tun', 'mule']) {
        await scene(cls, PINS.everyClass);
        await shot(cls);
        const scale = await b.evaluate('window.deadhead.tile(0, 1, 0).x - window.deadhead.tile(0, 0, 0).x');
        console.log(`${cls}: under way; fitted at ${scale.toFixed(1)} px a tile`);
      }
      // A government's kind, struck off as surplus and hers from a lender's lot (SPEC 8.9.1).
      for (const cls of ['cutter', 'mastiff', 'palfrey']) {
        await scene(cls, PINS.surplus);
        await shot(cls);
        console.log(`${cls}: under way, surplus`);
      }
    },
  },
  {
    // New debt (SPEC 7.3, 18.6): the application for an advance adrift (by comms), signed; a creditor's letter
    // after a missed payment, in its envelope on the desk; the desk's application; the dock office short of cash.
    name: 'debt',
    scene: null,
    run: async () => {
      await scene('loan');
      await shot('loan-form');
      console.log(`loan: ${await state('s.credit.form.offers.length')} offers, ${await state('s.credit.form.refused.length')} declined, for ${await state('s.credit.form.sum')}`);
      await b.evaluate("document.querySelector('.loan-form .sign-with').click()");
      await b.waitFor("document.querySelector('.loan-overlay').hidden", 10000);
      await shot('signed');
      console.log(`signed: ${await state('s.credit.loans.length')} loan, cash ${await state('s.money')}`);
      await scene('letter');
      await shot('lender-creditors');
      await b.evaluate("(() => { const p = document.querySelector('.port-panel .page'); const h = [...p.querySelectorAll('h2')].find((x) => x.textContent.startsWith('Other creditors')); p.scrollTop = h ? h.offsetTop - 8 : 0; })()");
      await shot('letter');
      console.log(`letter: ${await state("s.post.filter((l) => l.key.startsWith('letter.credit')).map((l) => l.key).join(', ')")}`);
      // Her post on the desk (SPEC 18.6): the letters lie there in their envelopes; one opened is a loose paper.
      await b.evaluate("document.querySelector('.port-panel .close').click()");
      await sleep(300);
      if (!(await b.evaluate("document.querySelectorAll('.desk-spread .thing-letter.sealed').length > 0"))) throw new Error('no letter in its envelope on the desk');
      await shot('desk-letters');
      await b.evaluate("document.querySelector('.desk-spread .thing-letter.sealed').click()");
      await sleep(300);
      if (await b.evaluate("document.querySelector('.letter-overlay').hidden")) throw new Error('the letter did not open');
      await shot('letter-open');
      console.log(`desk: ${await b.evaluate("document.querySelectorAll('[data-thing^=letter]').length")} letters lying about; open: ${await b.evaluate("document.querySelector('.letter-paper .slip-head').textContent")}`);
      // At the start port's desk: ask for an advance, then the dock office with too little cash to fill her.
      await scene('market');
      await papers();
      await tab('lender');
      await b.evaluate("[...document.querySelectorAll('.port-panel button')].find((x) => x.textContent === '2,500 marks').click()");
      await b.waitFor("!document.querySelector('.loan-overlay').hidden", 10000);
      await shot('desk-form');
      await b.evaluate("[...document.querySelectorAll('.loan-form button')].find((x) => x.textContent.startsWith('Put it away')).click()");
      await b.waitFor("document.querySelector('.loan-overlay').hidden", 10000);
      await b.evaluate("window.deadhead.state().money = 40");
      await tab('dock');
      await shot('dock-short');
    },
  },
  {
    // The law (M4a, SPEC 13.4-13.7, 7.3, 11.5, 14.4): the declaration at a berth, the inspectors aboard, an
    // envelope, a compartment stowed, the impound's notice, the sheets in the dock office, and a death's epitaph.
    name: 'law',
    scene: null,
    run: async () => {
      await scene('inspection');
      await shot('declaration');
      console.log(`inspection: thoroughness ${await state('s.law.inspection.thorough')}, bluff ${await state('s.law.inspection.bluffOdds')}%, bribe ${await state('s.law.inspection.bribe')} at ${await state('s.law.inspection.bribeOdds')}%`);
      await scene('search');
      await shot('inspectors-aboard');
      await scene('bribe');
      await shot('bribe');
      console.log(`bribe: ${await state("s.tally.bribes ? 'taken' : 'refused'")}`);
      await scene('compartment');
      await shot('compartment-stowed');
      console.log(`compartment: ${await state('JSON.stringify(s.ship.compartments)')}, hidden ${await state("s.ship.cargo.filter((l) => l.hidden !== undefined).map((l) => l.tons + ' t ' + l.good).join(', ')")}`);
      await scene('impound');
      await shot('impound-notice');
      await b.evaluate("document.querySelector('.customs-notice button.sign').click()");
      await papers();
      await tab('dock');
      await b.evaluate("document.querySelector('.port-panel .sheet-slip')?.scrollIntoView()");
      await shot('dock-sheets');
      await scene('death');
      await b.waitFor("document.querySelector('.ending')", 10000);
      await shot('epitaph');
      await b.evaluate("document.querySelector('.file-closed').scrollTop = 10000");
      await shot('epitaph-end');
      console.log(`death: ${await state('JSON.stringify(s.ending)')}`);
    },
  },
  {
    // Trouble in transit (M4b, SPEC 10.7, 15.1, 11.6, 9.4): a contact report and the scope, the chase, pirates
    // alongside with their reasons, a text fight's sides and rounds, the outfitter's, and crew getting out of a
    // fire. The pirates' scenes are played on a seed that starts in pirate waters (PIRATE_SEED, the pirates' pin).
    name: 'trouble',
    scene: null,
    run: async () => {
      const pirates = process.env.PIRATE_SEED ?? PINS.pirates;
      await scene('contact');
      await shot('contact-report');
      console.log(`contact: ${await state("JSON.stringify(s.scope.contacts.map((c) => [c.kind, Math.round(c.range / 1000) + ' km', c.known]))")}`);
      await b.evaluate("[...document.querySelectorAll('.trouble-paper button')].find((x) => x.textContent.startsWith('Carry on')).click()");
      await b.waitFor("document.querySelector('.trouble-overlay').hidden", 10000);
      // The plan broke (SPEC 10.4): the watch bill comes up to be chalked again; put it aside for the scope.
      await sleep(300);
      await b.evaluate("[...document.querySelectorAll('button')].find((x) => x.textContent === 'Not now' && x.offsetParent)?.click()");
      await shot('scope');
      await scene('chase');
      await shot('chase');
      console.log(`chase: ${await state("JSON.stringify(s.scope.contacts.filter((c) => c.stage === 'chase').map((c) => [c.kind, c.range, c.speed]))")}`);
      await scene('pirates', pirates);
      await shot('pirates-demand');
      // Their hull alongside, from her class's plan (SPEC 8.9.1): the paper put aside for the picture only.
      await b.evaluate("document.querySelector('.trouble-overlay').style.visibility = 'hidden'");
      await shot('pirates-alongside');
      await b.evaluate("document.querySelector('.trouble-overlay').style.visibility = ''");
      console.log(`pirates: ${await state('JSON.stringify(s.boarding)')}`);
      await b.evaluate("[...document.querySelectorAll('.trouble-paper button')].find((x) => x.textContent === 'Fight').click()");
      await b.waitFor("document.querySelector('.trouble-paper')?.textContent.includes('Who stands')", 10000);
      await shot('fight-sides');
      await scene('fight', pirates);
      await shot('fight-odds');
      await b.evaluate("[...document.querySelectorAll('.trouble-paper button')].find((x) => x.textContent.startsWith('Hold')).click()");
      await b.waitFor('window.deadhead.state().fight?.round >= 1', 10000);
      await shot('fight-round');
      console.log(`fight: round ${await state('s.fight.round')}, ${await state('s.fight.stage')} ${await state('s.fight.result')}`);
      await scene('gear');
      await shot('outfitter');
      // Gear handed on and sold back (SPEC 11.6).
      const gear = () => state("JSON.stringify({ locker: s.locker.map((g) => g.kind + g.quality), held: s.people.map((p) => (p.gear ?? []).map((g) => g.kind + g.quality)), money: s.money })");
      const gearClick = (pick) => b.evaluate(`(() => { const x = [...document.querySelectorAll('.port-panel .gear-table button')].filter((x) => !x.disabled && !x.classList.contains('on')).find(${pick}); x?.click(); return x?.textContent ?? null; })()`);
      if (!(await b.evaluate("!!document.querySelector('.port-panel .gear-table')"))) {
        await b.evaluate("[...document.querySelectorAll('.port-panel button')].find((x) => !x.disabled && /^Buy/.test(x.textContent))?.click()");
        await sleep(300);
      }
      console.log(`gear: ${await gear()}`);
      console.log(`gear: handed to ${await gearClick("(x) => x.closest('td').classList.contains('gear-who')")}`);
      await sleep(300);
      await shot('outfitter-gear');
      console.log(`gear: ${await gear()}`);
      console.log(`gear: sold, "${await gearClick("(x) => !x.closest('td').classList.contains('gear-who')")}"`);
      await sleep(300);
      console.log(`gear: ${await gear()}`);
      await scene('flee');
      await wheel(1, 15, 22, -3);
      await shot('crew-flee');
      console.log(`flee: doors shut ${await state('JSON.stringify(s.doors)')}`);
    },
  },
  {
    // M5a (SPEC 7.1, 7.2, 14.2, 14.3, 5.8): the bar, a contact's table, the notebook, a rumour followed, a wreck,
    // a smuggled load, the gazetteer's learned entries and notes.
    name: 'sector',
    scene: null,
    run: async () => {
      // The card table (SPEC 7.7): a hand dealt and a card under her finger, then the betting and the showdown.
      await scene('cards');
      if (!(await b.evaluate("document.querySelectorAll('.felt .card.mine').length === 3"))) throw new Error('no hand on the card table');
      await b.evaluate("document.querySelectorAll('.felt .card.mine')[0].click()");
      await shot('cards-draw');
      await b.evaluate("[...document.querySelectorAll('.felt button')].find((x) => x.textContent.startsWith('Throw')).click()");
      await sleep(300);
      await shot('cards-bet');
      await b.evaluate("[...document.querySelectorAll('.felt button')].find((x) => x.textContent.startsWith('Stay') || x.textContent.startsWith('Show')).click()");
      await sleep(300);
      await shot('cards-shown');
      console.log(`cards: ${await state("JSON.stringify({ stage: s.table?.stage, hands: s.table?.hands, net: s.table?.net, seats: s.table?.seats.length })")}`);
      // Where gaming is against the law (SPEC 7.7): the game is on the back room's page, and the bar says why it has none.
      await scene('backgame', PINS.banned);
      if (!(await b.evaluate("document.querySelectorAll('.port-panel .card-tables .bar-table').length > 0"))) throw new Error('no game in the back room');
      await shot('backgame');
      await b.evaluate("[...document.querySelectorAll('.port-panel button')].find((x) => x.textContent === 'Bar').click()");
      await sleep(300);
      if (await b.evaluate("document.querySelectorAll('.port-panel .card-tables').length > 0")) throw new Error('a card table in a bar where gaming is against the law');
      await shot('bar-no-table');
      // The watch at the door (SPEC 7.7): the informer's chair, the two answers, and how going quietly ends.
      await scene('raid', PINS.banned);
      if ((await state("s.table?.stage")) !== 'raid') throw new Error('the raid scene is not at a raid');
      await shot('raid');
      await b.evaluate("[...document.querySelectorAll('.felt button')].find((x) => x.textContent === 'Go quietly').click()");
      await sleep(300);
      console.log(`raid: ${await state("JSON.stringify({ stage: s.table?.stage, answer: s.table?.raid?.answer, taken: s.table?.raid?.taken, charged: s.table?.raid?.charged })")}`);
      if ((await state("s.table?.stage")) !== 'raided') throw new Error('going quietly did not end the raid');
      await shot('raid-quiet');
      await scene('bar');
      await shot('bar');
      console.log(`bar: ${await state("JSON.stringify({ heard: s.rumours.length, contacts: s.contacts.length, stories: s.stories.length })")}`);
      await b.evaluate("document.querySelector('.port-panel .close').click()");
      await onDesk('notebook');
      await sleep(200);
      await shot('notebook-people');
      await b.evaluate("[...document.querySelectorAll('.notebook .tabs button')][1].click()");
      await shot('notebook-heard');
      await b.evaluate("[...document.querySelectorAll('.notebook .tabs button')][2].click()");
      await shot('notebook-tales');
      await b.evaluate("document.querySelector('.notebook .close').click()");
      await scene('offer');
      await shot('contact-table');
      // At the table (SPEC 7.2): a drink stood, an hour passed, and getting up leaves one way back in.
      await b.evaluate("[...document.querySelectorAll('.contact-table button')].find((x) => /Stand them a drink/.test(x.textContent)).click()");
      await sleep(300);
      await b.evaluate("[...document.querySelectorAll('.contact-table button')].find((x) => /Pass an hour/.test(x.textContent)).click()");
      await waitFast('window.deadhead.state().wait === null', 30000);
      await sleep(300);
      console.log(`bar: ${await state("JSON.stringify(s.contacts.filter((c) => c.drank >= 0).map((c) => ({ trust: c.trust, told: c.told, nature: c.nature })))")}`);
      await shot('contact-table-hour');
      await b.evaluate("[...document.querySelectorAll('.contact-table button')].find((x) => x.textContent === 'Get up').click()");
      await sleep(200);
      if (await b.evaluate("!!document.querySelector('.port-panel .contact-table') || [...document.querySelectorAll('.port-panel .bar-table button')].some((x) => x.textContent === 'Get up')")) throw new Error('getting up left a table open');
      await shot('bar-got-up');
      await b.evaluate("[...document.querySelectorAll('.port-panel .bar-table.known button')][0].click()");
      await sleep(200);
      await b.evaluate("document.querySelector('.port-panel .page').scrollTop = 9999");
      await shot('contact-table-papers');
      console.log(`offer: ${await state("JSON.stringify(s.board.filter((j) => j.contact !== undefined).map((j) => [j.kind, j.smuggle ? 'smuggle' : '', j.pay]))")}`);
      await scene('rumour');
      await shot('rumour-followed');
      console.log(`rumour: ${await state("JSON.stringify(s.rumours.filter((r) => r.checked).map((r) => [r.claim.k, r.checked]))")}`);
      await scene('salvage');
      await shot('wreck');
      console.log(`salvage: ${await state('s.event?.id')}`);
      await b.evaluate("[...document.querySelectorAll('.event-overlay button')].find((x) => x.textContent.startsWith('Strip'))?.click()");
      await sleep(300);
      await shot('wreck-stripped');
      await scene('smuggle');
      await shot('smuggled');
      console.log(`smuggle: ${await state("JSON.stringify({ smuggled: s.tally.smuggled, declaring: s.law.inspection?.stage ?? '', trust: s.contacts[0].trust })")}`);
      // The declaration signed with the load left off; if they look, let aboard. Delivered, the fence's scrap in pencil.
      for (let k = 0; k < 6 && (await state("s.law.inspection?.stage === 'declare' || s.law.inspection?.stage === 'called'")); k++) {
        // An arrival event at the berth is answered first.
        if (await state('!!s.event')) {
          await b.evaluate("document.querySelectorAll('.event-slip .event-choice:not(:disabled)')[0]?.click()");
          await sleep(300);
          continue;
        }
        await b.evaluate("document.querySelector('.customs-notice button.sign').click()");
        await waitFast("!['declare', 'called'].includes(window.deadhead.state().law.inspection?.stage) || window.deadhead.state().law.inspection?.stage === 'called'", 60000);
        if (await state("s.law.inspection?.stage === 'called'")) continue;
        await waitFast('!window.deadhead.state().law.inspection', 60000);
      }
      // The papers on the counter: a receipt signed, the fence's scrap in pencil pocketed.
      for (let k = 0; k < 4 && (await state('s.deliveries.length > 0')); k++) {
        const dark = await state('s.deliveries[0].dark');
        await sleep(300);
        if (dark) await shot('scrap');
        await b.evaluate("document.querySelector('.customs-notice button').click()");
        await waitFast(`window.deadhead.state().deliveries.length === ${await state('s.deliveries.length')} - 1`, 10000);
      }
      console.log(`smuggled: ${await state("JSON.stringify({ smuggled: s.tally.smuggled, notice: s.law.notice?.kind ?? '', shoebox: s.shoebox.map((d) => d.dark), waiting: s.deliveries.length })")}`);
      await scene('almanac');
      await shot('gazetteer-notes');
      await b.evaluate("[...document.querySelectorAll('.almanac .page a')][0]?.click()");
      await sleep(200);
      await shot('gazetteer-government');
    },
  },
  {
    // M5b (SPEC 4.4, 16): Open Sky's terms; a run's end into the register; the form after the first run; the
    // register; the same sector, years later. The register is the page's own (localStorage), cleared first.
    name: 'legacy',
    scene: null,
    run: async () => {
      await scene('opensky');
      await shot('opensky-lender');
      await b.evaluate("localStorage.removeItem('deadhead/legacy')");
      await scene('death');
      await b.waitFor("document.querySelector('.file-closed')", 10000);
      console.log(`legacy: ${await b.evaluate("JSON.stringify(JSON.parse(localStorage.getItem('deadhead/legacy') || '{}').runs?.map((r) => [r.captain, r.ending, r.fate]))")}`);
      await b.evaluate("[...document.querySelectorAll('.file-closed button')].find((x) => x.classList.contains('sign') || x.textContent.length > 0)?.click()");
      await b.waitFor("document.querySelector('.application')", 10000);
      await b.evaluate("document.querySelector('.application .part:last-of-type')?.scrollIntoView()");
      await shot('form-after');
      await b.evaluate("document.querySelector('.register-link').click()");
      await b.waitFor("document.querySelector('.register')", 10000);
      await shot('register');
      await b.evaluate("document.querySelector('.register .close').click()");
      await b.evaluate("[...document.querySelectorAll('.application input[name=again]')].find((x) => x.parentElement.textContent.includes('years later'))?.click()");
      await shot('form-same');
      await b.evaluate("document.querySelector('.application .sheet-foot .sign').click()");
      await b.waitFor('window.deadhead || document.querySelector(".centre canvas")', 60000);
      await sleep(1500);
      await shot('years-later');
      console.log(`again: year ${await b.evaluate("document.querySelector('.top')?.textContent.slice(0, 40)")}`);
    },
  },
  {
    // M5+ (SPEC 7.6): the post office's counter and the postmaster, the notebook's Post page, the sacks in the hold
    // under way, and the back room's offer to put a ton in them.
    name: 'mail',
    scene: null,
    run: async () => {
      await scene('post');
      await shot('post-office');
      await b.evaluate("[...document.querySelectorAll('.port-panel h3')].find((h) => /postmaster/i.test(h.textContent))?.scrollIntoView({ block: 'center' })");
      await shot('postmaster');
      console.log(`post: ${await state("JSON.stringify({ sacks: s.ship.mail.map((b) => [b.to, b.n]), runs: s.mailContracts.map((c) => [c.from, c.to, c.retainer]), pigeonholes: s.mail.length })")}`);
      await key('n');
      await b.evaluate("[...document.querySelectorAll('.notebook .tab')].find((t) => /Post/.test(t.textContent))?.click()");
      await shot('notebook-post');
      await scene('mailbag');
      await wheel(1, 12, 14, -5);
      await shot('sacks-in-hold');
      console.log(`mailbag: ${await state("JSON.stringify(s.ship.mail.map((b) => [b.from, b.to, b.n, b.heard.length]))")}`);
    },
  },
  {
    // M5s (SPEC 5.10): under way in a region (the log says so, the stars behind her tinted), the chart's sky with
    // the course across it, a system's star and rocks, and the gazetteer's sky. Played on a seed whose start is a
    // trip from a region in reach (SKY_SEED, the sky's pin).
    name: 'sky',
    scene: null,
    run: async () => {
      const sky = process.env.SKY_SEED ?? PINS.sky;
      await scene('sky', sky);
      await shot('in-region');
      // Going on at 1x, the stars stream behind her, tinted and dimmed by the region (SPEC 5.10.6).
      await b.evaluate("[...document.querySelectorAll('button')].find((x) => x.textContent === 'Go on')?.click()");
      await sleep(1500);
      await shot('in-region-moving');
      await b.evaluate("[...document.querySelectorAll('button')].find((x) => x.textContent === 'Pause')?.click()");
      console.log(`sky: ${await state("JSON.stringify({ in: s.flight?.sky?.map((id) => [s.sector.sky.regions[id].kind, s.sector.sky.regions[id].name]), log: s.log.filter((l) => l.key.startsWith('log.sky')).map((l) => l.key) })")}`);
      await onDesk('chart');
      await shot('chart');
      // The chart looked at closer (SPEC 18.3): a lane clicked for its note, the wheel for a closer look, a drag,
      // and layers left off.
      {
        const p = await b.evaluate(`(() => {
          const s = window.deadhead.state().sector;
          const r = document.querySelector('.map-panel canvas').getBoundingClientRect();
          const k = Math.min(r.width / 1000, r.height / 700);
          const l = s.lanes.find((x) => x.charted >= 0 && (x.stretches ?? []).length) ?? s.lanes.find((x) => x.charted >= 0);
          const a = s.systems[l.a], c = s.systems[l.b];
          return { x: r.left + (r.width - 1000 * k) / 2 + (a.x * 0.6 + c.x * 0.4) * k, y: r.top + (r.height - 700 * k) / 2 + (a.y * 0.6 + c.y * 0.4) * k };
        })()`);
        const ev = (type, x, y, extra = '') => b.evaluate(`document.querySelector('.map-panel canvas').dispatchEvent(new MouseEvent('${type}', { clientX: ${x}, clientY: ${y}, bubbles: true, button: 0${extra} }))`);
        const up = () => b.evaluate("window.dispatchEvent(new MouseEvent('mouseup'))");
        await ev('mousemove', p.x, p.y);
        await ev('mousedown', p.x, p.y);
        await up();
        await ev('click', p.x, p.y);
        await sleep(200);
        const note = await b.evaluate("document.querySelector('.chart-note')?.textContent ?? ''");
        if (!note) throw new Error('a lane clicked on the chart pinned no note');
        console.log(`chart: ${note.slice(0, 120)}`);
        await shot('chart-note');
        await b.evaluate(`(() => { const c = document.querySelector('.map-panel canvas'); for (let i = 0; i < 4; i++) c.dispatchEvent(new WheelEvent('wheel', { clientX: ${p.x}, clientY: ${p.y}, deltaY: -100, bubbles: true, cancelable: true })); })()`);
        await ev('mousedown', 600, 400);
        await ev('mousemove', 680, 440, ', buttons: 1');
        await ev('mousemove', 720, 460, ', buttons: 1');
        await up();
        await ev('click', 720, 460);
        await sleep(200);
        await shot('chart-near');
        await b.evaluate("[...document.querySelectorAll('.map-layer')].filter((l) => /Ships|The sky|Who holds/.test(l.textContent)).forEach((l) => l.querySelector('input').click())");
        await sleep(200);
        await shot('chart-layers-off');
        await b.evaluate("[...document.querySelectorAll('.map-layer input')].filter((i) => !i.checked).forEach((i) => i.click())");
        await b.evaluate("[...document.querySelectorAll('.map-panel button')].find((x) => x.textContent === 'The whole chart')?.click()");
      }
      await b.evaluate("document.querySelector('.map-panel button.close').click()");
      await onDesk('gazetteer');
      await b.evaluate("[...document.querySelectorAll('.almanac .tab')].at(-1).click()");
      await shot('gazetteer-sky');
    },
  },
  {
    // The living lanes (M5L, SPEC 6.9.5): the harbour's board in the dock office, the hulls under way on the
    // sector's chart and crossing a system, and a hull under the pointer.
    name: 'fleet',
    scene: null,
    run: async () => {
      await scene('market');
      await papers();
      await tab('dock');
      await b.evaluate("(() => { const p = document.querySelector('.port-panel .page'); const h = [...p.querySelectorAll('h2')].find((x) => x.textContent.startsWith('The harbour')); p.scrollTop = h.offsetTop - p.offsetTop - 8; })()");
      await shot('harbour-board');
      console.log(`fleet: ${await state("JSON.stringify({ hulls: s.fleet.length, underWay: s.fleet.filter((h) => h.to >= 0).length, laidUp: s.fleet.filter((h) => h.laid > 0).length, tramps: s.fleet.filter((h) => h.note < 0).length, movements: s.shipping.length })")}`);
      await closePapers();
      await onDesk('chart');
      await shot('chart-hulls');
      // The pointer on a hull: swept along the chart until one answers.
      const tip = await b.evaluate(`(() => {
        const cv = document.querySelector('.map-panel canvas');
        const tip = document.querySelector('.map-panel .tip');
        const r = cv.getBoundingClientRect();
        for (let x = r.left + 20; x < r.right - 20; x += 4) for (let y = r.top + 20; y < r.bottom - 20; y += 4) {
          cv.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
          if (!tip.hidden && tip.textContent.startsWith('The ') && !tip.textContent.startsWith('The lane')) return tip.textContent;
        }
        return '';
      })()`);
      console.log(`hull under the pointer: ${tip}`);
      if (!tip) throw new Error('no hull answered the pointer on the chart');
      await shot('chart-hull-hover');
      // The start port's own system.
      await b.evaluate(`(() => {
        const cv = document.querySelector('.map-panel canvas');
        const tip = document.querySelector('.map-panel .tip');
        const r = cv.getBoundingClientRect();
        const here = window.deadhead.state().sector.systems[window.deadhead.state().sector.places[window.deadhead.state().ship.docked].system].name;
        for (let x = r.left + 20; x < r.right - 20; x += 6) for (let y = r.top + 20; y < r.bottom - 20; y += 6) {
          cv.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
          if (!tip.hidden && tip.textContent.startsWith(here)) return cv.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: true }));
        }
      })()`);
      await shot('system-hulls');
      // A way station (SPEC 10.10): alongside at a lane's middle with the bunkering chit waiting.
      await scene('waystation');
      if (!(await b.evaluate("!!document.querySelector('.way-chit')"))) throw new Error('no bunkering chit at the way station');
      await shot('waystation-chit');
      // Raiders (SPEC 6.9.7): some weeks into a sector whose band has been at the lanes (RAID_SEED, the raids' pin):
      // the raided water on the chart.
      await scene('raids', process.env.RAID_SEED ?? PINS.raids);
      console.log(`raids: ${await state("JSON.stringify({ raids: s.raids.reduce((t, r) => ({ ...t, [r.what]: (t[r.what] ?? 0) + 1 }), {}), heard: s.log.filter((l) => l.key.startsWith('log.raid')).length })")}`);
      await onDesk('chart');
      await shot('chart-raided');
      // Distress (SPEC 6.9.10): a hull of the fleet calling within her hearing (the distress pin), the strip off
      // the printer; stood to, alongside her; and a band's false call stood to, its raiders close on the scope.
      await scene('distress', PINS.distress);
      if (!(await state("s.event?.id === 'distress.call'"))) throw new Error('no call off the printer');
      await shot('distress-call');
      console.log(`distress: ${await state("JSON.stringify({ calls: s.calls.length, slots: s.event.slots })")}`);
      await scene('alongside', PINS.distress);
      await shot('distress-alongside');
      console.log(`alongside: ${await state('s.event?.id')}`);
      await scene('lure', PINS.lure);
      // The plan broke when she turned for the call: the watch bill put aside for the scope.
      await b.evaluate("[...document.querySelectorAll('button')].find((x) => x.textContent === 'Not now' && x.offsetParent)?.click()");
      await shot('distress-lure');
      console.log(`lure: ${await state("JSON.stringify(s.scope.contacts.map((c) => [c.kind, Math.round(c.range / 1000) + ' km']))")}`);
    },
  },
  {
    // The ship trade (SPEC 8.10): the broker's list on the Yard tab, a hull's survey, a bill she can sign and its
    // reckoning, a bill in red, aboard the other hull after the handover, the selling-up bill, and the file closed.
    // Each from its scene on its pin: the trade's, the red bill's, and selling up's.
    name: 'trade',
    scene: null,
    run: async () => {
      const paper = (sel) => b.waitFor(`document.querySelector('.broker-overlay:not([hidden]) ${sel}')`, 10000);
      const scrollTo = (sel) => b.evaluate(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'start' })`);
      await scene('lots', PINS.trade);
      await scrollTo('.broker-board');
      await shot('board');
      console.log(`board: ${await b.evaluate("[...document.querySelectorAll('.broker-board tr.here')].length")} lying here, ${await b.evaluate("[...document.querySelectorAll('.broker-board tr.there')].length")} in reach`);
      await scene('survey', PINS.trade);
      await paper('.survey-sheet');
      await shot('survey');
      await scene('bill', PINS.trade);
      await paper('.bill-of-sale');
      await shot('bill');
      await scrollTo('.bill-of-sale .reckoning');
      await shot('bill-reckoning');
      console.log(`bill: ${await b.evaluate("document.querySelectorAll('.bill-of-sale ul.red li').length")} in red, signable ${await b.evaluate("!document.querySelector('.bill-of-sale .sig-line button.sign').disabled")}`);
      await scene('redbill', PINS.tradeRed);
      await paper('.bill-of-sale');
      await scrollTo('.bill-of-sale ul.red');
      await shot('bill-red');
      console.log(`red bill: ${await b.evaluate("JSON.stringify([...document.querySelectorAll('.bill-of-sale ul.red li')].map((x) => x.textContent))")}`);
      await scene('traded', PINS.trade);
      await shot('traded');
      console.log(`traded: aboard ${await state('s.ship.plan')} ${await state('s.ship.name')}, gave ${await state('JSON.stringify(s.sector.start.gave)')}, owing ${await state('s.debt.principal')}, cash ${await state('s.money')}`);
      await scene('sellup', PINS.sellUp);
      await paper('.bill-of-sale');
      await shot('sellup');
      await scene('sold', PINS.sellUp);
      await b.waitFor("document.querySelector('.file-closed')", 10000);
      await shot('sold');
      console.log(`sold: ${await state('JSON.stringify(s.ending)')}`);
    },
  },
];

const unknown = named.filter((x) => !SECTIONS.some((s) => s.name === x));
if (unknown.length) {
  console.error(`no tour section ${unknown.join(', ')}: ${SECTIONS.map((s) => s.name).join(' ')}`);
  await b.close();
  await server.close();
  process.exit(2);
}
const playing = named.length ? SECTIONS.filter((s) => named.includes(s.name)) : SECTIONS;
const prefixes = playing.map((s) => `${pad(SECTIONS.indexOf(s) + 1)}-`);

// The last run's shots kept aside to compare with, then this run's sections cleared (all of them, played whole).
const prevDir = `${outDir}-prev`;
if (changed && existsSync(outDir)) {
  rmSync(prevDir, { recursive: true, force: true });
  cpSync(outDir, prevDir, { recursive: true });
}
if (!named.length) rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) if (prefixes.some((p) => f.startsWith(p))) rmSync(join(outDir, f));

const timings = [];
let report = [];
try {
  for (const s of playing) {
    sectionAt = SECTIONS.indexOf(s) + 1;
    n = 0;
    const ts = Date.now();
    if (named.length && s.scene) await scene(s.scene);
    // Played through, a berth may have customs waiting (SPEC 13.4): signed as the careful captain would.
    try {
      if (!named.length) await clearLaw();
      await s.run();
    } catch (e) {
      // What she was looking at when it stopped, and where the sim stood.
      await shot('failed').catch(() => {});
      console.log(`failed in ${s.name}: ${await state("JSON.stringify({ time: s.time, people: s.people.map((p) => p.id + ':' + p.role + ':' + JSON.stringify(p.task)), open: [...document.querySelectorAll('.overlay')].filter((o) => !o.hidden).map((o) => o.className), docked: s.ship.docked, paused: s.clock.paused, pace: s.clock.pace, event: s.event?.id ?? null, inspection: s.law.inspection?.stage ?? null, notice: s.law.notice?.kind ?? null, alerts: s.alerts.map((a) => a.kind ?? a.key), form: s.credit?.form ? 'credit' : null, deliveries: s.deliveries.length })").catch(() => 'no state')}`);
      if (b.errors.length > 0) console.log('page errors:\n' + [...new Set(b.errors)].slice(0, 5).join('\n'));
      throw e;
    }
    timings.push(`${s.name} ${((Date.now() - ts) / 1000).toFixed(1)} s`);
  }
  if (changed) report = await compare();
} finally {
  await b.close();
  await server.close();
}
console.log(`\ntour: ${playing.length === SECTIONS.length && !named.length ? 'all of it, played through' : `${playing.map((s) => s.name).join(', ')}, each from its scene`}, in ${((Date.now() - t0) / 1000).toFixed(1)} s (${timings.join(', ')})`);
if (changed) {
  console.log(report.join('\n'));
  writeFileSync(join(outDir, 'changed.txt'), `${report.join('\n')}\n`);
}
if (b.errors.length > 0) {
  console.error('page errors:\n' + b.errors.join('\n'));
  process.exit(1);
}

/**
 * Each of this run's shots against the last run's of the same name: the same bytes are the same; otherwise both
 * are decoded in the browser and the pixels that differ by more than a little in any channel are counted.
 */
async function compare() {
  const mine = readdirSync(outDir).filter((f) => f.endsWith('.png') && prefixes.some((p) => f.startsWith(p))).sort();
  const before = existsSync(prevDir) ? readdirSync(prevDir).filter((f) => f.endsWith('.png') && prefixes.some((p) => f.startsWith(p))) : [];
  await b.goto('about:blank');
  const out = [];
  let same = 0;
  for (const f of mine) {
    if (!before.includes(f)) {
      out.push(`  new      ${f}`);
      continue;
    }
    const a = readFileSync(join(outDir, f));
    const p = readFileSync(join(prevDir, f));
    if (a.equals(p)) {
      same++;
      continue;
    }
    const share = await b.evaluate(`(async () => {
      const load = async (s) => createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob());
      const [x, y] = await Promise.all([load(${JSON.stringify(a.toString('base64'))}), load(${JSON.stringify(p.toString('base64'))})]);
      if (x.width !== y.width || x.height !== y.height) return 100;
      const c = new OffscreenCanvas(x.width, x.height);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(x, 0, 0);
      const da = g.getImageData(0, 0, x.width, x.height).data;
      g.clearRect(0, 0, x.width, x.height);
      g.drawImage(y, 0, 0);
      const db = g.getImageData(0, 0, x.width, x.height).data;
      let n = 0;
      for (let i = 0; i < da.length; i += 4) {
        if (Math.abs(da[i] - db[i]) > 24 || Math.abs(da[i + 1] - db[i + 1]) > 24 || Math.abs(da[i + 2] - db[i + 2]) > 24) n++;
      }
      return (100 * n) / (x.width * x.height);
    })()`);
    if (share > threshold) out.push(`  changed  ${f}  ${share.toFixed(2)}% of pixels`);
    else same++;
  }
  for (const f of before) if (!mine.includes(f)) out.push(`  gone     ${f}`);
  return [`--changed: ${out.length} of ${mine.length} shots differ from the last run by more than ${threshold}% of pixels (${same} the same or within it; the last run's in ${prevDir})`, ...out];
}
