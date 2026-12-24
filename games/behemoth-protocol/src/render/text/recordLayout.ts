import { COMMENDATION_ROWS, COMMENDATIONS, rowText, type CommendationId } from '../../content/commendations';
import { kindAdvice, kindName, RECOGNITION, type RecognitionGroupId, type RecordKind } from '../../content/recognition';
import { authorizedLine, isEarned, isSeen, killsOf, progressOf, recordTotals, unlockName, type ServiceRecord } from '../../sim/record';
import { OPEN_WEAPONS, TRIAL_IDS, TRIALS } from '../../content/trials';
import { WEAPONS, type WeaponId } from '../../content/weapons';
import type { Arsenal } from '../../sim/trials';
import { charsIn } from './textLayout';

/**
 * The service record's screen (SPEC §9.1), as text and numbers: what each row says, how tall it is,
 * where the parts of the screen go at a resolution, and how far its lists scroll. Pure: no Phaser,
 * so the tests can check that it fits the smallest screen. `scenes/RecordScene.ts` draws it.
 */

/** A row of the Recognition page: a group's heading, or a kind of enemy. */
export type RecognitionRow = { group: RecognitionGroupId } | { kind: RecordKind };

/** The Recognition page's rows: each group's heading, then its kinds, in `RECOGNITION`'s order. */
export const RECOGNITION_ROWS: readonly RecognitionRow[] = RECOGNITION.flatMap((g): RecognitionRow[] => [{ group: g.id }, ...g.kinds.map((kind) => ({ kind }))]);

/** Row heights in pixels: a group's heading, a kind (its sprite's box is as tall), a commendation or a field trial (two lines). */
export const ROW_H = { group: 12, kind: 24, commendation: 18 };

/** The box a kind's sprite is fitted to, at the left of its row. */
export const SPRITE_W = 72;

/** Each row's height, for each page, in their order. */
export const PAGE_HEIGHTS = {
  recognition: RECOGNITION_ROWS.map((r) => ('group' in r ? ROW_H.group : ROW_H.kind)),
  commendations: COMMENDATION_ROWS.map(() => ROW_H.commendation),
  trials: TRIAL_IDS.map(() => ROW_H.commendation),
};

/** The scroll gutter's width, right of the list. */
const GUTTER = 5;

/**
 * Where the screen's parts go at `width` × `height`: the header (the title and the totals), the
 * page tabs, the list, its scroll gutter, and the footer (back, the hint, erase).
 */
export function recordFrame(width: number, height: number) {
  const margin = 8;
  const footerY = height - 14;
  const listY = 40;
  const listW = width - 2 * margin - GUTTER - 3;
  return {
    margin,
    /** The title (scale 2) and, right of it on the same band, the totals. */
    titleY: 6,
    totalsY: 9,
    /** The rule under the header, the tabs under it, and the rule under the tabs. */
    headRule: 20,
    tabsY: 24,
    tabsRule: 36,
    list: { x: margin, y: listY, w: listW, h: footerY - 5 - listY },
    gutter: { x: width - margin - GUTTER, w: GUTTER },
    /** A kind's text, right of its sprite: how many characters fit across. */
    kindText: { x: margin + SPRITE_W + 6, chars: charsIn(listW - SPRITE_W - 6) },
    /** A commendation's text, right of its mark. */
    commendText: { x: margin + 9, chars: charsIn(listW - 9) },
    footerY,
  };
}

/** The header's totals. */
export function totalsLine(record: ServiceRecord): string {
  const t = recordTotals(record);
  return `Runs finished ${t.runsFinished}   Directives complete ${t.directivesComplete}   Enemies destroyed ${t.destroyed.toLocaleString('en-US')}`;
}

/** A group's heading: its name, or "Unidentified" for one that keeps it back until a kind of it is identified (the Monolith's). */
export function groupLine(record: ServiceRecord, id: RecognitionGroupId): string {
  const group = RECOGNITION.find((g) => g.id === id)!;
  return group.secret && !group.kinds.some((k) => isSeen(record, k)) ? 'Unidentified' : group.name;
}

/** What a kind's row says: its name, "Destroyed: N", and its advice; an unseen one only "Unidentified". */
export function kindLine(record: ServiceRecord, kind: RecordKind): { name: string; destroyed: string | null; advice: string | null } {
  if (!isSeen(record, kind)) return { name: 'Unidentified', destroyed: null, advice: null };
  return { name: kindName(kind), destroyed: `Destroyed: ${killsOf(record, kind).toLocaleString('en-US')}`, advice: kindAdvice(kind) };
}

/**
 * What a Commendations row says. Line one: each name (a row of several lights each on its own), and
 * at the right "Earned" or how far along it is ("4 of 10"). Line two: the deed, and at the right what
 * it authorizes.
 */
export function commendationLine(
  record: ServiceRecord,
  row: readonly CommendationId[],
): { names: { text: string; earned: boolean }[]; status: string; deed: string; authorizes: string; earned: boolean } {
  const earned = row.every((id) => isEarned(record, id));
  const progress = row.length === 1 ? progressOf(record, row[0]!) : null;
  return {
    names: row.map((id) => ({ text: COMMENDATIONS[id].name, earned: isEarned(record, id) })),
    status: row.length > 1 ? '' : earned ? 'Earned' : progress ? `${progress.have} of ${progress.need}` : '',
    deed: rowText(row).deed,
    authorizes: authorizes(row[0]!, earned),
    earned,
  };
}

function authorizes(id: CommendationId, earned: boolean): string {
  const opens = COMMENDATIONS[id].authorizes;
  if (!opens) return 'Record only';
  return earned ? authorizedLine(opens) : `Authorizes: ${unlockName(opens)}`;
}

/**
 * What a Field trials row says (SPEC §9.2). Line one: the weapon, and at the right "Authorized" or how
 * far along its trial is. Line two: the trial's goal, or once it's open what the weapon is for, and
 * at the right the hardpoint it takes.
 */
export function trialLine(arsenal: Arsenal, id: WeaponId): { name: string; status: string; text: string; size: string; open: boolean } {
  const w = WEAPONS[id];
  const def = TRIALS[id]!;
  const open = arsenal.open.includes(id);
  const have = arsenal.progress[id] ?? 0;
  return { name: w.name, status: open ? 'Authorized' : have > 0 ? `${have} of ${def.need}` : 'Not yet tried', text: open ? (w.blurb ?? '') : def.ask, size: `${w.size} hardpoint`, open };
}

/** The page's count of weapons depots can sell. */
export function arsenalLine(arsenal: Arsenal): string {
  return `Weapons authorized ${arsenal.open.length} of ${OPEN_WEAPONS.length + TRIAL_IDS.length}`;
}

/**
 * The furthest a list may scroll: the first row shown when its last row is at the bottom of a
 * `view` pixels tall. Rows are whole: a list scrolls a row at a time.
 */
export function lastFirst(heights: readonly number[], view: number): number {
  let sum = 0;
  for (let i = heights.length - 1; i >= 0; i--) {
    sum += heights[i]!;
    if (sum > view) return Math.min(i + 1, heights.length - 1);
  }
  return 0;
}

/** How many rows from `first` fit in `view` pixels (at least one). */
export function rowsShown(heights: readonly number[], first: number, view: number): number {
  let sum = 0;
  let n = 0;
  for (let i = first; i < heights.length && sum + heights[i]! <= view; i++, n++) sum += heights[i]!;
  return Math.max(1, n);
}
