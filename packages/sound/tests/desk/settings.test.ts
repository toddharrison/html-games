import { describe, expect, it } from 'vitest';
import { leaves, Settings } from '../../src/desk/settings.ts';

const tables = () => ({
  seats: { strings: { level: 0.18, pan: 0, insert: () => null }, brass: { level: 0.26, pan: 0.2 } },
  hall: { low: 2.6, bands: [350, 3200], bright: false },
});

describe('settings', () => {
  it('lists every number and switch by dotted path, and nothing else', () => {
    expect(leaves(tables().seats).map((l) => l.path)).toEqual(['strings.level', 'strings.pan', 'brass.level', 'brass.pan']);
    expect(leaves(tables().hall)).toEqual([
      { path: 'low', value: 2.6 },
      { path: 'bands.0', value: 350 },
      { path: 'bands.1', value: 3200 },
      { path: 'bright', value: false },
    ]);
  });

  it('changes a table where it is, and keeps what differs from the defaults', () => {
    const t = tables();
    const s = new Settings(t);
    expect(s.set('seats', 'brass.pan', -0.4)).toBe(true);
    expect(s.set('hall', 'bright', true)).toBe(true);
    expect(t.seats.brass.pan).toBe(-0.4);
    expect(t.hall.bright).toBe(true);
    expect(s.overrides()).toEqual({ seats: { 'brass.pan': -0.4 }, hall: { bright: true } });
    expect(s.count()).toBe(2);
    expect(s.defaultOf('seats', 'brass.pan')).toBe(0.2);
    // Back at its default, it is no longer a change.
    s.set('seats', 'brass.pan', 0.2);
    expect(s.overrides()).toEqual({ hall: { bright: true } });
  });

  it('refuses a path the table has not got, a value of another kind, and a number that is none', () => {
    const t = tables();
    const s = new Settings(t);
    expect(s.set('seats', 'brass.wet', 0.5)).toBe(false);
    expect(s.set('seats', 'brass.pan', true)).toBe(false);
    expect(s.set('hall', 'low', Number.NaN)).toBe(false);
    expect(s.set('nowhere', 'low', 1)).toBe(false);
    expect(s.count()).toBe(0);
    expect(t.seats.brass).toEqual({ level: 0.26, pan: 0.2 });
  });

  it('resets one setting, one table, or everything', () => {
    const t = tables();
    const s = new Settings(t);
    s.set('seats', 'brass.pan', 1);
    s.set('seats', 'strings.level', 0.5);
    s.set('hall', 'low', 4);
    s.reset('seats', 'brass.pan');
    expect(t.seats.brass.pan).toBe(0.2);
    expect(s.changed('seats')).toEqual(['strings.level']);
    s.reset('seats');
    expect(t.seats.strings.level).toBe(0.18);
    expect(t.hall.low).toBe(4);
    s.reset();
    expect(t.hall.low).toBe(2.6);
    expect(s.count()).toBe(0);
  });

  it('puts a saved session\'s overrides back over the defaults, and names what it could not', () => {
    const t = tables();
    const s = new Settings(t);
    s.set('hall', 'low', 9);
    const dropped = s.apply({ seats: { 'brass.level': 0.3, 'brass.gone': 1, 'strings.pan': 'left' }, old: { x: 1 }, hall: { 'bands.1': 4000 } });
    expect(t.seats.brass.level).toBe(0.3);
    expect(t.hall.bands[1]).toBe(4000);
    // What was changed before is not carried over.
    expect(t.hall.low).toBe(2.6);
    expect(dropped).toEqual(['seats: brass.gone', 'seats: strings.pan', 'old: x']);
    expect(s.overrides()).toEqual({ seats: { 'brass.level': 0.3 }, hall: { 'bands.1': 4000 } });
    expect(s.apply(null)).toEqual([]);
    expect(s.count()).toBe(0);
  });
});
