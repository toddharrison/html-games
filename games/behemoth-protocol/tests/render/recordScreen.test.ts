import { describe, expect, it } from 'vitest';
import { RECORD_KINDS, RECOGNITION } from '../../src/content/recognition';
import { TRIAL_IDS, TRIALS } from '../../src/content/trials';
import { WEAPONS } from '../../src/content/weapons';
import { arsenalLine, commendationLine, groupLine, kindLine, lastFirst, PAGE_HEIGHTS, RECOGNITION_ROWS, recordFrame, rowsShown, ROW_H, totalsLine, trialLine } from '../../src/render/text/recordLayout';
import { charsIn } from '../../src/render/text/textLayout';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { COMMENDATION_IDS, COMMENDATION_ROWS } from '../../src/content/commendations';
import { DIFFICULTY_IDS } from '../../src/content/difficulties';
import { DIRECTIVE_IDS } from '../../src/content/directives';
import { announceLines, arsenalOf, emptyRecord, lockFor, withEverything, type ServiceRecord } from '../../src/sim/record';

/** The service record's screen (SPEC §9.1): its rows, its scrolling, and that it fits the smallest screen. */

const SMALL = recordFrame(480, 270);

/** Every kind identified, every commendation earned, and counts as long as they are likely to get. */
const FULL: ServiceRecord = { ...withEverything(emptyRecord()), runs: 9999, complete: [{ directive: 'decapitation', sectors: 5, difficulty: 'hard', runs: 999 }], kills: Object.fromEntries(RECORD_KINDS.map((k) => [k, 99999])) };

describe('the Recognition page', () => {
  it('has a row for every kind the record lists, in its groups and order', () => {
    const kinds = RECOGNITION_ROWS.flatMap((r) => ('kind' in r ? [r.kind] : []));
    expect(kinds).toEqual(RECORD_KINDS);
    expect(RECOGNITION_ROWS.filter((r) => 'group' in r).map((r) => ('group' in r ? r.group : ''))).toEqual(RECOGNITION.map((g) => g.id));
  });

  it("keeps the Monolith's group unnamed until it has been seen; the other groups are named from the start", () => {
    expect(RECOGNITION.map((g) => groupLine(emptyRecord(), g.id))).toEqual(['Field units', 'Fixed defenses', 'Biome units', 'The armored train', 'Unidentified']);
    expect(groupLine({ ...emptyRecord(), seen: ['lightTank', 'trainEngine'] }, 'monolith')).toBe('Unidentified');
    expect(groupLine({ ...emptyRecord(), seen: ['monolith'] }, 'monolith')).toBe('The Monolith');
    expect(RECOGNITION.map((g) => groupLine(FULL, g.id))).toEqual(RECOGNITION.map((g) => g.name));
  });

  it('names the Monolith nowhere a player reads before meeting it: the pages, the counts, the locks, the banners', () => {
    const empty = emptyRecord();
    const read = [
      totalsLine(empty),
      ...RECOGNITION.map((g) => groupLine(empty, g.id)),
      ...RECORD_KINDS.flatMap((k) => Object.values(kindLine(empty, k))),
      ...COMMENDATION_ROWS.flatMap((row) => {
        const line = commendationLine(empty, row);
        return [...line.names.map((n) => n.text), line.status, line.deed, line.authorizes];
      }),
      ...[...(Object.keys(CHASSIS) as ChassisId[]).map((hull) => ({ hull })), ...DIRECTIVE_IDS.map((directive) => ({ directive })), ...DIFFICULTY_IDS.map((difficulty) => ({ difficulty }))].map((c) => lockFor(empty, c)?.line),
      ...COMMENDATION_IDS.flatMap((id) => announceLines(id)),
    ];
    for (const text of read) expect(text ?? '').not.toMatch(/monolith/i);
  });

  it('shows an unseen kind as Unidentified, with no name, advice, or count', () => {
    for (const kind of RECORD_KINDS) expect(kindLine(emptyRecord(), kind)).toEqual({ name: 'Unidentified', destroyed: null, advice: null });
    const seen = kindLine({ ...emptyRecord(), seen: ['hovercraft'], kills: { hovercraft: 4 } }, 'hovercraft');
    expect(seen.name).toBe('Hovercraft');
    expect(seen.destroyed).toBe('Destroyed: 4');
    expect(seen.advice).toBeTruthy();
    // Train cars and the Monolith have no advice line.
    expect(kindLine(FULL, 'trainBoxcar').advice).toBeNull();
    expect(kindLine(FULL, 'monolith').advice).toBeNull();
  });
});

describe('the Field trials page', () => {
  it('says how each trial stands, and what an authorized weapon is for', () => {
    const arsenal = arsenalOf({ ...emptyRecord(), trials: { railgun: 2, flakCannon: 6 }, authorized: [{ id: 'flakCannon', run: 1 }] });
    expect(trialLine(arsenal, 'railgun')).toMatchObject({ status: '2 of 3', text: TRIALS.railgun!.ask, size: 'L hardpoint', open: false });
    expect(trialLine(arsenal, 'empEmitter').status).toBe('Not yet tried');
    expect(trialLine(arsenal, 'flakCannon')).toMatchObject({ status: 'Authorized', text: WEAPONS.flakCannon.blurb, open: true });
    expect(arsenalLine(arsenal)).toBe('Weapons authorized 13 of 26');
    expect(arsenalLine(arsenalOf(FULL))).toBe('Weapons authorized 26 of 26');
  });

  it('fits a row across the smallest screen, trial or authorized', () => {
    for (const record of [emptyRecord(), FULL]) for (const id of TRIAL_IDS) {
      const line = trialLine(arsenalOf(record), id);
      expect(line.text.length + 2 + line.size.length, line.text).toBeLessThanOrEqual(SMALL.commendText.chars);
    }
  });
});

describe('scrolling', () => {
  for (const page of ['recognition', 'commendations', 'trials'] as const) {
    it(`the ${page} list scrolls to its last row and no further`, () => {
      const heights = PAGE_HEIGHTS[page];
      for (const [w, h] of [[480, 270], [576, 324], [640, 360]] as const) {
        const view = recordFrame(w, h).list.h;
        const last = lastFirst(heights, view);
        // From there the last row is on screen; a row earlier and it isn't (so it stops no sooner than it must).
        expect(last + rowsShown(heights, last, view)).toBe(heights.length);
        if (last > 0) expect(last - 1 + rowsShown(heights, last - 1, view)).toBeLessThan(heights.length);
        // Shown rows never run past the list's foot.
        for (let first = 0; first <= last; first++) {
          const n = rowsShown(heights, first, view);
          expect(heights.slice(first, first + n).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(view);
        }
      }
    });
  }

  it('the Recognition list is longer than the smallest screen, so it does scroll there', () => {
    expect(lastFirst(PAGE_HEIGHTS.recognition, SMALL.list.h)).toBeGreaterThan(0);
  });
});

describe('fits 480×270', () => {
  const chars = charsIn(480 - 2 * SMALL.margin);

  it('keeps the header, the tabs, the list, and the footer apart and on screen', () => {
    expect(SMALL.titleY + 10).toBeLessThan(SMALL.headRule);
    expect(SMALL.headRule).toBeLessThan(SMALL.tabsY);
    expect(SMALL.tabsY + 11).toBeLessThanOrEqual(SMALL.tabsRule);
    expect(SMALL.tabsRule).toBeLessThan(SMALL.list.y);
    expect(SMALL.list.y + SMALL.list.h).toBeLessThan(SMALL.footerY);
    expect(SMALL.footerY + 11).toBeLessThanOrEqual(270);
    expect(SMALL.list.h).toBeGreaterThanOrEqual(ROW_H.kind);
  });

  it('fits the totals beside the title, at large counts', () => {
    // The title is 14 characters at scale 2 (8 px each), with a gap of three before the totals.
    expect(totalsLine(FULL).length).toBeLessThanOrEqual(chars - 14 * 2 - 3);
  });

  it("fits every kind's name and count on one line, and its advice on the next", () => {
    for (const kind of RECORD_KINDS) {
      const line = kindLine(FULL, kind);
      expect(line.name.length + 1 + (line.destroyed?.length ?? 0)).toBeLessThanOrEqual(SMALL.kindText.chars);
      expect((line.advice ?? '').length).toBeLessThanOrEqual(SMALL.kindText.chars);
    }
  });

  it('fits every commendation row in its two lines, earned or not', () => {
    for (const record of [emptyRecord(), FULL]) {
      for (const row of COMMENDATION_ROWS) {
        const line = commendationLine(record, row);
        // Each name has its mark before it (two characters' room) and two spaces after.
        const names = line.names.reduce((n, x) => n + x.text.length + 4, 0);
        expect(names + 1 + line.status.length).toBeLessThanOrEqual(SMALL.commendText.chars + 2);
        expect(line.deed.length + 1 + line.authorizes.length).toBeLessThanOrEqual(SMALL.commendText.chars);
      }
    }
  });

  it('lists all fifteen rows, the Directives’ three each lit on its own', () => {
    expect(COMMENDATION_ROWS).toHaveLength(15);
    const shared = COMMENDATION_ROWS.find((r) => r.length === 3)!;
    const line = commendationLine({ ...emptyRecord(), earned: [{ id: 'interdiction', run: 1 }] }, shared);
    expect(line.names.map((n) => n.earned)).toEqual([false, true, false]);
    expect(line.earned).toBe(false);
  });

  it('shows progress for a count, "Earned" once earned, and nothing for a place', () => {
    const r: ServiceRecord = { ...emptyRecord(), kills: { hovercraft: 4 } };
    expect(commendationLine(r, ['skirtChaser']).status).toBe('4 of 10');
    expect(commendationLine(r, ['skirtChaser']).authorizes).toBe('Authorizes: Skimmer hull');
    expect(commendationLine(FULL, ['skirtChaser']).status).toBe('Earned');
    expect(commendationLine(FULL, ['skirtChaser']).authorizes).toBe('Skimmer hull authorized');
    expect(commendationLine(r, ['fullMeasure']).authorizes).toBe('Authorizes: Hard difficulty');
    expect(commendationLine(FULL, ['fullMeasure']).authorizes).toBe('Hard difficulty authorized');
    expect(commendationLine(r, ['longCampaign']).authorizes).toBe('Authorizes: five-sector runs');
    expect(commendationLine(FULL, ['longCampaign']).authorizes).toBe('Five-sector runs authorized');
    expect(commendationLine(r, ['hardCampaign']).authorizes).toBe('Authorizes: Very hard difficulty');
    expect(commendationLine(r, ['deepStrike']).status).toBe('');
    expect(commendationLine(r, ['scrapMerchant']).authorizes).toBe('Authorizes: No extraction');
    expect(commendationLine(FULL, ['scrapMerchant']).authorizes).toBe('No extraction authorized');
    expect(commendationLine(r, ['partingGift']).authorizes).toBe('Record only');
    // Held back (SPEC §9.1 "Held back"): First extraction and Deep strike authorize nothing for now.
    expect(commendationLine(r, ['firstExtraction']).authorizes).toBe('Record only');
    expect(commendationLine(FULL, ['deepStrike']).authorizes).toBe('Record only');
  });
});
