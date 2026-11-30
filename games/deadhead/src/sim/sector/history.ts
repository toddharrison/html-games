// The history simulation (SPEC 5.2): one founding landing, then one-year steps in SPEC 5.2.3's order.
// Every system writes its own entries as it acts; the chronicle is the record (step 7).

import { EXPEDITIONS, HISTORY } from '../../content/sector.ts';
import { nextRange, pick } from '../rng.ts';
import { chanceYear, conflictYear, leagues } from './conflict.ts';
import { orgsYear, foundOrg } from './orgs.ts';
import { newPerson, peopleYear } from './people.ts';
import { economyYear, nameSystem, newPlace, placesYear } from './places.ts';
import { placeName as namePlace } from './names.ts';
import { formPolity, politiesYear } from './polities.ts';
import { foundingShip, setCaptain, shipsYear } from './ships.ts';
import type { PolityKind } from './types.ts';
import { record, ref, type World } from './world.ts';

/** Year 1: the founding ship lands on fair ground, and the first polity is formed (SPEC 5.2.3). */
export function landing(w: World): void {
  const s = w.s;
  w.year = 1;
  const fair = s.bodies.filter((b) => b.kind === 'world' && b.quality === 'fair');
  const body = pick(w.h, fair);
  const system = body.system;
  const culture = s.cultures[0]!;
  culture.hearth = system;
  const exp = pick(w.h, EXPEDITIONS);
  const trade = exp.kind === 'company' ? 'merchant' : exp.kind === 'congregation' ? 'preacher' : exp.kind === 'house' ? 'noble' : 'settler';
  const lean = exp.kind === 'house' ? (['proud', 'ambitious'] as const) : exp.kind === 'congregation' ? (['pious', 'stubborn'] as const) : (['brave', 'shrewd', 'stubborn'] as const);
  const leader = newPerson(w, { home: 0, trade, culture: 0, lean });
  const person = s.people[leader]!;
  nameSystem(w, system, 0, person.family);
  const place = newPlace(w, {
    kind: 'settlement', role: 'town', system, body: body.id, x: body.x, y: body.y, culture: 0, parent: -1, founder: leader, org: -1,
    pop: nextRange(w.h, HISTORY.settlers[0], HISTORY.settlers[1]), owner: -1,
  });
  place.names.push({ name: namePlace(w, 0, 'settlement', { founder: person.family, parent: '', system: s.systems[system]!.name }), from: 1 });
  const ship = foundingShip(w, place.id);
  const e = record(
    w,
    `landing.${exp.kind}`,
    { ship: ref.ship(ship.id), place: ref.place(place.id), person: ref.person(leader), system: ref.system(system), body: ref.body(body.id), culture: ref.culture(0), settlers: place.pop },
    [],
    3,
    [leader],
  );
  place.entry = e;
  place.ownerEntry = e;
  place.moodCauses = [e];
  s.systems[system]!.charted = e;
  culture.entry = e;
  ship.entry = e;
  ship.owners.push({ ref: ref.person(leader), from: 1, entry: e });
  ship.owner = ref.person(leader);
  setCaptain(w, ship.id, newPerson(w, { home: place.id, trade: 'captain', culture: 0, lean: ['brave', 'cautious'] }));
  body.surveyed = e;
  s.places[place.id]!.industries.push({ kind: 'farm', size: 1, since: 1, entry: e, org: -1 });
  // The expedition's own body: a company or a congregation, which may outlive the polity it founds.
  let company = -1;
  if (exp.kind === 'company') company = foundOrg(w, 'company', { base: place.id, founder: leader, causes: [e], trade: 'trading', how: 'org.expedition', fame: 2 });
  if (exp.kind === 'congregation') foundOrg(w, 'congregation', { base: place.id, founder: leader, causes: [e], how: 'org.expedition', fame: 2 });
  const g = formPolity(w, { kind: exp.polity as PolityKind, capital: place.id, leader, how: 'formed.landing', causes: [e], places: [place.id], company });
  if (company >= 0) s.orgs[company]!.polity = g;
}

/** One year of history, in SPEC 5.2.3's order. */
export function historyYear(w: World): void {
  w.year++;
  economyYear(w);
  peopleYear(w);
  placesYear(w);
  leagues(w);
  politiesYear(w);
  orgsYear(w);
  shipsYear(w);
  conflictYear(w);
  chanceYear(w);
}
