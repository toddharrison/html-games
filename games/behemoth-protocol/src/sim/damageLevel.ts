import { DAMAGE_LEVELS } from '../content/tuning';

/**
 * How hurt a part is, in the steps the whole game speaks of it in: the HUD's colors, the sparks and
 * smoke a part gives off, and the alarms all change at the same integrity (`DAMAGE_LEVELS`).
 */
export type DamageLevel = 'ok' | 'amber' | 'red' | 'critical' | 'destroyed';

export function damageLevel(frac: number): DamageLevel {
  if (frac <= 0) return 'destroyed';
  if (frac <= DAMAGE_LEVELS.critical) return 'critical';
  if (frac <= DAMAGE_LEVELS.red) return 'red';
  if (frac <= DAMAGE_LEVELS.amber) return 'amber';
  return 'ok';
}
