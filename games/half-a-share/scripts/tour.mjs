// The tour (SPEC 13.6): M0 in pictures, in headless Chromium through `openBrowser`. The hireling walked to five places
// on three seeds, by the commands a player gives; then the flames on seed 42 (each height, the lantern's hood, wick,
// and hook, a candle left behind, two torches, guttering, the draught, the crystal after the light, the rings in
// shallow water), each with a close-up round the hireling; then the party on the same seed (setting off, the file in
// the gallery, an order over its speaker, a voice from the dark, the halt at the crystal, turning for home, the three
// close up, the hireling hanging back), each with a close-up round what matters in it; then the fights (a tapper at
// the light's edge, moths on the torch, the draw, a spill, a pale, a fight in the chamber, a hireling wounded with the
// light on the floor, someone down and being bound), each played by one of the scripted hirelings (src/tools/bot.ts)
// to the first turn it happens, with a close-up; and the four ending screens. The party and the creatures are in every
// picture as the run has them: where one of the party's orders or a creature's blow stops what the hireling was
// doing, it is given again, as a player would.
// Each picture is taken held (`window.halfShare.still`), so a run gives the same pixels as the last, and each has a
// check that its scene came about, from what it is named for. Writes renders/tour/ (or the folder given), with
// list.txt: each picture's files, what it shows, its seed and turn, and its agreement check. It fails, naming the
// picture, on a page error (a throw, a logged error, or a file that isn't there), on a scene that never came about
// (nothing is saved under its name), and where the drawing and the sim's light disagree: it takes every other picture
// first, then prints a line for each fault and exits non-zero. On success its last line says how many pictures.
//
//   npm run tour -w half-a-share [-- <folder>]

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
const out = resolve(process.argv[2] ?? resolve(root, 'renders/tour'));
mkdirSync(out, { recursive: true });

// `mpa`: a file that isn't there is a 404, not the page served in its place.
const server = await createServer({ root, logLevel: 'error', appType: 'mpa', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls.local[0];
// SwiftShader gives the headless shell WebGL2 without a GPU.
const b = await openBrowser({ width: 1280, height: 800, name: 'half-a-share-tour', missingFiles: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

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

/**
 * The page's helpers: the sim's modules and the bot (`m`); `sh.act` gives a command as a player does once the
 * hireling is free and plays its turns out (throwing if it is refused), `sh.walk` walks to a tile, `sh.item` finds the
 * hireling's thing of a kind, `sh.lit(kind)` the flames burning in the hireling's hands or on the hook (of a kind, or
 * any), `sh.at(p)` the hireling stands there; and what the checks read: `sees(body)` the hireling sees that body,
 * `seenOf`, `torch()` the lit flame in hand, `blows()`, `binding()`.
 */
const HELPERS = `(async () => {
  const [bot, commands, creatures, light, party, content] = await Promise.all(
    ['/src/tools/bot.ts', '/src/sim/commands.ts', '/src/sim/creatures.ts', '/src/sim/light.ts', '/src/sim/party.ts', '/src/content/creatures.ts'].map((u) => import(u)));
  const m = { bot, commands, creatures, light, party, content };
  const h = window.halfShare; const s = h.state(); const l = s.level; const me = () => s.bodies[s.hireling.body];
  const free = () => { if (me().rest > 0 && !me().order) h.advance(60, true); };
  const f = () => light.fieldOf(s);
  window.sh = {
    s, l, me,
    act(cmd) {
      free();
      if (!h.send(cmd)) throw new Error('refused: ' + JSON.stringify(cmd));
      h.advance(60, true);
    },
    walk(x, y) { free(); (${GO})(x, y); },
    item(kind) { return s.items.find((it) => it.kind === kind && it.at.on !== 'floor' && it.at.body === me().id); },
    lit: (kind) => s.items.filter((it) => it.lit && (it.at.on === 'hand' || it.at.on === 'hook') && it.at.body === me().id && (!kind || it.kind === kind)),
    at: (p) => me().x === p.x && me().y === p.y,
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
    /** Play a scripted hireling, as keys would, a turn at a time, until \`done()\`, the end, or the most turns. */
    play(policy, done, most = 1500) {
      const away = bot.awayFrom(s);
      for (let n = 0; n < most && !done(); n++) {
        if (s.end) return 'ended ' + s.end.kind + ' on turn ' + s.turn + ' without it';
        const cmd = bot.choose(s, policy, away);
        if (cmd && commands.refusal(s, cmd) === null) h.send(cmd);
        if (!s.end) h.advance(1);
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
  Object.assign(window, {
    m,
    sees: (body) => { const b = s.bodies[body]; return light.seen(f(), light.sightOf(s, 0), b.y * l.w + b.x); },
    seenOf: (body) => creatures.seenCreatures(s, f(), body),
    torch: () => s.items.find((it) => it.lit && it.at.on === 'hand' && it.at.body === 0),
    blows: () => s.events.filter((e) => (e.kind === 'struck' || e.kind === 'missed') && window.sees(e.body) && window.sees(e.target) &&
      (([1, 2].includes(e.body) && creatures.creatureOf(s, e.target)?.kind === 'tapper') || (creatures.creatureOf(s, e.body)?.kind === 'tapper' && e.target < 4))),
    binding: () => s.bodies.filter((b) => b.task?.t === 'bind' && b.task.body !== b.id && b.task.body < 4 && s.bodies[b.task.body].down &&
      party.apart(s.bodies[0], s.bodies[b.task.body]) <= 4 && window.sees(b.id) && window.sees(b.task.body)),
  });
  return true;
})()`;

/** The close-up's centre when none is named: the hireling, at the view's middle. */
const VIEW_MID = `(() => { const r = document.querySelector('canvas.view').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`;

/** The walkable tile nearest a wanted one (page code, `l` the level). */
const near = (want) => `(() => { const q = ${want}; let best = null; let bd = 1e9;
  for (let i = 0; i < l.kind.length; i++) { const x = i % l.w, y = Math.floor(i / l.w);
    if (![1, 2, 4, 9].includes(l.kind[i]) || (l.detail[i] & 4)) continue;
    const d = (x - q.x) ** 2 + (y - q.y) ** 2; if (d < bd) { bd = d; best = { x, y }; } }
  return best; })()`;

/** Walk to a tile (page code), kept as `want` for the check. */
const walkTo = (at) => `const p = ${at}; window.want = p; sh.walk(p.x, p.y);`;
/** By the chamber, the tile the flame shots stand on. */
const CHAMBER = walkTo('sh.near(sh.l.chamber)');
/** The lantern alone: lit from the torch, the torch put out and away (page code, after `CHAMBER`). */
const LANTERN = `${CHAMBER} const torch = sh.item('torch'); const lan = sh.item('lantern');
  sh.act({ c: 'draw', item: lan.id }); sh.act({ c: 'lightFrom', item: lan.id, from: torch.id });
  sh.act({ c: 'putOut', item: torch.id }); sh.act({ c: 'stow', hand: torch.at.hand });`;
/** The check that the lantern alone is burning, by the chamber, with no torch in hand; `trim` its own (page code). */
const lanternAlone = (trim) => `sh.at(want) && !sh.s.items.some((it) => it.kind === 'torch' && it.at.on === 'hand' && it.at.body === 0) && sh.lit('lantern').some((t) => ${trim})`;
/** A torch burning in hand at a height. */
const torchAt = (height) => `sh.at(want) && sh.lit('torch').some((t) => t.at.on === 'hand' && t.trim.height === '${height}')`;
/** The rimstone tile nearest the breakthrough. */
const SHALLOWS = `let r = null; let bd = 1e9;
  for (let i = 0; i < l.kind.length; i++) { if (l.kind[i] !== 4) continue; const x = i % l.w, y = Math.floor(i / l.w);
    const d = (x - l.breakthrough.x) ** 2 + (y - l.breakthrough.y) ** 2; if (d < bd) { bd = d; r = { x, y }; } }
  window.want = r; sh.walk(r.x, r.y);`;
/** A scripted hireling played to the first turn `done` holds (page code, `s` the state, `f` this turn's field). */
const play = (policy, done) => `return sh.play('${policy}', () => { const f = m.light.fieldOf(s); return ${done}; });`;

/**
 * Each picture, in the order taken: a name (its file is the seed and the name); the seed; what it shows (for list.txt
 * and a fault); the page code that sets it up (with `h`, `s`, and `l` in reach; it may return words to say, and the
 * ran ending's is Node code, for its real keys); the check that its scene came about (page code with `s`, `l`, and
 * `f`, this turn's field: true if it did; a picture not of an ending also fails if the expedition ended); and where
 * its close-up is centred (page code giving the window's pixels), or null for none. The fights' seeds are 42 where
 * the moment happens there within a run with the bot; otherwise the nearest seed (in the order 42, 43, 41, 44, 40,
 * ...) where it did in a search of the four policies, said beside it.
 */
const PICTURES = [
  // The places, walked to on three seeds: no close-up.
  ...['7', '42', '1234'].flatMap((seed) => [
    ['mouth', '({ x: l.mouth.x + 3, y: l.mouth.y })', 'three steps in from the mouth'],
    ['gallery', near('({ x: Math.floor(l.breakthrough.x / 2), y: l.mouth.y })'), 'in the gallery, halfway to the breakthrough'],
    ['breakthrough', near('({ x: l.breakthrough.x - 1, y: l.breakthrough.y })'), 'just short of the breakthrough'],
    ['pool', near('l.chamber'), 'in the chamber, by its pool'],
    ['crystal', 'l.crystalFront', 'in front of the crystal'],
  ].map(([name, at, where]) => [name, seed, `the hireling ${where}, a flame burning`, walkTo(at), 'sh.at(want) && sh.lit().length > 0', null])),

  // The flames, on seed 42, each with a close-up round the hireling.
  ['torch-carried', '42', 'the torch carried, by the chamber', CHAMBER, torchAt('carried'), VIEW_MID],
  ['torch-high', '42', 'the torch held high (R), by the chamber', `${CHAMBER} sh.act({ c: 'raise', item: sh.item('torch').id });`, torchAt('high'), VIEW_MID],
  ['torch-low', '42', 'the torch held low (V), by the chamber', `${CHAMBER} sh.act({ c: 'lower', item: sh.item('torch').id });`, torchAt('low'), VIEW_MID],
  ['lantern-open', '42', 'the lantern alone, open, lit from the torch and the torch put away, by the chamber', LANTERN,
    lanternAlone(`t.at.on === 'hand' && t.trim.hood === 'open' && t.trim.wick === 'ordinary'`), VIEW_MID],
  ['lantern-slit', '42', 'the lantern alone, hooded to a slit (H)', `${LANTERN} sh.act({ c: 'hood', item: lan.id, hood: 'slit' });`,
    lanternAlone(`t.at.on === 'hand' && t.trim.hood === 'slit'`), VIEW_MID],
  ['lantern-down', '42', 'the lantern alone, its wick turned down (T)', `${LANTERN} sh.act({ c: 'wick', item: lan.id, wick: 'down' });`,
    lanternAlone(`t.at.on === 'hand' && t.trim.wick === 'down'`), VIEW_MID],
  ['lantern-hook', '42', 'the lantern alone, hung on the belt\'s hook (K)', `${LANTERN} sh.act({ c: 'hang', item: lan.id });`, lanternAlone(`t.at.on === 'hook'`), VIEW_MID],
  // A candle set down in a still, dark tube with no glow-worms near, seen from five tiles straight back along it with
  // the torch put out. The tube furthest from the chamber that the hireling can walk to: on seed 42 a tapper stands in
  // the furthest ones, so the walk tries the next, as a player would, until one is reached.
  ['candle-left', '42', 'a candle left burning on the floor, seen from five tiles back along a dark tube with nothing lit in hand',
    `const open = (x, y) => [1, 2].includes(l.kind[y * l.w + x]); const tubes = [];
     for (let i = 0; i < l.kind.length; i++) { const x = i % l.w, y = Math.floor(i / l.w);
       if (!open(x, y) || s.draught.strength[i] > 0) continue;
       let worms = false; for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const j = (y + dy) * l.w + x + dx; if (j >= 0 && j < l.glow.length && l.glow[j]) worms = true; }
       if (worms) continue;
       for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
         let k = 1; while (k <= 5 && open(x + dx * k, y + dy * k)) k++;
         if (k > 5) tubes.push({ c: { x, y }, v: { x: x + dx * 5, y: y + dy * 5 }, far: Math.abs(x - l.chamber.x) + Math.abs(y - l.chamber.y) }); } }
     tubes.sort((a, b) => b.far - a.far);
     const tube = tubes.slice(0, 8).find((u) => { sh.walk(u.c.x, u.c.y); return sh.at(u.c); });
     if (!tube) return 'no tube reached';
     window.want = tube; const { c, v } = tube;
     const candle = sh.item('candle'); sh.act({ c: 'draw', item: candle.id });
     sh.act({ c: 'lightFrom', item: candle.id, from: sh.item('torch').id }); sh.act({ c: 'drop', hand: candle.at.hand });
     sh.walk(v.x, v.y); sh.act({ c: 'putOut', item: sh.item('torch').id }); h.advance(1);
     return 'the ' + ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][tubes.indexOf(tube)] + ' furthest tube, the candle at ' + c.x + ' ' + c.y;`,
    `window.want?.v && sh.at(want.v) && sh.lit().length === 0 && h.seenAt(want.c.x, want.c.y) && s.items.some((it) => it.kind === 'candle' && it.lit && it.at.on === 'floor' && it.at.x === want.c.x && it.at.y === want.c.y)`,
    VIEW_MID],
  // L for the second torch, given again whenever a moth's blow stops the lighting before it is done.
  ['two-torches', '42', 'two torches burning, one in each hand (L), by the chamber',
    `${CHAMBER} let n = 0; while (n < 5 && sh.lit('torch').filter((t) => t.at.on === 'hand').length < 2) { sh.act({ c: 'light' }); n++; } return 'L given ' + n + (n === 1 ? ' time' : ' times');`,
    `sh.at(want) && sh.lit('torch').filter((t) => t.at.on === 'hand').length === 2`, VIEW_MID],
  // Turns played one at a time by the chamber until the torch gutters; lit again (L) whenever a moth puts it out.
  ['torch-guttering', '42', 'the torch guttering, near its end, by the chamber',
    `${CHAMBER} const t = sh.item('torch'); let again = 0;
     for (let n = 0; n < 600 && !(t.lit && m.light.gutterOf(t.kind, t.life) > 0); n++) {
       if (!t.lit && sh.me().rest === 0 && !sh.me().order && h.send({ c: 'light' })) again++;
       h.advance(1);
     }
     return again ? 'lit again (L) ' + again + (again === 1 ? ' time' : ' times') + ' after a moth put it out' : '';`,
    `sh.at(want) && sh.lit('torch').some((t) => t.at.on === 'hand' && m.light.gutterOf(t.kind, t.life) > 0)`, VIEW_MID],
  // Where the draught is strongest, away from the day at the mouth.
  ['torch-draught', '42', 'the torch where the draught is strongest, away from the mouth',
    `let best = 0; let at = null;
     for (let i = 0; i < l.kind.length; i++) if ([1, 2, 9].includes(l.kind[i]) && !(l.detail[i] & 4) && i % l.w > l.mouth.x + 8 && s.draught.strength[i] > best) { best = s.draught.strength[i]; at = { x: i % l.w, y: Math.floor(i / l.w) }; }
     window.want = at; sh.walk(at.x, at.y);`,
    `sh.at(want) && s.draught.strength[want.y * l.w + want.x] > 0 && sh.lit('torch').length > 0`, VIEW_MID],
  ['crystal-after', '42', 'the crystal glowing with the light it took, the torch put out in front of it',
    `const p = l.crystalFront; sh.walk(p.x, p.y); h.advance(12); sh.act({ c: 'putOut', item: sh.item('torch').id }); h.advance(2);`,
    `sh.at(l.crystalFront) && sh.lit().length === 0 && s.crystal > 0`, VIEW_MID],
  // Standing in shallow water (rimstone), by a torch and by a candle.
  ['shallows-torch', '42', 'standing in shallow water (the rimstone nearest the breakthrough) by the torch', SHALLOWS,
    `sh.at(want) && l.kind[want.y * l.w + want.x] === 4 && sh.lit('torch').length > 0`, VIEW_MID],
  ['shallows-candle', '42', 'standing in shallow water by a candle, the torch put out',
    `${SHALLOWS} const candle = sh.item('candle'); sh.act({ c: 'draw', item: candle.id });
     sh.act({ c: 'lightFrom', item: candle.id, from: sh.item('torch').id }); sh.act({ c: 'putOut', item: sh.item('torch').id });`,
    `sh.at(want) && l.kind[want.y * l.w + want.x] === 4 && sh.lit('candle').length > 0 && sh.lit('torch').length === 0`, VIEW_MID],

  // The party, on seed 42, each with a close-up round what matters in it.
  // F at once: Aldith's first Follow is done as it is said, and they set off in from the mouth.
  ['party-mouth', '42', 'the party setting off in from the mouth, the hireling following (F)', `sh.press({ c: 'followParty' }); h.advance(3);`,
    `s.party.stage === 'in' && [1, 2, 3].every(sees) && m.party.apart(sh.me(), l.mouth) <= 4`, 'sh.mid([0, 1, 2, 3])'],
  ['party-gallery', '42', 'the party in file along the gallery, the hireling following', `sh.press({ c: 'followParty' }); h.advance(16);`,
    `[1, 2, 3].every((id) => { const o = s.bodies[id]; return sees(id) && l.kind[o.y * l.w + o.x] === 2 && m.party.apart(o, l.mouth) > 6; })`, 'sh.mid([0, 1, 2, 3])'],
  // F carries to the halt at the breakthrough: Aldith's Wait stands over her, with its answers.
  ['party-order', '42', 'Aldith\'s Wait at the breakthrough, standing over her, with its answers', `sh.press({ c: 'followParty' }); h.advance(200, true);`,
    `s.party.order?.kind === 'wait' && s.party.order.by === 1 && h.placeOf(1) !== null`, 'sh.mid([s.party.order.by])'],
  // In the gallery the torch is put out: Light! from the dark, heard and not seen.
  ['party-dark', '42', 'Light! from the dark: the torch put out in the gallery, the speaker heard and not seen',
    `sh.press({ c: 'followParty' }); h.advance(14); sh.press({ c: 'putOut', item: sh.item('torch').id });
     for (let n = 0; n < 10 && s.party.order?.kind !== 'light'; n++) h.advance(1);`,
    `s.party.order?.kind === 'light' && h.placeOf(s.party.order.by) === null && sh.lit().length === 0`,
    `(() => { const r = document.querySelector('.voices').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 90]; })()`],
  ['party-crystal', '42', 'the halt at the crystal, Ivaine at it, the hireling obliging', `sh.oblige(() => s.party.crystal);`, `s.party.crystal && sees(3)`, 'sh.mid([3])'],
  // Turning for home: Aldith's "Up." and her Follow, the Follow with its answers (on 42 Aldith is round the crystal,
  // out of sight, so both come from the dark).
  ['party-home', '42', 'the party turning for home: Aldith\'s "Up." said this turn, and her Follow', `sh.oblige(() => s.party.stage === 'out');`,
    `s.party.stage === 'out' && s.events.some((e) => e.kind === 'said' && e.body === 1 && e.why === 'party.say.home')`, 'sh.mid([1])'],
  // Following them round the gallery's bend, the three close by the hireling's torch.
  ['party-close', '42', 'the three close by the hireling\'s torch, round the gallery\'s bend', `sh.oblige(() => s.turn >= 24);`,
    `sh.lit('torch').length > 0 && [1, 2, 3].every((id) => sees(id) && m.party.apart(sh.me(), s.bodies[id]) <= 3)`, 'sh.mid([0, 1, 2, 3])'],
  // F a while, then stopped and left standing: they walk on to the edge of the light and stop there.
  ['party-edge', '42', 'the hireling hanging back (F, then Escape): the three gone on to the edge of the light, none within four steps',
    `sh.press({ c: 'followParty' }); h.advance(13); sh.press({ c: 'stop' }); h.advance(9);`,
    `!sh.me().order && [1, 2, 3].every((id) => sees(id) && m.party.apart(sh.me(), s.bodies[id]) >= 5)`, 'sh.mid([1, 2, 3])'],

  // The fights, each played by a scripted hireling to the first turn it happens, with a close-up.
  ...[
    // An awake tapper the hireling sees, on a tile darker than it will stand on (its good light): at the edge.
    ['tapper-edge', '42', 'obliging', 'an awake tapper at the light\'s edge, on a tile darker than it likes',
      `seenOf(0).some((b) => { const c = m.creatures.creatureOf(s, b.id); return c.kind === 'tapper' && c.awake && f.total[b.y * s.level.w + b.x] < m.content.TAPPER.good; })`,
      `sh.mid([0, ...seenOf(0).filter((b) => m.creatures.creatureOf(s, b.id).kind === 'tapper').map((b) => b.id)])`],
    // Two moths or more on the hireling's torch, shrunk by a quarter or more. Not on seed 42 with any of the four; 43
    // is the nearest.
    ['moths-torch', '43', 'obliging', 'two moths or more on the hireling\'s torch, shrunk by a quarter or more',
      `(() => { const t = torch(); return t && (t.shrunk ?? 0) >= 25 && s.creatures.filter((c) => c.on === t.id).length >= 2; })()`, 'sh.mid([0])'],
    // Ivaine began to draw on the hireling's torch this turn, and the hireling sees her.
    ['the-draw', '42', 'obliging', 'Ivaine beginning to draw on the hireling\'s torch, seen',
      `(() => { const d = s.cast.drawing; const t = torch(); return d && t && d.items.includes(t.id) && d.at === s.turn - 1 && sees(d.by); })()`, `sh.mid([0, s.cast.drawing.by])`],
    // The turn after a spill is thrown: its light along its way, and the streak.
    ['spill', '42', 'obliging', 'the turn after a spill is thrown: its light along its way, and the streak',
      `s.cast.spill && s.turn === s.cast.spill.turn + 1 && sees(s.cast.spill.by)`, `sh.mid([s.cast.spill.by, s.cast.spill.target])`],
    // A pale set this turn.
    ['pale', '42', 'obliging', 'a pale set this turn, its caster seen',
      `s.cast.pale && s.turn < s.cast.pale.until && s.events.some((e) => e.kind === 'cast' && e.spell === 'pale') && sees(s.cast.pale.by)`, `sh.mid([s.cast.pale.by])`],
    // A blow struck by Aldith or Bram at a tapper, or by a tapper at one of the people, both seen, within eight steps
    // of the chamber's heart. On seed 42 none comes near the chamber with any of the four (only Ivaine's spills);
    // seeds 37 and 47 are the nearest, and on 37 the obliging hireling plays it.
    ['fight-chamber', '37', 'obliging', 'a blow between Aldith or Bram and a tapper, both seen, in the chamber',
      `m.party.apart(s.bodies[0], s.level.chamber) <= 8 && blows().length > 0`, `sh.mid([blows()[0].body, blows()[0].target])`],
    // A wound to the hireling's arm drops the torch, burning. It never happened on the 25 seeds nearest 42 with any of
    // the four; of 0 to 199, seed 76 (the slack hireling, a moth's wound) is the nearest.
    ['wounded-dropped', '76', 'slack', 'a wound to the hireling\'s arm, the torch dropped burning',
      `s.events.some((e) => e.kind === 'dropped' && e.body === 0 && s.items[e.item].lit)`, 'sh.mid([0])'],
    // One of the party down and someone binding them, both seen, within four steps of the hireling with their torch
    // burning. Seed 29 is the nearest (Bram binding Aldith by the obliging hireling's torch); on 37 the slack
    // hireling's party binds its own, but by the glow-worms alone, too dark to see.
    ['down-bound', '29', 'obliging', 'one of the party down and being bound, both seen, by the hireling\'s torch',
      `torch() && binding().length > 0`, `sh.mid([binding()[0].id, binding()[0].task.body])`],
    // The four endings. Up with the party: the obliging hireling on 42. Up alone: the deserter on 42, coming out once
    // the party has gone up. Ran: by hand, below. Dead: seed 51 is the nearest (the deserter, by a tapper).
    ['end-with-party', '42', 'obliging', 'the ending screen: up with the party', `s.end?.kind === 'withParty'`, null],
    ['end-alone', '42', 'deserter', 'the ending screen: up alone, the party gone up first', `s.end?.kind === 'alone'`, null],
    ['end-dead', '51', 'deserter', 'the ending screen: dead', `s.end?.kind === 'dead'`, null],
  ].map(([name, seed, policy, what, done, focus]) => [name, seed, `${what} (the ${policy} hireling)`, play(policy, done), done, focus]),
  // Ran: on seed 42, F into the gallery, then back to the mouth alone and up with the party still below: two presses
  // of the way out by real key events, the first only telling.
  ['end-ran', '42', 'the ending screen: ran, up with the party still below (by hand: F, back to the mouth, two presses of the way out)',
    async () => {
      await b.evaluate(`(() => { sh.press({ c: 'followParty' }); window.halfShare.advance(20); sh.walk(sh.l.mouth.x, sh.l.mouth.y); })()`);
      await b.key('ArrowLeft');
      await sleep(80);
      await b.key('ArrowLeft');
      await b.waitFor('window.halfShare.state().end !== null', 5000).catch(() => {});
    },
    `s.end?.kind === 'ran'`, null],
];

/** Page code with the state in reach: `h`, `s`, `l`, `f` (this turn's field). */
const inPage = (body) => `(() => { const h = window.halfShare; const s = h.state(); const l = s.level; const f = m.light.fieldOf(s); ${body} })()`;
const firstLine = (e) => String(e).split('\n')[0];

const list = [];
const faults = [];
let taken = 0;

/** Take one picture and its close-up: every fault it meets is its own. */
async function take([name, seed, what, setUp, scene, focus]) {
  const file = `${seed}-${name}`;
  const files = [`${file}.png`, ...(focus ? [`${file}-close.png`] : [])];
  const seen = b.errors.length;
  const mine = [];
  try {
    await b.goto(`${url}?seed=${seed}`);
    await b.waitFor('window.halfShare && true');
    await b.evaluate(HELPERS);
    // Held in the same breath as the set-up's last turn: a frame between would let the clock play on an order under way.
    let said;
    if (typeof setUp === 'function') {
      said = await setUp();
      await b.evaluate('window.halfShare.still(true)');
    } else said = await b.evaluate(inPage(`const said = (() => { ${setUp} })(); h.still(true); return said;`));
    said ??= '';
    const at = await b.evaluate(inPage(`const me = s.bodies[s.hireling.body]; return { turn: s.turn, x: me.x, y: me.y, end: s.end?.kind ?? null };`));
    const came = await b.evaluate(inPage(`return !!(${scene})${name.startsWith('end-') ? '' : ' && !s.end'};`));
    const how = `seed ${seed}, turn ${at.turn}: ${what}${said ? ` (${said})` : ''}`;
    if (!came) {
      for (const f of files) rmSync(resolve(out, f), { force: true });
      mine.push(`its scene never came about: ${what}; ${at.end ? `the expedition ended (${at.end})` : `stopped with the hireling at ${at.x} ${at.y}`} on turn ${at.turn}${said ? ` (${said})` : ''}.`);
      list.push(`${file}: not taken, its scene never came about (${how})`);
    } else {
      await sleep(80);
      writeFileSync(resolve(out, files[0]), await b.screenshot());
      if (focus) {
        // The close-up, round what the picture is of, kept in the window.
        const box = await b.evaluate(inPage(`return ${focus};`));
        const cx = Math.max(160, Math.min(1280 - 160, box[0]));
        const cy = Math.max(100, Math.min(800 - 100, box[1]));
        const { data } = await b.send('Page.captureScreenshot', { format: 'png', clip: { x: cx - 160, y: cy - 100, width: 320, height: 200, scale: 2 } });
        writeFileSync(resolve(out, files[1]), Buffer.from(data, 'base64'));
      }
      taken += files.length;
      const r = await b.evaluate('window.halfShare.check()');
      if (r.mismatches.length) mine.push(`the drawn light disagrees with the sim's at ${r.mismatches.length} of ${r.checked} tiles (first: ${JSON.stringify(r.mismatches.slice(0, 5))}).`);
      list.push(`${file}: ${how}; the hireling at ${at.x} ${at.y}; ${r.checked - r.mismatches.length}/${r.checked} tiles agree; ${files.join(', ')}`);
    }
  } catch (e) {
    mine.push(`its page code threw: ${firstLine(e.message ?? e)}`);
    list.push(`${file}: not taken, its page code threw`);
  }
  for (const e of b.errors.slice(seen)) mine.push(`the page had an error: ${firstLine(e)}`);
  console.log(list[list.length - 1]);
  for (const m of mine) faults.push(`${file}: ${m}`);
}

try {
  for (const p of PICTURES) await take(p);
} finally {
  await b.close();
  await server.close();
}
writeFileSync(resolve(out, 'list.txt'), list.join('\n') + '\n');
console.log(`pictures in ${out}`);
if (faults.length) {
  console.log(`\n${faults.join('\n')}\n${faults.length} ${faults.length === 1 ? 'fault' : 'faults'}; ${taken} pictures taken.`);
  process.exit(1);
}
console.log(`${taken} pictures of ${PICTURES.length} scenes, no errors.`);
