// The lender's application (SPEC 4.5, 18.6): the run's setup as a loan form. Part A is the applicant,
// Part B the sector, Part C the terms (further credit and its rates, SPEC 7.3), Part D help (the shipper's slip
// with the first job, or skip it). "Sign here" at the top takes the preset at once; the bottom submits the form as
// filled in. The sector's reference (the seed) and the form's code are shown together so a setup can be
// passed on. The UI only builds a Setup; the platform remembers it and starts the run.

import { say } from '../content/text/text.ts';
import { BACKGROUNDS } from '../content/start.ts';
import { SECTOR_OPTIONS, TERMS_OPTIONS, isPreset, presetSetup, sectorFromCode, setupCode, withHelp, type Background, type Setup } from '../sim/setup.ts';

export interface SetupForm {
  root: HTMLElement;
  close(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

export function openSetupForm(host: HTMLElement, initial: Setup, o: { freshSeed(): string; sign(setup: Setup): void }): SetupForm {
  const form: Setup = withHelp(JSON.parse(JSON.stringify(initial)) as Setup);
  const root = el('div', 'paper-screen', host);
  const sheet = el('form', 'sheet application', root);
  sheet.addEventListener('submit', (e) => e.preventDefault());

  const head = el('div', 'sheet-head', sheet);
  el('h1', '', head, say('form.title'));
  el('p', 'to', head, say('form.to'));
  const quick = el('div', 'sign-here', head);
  const signHere = el('button', 'sign', quick, say('form.signHere'));
  signHere.type = 'button';
  el('span', 'note', quick, say('form.signHereNote'));
  const stamp = el('div', 'stamp-mark', head);

  const radios = <T extends string | number>(parent: HTMLElement, name: string, options: readonly T[], label: (v: T) => string, note: (v: T) => string, get: () => T, put: (v: T) => void) => {
    const box = el('div', 'choices', parent);
    for (const v of options) {
      const row = el('label', 'choice', box);
      const input = el('input', '', row);
      input.type = 'radio';
      input.name = name;
      input.checked = get() === v;
      input.addEventListener('change', () => {
        put(v);
        refresh();
      });
      el('span', 'tick-label', row, label(v));
      el('span', 'note', row, note(v));
    }
    return box;
  };
  const field = (parent: HTMLElement, label: string) => {
    const f = el('div', 'field', parent);
    el('div', 'label', f, label);
    return f;
  };

  // Part A: the applicant.
  const a = el('fieldset', 'part', sheet);
  el('legend', '', a, say('form.partA'));
  const nameIn = el('input', 'line', field(a, say('form.name')));
  nameIn.placeholder = say('form.namePh');
  nameIn.value = form.applicant.name;
  nameIn.maxLength = 40;
  nameIn.addEventListener('input', () => (form.applicant.name = nameIn.value));
  const bgs = Object.keys(BACKGROUNDS) as Background[];
  radios(field(a, say('form.background')), 'background', bgs, (v) => say(`background.${v}`), (v) => say(`background.${v}.note`), () => form.applicant.background, (v) => (form.applicant.background = v));
  const shipF = field(a, say('form.shipName'));
  const shipIn = el('input', 'line', shipF);
  shipIn.placeholder = say('form.shipNamePh');
  shipIn.value = form.applicant.shipName;
  shipIn.maxLength = 32;
  shipIn.addEventListener('input', () => (form.applicant.shipName = shipIn.value));
  el('div', 'note', shipF, say('form.shipNameNote'));
  radios(field(a, say('form.class')), 'class', ['dray', 'whippet', 'bullock'] as const, (v) => say(`class.${v}`), (v) => say(`class.${v}.note`), () => form.applicant.shipClass, (v) => (form.applicant.shipClass = v));

  // Part B: the sector.
  const b = el('fieldset', 'part', sheet);
  el('legend', '', b, say('form.partB'));
  const seedF = field(b, say('form.seed'));
  const seedRow = el('div', 'seed-row', seedF);
  const seedIn = el('input', 'line seed', seedRow);
  seedIn.value = form.seed;
  seedIn.maxLength = 24;
  seedIn.spellcheck = false;
  seedIn.addEventListener('input', () => {
    form.seed = seedIn.value.trim() || form.seed;
    refresh();
  });
  const another = el('button', 'small', seedRow, say('form.newSeed'));
  another.type = 'button';
  another.addEventListener('click', () => {
    form.seed = o.freshSeed();
    seedIn.value = form.seed;
    refresh();
  });
  el('span', 'label inline', seedRow, say('form.code'));
  const codeIn = el('input', 'line code', seedRow);
  codeIn.maxLength = 6;
  codeIn.spellcheck = false;
  codeIn.addEventListener('change', () => {
    const sector = sectorFromCode(codeIn.value);
    if (sector) {
      form.sector = sector;
      rebuild();
    }
    refresh();
  });
  el('div', 'note', seedF, say('form.codeNote'));
  const sectorBox = el('div', 'sector-options', b);
  const rebuild = () => {
    sectorBox.replaceChildren();
    radios(field(sectorBox, say('form.size')), 'size', SECTOR_OPTIONS.size, (v) => say(`option.size.${v}`), () => '', () => form.sector.size, (v) => (form.sector.size = v));
    radios(field(sectorBox, say('form.settled')), 'settled', SECTOR_OPTIONS.settled, (v) => say(`option.settled.${v}`), () => '', () => form.sector.settled, (v) => (form.sector.settled = v));
    radios(field(sectorBox, say('form.years')), 'years', SECTOR_OPTIONS.years, (v) => say(`option.years.${v}`), () => '', () => form.sector.years as 100 | 200 | 300, (v) => (form.sector.years = v));
    radios(field(sectorBox, say('form.temper')), 'temper', SECTOR_OPTIONS.temper, (v) => say(`option.temper.${v}`), () => '', () => form.sector.temper, (v) => (form.sector.temper = v));
    radios(field(sectorBox, say('form.start')), 'start', SECTOR_OPTIONS.start, (v) => say(`option.start.${v}`), () => '', () => form.sector.start, (v) => (form.sector.start = v));
  };
  rebuild();

  // Part C: the terms. Each choice is a switch or a multiplier on numbers marked tuning (SPEC 4.5); off the usual, the run is custom.
  const tm = el('fieldset', 'part', sheet);
  el('legend', '', tm, say('form.partTerms'));
  radios(field(tm, say('form.credit')), 'credit', ['on', 'off'] as const, (v) => say(v === 'on' ? 'form.creditOn' : 'form.creditOff'), (v) => say(v === 'on' ? 'form.creditOn.note' : 'form.creditOff.note'), () => (form.terms.credit ? 'on' : 'off'), (v) => (form.terms = { ...form.terms, credit: v === 'on' }));
  radios(field(tm, say('form.rates')), 'rates', TERMS_OPTIONS.rates, (v) => say(`option.rates.${v}`), () => '', () => form.terms.rates, (v) => (form.terms = { ...form.terms, rates: v }));

  // Part D: help. Skipping the slip keeps the first job; it changes no number, so the form stays the usual.
  const c = el('fieldset', 'part', sheet);
  el('legend', '', c, say('form.partC'));
  radios(field(c, say('form.slip')), 'slip', ['on', 'off'] as const, (v) => say(v === 'on' ? 'form.slipOn' : 'form.slipOff'), (v) => say(v === 'on' ? 'form.slipOn.note' : 'form.slipOff.note'), () => (form.help.slip ? 'on' : 'off'), (v) => (form.help = { slip: v === 'on' }));

  const foot = el('div', 'sheet-foot', sheet);
  const submit = el('button', 'sign', foot, say('form.submit'));
  submit.type = 'button';
  el('p', 'note', foot, say('form.footer'));

  const refresh = () => {
    codeIn.value = setupCode(form);
    const preset = isPreset(form);
    stamp.textContent = say(preset ? 'form.usual' : 'form.custom');
    stamp.title = preset ? '' : say('form.customNote');
    stamp.classList.toggle('custom', !preset);
  };
  refresh();

  signHere.addEventListener('click', () => {
    const p = presetSetup(form.seed);
    p.applicant.name = form.applicant.name;
    p.help = { ...form.help };
    o.sign(p);
  });
  submit.addEventListener('click', () => o.sign(JSON.parse(JSON.stringify(form)) as Setup));

  return { root, close: () => root.remove() };
}
