import { describe, expect, it } from 'vitest';
import * as config from '../../src/config';
import { lampsFromUrl, lightRateCheckFromUrl, lightRateFromUrl, pageParams, qualityFromUrl, sunFromUrl } from '../../src/config';
import { LIGHT } from '../../src/content/tuning';
import { put, toQuery } from '../../src/dev/scenario';
import { LAMP_KINDS, LIGHT_RATE_CHECKS, LIGHT_RATES, paramDef, PRACTICE_KEYS, QUALITIES } from '../../src/params';
import configSource from '../../src/config.ts?raw';

/** The light's params (SPEC §11.5): `?quality`, `?lightrate`, `?sun`, and `?lamps`, and `?light`, which is gone. What the page's URL asks for, and what the mission builder offers. */

const q = (s: string) => new URLSearchParams(s);
/** Would the page with this query be a practice run (`PRACTICE`, config.ts)? */
const practice = (s: string) => PRACTICE_KEYS.some((k) => q(s).has(k));

describe('?quality', () => {
  it('with no param the light is on at full', () => {
    expect(qualityFromUrl(q(''))).toBe('full');
    expect(qualityFromUrl(q('seed=11&biome=temperate&look=spring'))).toBe('full');
  });

  it('full, low, and off give those', () => {
    expect(QUALITIES).toEqual(['full', 'low', 'off']);
    for (const quality of QUALITIES) expect(qualityFromUrl(q(`quality=${quality}`))).toBe(quality);
    expect(qualityFromUrl(q('seed=11&quality=low&sun=noon'))).toBe('low');
  });

  it('bare, empty, or a value it does not know is full', () => {
    for (const s of ['quality', 'quality=', 'quality=high', 'quality=OFF', 'quality=0', 'quality=constructor', 'quality=soft']) expect(qualityFromUrl(q(s)), s).toBe('full');
  });

  it('is not a practice param: alone it opens the title, and the whole visit plays at it', () => {
    expect(PRACTICE_KEYS).not.toContain('quality');
    expect(practice('quality=low')).toBe(false);
    expect(practice('quality=off&seed=11')).toBe(true);
  });
});

describe('?lightrate', () => {
  it('every, late, and half give those, asked for; without it, none (the page chooses)', () => {
    expect(LIGHT_RATES).toEqual(['every', 'late', 'half']);
    for (const rate of LIGHT_RATES) expect(lightRateFromUrl(q(`lightrate=${rate}`))).toBe(rate);
    expect(lightRateFromUrl(q(''))).toBeNull();
    expect(lightRateFromUrl(q('seed=11&quality=low&lightrate=half'))).toBe('half');
  });

  it('bare, empty, or a value it does not know is none asked', () => {
    for (const s of ['lightrate', 'lightrate=', 'lightrate=LATE', 'lightrate=2', 'lightrate=full', 'lightrate=constructor', 'lightrate=toString']) expect(lightRateFromUrl(q(s)), s).toBeNull();
  });

  it("is in the builder beside the quality, a select of the three, and like it no practice param", () => {
    const def = paramDef('lightrate')!;
    expect(def.group).toBe(paramDef('quality')!.group);
    expect(def.practice).toBe(paramDef('quality')!.practice);
    expect(PRACTICE_KEYS).not.toContain('lightrate');
    expect(practice('lightrate=late')).toBe(false);
    if (def.input.kind !== 'select') throw new Error('?lightrate is a select');
    expect(def.input.options().map(([id]) => id)).toEqual(['every', 'late', 'half']);
    const p = q('seed=11');
    put(p, 'lightrate', 'late');
    expect(lightRateFromUrl(q(toQuery(p)))).toBe('late');
    put(p, 'lightrate', '');
    expect(lightRateFromUrl(q(toQuery(p)))).toBeNull();
  });

  it('is kept beside ?perf, so the report plays at it', () => {
    for (const rate of LIGHT_RATES) expect(lightRateFromUrl(pageParams(q(`perf&lightrate=${rate}`)))).toBe(rate);
    expect(lightRateFromUrl(pageParams(q('perf')))).toBeNull();
  });
});

describe('?lightratecheck', () => {
  it('slow and fast give those; anything else, nothing pretended', () => {
    expect(LIGHT_RATE_CHECKS).toEqual(['slow', 'fast']);
    for (const c of LIGHT_RATE_CHECKS) expect(lightRateCheckFromUrl(q(`lightratecheck=${c}`))).toBe(c);
    for (const s of ['', 'lightratecheck', 'lightratecheck=', 'lightratecheck=SLOW', 'lightratecheck=late', 'lightratecheck=constructor']) expect(lightRateCheckFromUrl(q(s)), s).toBeNull();
  });

  it("is a select beside the rate in the builder, like ?lightcheck no practice param, and kept beside ?perf", () => {
    const def = paramDef('lightratecheck')!;
    expect(def).toMatchObject({ group: 'ground', practice: false, input: { kind: 'select' } });
    if (def.input.kind !== 'select') throw new Error('?lightratecheck is a select');
    expect(def.input.options().map(([id]) => id)).toEqual(['slow', 'fast']);
    expect(practice('lightratecheck=slow')).toBe(false);
    expect(lightRateCheckFromUrl(pageParams(q('perf&lightratecheck=slow')))).toBe('slow');
  });
});

describe('?light is gone', () => {
  /** Every parser of the page's URL in config.ts, by name. */
  const parsers = Object.entries(config as Record<string, unknown>).filter((e): e is [string, (p: URLSearchParams) => unknown] => e[0].endsWith('FromUrl') && typeof e[1] === 'function');
  const links = ['', 'seed=11&biome=temperate&look=spring&laser=near&jeep=alone&spawn=lightTank:2,infantry:3', 'seed=11&biome=temperate&look=spring&approach=river&sun=morning', 'quality=low', 'seed=4&condition=night&quality=off'];

  it('nothing reads it, and the builder offers it no more', () => {
    expect(paramDef('light')).toBeUndefined();
    expect(configSource).not.toMatch(/(get|has)\('light'\)/);
    expect('lightFromUrl' in config).toBe(false);
  });

  it('bare, with any value, alone or with other params, the setup a URL gives is the same with it as without', () => {
    expect(parsers.length).toBeGreaterThan(40);
    for (const link of links) {
      for (const light of ['light', 'light=', 'light=soft', 'light=stepped', 'light=smooth', 'light=off', 'light=1']) {
        const withIt = [light, link].filter(Boolean).join('&');
        for (const [name, read] of parsers) expect(read(q(withIt)), `${name}: ?${withIt}`).toEqual(read(q(link)));
        expect(practice(withIt), `?${withIt}`).toBe(practice(link));
      }
    }
  });

  it('is no longer a practice param: alone it opens the title; with a battle\'s params it is that battle', () => {
    expect(PRACTICE_KEYS).not.toContain('light');
    expect(practice('light')).toBe(false);
    expect(practice('light=smooth')).toBe(false);
    expect(practice('light&seed=11')).toBe(true);
  });

  it('a link the builder writes leaves it out', () => {
    expect(toQuery(q('light&seed=11&sun=noon'))).toBe('?seed=11&sun=noon');
    expect(toQuery(q('light=stepped&quality=low'))).toBe('?quality=low');
  });
});

describe('?sun', () => {
  it('names a time of day in the light table, at full and at low', () => {
    for (const time of ['morning', 'noon', 'afternoon', 'night'] as const) {
      expect(sunFromUrl(q(`sun=${time}`))).toBe(time);
      expect(sunFromUrl(q(`quality=low&sun=${time}`))).toBe(time);
    }
    expect(Object.keys(LIGHT.sun)).toEqual(['morning', 'noon', 'afternoon', 'night']);
  });

  it("is the battle's own without the param, bare, or with a value it does not know", () => {
    expect(sunFromUrl(q(''))).toBeNull();
    expect(sunFromUrl(q('sun'))).toBeNull();
    expect(sunFromUrl(q('sun=dusk'))).toBeNull();
    expect(sunFromUrl(q('sun=Noon'))).toBeNull();
    // A name every object has is no time of day.
    expect(sunFromUrl(q('sun=constructor'))).toBeNull();
    expect(sunFromUrl(q('sun=toString'))).toBeNull();
  });
});

describe('the mission builder', () => {
  it('offers both under Ground and weather: the time of day a practice param, the quality not', () => {
    for (const key of ['quality', 'sun']) expect(paramDef(key)?.group).toBe('ground');
    expect(paramDef('sun')!.practice).toBe(true);
    expect(paramDef('quality')!.practice).toBe(false);
  });

  it("offers the three qualities and the table's times of day, and launches with the ones picked", () => {
    const quality = paramDef('quality')!.input;
    const sun = paramDef('sun')!.input;
    if (quality.kind !== 'select' || sun.kind !== 'select') throw new Error('?quality and ?sun are selects');
    expect(quality.options().map(([id]) => id)).toEqual(['full', 'low', 'off']);
    expect(sun.options().map(([id]) => id)).toEqual(Object.keys(LIGHT.sun));
    const p = q('seed=11');
    put(p, 'quality', 'low');
    put(p, 'sun', 'night');
    const launched = q(toQuery(p));
    expect(qualityFromUrl(launched)).toBe('low');
    expect(sunFromUrl(launched)).toBe('night');
    put(p, 'quality', 'off');
    expect(qualityFromUrl(q(toQuery(p)))).toBe('off');
    put(p, 'quality', '');
    expect(qualityFromUrl(q(toQuery(p)))).toBe('full');
  });
});

describe('?lamps', () => {
  it('sets any kind of lamp on or off from the start, by commas; a kind not named is as the battle has it', () => {
    expect(Object.keys(LAMP_KINDS)).toEqual(['hull', 'enemy', 'traffic', 'street', 'building', 'search']);
    expect(lampsFromUrl(q(''))).toEqual({});
    expect(lampsFromUrl(q('seed=5&condition=night'))).toEqual({});
    expect(lampsFromUrl(q('lamps=traffic:on'))).toEqual({ traffic: 'on' });
    expect(lampsFromUrl(q('lamps=traffic:on,hull:off'))).toEqual({ traffic: 'on', hull: 'off' });
    expect(lampsFromUrl(q('lamps=hull:on,enemy:on,traffic:on'))).toEqual({ hull: 'on', enemy: 'on', traffic: 'on' });
    // The streetlights (section 8): their word, on and off, beside the others.
    expect(lampsFromUrl(q('lamps=street:on'))).toEqual({ street: 'on' });
    expect(lampsFromUrl(q('lamps=street:off,traffic:on'))).toEqual({ street: 'off', traffic: 'on' });
    // The lit buildings (section 9): their word, on and off, beside the others.
    expect(lampsFromUrl(q('lamps=building:on'))).toEqual({ building: 'on' });
    expect(lampsFromUrl(q('lamps=hull:off,enemy:off,traffic:off,street:off'))).toEqual({ hull: 'off', enemy: 'off', traffic: 'off', street: 'off' });
    expect(lampsFromUrl(q('lamps=building:off,street:on'))).toEqual({ building: 'off', street: 'on' });
    expect(LAMP_KINDS.building).toBe('Lit buildings');
    // The searchlights (section 10): their word, on and off, beside the others.
    expect(lampsFromUrl(q('lamps=search:on'))).toEqual({ search: 'on' });
    expect(lampsFromUrl(q('lamps=hull:off,enemy:off,traffic:off,street:off,building:off,search:on'))).toEqual({ hull: 'off', enemy: 'off', traffic: 'off', street: 'off', building: 'off', search: 'on' });
    expect(lampsFromUrl(q('lamps=search:off'))).toEqual({ search: 'off' });
    expect(LAMP_KINDS.search).toBe('Searchlights');
    expect(lampsFromUrl(q('lamps= hull:off , enemy:off'))).toEqual({ hull: 'off', enemy: 'off' });
    // Named twice, the last.
    expect(lampsFromUrl(q('lamps=hull:on,hull:off'))).toEqual({ hull: 'off' });
  });

  it('ignores what it does not know: a kind, a setting, or neither', () => {
    for (const s of ['lamps', 'lamps=', 'lamps=on', 'lamps=traffic', 'lamps=traffic:', 'lamps=traffic:yes', 'lamps=traffic:ON', 'lamps=traffic:battle', 'lamps=street:dim', 'lamps=streets:on', 'lamps=buildings:on', 'lamps=building:dim', 'lamps=searchlights:on', 'lamps=search:dim', 'lamps=constructor:on', 'lamps=toString:off', 'lamps=:on']) expect(lampsFromUrl(q(s)), s).toEqual({});
    expect(lampsFromUrl(q('lamps=window:on,traffic:on,hull:dim'))).toEqual({ traffic: 'on' });
  });

  it('is a practice param under Ground and weather, a text control in the builder, and launches as written', () => {
    const def = paramDef('lamps')!;
    expect(def.group).toBe('ground');
    expect(def.practice).toBe(true);
    expect(def.input.kind).toBe('text');
    for (const kind of Object.keys(LAMP_KINDS)) expect(def.help).toContain(kind);
    const p = q('seed=5&condition=night');
    put(p, 'lamps', 'traffic:on,hull:off');
    expect(lampsFromUrl(q(toQuery(p)))).toEqual({ traffic: 'on', hull: 'off' });
  });
});
