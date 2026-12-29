import type { Gen } from '../../content/upgrades';
import { firstGen, weaponName } from '../../content/weaponGens';
import { WEAPONS, type WeaponId } from '../../content/weapons';
import { keepPrice, slotsOf } from '../../sim/depot';
import type { RunState } from '../../sim/run';
import { loanPassed } from '../../sim/trials';
import { PAL } from '../palette';
import { CHAR_W, charsIn, inline, LINE_H, wrapText } from './textLayout';

/**
 * The depot's warning before a passed field trial's weapon goes back (SPEC §9.2 "The loan", §15 "A
 * warning before a passed trial's weapon goes back (Dec 26)"): whether a roll-out asks it, what it
 * says, and where its lines and buttons go on the screen. Pure: no Phaser, so the tests can check
 * when it comes up and that it fits the smallest screen. `scenes/DepotScene.ts` draws it.
 */

/** The warning's three answers, in their order on screen. */
export const WARNING_CHOICES = ['keep', 'handBack', 'stay'] as const;
export type WarningChoice = (typeof WARNING_CHOICES)[number];

/** What the warning says. */
export interface LoanWarning {
  /** The weapon by name, and that its trial is passed. */
  title: string;
  /** That rolling out hands it back, what goes back on its mount, and that it stays authorized. */
  lines: readonly string[];
  /** Keep it's price, written as the depot writes one ("120", a payment "+35", "free"). */
  price: string;
  /** The salvage covers keeping it. */
  canKeep: boolean;
  /** Under the buttons while the salvage is short: what keeping it takes and what is held. */
  short: string | null;
}

/** A depot price as its buttons write it: a cost, a payment with a plus, or free. */
export function priceText(salvage: number): string {
  return salvage > 0 ? String(salvage) : salvage < 0 ? `+${-salvage}` : 'free';
}

/**
 * The warning a roll-out from this depot stops at, or null when it rolls out as it always did. Only
 * a lent weapon whose trial is passed and which is neither kept nor handed back asks it: kept or
 * handed back, there is no loan; still on trial, the weapon stays on past the depot.
 */
export function loanWarning(run: RunState): LoanWarning | null {
  const loan = run.loan;
  if (!run.depot || !loan || !loanPassed(run)) return null;
  const mount = slotsOf(run.behemoth).find((h) => h.id === loan.slot)?.name ?? loan.slot;
  return warningWords(loan.weapon, mount, loan.held.weapon, keepPrice(run.behemoth, loan), run.salvage, loan.held.gen);
}

/**
 * The warning's words: for `weapon` lent on `mount` over `held` (null: the mount was empty) at its generation
 * `heldGen` (missing: its first), keeping it at `cost`, with `salvage` on hand. A lent weapon is its first generation.
 */
export function warningWords(weapon: WeaponId, mount: string, held: WeaponId | null, cost: number, salvage: number, heldGen?: Gen): LoanWarning {
  const on = inline(mount);
  // A plural name ("Anti-personnel guns", "Pod missiles") goes back as "go".
  // A better make keeps its "Gen" as a grade's name does ("Your Gen 2 autocannon goes back").
  const name = held && (heldGen !== undefined && heldGen > firstGen(held) ? weaponName(held, heldGen) : inline(WEAPONS[held].name));
  const back = name ? `Your ${name} ${name.endsWith('s') ? 'go' : 'goes'} back on the ${on}.` : `The ${on} is left empty.`;
  const canKeep = salvage >= cost;
  return {
    title: `${WEAPONS[weapon].name}: trial passed`,
    lines: ['Roll out now and the depot takes it back.', back, 'It stays authorized. Depots sell it from now on.'],
    price: priceText(cost),
    canKeep,
    short: canKeep ? null : `Keeping it takes ${cost}. You hold ${salvage}.`,
  };
}

/** A block of text in the warning: wrapped to `lines` lines at the panel's inner width, `y` its top. */
export interface WarningRow {
  text: string;
  color: string;
  x: number;
  y: number;
  width: number;
  lines: number;
}

/** A button in the warning's row: its answer, label, price (Keep it's; empty for the others), whether it can be chosen, and its box (11 tall, as the depot's). */
export interface WarningButton {
  choice: WarningChoice;
  label: string;
  right: string;
  enabled: boolean;
  x: number;
  y: number;
  w: number;
}

/** The warning laid out: its panel, its blocks of text, and its buttons. */
export interface WarningLayout {
  panel: { x: number; y: number; w: number; h: number };
  rows: WarningRow[];
  buttons: WarningButton[];
}

/** Room round the panel's content, and between its parts. */
const PAD = 8;
const GAP = 5;
const BUTTON_H = 11;
const BUTTON_GAP = 6;

/** The warning laid out at `width` × `height`, in the middle of the screen: its words, its buttons in a row, and `hint` (the keys) at its foot. */
export function warningLayout(w: LoanWarning, width: number, height: number, hint: string): WarningLayout {
  const pw = Math.min(300, width - 40);
  const x = Math.round((width - pw) / 2);
  const inner = pw - 2 * PAD;
  const chars = charsIn(inner);
  const rows: WarningRow[] = [];
  // Laid out from 0, then moved down to sit in the middle of the screen.
  let y = PAD;
  const row = (text: string, color: string, gap: number) => {
    const lines = wrapText(text, chars).length;
    rows.push({ text, color, x: x + PAD, y, width: inner, lines });
    y += lines * LINE_H + gap;
  };
  row(w.title, PAL.glow, GAP);
  w.lines.forEach((line, i) => row(line, PAL.hudText, i === w.lines.length - 1 ? GAP + 2 : 1));
  const labels: Record<WarningChoice, [string, string]> = { keep: ['Keep it', w.price], handBack: ['Hand it back', ''], stay: ['Stay in depot', ''] };
  let bx = x + PAD;
  const buttons = WARNING_CHOICES.map((choice): WarningButton => {
    const [label, right] = labels[choice];
    // As wide as its label and price with a space between, 3 px inside each side (the depot footer's rule).
    const text = right ? `${label} ${right}` : label;
    const b = { choice, label, right, enabled: choice !== 'keep' || w.canKeep, x: bx, y, w: text.length * CHAR_W + 5 };
    bx += b.w + BUTTON_GAP;
    return b;
  });
  y += BUTTON_H + GAP;
  if (w.short) row(w.short, PAL.warn, GAP);
  row(hint, PAL.hudDim, 0);
  const h = y + PAD;
  const y0 = Math.max(0, Math.round((height - h) / 2));
  return {
    panel: { x, y: y0, w: pw, h },
    rows: rows.map((r) => ({ ...r, y: r.y + y0 })),
    buttons: buttons.map((b) => ({ ...b, y: b.y + y0 })),
  };
}
