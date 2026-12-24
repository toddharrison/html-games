import { PAL } from '../palette';
import { damageLevel } from '../../sim/damageLevel';

/** A part's integrity as a HUD color: good, worn (amber), bad, or dim once destroyed. The depot's panel, the map, and events color text with it. */
export function integrityColor(frac: number): string {
  const level = damageLevel(frac);
  if (level === 'ok') return PAL.good;
  if (level === 'amber') return PAL.warn;
  if (level === 'destroyed') return PAL.hudDim;
  return PAL.bad;
}
