// The hearing rule against the real sounds (SPEC 19.6, docs/features/11-sound.md): on the scenes' states, played by
// commands, what the sim made this tick reaches the scientist's ear with its caption. A ray fired from the hand
// (the cells scene ends on the tick it fired), the breakout (wrong), and a blow (fight); and while they go on, the
// device in hand's hum and the console's relays through a trial. About a twentieth of a second here.

import { describe, expect, it } from 'vitest';
import { HEARING } from '../src/content/sound.ts';
import { say } from '../src/content/text/index.ts';
import { hearHeld, hearNoises, type Heard } from '../src/sim/hearing.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { player } from '../src/tools/play.ts';
import { playScene } from '../src/tools/scenes.ts';
import { captionText } from '../src/ui/captions.ts';

const humOf = (s: GameState, kind: string) => s.known.kinds.find((k) => k.kind === kind)!.hum;
const one = (heard: Heard[], kind: Heard['kind']) => {
  const h = heard.filter((x) => x.kind === kind);
  expect(h).toHaveLength(1);
  expect(h[0]!.level).toBeGreaterThanOrEqual(HEARING.faint);
  return h[0]!;
};

describe('what the scenes make is heard (SPEC 19.6)', () => {
  it('a ray fired from the hand: its hum swelling by the dose, at the hand', () => {
    const s = playScene('cells').state;
    const d = s.hook.devices.find((x) => x.where === 'hand')!;
    const h = one(hearNoises(s), 'fire');
    expect(h.dose).toBe(d.dial);
    expect(h.hum).toBe(humOf(s, d.core));
    expect(captionText(h)).toBe(say(`sound.fire.${d.dial}`, { hum: say(`sound.hum.${h.hum}`) }));
  });

  it('the device in hand hums at the ear, as its hum', () => {
    const s = playScene('hand').state;
    const d = s.hook.devices.find((x) => x.where === 'hand')!;
    const h = hearHeld(s).find((x) => x.key === `hum:device:${d.n}`)!;
    expect(h.level).toBeGreaterThanOrEqual(HEARING.faint);
    expect(h.pan).toBe(0);
    expect(captionText(h)).toBe(say(`sound.hum.${humOf(s, d.core)}`));
  });

  it('the breakout, from the chamber, as masonry giving way', () => {
    const s = playScene('wrong').state;
    expect(captionText(one(hearNoises(s), 'breakout'))).toBe(say('sound.breakout'));
  });

  it("a blow landing on the applicant, at the applicant's body", () => {
    const s = playScene('fight').state;
    const h = one(hearNoises(s), 'blow');
    const me = s.bodies[0]!;
    expect(Math.abs(h.x - me.x)).toBeLessThan(1000);
    expect(captionText(h)).toBe(say('sound.blow'));
  });

  it("the console's relays click through a trial, and stop when it is done", () => {
    const r = playScene('ready');
    const p = player(r.state, r.recorded);
    p.must({ c: 'trial' });
    step(p.s);
    expect(captionText(one(hearHeld(p.s), 'relays'))).toBe(say('sound.relays'));
    p.until(() => p.s.hook.chamber.job === null);
    expect(hearHeld(p.s).some((x) => x.kind === 'relays')).toBe(false);
  });
});
