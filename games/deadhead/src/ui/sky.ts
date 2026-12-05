// The sky in words (SPEC 5.10.6): a star as the gazetteer tells it, and what a course's leg crosses on the slip.

import { say } from '../content/text/text.ts';
import { TRANSIT } from '../content/sky.ts';
import type { Leg } from '../sim/course.ts';
import type { Sector, Star } from '../sim/sector/types.ts';

/** A star in words: its kind and stage, its flares or pulsing, its second star. */
export function starWords(x: Star): string {
  let t = x.stage === 'neutron' ? say(`star.${x.neutron ?? 'pulsar'}`) : say(`star.${x.stage}`, { cls: say(`star.cls.${x.cls}`) });
  if (x.flare > 0) t = say('star.flares', { star: t });
  if (x.pulsing) t = say('star.pulsing', { star: t });
  if (x.second) t = say('star.second', { star: t, second: starWords(x.second) });
  return t;
}

/** How old a star is, or how long dead, in millions or billions of years (kept in thousands). */
export function ageWords(x: Star): string {
  const kyr = x.died >= 0 ? x.died : x.born;
  const my = Math.round(kyr / 1000);
  const n = my >= 1000 ? say('star.billion', { years: (my / 1000).toFixed(1) }) : my >= 1 ? say('star.million', { years: my }) : say('star.thousand', { years: Math.max(1, kyr) });
  return say(x.died >= 0 ? 'star.dead' : 'star.age', { n });
}

/** What a leg of a course crosses and does (SPEC 5.10.5), or '' for nothing. */
export function legSky(sec: Sector, leg: Leg): string {
  const parts: string[] = [];
  if (leg.kind === 'lane') {
    const l = sec.lanes[leg.lane]!;
    const seen: string[] = [];
    for (const st of l.stretches ?? []) {
      const g = sec.sky?.regions[st.region];
      if (!g) continue;
      const name = g.name || say(`sky.kind.${g.kind}`);
      if (!seen.includes(name)) seen.push(name);
    }
    if (seen.length) parts.push(say('course.crosses', { what: seen.join(', ') }));
    if (l.slow) parts.push(say('course.slow', { n: l.slow }));
    if (l.bend) parts.push(say('course.bend', { n: l.bend }));
  } else {
    const y = sec.systems[leg.system]!;
    if (y.star && (y.star.flare > 0 || y.star.pulsing)) parts.push(say('course.flares'));
    if (y.bodies.some((b) => TRANSIT.scrape.rocks.includes(sec.bodies[b]!.kind))) parts.push(say('course.rocks'));
  }
  return parts.join('; ');
}
