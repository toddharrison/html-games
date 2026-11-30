// A tour (SPEC 17.6): drives the real page in headless Chromium through the lender's application, the
// generation screen, the chart, the gazetteer, the logbook, and the first job by the shipper's slip (the helm,
// the course, casting off, the watch bill, the fault seen from a zoomed view, the repair, docking, the slip put
// away and taken out, the cargo signed for, the job board, a hand signed on), the back room and a customs
// check with the sheet in the dock office, then the ship builder on each
// ship, and saves a screenshot of each step to renders/tour/. Exits non-zero if the page threw. A smoke test
// as much as a picture book.
//
//   npm run tour [-- --out dir]      (TOUR_W and TOUR_H set the window, 1366x768 by default; TOUR_SEED the sector)

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const outDir = resolve(root, outAt >= 0 ? args[outAt + 1] : 'renders/tour');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
const base = server.resolvedUrls.local[0];
const width = Number(process.env.TOUR_W ?? 1366);
const height = Number(process.env.TOUR_H ?? 768);
const b = await openBrowser({ width, height, name: 'deadhead' });
let n = 0;
const shot = async (name) => {
  await sleep(250);
  const file = join(outDir, `${String(++n).padStart(2, '0')}-${name}.png`);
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
/** Zoom the deck view at a tile by wheel notches (negative zooms in). */
const wheel = async (deck, x, y, notches) => {
  await b.evaluate(`(() => {
    const p = window.deadhead.tile(${deck}, ${x}, ${y});
    const c = document.querySelector('.centre canvas');
    for (let i = 0; i < ${Math.abs(notches)}; i++) c.dispatchEvent(new WheelEvent('wheel', { clientX: p.x, clientY: p.y, deltaY: ${notches < 0 ? -100 : 100}, deltaMode: 0, bubbles: true, cancelable: true }));
  })()`);
};
const key = (k) => b.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true }))`);
const seed = process.env.TOUR_SEED ?? 'tour-1';
const SHIPS = ['dray', 'whippet', 'bullock'];

try {
  await b.goto(base);
  await b.waitFor('document.querySelector(".application") || window.deadhead');
  await b.evaluate("localStorage.removeItem('deadhead/run'); localStorage.removeItem('deadhead/settings')");
  await b.goto(base);
  // The lender's application (SPEC 4.5): a fixed reference so the tour sees the same sector each time.
  await b.waitFor('document.querySelector(".application")');
  await b.evaluate(`(() => { const i = document.querySelector('input.seed'); i.value = ${JSON.stringify(seed)}; i.dispatchEvent(new Event('input')); })()`);
  await shot('application');
  await b.evaluate("document.querySelectorAll('.application fieldset')[2]?.scrollIntoView()");
  await shot('application-help');
  await b.evaluate("document.querySelector('.sign-here button.sign').click()");
  // The clerk looks it up (SPEC 5.2.8): part way, then skipped to the present.
  await b.waitFor('document.querySelector(".generating")');
  await sleep(3000);
  await shot('generating');
  await b.evaluate("[...document.querySelectorAll('.generating button')].find((x) => x.textContent.startsWith('Skip'))?.click()");
  await b.waitFor("!document.querySelector('.generating button.sign').hidden", 30000);
  await shot('present');
  await b.evaluate("document.querySelector('.generating button.sign').click()");
  await b.waitFor('window.deadhead && document.querySelector(".centre canvas")');
  await shot('start');
  // The camera (SPEC 18.2): in on the hold gallery, then Home fits every deck again.
  await wheel(0, 12, 17, -6);
  await shot('zoomed-gallery');
  await wheel(1, 15, 22, -4);
  await shot('zoomed-engine');
  await key('Home');
  // The chart, a system, the gazetteer, and the logbook at the desk (SPEC 5.8, 8.11).
  await button('map');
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
  await button('almanac');
  await shot('gazetteer');
  await b.evaluate("[...document.querySelectorAll('.almanac .tab')][1].click()");
  await b.evaluate("document.querySelector('.almanac .index a')?.click()");
  await b.evaluate("document.querySelector('.almanac button.why')?.click()");
  await shot('government');
  await b.evaluate("document.querySelector('.almanac button.close').click()");
  await at(0, 9, 6);
  await menu('Read the logbook');
  await b.waitFor("!document.querySelector('.overlay.logbook').hidden", 30000);
  await shot('logbook');
  await b.evaluate("document.querySelector('.overlay.logbook button.close').click()");
  // Ashore through the airlock (SPEC 4.2, 18.6): the dock office, the market board, the job board, the lender.
  const lock = await b.evaluate("window.deadhead.spot('lock')");
  await at(lock.deck, lock.x, lock.y);
  await shot('lock-menu');
  await menu('Go ashore');
  await b.waitFor("!document.querySelector('.overlay.port-panel').hidden", 30000);
  await shot('port-dock');
  const tab = (i) => b.evaluate(`[...document.querySelectorAll('.port-panel .tab')][${i}].click()`);
  await tab(1);
  await shot('port-market');
  // The back room (SPEC 6, 13; 18.6): a pencilled note in the market board's margin, where a good is banned.
  const margin = await b.evaluate("(() => { const x = document.querySelector('.port-panel .margin-note button'); x?.click(); return !!x; })()");
  if (margin) {
    await b.waitFor("window.deadhead.state().law.rooms.length > 0", 10000);
    await sleep(300);
    await shot('port-backroom');
  } else console.log('no back room at the start port');
  await tab(2);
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
  } else console.log('nothing on the board goes the first job\'s way');
  await tab(3);
  await shot('port-lender');
  await b.evaluate("document.querySelector('.port-panel button.close').click()");
  // The first job by the shipper's slip (SPEC 4.5, 18.6). 1: walk up to the helm, ringed in pencil; its menu marks
  // Take the helm.
  const slipNext = () => b.evaluate("document.querySelector('.slip-steps li.next .line')?.textContent ?? '(done)'");
  await at(0, 11, 3, false);
  await shot('slip-start');
  await at(0, 11, 3);
  await shot('slip-helm-menu');
  await menu('Take the helm');
  await b.waitFor("window.deadhead.state().first.slip.done[0]", 30000);
  await sleep(300);
  console.log(`slip: next is "${await slipNext()}"`);
  // 2: the course, from the slip's own line to the chart; the course slip marks Plot this course.
  await b.evaluate("document.querySelector('.shipper-slip .slip-link').click()");
  await sleep(300);
  await shot('course');
  await b.evaluate("document.querySelector('.course-slip button.sign').click()");
  await sleep(200);
  await b.evaluate("document.querySelector('.map-panel button.close').click()");
  await b.waitFor("window.deadhead.state().first.slip.done[1]", 10000);
  // The captain stands at the helm's use spot now: the console itself is the tile above.
  await at(0, 11, 2, false);
  await shot('hover-helm');
  // 3: cast off from the helm: the menu marks the plotted course.
  await at(0, 11, 2);
  await shot('helm-menu');
  await menu('Cast off');
  await b.evaluate("document.querySelectorAll('.top button.speed')[2].click()");
  await b.waitFor('window.deadhead.state().flight !== null', 30000);
  // 4: the watch bill comes up as she casts off (SPEC 10.3); the slip marks Fill it for me, then Go.
  await b.waitFor("!document.querySelector('.overlay.planner').hidden", 10000);
  await shot('planner');
  await b.evaluate("[...document.querySelectorAll('.planner button')].find((x) => x.textContent.startsWith('Fill')).click()");
  await shot('planner-filled');
  await b.evaluate("[...document.querySelectorAll('.planner button')].find((x) => x.textContent.startsWith('Go to')).click()");
  await b.evaluate("document.querySelectorAll('.top button.speed')[2].click()");
  await sleep(600);
  await shot('cast-off');
  console.log(`slip: next is "${await slipNext()}"`);
  await b.waitFor('window.deadhead.state().alerts.length > 0', 120000);
  await shot('fault');
  // Zoomed in on the bridge, the trouble is off screen: marked at the edge; clicking the alert centres it.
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
  await b.waitFor("window.deadhead.state().people[0].task?.kind === 'repair' && window.deadhead.state().people[0].task.doing", 60000);
  await shot('repairing');
  await b.waitFor('window.deadhead.state().alerts.length === 0', 120000);
  // The plan broke: the watch bill comes back with what is left of it (SPEC 10.4).
  await b.waitFor("!document.querySelector('.overlay.planner').hidden", 10000);
  await shot('replan');
  await b.evaluate("[...document.querySelectorAll('.planner button')].find((x) => x.textContent.startsWith('Go to')).click()");
  await b.waitFor('window.deadhead.state().flight === null', 180000);
  await sleep(400);
  await shot('docked');
  console.log(`slip: next is "${await slipNext()}"`);
  // The slip put away: a corner of it shows; it comes out again at the captain's desk.
  await b.evaluate("document.querySelector('.shipper-slip .slip-away').click()");
  await b.waitFor("window.deadhead.state().first.slip.away", 10000);
  await sleep(200);
  await shot('slip-pocket');
  await at(0, 9, 6);
  await shot('desk-menu-slip');
  await menu('Take out the shipper');
  await b.waitFor("!window.deadhead.state().first.slip.away", 30000);
  await sleep(300);
  // 7: ashore through the airlock, ringed; the cargo is signed for at the dock office.
  await shot('slip-out-again');
  await at(lock.deck, lock.x, lock.y);
  await shot('slip-lock-menu');
  await menu('Go ashore');
  await b.waitFor("!document.querySelector('.overlay.port-panel').hidden", 30000);
  await b.waitFor("window.deadhead.state().first.handed", 10000);
  await tab(0);
  await sleep(300);
  await shot('slip-handed');
  // 8: the job board (its tab marked), 9: the hiring hall (marked next), a hand signed on.
  await tab(2);
  await b.waitFor("window.deadhead.state().first.slip.done[7]", 10000);
  await sleep(300);
  await shot('slip-board');
  await tab(4);
  await sleep(200);
  await shot('slip-hall');
  await b.evaluate("[...document.querySelectorAll('.port-panel .book-foot button')].find((x) => x.textContent.startsWith('Sign for a wage') && !x.disabled)?.click()");
  await b.waitFor("window.deadhead.state().first.slip.done.every((d) => d)", 10000);
  await b.evaluate("document.querySelector('.port-panel button.close').click()");
  await sleep(1200);
  await shot('slip-done');
  console.log(`slip: ${await state('s.first.slip.done.filter((d) => d).length')} of 9 ticked; handed ${await state('s.first.handed')}; crew ${await state("s.people.filter((p) => p.role === 'crew').length")}`);
  // Docking autosaved: a reload resumes the run where it was.
  await b.goto(base);
  await b.waitFor('window.deadhead');
  await shot('resumed');
  // An event (SPEC 14.1), called up for the picture, and a choice.
  await b.evaluate("window.deadhead.fireEvent('harbourFee')");
  await b.waitFor("!document.querySelector('.event-overlay').hidden", 10000);
  await shot('event');
  await b.evaluate("document.querySelectorAll('.event-slip .event-choice')[1].click()");
  await sleep(300);
  await shot('event-chosen');
  // Customs on arrival (SPEC 13.4's stand-in, 13.6): the tour's shortcut puts a load of something banned here
  // in the hold and calls a check that comes; the paper, then the sheet in the dock office, and the fine paid.
  const arrested = await b.evaluate('window.deadhead.customs(6)');
  if (arrested) {
    await b.waitFor("!document.querySelector('.notice-overlay').hidden", 10000);
    await shot('customs-notice');
    await b.evaluate("document.querySelector('.customs-notice button.sign').click()");
    await b.evaluate('window.deadhead.state().money += 5000');
    // The Ashore button walks her to the airlock, or opens the papers if she is there.
    await button('port');
    await b.waitFor("!document.querySelector('.overlay.port-panel').hidden", 30000);
    await tab(0);
    await b.evaluate("document.querySelector('.port-panel .sheet-slip')?.scrollIntoView()");
    await shot('port-sheet');
    await b.evaluate("[...document.querySelectorAll('.port-panel .sheet-slip button')].find((x) => !x.disabled)?.click()");
    await sleep(400);
    await shot('port-sheet-paid');
    console.log(`customs: held ${await state('s.law.held')}, fines paid ${await state('s.tally.spent.fines')}`);
  } else console.log('no government authority with a ban at this port: no customs picture');
  // Crew (SPEC 12): the hiring hall's service books, two hands signed on, the articles and a book, a talk, a crew
  // event, the pay packets on the mess table, and the watch bill with crew rows; then a trip with them aboard.
  if (await b.evaluate("document.querySelector('.overlay.port-panel').hidden")) {
    // The Ashore button walks her to the airlock, or opens the papers if she is there.
    await button('port');
    await b.waitFor("!document.querySelector('.overlay.port-panel').hidden", 30000);
  }
  await tab(4);
  await shot('hall-book');
  await b.evaluate("[...document.querySelectorAll('.port-panel .book-foot button')].find((x) => x.textContent.startsWith('Haggle'))?.click()");
  await sleep(300);
  // One hand is aboard from the slip's last step; a second signs on.
  await b.evaluate("[...document.querySelectorAll('.port-panel .book-foot button')].find((x) => x.textContent.startsWith('Sign for a wage') && !x.disabled)?.click()");
  await sleep(400);
  if (await state('s.hall.length') > 0) await shot('hall-book-next');
  console.log(`crew: ${await state("s.people.filter((p) => p.role === 'crew').length")} signed on`);
  await b.evaluate("document.querySelector('.port-panel button.close').click()");
  await sleep(1500);
  await shot('crew-aboard');
  await button('crew');
  await shot('articles');
  await b.evaluate("[...document.querySelectorAll('.articles .article-card button')].find((x) => x.textContent === 'Their book')?.click()");
  await sleep(300);
  await shot('articles-book');
  await b.evaluate("[...document.querySelectorAll('.articles .article-card button')].find((x) => x.textContent.startsWith('Talk'))?.click()");
  await b.waitFor("window.deadhead.state().event?.id === 'talk'", 60000);
  await b.waitFor("!document.querySelector('.event-overlay').hidden", 10000);
  await shot('talk');
  await b.evaluate("document.querySelectorAll('.event-slip .event-choice')[0].click()");
  await sleep(300);
  // A crew event: the two at odds (the tour's shortcut sets the bond), and the argument called up.
  await b.evaluate("(() => { const s = window.deadhead.state(); if (s.bonds[0]) s.bonds[0].n = -60; })()");
  await b.evaluate("window.deadhead.fireEvent('argument')");
  await b.waitFor("!document.querySelector('.event-overlay').hidden", 10000);
  await shot('crew-event');
  await b.evaluate("document.querySelectorAll('.event-slip .event-choice')[0].click()");
  await sleep(300);
  // The pay packets: wages due (the tour's shortcut stands in for the 1st), made up at the mess table.
  await b.evaluate("(() => { const s = window.deadhead.state(); for (const p of s.people) if (p.crew) p.crew.owed = p.crew.wage; })()");
  const table = await b.evaluate("window.deadhead.spot('table')");
  await at(table.deck, table.x + 2, table.y);
  await menu('Make up the pay packets');
  await b.waitFor("!document.querySelector('.overlay.packets').hidden", 30000);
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
  await at(0, 11, 3);
  await menu('Cast off');
  await b.waitFor('window.deadhead.state().flight !== null', 60000);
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
  for (let i = 0; i < 600 && (await state('s.flight !== null')); i++) {
    await b.evaluate(`(() => {
      const s = window.deadhead.state();
      if (s.event) document.querySelectorAll('.event-slip .event-choice:not(:disabled)')[0]?.click();
      else if (!document.querySelector('.overlay.planner').hidden) [...document.querySelectorAll('.planner button')].find((x) => x.textContent.startsWith('Go to'))?.click();
      else if (s.clock.paused) document.querySelector('.top button.pause').click();
      else if (s.clock.pace === 'action' && s.alerts.length === 0 && s.flight) document.querySelector('.top button.pace').click();
    })()`);
    await sleep(400);
  }
  await shot('crew-docked');
  console.log(`crew docked at ${await state('s.ship.docked')}; ${await state("s.people.length")} aboard; said ${await state('s.said.length')}`);
  // The win (SPEC 4.4, 4.6): the tour's shortcut leaves a small sum owing, and it is paid at the desk.
  await b.evaluate('(() => { const s = window.deadhead.state(); s.debt.principal = 500; s.debt.due = 500; s.money += 1000; })()');
  if (await b.evaluate("document.querySelector('.overlay.port-panel').hidden")) {
    // The Ashore button walks her to the airlock, or opens the papers if she is there.
    await button('port');
  }
  await b.waitFor("!document.querySelector('.overlay.port-panel').hidden", 30000);
  await tab(3);
  await shot('port-lender-docked');
  const paid = await b.evaluate("(() => { const x = [...document.querySelectorAll('.port-panel button')].find((x) => x.textContent.startsWith('Pay it all') && !x.disabled); x?.click(); return !!x; })()");
  if (!paid) {
    // No desk or wire office at this port: the shortcut closes the file itself, for the picture.
    console.log('no desk or wire office here: the ending is written in');
    await b.evaluate("document.querySelector('.port-panel button.close').click()");
    await b.evaluate('(() => { const s = window.deadhead.state(); s.debt.paid += s.debt.principal; s.debt.principal = 0; s.debt.due = 0; s.ending = { kind: "free", t: s.time, flyOn: false }; })()');
  }
  await b.waitFor("document.querySelector('.overlay.ending')", 10000);
  await shot('paid-in-full');
  const where = await state('s.ship.docked');
  console.log(`docked at ${where}; ${await state('s.log.length')} log lines; save: ${(await b.evaluate("localStorage.getItem('deadhead/run')?.length ?? 0"))} chars`);
  // The ship builder (SPEC 8.12), dev server only: each ship, with its checks.
  for (const ship of SHIPS) {
    await b.goto(`${base}builder.html?ship=${ship}`);
    await b.waitFor(`window.builder && window.builder.data().id === ${JSON.stringify(ship)}`, 30000);
    await shot(`builder-${ship}`);
    console.log(`builder ${ship}: ${await b.evaluate('window.builder.problems().length')} problems`);
  }
  await b.evaluate("[...document.querySelectorAll('.tools-row button')].find((x) => x.dataset.tool === 'fixtures').click()");
  await shot('builder-fixtures');
} finally {
  await b.close();
  await server.close();
}
if (b.errors.length > 0) {
  console.error('page errors:\n' + b.errors.join('\n'));
  process.exit(1);
}
