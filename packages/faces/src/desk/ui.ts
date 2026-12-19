// The face desk's page (`openDesk`): the controls in two columns at the left (the game's people and a seed's, the
// parts, the marks, the colours, the measures, the state, the light, each colour's steps, the recipe as text), and the
// face at the right, enlarged by the most whole multiple that fits and at the size the game plays it, on the ground
// the game's faces are seen on, with what the fit rule refuses and what keeps it from being whole under it. The
// page is drawn by hand on the DOM, no library; what is on it is the model's (`FaceDesk`). The face is drawn every
// frame while it moves, once a change while held still.

import type { FaceDeskContent } from './content.ts';
import { FaceDesk, PAINT, RELIEF } from './desk.ts';
import { STYLE } from './style.ts';

type Attrs = Record<string, string | number | boolean | ((e: Event) => void)>;

/** A DOM element: attributes (`on*` are listeners, booleans are properties), then children. */
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (typeof v === 'boolean') (el as unknown as Record<string, boolean>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const kid of kids) if (kid !== null) el.append(kid);
  return el;
}

const button = (label: string, onclick: () => void, cls = '', title = '') => h('button', { type: 'button', onclick, ...(cls ? { class: cls } : {}), ...(title ? { title } : {}) }, label);

const hex = (rgb: readonly number[]) => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
const unhex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));

/** Degrees round the face in words. */
const aroundWords = (d: number) => (d === 0 ? 'in front' : Math.abs(d) === 180 ? 'behind' : `${Math.abs(d)}° ${d < 0 ? 'left' : 'right'}`);

/** A canvas the face's size, shown at `scale` screen pixels an art pixel. */
function canvasOf(w: number, hgt: number, scale: number): HTMLCanvasElement {
  const c = h('canvas', { width: w, height: hgt });
  c.style.width = `${w * scale}px`;
  c.style.height = `${hgt * scale}px`;
  return c;
}

function put(c: HTMLCanvasElement, rgba: Uint8ClampedArray): void {
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), c.width, c.height), 0, 0);
}

function copyOut(text: string, area: HTMLTextAreaElement): void {
  area.select();
  navigator.clipboard?.writeText(text).catch(() => undefined);
}

/**
 * Opens the face desk for a game's content in `root` (the page's body, say). The face starts as the page's address
 * names it, else the game's first person; changed colours are kept in the browser under `<slug>/face-desk`.
 */
export function openDesk(root: HTMLElement, content: FaceDeskContent): FaceDesk {
  const desk = new FaceDesk(content);
  const { w, h: ht } = content.set;
  const key = `${content.slug}/face-desk`;
  try {
    const kept = localStorage.getItem(key);
    if (kept) desk.takeEdits(JSON.parse(kept));
  } catch {
    // Nothing kept, or no storage: the game's colours.
  }
  if (location.hash) desk.goTo(location.hash);

  if (!document.getElementById('face-desk-style')) document.head.append(h('style', { id: 'face-desk-style' }, STYLE));
  const page = h('div', { class: 'fd' });
  page.style.setProperty('--ground', content.ground);
  root.append(page);

  let dirty = true;
  let rampColour = Object.keys(content.set.ramps)[0] ?? '';
  const said = { recipe: '', ramp: '' };

  const who = h('span', { class: 'who' });
  const cost = h('span', { class: 'cost' });
  page.append(h('header', { class: 'top' }, h('h1', {}, `${content.title}: the face desk`), who, cost));

  /** The page's parts, each drawn again from the desk at every change. */
  const sections: { el: HTMLElement; draw: (el: HTMLElement) => void }[] = [];
  const add = (draw: (el: HTMLElement) => void) => {
    const el = h('div');
    sections.push({ el, draw });
    return el;
  };

  /** After any change: every section drawn again but `except` (the one being worked, so a drag or a picker isn't lost). */
  const refresh = (except?: HTMLElement) => {
    for (const s of sections) if (s.el !== except) s.draw(s.el);
    who.textContent = desk.who();
    const address = `#${desk.address()}`;
    if (location.hash !== address) history.replaceState(null, '', address);
    dirty = true;
  };
  const keep = () => {
    try {
      localStorage.setItem(key, JSON.stringify(desk.edits()));
    } catch {
      // No storage: the changes last as long as the page.
    }
  };

  // The left column: who, and what they are made of. Whose face is shown exactly as they are is boxed.
  const people = add((el) => {
    const shown = desk.shown();
    const seed = h('input', { type: 'text', value: desk.seed, size: 8, title: 'A seed: its person', onchange: () => (desk.fromSeed(seed.value.trim() || '1'), refresh()) });
    const dozen = h(
      'div',
      { class: 'dozen' },
      ...desk.dozen().map((p) => {
        const c = canvasOf(w, ht, 1);
        put(c, p.rgba);
        return h('button', { type: 'button', ...(shown.seed === p.seed ? { class: 'picked' } : {}), title: `the person from seed "${p.seed}"`, onclick: () => (desk.fromRow(p.seed), refresh()) }, c, p.seed);
      }),
    );
    el.replaceChildren(
      h('h2', {}, 'People'),
      h('div', { class: 'row' }, ...content.people.map((p) => button(p.label, () => (desk.person(p.id), refresh()), shown.person === p.id ? 'picked' : ''))),
      h('div', { class: 'row' }, h('span', { class: 'name' }, 'seed'), seed, button('roll', () => (desk.fromSeed(String(Math.floor(Math.random() * 1e6))), refresh()), '', 'A seed at random'), h('span', { class: 'note' }, 'its person and the next:')),
      dozen,
    );
  });
  const parts = add((el) => {
    const c = desk.controls();
    const chip = (kind: string, choice: { id: string; on: boolean; refused: string[] }, pick: () => void) =>
      button(choice.id, pick, `${choice.on ? 'on ' : ''}${choice.refused.length ? 'refused' : ''}`, choice.refused.length ? `the rule refuses it: ${choice.refused.join('; ')}` : `${kind} ${choice.id}`);
    el.replaceChildren(
      h('h2', {}, 'Parts', h('span', { class: 'note' }, ' (dashed red: the rule refuses it here; click it all the same to see why)')),
      ...c.parts.map(({ kind, choices }, i) =>
        h(
          'div',
          { class: 'row' },
          h('span', { class: 'name', title: kind }, kind),
          i === 0 ? null : button('none', () => (desk.choose(kind, null), refresh()), choices.some((x) => x.on) ? '' : 'on'),
          ...choices.map((x) => chip(kind, x, () => (desk.choose(kind, x.id), refresh()))),
        ),
      ),
      h('div', { class: 'row' }, h('span', { class: 'name', title: c.marks.kind }, c.marks.kind), ...c.marks.choices.map((x) => chip(c.marks.kind, x, () => (desk.mark(x.id, !x.on), refresh())))),
    );
  });

  // Colours and measures under the parts; then the middle column: state, light, steps, text.
  const colours = add((el) => {
    el.replaceChildren(
      h('h2', {}, 'Colours'),
      ...desk.controls().colours.map(({ colour, choices }) =>
        h('div', { class: 'row' }, h('span', { class: 'name', title: colour }, colour), ...choices.map((x) => button(x.id, () => (desk.colour(colour, x.id), refresh()), x.on ? 'on' : ''))),
      ),
    );
  });
  const measures = add((el) => {
    const ms = desk.controls().measures;
    el.replaceChildren(
      h('h2', {}, 'Measures', h('span', { class: 'note' }, ' (whole pixels; the pick draws from the range in brackets)')),
      ...(ms.length
        ? ms.map((m) => {
            const out = h('output', {}, String(m.value));
            const input = h('input', {
              type: 'range',
              min: m.range[0],
              max: m.range[1],
              step: 1,
              value: m.value,
              oninput: () => {
                desk.measure(m.name, Number(input.value));
                out.textContent = input.value;
                refresh(measures);
              },
            });
            return h('div', { class: 'slider measure' }, h('span', { class: 'name', title: m.name }, `${m.name} ${m.range[0]}..${m.range[1]}${m.pick ? ` [${m.pick[0]}..${m.pick[1]}]` : ''}`), input, out);
          })
        : [h('p', { class: 'note' }, 'This build has no measures.')]),
    );
  });
  const state = add((el) => {
    el.replaceChildren(
      h('h2', {}, 'State'),
      h(
        'div',
        { class: 'states' },
        ...content.states.map((s) => {
          const sel = h('select', { onchange: () => ((desk.state = { ...desk.state, [s.id]: sel.value }), (dirty = true)) }, ...s.options.map((o) => h('option', { value: o.id, selected: desk.state[s.id] === o.id }, o.label)));
          return h('label', {}, s.label, sel);
        }),
        h('label', {}, 'still', h('input', { type: 'checkbox', checked: desk.still, onchange: (e: Event) => ((desk.still = (e.target as HTMLInputElement).checked), (dirty = true)), title: 'Held still: no blink, glance, or speech' })),
      ),
    );
  });
  const light = add((el) => {
    const views = [{ id: PAINT, label: 'paint alone' }, ...content.lights, { id: RELIEF, label: 'relief alone' }];
    const slider = (name: string, min: number, max: number, step: number, value: number, words: (v: number) => string, set: (v: number) => void) => {
      const out = h('output', {}, words(value));
      const input = h('input', { type: 'range', min, max, step, value, oninput: () => (set(Number(input.value)), (out.textContent = words(Number(input.value))), (dirty = true)) });
      return h('div', { class: 'slider' }, h('span', { class: 'name' }, name), input, out);
    };
    const f = content.far;
    el.replaceChildren(
      h('h2', {}, 'Light'),
      h('div', { class: 'row' }, ...views.map((v) => button(v.label, () => ((desk.view = v.id), refresh()), desk.view === v.id ? 'on' : ''))),
      slider('round the face', -180, 180, 15, desk.around, aroundWords, (v) => (desk.around = v)),
      slider(`how far (${f.unit})`, f.least, f.most, f.step, desk.far, String, (v) => (desk.far = v)),
    );
  });
  const steps = add((el) => {
    const rows = Object.keys(content.set.ramps).map((colour) => {
      const r = desk.ramp(colour);
      if (!r) return h('div', { class: 'row' }, h('span', { class: 'name' }, colour), h('span', { class: 'note' }, 'none on this face'));
      return h(
        'div',
        { class: 'row' },
        h('span', { class: 'name wide' }, `${colour} ${r.id}`),
        h(
          'div',
          { class: 'swatches' },
          ...Object.entries(r.steps).map(([step, rgb]) =>
            h(
              'label',
              { class: r.changed.includes(step) ? 'changed' : '', title: `${colour} ${r.id}, step ${step}` },
              h('input', { type: 'color', value: hex(rgb), oninput: (e: Event) => (desk.setStep(colour, step, unhex((e.target as HTMLInputElement).value)), keep(), (rampColour = colour), refresh(steps)), onchange: () => refresh() }),
              step,
            ),
          ),
        ),
      );
    });
    el.replaceChildren(h('h2', {}, 'Steps of the colours', h('span', { class: 'note' }, " (the face's own ramps; changes kept in this browser)")), ...rows);
  });
  const rampBox = add((el) => {
    const area = h('textarea', { rows: 3, spellcheck: false });
    area.value = desk.rampText(rampColour);
    area.addEventListener('input', () => {
      said.ramp = desk.pasteRamp(rampColour, area.value) ?? '';
      if (!said.ramp) keep();
      refresh(rampBox);
      el.querySelector('.said')!.textContent = said.ramp;
    });
    const r = desk.ramp(rampColour);
    el.replaceChildren(
      h(
        'div',
        { class: 'row' },
        h('span', { class: 'name' }, 'ramp text'),
        ...Object.keys(content.set.ramps).map((c) => button(c, () => ((rampColour = c), (said.ramp = ''), refresh()), c === rampColour ? 'on' : '')),
        button('copy', () => copyOut(area.value, area)),
        button('put back', () => (desk.putBack(rampColour), keep(), (said.ramp = ''), refresh()), '', "This ramp as the game's content has it"),
      ),
      area,
      h('div', { class: 'said' }, said.ramp),
      h('div', { class: 'note' }, r ? (r.changed.length ? `${rampColour} ${r.id}: changed on the desk at ${r.changed.join(' ')}` : `${rampColour} ${r.id}: as the game has it`) : `no ${rampColour} on this face`),
    );
  });
  const recipe = add((el) => {
    const area = h('textarea', { rows: 4, spellcheck: false });
    area.value = desk.text();
    el.replaceChildren(
      h('div', { class: 'row' }, h('h2', {}, 'Recipe'), button('copy', () => copyOut(area.value, area)), button('use this text', () => ((said.recipe = desk.paste(area.value) ?? ''), refresh())), h('span', { class: 'note' }, '(a recipe or a desk link; the address holds it too)')),
      area,
      h('div', { class: 'said' }, said.recipe),
    );
  });
  const left = h('div', { class: 'col' }, people, parts, colours, measures);
  const middle = h('div', { class: 'col' }, state, light, steps, rampBox, recipe);

  // The face, and what is wrong with it.
  const verdict = add((el) => {
    const v = desk.verdict();
    el.replaceChildren(
      ...(v.refused.length ? [h('p', { class: 'no' }, 'The fit rule refuses this face:'), ...v.refused.map((s) => h('p', { class: 'no' }, `– ${s}`))] : [h('p', { class: 'ok' }, 'The fit rule allows this face.')]),
      ...(v.faults.length ? [h('p', { class: 'fault' }, 'It is not a whole face:'), ...v.faults.map((s) => h('p', { class: 'fault' }, `– ${s}`))] : [h('p', { class: 'ok' }, 'It is a whole face.')]),
    );
  });
  verdict.className = 'verdict';
  const pictures = h('div', { class: 'pictures' });
  const caption = h('div', { class: 'note' });
  const face = h('div', { class: 'face' }, pictures, caption, verdict);
  page.append(left, middle, face);

  let big = canvasOf(w, ht, 1);
  const played = canvasOf(w, ht, content.played);
  /** The most whole multiple of the face that fits beside the played size and above the words. */
  const fit = () => {
    const room = face.getBoundingClientRect();
    const scale = Math.max(1, Math.floor(Math.min((room.width - 24 - 12 - 28 - w * content.played) / w, (room.height - 20 - 200) / ht)));
    big = canvasOf(w, ht, scale);
    pictures.replaceChildren(h('div', { class: 'frame' }, big), h('div', { class: 'frame' }, played));
    caption.textContent = `×${scale}, and ×${content.played} as the game plays it; ${w} × ${ht} art pixels.`;
    dirty = true;
  };
  addEventListener('resize', fit);
  addEventListener('hashchange', () => {
    if (location.hash !== `#${desk.address()}` && desk.goTo(location.hash)) refresh();
  });
  refresh();
  fit();

  const t0 = performance.now();
  let spent = 0;
  let frames = 0;
  const frame = (now: number) => {
    if (dirty || !desk.still) {
      const a = performance.now();
      const rgba = desk.picture(now - t0);
      put(big, rgba);
      put(played, rgba);
      spent += performance.now() - a;
      frames++;
      dirty = false;
      if (frames % 30 === 0) {
        cost.textContent = `${(spent / frames).toFixed(2)} ms a frame to draw the face`;
        spent = 0;
        frames = 0;
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return desk;
}
