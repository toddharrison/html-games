// The bot in any hull she may own (SPEC 17.7, 8.9.1; ships item 15): the class is asked for on the form as a
// player asks; where no lender holds one she gets a Dray, and the report counts that run out of the class's.

import { describe, expect, it } from 'vitest';
import { OWN_CLASSES } from '../src/content/ships/classes.ts';
import { hashValue } from '../src/sim/hash.ts';
import { newGame } from '../src/sim/newGame.ts';
import { startFor } from '../src/sim/sector/present.ts';
import { presetSetup } from '../src/sim/setup.ts';
import { replay } from '../src/sim/step.ts';
import { botReport, playBot } from '../src/tools/bot.ts';
import { PINS } from '../src/tools/pins.ts';

// The form a player fills in for a Sumpter on the pin whose sector has every trade class on a lender's lot.
const form = presetSetup(PINS.everyClass);
form.applicant.shipClass = 'sumpter';

describe('the bot in a class', () => {
  it('starts in a class the sector holds, and replays from its own form', () => {
    const r = playBot(PINS.everyClass, { maxDays: 5, crew: 2, upkeep: true, shipClass: 'sumpter' });
    expect(r.flew).toBe('sumpter');
    expect(r.state.ship.plan).toBe('sumpter');
    expect(hashValue(replay(form, r.recorded, r.state.tick))).toBe(hashValue(r.state));
    const named = botReport([r], { maxDays: 5, crew: 2, upkeep: true, shipClass: 'sumpter' });
    expect(named).toContain('Class asked for: sumpter; of 1 seeds, 1 flew her.');
    expect(named).toContain('in a sumpter');
    expect(botReport([r], { maxDays: 5, crew: 2, upkeep: true })).not.toContain('Class asked for');
  }, 60000);

  it('gets a Dray where no lender holds the class, and the report counts her out', () => {
    // Asked of the seed: a class no lender in its sector holds (the Sumpter's game is made already).
    const sector = newGame(form).sector;
    const cls = OWN_CLASSES.find((c) => !startFor(sector, c));
    expect(cls, 'a class no lender holds').toBeDefined();
    const r = playBot(PINS.everyClass, { maxDays: 0, shipClass: cls });
    expect(r.flew).toBe('dray');
    expect(r.state.ship.plan).toBe('dray');
    const text = botReport([r], { maxDays: 0, shipClass: cls });
    expect(text).toContain(`of 1 seeds, 0 flew her; 1 got a Dray, no lender holding a ${cls}: ${PINS.everyClass}.`);
    expect(text).not.toContain('Endings:');
  }, 60000);

  // A Tun's casks take only fuel and ice (SPEC 8.9.1): her keeper buys a load of her own of them, nothing they don't
  // take, and signs no mail run. On the pin with every trade class on a lender's lot; alone, the cheaper run to replay.
  it('in a Tun, takes work her casks carry', () => {
    const o = { maxDays: 22, upkeep: true, shipClass: 'tun' } as const;
    const r = playBot(PINS.everyClass, o);
    expect(r.flew).toBe('tun');
    expect(r.recorded.some((x) => x.cmd.c === 'buy' && (x.cmd.good === 'fuel' || x.cmd.good === 'ice'))).toBe(true);
    expect(r.recorded.some((x) => x.cmd.c === 'buy' && x.cmd.good !== 'fuel' && x.cmd.good !== 'ice')).toBe(false);
    // The postmaster offers her a run all the same; she takes no sacks, so she doesn't sign it.
    expect(r.recorded.some((x) => x.cmd.c === 'mailContract')).toBe(false);
    const tun = presetSetup(PINS.everyClass);
    tun.applicant.shipClass = 'tun';
    expect(hashValue(replay(tun, r.recorded, r.state.tick))).toBe(hashValue(r.state));
  }, 60000);
});
