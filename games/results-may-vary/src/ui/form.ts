// The grant application (SPEC 4.4): the academy's form on a blotter, typed on. This edition prints two fields: 1.
// Applicant (typed; left blank, the registry's generated name is used and the signature is a scrawl) and 5.
// Reference number (the seed, printed fresh, typeable). Submitted, it comes straight back stamped REJECTED in red at
// an angle, with the three reviewers' comments on a second sheet; "Proceed regardless" starts the run, "Revise and
// resubmit" returns the form as it was, its reference kept unless changed. The same reference number always gives
// the same reviewers and the same generated name (sim/grant.ts, sim/names.ts).
//
// The signature (SPEC 4.4) is written a stroke at a time as the form goes in, for a typed name as for a generated
// one, and once written it stays written: on the stamped copy, on the form returned for revision (until the name or
// the reference changes, when the line is blank again), and on the ending's file copy. Held animations, or the
// reader's reduced motion, sign it complete at once.
//
// On the blotter beside it: a folder of filed copies, where a run filed away from the notebook (SPEC 18.7) is taken up
// again (a file picked; the page starts it), and the registry's note when a saved run or a file is refused.

import { say } from '../content/text/index.ts';
import { reviewsFor } from '../sim/grant.ts';
import { applicantName } from '../sim/names.ts';
import type { Setup } from '../sim/state.ts';
import { el, nameSignature, scrawlSignature } from './papers/draw.ts';
import './papers/form.css';

export interface FormOptions {
  /** A fresh reference number (the seed), printed on the form. */
  seed: string;
  /** The version stamp, for the form's corner. */
  version: string;
  /** Animations held (`?still=1`): the signature is complete at once. */
  still: boolean;
  /** Why the saved run was refused, said plainly, for the registry's note on the blotter; or null. */
  note: string | null;
  onProceed(setup: Setup): void;
  /** A filed copy picked from the folder: the page starts its run (null), or says why it is refused. */
  onFile(file: File): Promise<string | null>;
}

/** How long the signed form waits before it goes in, ms; and when the pen is not seen at work. */
const SIGNED_MS = 250;
const QUICK_MS = 150;

export function showForm(root: HTMLElement, opts: FormOptions): void {
  const blotter = el('div', 'blotter', root);
  const sheets = el('div', 'sheets', blotter);
  const form: Setup = { seed: opts.seed, applicant: '' };
  /** The signature written, by what it signs (the name, or the reference's scrawl); null while unsigned. */
  let signed: string | null = null;

  // The registry's note: a typed slip clipped to the blotter's corner.
  const note = el('div', 'registry-note', blotter);
  const tell = (text: string | null) => {
    note.replaceChildren();
    note.hidden = text === null;
    if (text === null) return;
    el('div', 'note-head', note, say('papers.blotter.note'));
    el('p', '', note, text);
  };
  tell(opts.note);

  // The folder of filed copies: a click picks a file.
  const folder = el('button', 'folder', blotter);
  folder.type = 'button';
  folder.dataset.act = 'import';
  el('span', 'folder-tab', folder, say('papers.blotter.folder'));
  el('span', 'folder-line', folder, say('papers.blotter.import'));
  const picker = el('input', '', blotter);
  picker.type = 'file';
  picker.accept = '.json,application/json';
  picker.hidden = true;
  picker.dataset.field = 'import';
  folder.addEventListener('click', () => picker.click());
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    const why = await opts.onFile(file);
    if (why === null) blotter.remove();
    else tell(why);
  });

  /** The form as printed, filled in as it was left. */
  const fill = () => {
    sheets.replaceChildren();
    const sheet = el('form', 'rf-sheet application', sheets);
    sheet.dataset.paper = 'form';
    sheet.addEventListener('submit', (e) => e.preventDefault());
    head(sheet, opts.version);
    el('p', 'instructions', sheet, say('papers.form.instructions'));

    const applicant = field(sheet, say('papers.form.applicant'), say('papers.form.applicantNote'));
    applicant.value = form.applicant;
    applicant.maxLength = 40;
    applicant.dataset.field = 'applicant';

    const reference = field(sheet, say('papers.form.reference'), say('papers.form.referenceNote'));
    reference.value = form.seed;
    reference.maxLength = 24;
    reference.spellcheck = false;
    reference.dataset.field = 'reference';

    const foot = el('div', 'rf-foot', sheet);
    const line = el('div', 'sig-line', foot);
    el('div', 'sig-label', foot, say('papers.form.signature'));
    const after = el('div', 'resubmit', foot);
    const submit = el('button', 'submit', line, say('papers.form.submit'));
    submit.type = 'submit';
    submit.dataset.act = 'submit';
    el('p', 'small', sheet, say('papers.form.footer'));

    // Signed already (back for revision, unchanged): the signature on the line and the button under it; else the
    // button on the blank line.
    const showLine = () => {
      if (signed === signedAs(form)) {
        line.replaceChildren(signature(form));
        after.replaceChildren(submit);
      } else if (submit.parentElement !== line) {
        line.replaceChildren(submit);
        after.replaceChildren();
      }
    };
    showLine();
    applicant.addEventListener('input', () => {
      form.applicant = applicant.value;
      showLine();
    });
    reference.addEventListener('input', () => {
      form.seed = reference.value.trim() || form.seed;
      showLine();
    });
    reference.addEventListener('change', () => (reference.value = form.seed));

    let signing = false;
    sheet.addEventListener('submit', () => {
      if (signing) return;
      signing = true;
      form.seed = reference.value.trim() || form.seed;
      const quickly = opts.still || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (signed === signedAs(form) || quickly) {
        signed = signedAs(form);
        showLine();
        window.setTimeout(rejected, QUICK_MS);
        return;
      }
      // The pen at work: the signature written a stroke at a time on the blank line, then the form goes in.
      const pen = signature(form);
      pen.classList.add('writing');
      line.replaceChildren(pen);
      signed = signedAs(form);
      window.setTimeout(rejected, Number(pen.dataset.ms ?? 0) + SIGNED_MS);
    });
    (form.applicant ? reference : applicant).focus();
  };

  /** Back from the academy: the form stamped, and the reviewers' comments beside it. */
  const rejected = () => {
    sheets.replaceChildren();
    const name = form.applicant.trim() || applicantName(form.seed);
    const pair = el('div', 'rf-pair', sheets);
    pair.dataset.paper = 'rejected';

    const sheet = el('div', 'rf-sheet application returned', pair);
    head(sheet, opts.version);
    returned(sheet, name, form);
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
/** The applicant and reference as typed in, and the signature under them: a returned sheet's top half. */
export function returned(sheet: HTMLElement, applicant: string, form: Setup): void {
  for (const [label, value] of [
    [say('papers.form.applicant'), applicant],
    [say('papers.form.reference'), form.seed],
  ] as const) {
    const f = el('div', 'field', sheet);
    el('div', 'label', f, label);
    el('div', 'typed-in', f, value);
  }
  const foot = el('div', 'rf-foot', sheet);
  el('div', 'sig-line', foot).appendChild(signature(form));
  el('div', 'sig-label', foot, say('papers.form.signature'));
}

export function head(sheet: HTMLElement, version: string): void {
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

/** What a signature signs: the name, or (left blank) the reference whose scrawl it is. */
function signedAs(form: Setup): string {
  const name = form.applicant.trim();
  return name ? `name:${name}` : `scrawl:${form.seed}`;
}

/** The applicant's signature, written: the name in a hand, or (left blank) a scrawl, the same for the same reference. */
export function signature(form: Setup): HTMLElement | SVGSVGElement {
  const name = form.applicant.trim();
  return name ? nameSignature(name) : scrawlSignature(form.seed);
}
