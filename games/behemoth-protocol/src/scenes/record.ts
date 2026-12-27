import { COMMENDATION_IDS, COMMENDATIONS, type CommendationId } from '../content/commendations';
import { DIRECTIVES, type DirectiveId } from '../content/directives';
import { MODES, type BattleModeId } from '../content/modes';
import type { WeaponId } from '../content/weapons';
import { eraseSaves, loadLocksOpen, loadRecord, saveLocksOpen, saveRecord, storedRecord } from '../save/record';
import { page as openedPage } from './page';
import { applyDeed, creditProven, emptyRecord, erasedRecord, isSeen, markViewed, mergeRecords, withCommendation, withEverything, withWeapon, type Deed, type ServiceRecord } from '../sim/record';

/**
 * The page's service record (SPEC §9.1): loaded once, kept in memory for the page's life (so a
 * browser with no storage still has one), and saved as it changes. No Phaser here, so tests can
 * load it.
 *
 * **The dev switches** (`?record=all|fresh`, `?commend=id,-id`; `setCommendation`): while one is on,
 * the page's record is the switched one and nothing saved is read again or written, not even by
 * erasing it.
 *
 * **Every lock open** (SPEC §9.1 "The secret phrase"; `locksOpen`): the browser's own setting, apart
 * from the record, which it never changes. It opens every lock through `releasedLocks`, which every
 * lock in the run setup is asked with; `?locks=open|earned` sets it for the page, and nothing about it is saved then.
 */

let page: ServiceRecord | null = null;
let overridden = false;
/** Commendations a dev switch took back: not earned again on this page, whatever the record's counts say. */
const takenBack = new Set<CommendationId>();
/**
 * Commendations whose held-back choice (SPEC §9.1 "Held back") a dev switch has opened for the
 * page: each one `?commend=` or the console grants, every one with `?record=all`. Earning one in
 * play opens nothing.
 */
const released = new Set<CommendationId>();
const isHeld = (id: CommendationId) => !!COMMENDATIONS[id].held;
/** Every lock open, for the page: null until read; `forced`, `?locks=` set it, and it is never saved. */
let open: boolean | null = null;
let forced = false;

export function pageRecord(): ServiceRecord {
  if (page) return page;
  const { record: whole, commend } = openedPage().values;
  const { grant, revoke } = commend;
  overridden = whole !== undefined || grant.length + revoke.length > 0;
  const made = !overridden && !storedRecord();
  const loaded = whole === 'fresh' ? emptyRecord() : loadRecord();
  // What the record already proves is earned now, before the title shows (`creditProven`).
  let r = whole === 'all' ? withEverything(loaded) : creditProven(loaded);
  if (whole === 'all') for (const id of COMMENDATION_IDS.filter(isHeld)) released.add(id);
  // Made from the older saves, or given what it proves: kept, so it is done once. Discoveries made after
  // it (a kind first seen at Easy) are never credited to it.
  if (!overridden && (made || r !== loaded)) saveRecord(r);
  for (const id of grant) {
    r = withCommendation(r, id, true);
    if (isHeld(id)) released.add(id);
  }
  for (const id of revoke) {
    r = withCommendation(r, id, false);
    takenBack.add(id);
    released.delete(id);
  }
  return (page = r);
}

/**
 * The commendations whose locks are open on the page whatever is earned (`lockFor`'s `released`):
 * every one with every lock open; otherwise the held-back choices' a dev switch has opened.
 */
export function releasedLocks(): CommendationId[] {
  pageRecord();
  return locksOpen() ? [...COMMENDATION_IDS] : [...released];
}

/** Every lock open (SPEC §9.1 "The secret phrase"): as `?locks=` says, else as this browser keeps it. */
export function locksOpen(): boolean {
  if (open === null) {
    const url = openedPage().values.locks;
    forced = url !== undefined;
    open = url ?? loadLocksOpen();
  }
  return open;
}

/** Opens every lock or puts them back as earned, and keeps it in the browser (with `?locks=` set, for the page only). */
export function setLocksOpen(on: boolean): void {
  locksOpen();
  open = on;
  if (!forced) saveLocksOpen(on);
}

/** A dev switch is on: the page's record is not the saved one, and nothing is saved. */
export function recordOverridden(): boolean {
  pageRecord();
  return overridden;
}

/** The page's record brought up to date with what is stored (another tab may have added to it, or erased it). */
function current(): ServiceRecord {
  const mine = pageRecord();
  const stored = overridden ? null : storedRecord();
  return stored ? mergeRecords(stored, mine) : mine;
}

/**
 * Tells the record what happened (`applyDeed`; `real`: the run's seed for a real run, null for a
 * practice run, a preview, or a bot's), saves it, and returns the commendations newly earned.
 */
export function noteDeed(deed: Deed, real: { run: number } | null): CommendationId[] {
  if (!real && deed.kind !== 'sighted') return [];
  const before = current();
  let { record, earned } = applyDeed(before, deed, real);
  for (const id of earned.filter((e) => takenBack.has(e))) record = withCommendation(record, id, false);
  earned = earned.filter((id) => !takenBack.has(id));
  page = record;
  if (!overridden && record !== before) saveRecord(record);
  return earned;
}

/** The record has been opened: what it holds is no longer new. */
export function markRecordViewed(): void {
  page = markViewed(current());
  if (!overridden) saveRecord(page);
}

/**
 * Starting over (SPEC §9.1): the record is erased for good, and with it the saved discoveries, the
 * score list, every lock open, and a run under way (`eraseSaves`); settings stay. The page's locks
 * close too, whatever `?locks=` says, until it is loaded again. With a dev switch on, only the
 * page's record is emptied, as with everything else the page does to it then: nothing saved is
 * touched (the run under way and the score list stay too), and a reload has the switched record back.
 */
export function eraseRecord(): void {
  takenBack.clear();
  locksOpen();
  page = recordOverridden() ? erasedRecord(pageRecord()) : eraseSaves();
  released.clear();
  open = false;
}

/** Dev: grants a commendation or takes it back, for the page's life. From then on nothing is saved. */
export function setCommendation(id: CommendationId, on: boolean): void {
  page = withCommendation(pageRecord(), id, on);
  overridden = true;
  if (on) takenBack.delete(id);
  else takenBack.add(id);
  if (on && isHeld(id)) released.add(id);
  else released.delete(id);
}

/** Dev: authorizes a weapon or puts it back on trial, for the page's life: the next run's depots go by it. From then on nothing is saved. */
export function setWeapon(id: WeaponId, on: boolean): void {
  page = withWeapon(pageRecord(), id, on);
  overridden = true;
}

/**
 * The mode a battle shows itself as on the map and as it opens (SPEC §9.1, "no surprises"): a
 * Pursuit is one of its Directive's own objectives (Decapitation's: a Breach) until the Monolith has
 * been identified in the page's record. The sim never asks: the map and the battle's opening do.
 */
export function shownMode(mode: BattleModeId, directive: DirectiveId): BattleModeId {
  return MODES[mode].monolith && !isSeen(pageRecord(), 'monolith') ? DIRECTIVES[directive].mode : mode;
}
