// A whole expedition played in a real page through `openBrowser`, from the start to an ending, the way a player plays
// it (SPEC 12.7: every key has a button, so a run can be played with a pointer alone), and a check of the screen's
// layout at three window sizes.
//
//   npm run play -w half-a-share -- --by pointer [--seed 42]   mouse events on the view and on buttons, nothing else
//   npm run play -w half-a-share -- --by keys [--seed 42]      key events, nothing else
//   npm run play -w half-a-share -- --layout [folder]          the layout at 800 × 600, 1280 × 800, 1920 × 1080
//
// The runs: the obliging scripted hireling (src/tools/bot.ts `choose`, imported into the page from the dev server)
// decides each move from the state, as tour.mjs plays it; here each move is made as a player makes it, never by
// `window.halfShare.send`. With no light left to get going (or past turn 1200) it walks back to the mouth and goes
// up. By pointer: a button for every key (the one with the key's command, `data-key`), the way up
// at the mouth by its button pressed twice (the first press tells, the second goes up), and a walk, a follow, a step,
// or a crawl by a click on the view: on the tile itself, or, off the screen or under a strip, the furthest tile of the
// way there that is in the clear. Running at 2× by the clock's buttons, and Tab's again whenever it drops to turns. By
// keys: the same, with the keys (a walk a step at a time by the arrows, WASD's diagonals Q E Z C). Either fails on a
// page error, or on no ending within the time; it prints the ending, the turn, and what was clicked or pressed.
//
// The layout (`--layout`): at each size, the screen at the start, with an order standing over a speaker in sight, with
// one from the dark, with settings open, and with the longest list of wounds under the figure (seed 109): the boxes of
// the strips (the log, the bearer, the party), the clock and the notice, settings, and every caption, button, and
// picture in them; none may overlap another or the window's edge, and the hireling's drawn place and the order's words
// must be clear of every strip. A picture of each into renders/play/ (or the folder given).

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const by = opt('--by', null);
const layout = args.includes('--layout');
const seed = opt('--seed', '42');
if (!layout && by !== 'pointer' && by !== 'keys') {
  console.log('usage: play.mjs --by pointer|keys [--seed 42] | --layout [folder]');
  process.exit(2);
}

// `mpa`: a file that isn't there is a 404, not the page served in its place.
const server = await createServer({ root, logLevel: 'error', appType: 'mpa', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls.local[0];
const b = await openBrowser({ width: 1280, height: 800, name: 'half-a-share-play', missingFiles: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;

/** The page's helpers: the bot and the sim's pieces it needs, imported from the dev server. */
const HELPERS = `(async () => {
  const [bot, commands, walk] = await Promise.all(['/src/tools/bot.ts', '/src/sim/commands.ts', '/src/sim/walk.ts'].map((u) => import(u)));
  const h = window.halfShare; const s = h.state(); const l = s.level;
  const away = bot.awayFrom(s);
  /** A shown button by its key, as a point to click; null if it isn't shown. */
  const at = (code) => {
    const e = document.querySelector('button.answer[data-key="' + code + '"]');
    if (!e || e.offsetParent === null) return null;
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, what: e.textContent };
  };
  /** A tile's middle on the page, if it is on the view and nothing lies over it there. */
  const clear = (x, y) => {
    const p = h.pointAt(x, y);
    const e = document.elementFromPoint(p.x, p.y);
    return e && e.matches('canvas.view') ? p : null;
  };
  /** Where to click to walk toward a tile: the tile, or the furthest of the way there that is in the clear. */
  const toward = (x, y) => {
    const me = s.bodies[s.hireling.body];
    const way = walk.wayTo(s, me.x, me.y, y * l.w + x) ?? [];
    const tiles = way.map((i) => [i % l.w, Math.floor(i / l.w)]).reverse();
    for (const [tx, ty] of tiles) { const p = clear(tx, ty); if (p) return { ...p, what: 'tile ' + tx + ',' + ty }; }
    const p = clear(x, y);
    return p ? { ...p, what: 'tile ' + x + ',' + y } : null;
  };
  /** Each command the bot gives, as the key whose button (or press) gives the same. */
  const KEY = { followParty: 'KeyF', light: 'KeyL', lightFrom: 'KeyL', raise: 'KeyR', lower: 'KeyV', hood: 'KeyH', wick: 'KeyT',
    putOut: 'KeyO', take: 'KeyG', drop: 'KeyG', fill: 'KeyP', hang: 'KeyK', unhang: 'KeyK', swap: 'KeyX', stab: 'KeyJ', bind: 'KeyI' };
  const ARROW = { '0,-1': 'ArrowUp', '0,1': 'ArrowDown', '-1,0': 'ArrowLeft', '1,0': 'ArrowRight', '-1,-1': 'KeyQ', '1,-1': 'KeyE', '-1,1': 'KeyZ', '1,1': 'KeyC' };
  /**
   * What the player does now (\`by\` pointer or keys): { click: point } or { key: code }, or { end }, or nothing. The
   * clock is read from its buttons: Tab's says what it switches to.
   */
  window.plan = (by) => {
    if (s.end) return { end: s.end.kind, turn: s.turn };
    const tab = at('Tab');
    if (tab && tab.what.includes('running')) return by === 'pointer' ? { click: tab } : { key: 'Tab' };
    const two = at('Digit2');
    if (two && !document.querySelector('button.answer.on[data-key="Digit2"]')) return by === 'pointer' ? { click: two } : { key: 'Digit2' };
    if (!commands.canAct(s) && !commands.canStir(s)) return null;
    const me = s.bodies[s.hireling.body];
    let cmd = bot.choose(s, 'obliging', away);
    // With no light left to get going, or after long enough, the player gives it up and goes up by the mouth.
    if ((cmd?.c === 'light' && commands.refusal(s, cmd) === 'flames.refuse.nothingToLight') || s.turn > 1200) {
      const m = l.mouth;
      cmd = me.x === m.x && me.y === m.y ? { c: 'leave' } : me.order?.o === 'goto' && me.order.x === m.x && me.order.y === m.y ? null : { c: 'goto', x: m.x, y: m.y };
    }
    if (!cmd || commands.refusal(s, cmd) !== null) return null;
    let code = cmd.c === 'draw' && ['torch', 'candle', 'lantern'].includes(s.items[cmd.item].kind) ? 'KeyL' : KEY[cmd.c];
    if (cmd.c === 'leave') code = 'ArrowLeft';
    if (code) {
      if (by === 'keys') return { key: code };
      const p = at(code);
      return p ? { click: p } : null;
    }
    let to = null;
    if (cmd.c === 'goto') to = { x: cmd.x, y: cmd.y };
    if (cmd.c === 'follow') to = { x: s.bodies[cmd.body].x, y: s.bodies[cmd.body].y };
    if (cmd.c === 'step' || cmd.c === 'crawl') to = { x: me.x + cmd.dx, y: me.y + cmd.dy };
    if (!to) return null;
    if (by === 'pointer') {
      const p = toward(to.x, to.y);
      return p ? { click: p } : null;
    }
    // By keys, a step at a time along the way there.
    const next = (walk.wayTo(s, me.x, me.y, to.y * l.w + to.x) ?? [])[0];
    if (next === undefined) return null;
    return { key: ARROW[(next % l.w - me.x) + ',' + (Math.floor(next / l.w) - me.y)] };
  };
  /** Where things stand, for the progress line. */
  window.where = () => {
    const me = s.bodies[s.hireling.body];
    const cmd = bot.choose(s, 'obliging', away);
    return 'at ' + me.x + ',' + me.y + ', the party ' + s.party.stage + (s.party.order ? ', ' + s.party.order.kind + ' standing' : '') +
      (me.order ? ', ' + me.order.o + ' under way' : '') + (cmd ? ', the bot would ' + JSON.stringify(cmd) + (commands.refusal(s, cmd) ? ' (' + commands.refusal(s, cmd) + ')' : '') : '');
  };
  return true;
})()`;

/** A real click: the mouse moved there, pressed, and let go. */
async function click(x, y) {
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

/** Play one run to its end, by pointer or keys alone. */
async function play() {
  await b.goto(`${url}?seed=${seed}`);
  await b.waitFor('window.halfShare && true');
  await b.evaluate(HELPERS);
  const used = {};
  const t0 = Date.now();
  let end = null;
  let said = t0;
  while (Date.now() - t0 < 8 * 60 * 1000) {
    const p = await b.evaluate(`window.plan(${JSON.stringify(by)})`);
    if (Date.now() - said > 20000) {
      said = Date.now();
      console.log(`  ${Math.round((said - t0) / 1000)} s: ${await b.evaluate(`document.querySelector('.clock .turn').textContent + ', ' + window.where()`)}`);
    }
    if (p?.end) {
      end = p;
      break;
    }
    if (p?.click) {
      await click(p.click.x, p.click.y);
      const what = p.click.what.startsWith('tile') ? 'a tile of the view' : p.click.what;
      used[what] = (used[what] ?? 0) + 1;
    } else if (p?.key) {
      await b.key(p.key);
      used[p.key] = (used[p.key] ?? 0) + 1;
    }
    await sleep(p ? 200 : 100);
  }
  const total = Object.values(used).reduce((a, n) => a + n, 0);
  if (!end) {
    failed = true;
    console.log(`seed ${seed} by ${by}: no ending after ${Math.round((Date.now() - t0) / 1000)} s`);
  } else console.log(`seed ${seed} by ${by}: ended ${end.end} on turn ${end.turn}, in ${Math.round((Date.now() - t0) / 1000)} s`);
  console.log(`${by === 'pointer' ? 'clicks' : 'keys'} (${total}): ${Object.entries(used).sort((a, z) => z[1] - a[1]).map(([k, n]) => `${k} ×${n}`).join(', ')}`);
}

/** The boxes on the page now, and what of them overlaps what. Page code. */
const MEASURE = `(() => {
  const W = innerWidth, H = innerHeight;
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
  const shown = (e) => e.offsetParent !== null && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0;
  const named = (sel, name) => [...document.querySelectorAll(sel)].filter(shown).map((e) => ({ name: name(e), ...box(e) }));
  const strips = [...named('.stack .log', () => 'log'), ...named('.bearer', () => 'bearer'), ...named('.party', () => 'party')];
  const tops = [...strips, ...named('.top .clock', () => 'clock'), ...named('.top .notice', () => 'notice'), ...named('.settings', () => 'settings')];
  const leaves = [
    ...named('.stack .log p', (e) => 'log line "' + e.textContent.slice(0, 24) + '"'),
    ...named('.stack .cap, .stack .name, .stack .order', (e) => 'caption "' + e.textContent.slice(0, 24) + '"'),
    ...named('#app button.answer', (e) => 'button "' + e.textContent + '"'),
    ...named('.stack canvas.picture', (e) => (e.closest('.bearer') ? 'bearer picture' : 'face')),
    ...named('.top .clock .turn, .top .notice', (e) => 'words "' + e.textContent + '"'),
  ];
  const hits = (a, z) => a.left < z.right - 0.5 && z.left < a.right - 0.5 && a.top < z.bottom - 0.5 && z.top < a.bottom - 0.5;
  const bad = [];
  for (const x of [...tops, ...leaves]) if (x.left < -0.5 || x.top < -0.5 || x.right > W + 0.5 || x.bottom > H + 0.5) bad.push(x.name + ' off the window');
  for (let i = 0; i < tops.length; i++) for (let j = i + 1; j < tops.length; j++) if (hits(tops[i], tops[j])) bad.push(tops[i].name + ' over ' + tops[j].name);
  // A leaf may lie in the box that holds it (settings' buttons in settings), never over another leaf.
  for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) if (hits(leaves[i], leaves[j])) bad.push(leaves[i].name + ' over ' + leaves[j].name);
  const h = window.halfShare; const s = h.state();
  const c = document.querySelector('canvas.view').getBoundingClientRect();
  const head = h.placeOf(s.hireling.body);
  const d = h.drawn();
  const feet = h.pointAt(d.x - 0.5, d.y - 0.5);
  const me = head ? [{ x: c.left + head.x, y: c.top + head.y }, feet] : [feet];
  for (const p of me) for (const st of strips) if (p.x > st.left && p.x < st.right && p.y > st.top && p.y < st.bottom) bad.push('the hireling under the ' + st.name);
  const order = [...document.querySelectorAll('.said .line.order')].filter(shown).map((e) => ({ name: 'the order "' + e.textContent + '"', ...box(e) }));
  const dark = [...document.querySelectorAll('.said.dark')].filter(shown).map((e) => ({ name: 'the voice from the dark', ...box(e) }));
  for (const o of [...order, ...dark]) for (const st of [...strips, ...tops.filter((t) => t.name === 'clock')]) if (hits(o, st)) bad.push(o.name + ' under the ' + st.name);
  const round = (x) => ({ name: x.name, x: Math.round(x.left), y: Math.round(x.top), w: Math.round(x.right - x.left), h: Math.round(x.bottom - x.top) });
  return { bad, boxes: tops.map(round), leaves: leaves.length, me: me.map((p) => [Math.round(p.x), Math.round(p.y)]), order: [...order, ...dark].map(round), turn: s.turn };
})()`;

/** Check the layout at three sizes, at the start, with an order standing (seen, and from the dark), with settings open, and with the longest wound list. */
async function checkLayout() {
  const out = resolve(args.find((a, i) => i > 0 && args[i - 1] === '--layout' && !a.startsWith('--')) ?? resolve(root, 'renders/play'));
  mkdirSync(out, { recursive: true });
  const CASES = [
    ['start', ''],
    // F, then the turns until an order stands over a speaker in sight.
    ['order-seen', `h.send({ c: 'followParty' }); for (let n = 0; n < 400 && !(s.party.order && h.placeOf(s.party.order.by)); n++) h.advance(1);`],
    // F into the gallery, the torch put out, then the turns until one of them calls for light from the dark.
    ['order-dark', `h.send({ c: 'followParty' }); h.advance(20); const t = s.items.find((it) => it.lit && it.at.on === 'hand' && it.at.body === 0);
      h.advance(10, true); h.send({ c: 'putOut', item: t.id }); h.advance(5, true);
      for (let n = 0; n < 200 && !(s.party.order && !h.placeOf(s.party.order.by)); n++) h.advance(1);`],
    ['settings', 'document.querySelector(".top .clock > button.answer").click();'],
    // The longest words under the figure the sim gives a hireling still in the Deep (a search of seeds 0 to 199 with
    // the four scripted hirelings): seed 109, the slack hireling on turn 436, down with thirteen wounds.
    ['wounds', `const [bot, commands] = await Promise.all(['/src/tools/bot.ts', '/src/sim/commands.ts'].map((u) => import(u)));
      const away = bot.awayFrom(s); while (s.turn < 436 && !s.end) { const c = bot.choose(s, 'slack', away); if (c && commands.refusal(s, c) === null) h.send(c); h.advance(1); }`, '109'],
  ];
  for (const [w, hh] of [[800, 600], [1280, 800], [1920, 1080]]) {
    await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: hh, deviceScaleFactor: 1, mobile: false });
    for (const [name, setup, own] of CASES) {
      await b.goto(`${url}?seed=${own ?? seed}`);
      await b.waitFor('window.halfShare && true');
      await b.evaluate(`(async () => { const h = window.halfShare; const s = h.state(); ${setup} h.still(true); })()`);
      await sleep(150);
      const m = await b.evaluate(MEASURE);
      writeFileSync(resolve(out, `${w}x${hh}-${name}.png`), await b.screenshot());
      const wanted = name.startsWith('order') ? m.order.length > 0 : true;
      if (m.bad.length || !wanted) failed = true;
      console.log(`${w}×${hh} ${name} (turn ${m.turn}): ${m.bad.length ? 'FAIL ' + m.bad.join('; ') : 'clear'}${wanted ? '' : ' (no order standing)'}`);
      console.log(`  ${m.boxes.map((x) => `${x.name} ${x.x},${x.y} ${x.w}×${x.h}`).join(' | ')}; ${m.leaves} captions, buttons, and pictures; hireling at ${m.me.map((p) => p.join(',')).join(' and ')}${m.order.length ? `; ${m.order.map((o) => `${o.name} ${o.x},${o.y} ${o.w}×${o.h}`).join(', ')}` : ''}`);
    }
  }
  console.log(`pictures in ${out}`);
}

try {
  if (layout) await checkLayout();
  else await play();
  if (b.errors.length) {
    failed = true;
    console.log('page errors:\n' + b.errors.join('\n'));
  }
} finally {
  await b.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
