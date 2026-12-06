// Gear handed on and sold back (SPEC 11.6; the user, 2026-12-05): from one person aboard to another or the
// locker, one of a kind each; an outfitter buys what it would sell, at a discount; the ship's gear stays when a
// hand goes on fair terms.

import { describe, expect, it } from 'vitest';
import { GEAR, OUTFITTER } from '../src/content/trouble.ts';
import { TEXT } from '../src/content/text/text.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { takeOff } from '../src/sim/crew.ts';
import { gearBid, gearBonus, gearOf, handRefused, LOCKER, outfitter, sellGearRefused } from '../src/sim/gear.ts';
import { CAPTAIN } from '../src/sim/newGame.ts';
import { portOf } from '../src/sim/port.ts';
import type { GameState } from '../src/sim/state.ts';
import { crewed, goAshore } from './helpers.ts';

const hand = (s: GameState) => s.people.find((p) => p.role === 'crew')!;

// Each test makes a game (a second or two here; the CI runner is up to five times slower): a minute each.
describe('gear handed on (SPEC 11.6)', { timeout: 60_000 }, () => {
  it('a good tool roll goes to the hand at the engine; the lesser one they carried comes back', () => {
    const s = crewed('gear-hand', 1);
    const me = s.people[0]!;
    const h = hand(s);
    me.gear = [{ kind: 'toolRoll', quality: 2 }];
    h.gear = [{ kind: 'toolRoll', quality: 1 }];
    expect(applyCommand(s, { c: 'hand', from: CAPTAIN, to: h.id, kind: 'toolRoll', quality: 2 })).toBe(true);
    expect(h.gear).toEqual([{ kind: 'toolRoll', quality: 2 }]);
    expect(me.gear).toEqual([{ kind: 'toolRoll', quality: 1 }]);
    expect(gearBonus(h, 'mechanics')).toBe(OUTFITTER.bonus[2]);
    expect(s.log.at(-1)!.key).toBe('log.gearHanded');
    // Not a lesser one to someone with a better; not what she doesn't hold.
    expect(handRefused(s, CAPTAIN, h.id, 'toolRoll', 1)).toBe('why.haveIt');
    expect(handRefused(s, CAPTAIN, h.id, 'vest', 1)).toBe('why.notHeld');
    expect(applyCommand(s, { c: 'hand', from: CAPTAIN, to: CAPTAIN, kind: 'toolRoll', quality: 1 })).toBe(false);
  });

  it('the locker holds what nobody carries, several of a kind, and gives it out again', () => {
    const s = crewed('gear-locker', 1);
    const me = s.people[0]!;
    const h = hand(s);
    me.gear = [{ kind: 'sidearm', quality: 1 }, { kind: 'toolRoll', quality: 1 }];
    h.gear = [{ kind: 'toolRoll', quality: 2 }];
    expect(applyCommand(s, { c: 'hand', from: CAPTAIN, to: LOCKER, kind: 'toolRoll', quality: 1 })).toBe(true);
    expect(applyCommand(s, { c: 'hand', from: h.id, to: LOCKER, kind: 'toolRoll', quality: 2 })).toBe(true);
    expect(gearOf(s, LOCKER)).toEqual([{ kind: 'toolRoll', quality: 2 }, { kind: 'toolRoll', quality: 1 }]);
    expect(me.gear).toEqual([{ kind: 'sidearm', quality: 1 }]);
    expect(applyCommand(s, { c: 'hand', from: LOCKER, to: h.id, kind: 'toolRoll', quality: 1 })).toBe(true);
    // Trading up out of the locker puts the lesser one back in it.
    expect(applyCommand(s, { c: 'hand', from: LOCKER, to: h.id, kind: 'toolRoll', quality: 2 })).toBe(true);
    expect(h.gear).toEqual([{ kind: 'toolRoll', quality: 2 }]);
    expect(gearOf(s, LOCKER)).toEqual([{ kind: 'toolRoll', quality: 1 }]);
  });

  it('a better one bought puts the old one in the locker', () => {
    const s = crewed('gear-buy', 1);
    goAshore(s);
    const port = portOf(s, s.ship.docked!)!;
    port.size = Math.max(port.size, OUTFITTER.goodSize);
    s.money = 5000;
    expect(applyCommand(s, { c: 'gear', who: CAPTAIN, kind: 'toolRoll', quality: 1 })).toBe(true);
    expect(applyCommand(s, { c: 'gear', who: CAPTAIN, kind: 'toolRoll', quality: 2 })).toBe(true);
    expect(s.people[0]!.gear).toEqual([{ kind: 'toolRoll', quality: 2 }]);
    expect(s.locker).toEqual([{ kind: 'toolRoll', quality: 1 }]);
  });

  it('a hand signed off on fair terms leaves the ship\'s gear in the locker; one who dies aboard leaves it too', () => {
    const s = crewed('gear-leave', 2);
    goAshore(s);
    portOf(s, s.ship.docked!)!.size = 4;
    const [a, b] = s.people.filter((p) => p.role === 'crew');
    a!.gear = [{ kind: 'toolRoll', quality: 2 }];
    b!.gear = [{ kind: 'medKit', quality: 1 }];
    a!.crew!.owed = 0;
    expect(applyCommand(s, { c: 'discharge', who: a!.id, letter: 'honest' })).toBe(true);
    expect(s.locker).toEqual([{ kind: 'toolRoll', quality: 2 }]);
    takeOff(s, b!, 'dead');
    expect(s.locker).toEqual([{ kind: 'medKit', quality: 1 }, { kind: 'toolRoll', quality: 2 }]);
  });

  it('one sent off owed walks away with what they carry', () => {
    const s = crewed('gear-gone', 1);
    goAshore(s);
    const h = hand(s);
    h.gear = [{ kind: 'toolRoll', quality: 2 }];
    h.crew!.owed = 500;
    s.money = 0;
    expect(applyCommand(s, { c: 'discharge', who: h.id, letter: 'honest' })).toBe(true);
    expect(s.locker).toEqual([]);
    expect(s.log.some((l) => l.key === 'log.gearGone')).toBe(true);
  });
});

describe('gear sold back (SPEC 11.6)', { timeout: 60_000 }, () => {
  it('an outfitter gives half for what it would sell, from anyone aboard or the locker', () => {
    const s = crewed('gear-sell', 1);
    goAshore(s);
    expect(outfitter(s).length).toBeGreaterThan(0);
    const me = s.people[0]!;
    me.gear = [{ kind: 'toolRoll', quality: 1 }];
    s.locker = [{ kind: 'blade', quality: 1 }];
    const money = s.money;
    expect(gearBid(s, 'toolRoll', 1)).toBe(Math.floor((GEAR.toolRoll.price[0] * OUTFITTER.buyBack) / 100));
    expect(applyCommand(s, { c: 'sellGear', from: CAPTAIN, kind: 'toolRoll', quality: 1 })).toBe(true);
    expect(applyCommand(s, { c: 'sellGear', from: LOCKER, kind: 'blade', quality: 1 })).toBe(true);
    expect(s.money).toBe(money + GEAR.toolRoll.price[0] / 2 + GEAR.blade.price[0] / 2);
    expect(me.gear).toEqual([]);
    expect(s.locker).toEqual([]);
    expect(s.receipts.at(-1)).toMatchObject({ kind: 'gear', amount: GEAR.blade.price[0] / 2 });
    expect(applyCommand(s, { c: 'sellGear', from: CAPTAIN, kind: 'toolRoll', quality: 1 })).toBe(false);
  });

  it('it doesn\'t want what it couldn\'t sell here: the good grade at a small port, arms where the law says none', () => {
    const s = crewed('gear-unwanted', 1);
    goAshore(s);
    const here = s.ship.docked!;
    const port = portOf(s, here)!;
    port.size = OUTFITTER.size;
    s.people[0]!.gear = [{ kind: 'toolRoll', quality: 2 }, { kind: 'sidearm', quality: 1 }];
    expect(gearBid(s, 'toolRoll', 2)).toBeNull();
    expect(sellGearRefused(s, CAPTAIN, 'toolRoll', 2)).toBe('why.notWanted');
    port.size = OUTFITTER.goodSize;
    expect(sellGearRefused(s, CAPTAIN, 'toolRoll', 2)).toBeNull();
    const owner = s.sector.places[here]!.owner;
    if (owner >= 0) {
      s.sector.polities[owner]!.laws.find((l) => l.subject === 'carry')!.status = 'none';
      expect(sellGearRefused(s, CAPTAIN, 'sidearm', 1)).toBe('why.notWanted');
    }
    port.size = 1;
    expect(sellGearRefused(s, CAPTAIN, 'toolRoll', 2)).toBe('why.noOutfitter');
    s.ship.docked = null;
    expect(applyCommand(s, { c: 'sellGear', from: CAPTAIN, kind: 'toolRoll', quality: 2 })).toBe(false);
  });

  it('has its words', () => {
    for (const k of ['log.gearHanded', 'log.gearSold', 'log.gearGone', 'gear.locker', 'gear.head', 'gear.note', 'gear.holder.you', 'gear.holder.locker', 'gear.none', 'outfitter.sell', 'outfitter.sellNote', 'outfitter.sellBid', 'outfitter.notWanted', 'why.notHeld', 'why.notWanted', 'why.noOutfitter'])
      expect(TEXT[k], k).toBeTruthy();
  });
});
