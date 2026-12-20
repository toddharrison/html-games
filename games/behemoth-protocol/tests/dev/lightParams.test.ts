import { describe, expect, it } from 'vitest';
import { lightFromUrl, sunFromUrl } from '../../src/config';
import { LIGHT } from '../../src/content/tuning';
import { put, toQuery } from '../../src/dev/scenario';
import { LIGHT_LOOKS, paramDef, PRACTICE_KEYS } from '../../src/params';

/** `?light` and `?sun` (the dynamic light pilot, SPEC §11.5): what the page's URL asks for, and what the mission builder offers. */

const q = (s: string) => new URLSearchParams(s);

describe('?light', () => {
  it('is off without the param: nothing of the pilot is asked for', () => {
    expect(lightFromUrl(q(''))).toBeNull();
    expect(lightFromUrl(q('seed=4&look=spring&sun=noon'))).toBeNull();
  });

  it("bare or `soft` is the soft look, the game's; `stepped` and `smooth` are the two kept to compare it with", () => {
    expect(lightFromUrl(q('light'))).toBe('soft');
    expect(lightFromUrl(q('light='))).toBe('soft');
    expect(lightFromUrl(q('light=soft'))).toBe('soft');
    expect(lightFromUrl(q('light=stepped'))).toBe('stepped');
    expect(lightFromUrl(q('light=smooth'))).toBe('smooth');
    expect(LIGHT_LOOKS[0]).toBe('soft');
  });

  it('a value it does not know still turns the light on, in the soft look', () => {
    expect(lightFromUrl(q('light=hard'))).toBe('soft');
    expect(lightFromUrl(q('light=SMOOTH'))).toBe('soft');
    expect(lightFromUrl(q('light=0'))).toBe('soft');
    expect(lightFromUrl(q('light=constructor'))).toBe('soft');
  });
});

describe('?sun', () => {
  it('names a time of day in the light table', () => {
    for (const time of ['morning', 'noon', 'afternoon', 'night'] as const) expect(sunFromUrl(q(`light&sun=${time}`))).toBe(time);
    expect(Object.keys(LIGHT.sun)).toEqual(['morning', 'noon', 'afternoon', 'night']);
  });

  it("is the battle's own without the param, bare, or with a value it does not know", () => {
    expect(sunFromUrl(q('light'))).toBeNull();
    expect(sunFromUrl(q('light&sun'))).toBeNull();
    expect(sunFromUrl(q('light&sun=dusk'))).toBeNull();
    expect(sunFromUrl(q('light&sun=Noon'))).toBeNull();
    // A name every object has is no time of day.
    expect(sunFromUrl(q('light&sun=constructor'))).toBeNull();
    expect(sunFromUrl(q('light&sun=toString'))).toBeNull();
  });
});

describe('the mission builder', () => {
  it('offers both under Ground and weather, as practice params', () => {
    for (const key of ['light', 'sun']) {
      expect(paramDef(key)?.group).toBe('ground');
      expect(PRACTICE_KEYS).toContain(key);
    }
  });

  it("offers the three looks and the table's times of day, and launches with them", () => {
    const light = paramDef('light')!.input;
    const sun = paramDef('sun')!.input;
    if (light.kind !== 'select' || sun.kind !== 'select') throw new Error('?light and ?sun are selects');
    expect(light.options().map(([id]) => id)).toEqual(['soft', 'stepped', 'smooth']);
    expect(sun.options().map(([id]) => id)).toEqual(Object.keys(LIGHT.sun));
    const p = new URLSearchParams('seed=11');
    put(p, 'light', 'smooth');
    put(p, 'sun', 'night');
    expect(lightFromUrl(new URLSearchParams(toQuery(p)))).toBe('smooth');
    expect(sunFromUrl(new URLSearchParams(toQuery(p)))).toBe('night');
    put(p, 'light', '');
    expect(lightFromUrl(new URLSearchParams(toQuery(p)))).toBeNull();
  });
});
