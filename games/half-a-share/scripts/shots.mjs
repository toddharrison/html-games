// Screenshots of the game in headless Chromium through `openBrowser` (the start of SPEC 13.6's tour): the hireling
// walked to places worth seeing on a few seeds, by the commands a player gives; then the flames on one seed (each
// height, the lantern's hood, wick, and hook, a candle left behind, two torches, guttering, the draught, the crystal
// after the light, the rings in shallow water), each with a close-up round the hireling; then the party on the same
// seed (setting off, the file in the gallery, an order over its speaker, a voice from the dark, the halt at the
// crystal, turning for home, the three close up, the hireling hanging back), each with a close-up round what matters
// in it; then the fights (a tapper at the light's edge, moths on the torch, the draw, a spill, a pale, a fight in the
// chamber, a hireling wounded with the light on the floor, someone down and being bound), each played by one of the
// scripted hirelings (src/tools/bot.ts) to the first turn it happens, with a close-up; and the four ending screens.
// The party and the creatures are in every picture as the run has them: where one of the party's orders stops a walk,
// the walk is given again, as a player would. Writes renders/shots/ (or the folder given); exits non-zero on a page
// error or where the drawing and the sim's light disagree.
//
//   npm run shots -w half-a-share [-- <folder>]

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
const out = resolve(process.argv[2] ?? resolve(root, 'renders/shots'));
mkdirSync(out, { recursive: true });

const server = await createServer({ root, logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls.local[0];
// SwiftShader gives the headless shell WebGL2 without a GPU.
const b = await openBrowser({ width: 1280, height: 800, name: 'half-a-share-shots', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;

/**
 * Walk to a tile as a player does, page code: a click there, and again each time one of the party's orders or a blow
 * at the hireling (a moth battering the torch) stops the walk (the order is left to stand or lapse), and with a light
 * got going again (L) when the one in hand has gone out (eaten by moths), until there or the walk can go no further.
 */
const GO = `(x, y) => { const h = window.halfShare; const s = h.state(); const me = s.bodies[s.hireling.body];
  const lit = () => s.items.some((it) => it.lit && (it.at.on === 'hand' || it.at.on === 'hook') && it.at.body === me.id);
  for (let k = 0; k < 20 && (me.x !== x || me.y !== y); k++) {
    if (!lit()) {
      if (!h.send({ c: 'light' })) break;
      h.advance(60, true);
      continue;
    }
    const order = s.party.order;
    const wounds = me.wounds.length;
    if (!h.send({ c: 'goto', x, y })) break;
    h.advance(400, true);
    // Stopped short with no new order, no blow, and the light still going: no way on.
    if (s.party.order === order && me.wounds.length === wounds && lit() && (me.x !== x || me.y !== y)) break;
  } }`;

/** Walk the hireling to a tile (or as near as they can get) and settle the picture. */
const walkTo = (expr) => `(() => {
  const h = window.halfShare; const s = h.state(); const l = s.level; const p = ${expr};
  (${GO})(p.x, p.y);
  h.still(true);
  const b = s.bodies[s.hireling.body];
  return [b.x, b.y, p.x, p.y].join(' ') + ' on turn ' + s.turn;
})()`;
/** The walkable tile nearest a wanted one. */
const near = (want) => `(() => { const q = ${want}; let best = null; let bd = 1e9;
  for (let i = 0; i < l.kind.length; i++) { const x = i % l.w, y = Math.floor(i / l.w);
    if (![1, 2, 4, 9].includes(l.kind[i]) || (l.detail[i] & 4)) continue;
    const d = (x - q.x) ** 2 + (y - q.y) ** 2; if (d < bd) { bd = d; best = { x, y }; } }
  return best; })()`;

const PLACES = [
  ['mouth', '({ x: l.mouth.x + 3, y: l.mouth.y })'],
  ['gallery', near('({ x: Math.floor(l.breakthrough.x / 2), y: l.mouth.y })')],
  ['breakthrough', near('({ x: l.breakthrough.x - 1, y: l.breakthrough.y })')],
  ['pool', near('l.chamber')],
  ['crystal', 'l.crystalFront'],
];

/**
 * The page's helpers for the flame shots: `act` gives a command as a player does once the hireling is free and plays
 * its turns out (throwing if it is refused), `walk` walks to a tile, `item` finds the hireling's thing of a kind.
 */
const HELPERS = `(() => {
  const h = window.halfShare; const s = h.state(); const l = s.level; const me = () => s.bodies[s.hireling.body];
  const free = () => { if (me().rest > 0 && !me().order) h.advance(60, true); };
  window.sh = {
    s, l, me,
    act(cmd) {
      free();
      if (!h.send(cmd)) throw new Error('refused: ' + JSON.stringify(cmd));
      h.advance(60, true);
    },
    walk(x, y) { free(); (${GO})(x, y); },
    item(kind) { return s.items.find((it) => it.kind === kind && it.at.on !== 'floor' && it.at.body === me().id); },
    /** Give a command now, as a key does, and play no turn. */
    press(cmd) { if (!h.send(cmd)) throw new Error('refused: ' + JSON.stringify(cmd)); },
    /**
     * Play turns as an obliging player, whenever free, until \`done()\` or \`most\` turns: each order acted out (as the
     * obliging bot does, src/tools/bot.ts): Light!, L (or F with a light already burning); Closer, walking at the
     * speaker's side; Wait, staying put; else F.
     */
    oblige(done, most = 400) {
      for (let n = 0; n < most && !done(); n++) {
        if (me().rest === 0 && !me().order) {
          const o = s.party.order;
          const burning = s.items.some((it) => it.lit && it.at.on === 'hand' && it.at.body === me().id);
          const cmd = o?.kind === 'wait' ? null : o?.kind === 'closer' ? { c: 'follow', body: o.by } : o?.kind === 'light' && !burning ? { c: 'light' } : { c: 'followParty' };
          if (cmd) h.send(cmd);
        }
        h.advance(1);
      }
    },
    /** The middle of where these bodies are drawn (those that are), in the window's pixels; none drawn, the hireling's. */
    mid(ids) {
      const c = document.querySelector('canvas.view').getBoundingClientRect();
      const at = ids.map((id) => h.placeOf(id)).filter((p) => p);
      if (!at.length) return [c.left + c.width / 2, c.top + c.height / 2];
      return [c.left + at.reduce((a, p) => a + p.x, 0) / at.length, c.top + at.reduce((a, p) => a + p.y, 0) / at.length];
    },
    near(q) { let best = null; let bd = 1e9;
      for (let i = 0; i < l.kind.length; i++) { const x = i % l.w, y = Math.floor(i / l.w);
        if (![1, 2, 9].includes(l.kind[i]) || (l.detail[i] & 4)) continue;
        const d = (x - q.x) ** 2 + (y - q.y) ** 2; if (d < bd) { bd = d; best = { x, y }; } }
      return best; },
  };
  return true;
})()`;

/** The flame shots, each from a fresh page on this seed: a name and what to do before it is taken (page code). */
const FLAME_SEED = '42';
const FLAME_SHOTS = [
  ['torch-carried', `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y);`],
  ['torch-high', `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y); sh.act({ c: 'raise', item: sh.item('torch').id });`],
  ['torch-low', `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y); sh.act({ c: 'lower', item: sh.item('torch').id });`],
  // The lantern alone: lit from the torch, the torch put out and away.
  ...[['lantern-open', ''], ['lantern-slit', `sh.act({ c: 'hood', item: lan.id, hood: 'slit' });`], ['lantern-down', `sh.act({ c: 'wick', item: lan.id, wick: 'down' });`], ['lantern-hook', `sh.act({ c: 'hang', item: lan.id });`]].map(([name, then]) => [
    name,
    `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y); const torch = sh.item('torch'); const lan = sh.item('lantern');
     sh.act({ c: 'draw', item: lan.id }); sh.act({ c: 'lightFrom', item: lan.id, from: torch.id });
     sh.act({ c: 'putOut', item: torch.id }); sh.act({ c: 'stow', hand: torch.at.hand }); ${then}`,
  ]),
  // A candle set down in a still, dark tube with no glow-worms near, seen from five tiles straight back along it with
  // the torch put out.
  ['candle-left', `const l = sh.l; const open = (x, y) => [1, 2].includes(l.kind[y * l.w + x]); let c = null; let v = null; let far = -1;
     for (let i = 0; i < l.kind.length; i++) { const x = i % l.w, y = Math.floor(i / l.w);
       if (!open(x, y) || sh.s.draught.strength[i] > 0) continue;
       let worms = false; for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const j = (y + dy) * l.w + x + dx; if (j >= 0 && j < l.glow.length && l.glow[j]) worms = true; }
       if (worms) continue;
       for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
         let k = 1; while (k <= 5 && open(x + dx * k, y + dy * k)) k++;
         const d = Math.abs(x - l.chamber.x) + Math.abs(y - l.chamber.y);
         if (k > 5 && d > far) { far = d; c = { x, y }; v = { x: x + dx * 5, y: y + dy * 5 }; } } }
     sh.walk(c.x, c.y); const candle = sh.item('candle'); sh.act({ c: 'draw', item: candle.id });
     sh.act({ c: 'lightFrom', item: candle.id, from: sh.item('torch').id }); sh.act({ c: 'drop', hand: candle.at.hand });
     sh.walk(v.x, v.y); sh.act({ c: 'putOut', item: sh.item('torch').id }); window.halfShare.advance(1);`],
  ['two-torches', `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y); sh.act({ c: 'light' });`],
  ['torch-guttering', `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y); const t = sh.item('torch');
     window.halfShare.advance(Math.max(0, Math.floor((t.life - 1200) / 100)));`],
  // Where the draught is strongest, away from the day at the mouth.
  ['torch-draught', `const l = sh.l; let best = 0; let at = null;
     for (let i = 0; i < l.kind.length; i++) if ([1, 2, 9].includes(l.kind[i]) && !(l.detail[i] & 4) && i % l.w > l.mouth.x + 8 && sh.s.draught.strength[i] > best) { best = sh.s.draught.strength[i]; at = { x: i % l.w, y: Math.floor(i / l.w) }; }
     sh.walk(at.x, at.y);`],
  ['crystal-after', `const f = sh.l.crystalFront; sh.walk(f.x, f.y); window.halfShare.advance(12);
     sh.act({ c: 'putOut', item: sh.item('torch').id }); window.halfShare.advance(2);`],
  // Standing in shallow water (rimstone), by a torch and by a candle.
  ...[['shallows-torch', ''], ['shallows-candle', `const candle = sh.item('candle'); sh.act({ c: 'draw', item: candle.id });
     sh.act({ c: 'lightFrom', item: candle.id, from: sh.item('torch').id }); sh.act({ c: 'putOut', item: sh.item('torch').id });`]].map(([name, then]) => [
    name,
    `const l = sh.l; let r = null; let bd = 1e9;
     for (let i = 0; i < l.kind.length; i++) { if (l.kind[i] !== 4) continue; const x = i % l.w, y = Math.floor(i / l.w);
       const d = (x - l.breakthrough.x) ** 2 + (y - l.breakthrough.y) ** 2; if (d < bd) { bd = d; r = { x, y }; } }
     sh.walk(r.x, r.y); ${then}`,
  ]),
];

/**
 * The party's shots on the flame seed: a name, what to do before it is taken (page code), and where its close-up is
 * centred (page code giving the window's pixels; the hireling, at the view's middle, if none).
 */
const PARTY_SHOTS = [
  // F at once: Aldith's first Follow is done as it is said, and they set off in from the mouth.
  ['party-mouth', `sh.press({ c: 'followParty' }); window.halfShare.advance(3);`, 'sh.mid([0, 1, 2, 3])'],
  ['party-gallery', `sh.press({ c: 'followParty' }); window.halfShare.advance(16);`, 'sh.mid([0, 1, 2, 3])'],
  // F carries to the halt at the breakthrough: Aldith's Wait stands over her, with its answers.
  ['party-order', `sh.press({ c: 'followParty' }); window.halfShare.advance(200, true);`, 'sh.mid([sh.s.party.order.by])'],
  // In the gallery the torch is put out: Light! from the dark, heard and not seen.
  ['party-dark', `sh.press({ c: 'followParty' }); window.halfShare.advance(14); sh.press({ c: 'putOut', item: sh.item('torch').id });
     for (let n = 0; n < 10 && sh.s.party.order?.kind !== 'light'; n++) window.halfShare.advance(1);`,
   `(() => { const r = document.querySelector('.voices').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 90]; })()`],
  ['party-crystal', `sh.oblige(() => sh.s.party.crystal);`, 'sh.mid([3])'],
  // Turning for home: Aldith's "Up." and her Follow, both over her, the Follow with its answers.
  ['party-home', `sh.oblige(() => sh.s.party.stage === 'out');`, 'sh.mid([1])'],
  // Following them round the gallery's bend, the three close by the hireling's torch.
  ['party-close', `sh.oblige(() => sh.s.turn >= 24);`, 'sh.mid([0, 1, 2, 3])'],
  // F a while, then stopped and left standing: they walk on to the edge of the light and stop there.
  ['party-edge', `sh.press({ c: 'followParty' }); window.halfShare.advance(13); sh.press({ c: 'stop' }); window.halfShare.advance(9);`, 'sh.mid([1, 2, 3])'],
];

/**
 * The fight shots: a name; the seed and the scripted hireling that play to it; when to stop (page code with `s` the
 * state, `f` this turn's field, `m` the sim's modules, `sees(body)` the hireling sees that body); and where its
 * close-up is centred (page code; the hireling if none, or if none of those bodies is drawn). Each is taken on the
 * first turn its moment happens. Seed 42 where it happens there within a run with the bot; otherwise the nearest seed
 * (in the order 42, 43, 41, 44, 40, ...) where it did in a search of the four policies, said in the comment.
 */
const PLAY_SHOTS = [
  // An awake tapper the hireling sees, on a tile darker than it will stand on (its good light): at the edge.
  ['tapper-edge', '42', 'obliging', `seenOf(0).some((b) => { const c = m.creatures.creatureOf(s, b.id); return c.kind === 'tapper' && c.awake && f.total[b.y * s.level.w + b.x] < m.content.TAPPER.good; })`,
   `sh.mid([0, ...seenOf(0).filter((b) => m.creatures.creatureOf(s, b.id).kind === 'tapper').map((b) => b.id)])`],
  // Two moths or more on the hireling's torch, shrunk by a quarter or more. Not on seed 42 with any of the four; 43 is
  // the nearest.
  ['moths-torch', '43', 'obliging', `(() => { const t = torch(); return t && (t.shrunk ?? 0) >= 25 && s.creatures.filter((c) => c.on === t.id).length >= 2; })()`, null],
  // Ivaine began to draw on the hireling's torch this turn, and the hireling sees her.
  ['the-draw', '42', 'obliging', `(() => { const d = s.cast.drawing; const t = torch(); return d && t && d.items.includes(t.id) && d.at === s.turn - 1 && sees(d.by); })()`,
   `sh.mid([0, s.cast.drawing.by])`],
  // The turn after a spill is thrown: its light along its way, and the streak.
  ['spill', '42', 'obliging', `s.cast.spill && s.turn === s.cast.spill.turn + 1 && sees(s.cast.spill.by)`, `sh.mid([s.cast.spill.by, s.cast.spill.target])`],
  // A pale set this turn.
  ['pale', '42', 'obliging', `s.cast.pale && s.turn < s.cast.pale.until && s.events.some((e) => e.kind === 'cast' && e.spell === 'pale') && sees(s.cast.pale.by)`,
   `sh.mid([s.cast.pale.by])`],
  // A blow struck by Aldith or Bram at a tapper, or by a tapper at one of the people, both seen, within eight steps
  // of the chamber's heart. On seed 42 none comes near the chamber with any of the four (only Ivaine's spills); seeds
  // 37 and 47 are the nearest, and on 37 the obliging hireling plays it.
  ['fight-chamber', '37', 'obliging', `m.party.apart(s.bodies[0], s.level.chamber) <= 8 && blows().length > 0`, `sh.mid([blows()[0].body, blows()[0].target])`],
  // A wound to the hireling's arm drops the torch, burning. It never happened on the 25 seeds nearest 42 with any of
  // the four; of 0 to 199, seed 76 (the slack hireling, a moth's wound) is the nearest.
  ['wounded-dropped', '76', 'slack', `s.events.some((e) => e.kind === 'dropped' && e.body === 0 && s.items[e.item].lit)`, null],
  // One of the party down and someone binding them, both seen, within four steps of the hireling with their torch
  // burning. Seed 29 is the nearest (Bram binding Aldith by the obliging hireling's torch); on 37 the slack
  // hireling's party binds its own, but by the glow-worms alone, too dark to see.
  ['down-bound', '29', 'obliging', `torch() && binding().length > 0`, `sh.mid([binding()[0].id, binding()[0].task.body])`],
  // The four endings. Up with the party: the obliging hireling on 42. Up alone: the deserter on 42, coming out once
  // the party has gone up. Ran: given below by hand. Dead: seed 51 is the nearest (the deserter, by a tapper).
  ['end-with-party', '42', 'obliging', `s.end?.kind === 'withParty'`, 'none'],
  ['end-alone', '42', 'deserter', `s.end?.kind === 'alone'`, 'none'],
  ['end-dead', '51', 'deserter', `s.end?.kind === 'dead'`, 'none'],
];

/** The page's helpers for the fight shots: the sim's modules and the bot, and what the predicates read. */
const PLAY_HELPERS = `(async () => {
  const [bot, commands, creatures, light, party, content] = await Promise.all(
    ['/src/tools/bot.ts', '/src/sim/commands.ts', '/src/sim/creatures.ts', '/src/sim/light.ts', '/src/sim/party.ts', '/src/content/creatures.ts'].map((u) => import(u)));
  const m = { bot, commands, creatures, light, party, content };
  const s = window.halfShare.state();
  const f = () => light.fieldOf(s);
  Object.assign(window, {
    m,
    sees: (body) => { const b = s.bodies[body]; return light.seen(f(), light.sightOf(s, 0), b.y * s.level.w + b.x); },
    seenOf: (body) => creatures.seenCreatures(s, f(), body),
    torch: () => s.items.find((it) => it.lit && it.at.on === 'hand' && it.at.body === 0),
    blows: () => s.events.filter((e) => (e.kind === 'struck' || e.kind === 'missed') && window.sees(e.body) && window.sees(e.target) &&
      (([1, 2].includes(e.body) && creatures.creatureOf(s, e.target)?.kind === 'tapper') || (creatures.creatureOf(s, e.body)?.kind === 'tapper' && e.target < 4))),
    binding: () => s.bodies.filter((b) => b.task?.t === 'bind' && b.task.body !== b.id && b.task.body < 4 && s.bodies[b.task.body].down &&
      party.apart(s.bodies[0], s.bodies[b.task.body]) <= 4 && window.sees(b.id) && window.sees(b.task.body)),
  });
  return true;
})()`;

/** Play a scripted hireling, as keys would, a turn at a time, until `done` holds (page code), the end, or the most turns. */
const play = (policy, done, most = 1500) => `(() => {
  const h = window.halfShare; const s = h.state(); const away = m.bot.awayFrom(s);
  const until = () => { const f = m.light.fieldOf(s); return ${done}; };
  for (let n = 0; n < ${most} && !until(); n++) {
    if (s.end) return 'ended ' + s.end.kind + ' on turn ' + s.turn + ' without it';
    const cmd = m.bot.choose(s, '${policy}', away);
    if (cmd && m.commands.refusal(s, cmd) === null) h.send(cmd);
    if (!s.end) h.advance(1);
  }
  h.still(true);
  const b = s.bodies[s.hireling.body];
  return until() ? 'at ' + b.x + ' ' + b.y + ' on turn ' + s.turn : 'not found by turn ' + s.turn;
})()`;

try {
  for (const seed of ['7', '42', '1234']) {
    await b.goto(`${url}?seed=${seed}`);
    await b.waitFor('window.halfShare && true');
    for (const [name, at] of PLACES) {
      const where = await b.evaluate(walkTo(at));
      await sleep(80);
      writeFileSync(resolve(out, `${seed}-${name}.png`), await b.screenshot());
      const r = await b.evaluate('window.halfShare.check()');
      if (r.mismatches.length) failed = true;
      console.log(`${seed} ${name}: at ${where}; ${r.checked - r.mismatches.length}/${r.checked} tiles agree${r.mismatches.length ? ` (first: ${JSON.stringify(r.mismatches.slice(0, 5))})` : ''}`);
    }
  }
  for (const [name, setUp, focus] of [...FLAME_SHOTS, ...PARTY_SHOTS]) {
    await b.goto(`${url}?seed=${FLAME_SEED}`);
    await b.waitFor('window.halfShare && true');
    await b.evaluate(HELPERS);
    const where = await b.evaluate(`(() => { ${setUp}; window.halfShare.still(true); const m = sh.me(); return m.x + ' ' + m.y + ' on turn ' + sh.s.turn; })()`);
    await sleep(80);
    writeFileSync(resolve(out, `${FLAME_SEED}-${name}.png`), await b.screenshot());
    // A close-up round the hireling, who is at the view's middle, or round what the shot is of; kept in the window.
    const box = await b.evaluate(
      focus ?? `(() => { const r = document.querySelector('canvas.view').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`,
    );
    const cx = Math.max(160, Math.min(1280 - 160, box[0]));
    const cy = Math.max(100, Math.min(800 - 100, box[1]));
    const { data } = await b.send('Page.captureScreenshot', { format: 'png', clip: { x: cx - 160, y: cy - 100, width: 320, height: 200, scale: 2 } });
    writeFileSync(resolve(out, `${FLAME_SEED}-${name}-close.png`), Buffer.from(data, 'base64'));
    const r = await b.evaluate('window.halfShare.check()');
    if (r.mismatches.length) failed = true;
    const said = name.startsWith('party') ? await b.evaluate(`(() => { const s = window.halfShare.state(); const o = s.party.order;
      return ' (turn ' + s.turn + ', ' + s.party.stage + (o ? ', ' + o.kind + ' by ' + o.by + (window.halfShare.placeOf(o.by) ? ', seen' : ', unseen') : '') + ')'; })()`) : '';
    console.log(`${FLAME_SEED} ${name}: at ${where}${said}; ${r.checked - r.mismatches.length}/${r.checked} tiles agree${r.mismatches.length ? ` (first: ${JSON.stringify(r.mismatches.slice(0, 5))})` : ''}`);
  }
  for (const [name, seed, policy, done, focus] of PLAY_SHOTS) {
    await b.goto(`${url}?seed=${seed}`);
    await b.waitFor('window.halfShare && true');
    await b.evaluate(HELPERS);
    await b.evaluate(PLAY_HELPERS);
    const where = await b.evaluate(play(policy, done));
    if (!where.startsWith('at ')) failed = true;
    await sleep(80);
    writeFileSync(resolve(out, `${seed}-${name}.png`), await b.screenshot());
    if (focus !== 'none') {
      const box = await b.evaluate(`(() => { const s = window.halfShare.state(); return ${focus ?? 'sh.mid([0])'}; })()`);
      const cx = Math.max(160, Math.min(1280 - 160, box[0]));
      const cy = Math.max(100, Math.min(800 - 100, box[1]));
      const { data } = await b.send('Page.captureScreenshot', { format: 'png', clip: { x: cx - 160, y: cy - 100, width: 320, height: 200, scale: 2 } });
      writeFileSync(resolve(out, `${seed}-${name}-close.png`), Buffer.from(data, 'base64'));
    }
    const r = await b.evaluate('window.halfShare.check()');
    if (r.mismatches.length) failed = true;
    console.log(`${seed} ${name} (${policy}): ${where}; ${r.checked - r.mismatches.length}/${r.checked} tiles agree${r.mismatches.length ? ` (first: ${JSON.stringify(r.mismatches.slice(0, 5))})` : ''}`);
  }
  // Ran: on seed 42, F into the gallery, then back to the mouth alone and up with the party still below: two presses
  // of the way out by real key events, the first only telling.
  {
    await b.goto(`${url}?seed=42`);
    await b.waitFor('window.halfShare && true');
    await b.evaluate(HELPERS);
    await b.evaluate(`(() => { sh.press({ c: 'followParty' }); window.halfShare.advance(20); sh.walk(sh.l.mouth.x, sh.l.mouth.y); })()`);
    await b.key('ArrowLeft');
    await sleep(80);
    await b.key('ArrowLeft');
    await b.waitFor('window.halfShare.state().end !== null', 5000).catch(() => {});
    const where = await b.evaluate(`(() => { window.halfShare.still(true);
      return (sh.s.end ? 'ended ' + sh.s.end.kind : 'not ended') + ' on turn ' + sh.s.turn; })()`);
    if (!where.startsWith('ended ran')) failed = true;
    await sleep(80);
    writeFileSync(resolve(out, '42-end-ran.png'), await b.screenshot());
    const r = await b.evaluate('window.halfShare.check()');
    if (r.mismatches.length) failed = true;
    console.log(`42 end-ran (by hand): ${where}; ${r.checked - r.mismatches.length}/${r.checked} tiles agree`);
  }
  if (b.errors.length) {
    failed = true;
    console.log('page errors:\n' + b.errors.join('\n'));
  }
} finally {
  await b.close();
  await server.close();
}
console.log(`shots in ${out}`);
process.exit(failed ? 1 : 0);
