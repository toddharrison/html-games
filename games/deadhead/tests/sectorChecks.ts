// Checks every generated sector must pass (SPEC 5.2.9): shared by the property tests and the sweep.

import { TEXT } from '../src/content/text/text.ts';
import { parseRef } from '../src/sim/sector/world.ts';
import { tell } from '../src/sim/sector/tell.ts';
import type { Sector } from '../src/sim/sector/types.ts';

/** What is wrong with a sector's history and present, as short lines; empty when nothing is. */
export function checkSector(s: Sector): string[] {
  const out: string[] = [];
  const n = s.chronicle.length;
  const bad = (why: string) => {
    if (out.length < 30) out.push(why);
  };
  const valid = (e: number) => e >= 0 && e < n;
  // Every cause link resolves and points back in time; every entry but the landing has one.
  for (const e of s.chronicle) {
    if (e.id !== s.chronicle.indexOf(e)) bad(`entry ${e.id} out of place`);
    if (e.causes.length === 0 && !e.kind.startsWith('landing')) bad(`#${e.id} ${e.kind} has no cause`);
    for (const c of e.causes) {
      if (!valid(c) || c >= e.id) bad(`#${e.id} cites #${c}`);
      else if (s.chronicle[c]!.year > e.year) bad(`#${e.id} (${e.year}) cites the later #${c} (${s.chronicle[c]!.year})`);
      else if (s.chronicle[c]!.year === e.year && s.chronicle[c]!.month > e.month) bad(`#${e.id} comes in a month before its cause #${c}`);
    }
    if (!TEXT[`chron.${e.kind}`]) bad(`#${e.id}: no text for ${e.kind}`);
    for (const r of e.refs) if (!parseRef(r)) bad(`#${e.id}: bad ref ${r}`);
    // Nobody acts before birth or after death.
    for (const p of e.who) {
      const q = s.people[p];
      if (!q) bad(`#${e.id}: no person ${p}`);
      else if (e.year < q.born) bad(`#${e.id} (${e.year}): ${q.given} ${q.family} acts before birth (${q.born})`);
      else if (q.died >= 0 && e.year > q.died) bad(`#${e.id} (${e.year}): ${q.given} ${q.family} acts after death (${q.died})`);
    }
  }
  // Every chain of causes goes back to the landing (SPEC 5.2.1).
  const reaches: boolean[] = new Array<boolean>(n).fill(false);
  for (const e of s.chronicle) {
    reaches[e.id] = e.kind.startsWith('landing') || e.causes.some((c) => reaches[c]);
    if (!reaches[e.id]) bad(`#${e.id} ${e.kind} doesn't lead back to the landing`);
  }
  // Told lines have no unfilled slots.
  for (const e of s.chronicle) {
    const line = tell(s, e);
    if (/[{}[\]]|chron\.|@/.test(line)) bad(`#${e.id} tells as "${line}"`);
  }
  // The present cites its causes: laws, borders, relations, strictness, corruption, reach.
  for (const g of s.governments) {
    const p = s.polities[g.polity]!;
    if (p.fell >= 0) bad(`government ${g.polity} has fallen`);
    for (const l of p.laws) if (!valid(l.entry)) bad(`law ${l.subject} of ${g.polity} cites nothing`);
    for (const r of g.relations) if (!r.causes.length || !r.causes.every(valid)) bad(`relation ${g.polity}-${r.other} cites nothing`);
    for (const x of [g.strictness, g.corruption, g.reach]) if (!x.causes.length || !x.causes.every(valid)) bad(`government ${g.polity} value cites nothing`);
    // Every office has a holder.
    if (p.leader < 0 || s.people[p.leader]!.died >= 0) bad(`government ${g.polity} has no living leader`);
  }
  for (const port of s.ports) {
    const p = s.places[port.place]!;
    if (p.abandoned >= 0) bad(`port ${p.id} is abandoned`);
    if (!valid(p.ownerEntry) || !valid(p.entry)) bad(`port ${p.id}'s border cites nothing`);
    if (p.owner >= 0 && s.polities[p.owner]!.fell >= 0) bad(`port ${p.id} held by a fallen polity`);
    if (!valid(port.approachEntry)) bad(`port ${p.id}'s approach cites nothing`);
  }
  for (const o of s.orgs) {
    if (o.ended >= 0) continue;
    if (o.head < 0 || s.people[o.head]!.died >= 0) bad(`org ${o.id} has no living head`);
  }
  // Ships are in one place: afloat at a living port, or lost with a wreck site.
  for (const sh of s.ships) {
    if (sh.lost < 0) {
      const at = s.places[sh.at];
      if (!at || at.abandoned >= 0) bad(`ship ${sh.id} afloat but not at a living port`);
      if (sh.wreck) bad(`ship ${sh.id} afloat with a wreck`);
    } else if (sh.at >= 0) bad(`ship ${sh.id} lost but still at a port`);
  }
  // Living people live somewhere that exists.
  for (const p of s.people) if (p.died < 0 && !s.places[p.home]) bad(`person ${p.id} has no home`);
  return out;
}
