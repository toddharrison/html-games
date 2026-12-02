// The captain's arrival (SPEC 4.5, 5.2.6, 8.11): the captain becomes a person of the sector, signs for the
// ship the lender holds, and may rename her. The run's own deeds enter the chronicle like anyone's.

import { START } from '../../content/start.ts';
import type { RngState } from '../rng.ts';
import type { Setup } from '../setup.ts';
import { newPerson, takeOffice } from './people.ts';
import { changeHands } from './ships.ts';
import type { Sector } from './types.ts';
import { nameOf, record, ref, type World } from './world.ts';

/** Add the captain to a sector (a copy the run owns) and hand them the ship. Returns the captain's ID. */
export function arrive(s: Sector, setup: Setup, names: RngState, history: RngState): number {
  const st = s.start;
  if (!st) throw new Error('the sector has no start');
  const w: World = { s, geo: history, h: history, n: names, year: s.year, used: {} };
  for (const sh of s.ships) for (const n of sh.names) w.used[n.name.toLowerCase()] = 1;
  const id = newPerson(w, { home: st.port, trade: 'captain', age: START.captainAge, lean: ['stubborn', 'brave'] });
  const p = s.people[id]!;
  // Her names as the form has them; either left blank is the sector's, in the start port's tongue.
  const given = setup.applicant.given.trim();
  const family = setup.applicant.family.trim();
  if (given) p.given = given;
  if (family) p.family = family;
  const ship = s.ships[st.ship]!;
  const e = record(
    w,
    'signed',
    { person: ref.person(id), ship: ref.ship(ship.id), org: ref.org(st.lender), place: ref.place(st.port), price: st.price },
    [st.howEntry],
    2,
    [id],
  );
  const wanted = setup.applicant.shipName.trim();
  const rename = wanted !== '' && wanted !== nameOf(ship);
  changeHands(w, ship.id, ref.person(id), e, st.port, false);
  if (rename) {
    const was = nameOf(ship);
    ship.names.push({ name: wanted, from: s.year });
    record(w, 'renamed', { ship: ref.ship(ship.id), was, name: wanted }, [e], 1);
  }
  ship.loan = { lender: st.lender, owed: st.price, entry: e, missed: 0 };
  ship.captain = id;
  ship.captains.push({ who: id, from: s.year });
  takeOffice(w, id, 'captain', ref.ship(ship.id));
  return id;
}
