// Pictures of the face desk (face-desk.html; SPEC 12.8, stage 2) in headless Chromium through `openBrowser`, the page
// worked by its own controls as a person would (clicks, a slider moved, a colour picked, text pasted), the face held
// still: one of the three; a made person; a part the fit rule refuses forced on, the page saying why; a light at one
// side and at the other; the relief alone; a skin step changed; a pasted recipe; a measure moved, where a build has
// one; the whole page at 1280 × 800, with what (if anything) is cut off or scrolls; and a person clicked in the row of
// a dozen, boxed, the row and the seed box as they were (checked), with a close-up of it. Its subjects are taken from
// the game's content as it stands (nothing here names a part, ramp, or measure), and list.txt says what each picture
// is, what was chosen for it, and what the page said; then what a face costs to draw a frame. Writes
// renders/desk/ (or the folder given). Exits non-zero on a page error (a throw, a logged error, a file that isn't
// there), something cut off, or a click in the row that changed the row or didn't box the one clicked.
//
//   npm run desk -w half-a-share [-- <folder>]

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
const out = resolve(process.argv[2] ?? resolve(root, 'renders/desk'));
mkdirSync(out, { recursive: true });

// `mpa`: a file that isn't there is a 404, not the page served in its place.
const server = await createServer({ root, logLevel: 'error', appType: 'mpa', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls.local[0];
const b = await openBrowser({ width: 1280, height: 800, name: 'half-a-share-desk', missingFiles: true });
const list = ['The face desk (npm run desk -w half-a-share), at 1280 × 800, worked by its own controls; the face held still (the "still" box).'];
let failed = false;

/**
 * The page's helpers: `row(name)` the row of controls named so; `click(label, name)` a button by its words, in that
 * row if named; `slide(name, v)` a slider by its name's start; `said()` the page's verdict and who it is, in words.
 */
const HELPERS = `(() => {
  const fd = document.querySelector('.fd');
  const row = (name) => [...fd.querySelectorAll('.row')].find((r) => r.querySelector('.name')?.textContent === name);
  window.dk = {
    row,
    click(label, name) {
      const within = name ? row(name) : fd;
      const b = [...within.querySelectorAll('button')].find((x) => x.textContent === label);
      if (!b) throw new Error('no button ' + label + (name ? ' in ' + name : ''));
      b.click();
    },
    slide(name, v) {
      const s = [...fd.querySelectorAll('.slider')].find((x) => x.querySelector('.name').textContent.startsWith(name));
      const i = s.querySelector('input');
      i.value = String(v);
      i.dispatchEvent(new Event('input'));
    },
    said: () => desk.who() + ' | ' + fd.querySelector('.verdict').innerText.replace(/\\n+/g, ' '),
  };
  return true;
})()`;

const page = (js) => b.evaluate(js);
async function shot(file, about) {
  await sleep(250);
  writeFileSync(resolve(out, file), await b.screenshot());
  list.push('', `${file}: ${about}`, `  the page says: ${await page('dk.said()')}`, `  recipe: ${await page('desk.text()')}`);
  console.log(file);
}

try {
  await b.goto(`${url}face-desk.html`);
  await b.waitFor('window.desk && document.querySelector(".fd canvas")');
  await page(HELPERS);
  await page(`document.querySelector('.fd .states input[type=checkbox]').click()`);

  // 1. One of the three: the content's first person.
  const first = await page('desk.content.people[0].label');
  await page(`dk.click(${JSON.stringify(first)})`);
  await shot('1-three.png', `${first}, by a torch 45° to the picture's left, 2 tiles off (the light the page opens with).`);

  // 2. A made person: the first seed from 1 whose person is none of the content's people.
  const seed = await page(`(() => { const named = desk.content.people.map((p) => JSON.stringify(p.recipe));
    for (let k = 1; k < 500; k++) if (!named.includes(JSON.stringify(desk.content.personFrom(String(k))))) return String(k); return '1'; })()`);
  await page(`(() => { const i = document.querySelector('.fd input[type=text]'); i.value = ${JSON.stringify(seed)}; i.dispatchEvent(new Event('change')); })()`);
  await shot('2-made.png', `the person from seed "${seed}" (the first seed from 1 who is none of the three), typed into the seed box; under it the row of a dozen from that seed, its own person first and boxed.`);

  // 3. A refused part forced on: the first choice the rule refuses on this face (else on the first person's).
  const refusedOn = `(() => { const c = desk.controls(); for (const p of c.parts) for (const x of p.choices) if (!x.on && x.refused.length) return [p.kind, x.id, x.refused.join('; ')];
    for (const x of c.marks.choices) if (!x.on && x.refused.length) return [c.marks.kind, x.id, x.refused.join('; ')]; return null; })()`;
  let forced = await page(refusedOn);
  let on = `seed "${seed}"'s person`;
  if (!forced) {
    await page(`dk.click(${JSON.stringify(first)})`);
    forced = await page(refusedOn);
    on = first;
  }
  if (forced) {
    await page(`dk.click(${JSON.stringify(forced[1])}, ${JSON.stringify(forced[0])})`);
    await shot('3-refused.png', `on ${on}, ${forced[0]} "${forced[1]}" clicked though the rule refuses it there (the first such choice on the page): ${forced[2]}.`);
  } else list.push('', `3-refused.png: not taken: the rule refuses nothing on seed "${seed}"'s person or on ${first}.`);

  // 4, 5. The light at one side and at the other, on the first person.
  await page(`dk.click(${JSON.stringify(first)})`);
  await page(`dk.slide('round the face', -90)`);
  await shot('4-light-left.png', `${first}, the torch at the picture's left (90°), 2 tiles off.`);
  await page(`dk.slide('round the face', 90)`);
  await shot('5-light-right.png', `${first}, the torch at the picture's right (90°), 2 tiles off.`);

  // 6. The relief alone.
  await page(`dk.click('relief alone')`);
  await shot('6-relief.png', `${first}, the relief alone: each pixel grey by how far it stands toward the viewer, nearest white.`);

  // 7. A skin step changed: the set's first colour, its first ramp, the step that paints most of the face, made darker
  // and redder by the step's colour picker.
  const [colour, ramp] = await page(`(() => { const c = Object.keys(desk.content.set.ramps)[0]; return [c, Object.keys(desk.content.set.ramps[c])[0]]; })()`);
  await page(`dk.click('paint alone')`);
  await page(`dk.click(${JSON.stringify(ramp)}, ${JSON.stringify(colour)})`);
  const step = await page(`(() => { const before = desk.picture(0); let best = null;
    for (const s of Object.keys(desk.ramp(${JSON.stringify(colour)}).steps)) {
      desk.setStep(${JSON.stringify(colour)}, s, [255, 0, 255]);
      const after = desk.picture(0); let n = 0; for (let i = 0; i < after.length; i += 4) if (after[i] !== before[i] || after[i + 1] !== before[i + 1]) n++;
      desk.putBack(${JSON.stringify(colour)});
      if (!best || n > best[1]) best = [s, n];
    } return best; })()`);
  const [was, now] = await page(`(() => { const rgb = desk.ramp(${JSON.stringify(colour)}).steps[${JSON.stringify(step[0])}].map(Math.round);
    const to = [rgb[0] * 0.8, rgb[1] * 0.55, rgb[2] * 0.5].map(Math.round);
    const hex = '#' + to.map((v) => v.toString(16).padStart(2, '0')).join('');
    const i = [...document.querySelectorAll('.fd .swatches label')].find((l) => l.title.endsWith(', step ' + ${JSON.stringify(step[0])}) && l.title.startsWith(${JSON.stringify(`${colour} ${ramp}`)})).querySelector('input');
    i.value = hex; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); return [rgb, to]; })()`);
  await shot('7-skin-step.png', `${first} in ${colour} "${ramp}" (the set's first colour, its first ramp), painted, its step "${step[0]}" (the one that paints the most of this face: ${step[1]} pixels) changed by its picker from [${was}] to [${now}]; the ramp's text shows the change.`);
  list.push(`  the ramp's text: ${await page(`desk.rampText(${JSON.stringify(colour)})`)}`);
  await page(`dk.click('put back')`);

  // 8. A pasted recipe: the next made person's, as text, into the recipe box and used.
  const pasted = await page(`(() => { const named = desk.content.people.map((p) => JSON.stringify(p.recipe));
    for (let k = Number(${JSON.stringify(seed)}) + 1; k < 600; k++) { const r = JSON.stringify(desk.content.personFrom(String(k))); if (!named.includes(r)) return [String(k), r]; } return null; })()`);
  await page(`dk.click('torch')`);
  await page(`(() => { const a = [...document.querySelectorAll('.fd textarea')].at(-1); a.value = ${JSON.stringify(pasted[1])}; dk.click('use this text'); })()`);
  await shot('8-pasted.png', `seed "${pasted[0]}"'s recipe pasted into the recipe box as text and used (the torch at the picture's right).`);

  // 9. A measure moved: the first build that has one, its first at the top of its range.
  const measure = await page(`(() => { const k = desk.content.set.kinds[0]; for (const [id, p] of Object.entries(desk.content.set.parts[k])) { const m = Object.entries(p.measures ?? {})[0]; if (m) return [k, id, m[0], m[1].range[1]]; } return null; })()`);
  if (measure) {
    await page(`dk.click(${JSON.stringify(measure[1])}, ${JSON.stringify(measure[0])})`);
    await page(`dk.slide(${JSON.stringify(measure[2])}, ${measure[3]})`);
    await shot('9-measure.png', `as 8-pasted, the ${measure[0]} made "${measure[1]}" (the first that has a measure), its "${measure[2]}" at the top of its range (${measure[3]}).`);
  } else list.push('', '9-measure.png: not taken: no build in the content has a measure.');

  // 10. The page at 1280 × 800: what is cut off, and whether anything scrolls.
  await page(`dk.click(${JSON.stringify(first)})`);
  const fits = await page(`(() => { const out = []; const d = document.documentElement;
    if (d.scrollWidth > innerWidth || d.scrollHeight > innerHeight) out.push('the page scrolls: ' + d.scrollWidth + ' × ' + d.scrollHeight);
    for (const c of document.querySelectorAll('.fd .col')) if (c.scrollHeight > c.clientHeight + 1) out.push('a column scrolls: ' + c.scrollHeight + ' of ' + c.clientHeight + ' px tall');
    for (const el of document.querySelectorAll('.fd button, .fd input, .fd select, .fd textarea, .fd canvas')) { const r = el.getBoundingClientRect();
      if (r.width && (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)) out.push('off the screen: ' + (el.textContent || el.title || el.tagName)); }
    return out; })()`);
  await shot('10-page.png', `the whole page at 1280 × 800 with ${first} on it: ${fits.length ? fits.join('; ') : 'nothing cut off, nothing scrolls'}.`);
  if (fits.length) failed = true;

  // 11. A person clicked in the row: the row's seeds, places, and sizes, and the seed box, the same after the click; the
  // one clicked alone boxed; the box gone once a control makes the face no longer theirs.
  await page(`(() => { const i = document.querySelector('.fd input[type=text]'); i.value = ${JSON.stringify(seed)}; i.dispatchEvent(new Event('change')); })()`);
  const rowNow = `(() => { const bs = [...document.querySelectorAll('.fd .dozen button')];
    return { seeds: bs.map((x) => x.textContent), boxes: bs.map((x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(','); }),
      picked: bs.flatMap((x, i) => (x.classList.contains('picked') ? [i] : [])), field: document.querySelector('.fd input[type=text]').value }; })()`;
  const before = await page(rowNow);
  const pick = 4;
  await page(`document.querySelectorAll('.fd .dozen button')[${pick}].click()`);
  const after = await page(rowNow);
  const rowFaults = [];
  if (JSON.stringify(after.seeds) !== JSON.stringify(before.seeds)) rowFaults.push(`the row's seeds changed: ${before.seeds} to ${after.seeds}`);
  if (JSON.stringify(after.boxes) !== JSON.stringify(before.boxes)) rowFaults.push("the row's places or sizes changed");
  if (JSON.stringify(after.picked) !== JSON.stringify([pick])) rowFaults.push(`boxed: ${after.picked.join(' ') || 'none'}, not only the one clicked (${pick})`);
  if (after.field !== before.field) rowFaults.push(`the seed box changed from "${before.field}" to "${after.field}"`);
  if (!(await page(`desk.who()`)).includes(`"${before.seeds[pick]}"`)) rowFaults.push(`the face is not seed "${before.seeds[pick]}"'s person`);
  const close = await page(`(() => { const r = document.querySelector('.fd .col > div').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height, scale: 3 }; })()`);
  await shot('11-row-picked.png', `the seed "${seed}" typed again, then the person from seed "${before.seeds[pick]}" clicked in its row (the fifth): shown on the desk and boxed; the row was ${before.seeds.join(' ')} before the click and ${after.seeds.join(' ')} after, in the same places at the same sizes; the seed box still "${after.field}"${rowFaults.length ? `; FAULTS: ${rowFaults.join('; ')}` : ''}.`);
  const { data } = await b.send('Page.captureScreenshot', { format: 'png', clip: close });
  writeFileSync(resolve(out, '11-row-close.png'), Buffer.from(data, 'base64'));
  list.push('', `11-row-close.png: the people and the row of 11-row-picked.png, close up (×3).`);
  console.log('11-row-close.png');
  await page(`(() => { const r = [...document.querySelectorAll('.fd .row')].find((x) => x.querySelector('button.on') && Object.keys(desk.content.set.ramps).includes(x.querySelector('.name')?.textContent));
    [...r.querySelectorAll('button')].find((x) => !x.classList.contains('on')).click(); })()`);
  const changed = await page(rowNow);
  if (changed.picked.length) rowFaults.push(`a colour changed, and still boxed: ${changed.picked.join(' ')}`);
  if (JSON.stringify(changed.seeds) !== JSON.stringify(before.seeds)) rowFaults.push("a colour changed, and the row's seeds changed");
  list.push(`  then a colour changed by its button: ${changed.picked.length ? 'still boxed' : 'the box gone'}, the row ${JSON.stringify(changed.seeds) === JSON.stringify(before.seeds) ? 'unchanged' : 'changed'}; the page says: ${await page('desk.who()')}`);
  if (rowFaults.length) {
    failed = true;
    list.push(`  FAULTS: ${rowFaults.join('; ')}`);
  }

  // What a face costs to draw a frame, moving: the model's picture for each view, the median of 5 runs of 200 frames.
  const cost = await page(`(() => { const out = {}; desk.still = false;
    for (const v of ['paint', 'relief', ...desk.content.lights.map((l) => l.id)]) { desk.view = v; const runs = [];
      for (let r = 0; r < 5; r++) { const t0 = performance.now(); for (let k = 0; k < 200; k++) desk.picture(k * 16.7); runs.push((performance.now() - t0) / 200); }
      out[v] = runs.sort((a, c) => a - c)[2].toFixed(3); } return out; })()`);
  list.push('', `What a face costs to draw, moving (desk.picture, ms a frame, median of 5 runs of 200 frames): ${Object.entries(cost).map(([v, ms]) => `${v} ${ms}`).join(', ')}.`);
  console.log('cost', cost);
} finally {
  await b.close();
  await server.close();
}

if (b.errors.length) {
  failed = true;
  list.push('', 'Page errors:', ...b.errors.map((e) => `  ${String(e).split('\n')[0]}`));
}
writeFileSync(resolve(out, 'list.txt'), `${list.join('\n')}\n`);
console.log(failed ? `failed: ${b.errors.length} page errors, see list.txt` : `${list.filter((l) => /^\d+-.*\.png: /.test(l) && !l.includes('not taken')).length} pictures, no errors`);
process.exit(failed ? 1 : 0);
