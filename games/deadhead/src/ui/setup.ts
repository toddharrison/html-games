// The lender's application (SPEC 4.5, 18.6): the run's setup as a loan form. Part A is the applicant, Part B the
// ship, Part C the sector, Part D the terms (the mode, further credit and its rates, SPEC 7.3), Part E help (the
// shipper's slip with the first job, or skip it), F trouble and G after the last captain once unlocked. "Sign as
// printed" at the top is the quick start, for a form nobody has touched; "Sign form" at the foot signs it as
// filled in. The sector's reference (the seed) and the form's code are shown together so a setup can be
// passed on. The UI only builds a Setup; the platform remembers it and starts the run.

import { say } from '../content/text/text.ts';
import { BACKGROUNDS, OPEN_BACKGROUNDS } from '../content/start.ts';
import type { OwnClass } from '../content/ships/classes.ts';
import { SECTOR_OPTIONS, TERMS_OPTIONS, asPrinted, isPreset, presetSetup, sectorFromCode, setupCode, withHelp, type Background, type Setup } from '../sim/setup.ts';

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

/** What the register (SPEC 16) opens on the form: the unlocks earned, runs before, and whether the last run's sector can be rolled on. */
interface FormLegacy {
  unlocks: readonly string[];
  runs: number;
  same: boolean;
}

export function openSetupForm(host: HTMLElement, initial: Setup, o: { freshSeed(): string; sign(setup: Setup): void; legacy?: FormLegacy; register?(): void; version?: string }): SetupForm {
  const form: Setup = withHelp(JSON.parse(JSON.stringify(initial)) as Setup);
  const legacy: FormLegacy = o.legacy ?? { unlocks: [], runs: 0, same: false };
  const has = (u: string) => legacy.unlocks.includes(u);
  // What isn't unlocked isn't on the form (SPEC 16.2): a remembered form falls back to the open lines.
  if (!(OPEN_BACKGROUNDS as readonly string[]).includes(form.applicant.background) && !has(`bg.${form.applicant.background}`)) form.applicant.background = 'mechanic';
  if (form.applicant.shipClass === 'bullock' && !has('class.bullock')) form.applicant.shipClass = 'dray';
  if (form.terms.mortgage === 'crushing' && !has('terms.crushing')) form.terms.mortgage = 'usual';
  if (form.trouble.pirates === 'many' && !has('trouble.many')) form.trouble.pirates = 'some';
  if (form.again === 'same' && !legacy.same) form.again = 'fresh';
  const root = el('div', 'paper-screen', host);
  const sheet = el('form', 'sheet application', root);
  sheet.addEventListener('submit', (e) => e.preventDefault());

  const head = el('div', 'sheet-head', sheet);
  // The form's edition in small print at its corner, as printed forms carry it: the game's version (SPEC 4.5, 18.6).
  if (o.version) el('div', 'form-edition', head, say('form.edition', { version: o.version }));
  el('h1', '', head, say('form.title'));
  el('p', 'to', head, say('form.to'));
  // The quick start (SPEC 4.5): signed from the top only while nothing on the form is filled in or changed.
  // The button sits on its signature line, as at the foot, and gives way to the scrawl written there.
  const quick = el('div', 'sign-here', head);
  const quickLine = el('div', 'sig-line', quick);
  const signHere = el('button', 'sign on-line', quickLine, say('form.signHere'));
  signHere.type = 'button';
  const quickNote = el('span', 'note', quick, say('form.signHereNote'));
  const stamp = el('div', 'stamp-mark', head);
  if (o.register) {
    const reg = el('button', 'small register-link', head, say('form.register', { n: legacy.runs }));
    reg.type = 'button';
    reg.addEventListener('click', () => o.register!());
  }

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
  // The captain's names, first and last (the game keeps them apart); either left blank, the port names it.
  const names = el('div', 'field-row', a);
  for (const part of ['given', 'family'] as const) {
    const input = el('input', 'line', field(names, say(`form.${part}`)));
    input.placeholder = say('form.namePh');
    input.value = form.applicant[part];
    input.maxLength = 24;
    input.addEventListener('input', () => {
      form.applicant[part] = input.value;
      refresh();
    });
  }
  const bgs = (Object.keys(BACKGROUNDS) as Background[]).filter((b) => (OPEN_BACKGROUNDS as readonly string[]).includes(b) || has(`bg.${b}`));
  radios(field(a, say('form.background')), 'background', bgs, (v) => say(`background.${v}`), (v) => say(`background.${v}.note`), () => form.applicant.background, (v) => (form.applicant.background = v));

  // Part B: the ship (SPEC 4.5): her name and her class, apart from the one who'll command her.
  const sp = el('fieldset', 'part', sheet);
  el('legend', '', sp, say('form.partShip'));
  const shipF = field(sp, say('form.shipName'));
  const shipIn = el('input', 'line', shipF);
  shipIn.placeholder = say('form.shipNamePh');
  shipIn.value = form.applicant.shipName;
  shipIn.maxLength = 32;
  shipIn.addEventListener('input', () => {
    form.applicant.shipName = shipIn.value;
    refresh();
  });
  el('div', 'note', shipF, say('form.shipNameNote'));
  radios(field(sp, say('form.class')), 'class', FORM_CLASSES.filter((c) => c !== 'bullock' || has('class.bullock')), (v) => say(`class.${v}`), (v) => say(`class.${v}.note`), () => form.applicant.shipClass, (v) => (form.applicant.shipClass = v));

  // Part C: the sector.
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
    radios(field(sectorBox, say('form.size')), 'size', SECTOR_OPTIONS.size, (v) => say(`option.size.${v}`), (v) => say(`option.size.${v}.note`), () => form.sector.size, (v) => (form.sector.size = v));
    radios(field(sectorBox, say('form.settled')), 'settled', SECTOR_OPTIONS.settled, (v) => say(`option.settled.${v}`), (v) => say(`option.settled.${v}.note`), () => form.sector.settled, (v) => (form.sector.settled = v));
    radios(field(sectorBox, say('form.years')), 'years', SECTOR_OPTIONS.years, (v) => say(`option.years.${v}`), (v) => say(`option.years.${v}.note`), () => form.sector.years as 100 | 200 | 300, (v) => (form.sector.years = v));
    radios(field(sectorBox, say('form.temper')), 'temper', SECTOR_OPTIONS.temper, (v) => say(`option.temper.${v}`), (v) => say(`option.temper.${v}.note`), () => form.sector.temper, (v) => (form.sector.temper = v));
    radios(field(sectorBox, say('form.start')), 'start', SECTOR_OPTIONS.start, (v) => say(`option.start.${v}`), (v) => say(`option.start.${v}.note`), () => form.sector.start, (v) => (form.sector.start = v));
  };
  rebuild();

  // Part C: the terms. Each choice is a switch or a multiplier on numbers marked tuning (SPEC 4.5); off the usual, the run is custom.
  const tm = el('fieldset', 'part', sheet);
  el('legend', '', tm, say('form.partTerms'));
  // The mode (SPEC 4.4, M5b): an end condition and its mortgage.
  radios(field(tm, say('form.mode')), 'mode', ['free', 'openSky'] as const, (v) => say(`mode.${v}`), (v) => say(`mode.${v}.note`), () => form.mode, (v) => (form.mode = v));
  if (has('terms.crushing')) radios(field(tm, say('form.mortgage')), 'mortgage', ['usual', 'crushing'] as const, (v) => say(`option.mortgage.${v}`), (v) => say(`option.mortgage.${v}.note`), () => form.terms.mortgage, (v) => (form.terms = { ...form.terms, mortgage: v }));
  radios(field(tm, say('form.credit')), 'credit', ['on', 'off'] as const, (v) => say(v === 'on' ? 'form.creditOn' : 'form.creditOff'), (v) => say(v === 'on' ? 'form.creditOn.note' : 'form.creditOff.note'), () => (form.terms.credit ? 'on' : 'off'), (v) => (form.terms = { ...form.terms, credit: v === 'on' }));
  radios(field(tm, say('form.rates')), 'rates', TERMS_OPTIONS.rates, (v) => say(`option.rates.${v}`), (v) => say(`option.rates.${v}.note`), () => form.terms.rates, (v) => (form.terms = { ...form.terms, rates: v }));

  // Part D: help. Skipping the slip keeps the first job; it changes no number, so the form stays the usual.
  const c = el('fieldset', 'part', sheet);
  el('legend', '', c, say('form.partC'));
  radios(field(c, say('form.slip')), 'slip', ['on', 'off'] as const, (v) => say(v === 'on' ? 'form.slipOn' : 'form.slipOff'), (v) => say(v === 'on' ? 'form.slipOn.note' : 'form.slipOff.note'), () => (form.help.slip ? 'on' : 'off'), (v) => (form.help = { slip: v === 'on' }));

  // The Trouble part, as far as it is built (SPEC 4.5, M5b): unlocked.
  if (has('trouble.many')) {
    const tr = el('fieldset', 'part', sheet);
    el('legend', '', tr, say('form.partTrouble'));
    radios(field(tr, say('form.pirates')), 'pirates', ['some', 'many'] as const, (v) => say(`option.pirates.${v}`), () => '', () => form.trouble.pirates, (v) => (form.trouble = { pirates: v }));
  }
  // After the first run (SPEC 16.3): a fresh sector, or the last one years later.
  if (legacy.runs > 0) {
    const ag = el('fieldset', 'part', sheet);
    el('legend', '', ag, say('form.partAgain'));
    radios(field(ag, say('form.again')), 'again', (legacy.same ? ['fresh', 'same'] : ['fresh']) as ('fresh' | 'same')[], (v) => say(`option.again.${v}`), (v) => say(`option.again.${v}.note`), () => form.again, (v) => (form.again = v));
  }

  // The foot: the applicant's signature, written in as the form is signed (SPEC 4.5, 18.6).
  const foot = el('div', 'sheet-foot', sheet);
  const sigBox = el('div', 'signature-box', foot);
  const footLine = el('div', 'sig-line', sigBox);
  // The button sits on the line where the signature goes; signing, it gives way to the name written there.
  const submit = el('button', 'sign on-line', footLine, say('form.submit'));
  submit.type = 'button';
  el('div', 'sig-label', sigBox, say('form.signature'));
  el('p', 'note', foot, say('form.footer'));

  const refresh = () => {
    codeIn.value = setupCode(form);
    const preset = isPreset(form);
    stamp.textContent = say(preset ? 'form.usual' : 'form.custom');
    stamp.title = preset ? '' : say('form.customNote');
    stamp.classList.toggle('custom', !preset);
    // Filled in or changed at all: the top gives way to a pointer to the foot.
    const printed = asPrinted(form);
    signHere.hidden = !printed;
    quickLine.hidden = !printed;
    quickNote.textContent = say(printed ? 'form.signHereNote' : 'form.filledIn');
  };
  refresh();

  /** Write the signature on a line (the captain's name, or a hurried scrawl if blank), then sign. */
  let signing = false;
  const signOn = (line: HTMLElement, setup: Setup) => {
    if (signing) return;
    signing = true;
    signHere.disabled = true;
    submit.disabled = true;
    line.replaceChildren(signature(`${setup.applicant.given.trim()} ${setup.applicant.family.trim()}`.trim()));
    const quickly = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => o.sign(setup), quickly ? 200 : SIGNING_MS);
  };
  signHere.addEventListener('click', () => signOn(quickLine, presetSetup(form.seed)));
  submit.addEventListener('click', () => signOn(footLine, JSON.parse(JSON.stringify(form)) as Setup));

  return { root, close: () => root.remove() };
}

/** How long the pen takes over a signature before the form goes in, ms. */
/** The classes on the form's Applicant line, in the order they are printed (SPEC 4.5, 8.9, 8.9.1). */
const FORM_CLASSES: readonly OwnClass[] = ['dray', 'whippet', 'bullock', 'sumpter', 'hackney', 'tun', 'mule', 'cutter', 'mastiff', 'palfrey'];
const SIGNING_MS = 1400;

/**
 * A signature, drawn as it is written (SPEC 4.5): the name in a hand, uncovered left to right; or, with no name
 * (the port names the captain after signing), a scrawl of loops and a tail, traced as a pen would.
 */
function signature(name: string): HTMLElement {
  if (name) {
    const sig = document.createElement('span');
    sig.className = 'signature';
    sig.textContent = name;
    return sig;
  }
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 220 44');
  svg.setAttribute('class', 'signature scrawl');
  // A few loops of uneven height, then a tail: a hand in a hurry. UI randomness: it is only ink.
  let d = 'M 6 30';
  let x = 6;
  for (let i = 0; i < 6; i++) {
    const h = 10 + Math.random() * 16;
    const w = 14 + Math.random() * 12;
    d += ` C ${x + w * 0.2} ${30 - h}, ${x + w * 0.9} ${30 - h}, ${x + w * 0.5} 32 S ${x + w * 0.6} ${36 + Math.random() * 4}, ${x + w} 28`;
    x += w;
  }
  d += ` Q ${x + 18} 18, ${Math.min(214, x + 30)} 34`;
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  path.setAttribute('pathLength', '100');
  svg.appendChild(path);
  return svg as unknown as HTMLElement;
}

