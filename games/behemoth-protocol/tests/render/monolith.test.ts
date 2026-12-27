import { describe, expect, it, vi } from 'vitest';
import { battleLayout } from '../../src/config';
import { charsIn } from '../../src/render/text/textLayout';
import { hullHalf, lampsShown, MONO, MONO_LAMPS } from '../../src/render/oldPictures/monolithArt';
import { leadReadout, LEAD_STEPS, postReadout, prowInFrame, prowTop } from '../../src/render/views/monolithView';
import type { CommandState, MobileCommand } from '../../src/sim/objective';

/** The Monolith on screen (render/views/monolithView.ts): the HUD's lead and post rows, and where the prow is drawn. */

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

describe("the HUD's lead", () => {
  const CEILING = 312;

  it('reads in whole metres (two world units a metre), rounded up, any lead at all at least one', () => {
    expect(leadReadout(312, CEILING, false)).toMatchObject({ label: 'Lead', value: '156m', fill: 1 });
    expect(leadReadout(150, CEILING, false).value).toBe('75m');
    expect(leadReadout(151, CEILING, false).value).toBe('76m');
    expect(leadReadout(0.4, CEILING, false).value).toBe('1m');
  });

  it('grows more urgent as it shrinks: clear, closing, close, caught', () => {
    expect(leadReadout(CEILING, CEILING, false).level).toBe('clear');
    expect(leadReadout(CEILING * LEAD_STEPS.closing + 1, CEILING, false).level).toBe('clear');
    expect(leadReadout(CEILING * LEAD_STEPS.closing - 1, CEILING, false).level).toBe('closing');
    expect(leadReadout(CEILING * LEAD_STEPS.close - 1, CEILING, false).level).toBe('close');
    expect(leadReadout(0, CEILING, true)).toMatchObject({ label: 'Lead', value: 'CAUGHT', level: 'caught', fill: 0 });
  });

  it('ends with the Monolith: no distance once it has destroyed itself', () => {
    expect(leadReadout(null, CEILING, false)).toMatchObject({ label: 'Monolith', value: 'destroyed', level: 'destroyed', fill: 0 });
  });

  it('fills its bar as a share of the ceiling, never past it', () => {
    expect(leadReadout(CEILING / 2, CEILING, false).fill).toBeCloseTo(0.5);
    expect(leadReadout(CEILING * 3, CEILING, false).fill).toBe(1);
  });
});

describe("the HUD's lead and post rows fit the left panel", () => {
  for (const [w, h] of [[480, 270], [576, 324], [640, 360]] as const) {
    it(`at ${w} wide`, () => {
      const { fieldX } = battleLayout({ width: w, height: h }, 16);
      // The left panel's rows (render/hud/hud.ts): 6 px in from either side.
      const chars = charsIn(fieldX - 12);
      const leads = [leadReadout(4180, 4180, false), leadReadout(0, 312, true), leadReadout(null, 312, false)];
      for (const r of leads) expect(`${r.label} ${r.value}`.length, `${r.label} ${r.value}`).toBeLessThanOrEqual(chars);
      const mobiles: (MobileCommand | undefined)[] = [undefined, { state: 'parked' }, { state: 'running' }, { state: 'escaped' }];
      for (const state of ['waiting', 'standing', 'destroyed', 'lost'] as CommandState[]) {
        for (const mobile of mobiles) {
          const r = postReadout(state, chars, mobile);
          expect(`${r.label} ${r.value}`.length, `${r.label} ${r.value}`).toBeLessThanOrEqual(chars);
          expect(r.label.endsWith('..')).toBe(false);
        }
      }
    });
  }

  it('names the post in full where there is room, and its state always', () => {
    expect(postReadout('waiting', 27)).toMatchObject({ label: 'Command post', value: 'ahead' });
    expect(postReadout('lost', 27).value).toBe('missed');
    expect(postReadout('destroyed', 21)).toMatchObject({ label: 'Post', value: 'destroyed' });
  });

  it('the mobile post (a Pursuit’s since Dec 22) in the words of the Breach’s mobile post: ahead, parked, running, destroyed, escaped, or missed', () => {
    const say = (state: CommandState, mobile: MobileCommand) => postReadout(state, 27, mobile);
    expect(say('waiting', { state: 'parked' })).toMatchObject({ label: 'Mobile post', value: 'ahead' });
    expect(say('standing', { state: 'parked' }).value).toBe('parked');
    expect(say('standing', { state: 'running' }).value).toBe('running');
    expect(say('destroyed', { state: 'running' }).value).toBe('destroyed');
    expect(say('lost', { state: 'escaped' }).value).toBe('escaped');
    // Left behind, or gone under the Monolith.
    expect(say('lost', { state: 'running' }).value).toBe('missed');
    expect(say('lost', { state: 'parked' }).value).toBe('missed');
  });
});

describe("the prow's place in the frame", () => {
  const FRAME = 324;

  it("sits at the frame's foot: its teeth just ahead of the sim's prow line", () => {
    // The prow line on the frame's trailing edge: the teeth show at the very bottom.
    expect(prowTop(1000, 1000, FRAME)).toBe(FRAME - MONO.teeth);
    // 100 units into the frame: 100 px up from the bottom.
    expect(prowTop(1100, 1000, FRAME)).toBe(FRAME - 100 - MONO.teeth);
    // Behind the frame: below the bottom.
    expect(prowTop(900, 1000, FRAME)).toBeGreaterThan(FRAME);
  });

  it('covers everything behind its line down past the bottom of the tallest frame, with room for a shake', () => {
    // The highest the prow ever reaches (an Immobilized hull's middle, at the frame's furthest anchor).
    const top = prowTop(1000 + 0.55 * 360, 1000, 360);
    expect(top + MONO.h).toBeGreaterThan(360 + 24);
    // Wider than the widest field (640: 24 tiles of 16), with room for a shake either side.
    expect(MONO.w).toBeGreaterThanOrEqual(24 * 16 + 2 * 24);
  });

  it('is a tank at every width: a tread down each edge of the field, and its hull between them with lamps on it', () => {
    for (const [w, h] of [[480, 270], [576, 324], [640, 360]] as const) {
      const { fieldW } = battleLayout({ width: w, height: h }, 16);
      // The treads together take a quarter to a third of the field; the hull's texture reaches under both.
      expect((2 * MONO.tread.w) / fieldW).toBeGreaterThan(0.24);
      expect((2 * MONO.tread.w) / fieldW).toBeLessThan(0.34);
      expect(MONO.w / 2).toBeGreaterThan(hullHalf(fieldW));
      // Only the lamps between the treads are lit, and never fewer than three.
      const lit = lampsShown(fieldW);
      expect(lit.length).toBeGreaterThanOrEqual(3);
      for (const l of lit) expect(Math.abs(l.x + 1 - MONO.w / 2)).toBeLessThan(hullHalf(fieldW));
    }
    // On the widest field every lamp shows.
    expect(lampsShown(384)).toHaveLength(MONO_LAMPS.length);
  });

  it('comes back into the frame only once it has clearly left it, and clearly returned', () => {
    // As the battle opens the prow counts as in (its teeth 13 px inside the foot), and a prow just under the foot stays in.
    expect(prowInFrame(FRAME - 13, FRAME, true)).toBe(true);
    expect(prowInFrame(FRAME + 37, FRAME, true)).toBe(true);
    // A practice battle's far-off start: out on the first look.
    expect(prowInFrame(FRAME + 200, FRAME, true)).toBe(false);
    // In: it stays in until it's well out of sight.
    expect(prowInFrame(FRAME + 4, FRAME, true)).toBe(true);
    expect(prowInFrame(FRAME + 60, FRAME, true)).toBe(false);
    // Out: it stays out until it's plainly showing.
    expect(prowInFrame(FRAME - 2, FRAME, false)).toBe(false);
    expect(prowInFrame(FRAME - 20, FRAME, false)).toBe(true);
  });
});
