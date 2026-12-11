// The grant application (SPEC 4.4): the academy's form on a blotter, typed on. This edition prints two fields: 1.
// Applicant (typed; left blank, the registry's generated name is used and the signature is a scrawl) and 5.
// Reference number (the seed, printed fresh, typeable). Submitted, it comes straight back stamped REJECTED in red at
// an angle, with the three reviewers' comments on a second sheet; "Proceed regardless" starts the run, "Revise and
// resubmit" returns the form as it was, its reference kept unless changed. The same reference number always gives
// the same reviewers and the same generated name (sim/grant.ts, sim/names.ts).

import { say } from '../content/text/index.ts';
import { reviewsFor } from '../sim/grant.ts';
import { applicantName } from '../sim/names.ts';
import type { Setup } from '../sim/state.ts';
import { el, scrawlSignature } from './papers/draw.ts';
import './papers/form.css';

export interface FormOptions {
  /** A fresh reference number (the seed), printed on the form. */
  seed: string;
  /** The version stamp, for the form's corner. */
  version: string;
  onProceed(setup: Setup): void;
}

/** How long the pen takes over the signature before the form goes in, ms. */
const SIGNING_MS = 1100;

export function showForm(root: HTMLElement, opts: FormOptions): void {
  const blotter = el('div', 'blotter', root);
  const form: Setup = { seed: opts.seed, applicant: '' };

  /** The form as printed, filled in as it was left. */
  const fill = () => {
    blotter.replaceChildren();
    const sheet = el('form', 'rf-sheet application', blotter);
    sheet.dataset.paper = 'form';
    sheet.addEventListener('submit', (e) => e.preventDefault());
    head(sheet, opts.version);
    el('p', 'instructions', sheet, say('papers.form.instructions'));

    const applicant = field(sheet, say('papers.form.applicant'), say('papers.form.applicantNote'));
    applicant.value = form.applicant;
    applicant.maxLength = 40;
    applicant.dataset.field = 'applicant';
    applicant.addEventListener('input', () => (form.applicant = applicant.value));

    const reference = field(sheet, say('papers.form.reference'), say('papers.form.referenceNote'));
    reference.value = form.seed;
    reference.maxLength = 24;
    reference.spellcheck = false;
    reference.dataset.field = 'reference';
    reference.addEventListener('input', () => (form.seed = reference.value.trim() || form.seed));
    reference.addEventListener('change', () => (reference.value = form.seed));

    const foot = el('div', 'rf-foot', sheet);
    const line = el('div', 'sig-line', foot);
    const submit = el('button', 'submit', line, say('papers.form.submit'));
    submit.type = 'submit';
    submit.dataset.act = 'submit';
    el('div', 'sig-label', foot, say('papers.form.signature'));
    el('p', 'small', sheet, say('papers.form.footer'));

    let signing = false;
    sheet.addEventListener('submit', () => {
      if (signing) return;
      signing = true;
      form.seed = reference.value.trim() || form.seed;
      line.replaceChildren(signature(form));
      const quickly = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.setTimeout(rejected, quickly ? 150 : SIGNING_MS);
    });
    (form.applicant ? reference : applicant).focus();
  };

  /** Back from the academy: the form stamped, and the reviewers' comments beside it. */
  const rejected = () => {
    blotter.replaceChildren();
    const name = form.applicant.trim() || applicantName(form.seed);
    const pair = el('div', 'rf-pair', blotter);
    pair.dataset.paper = 'rejected';

    const sheet = el('div', 'rf-sheet application returned', pair);
    head(sheet, opts.version);
    for (const [label, value] of [
      [say('papers.form.applicant'), name],
      [say('papers.form.reference'), form.seed],
    ] as const) {
      const f = el('div', 'field', sheet);
      el('div', 'label', f, label);
      el('div', 'typed-in', f, value);
    }
    const foot = el('div', 'rf-foot', sheet);
    el('div', 'sig-line', foot).appendChild(signature(form));
    el('div', 'sig-label', foot, say('papers.form.signature'));
    const stamp = el('div', 'stamp', sheet);
    el('div', 'stamp-word', stamp, say('papers.stamp.rejected'));
    el('div', 'stamp-date', stamp, say('papers.stamp.date'));

    const comments = el('div', 'rf-sheet comments', pair);
    el('h2', '', comments, say('papers.review.title'));
    el('p', 'small', comments, say('papers.review.ref', { ref: form.seed, name }));
    for (const r of reviewsFor(form.seed)) {
      const c = el('div', 'review', comments);
      c.dataset.reviewer = String(r.n);
      el('h3', '', c, say('papers.review.head', { n: r.n }));
      el('p', '', c, say(r.comment));
      el('p', 'signed', c, say('papers.review.sign', { title: say(`papers.title.${r.title}`), name: r.name, field: say(`papers.field.${r.field}`) }));
    }
    el('p', 'decision', comments, say('papers.review.decision'));
    const acts = el('div', 'acts', comments);
    const revise = el('button', '', acts, say('papers.form.revise'));
    revise.type = 'button';
    revise.dataset.act = 'revise';
    revise.addEventListener('click', fill);
    const proceed = el('button', 'proceed', acts, say('papers.form.proceed'));
    proceed.type = 'button';
    proceed.dataset.act = 'proceed';
    proceed.addEventListener('click', () => {
      blotter.remove();
      opts.onProceed({ seed: form.seed, applicant: form.applicant.trim() });
    });
  };

  fill();
}

/** The form's head: its edition in small print at the corner, the academy, the title. */
function head(sheet: HTMLElement, version: string): void {
  el('div', 'edition', sheet, say('papers.form.edition', { version }));
  el('div', 'academy', sheet, say('papers.form.academy'));
  el('div', 'committee', sheet, say('papers.form.committee'));
  el('h1', '', sheet, say('papers.form.title'));
}

/** A numbered field: its label, the line typed on, and its small print. */
function field(sheet: HTMLElement, label: string, note: string): HTMLInputElement {
  const f = el('label', 'field', sheet);
  el('div', 'label', f, label);
  const input = el('input', 'line', f);
  input.type = 'text';
  input.autocomplete = 'off';
  el('div', 'small', f, note);
  return input;
}

/** The applicant's signature: the name in a hand, or (left blank) a scrawl, the same for the same reference. */
function signature(form: Setup): HTMLElement | SVGSVGElement {
  const name = form.applicant.trim();
  return name ? el('span', 'signature', undefined, name) : scrawlSignature(form.seed);
}
