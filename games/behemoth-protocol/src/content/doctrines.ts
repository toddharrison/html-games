import type { EnemyId } from './enemies';

/**
 * Doctrines (SPEC §7.2): how a defending force weights the roster, so the same units make very
 * different fights. The sector map shows a battle's doctrine as its defender intel (SPEC §3.1), and
 * the battle's defenders and waves draw from the doctrine's mix (`sim/encounter.ts`), so the intel is accurate. M3 first pass: the
 * four M1 units, plus hovercraft for the raiders and field batteries for the long guns (a few for
 * the entrenched and combined arms), and siege tanks for the armored fist (rarely, combined arms);
 * beside the siege tank (SPEC §7.1), the twin siege tank and the barrage tank at half its weight in
 * each, and the barrage tank in the long guns too (at the siege tank's combined arms weight), both
 * rare (`EnemyDef.rare`, bought on a stream of their own as jump troops are); later units (rocket artillery, …) join the mixes as they arrive. Sappers (SPEC §7.5) are in every mix at about a third
 * of its infantry. Jump troops (SPEC §7.7) are rare, in the doctrines that field infantry or raiders (entrenched and
 * mobile raiders 0.2, combined arms 0.1), and bought on a stream of their own (`EnemyDef.rare`). The mobile radar (SPEC §7.8)
 * is never drawn: its weight is the chance that a post with a gun it serves buys one (`EnemyDef.radar`), mostly the long guns' (0.3),
 * sometimes combined arms' and the entrenched (0.1), never the armored fist's or the raiders'. The heavy laser tower (SPEC §7.11) is never drawn either: its weight is the chance a post buys one, mostly
 * the entrenched's and the long guns' (0.2), rarely combined arms' (0.05), never the armored fist's or the raiders'. The APC (SPEC §7.10) is never drawn
 * either: its weight is the chance a post buys one, with its load (`sim/apc.ts`), in the doctrines that field infantry as a main arm (the entrenched 0.15,
 * combined arms and the long guns 0.1; never the armored fist or the raiders, whose infantry is a token). The infantry regiment (SPEC §7.12) is
 * bought as one unit, on a stream of its own (`EnemyDef.ownStream`), in the doctrines that field infantry as a main arm, at about a
 * tenth of their infantry squads' weight (the entrenched 0.6, combined arms 0.3, the long guns 0.15; never the armored fist or the
 * raiders, whose infantry is a token and whose fight is too fast for troops on foot). The command jeep (SPEC §7.13) is never drawn
 * either: its weight is the chance a post with units for it to command buys one (`EnemyDef.command`), in every doctrine, mostly
 * combined arms' and the armored fist's (0.12), the others' 0.05. The scrambler (SPEC §7.15) is never drawn either: its weight is the
 * chance a post buys one, in the doctrines with something to steer round or a fast fight (mobile raiders 0.25, the entrenched 0.15, combined
 * arms 0.1; never the armored fist or the long guns, who have the radar). Biome units (SPEC §7.4, e.g. the
 * hedge gun, the bomb truck, ski troops, the trapdoor team, the spider walker) are in every mix but only turn up in their own biome (`EnemyDef.biome`).
 */

export type DoctrineId = 'combined' | 'armoredFist' | 'entrenched' | 'raiders' | 'longGuns';

export interface DoctrineDef {
  id: DoctrineId;
  name: string;
  /** What the map's intel panel says about the defenders. */
  intel: string;
  /** Relative odds of each unit per spawn (missing = never); the mobile radar's, the laser tower's, the APC's, the command jeep's, and the scrambler's are a post's chance of buying one. */
  mix: Partial<Record<EnemyId, number>>;
  /** Relative odds of a battle node fielding this doctrine (0 = objectives only). */
  weight: number;
  /**
   * How the force splits between defenders placed by distance and reinforcements sent by the alert
   * clock (multipliers on post size and wave threat; default 1 each). A dug-in force holds its
   * ground but is slow to reinforce; raiders keep their strength mobile.
   */
  posts?: number;
  waves?: number;
}

export const DOCTRINES: Record<DoctrineId, DoctrineDef> = {
  combined: {
    id: 'combined',
    name: 'Combined arms',
    intel: 'A balanced mix',
    mix: { lightTank: 4, infantry: 3, infantryRegiment: 0.3, sappers: 1, jumpTroops: 0.1, apc: 0.1, heavyTank: 1.5, missileLauncher: 1.5, weaponsTeam: 1, artillery: 0.5, mobileRadar: 0.1, laserTower: 0.05, commandJeep: 0.12, siegeTank: 0.2, twinSiegeTank: 0.1, barrageTank: 0.1, hedgeGun: 1, bombTruck: 1, skiTroops: 1, trapdoorTeam: 1, spiderWalker: 1, hedgehog: 0.1, scorcher: 0.3, scrambler: 0.1 },
    weight: 3,
  },
  armoredFist: {
    id: 'armoredFist',
    name: 'Armored fist',
    intel: 'Heavy armor',
    mix: { heavyTank: 4, lightTank: 2, missileLauncher: 0.5, infantry: 0.5, commandJeep: 0.12, sappers: 0.2, siegeTank: 0.8, twinSiegeTank: 0.4, barrageTank: 0.4, hedgeGun: 0.5, bombTruck: 2, skiTroops: 0.3, trapdoorTeam: 0.3, spiderWalker: 1, hedgehog: 0.4 },
    weight: 2,
  },
  entrenched: {
    id: 'entrenched',
    name: 'Entrenched',
    intel: 'Infantry, dug in',
    mix: { infantry: 6, infantryRegiment: 0.6, sappers: 2, jumpTroops: 0.2, apc: 0.15, weaponsTeam: 2, heavyTank: 1, lightTank: 1, missileLauncher: 0.5, artillery: 0.75, mobileRadar: 0.1, laserTower: 0.2, commandJeep: 0.05, hedgeGun: 2.5, bombTruck: 0.5, skiTroops: 1, trapdoorTeam: 2.5, spiderWalker: 0.3, hedgehog: 0.3, scrambler: 0.15 },
    weight: 2,
    posts: 1.1,
    waves: 0.5,
  },
  raiders: {
    id: 'raiders',
    name: 'Mobile raiders',
    intel: 'Fast skirmishers',
    mix: { lightTank: 4, hovercraft: 3, infantry: 1, sappers: 0.3, jumpTroops: 0.2, missileLauncher: 1, commandJeep: 0.05, hedgeGun: 0.3, bombTruck: 1, skiTroops: 2.5, trapdoorTeam: 0.3, spiderWalker: 2, scorcher: 1.5, scrambler: 0.25 },
    weight: 2,
    posts: 0.7,
    waves: 1.3,
  },
  longGuns: {
    id: 'longGuns',
    name: 'Long guns',
    intel: 'Missiles and artillery',
    mix: { missileLauncher: 3, artillery: 2.5, mobileRadar: 0.3, laserTower: 0.2, commandJeep: 0.05, lightTank: 1.5, infantry: 1.5, infantryRegiment: 0.15, apc: 0.1, sappers: 0.5, weaponsTeam: 1.5, heavyTank: 0.5, barrageTank: 0.2, hedgeGun: 1, bombTruck: 0.3, skiTroops: 0.5, trapdoorTeam: 1, spiderWalker: 0.3 },
    weight: 2,
  },
};

export const DOCTRINE_IDS = Object.keys(DOCTRINES) as DoctrineId[];
