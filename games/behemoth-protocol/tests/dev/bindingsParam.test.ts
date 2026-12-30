import { describe, expect, it } from 'vitest';
import { loadoutOf, slotRows, writeLoadout } from '../../src/dev/scenario';
import { paramDef, paramValue, PRACTICE_KEYS } from '../../src/params';
import { bindingOf, channelsOf } from '../../src/sim/depot';
import { applyBindings, practiceBehemoth, practiceRun } from '../../src/sim/practice';
import type { BehemothSnapshot } from '../../src/sim/run';

/** The practice Behemoth a query builds. */
const build = (q: string) => practiceBehemoth(loadoutOf(new URLSearchParams(q)));
const stored = (b: BehemothSnapshot, slot: string) => b.hardpoints.find((h) => h.slot === slot)!.binding;

describe('?bindings= (what fires a weapon, by slot)', () => {
  it('is declared, parsed, and makes a practice run like ?shells=', () => {
    expect(paramDef('bindings')).toBeDefined();
    expect(PRACTICE_KEYS).toContain('bindings');
    expect(paramValue('bindings', new URLSearchParams({ bindings: 'flankL:auto,turret:rmb' }))).toEqual({ flankL: 'auto', turret: 'rmb' });
    expect(loadoutOf(new URLSearchParams({ bindings: 'prow:auto' })).bindings).toEqual({ prow: 'auto' });
  });

  it('binds what it is asked, storing the default as null', () => {
    const b = build('bindings=prow:auto,turret:rmb,flankL:auto,flankR:space');
    expect(bindingOf(b, 'prow')).toBe('auto');
    expect(bindingOf(b, 'turret')).toBe('rmb');
    expect(bindingOf(b, 'flankR')).toBe('space');
    expect(stored(b, 'prow')).toBe('auto');
    // The flank guns are on Auto anyway: stored as the default.
    expect(bindingOf(b, 'flankL')).toBe('auto');
    expect(stored(b, 'flankL')).toBeNull();
    // A slot it doesn't name keeps what the build gave it.
    expect(bindingOf(b, 'spine')).toBe('space');
    expect(stored(b, 'spine')).toBeNull();
    expect(channelsOf(b).used).toBe(1);
  });

  it('drops what the slot does not allow, unknown slots, unknown bindings, and emptied slots', () => {
    const b = build('weapons=prow:-&bindings=turret:auto,pd:lmb,nowhere:rmb,spine:mouse,prow:auto');
    expect(bindingOf(b, 'turret')).toBe('lmb');
    expect(bindingOf(b, 'pd')).toBe('auto');
    expect(bindingOf(b, 'spine')).toBe('space');
    expect(bindingOf(b, 'prow')).toBeNull();
    expect(b.hardpoints.every((h) => h.binding === null)).toBe(true);
  });

  it('drops Auto past the fire-control channels, in the order asked', () => {
    // A Class II has two channels: three weapons asked onto Auto, the first two kept.
    const b = build('addons=sponsonL&bindings=prow:auto,spine:auto,sponsonL:auto');
    expect(channelsOf(b)).toEqual({ used: 2, max: 2 });
    expect(['prow', 'spine', 'sponsonL'].map((s) => bindingOf(b, s))).toEqual(['auto', 'auto', 'rmb']);
    const c = build('addons=sponsonL&bindings=sponsonL:auto,prow:auto,spine:auto');
    expect(['prow', 'spine', 'sponsonL'].map((s) => bindingOf(c, s))).toEqual(['auto', 'space', 'auto']);
    // With the Auto link's third channel, all three.
    const d = build('addons=sponsonL&mods=fireControl.channel:1&bindings=prow:auto,spine:auto,sponsonL:auto');
    expect(channelsOf(d)).toEqual({ used: 3, max: 3 });
  });

  it('takes a weapon off Auto before putting the next one on, so freeing a channel makes room', () => {
    // Channels full from the build; the URL frees one after asking for a third Auto.
    const b = build('addons=sponsonL&bindings=prow:auto,spine:auto');
    applyBindings(b, { sponsonL: 'auto', prow: 'rmb' });
    expect(['prow', 'spine', 'sponsonL'].map((s) => bindingOf(b, s))).toEqual(['rmb', 'auto', 'auto']);
    expect(stored(b, 'prow')).toBeNull();
    expect(channelsOf(b)).toEqual({ used: 2, max: 2 });
  });

  it("binds a Dreadnought's battery mounts", () => {
    const b = build('chassis=dreadnought&bindings=battLM:auto,battL1:rmb,battRM:space');
    expect(['battLM', 'battL1', 'battRM'].map((s) => bindingOf(b, s))).toEqual(['auto', 'rmb', 'space']);
  });

  it('the practice run and the builder build the same Behemoth, bindings included', () => {
    const p = new URLSearchParams({ addons: 'sponsonL,dorsalRing', bindings: 'sponsonL:auto,prow:auto,spine:auto,turret:rmb,dorsalRing:space' });
    expect(practiceRun(9, loadoutOf(p)).behemoth).toEqual(practiceBehemoth(loadoutOf(p)));
    expect(practiceRun(9, loadoutOf(p)).behemoth.hardpoints.find((h) => h.slot === 'dorsalRing')!.binding).toBe('space');
  });
});

describe('the builder model writes and reads bindings', () => {
  it('writes only what differs from what the slot would fire on anyway, and reads it back', () => {
    const p = new URLSearchParams();
    writeLoadout(p, { addons: [], trailer: null, weapons: {}, shells: {}, bindings: { prow: 'auto', flankL: 'auto', turret: 'rmb', spine: 'space' } });
    expect(p.get('bindings')).toBe('prow:auto,turret:rmb');
    const rows = slotRows(p);
    const row = (id: string) => rows.find((r) => r.id === id)!;
    expect(row('prow')).toMatchObject({ binding: 'auto', asked: 'auto', stockBinding: 'rmb', bindings: ['lmb', 'rmb', 'space', 'key1', 'key2', 'key3', 'auto'] });
    expect(row('turret')).toMatchObject({ binding: 'rmb', asked: 'rmb', stockBinding: 'lmb', bindings: ['lmb', 'rmb', 'space', 'key1', 'key2', 'key3'] });
    expect(row('flankL')).toMatchObject({ binding: 'auto', asked: null, stockBinding: 'auto' });
    expect(row('pd').bindings).toEqual(['auto']);
  });

  it('writes and reads a fire key, offered or not (one not offered falls back in battle)', () => {
    const p = new URLSearchParams();
    writeLoadout(p, { addons: [], trailer: null, weapons: {}, shells: {}, bindings: { prow: 'key1', turret: 'key3' } });
    expect(p.get('bindings')).toBe('prow:key1,turret:key3');
    const rows = slotRows(p);
    expect(rows.find((r) => r.id === 'prow')).toMatchObject({ binding: 'key1', asked: 'key1' });
    expect(rows.find((r) => r.id === 'turret')).toMatchObject({ binding: 'key3', asked: 'key3' });
  });

  it("drops a binding the slot's new weapon doesn't allow, and one on an emptied slot", () => {
    const p = new URLSearchParams();
    writeLoadout(p, { addons: [], trailer: null, weapons: { prow: '-', flankL: 'pdLaser' }, shells: {}, bindings: { prow: 'auto', flankL: 'rmb', turret: 'space' } });
    expect(p.get('bindings')).toBe('turret:space');
  });

  it('keeps a binding refused for want of a channel, and shows what fires instead', () => {
    const p = new URLSearchParams();
    writeLoadout(p, { addons: ['sponsonL'], trailer: null, weapons: {}, shells: {}, bindings: { prow: 'auto', spine: 'auto', sponsonL: 'auto' } });
    expect(p.get('bindings')).toBe('prow:auto,spine:auto,sponsonL:auto');
    const sponson = slotRows(p).find((r) => r.id === 'sponsonL')!;
    expect(sponson).toMatchObject({ asked: 'auto', binding: 'rmb' });
  });

  it('a pod in a trailer bay can be bound', () => {
    const p = new URLSearchParams({ trailer: 'missilePod' });
    const pod = slotRows(p).find((r) => r.pod)!;
    const other = pod.bindings.find((x) => x !== pod.stockBinding)!;
    writeLoadout(p, { addons: [], trailer: { id: 'trailer', bays: ['missilePod', null] }, weapons: {}, shells: {}, bindings: { [pod.id]: other } });
    expect(bindingOf(practiceBehemoth(loadoutOf(p)), pod.id)).toBe(other);
  });
});

describe("?bindings= on a Dreadnought (its turrets take Auto at two channels each)", () => {
  const both = (q: string) => {
    const p = new URLSearchParams(`chassis=dreadnought&${q}`);
    return [practiceRun(9, loadoutOf(p)).behemoth, practiceBehemoth(loadoutOf(p))];
  };
  const turrets = (b: BehemothSnapshot) => [bindingOf(b, 'turret'), bindingOf(b, 'aftTurret')];

  it('with none asked, the practice run and the readout agree: aft on Auto, fore on LMB, 2/3', () => {
    for (const b of both('')) {
      expect(turrets(b)).toEqual(['lmb', 'auto']);
      expect(channelsOf(b)).toEqual({ used: 2, max: 3 });
    }
    const [run, readout] = both('');
    expect(run).toEqual(readout);
  });

  it('aftTurret:lmb puts the aft turret back on LMB and frees both channels', () => {
    for (const b of both('bindings=aftTurret:lmb')) {
      expect(turrets(b)).toEqual(['lmb', 'lmb']);
      expect(channelsOf(b)).toEqual({ used: 0, max: 3 });
    }
  });

  it('turret:auto on the stock hull is refused (4 of 3), and the builder shows the refusal', () => {
    for (const b of both('bindings=turret:auto')) {
      expect(turrets(b)).toEqual(['lmb', 'auto']);
      expect(channelsOf(b)).toEqual({ used: 2, max: 3 });
    }
    const fore = slotRows(new URLSearchParams('chassis=dreadnought&bindings=turret:auto')).find((r) => r.id === 'turret')!;
    expect(fore).toMatchObject({ asked: 'auto', binding: 'lmb' });
  });

  it('turret:auto,aftTurret:lmb swaps them: fore on Auto, aft on LMB, 2/3', () => {
    for (const b of both('bindings=turret:auto,aftTurret:lmb')) {
      expect(turrets(b)).toEqual(['auto', 'lmb']);
      expect(channelsOf(b)).toEqual({ used: 2, max: 3 });
    }
  });

  it('with a fourth channel, turret:auto puts both on Auto, 4/4', () => {
    for (const b of both('mods=fireControl.channel:1&bindings=turret:auto')) {
      expect(turrets(b)).toEqual(['auto', 'auto']);
      expect(channelsOf(b)).toEqual({ used: 4, max: 4 });
    }
  });

  it("the builder offers Auto for a Dreadnought's turrets, not for a Class II's", () => {
    const rows = slotRows(new URLSearchParams('chassis=dreadnought'));
    for (const id of ['turret', 'aftTurret']) expect(rows.find((r) => r.id === id)!.bindings).toContain('auto');
    expect(rows.find((r) => r.id === 'aftTurret')!.stockBinding).toBe('auto');
    expect(slotRows(new URLSearchParams()).find((r) => r.id === 'turret')!.bindings).not.toContain('auto');
  });

  it("writeLoadout writes only what differs from the hull's starting bindings", () => {
    const untouched = new URLSearchParams('chassis=dreadnought');
    writeLoadout(untouched, { addons: [], trailer: null, weapons: {}, shells: {}, bindings: { turret: 'lmb', aftTurret: 'auto' } });
    expect(untouched.get('bindings')).toBeNull();
    const aftOnLmb = new URLSearchParams('chassis=dreadnought');
    writeLoadout(aftOnLmb, { addons: [], trailer: null, weapons: {}, shells: {}, bindings: { turret: 'lmb', aftTurret: 'lmb' } });
    expect(aftOnLmb.get('bindings')).toBe('aftTurret:lmb');
    expect(turrets(practiceBehemoth(loadoutOf(aftOnLmb)))).toEqual(['lmb', 'lmb']);
    expect(slotRows(aftOnLmb).find((r) => r.id === 'aftTurret')).toMatchObject({ asked: 'lmb', binding: 'lmb', stockBinding: 'auto' });
  });
});
