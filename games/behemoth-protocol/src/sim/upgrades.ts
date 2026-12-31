import type { AddonDef } from '../content/addons';
import { ARMOR_ARCS, type AddonMount, type ChassisDef, type CoreComponent, type DriveSetDef, type HardpointSlotDef, type TurretDef } from '../content/chassis';
import { ARMOR_GRADES, armorPart, GRADES, TRACKS, type TrackId, type Upgrades } from '../content/upgrades';

/**
 * Component upgrades (SPEC §5.6) applied to a chassis: the Behemoth is built from the *fitted*
 * chassis, so everything that reads `b.chassis` (integrity maxima, reactor output, channels,
 * traverse) sees the upgraded numbers without knowing about upgrades.
 */

export const CORE_COMPONENTS = Object.keys(GRADES) as CoreComponent[];

export function modLevel(u: Upgrades, part: string, track: TrackId): number {
  return u.mods[part]?.[track] ?? 0;
}

/** The multiplier a part's mod track gives (1 with no levels). */
export function modScale(u: Upgrades, part: string, track: TrackId): number {
  return 1 + modLevel(u, part, track) * TRACKS[track].per;
}

/**
 * Tons the upgrades add: each grade over Gen 1 (the armor's too: Gen 1, of a kind or not, adds none), and
 * every mod level but the Drone rack's, which weighs with its bay (`fitModule`, sim/behemoth.ts).
 */
export function upgradeMass(u: Upgrades): number {
  let mass = u.armorFit ? ARMOR_GRADES[u.armorFit.gen].mass : 0;
  for (const c of CORE_COMPONENTS) {
    const gen = u.grades[c];
    if (gen) mass += GRADES[c][gen].mass;
  }
  for (const tracks of Object.values(u.mods)) {
    for (const [track, level] of Object.entries(tracks)) if (track !== 'rack') mass += (level ?? 0) * TRACKS[track as TrackId].mass;
  }
  return mass;
}

/**
 * The chassis with its upgrades applied. With none, the chassis itself (the armor's kind changes no
 * figure of it, so a Gen 1 armor of a kind is none, and a Drone rack is its bay's). The treads' grade, Harden, and Load go on every
 * one of the chassis' own drive sets (as the grade does on add-on sets).
 */
export function fitChassis(base: ChassisDef, u: Upgrades): ChassisDef {
  // The Drone rack is its bays' (`fitModule`): a hull whose only mods are racks is the chassis as it comes.
  const hullMods = Object.values(u.mods).some((tracks) => Object.keys(tracks).some((t) => t !== 'rack'));
  if (Object.keys(u.grades).length === 0 && !hullMods && (u.armorFit?.gen ?? 1) === 1) return base;
  const grade = (c: CoreComponent) => {
    const gen = u.grades[c];
    return gen ? GRADES[c][gen] : null;
  };
  // What a grade or Harden multiplies is whole points; what nothing multiplies keeps its figure as
  // written (a Skimmer's skirt section, 37.5, stays 37.5 on a hull upgraded elsewhere).
  const hp = (c: CoreComponent, hp: number) => {
    const k = (grade(c)?.hp ?? 1) * modScale(u, c, 'harden');
    return k === 1 ? hp : Math.round(hp * k);
  };
  const r = grade('reactor');
  const blast = r?.blast ?? 1;
  const s = grade('sensors');
  const f = grade('fireControl');
  const m = grade('magazine');
  const t = grade('treads');
  const armor = u.armorFit ? ARMOR_GRADES[u.armorFit.gen].armor : 1;

  const slot = (def: HardpointSlotDef): HardpointSlotDef => {
    const out: HardpointSlotDef = { ...def, hp: Math.round(def.hp * modScale(u, def.id, 'harden')) };
    // A ring's slots turn with the ring: its traverse mod speeds the ring instead.
    if (!def.ring && modLevel(u, def.id, 'traverse') > 0) out.traverse = (def.traverse ?? 1) * modScale(u, def.id, 'traverse');
    return out;
  };
  const ring = (def: TurretDef): TurretDef => ({ ...def, traverseDegPerSec: def.traverseDegPerSec * modScale(u, def.slot, 'traverse') });
  const drive = (def: DriveSetDef): DriveSetDef => ({
    ...def,
    hp: hp('treads', def.hp),
    capacity: Math.round(def.capacity * (t?.capacity ?? 1) * modScale(u, 'treads', 'load')),
  });
  const sets = base.drive.sets.map(drive);
  const mount = (def: AddonMount): AddonMount => ({
    ...def,
    ...(def.hardpoint ? { hardpoint: slot(def.hardpoint) } : {}),
    ...(def.turret ? { turret: ring(def.turret) } : {}),
  });

  return {
    ...base,
    drive: { ...base.drive, sets },
    treadHp: sets[0]!.hp,
    massCapacity: sets[0]!.capacity,
    sensorsHp: hp('sensors', base.sensorsHp),
    revealRadius: base.revealRadius * (s?.reveal ?? 1),
    sensorReach: (base.sensorReach ?? 1) * (s?.reach ?? 1),
    fireControl: {
      hp: hp('fireControl', base.fireControl.hp),
      channels: base.fireControl.channels + (f?.channels ?? 0) + modLevel(u, 'fireControl', 'channel') * TRACKS.channel.per,
      spread: (base.fireControl.spread ?? 1) * (f?.spread ?? 1),
      keys: (base.fireControl.keys ?? 0) + (f?.keys ?? 0) + modLevel(u, 'fireControl', 'channel') * (TRACKS.channel.keys ?? 0),
    },
    magazine: {
      ...base.magazine,
      hp: hp('magazine', base.magazine.hp),
      cookOff: (base.magazine.cookOff ?? 1) * (m?.cookOff ?? 1),
      ...(m?.ammo ? { ammo: (base.magazine.ammo ?? 1) * m.ammo } : {}),
    },
    reactor: {
      ...base.reactor,
      hp: hp('reactor', base.reactor.hp),
      output: base.reactor.output * (r?.output ?? 1),
      capacitor: Math.round(base.reactor.capacitor * (r?.capacitor ?? 1) * modScale(u, 'reactor', 'capacitor')),
      blastRadius: base.reactor.blastRadius * blast,
      blastDamage: base.reactor.blastDamage * blast,
    },
    // The armor's grade is every zone's; Plate multiplies what it gives.
    armor: Object.fromEntries(ARMOR_ARCS.map((arc) => [arc, Math.round(base.armor[arc] * armor * modScale(u, armorPart(arc), 'plate'))])) as ChassisDef['armor'],
    turrets: base.turrets.map(ring),
    hardpoints: base.hardpoints.map(slot),
    addonMounts: Object.fromEntries(Object.entries(base.addonMounts).map(([id, def]) => [id, def && mount(def)])),
  };
}

/**
 * An add-on with the upgrades applied, like `fitChassis` for the hull: an add-on tread set takes
 * the treads' grade (every set runs the same gear) and its own Harden and Load mods; the ram plow
 * takes Harden and the Breaker. An add-on's mods are filed under its add-on id. Any other add-on,
 * or one with nothing applied, is returned as it is.
 */
export function fitAddon(def: AddonDef, u: Upgrades): AddonDef {
  if (def.kind === 'plow') {
    const hp = Math.round(def.hp * modScale(u, def.id, 'harden'));
    const breaksRock = modLevel(u, def.id, 'breaker') > 0;
    return hp === def.hp && !breaksRock ? def : { ...def, hp, breaksRock };
  }
  if (def.kind !== 'treads') return def;
  const gen = u.grades.treads;
  const g = gen ? GRADES.treads[gen] : null;
  const hp = Math.round(def.hp * (g?.hp ?? 1) * modScale(u, def.id, 'harden'));
  const capacity = Math.round(def.capacity * (g?.capacity ?? 1) * modScale(u, def.id, 'load'));
  return hp === def.hp && capacity === def.capacity ? def : { ...def, hp, capacity };
}
