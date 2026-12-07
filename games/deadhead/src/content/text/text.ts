// The text table (SPEC 18.4): every line the player reads, with {slots}. No strings in the sim or the UI.
// Second person, present tense, short; dry, fond, and exact about money. SPEC 3 applies to every line.
//
// A slot's value that starts with '@' is a key: say() fills it with that key's line. `{slot|low}` lowers the
// filled value's first letter, for a name that leads its own line but sits mid-sentence here ("at the drive");
// `{slot|cap}` raises it, for a name ("the Bone Tally") that leads this one. `{slot|n:hour:hours}` is the number
// with its noun, singular for 1.

import { CHRONICLE, GOOD_WORDS } from './chronicle.ts';
import { SCREENS } from './screens.ts';
import { BUILDER } from './builder.ts';
import { SHIP } from './ship.ts';
import { TRADE } from './trade.ts';
import { EVENT_TEXT } from './events.ts';
import { LAW_TEXT } from './law.ts';
import { CREW_TEXT } from './crew.ts';
import { BANTER_TEXT } from './banter.ts';
import { TUTORIAL_TEXT } from './tutorial.ts';
import { UPKEEP_TEXT } from './upkeep.ts';
import { CREDIT_TEXT } from './credit.ts';
import { TROUBLE_TEXT } from './trouble.ts';
import { LIVING_TEXT } from './living.ts';
import { SECTOR_EVENT_TEXT } from './sectorEvents.ts';
import { MAIL_TEXT } from './mail.ts';
import { SKY_TEXT } from './sky.ts';
import { FLEET_TEXT } from './fleet.ts';
import { CARDS_TEXT } from './cards.ts';
import { DISTRESS_TEXT } from './distress.ts';
import { TABLE_TEXT } from './table.ts';
import { SHIP_TRADE_TEXT } from './shipTrade.ts';
import { BROKER_TEXT } from './broker.ts';

export const TEXT: Record<string, string> = {
  ...CHRONICLE,
  ...GOOD_WORDS,
  ...SCREENS,
  ...SHIP,
  ...BUILDER,
  ...TRADE,
  ...EVENT_TEXT,
  ...LAW_TEXT,
  ...CREW_TEXT,
  ...BANTER_TEXT,
  ...TUTORIAL_TEXT,
  ...UPKEEP_TEXT,
  ...CREDIT_TEXT,
  ...TROUBLE_TEXT,
  ...LIVING_TEXT,
  ...SECTOR_EVENT_TEXT,
  ...MAIL_TEXT,
  ...SKY_TEXT,
  ...FLEET_TEXT,
  ...CARDS_TEXT,
  ...DISTRESS_TEXT,
  ...TABLE_TEXT,
  ...SHIP_TRADE_TEXT,
  ...BROKER_TEXT,

  // The game.
  'game.title': "Don't Be a Deadhead",
  'game.notice': 'In development. One ship, a sector to trade in, a crew to hire, and a mortgage.',
  'game.noticeShort': 'In development',


  // Bands (SPEC 8.4). Each has a word, and the UI gives each a shape too (SPEC 18.1).
  'band.good': 'good',
  'band.worn': 'worn',
  'band.rough': 'rough',
  'band.failing': 'failing',
  'band.dead': 'dead',


  'hover.captain': 'You. {task}',

  // What a person is doing.
  'task.none': 'Standing about.',
  'task.walking': 'Walking.',
  'task.man': 'At {station}.',
  'task.going': 'On the way to {station}.',
  'task.depart': 'Going to cast off for {place}.',
  'task.repair': 'Repairing {part}.',
  'task.repairGoing': 'On the way to {part}.',
  'task.fetch': 'Fetching a {grade} spare for {part}.',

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
  'top.toTalk': 'Going to sit down with {person}',
  'top.talking': 'Talking with {person}',
  'top.flying': 'For {place}, {hours} h to run',
  'top.flyingStopped': 'For {place}, drifting',
  'top.alongside': 'Alongside the way station, for {place}',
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
  'panel.crew': 'Crew',
  'panel.ship': 'Ship',
  'panel.crewBar': 'The supplies, who is aboard and what each is doing, and the cargo  c, or hold ]',
  'panel.supplies': 'Supplies',
  'panel.cargo': 'Cargo',
  'panel.alerts': 'Trouble',
  'panel.log': 'Log',
  'panel.desk': 'Desk',
  // The desk (SPEC 18.6): the shelf, what lies on it, its drawer, the bin on the floor.
  'desk.thing.slip': 'Shipper\'s slip',
  'desk.thing.logbook': 'Logbook',
  'desk.thing.ledger': 'Ledger',
  'desk.thing.chart': 'Chart',
  'desk.thing.gazetteer': 'Gazetteer',
  'desk.thing.notebook': 'Notebook',
  'desk.thing.articles': 'Articles',
  'desk.thing.bill': 'Watch bill',
  'desk.sealed': 'A sealed envelope: open it',
  'desk.envelope': 'An empty envelope',
  'desk.letterSealed': 'A letter from {from}. Click to open it.',
  'desk.letter': 'A letter from {from}. Click to read it; drag it to the drawer or the bin.',
  'desk.drawer': 'The drawer  hold [',
  'desk.drawerName': 'Drawer',
  'desk.bin': 'The bin: it goes ashore when she next docks',
  'desk.crumple': 'Smooth it out and put it back on the desk',
  'desk.shoebox': 'The shoebox: {n|n:paper:papers} to sort. Click to do the accounts at your desk (an hour)',
  'desk.shoeboxEmpty': 'The shoebox: nothing to sort',
  'desk.accountsDue': 'accounts due',
  'fold.left': 'Clear the desk away  [',
  'fold.right': 'Fold the ship\'s board away  ]',
  'fold.log': 'Fold the log away',
  'unfold.left': 'The desk  [',
  'unfold.right': 'The ship\'s board  ]',
  'unfold.log': 'Open the log',
  'log.taller': 'More of the log',
  'log.shorter': 'Less of the log',
  'log.grip': 'Drag to show more of the log, or less',
  'panel.noAlerts': 'Nothing wrong that you know of.',
  'roster.captain': 'You, captain',
  'supply.spares': 'Spares: {n}',
  'status.exact': '{band} {condition}',
  'status.fault': 'fault',
  'alert.fault': '{component}: {fault}. {room}. {clock}',
  'alert.clockShutdown': 'Shuts down in {mm}:{ss}.',
  'alert.clockStopped': 'Shut down.',
  'alert.focus': 'Click to look.',
  'plate.line': 'Builder: {yard}\nYear {year}\nHull {version}',
  'plate.beyond': 'a yard beyond the sector',
  'plate.master': 'Master: {name}',

  // The log.
  'log.start': 'The {ship}, docked at {place}. She is yours, and so is the payment.',
  'log.depart': 'You cast off from {from} for {to}.',
  'log.arrive': 'You dock at {place}.',
  'log.fault': 'Trouble with {part}: {fault}. Thrust falls off.',
  'log.shutdown': 'Left alone, {part} shuts itself down. You are drifting.',
  'log.tended': '{person} feeds and waters the beasts in the hold.',
  'log.beastsDue': 'The beasts in the hold are bawling: they want feed and water.',
  'log.beastsHungry': 'A day without feed or water: the beasts in the hold are thinner for it.',
  'log.beastsDied': '{n} t of beasts dead in the hold, from want of feed and water.',
  'log.beastsDocked': 'The consignee docks {percent}% for beasts gone thin.',
  'task.tend': 'Feeding and watering the beasts.',
  'task.tendGoing': 'On the way to feed the beasts.',
  'log.fetchedSpare': '{person} takes a {grade} spare down from the racks.',
  'log.repaired': 'You fix {part} with a {grade} part. {spares} spares left.',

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
export function say(key: string, slots: Record<string, string | number> = {}, names?: (ref: string) => string, depth = 0): string {
  const line = TEXT[key] ?? key;
  return line.replace(/\{(\w+)(\|low|\|cap|\|n:[a-z ]+:[a-z ]+)?\}/g, (whole: string, name: string, how?: string) => {
    const v = slots[name];
    if (v === undefined) return whole;
    // `{slot|n:day:days}`: the number and its noun, one or many ("1 day", "3 days").
    if (how?.startsWith('|n:')) {
      const [, one, many] = how.split(':');
      return `${v} ${String(v) === '1' ? one : many}`;
    }
    // `|low` lowers the first letter (a name mid-sentence); `|cap` raises it (a name that leads the line, "the ..." M4b).
    const lower = (x: string) => (how === '|low' ? x.charAt(0).toLowerCase() + x.slice(1) : how === '|cap' ? x.charAt(0).toUpperCase() + x.slice(1) : x);
    // A key's line is filled from the same slots (a past told with its war and side), a level or two deep.
    if (typeof v === 'string' && v.startsWith('@')) return lower(TEXT[v.slice(1)] !== undefined && depth < 2 ? say(v.slice(1), slots, names, depth + 1) : TEXT[v.slice(1)] ?? v);
    if (typeof v === 'string' && v.startsWith('#') && names) return how === '|cap' ? lower(names(v)) : names(v);
    return lower(String(v));
  });
}
