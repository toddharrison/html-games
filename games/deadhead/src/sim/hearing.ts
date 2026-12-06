// What is heard aboard (SPEC 18.5): pure, from the state, so the sim decides and the platform only plays it.
// Levels and roughness are 0-1000. The drive's hum is there while it runs and roughens as its condition falls
// and with a fault or a sound tell at it; the reactor stutters when weak or with a relay going; the plant's fans
// run, slower and wheezing when the air is stale; a sound tell elsewhere is a knock somewhere aboard; fire
// crackles, a breach or vent hisses, an alert sounds the alarm; a contact pings on the scope, and a fight is heard (M4b). Everything that matters is also in the log.
// The band plays only when none of that is going on (`music`).

import type { Mood } from '../content/music.ts';
import { BAND_PERF } from '../content/upkeep.ts';
import { band, part } from './ship.ts';
import type { GameState } from './state.ts';
import { breaches } from './hazards.ts';
import type { Plan } from './deck.ts';
import { SPEED } from '../content/trouble.ts';
import { driveThrust, faultKind, perf } from './upkeep.ts';

export interface Hearing {
  /** The drive: how loud, how rough (its condition, a fault, a tell), and its pitch (thrust, 0-1000). */
  hum: { level: number; rough: number; pitch: number };
  /** The reactor's stutter, 0-1000. */
  stutter: number;
  /** Life support's fans, and how stale the air is. */
  fans: { level: number; stale: number };
  /** A sound tell somewhere but the drive: a knock or a whine nobody has placed yet. */
  knock: number;
  fire: number;
  hiss: number;
  alarm: boolean;
  /** M4b: the scope's ping, a contact seen (louder and quicker the nearer, 0-1000); a fight aboard or at the berth. */
  ping: number;
  shots: number;
  /** In port: the berth's quiet, the hull ticking. */
  docked: boolean;
  /**
   * The band (SPEC 18.5): what kind of tune suits where she is, and whether it should put its instruments down.
   * It is hushed whenever there is something to listen for: an alert, fire, a hiss, a contact on the scope, a
   * fight, and once the run is over.
   */
  music: { mood: Mood; hush: boolean };
}

const ROUGH: Record<string, number> = { good: 60, worn: 220, rough: 450, failing: 750, dead: 1000 };

/** A sound tell (SPEC 8.4) on a part, caught or not: it is heard before it is seen. */
function soundTell(s: GameState, id: Parameters<typeof part>[1]): boolean {
  const t = part(s, id).tell;
  return !!t && faultKind(t.kind, id).sense === 'sound';
}

export function hear(s: GameState, plan: Plan): Hearing {
  const f = s.flight;
  const thrust = f && f.stage !== 'undock' ? driveThrust(s) : f ? 40 : 0;
  const drive = part(s, 'drive');
  let rough = ROUGH[band(drive.condition)]!;
  if (drive.fault) rough = Math.max(rough, 800);
  if (soundTell(s, 'drive')) rough = Math.max(rough, 600);
  const reactor = perf(s, 'reactor');
  const stutter = s.flight ? Math.max(reactor < BAND_PERF.rough ? 500 : reactor < BAND_PERF.worn ? 200 : 0, soundTell(s, 'reactor') ? 700 : 0, part(s, 'reactor').fault ? 900 : 0) : 0;
  const plant = perf(s, 'lifeSupport');
  const knock = s.ship.components.some((c) => c.id !== 'drive' && c.id !== 'reactor' && soundTell(s, c.id)) ? 600 : 0;
  const fire = Math.min(1000, s.fires.reduce((n, x) => n + x.n * 2, 0));
  const hiss = s.flight ? Math.min(1000, breaches(s, plan).length * 700 + s.vents.length * 900) : 0;
  const ping = pingOf(s);
  const shots = s.fight && s.fight.stage === 'rounds' ? 800 : 0;
  const hush = s.alerts.length > 0 || fire > 0 || hiss > 0 || ping > 0 || !!s.fight || !!s.ending;
  return {
    hum: { level: thrust > 0 ? 400 + thrust * 4 : 0, rough, pitch: thrust * 10 },
    stutter,
    fans: { level: plant > 0 ? 300 + plant * 3 : 0, stale: plant >= 85 ? 0 : Math.min(1000, (100 - plant) * 12) },
    knock,
    fire,
    hiss,
    alarm: s.alerts.length > 0,
    ping,
    shots,
    docked: s.ship.docked !== null,
    music: { mood: s.ship.docked !== null ? 'berth' : 'lane', hush },
  };
}

/** The nearest contact on the scope, as a ping (SPEC 10.7, 18.5): nothing past the eye's range, full alongside. */
function pingOf(s: GameState): number {
  const near = s.scope.contacts.filter((c) => c.seen && c.stage !== 'gone').reduce((m, c) => Math.min(m, c.range), Infinity);
  if (near === Infinity) return 0;
  return Math.max(150, Math.min(1000, Math.floor(1000 - (near * 1000) / (SPEED.eye * 1000))));
}
