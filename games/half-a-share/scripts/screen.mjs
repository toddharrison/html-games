// Pictures of M0's screen (SPEC 12.7) in headless Chromium through `openBrowser`: one of each state the screen has to
// show, the whole window at 1280 × 800 with a close-up of the bearer's strip and of the party's (and of the clock where
// it is the subject); the faces lit from each side, by a pale, dim, and in the dark, with the party's strip close up
// enough to count the pixels; and the whole screen at 800 × 600 and 1920 × 1080. Each state is played to by one of
// the scripted hirelings (src/tools/bot.ts `choose`, imported into the page from the dev server) a turn at a time, as
// keys would, to the first turn it happens, on seed 42 where a run reaches it and otherwise the nearest seed where one
// did (in the order 42, 43, 41, 44, 40, ...; found by a search of the four policies, said beside each); what is done by
// hand after that is said in its `how`. Writes renders/screen/ (or the folder given), with list.txt: each picture's
// seed, turn, how it was reached, and its agreement check. Exits non-zero on a page error (a throw, a logged error, or
// a file that isn't there; a line at the end names the picture it came in, and a throw in a picture's own page code
// fails that picture, not the run), a state not reached, or where the drawing and the sim's light disagree.
//
//   npm run screen -w half-a-share [-- <folder>]

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
const out = resolve(process.argv[2] ?? resolve(root, 'renders/screen'));
mkdirSync(out, { recursive: true });

// `mpa`: a file that isn't there is a 404, not the page served in its place.
const server = await createServer({ root, logLevel: 'error', appType: 'mpa', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls.local[0];
// SwiftShader gives the headless shell WebGL2 without a GPU.
const b = await openBrowser({ width: 1280, height: 800, name: 'half-a-share-screen', missingFiles: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;
const list = [];
/** The page errors, each with the picture it came in. */
const faults = [];

/**
 * The page's helpers: the sim's modules and the bot; `play(policy, done)` plays a scripted hireling a turn at a time
 * until `done()` (page code, `s` the state, `f` this turn's field), the end, or 1500 turns; `act(cmd)` gives a command
 * as a player does once the hireling is free and plays its turns out (throwing if refused); `walk(x, y)` walks there
 * (given again when an order or a blow stops it); `item(kind)` the hireling's thing of a kind; `torch()` the lit torch
 * in hand; `seenIn(body)` the hireling sees that body's tile.
 */
const HELPERS = `(async () => {
  const [bot, commands, light, body, hireling, party, fight, hands] = await Promise.all(
    ['/src/tools/bot.ts', '/src/sim/commands.ts', '/src/sim/light.ts', '/src/sim/body.ts', '/src/sim/hireling.ts', '/src/sim/party.ts', '/src/sim/fight.ts', '/src/ui/hands.ts'].map((u) => import(u)));
  const h = window.halfShare; const s = h.state(); const l = s.level; const me = () => s.bodies[s.hireling.body];
  const f = () => light.fieldOf(s);
  const free = () => { if (me().rest > 0 && !me().order) h.advance(60, true); };
  window.sh = {
    s, l, me, m: { bot, commands, light, body, hireling, party, fight, hands },
    play(policy, done, most = 1500) {
      const away = bot.awayFrom(s);
      for (let n = 0; n < most && !done(); n++) {
        if (s.end) return 'ended ' + s.end.kind + ' on turn ' + s.turn + ' without it';
        const cmd = bot.choose(s, policy, away);
        if (cmd && commands.refusal(s, cmd) === null) h.send(cmd);
        if (!s.end) h.advance(1);
      }
      return done() ? null : 'not reached by turn ' + s.turn;
    },
    act(cmd) {
      free();
      if (!h.send(cmd)) throw new Error('refused: ' + JSON.stringify(cmd) + ': ' + commands.refusal(s, cmd));
      h.advance(60, true);
    },
    walk(x, y) {
      for (let k = 0; k < 20 && (me().x !== x || me().y !== y); k++) {
        free();
        if (!h.send({ c: 'goto', x, y })) break;
        h.advance(400, true);
      }
    },
    item: (kind) => s.items.find((it) => it.kind === kind && it.at.on !== 'floor' && it.at.body === me().id),
    torch: () => s.items.find((it) => it.lit && it.kind === 'torch' && it.at.on === 'hand' && it.at.body === me().id),
    lifeOf: (it) => hands.lifeOf(it).words,
    seenIn: (id) => { const o = s.bodies[id]; return light.seen(f(), light.sightOf(s, s.hireling.body), o.y * l.w + o.x); },
    tones: () => party.partyNow(s, f()).filter((x) => !x.up).map((x) => x.tone),
    seeing: () => party.partyNow(s, f()),
    walkable: (x, y) => x >= 0 && y >= 0 && x < l.w && y < l.h && [1, 2, 4, 9].includes(l.kind[y * l.w + x]) && !(l.detail[y * l.w + x] & 4) &&
      !s.bodies.some((o) => !o.dead && o.x === x && o.y === y),
  };
  return true;
})()`;

/**
 * Set the torch down on the floor at Aldith's left (or right) as she stands for her Wait at the breakthrough, and stand
 * in front of her with nothing lit in hand: the light on her face comes from that side. Page code (all by hand: walks
 * and G, as a player gives them).
 */
const sideLit = (side) => `(() => {
  const a = sh.s.bodies[sh.s.party.order.by];
  for (const [fx, fy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    // Facing (fx, fy) with y down, her left is (fy, -fx).
    const k = ${side === 'left' ? 1 : -1};
    const d = { x: a.x + k * fy, y: a.y - k * fx };
    const front = [2, 1].map((n) => ({ x: a.x + n * fx, y: a.y + n * fy })).find((p) => sh.walkable(p.x, p.y));
    if (!sh.walkable(d.x, d.y) || !front) continue;
    sh.walk(d.x, d.y);
    const t = sh.torch();
    sh.act({ c: 'drop', hand: t.at.hand });
    sh.walk(front.x, front.y);
    return 'her ' + '${side}' + ' at ' + d.x + ',' + d.y + ', the hireling at ' + front.x + ',' + front.y;
  }
  return 'no room';
})()`;

/** F, then the turns until an order stands over its speaker in sight (Aldith's Wait at the breakthrough). */
const ORDER_SEEN = `window.halfShare.send({ c: 'followParty' }); for (let n = 0; n < 400 && !(sh.s.party.order && window.halfShare.placeOf(sh.s.party.order.by)); n++) window.halfShare.advance(1);`;
/** F a while on seed 42, into the gallery, then stopped (Escape). */
const GALLERY = `window.halfShare.send({ c: 'followParty' }); window.halfShare.advance(12); window.halfShare.send({ c: 'stop' });`;
/** By hand on seed 42: as `GALLERY`, then the lantern drawn and lit from the torch, the torch put out and stowed. */
const LANTERN = `${GALLERY} const torch = sh.torch(); const lan = sh.item('lantern');
  sh.act({ c: 'draw', item: lan.id }); sh.act({ c: 'lightFrom', item: lan.id, from: torch.id });
  sh.act({ c: 'putOut', item: torch.id }); sh.act({ c: 'stow', hand: torch.at.hand });`;

/**
 * Each picture: a name; the seed; how it is reached (the words for list.txt); the page code that reaches it (returns a
 * string to say, or nothing; a string starting 'not' or 'ended' or 'no' is a failure); the close-ups beyond the
 * bearer's and the party's ('clock'); and the party's close-up's scale (3, or 4 for the faces' light).
 */
const CASES = [
  ['start', '42', 'the first frame', ''],
  ['torch-whole', '42', 'the obliging hireling to turn 12 (F, the gallery)', `return sh.play('obliging', () => sh.s.turn >= 12);`],
  ['torch-half', '42', 'the obliging hireling to its torch at half', `return sh.play('obliging', () => sh.torch() && sh.lifeOf(sh.torch()) === 'hands.life.half');`],
  ['torch-low', '42', 'the obliging hireling to its torch getting low', `return sh.play('obliging', () => sh.torch() && sh.lifeOf(sh.torch()) === 'hands.life.low');`],
  ['torch-guttering', '42', 'the obliging hireling to its torch guttering', `return sh.play('obliging', () => sh.torch() && sh.lifeOf(sh.torch()) === 'hands.life.guttering');`],
  // A stub: the guttering torch put out by hand (O), near its end.
  ['torch-stub', '42', 'the obliging hireling to its torch guttering, then put out by hand (O)', `const r = sh.play('obliging', () => sh.torch() && sh.lifeOf(sh.torch()) === 'hands.life.guttering');
    if (r) return r; window.halfShare.send({ c: 'putOut', item: sh.torch().id });`],
  ['held-high', '42', 'F to turn 12, stopped (Escape), then R by hand', `${GALLERY} sh.act({ c: 'raise', item: sh.torch().id });`],
  ['held-low', '42', 'F to turn 12, stopped (Escape), then V by hand', `${GALLERY} sh.act({ c: 'lower', item: sh.torch().id });`],
  ['two-flames', '42', 'the obliging hireling to two flames in hand', `return sh.play('obliging', () => sh.s.items.filter((it) => it.lit && it.at.on === 'hand' && it.at.body === 0).length === 2);`],
  ['lantern-open', '42', 'by hand: F to turn 12, stopped (Escape), the lantern lit from the torch, the torch put out and stowed', LANTERN],
  ['lantern-slit', '42', 'as lantern-open, then H to a slit', `${LANTERN} sh.act({ c: 'hood', item: lan.id, hood: 'slit' });`],
  ['lantern-shut', '42', 'as lantern-open, then H shut', `${LANTERN} sh.act({ c: 'hood', item: lan.id, hood: 'dark' });`],
  ['lantern-wick-down', '42', 'as lantern-open, then T down', `${LANTERN} sh.act({ c: 'wick', item: lan.id, wick: 'down' });`],
  ['lantern-hook', '42', 'as lantern-open, then K onto the hook', `${LANTERN} sh.act({ c: 'hang', item: lan.id });`],
  // Set by hand: its oil let down to two turns' worth (BURN 100 a turn) rather than burnt for 600 turns, then two turns.
  ['lantern-empty', '42', 'as lantern-open, then its oil set by hand to two turns left and two turns waited: out of oil', `${LANTERN} lan.life = 200; window.halfShare.advance(3);`],
  ['candle', '42', 'by hand: F to turn 12, stopped (Escape), the candle drawn and lit from the torch', `${GALLERY} const c = sh.item('candle'); sh.act({ c: 'draw', item: c.id }); sh.act({ c: 'lightFrom', item: c.id, from: sh.torch().id });`],
  // A wound to the arm drops the torch: never on seed 42 with any of the four; seed 76 (the slack hireling) is the nearest.
  ['dropped', '76', 'the slack hireling to a wound dropping its lit torch', `return sh.play('slack', () => sh.s.events.some((e) => e.kind === 'dropped' && e.body === 0 && sh.s.items[e.item].lit));`],
  ['bleeding', '42', 'the slack hireling to a wound of its own bleeding', `return sh.play('slack', () => !sh.me().down && sh.m.body.bleeding(sh.me()) > 0);`],
  // A wound of the hireling's own that I would bind (a wound or worse, open): not on 42 with any of the four; seed 45
  // (the stubborn hireling) is the nearest. No scripted hireling binds its own, so I is pressed by hand there.
  ['bound', '45', 'the stubborn hireling to a wound of its own that I would bind, then I by hand and its turns played out', `const r = sh.play('stubborn', () => !sh.me().down && sh.m.commands.refusal(sh.s, { c: 'bind' }) === null && sh.m.fight.bindTarget(sh.s, sh.me())?.id === 0);
    if (r) return r; window.halfShare.send({ c: 'bind' }); window.halfShare.advance(30, true); if (!sh.me().wounds.some((w) => w.bound)) return 'not bound';`],
  // Heavy and winded together: not on 42 with any of the four; seed 43 (the obliging hireling) is the nearest.
  ['heavy-winded', '43', 'the obliging hireling to heavy and winded', `return sh.play('obliging', () => !sh.me().down && sh.me().winded && sh.m.body.heavy(sh.s, sh.me(), sh.m.hireling.skillOf(sh.s, 0, 'packing')));`],
  ['shaking', '42', 'the deserter to shaking (fear shown 2 or more)', `return sh.play('deserter', () => !sh.me().down && sh.m.body.fearShown(sh.me()) >= 2);`],
  // The hireling down: not on 42 with any of the four; seed 51 (the deserter, by a tapper) is the nearest.
  ['down', '51', 'the deserter to down', `return sh.play('deserter', () => sh.me().down && !sh.me().dead);`],
  // Dead, the run is over: the ending screen, with nothing of the strips (requirements item 9).
  ['dead', '51', 'the deserter to its death: the ending screen', `sh.play('deserter', () => sh.s.end?.kind === 'dead'); if (sh.s.end?.kind !== 'dead') return 'not dead';`],
  // The three tones at once: not on 42 with any of the four; seed 52 (the stubborn hireling) is the nearest.
  ['party-tones', '52', 'the stubborn hireling to the three thinking three ways', `return sh.play('stubborn', () => new Set(sh.tones()).size === 3);`],
  ['party-dark', '42', 'the slack hireling to one of the party who can\'t see', `return sh.play('slack', () => sh.seeing().some((x) => !x.up && !x.dead && x.seeing === 'none'));`, [], 4],
  ['party-poorly', '42', 'the obliging hireling to one of them seeing poorly, in sight', `return sh.play('obliging', () => sh.seeing().some((x) => !x.up && x.seeing === 'poorly' && sh.seenIn(x.body)));`],
  ['party-hurt', '42', 'the stubborn hireling to one of them hurt, on their feet, in sight', `return sh.play('stubborn', () => sh.s.party.members.some((x) => { const o = sh.s.bodies[x.body]; return !x.up && !o.down && o.wounds.length > 0 && sh.seenIn(x.body); }));`],
  ['party-down', '42', 'the stubborn hireling to one of them down, in sight', `return sh.play('stubborn', () => sh.s.party.members.some((x) => { const o = sh.s.bodies[x.body]; return !x.up && o.down && !o.dead && sh.seenIn(x.body); }));`],
  // One of the party dead: not on 42 with any of the four; seed 37 (the deserter) is the nearest.
  ['party-dead', '37', 'the deserter to one of them dead', `return sh.play('deserter', () => sh.s.party.members.some((x) => sh.s.bodies[x.body].dead));`],
  ['party-up', '42', 'the deserter to the three gone up, the hireling still below', `return sh.play('deserter', () => sh.s.party.members.every((x) => x.up));`],
  ['order-seen', '42', 'F, then turns to an order standing over its speaker in sight (Aldith\'s Wait)', ORDER_SEEN],
  ['order-dark', '42', 'F into the gallery, the torch put out by hand (O), then turns to Light! from the dark',
    `window.halfShare.send({ c: 'followParty' }); window.halfShare.advance(20); window.halfShare.advance(10, true); window.halfShare.send({ c: 'putOut', item: sh.torch().id }); window.halfShare.advance(5, true);
     for (let n = 0; n < 200 && !(sh.s.party.order && !window.halfShare.placeOf(sh.s.party.order.by)); n++) window.halfShare.advance(1);`],
  // Live, not held: real keys F, Tab, and 2, then a second and a half of running.
  ['running-2x', '42', 'real keys: F, Tab, 2, then 1.5 s of running', 'KEYS F Tab 2', ['clock']],
  ['held', '42', 'real keys: F, Tab, then Space (hold)', 'KEYS F Tab Space', ['clock']],
  ['settings', '42', 'the settings button clicked', `document.querySelector('.top .clock > button.answer').click();`, ['clock']],
  // The faces' light, close up.
  ['face-lit-left', '42', 'Aldith\'s Wait (as order-seen), then by hand: the torch set down (G) at her left, the hireling in front of her', `${ORDER_SEEN} return ${sideLit('left')};`, [], 4],
  ['face-lit-right', '42', 'as face-lit-left, the torch at her right', `${ORDER_SEEN} return ${sideLit('right')};`, [], 4],
  ['face-pale', '42', 'the obliging hireling to a pale standing, one of them in sight', `return sh.play('obliging', () => !!sh.s.cast.pale && sh.s.turn < sh.s.cast.pale.until && sh.s.party.members.some((x) => !x.up && sh.seenIn(x.body)));`, [], 4],
  ['face-dim', '42', 'the slack hireling to one of them in sight on a tile under twice the light to be seen', `return sh.play('slack', () => sh.s.party.members.some((x) => { const o = sh.s.bodies[x.body]; const f = sh.m.light.fieldOf(sh.s); return !x.up && sh.seenIn(x.body) && f.total[o.y * sh.l.w + o.x] < 40; }));`, [], 4],
];

/** The whole screen at the other two sizes. */
const SIZES = [[800, 600], [1920, 1080]];

const check = async () => {
  const r = await b.evaluate('window.halfShare.check()');
  if (r.mismatches.length) failed = true;
  return `${r.checked - r.mismatches.length}/${r.checked} tiles agree${r.mismatches.length ? ` (first: ${JSON.stringify(r.mismatches.slice(0, 5))})` : ''}`;
};

/** A close-up of an element's box, a little round it, at this scale. */
async function closeUp(sel, scale, file) {
  const r = await b.evaluate(`(() => { const e = document.querySelector('${sel}'); if (!e || e.offsetParent === null && !e.closest('.top')) return null;
    const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  if (!r || r.w === 0) return null;
  const pad = 6;
  const x = Math.max(0, r.x - pad);
  const y = Math.max(0, r.y - pad);
  const { data } = await b.send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: r.w + 2 * pad, height: r.h + 2 * pad, scale } });
  writeFileSync(resolve(out, file), Buffer.from(data, 'base64'));
  return file;
}

async function take(name, seed, how, setUp, extra = [], partyScale = 3, size = [1280, 800]) {
  const stem = `${name}${size[0] === 1280 ? '' : `-${size[0]}x${size[1]}`}`;
  const seen = b.errors.length;
  try {
    await picture(stem, seed, how, setUp, extra, partyScale, size);
  } catch (e) {
    faults.push(`${stem}: its page code threw: ${String(e.message ?? e).split('\n')[0]}`);
    list.push(`${stem}: not taken, its page code threw`);
    console.log(list[list.length - 1]);
  }
  for (const e of b.errors.slice(seen)) faults.push(`${stem}: the page had an error: ${String(e).split('\n')[0]}`);
}

async function picture(stem, seed, how, setUp, extra, partyScale, size) {
  await b.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
  await b.goto(`${url}?seed=${seed}`);
  await b.waitFor('window.halfShare && true');
  await b.evaluate(HELPERS);
  let said = '';
  if (setUp.startsWith('KEYS ')) {
    for (const k of setUp.slice(5).split(' ')) {
      await b.key(k === 'Tab' || k === 'Space' ? k : k.length === 1 && /\d/.test(k) ? `Digit${k}` : `Key${k}`);
      await sleep(250);
    }
    await sleep(1500);
  } else {
    said = (await b.evaluate(`(() => { ${setUp}; })()`)) ?? '';
    await b.evaluate('window.halfShare.still(true)');
  }
  if (/^(not|ended|no )/.test(said)) failed = true;
  await sleep(120);
  const files = [];
  const whole = `${stem}.png`;
  writeFileSync(resolve(out, whole), await b.screenshot());
  files.push(whole);
  const agree = await check();
  const turn = await b.evaluate('window.halfShare.state().turn');
  for (const [sel, part, scale] of [['.bearer', 'bearer', 2], ['.party', 'party', partyScale], ...(extra.includes('clock') ? [['.top .clock', 'clock', 2]] : [])]) {
    const f = await closeUp(sel, scale, `${stem}-${part}.png`);
    if (f) files.push(f);
  }
  const line = `${whole.replace('.png', '')}: seed ${seed}, turn ${turn}, ${how}${said ? ` (${said})` : ''}; ${agree}; ${files.join(', ')}`;
  list.push(line);
  console.log(line);
}

try {
  for (const [name, seed, how, setUp, extra, scale] of CASES) await take(name, seed, how, setUp, extra, scale);
  for (const size of SIZES) {
    await take('start', '42', 'the first frame', '', [], 3, size);
    await take('order-seen', '42', CASES.find((c) => c[0] === 'order-seen')[2], ORDER_SEEN, [], 3, size);
  }
} finally {
  await b.close();
  await server.close();
}
writeFileSync(resolve(out, 'list.txt'), list.join('\n') + '\n');
console.log(`pictures in ${out}`);
if (faults.length) {
  failed = true;
  console.log(`\n${faults.join('\n')}`);
}
process.exit(failed ? 1 : 0);
