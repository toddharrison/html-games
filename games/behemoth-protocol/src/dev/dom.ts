/** Small DOM helpers for the dev console and the mission builder. */

export type Attrs = Record<string, string | number | boolean | ((e: Event) => void)>;

/** A DOM element: attributes (`on*` = listeners), then children. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (typeof v === 'boolean') (el as unknown as Record<string, boolean>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const kid of kids) if (kid !== null) el.append(kid);
  return el;
}

export function select(options: readonly (string | readonly [value: string, label: string])[], value = ''): HTMLSelectElement {
  const s = h('select');
  for (const o of options) {
    const [v, label] = typeof o === 'string' ? [o, o] : o;
    s.append(h('option', { value: v }, label));
  }
  // An unknown value (or none given) leaves the first option selected.
  if (options.some((o) => (typeof o === 'string' ? o : o[0]) === value)) s.value = value;
  return s;
}

export function button(label: string, onclick: () => void, title = ''): HTMLButtonElement {
  return h('button', { type: 'button', onclick, ...(title ? { title } : {}) }, label);
}

export function checkbox(label: string, onchange: (on: boolean) => void): { box: HTMLInputElement; el: HTMLLabelElement } {
  const box = h('input', { type: 'checkbox', onchange: () => onchange(box.checked) });
  return { box, el: h('label', {}, box, label) };
}

export function num(value: number, step = 1, min?: number): HTMLInputElement {
  return h('input', { type: 'number', value, step, ...(min !== undefined ? { min } : {}) });
}

export function section(title: string, open: boolean, ...kids: Node[]): HTMLDetailsElement {
  return h('details', open ? { open: true } : {}, h('summary', {}, title), ...kids);
}

export const row = (...kids: (Node | string)[]) => h('div', { class: 'row' }, ...kids);
