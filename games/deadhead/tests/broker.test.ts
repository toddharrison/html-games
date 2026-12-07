// The ship trade's papers (SPEC 8.10): the bill's reckoning adds up as laid out, the cash down beyond the required
// is bounded by what she has and the mortgage, and every key the papers use is in the text table.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TEXT } from '../src/content/text/text.ts';
import type { Bill } from '../src/sim/shipTrade.ts';
import { figure, moreCap, reckoning, type Reckoned } from '../src/ui/broker/bill.ts';

const bill = (over: Partial<Bill>): Bill => ({
  takes: { ship: 7, price: 150000 },
  gives: { ship: 3, worth: 100000, fetches: 80000, by: '#o2', own: false, set: 'survey' },
  owed: 90000,
  most: 150000,
  principal: 145000,
  required: 10000,
  more: 5000,
  fee: 300,
  back: 0,
  over: [{ what: 'fuel', units: 4, marks: 120 }],
  debts: [],
  wages: 0,
  cashAfter: 20000 - 15000 - 300 + 120,
  red: [],
  ...over,
});

/** Each sum's lines, signed, against the total that closes it. */
function sums(lines: Reckoned[]): { added: number; total: number }[] {
  const out: { added: number; total: number }[] = [];
  let n = 0;
  for (const l of lines) {
    if (l.sign === 'note') continue;
    if (l.sign === '=') {
      out.push({ added: n, total: l.marks });
      n = 0;
    } else n += l.sign === '-' ? -l.marks : l.marks;
  }
  return out;
}

describe('the bill of sale', () => {
  it('a trade up: the mortgage and the cash each add up to the mark', () => {
    const lines = reckoning(bill({}), 20000, 2);
    const [mortgage, cash] = sums(lines);
    expect(mortgage).toEqual({ added: 145000, total: 145000 });
    expect(cash).toEqual({ added: 4820, total: 4820 });
    expect(lines.filter((l) => l.more)).toHaveLength(1);
  });

  it('a trade down that clears the mortgage: what is over it is paid to her, and both sums still add up', () => {
    const b = bill({ takes: { ship: 7, price: 40000 }, owed: 30000, principal: 0, required: 0, more: 0, back: 10000, over: [], cashAfter: 20000 - 300 + 10000 });
    const lines = reckoning(b, 20000, 2);
    const [mortgage, cash] = sums(lines);
    expect(lines.find((l) => l.sign === '=')!.key).toBe('broker.c.paidOff');
    expect(mortgage!.added).toBe(-mortgage!.total);
    expect(cash).toEqual({ added: 29700, total: 29700 });
  });

  it('selling up: one sum, every debt and wage paid out of what she fetches', () => {
    const b = bill({ takes: null, owed: 50000, principal: 0, required: 0, more: 0, fee: 0, over: [], debts: [{ creditor: '#o5', owed: 4000 }], wages: 600, cashAfter: 20000 + 80000 - 50000 - 4000 - 600 });
    const lines = reckoning(b, 20000, 2);
    expect(sums(lines)).toEqual([{ added: 45400, total: 45400 }]);
    expect(lines.some((l) => l.more)).toBe(false);
  });

  it('figures: taken off with a minus, below nothing with one, and nothing a plain 0', () => {
    expect(figure({ key: 'k', slots: {}, marks: 21600, sign: '-' })).toBe('− 21,600');
    expect(figure({ key: 'k', slots: {}, marks: 0, sign: '-' })).toBe('0');
    expect(figure({ key: 'k', slots: {}, marks: -18900, sign: '=' })).toBe('− 18,900');
    expect(figure({ key: 'k', slots: {}, marks: 125000, sign: '+' })).toBe('125,000');
  });

  it('more down is her cash after on the bill with nothing more (the stores sold counted), never past the mortgage', () => {
    const b0 = bill({ more: 0, principal: 150000, cashAfter: 20000 - 10000 - 300 + 120 });
    expect(moreCap(b0)).toBe(9820);
    expect(moreCap({ ...b0, cashAfter: 1000000 })).toBe(150000);
    expect(moreCap({ ...b0, cashAfter: -5000 })).toBe(0);
  });
});

describe('the papers\' words', () => {
  it('every key the broker\'s papers and the logbook name is in the text table', () => {
    const dir = join(import.meta.dirname, '../src/ui/broker');
    const files = [...readdirSync(dir).map((f) => join(dir, f)), join(import.meta.dirname, '../src/ui/logbook.ts')];
    const keys = new Set<string>();
    for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/'((?:broker|lb|band|class|component)\.[\w.]+)'/g)) keys.add(m[1]!);
    for (const k of ['over.fuel', 'over.rations', 'over.spares', 'over.medical', 'bill.set.survey', 'bill.set.book', 'bill.set.paid', 'survey.priced.book', 'survey.priced.up', 'survey.priced.down']) keys.add(`broker.${k}`);
    for (const k of ['name', 'class', 'years', 'lies', 'lot', 'price']) keys.add(`broker.col.${k}`);
    for (const k of ['hold', 'berths', 'speed', 'tank', 'fuel', 'upkeep', 'hidden']) keys.add(`broker.n.${k}`);
    for (const k of ['repossessed', 'auctioned', 'inherited', 'surrendered', 'bought', 'surplus']) keys.add(`lb.how.${k}`);
    for (const k of keys) expect(TEXT[k], k).toBeDefined();
  });
});
