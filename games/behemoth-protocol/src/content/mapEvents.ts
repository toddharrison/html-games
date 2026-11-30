import { EVENTS } from './tuning';
import type { TrackId } from './upgrades';

/**
 * Events (SPEC §8.3): map nodes that are a short text choice instead of a fight, met straight
 * after a battle. Each option has seeded outcomes, so the same event on the same run always turns
 * out the same way for the same choice.
 *
 * Nothing on offer is useless (user's call, Nov 2026). An option is listed only while it's of use
 * to the Behemoth as it stands (`needs`: a repair needs the part worn, a rearm needs empty racks),
 * an upgrade only while its track has room, and up to `EVENTS.maxOptions` of those that apply are
 * shown, in the event's order, beside driving on. Every event keeps at least one option that
 * always applies. Driving on is the last option of every event, and pays a little salvage.
 *
 * Effects work on the run between battles (`sim/mapEvents.ts`):
 * - `salvage`: gain (or, negative, pay) salvage.
 * - `damage` / `repair`: a share of a part's full integrity (every tread set, each by its own size;
 *   armor over every zone and the trailer's). Repairing armor re-plates a share of what's
 *   *missing*, like a partial re-plate at the depot. Damage never takes a part below 5%.
 * - `rearm`: every munitions weapon and ammo bunker full (drones aren't ammo).
 * - `cache`: extra actions at the next depot, like a supply cache.
 * - `reveal`: every node's intel in this sector shows (fog cleared).
 * - `threat`: the defenders of the battles ahead get stronger (+) or weaker (−): the next layer's
 *   battles, or every battle still ahead in the sector.
 * - `mod`: one level of a mod track on a part (SPEC §5.6), free, and good for
 *   `EVENTS.overLimit` past the cap a depot stops at. It weighs what any level weighs.
 */

export type MapEventId = 'convoy' | 'orders' | 'hulk' | 'dump' | 'drop' | 'scavengers' | 'workshop' | 'relay' | 'deserters' | 'vault';
export const MAP_EVENT_IDS: readonly MapEventId[] = ['convoy', 'orders', 'hulk', 'dump', 'drop', 'scavengers', 'workshop', 'relay', 'deserters', 'vault'];

export type EventPart = 'treads' | 'armor' | 'sensors';

export type EventEffect =
  | { kind: 'salvage'; amount: number }
  | { kind: 'damage'; part: EventPart; share: number }
  | { kind: 'repair'; part: EventPart; share: number }
  | { kind: 'rearm' }
  | { kind: 'cache'; actions: number }
  | { kind: 'reveal' }
  | { kind: 'threat'; amount: number; scope: 'next' | 'sector' }
  /** `part`: a mod part id (a core component, a hardpoint slot, `armorPart(arc)`). */
  | { kind: 'mod'; part: string; track: TrackId };

/**
 * What must be true of the run for an option to be offered (`not`: the opposite).
 * - `worn`: the part is at or below `EVENTS.worn` of its integrity (`hull`: the treads or the armor).
 * - `lowAmmo`: the munitions are at or below `EVENTS.lowAmmo` of a full load.
 * - `fog`: some intel in this sector is still hidden.
 */
export type EventNeed = { kind: 'worn'; part: EventPart | 'hull'; not?: boolean } | { kind: 'lowAmmo'; not?: boolean } | { kind: 'fog'; not?: boolean };

export interface EventOutcome {
  /** Relative odds among the option's outcomes. */
  weight: number;
  /** What happened, for the result screen (a sentence or two). */
  text: string;
  effects: readonly EventEffect[];
}

export interface EventOption {
  label: string;
  /** What the player knows before choosing (the odds are never shown as numbers). */
  hint: string;
  /** Salvage it costs up front (the option is greyed out without it). */
  cost?: number;
  /** Offered only while every one of these holds (and while every `mod` it can give has room). */
  needs?: readonly EventNeed[];
  outcomes: readonly EventOutcome[];
}

export interface MapEventDef {
  id: MapEventId;
  title: string;
  /** The scene, for the event screen. */
  text: string;
  /** One line for the map's intel panel. */
  teaser: string;
  /** In the order they're offered. The last is always driving on (`DRIVE_ON`), which is always shown. */
  options: readonly EventOption[];
}

/** Driving on: nothing risked, and the salvage teams' pickings on the way (`EVENTS.passSalvage`). */
export const DRIVE_ON: EventOption = {
  label: 'Drive on',
  hint: 'Nothing risked. The salvage teams work the roadside as you go.',
  outcomes: [
    {
      weight: 1,
      text: 'The Behemoth rolls on, its salvage teams picking over the roadside behind it.',
      effects: [
        {
          kind: 'salvage',
          // Read when it's paid, so a tweak in the dev console counts.
          get amount() {
            return EVENTS.passSalvage;
          },
        },
      ],
    },
  ],
};

const WORN_TREADS: EventNeed = { kind: 'worn', part: 'treads' };
const WORN_ARMOR: EventNeed = { kind: 'worn', part: 'armor' };

/** A white flag that wasn't one (the deserters' bad outcome, whatever was asked of them). */
const BAIT: EventOutcome = {
  weight: 20,
  text: 'The white rag was bait. Rockets come out of the treeline before the hull can turn.',
  effects: [{ kind: 'damage', part: 'armor', share: 0.15 }],
};

export const MAP_EVENTS: Record<MapEventId, MapEventDef> = {
  convoy: {
    id: 'convoy',
    title: 'Abandoned convoy',
    text: 'Trucks stand nose to tail on the road ahead, doors hanging open, engines cold. Their crews left in a hurry.',
    teaser: 'A supply column, left on the road',
    options: [
      {
        label: 'Strip it',
        hint: 'Everything aboard. It may be mined.',
        outcomes: [
          { weight: 65, text: 'The crews left everything. The salvage teams strip it to the axles.', effects: [{ kind: 'salvage', amount: 85 }] },
          {
            weight: 35,
            text: 'A charge under the lead truck goes off beneath the treads. What survived is still worth taking.',
            effects: [
              { kind: 'salvage', amount: 55 },
              { kind: 'damage', part: 'treads', share: 0.12 },
            ],
          },
        ],
      },
      {
        label: 'Shell it, then pick it over',
        hint: 'Less to take, nothing to set off.',
        outcomes: [{ weight: 1, text: 'Two rounds set off a pair of charges. The rest is safe to strip.', effects: [{ kind: 'salvage', amount: 55 }] }],
      },
      DRIVE_ON,
    ],
  },
  orders: {
    id: 'orders',
    title: 'Intercepted orders',
    text: 'The sensors catch an enemy command net sending in the clear: positions, strengths, routes.',
    teaser: 'An enemy command net, sending in the clear',
    options: [
      {
        label: 'Decode the traffic',
        hint: "Every node's intel in this sector.",
        needs: [{ kind: 'fog' }],
        outcomes: [{ weight: 1, text: 'The whole sector opens up: every defense ahead is on the map.', effects: [{ kind: 'reveal' }] }],
      },
      {
        // Nothing left to learn from it: the same traffic says where they're thin.
        label: 'Plot their reliefs',
        hint: 'Meet the next defenders between shifts.',
        needs: [{ kind: 'fog', not: true }],
        outcomes: [{ weight: 1, text: 'You know when each post changes its guard. The next one is caught half manned.', effects: [{ kind: 'threat', amount: -1, scope: 'next' }] }],
      },
      {
        label: 'Send false orders',
        hint: 'Could pull defenders away, or give you away.',
        outcomes: [
          { weight: 60, text: 'They take the bait. Units ahead are ordered off the line.', effects: [{ kind: 'threat', amount: -1, scope: 'sector' }] },
          { weight: 40, text: 'They see through it and fix your position. The sector ahead stands to.', effects: [{ kind: 'threat', amount: 1, scope: 'sector' }] },
        ],
      },
      DRIVE_ON,
    ],
  },
  hulk: {
    id: 'hulk',
    title: 'Derelict war machine',
    text: 'The burnt-out hulk of an older machine of your kind, half sunk in the ground. It was built heavier than anything a depot fits now.',
    teaser: 'The hulk of an older war machine',
    options: [
      {
        label: 'Cannibalize its treads',
        hint: 'Tread segments. Its reactor may not be dead.',
        needs: [WORN_TREADS],
        outcomes: [
          { weight: 70, text: 'The segments come away clean and lock onto your own treads.', effects: [{ kind: 'repair', part: 'treads', share: 0.3 }] },
          {
            weight: 30,
            text: 'A discharge arcs out of the dead reactor as the segments come free, and through your sensors.',
            effects: [
              { kind: 'repair', part: 'treads', share: 0.3 },
              { kind: 'damage', part: 'sensors', share: 0.35 },
            ],
          },
        ],
      },
      {
        label: 'Strip its plating',
        hint: 'Re-plate some of the armor you have lost.',
        needs: [WORN_ARMOR],
        outcomes: [{ weight: 1, text: 'Its plates are older and thicker than yours, and they still fit.', effects: [{ kind: 'repair', part: 'armor', share: 0.4 }] }],
      },
      {
        label: 'Fit its glacis',
        hint: 'A front plate thicker than any depot fits. Its reactor may not be dead.',
        outcomes: [
          { weight: 70, text: 'The glacis comes off in one piece and goes on over your own.', effects: [{ kind: 'mod', part: 'armor.front', track: 'plate' }] },
          {
            weight: 30,
            text: 'A discharge arcs out of the dead reactor as the plate swings across, and through your sensors. The plate goes on all the same.',
            effects: [
              { kind: 'mod', part: 'armor.front', track: 'plate' },
              { kind: 'damage', part: 'sensors', share: 0.35 },
            ],
          },
        ],
      },
      {
        label: 'Take its running gear',
        hint: 'Tread links forged heavier than any depot stocks.',
        outcomes: [{ weight: 1, text: 'Link by link, its treads replace the weakest of yours.', effects: [{ kind: 'mod', part: 'treads', track: 'harden' }] }],
      },
      {
        label: 'Break it up for scrap',
        hint: 'Old alloy, and a great deal of it.',
        outcomes: [{ weight: 1, text: 'The salvage teams cut for a day and leave a frame.', effects: [{ kind: 'salvage', amount: 65 }] }],
      },
      DRIVE_ON,
    ],
  },
  dump: {
    id: 'dump',
    title: 'Ammunition dump',
    text: 'An enemy ammunition dump behind a wire fence, the sentries asleep at the gate.',
    teaser: 'An enemy ammunition dump, lightly guarded',
    options: [
      {
        label: 'Load up',
        hint: 'Rearm every weapon. The sentries may wake.',
        needs: [{ kind: 'lowAmmo' }],
        outcomes: [
          { weight: 70, text: 'In and out before anyone wakes. Every rack and bin is full.', effects: [{ kind: 'rearm' }] },
          {
            weight: 30,
            text: 'Every rack is full by the time a sentry wakes and raises the alarm. The next defenders are waiting.',
            effects: [{ kind: 'rearm' }, { kind: 'threat', amount: 2, scope: 'next' }],
          },
        ],
      },
      {
        label: 'Haul off what sells',
        hint: 'Shells are worth their weight. The sentries may wake.',
        outcomes: [
          { weight: 70, text: 'The salvage teams load crates until the hull sits low, and nobody stirs.', effects: [{ kind: 'salvage', amount: 80 }] },
          {
            weight: 30,
            text: 'The crates are aboard when a sentry wakes and raises the alarm. The next defenders are waiting.',
            effects: [
              { kind: 'salvage', amount: 80 },
              { kind: 'threat', amount: 2, scope: 'next' },
            ],
          },
        ],
      },
      {
        label: 'Blow it up',
        hint: 'The defenders ahead go short of ammunition.',
        outcomes: [{ weight: 1, text: 'The dump goes up behind you. The next battles will be short of shells.', effects: [{ kind: 'threat', amount: -2, scope: 'next' }] }],
      },
      DRIVE_ON,
    ],
  },
  drop: {
    id: 'drop',
    title: 'Stray supply drop',
    text: 'A supply drop meant for the enemy drifts down off course, far out across broken ground.',
    teaser: 'A supply drop, off course',
    options: [
      {
        label: 'Race for it',
        hint: '+1 action at the next depot. Rough going.',
        outcomes: [
          { weight: 65, text: 'The Behemoth gets there first. Spares and stores enough for an extra job at the next depot.', effects: [{ kind: 'cache', actions: 1 }] },
          {
            weight: 35,
            text: 'The ground is worse than it looked and the treads take a beating, but the drop is yours.',
            effects: [
              { kind: 'cache', actions: 1 },
              { kind: 'damage', part: 'treads', share: 0.1 },
            ],
          },
        ],
      },
      {
        label: 'Wait for their recovery party',
        hint: 'The drop and their trucks, or nothing but their attention.',
        outcomes: [
          {
            weight: 55,
            text: 'They never look behind the ridge. The drop is yours, and so are the trucks that came for it.',
            effects: [
              { kind: 'cache', actions: 1 },
              { kind: 'salvage', amount: 70 },
            ],
          },
          { weight: 45, text: 'They see the hull long before it sees them, load up, and call it in. The next defenders are waiting.', effects: [{ kind: 'threat', amount: 1, scope: 'next' }] },
        ],
      },
      DRIVE_ON,
    ],
  },
  scavengers: {
    id: 'scavengers',
    title: 'Scavengers',
    text: 'A scavenger crew has picked half a battlefield clean. They will trade with anything that pays, even a war machine.',
    teaser: 'A scavenger crew, open to trade',
    options: [
      {
        label: 'Buy a field repair',
        hint: 'Treads and armor patched.',
        cost: 60,
        needs: [{ kind: 'worn', part: 'hull' }],
        outcomes: [
          {
            weight: 1,
            text: 'They swarm over the hull with welders and spare links, and are gone within the hour.',
            effects: [
              { kind: 'repair', part: 'treads', share: 0.2 },
              { kind: 'repair', part: 'armor', share: 0.25 },
            ],
          },
        ],
      },
      {
        label: 'Buy what they keep under the tarp',
        hint: 'Running gear rated past anything a depot stocks: the treads carry more.',
        cost: 110,
        outcomes: [{ weight: 1, text: 'Bogies off a machine twice your size, cut down to fit. They did not come by them honestly.', effects: [{ kind: 'mod', part: 'treads', track: 'load' }] }],
      },
      {
        label: 'Buy spares for the depot',
        hint: '+1 action at the next depot.',
        cost: 50,
        outcomes: [{ weight: 1, text: 'Crates of parts, lashed to the hull for the next depot.', effects: [{ kind: 'cache', actions: 1 }] }],
      },
      DRIVE_ON,
    ],
  },
  workshop: {
    id: 'workshop',
    title: 'Field workshop',
    text: 'An enemy field workshop, left in a hurry: a gantry over an open pit, tools laid out, parts racked along the walls. There is time for one job.',
    teaser: 'An enemy field workshop, abandoned',
    options: [
      {
        label: 'Rebuild the turret ring',
        hint: 'A faster traverse than any depot fits.',
        outcomes: [{ weight: 1, text: 'The gantry lifts the turret clear and sets it back on a ring ground truer than a depot bothers with.', effects: [{ kind: 'mod', part: 'turret', track: 'traverse' }] }],
      },
      {
        label: 'Line the magazine',
        hint: 'Tougher racks than any depot fits.',
        outcomes: [{ weight: 1, text: 'Plate off the racks goes in around the magazine, layer on layer.', effects: [{ kind: 'mod', part: 'magazine', track: 'harden' }] }],
      },
      {
        label: 'Load the parts racks',
        hint: '+1 action at the next depot, and what sells.',
        outcomes: [
          {
            weight: 1,
            text: 'Crates of parts, lashed to the hull for the next depot. The rest goes to the salvage teams.',
            effects: [
              { kind: 'cache', actions: 1 },
              { kind: 'salvage', amount: 30 },
            ],
          },
        ],
      },
      DRIVE_ON,
    ],
  },
  relay: {
    id: 'relay',
    title: 'Power relay',
    text: 'A relay station hums in a cutting, feeding every enemy position down the line. Nobody is guarding it.',
    teaser: 'An enemy power relay, unguarded',
    options: [
      {
        label: 'Tap it',
        hint: 'More capacitor than any depot fits. It may bite.',
        outcomes: [
          { weight: 70, text: 'Its banks come across cell by cell, still charged, and the reactor takes them up.', effects: [{ kind: 'mod', part: 'reactor', track: 'capacitor' }] },
          {
            weight: 30,
            text: 'The last bank dumps its charge through the hull as it comes free, and through your sensors. The rest are yours.',
            effects: [
              { kind: 'mod', part: 'reactor', track: 'capacitor' },
              { kind: 'damage', part: 'sensors', share: 0.3 },
            ],
          },
        ],
      },
      {
        label: 'Cut the line',
        hint: 'The defenders ahead fight without power.',
        outcomes: [{ weight: 1, text: 'The hum stops. Down the line, turrets hang where they were pointing.', effects: [{ kind: 'threat', amount: -2, scope: 'next' }] }],
      },
      DRIVE_ON,
    ],
  },
  deserters: {
    id: 'deserters',
    title: 'Deserters',
    text: 'A platoon walks out of the treeline with its hands up and a white rag on a rifle. They want to be anywhere but here.',
    teaser: 'Enemy troops, under a white flag',
    options: [
      {
        label: 'Question their officer',
        hint: 'What he knows of the defenses ahead, if he is what he seems.',
        outcomes: [
          {
            weight: 80,
            text: 'He marks every gun on your map, and where the line is thin.',
            effects: [{ kind: 'reveal' }, { kind: 'threat', amount: -1, scope: 'sector' }],
          },
          BAIT,
        ],
      },
      {
        label: 'Take their stores',
        hint: 'Whatever they carried off with them, if they are what they seem.',
        outcomes: [{ weight: 80, text: 'Fuel, rations, and a pay chest nobody is going to ask for. The platoon keeps walking.', effects: [{ kind: 'salvage', amount: 70 }] }, BAIT],
      },
      DRIVE_ON,
    ],
  },
  vault: {
    id: 'vault',
    title: 'Sealed bunker',
    text: 'A bunker door set into a hillside, welded shut from the outside. Whatever is in there, someone meant to come back for it.',
    teaser: 'A sealed bunker, off the road',
    options: [
      {
        label: 'Blast it open',
        hint: 'Quick. Hard on whatever is inside.',
        outcomes: [
          { weight: 50, text: 'One round through the door. Most of what was behind it is still in one piece.', effects: [{ kind: 'salvage', amount: 95 }] },
          { weight: 30, text: 'One round through the door, and half of what was behind it burns.', effects: [{ kind: 'salvage', amount: 50 }] },
          {
            weight: 20,
            text: 'It was an ammunition store. The hillside comes down across the prow.',
            effects: [
              { kind: 'salvage', amount: 30 },
              { kind: 'damage', part: 'armor', share: 0.15 },
            ],
          },
        ],
      },
      {
        label: 'Cut it open',
        hint: 'Everything inside, whole. The enemy has hours to find you.',
        outcomes: [
          {
            weight: 1,
            text: 'The door comes off at dusk. Crated spares, a pay chest, and by then a patrol has seen the torches.',
            effects: [
              { kind: 'salvage', amount: 110 },
              { kind: 'cache', actions: 1 },
              { kind: 'threat', amount: 1, scope: 'next' },
            ],
          },
        ],
      },
      DRIVE_ON,
    ],
  },
};
