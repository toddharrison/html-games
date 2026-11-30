// The text table (SPEC 18.4): every line the player reads, with {slots}. No strings in the sim or the UI.
// Second person, present tense, short; dry, fond, and exact about money. SPEC 3 applies to every line.
//
// A slot's value that starts with '@' is a key: say() fills it with that key's line.

import { CHRONICLE, GOOD_WORDS } from './chronicle.ts';
import { SCREENS } from './screens.ts';

export const TEXT: Record<string, string> = {
  ...CHRONICLE,
  ...GOOD_WORDS,
  ...SCREENS,

  // The game.
  'game.title': "Don't Be a Deadhead",
  'game.notice': 'In development. One ship, one short trip, and not much else yet.',
  'game.noticeShort': 'In development',


  // Decks.
  'deck.upper': 'Upper deck',
  'deck.lower': 'Lower deck',

  // Rooms, as painted on the floor.
  'room.bridge': 'Bridge',
  'room.engine': 'Engine room',
  'room.hold': 'Hold',
  'room.galley': 'Galley',
  'room.quarters': 'Quarters',
  'room.cabin': "Captain's cabin",
  'room.medbay': 'Medbay',
  'room.workshop': 'Workshop',
  'room.airlock': 'Airlock',
  'room.corridor': 'Corridor',
  'room.plant': 'Plant room',
  'room.stores': 'Stores',

  // Stations.
  'station.helm': 'The helm',
  'station.console': 'Sensors and comms',
  'station.engine': 'The engine console',
  'station.tiedown': 'Cargo tie-downs',
  'station.hatch': 'The cargo hatch',
  'station.stove': 'The stove',
  'station.berth': 'A berth',
  'station.desk': "The captain's desk",
  'station.cot': 'The cot',
  'station.bench': 'The bench',
  'station.lock': 'The lock controls',

  // Components.
  'component.drive': 'Drive',
  'component.reactor': 'Reactor',
  'component.lifeSupport': 'Life support',
  'component.helm': 'Helm and autopilot',
  'component.sensors': 'Sensors',
  'component.comms': 'Comms',
  'component.hull': 'Hull',
  'component.cargoGear': 'Cargo gear',

  // Components in the middle of a sentence.
  'part.drive': 'the drive',
  'part.reactor': 'the reactor',
  'part.lifeSupport': 'life support',
  'part.helm': 'the helm and autopilot',
  'part.sensors': 'the sensors',
  'part.comms': 'comms',
  'part.hull': 'the hull',
  'part.cargoGear': 'the cargo gear',

  // Bands (SPEC 8.4). Each has a word, and the UI gives each a shape too (SPEC 18.1).
  'band.good': 'good',
  'band.worn': 'worn',
  'band.rough': 'rough',
  'band.failing': 'failing',
  'band.dead': 'dead',

  // Faults.
  'fault.coolantLine': 'a weeping coolant line',

  // Hover text: what it is, and what clicking does.
  'hover.floor': '{room}. Click to walk here.',
  'hover.floorNoRoom': 'Click to walk here.',
  'hover.ladder': 'A ladder to the {deck}. Click to walk here; climb by walking to the other deck.',
  'hover.door': 'A door. Open. Click to walk here.',
  'hover.hatch': 'A hatch in the hull. Shut, and staying that way.',
  'hover.wall': 'Bulkhead.',
  'hover.station': '{station}. Click for what you can do here.',
  'hover.component': '{component}: {band}. Click to work on it.',
  'hover.componentExact': '{component}: {band}, {condition} of {ceiling}. Click to work on it.',
  'hover.componentFault': '{component}: {band}, with {fault}. Click to work on it.',
  'hover.captain': 'You. {task}',

  // What a person is doing.
  'task.none': 'Standing about.',
  'task.walking': 'Walking.',
  'task.man': 'At {station}.',
  'task.going': 'On the way to {station}.',
  'task.depart': 'Going to cast off for {place}.',
  'task.repair': 'Repairing {part}.',
  'task.repairGoing': 'On the way to {part}.',

  // The station menu.
  'menu.close': 'Never mind',
  'menu.walk': 'Walk here',
  'menu.man': 'Stand at {station}',
  'menu.manHelm': 'Take the helm',
  'menu.manEngine': 'Watch the engine console',
  'menu.depart': 'Cast off for {place}, {hours} hours out',
  'menu.castOff': 'Cast off',
  'menu.repair': 'Repair it (one spare, about {minutes} min)',
  'menu.standDown': 'Step away',
  'why.notDocked': 'Not while she is under way.',
  'why.noFault': 'Nothing wrong with it that a repair would fix.',
  'why.noSpares': 'No spares aboard.',
  'why.noPlace': 'There is nowhere to stand to work on it.',
  'why.nothingYet': 'Nothing to do here yet.',

  // The screen.
  'top.date': 'Day {day}, month {month}, year {year}',
  'top.time': '{hh}:{mm}',
  'top.payday': 'Payday in {days} days',
  'top.paydayToday': 'Payday today',
  'top.docked': 'Docked at {place}',
  'top.flying': 'For {place}, {hours} h to run',
  'top.flyingStopped': 'For {place}, drifting',
  'pace.action': 'Action',
  'pace.lapse': 'Lapse',
  'pace.paused': 'Paused',
  'speed.action.0': '1x',
  'speed.action.1': '2x',
  'speed.action.2': '4x',
  'speed.lapse.0': '15 min/s',
  'speed.lapse.1': '30 min/s',
  'speed.lapse.2': '1 h/s',
  'button.pause': 'Pause',
  'button.resume': 'Go on',
  'button.lapse': 'Lapse',
  'button.action': 'Action',
  'button.newRun': 'Start over',
  'confirm.newRun': 'Start over? This run is gone for good.',
  'why.lapseDocked': 'In port the clock moves only when you spend time.',
  'why.lapseAlert': 'Not with trouble aboard.',
  'panel.roster': 'Aboard',
  'panel.ship': 'Ship',
  'panel.supplies': 'Supplies',
  'panel.alerts': 'Trouble',
  'panel.log': 'Log',
  'panel.noAlerts': 'Nothing wrong that you know of.',
  'roster.captain': 'You, captain',
  'supply.spares': 'Spares (used): {n}',
  'status.exact': '{band} {condition}',
  'status.fault': 'fault',
  'alert.fault': '{component}: {fault}. {room}. {clock}',
  'alert.clockShutdown': 'Shuts down in {mm}:{ss}.',
  'alert.clockStopped': 'Shut down.',
  'plate.line': 'Builder: {yard}, year {year}. Hull {version}',
  'plate.beyond': 'a yard beyond the sector',

  // The log.
  'log.start': 'The {ship}, docked at {place}. She is yours, and so is the payment.',
  'log.depart': 'You cast off from {from} for {to}.',
  'log.arrive': 'You dock at {place}.',
  'log.fault': 'Trouble with {part}: {fault}. Thrust falls off.',
  'log.shutdown': 'Left alone, {part} shuts itself down. You are drifting.',
  'log.repaired': 'You fix {part}. One spare gone; {spares} left.',

  // Saves (SPEC 4.7, 17.5).
  'save.resumed': 'You pick up where you left off.',
  'save.refused': 'The old run could not be carried on: {reason} A new one starts.',
  'save.failed': 'The run could not be saved: {reason}',
  'save.notJson': 'the save is not readable.',
  'save.notOurs': 'that is not a save from this game.',
  'save.older': 'the save is from an older version ({version}) and cannot be carried on.',
  'save.newer': 'the save is from a newer version ({version}).',
  'save.storage': 'the browser would not store it.',
};

/**
 * A line from the table with its slots filled. An unknown key comes back as itself, so a gap is visible.
 * A slot's value that starts with '#' is a reference to something in the sector, named by `names`.
 */
export function say(key: string, slots: Record<string, string | number> = {}, names?: (ref: string) => string): string {
  const line = TEXT[key] ?? key;
  return line.replace(/\{(\w+)\}/g, (_, name: string) => {
    const v = slots[name];
    if (v === undefined) return `{${name}}`;
    if (typeof v === 'string' && v.startsWith('@')) return TEXT[v.slice(1)] ?? v;
    if (typeof v === 'string' && v.startsWith('#') && names) return names(v);
    return String(v);
  });
}
