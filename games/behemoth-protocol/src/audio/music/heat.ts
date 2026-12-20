import { ENEMIES, type EnemyId } from '../../content/enemies';
import type { SimEvent } from '../../sim/events';
import { frameRight } from '../../sim/frame';
import { pursuitLead } from '../../sim/monolith';
import { unitThreat } from '../../sim/spawner';
import type { World } from '../../sim/world';
import type { MusicInput } from '@html-games/sound/music';
import { LAST_STAND } from './scores';

/**
 * How hot the fight is, for the music (SPEC §11.4 "Music", §16 Q33). Pure, render-side: it reads
 * the world and its events, never changes them.
 *
 * - **Presence** (most of it): the threat of the enemies on screen, revealed and alive.
 * - **Bumps** on top, each fading over a few seconds: hits on the Behemoth (by damage), enemy
 *   shots, a component destroyed, an alert wave sent.
 * - The **last stand** is always full heat, and brings its own theme (`LAST_STAND`): the piece's charge.
 * - A Pursuit's **Monolith** adds its own, on top of the fight's: nothing at the lead's ceiling, more
 *   as it closes, and full heat while it has the hull. So its music is quiet menace when it is far
 *   behind and the whole orchestra when it is on you, with or without a fight ahead.
 *
 * A themed big enemy is on the field from its first sighting until it dies or is left behind
 * (despawned), so one backing in and out of the frame doesn't replay its stinger. A kind may carry
 * another's theme (`EnemyDef.theme`: the twin siege tank and the barrage tank are heard as the
 * siege tank), and the theme is on the field while any of the kinds that carry it is.
 */
export const HEAT = {
  /** Threat on screen that counts as a full fight (a heavy tank is 2, a siege tank 4). */
  presenceFull: 6,
  /** Presence's share of the heat; bumps fill the rest. */
  presenceShare: 0.75,
  /** Per point of damage to the Behemoth, up to `hitMax` a hit. */
  hit: 0.012,
  hitMax: 0.3,
  /** An enemy shot fired. */
  incoming: 0.03,
  /**
   * A rifle round (an infantry regiment's, SPEC §7.12) in place of `incoming`: a full line in reach fires
   * about 7.7 a second (9.7 commanded), an infantry squad one rocket every 4.3 s, so at this a regiment
   * heats the music about as a squad does, not as thirty.
   */
  rifle: 0.001,
  componentLost: 0.3,
  alertWave: 0.25,
  /** The most the bumps can add up to. */
  bumpMax: 0.6,
  /** Seconds for the bumps to fall to about a third. */
  decay: 5,
  /** What a Monolith at the hull's heels adds (it falls to nothing at the lead's ceiling); caught is full heat. */
  monolith: 0.5,
};

/** A Monolith's share of the heat: by how much of the lead is gone, and all of it while it has the hull. */
export function monolithHeat(w: World): number {
  const m = w.monolith;
  const lead = pursuitLead(w);
  return !m || lead === null ? 0 : leadHeat(lead, m.ceiling, m.caught);
}

/** The same from the lead alone (seconds, of a ceiling's), for the sound desk too. */
export function leadHeat(lead: number, ceiling: number, caught: boolean): number {
  return caught ? 1 : HEAT.monolith * Math.max(0, 1 - lead / ceiling);
}

/** The theme a kind of enemy is heard by: its own, or the one it carries (`EnemyDef.theme`). */
function themeOf(kind: EnemyId): string {
  return ENEMIES[kind].theme ?? kind;
}

export class HeatGauge {
  private bump = 0;
  private time: number | null = null;
  private downed: string[] = [];

  /** `themed`: whether a theme (named by the kind it is for) is in the music. */
  constructor(private readonly themed: (enemy: string) => boolean) {}

  /** Takes in a frame's events. */
  observe(events: readonly SimEvent[], time: number): void {
    this.settle(time);
    for (const ev of events) {
      switch (ev.type) {
        case 'behemothHit':
          this.add(Math.min(HEAT.hitMax, ev.damage * HEAT.hit));
          break;
        case 'fire':
          if (ev.owner === 'enemy') this.add(ev.weapon === 'rifle' ? HEAT.rifle : HEAT.incoming);
          break;
        case 'componentDestroyed':
          this.add(HEAT.componentLost);
          break;
        case 'alert':
          this.add(HEAT.alertWave);
          break;
        case 'enemyDestroyed': {
          const theme = themeOf(ev.enemy);
          if (this.themed(theme)) this.downed.push(theme);
          break;
        }
      }
    }
  }

  /** The music's input for its next bar. Hands over (and clears) the kills since the last read. */
  read(w: World): MusicInput {
    this.settle(w.time);
    let threat = 0;
    const bosses = new Set<string>();
    const right = frameRight(w.frame);
    for (const e of w.enemies) {
      if (!e.alive || !e.ai.sighted) continue;
      const theme = themeOf(e.def.id);
      if (this.themed(theme)) bosses.add(theme);
      if (!e.hidden && e.x >= w.frame.left && e.x <= right) threat += unitThreat(e); // a rifleman is his share of the regiment's (SPEC §7.12)
    }
    const presence = Math.min(1, threat / HEAT.presenceFull);
    const heat = w.lastStand ? 1 : Math.min(1, presence * HEAT.presenceShare + this.bump + monolithHeat(w));
    const downed = this.downed;
    this.downed = [];
    return { heat, themes: w.lastStand ? [...bosses, LAST_STAND] : [...bosses], ended: downed };
  }

  private add(v: number): void {
    this.bump = Math.min(HEAT.bumpMax, this.bump + v);
  }

  private settle(time: number): void {
    if (this.time !== null && time > this.time) this.bump *= Math.exp(-(time - this.time) / HEAT.decay);
    this.time = time;
  }
}
