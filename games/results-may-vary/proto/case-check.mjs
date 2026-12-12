// A check of the sketch beside it (proto/case.html), headless: it builds devices in the page by script, prints what
// the slip says, and writes screenshots to renders/proto/. Run from anywhere: node proto/case-check.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openBrowser, sleep } from '../../../packages/sound/scripts/browser.mjs';
const OUT = fileURLToPath(new URL('../renders/proto/', import.meta.url)); mkdirSync(OUT, { recursive: true });
const b = await openBrowser({ width: 1366, height: 768, name: 'rmv-proto-case' });
// In the page: build a firing device round one core, by routing conduits from mounts to its inlets and from an
// outlet to a barrel. Returns what it placed, or null if this core can't be built that way in this case.
const ROUTER = `
const S = window.sketch, VEC = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }, OPP = { N: 'S', S: 'N', E: 'W', W: 'E' }, TURN = ['N','E','S','W'];
function build(core, caseN, ends = ['barrel'], feedAll = false) {
  S.setCase(caseN); const [GW, GH] = S.size;
  for (let r = 0; r < 4; r++) for (let cy = 0; cy < GH; cy++) for (let cx = 0; cx < GW; cx++) {
    S.setCase(caseN); const t = S.turned(core, r); if (!S.put(core, cx, cy, r)) continue;
    const busy = new Set(t.cells.map(([a, b]) => (cx + a) + ',' + (cy + b))), used = new Set(), plan = [], left = { straight: S.IN.straight.stock, elbow: S.IN.elbow.stock };
    const route = (c, takes) => { // from connector c out to a bare mount of a wall the thing suits
      const sx = cx + c.x, sy = cy + c.y, mounts = S.mounts.map((m, i) => ({ m, i })).filter(({ m, i }) => !used.has(i) && S.EXT[takes].sides.includes(m.side));
      const direct = mounts.find(({ m }) => m.cx === sx && m.cy === sy && m.side === c.s); if (direct) { used.add(direct.i); plan.push(['mount', direct.i, takes]); return true; }
      const x0 = sx + VEC[c.s][0], y0 = sy + VEC[c.s][1]; if (x0 < 0 || y0 < 0 || x0 >= GW || y0 >= GH || busy.has(x0 + ',' + y0)) return false;
      const from = new Map([[x0 + ',' + y0, null]]), q = [[x0, y0]]; let end = null;
      while (q.length && !end) { const [x, y] = q.shift(); const hit = mounts.find(({ m }) => m.cx === x && m.cy === y); if (hit) { end = { x, y, hit }; break; }
        for (const s of TURN) { const nx = x + VEC[s][0], ny = y + VEC[s][1], k = nx + ',' + ny; if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || busy.has(k) || from.has(k)) continue; from.set(k, [x, y]); q.push([nx, ny]); } }
      if (!end) return false;
      const cells = []; for (let at = [end.x, end.y]; at; at = from.get(at[0] + ',' + at[1])) cells.push(at); cells.reverse();
      const side = (a, b2) => TURN.find((q) => a[0] + VEC[q][0] === b2[0] && a[1] + VEC[q][1] === b2[1]);
      const pieces = cells.map((at, i) => { const a = i ? side(at, cells[i - 1]) : OPP[c.s], z = i < cells.length - 1 ? side(at, cells[i + 1]) : end.hit.m.side;
        return a === OPP[z] ? ['straight', a === 'W' || a === 'E' ? 0 : 1, at] : ['elbow', { SW: 0, NW: 1, EN: 2, ES: 3 }[[a, z].sort().join('')], at]; });
      const want = { straight: 0, elbow: 0 }; for (const q of pieces) want[q[0]]++;
      if (want.straight > left.straight || want.elbow > left.elbow) return false; left.straight -= want.straight; left.elbow -= want.elbow;
      for (const q of pieces) { busy.add(q[2][0] + ',' + q[2][1]); plan.push(['put', q[0], q[2][0], q[2][1], q[1]]); }
      used.add(end.hit.i); plan.push(['mount', end.hit.i, takes]); return true;
    };
    const gives = { galvanic: 'pack', pneuma: 'pneuma', caloric: 'caloric', od: 'od' };
    const feed = (n) => t.conns.filter((c) => c.d === 'in' && c.c === n).some((c) => route(c, gives[n])), types = Object.keys(S.IN[core].gives);
    let ok = types.some(feed) ; if (ok && feedAll) types.forEach((n) => { if (!plan.some((p) => p[0] === 'mount' && p[2] === gives[n])) feed(n); });
    ok = ok && t.conns.filter((c) => c.d === 'out').some((c) => route(c, ends[0])); if (ok && ends[1]) t.conns.filter((c) => c.d === 'out').slice(1).some((c) => route(c, ends[1]));
    if (!ok) continue;
    for (const step of plan) { if (step[0] === 'put') { if (!S.put(step[1], step[2], step[3], step[4])) { ok = false; break; } } else S.mount(step[1], step[2]); }
    if (ok && S.flow().firing.size) return { core, at: [cx, cy, r], parts: plan.length };
  }
  return null;
}`;
try {
  await b.goto(new URL('./case.html', import.meta.url).href); await sleep(300);
  const ev = (js) => b.evaluate(`(() => { ${ROUTER}\n ${js} })()`);
  console.log('bins "bench":', JSON.stringify(await ev(`return ['violet','amber','egg','coil','sponge','rod'].map(k => k + (S.IN[k].gives ? ' ' + JSON.stringify(S.IN[k].gives) : ' adds ' + S.IN[k].adds) + ': ' + S.IN[k].all.map(p => S.pieces[p].shape + ' ' + S.pieces[p].conns.map(c => (c.d === 'in' ? '>' : '<') + c.c[0]).join('')).join(' | '));`), null, 1));
  // How often a bare core can be built into each case, over 40 deals.
  console.log('buildable:', JSON.stringify(await ev(`const out = {}; for (let n = 0; n < 40; n++) { S.reseed('t' + n); for (const core of ['violet','amber','egg']) for (let c = 0; c < 3; c++) { const k = 'case' + c; out[k] = out[k] || [0, 0]; out[k][1]++; if (build(core, c)) out[k][0]++; } } S.reseed('bench'); return out;`)));
  // Every component in the long case, for a look at how each is drawn; then devices of several kinds.
  await ev(`S.setCase(1); let x = 0; for (const k of ['violet','amber','egg','coil','sponge','rod']) { const t = S.turned(k, 0); S.put(k, x, 0); x += t.w; if (x > 8) break; } return S.placed.length;`).then((n) => console.log('placed for the look:', n));
  await sleep(200); writeFileSync(OUT + 'parts.png', await b.screenshot());
  console.log('look:', JSON.stringify(await ev(`const r = build('violet', 0, ['barrel', 'dish'], true) || build('amber', 0, ['barrel', 'dish'], true) || build('egg', 0, ['barrel', 'dish'], true); const free = S.mounts.findIndex((m) => !m.on && m.side === 'S'); if (free >= 0) S.mount(free, 'trigger'); S.pull(); return [r, S.report(S.flow()), S.msg, S.kindOf(S.flow())];`)));
  await sleep(200); writeFileSync(OUT + 'open.png', await b.screenshot());
  console.log('box:', JSON.stringify(await ev(`const r = build('amber', 2, ['dish', 'barrel']) || build('egg', 2, ['dish', 'barrel']) || build('violet', 2, ['dish', 'barrel']); S.fire(); return [r, S.kindOf(S.flow())];`)));
  await sleep(150); writeFileSync(OUT + 'box.png', await b.screenshot());
  console.log('rules:', JSON.stringify(await ev(`
    const cn = (x, y, s, c, d) => ({ x, y, s, c, d, opt: false }), two = [[0, 0], [1, 0]], I = S.IN;
    S.setCase(1);
    S.shape('violet', two, [cn(1, 0, 'N', 'galvanic', 'in'), cn(0, 0, 'N', 'pneuma', 'in'), cn(1, 0, 'E', 'charge', 'out'), cn(0, 0, 'W', 'charge', 'in')]); I.violet.gives = { galvanic: 'amount', pneuma: 'holds' };
    S.shape('amber', two, [cn(0, 0, 'W', 'charge', 'in'), cn(1, 0, 'N', 'pneuma', 'in'), cn(1, 0, 'E', 'charge', 'out')]); I.amber.gives = { pneuma: 'reach' };
    S.shape('egg', two, [cn(1, 0, 'S', 'od', 'in'), cn(1, 0, 'E', 'charge', 'out'), cn(0, 0, 'W', 'charge', 'in')]); I.egg.gives = { od: 'lasting' };
    S.shape('coil', two, [cn(0, 0, 'W', 'charge', 'in'), cn(1, 0, 'E', 'charge', 'out')]); I.coil.adds = 'amount';
    const M = (cx, cy, side) => S.mounts.findIndex((m) => m.cx === cx && m.cy === cy && m.side === side), say = () => S.report(S.flow());
    const out = {}; S.put('violet', 0, 0); S.put('amber', 2, 0); S.put('coil', 4, 0); S.put('tee', 6, 0); S.put('straight', 7, 0); S.put('straight', 8, 0); S.mount(M(8, 0, 'E'), 'barrel');
    out.unfed = say(); S.mount(M(1, 0, 'N'), 'pack'); out.series = say(); S.mount(M(3, 0, 'N'), 'pneuma'); out.bothFed = say();
    S.put('egg', 0, 1); for (const x of [2, 3, 4, 5]) S.put('straight', x, 1); S.put('elbow', 6, 1, 1); S.mount(M(1, 1, 'S'), 'od'); out.parallel = say(); out.wrong = S.flow().wrong.length;
    out.left = ['violet', 'coil'].map((k) => k + ' ' + I[k].bin.length); const was = S.placed[0].piece;
    out.dig = []; for (let n = 0; n < 4; n++) { S.dig('violet'); out.dig.push(S.topOf('violet') + ' ' + S.msg); }
    out.inUseKept = S.placed[0].piece === was && !I.violet.bin.includes(was);
    return out;`), null, 1));
  await sleep(200); writeFileSync(OUT + 'rules.png', await b.screenshot());
  console.log('errors:', b.errors.length ? b.errors.join(' | ') : 'none');
} finally { await b.close(); }
