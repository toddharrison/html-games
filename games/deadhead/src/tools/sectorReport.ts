// The sector as text for `npm run sector` (SPEC 5.2.9, 17.6): the summary, the map, the governments and
// their laws, the ports, what's being fought over, the start, and the chronicle; or the chain of causes
// behind one thing (`--why`), or one life (`--life`). A developer's tool: its labels are plain English.

import { TEXT } from '../content/text/text.ts';
import type { Entry, Lane, Sector, Star } from '../sim/sector/types.ts';
import { describe, findByName, keyEntries, life, nameAt, tell, why } from '../sim/sector/tell.ts';

const word = (k: string) => TEXT[k] ?? k;

function line(s: Sector, e: Entry, ids: boolean): string {
  const causes = ids && e.causes.length ? `  <- ${e.causes.map((c) => `#${c}`).join(' ')}` : '';
  const fame = '.:*#'[e.fame];
  return `${ids ? `#${String(e.id).padStart(4)} ` : ''}${fame} ${String(e.year).padStart(3)}/${String(e.month).padStart(2, '0')}  ${tell(s, e)}${causes}`;
}

export function summary(s: Sector): string[] {
  const out: string[] = [];
  const alive = s.people.filter((p) => p.died < 0).length;
  out.push(`Sector ${s.seed}${s.used !== s.seed ? ` (made from ${s.used}, attempt ${s.attempts})` : ''}: year ${s.year}, ${s.form.size}, ${s.form.settled}, ${s.form.years} years, ${s.form.temper}, start ${s.form.start}`);
  out.push(`  ${s.systems.length} systems, ${s.lanes.length} lanes, ${s.ports.length} ports (${s.places.length} places ever), ${s.governments.length} governments (${s.polities.length} polities ever), ${s.orgs.filter((o) => o.ended < 0).length} organisations (${s.orgs.length} ever)`);
  out.push(`  ${alive} people of note alive (${s.people.length} ever), ${s.ships.filter((x) => x.lost < 0).length} ships of note afloat (${s.ships.length} ever), ${s.chronicle.length} entries, ${s.wars.length} wars (${s.wars.filter((w) => w.ended < 0).length} still on)`);
  out.push(`  Cultures: ${s.cultures.map((c) => `${c.name}${c.parent >= 0 ? ` (from ${s.cultures[c.parent]!.name})` : ''}`).join(', ')}`);
  out.push('');
  out.push('MAP');
  for (const y of s.systems) {
    const lanes = s.lanes.filter((l) => l.a === y.id || l.b === y.id).map((l) => `${s.systems[l.a === y.id ? l.b : l.a]!.name} ${l.days}d${laneWhy(s, l)}`);
    out.push(`  ${y.name} (${y.x},${y.y}): lanes to ${lanes.join(', ')}`);
    if (y.star) out.push(`    star: ${starLine(y.star)}`);
    for (const b of y.bodies.map((i) => s.bodies[i]!)) {
      const res = [b.arable ? `arable ${b.arable}` : '', b.ore ? `ore ${b.ore}` : '', b.ice ? `ice ${b.ice}` : '', b.gas ? `gas ${b.gas}` : ''].filter(Boolean).join(', ');
      const places = s.places.filter((p) => p.body === b.id).map((p) => `${nameAt(s, `#l${p.id}`)}${p.abandoned >= 0 ? ' (ruins)' : ''}`);
      out.push(`    ${b.name}: ${b.kind}${b.kind === 'world' ? ` (${b.quality}${b.why ? `, ${b.why}` : ''})` : b.why ? ` (${b.why})` : ''}${b.atmosphere ? ', air' : ''}${res ? `; ${res}` : ''}${places.length ? ` - ${places.join(', ')}` : ''}`);
    }
  }
  if (s.sky) {
    out.push('', 'SKY');
    for (const c of s.sky.clouds) out.push(`  cloud at (${c.x},${c.y}), ${c.rx} by ${c.ry}`);
    for (const d of s.sky.stars) out.push(`  (${d.x},${d.y})${d.cluster >= 0 ? ` cluster ${d.cluster}` : ''}: ${starLine(d)}`);
    for (const g of s.sky.regions ?? []) out.push(`  region ${g.id} ${g.name ? `${g.name}, ` : ''}${g.kind}, density ${g.density}, from ${g.cause}${g.of >= 0 ? ` ${g.of}` : ''}: ${g.blobs.map((o) => `(${o.x},${o.y}) r${o.rx}`).join(' ')}${g.ring ? ` ring ${g.ring}%` : ''}`);
  }
  out.push('');
  out.push('GOVERNMENTS');
  for (const g of s.governments) {
    const p = s.polities[g.polity]!;
    const leader = p.leader >= 0 ? nameAt(s, `#p${p.leader}`) : 'nobody';
    out.push(`  ${nameAt(s, `#g${p.id}`)}: ${p.kind}, capital ${nameAt(s, `#l${p.capital}`)}, led by ${leader}, since year ${p.founded} (#${p.entry})`);
    out.push(`    strictness ${g.strictness.value} (${g.strictness.causes.map((c) => `#${c}`).join(' ')}), corruption ${g.corruption.value} (${g.corruption.causes.map((c) => `#${c}`).join(' ')}), reach ${g.reach.days} days, tax ${p.tax}%, navy ${p.navy}, debt ${p.debt}`);
    const laws = p.laws.filter((l) => l.status !== 'legal' && l.status !== 'open' && l.status !== 'free');
    out.push(`    laws: ${laws.map((l) => `${l.subject} ${l.status} (#${l.entry})`).join(', ') || 'everything legal'}`);
    out.push(`    holds: ${s.places.filter((q) => q.abandoned < 0 && q.owner === p.id).map((q) => nameAt(s, `#l${q.id}`)).join(', ')}`);
    for (const r of g.relations) out.push(`    ${r.word} with ${nameAt(s, `#g${r.other}`)} (${r.causes.map((c) => `#${c}`).join(' ')})`);
  }
  out.push('');
  out.push('PORTS');
  for (const port of s.ports) out.push(`  [${word(`approachShort.${port.approach}`)}, size ${port.size}${port.yard ? ', yard' : ''}${port.lender >= 0 ? `, lender ${nameAt(s, `#o${port.lender}`)}` : ''}, authority ${port.authority}] ${describe(s, port)}`);
  out.push('');
  const live = s.wars.filter((w) => w.ended < 0);
  const feuds = s.orgs.filter((o) => o.ended < 0 && o.rival >= 0 && o.id < o.rival);
  if (live.length || feuds.length) {
    out.push('OPEN HOSTILITY');
    for (const w of live) out.push(`  War: ${nameAt(s, `#g${w.a}`)} against ${nameAt(s, `#g${w.b}`)} over ${nameAt(s, `#l${w.goal}`)}, since ${w.started} (#${w.entry}), ${w.battles.length} battles`);
    for (const o of feuds) out.push(`  Feud: ${nameAt(s, `#o${o.id}`)} and ${nameAt(s, `#o${o.rival}`)} (#${o.rivalEntry})`);
    out.push('');
  }
  if (s.start) {
    const st = s.start;
    out.push('THE START');
    out.push(`  At ${nameAt(s, `#l${st.port}`)}: the ${nameAt(s, `#s${st.ship}`)}, a Dray built ${s.ships[st.ship]!.built}, held by ${nameAt(s, `#o${st.lender}`)} (${st.how}, #${st.howEntry}), price ${st.price}`);
    out.push(`  Parts: ${st.parts.map((p) => `${p.id} ${p.condition}/${p.ceiling}`).join(', ')}`);
    out.push('');
  }
  return out;
}

export function chronicle(s: Sector, minFame = 0): string[] {
  return ['CHRONICLE (fame: . private, : local, * known, # headline)', ...s.chronicle.filter((e) => e.fame >= minFame).map((e) => line(s, e, true))];
}

/** `--why <name>`: for each thing of that name, the chains behind its key entries. */
export function whyReport(s: Sector, name: string): string[] {
  const found = findByName(s, name);
  if (!found.length) return [`Nothing called "${name}".`];
  const out: string[] = [];
  for (const r of found.slice(0, 4)) {
    out.push(`WHY ${nameAt(s, r)} (${r})`);
    for (const k of keyEntries(s, r)) {
      for (const w of why(s, k)) out.push(`${'  '.repeat(w.depth + 1)}${w.seen ? '(as above) ' : ''}${line(s, s.chronicle[w.entry]!, true)}`);
      out.push('');
    }
  }
  return out;
}

/** `--life <name>`: every entry a person, ship, place, or anything else of that name appears in. */
export function lifeReport(s: Sector, name: string): string[] {
  const found = findByName(s, name);
  if (!found.length) return [`Nothing called "${name}".`];
  const out: string[] = [];
  for (const r of found.slice(0, 4)) {
    const p = r.startsWith('#p') ? s.people[Number(r.slice(2))]! : null;
    const sh = r.startsWith('#s') ? s.ships[Number(r.slice(2))]! : null;
    const head = p
      ? `${nameAt(s, r)}: ${p.trade}, ${p.traits.join(' and ')}, born ${p.born} at ${nameAt(s, `#l${p.home}`)}${p.died >= 0 ? `, died ${p.died}` : ', alive'}`
      : sh
        ? `The ${nameAt(s, r)}: a ${sh.cls}, built ${sh.built}${sh.yard >= 0 ? ` at ${nameAt(s, `#l${sh.yard}`)}` : ' beyond the sector'}; names ${sh.names.map((n) => n.name).join(', ')}${sh.lost >= 0 ? `; gone ${sh.lost}` : ''}`
        : nameAt(s, r);
    out.push(`LIFE ${head} (${r})`);
    if (p) {
      if (p.offices.length) out.push(`  offices: ${p.offices.map((o) => `${o.kind} of ${nameAt(s, o.of)} ${o.from}-${o.to >= 0 ? o.to : ''}`).join('; ')}`);
      if (p.rivals.length) out.push(`  rivals: ${p.rivals.map((x) => `${nameAt(s, `#p${x.who}`)} (#${x.entry})`).join(', ')}`);
      if (p.spouse >= 0) out.push(`  married to ${nameAt(s, `#p${p.spouse}`)}${p.children.length ? `; children ${p.children.map((c) => nameAt(s, `#p${c}`)).join(', ')}` : ''}`);
    }
    if (sh) out.push(`  owners: ${sh.owners.map((o) => `${nameAt(s, o.ref)} (${o.from})`).join(', ')}; captains: ${sh.captains.map((c) => `${nameAt(s, `#p${c.who}`)} (${c.from})`).join(', ')}`);
    for (const e of life(s, r)) out.push(`  ${line(s, e, true)}`);
    out.push('');
  }
  return out;
}

/** A star for the report: class, stage, mass, age, what it does, its second star. */
function starLine(x: Star): string {
  const age = x.born >= 1_000_000 ? `${(x.born / 1_000_000).toFixed(1)} Gyr` : x.born >= 1_000 ? `${(x.born / 1_000).toFixed(1)} Myr` : `${x.born} kyr`;
  const marks = [x.died >= 0 ? `died ${x.died} kyr ago` : '', x.neutron ?? '', x.pulsing ? 'pulsing' : '', x.flare ? `flares ${x.flare}` : ''].filter(Boolean).join(', ');
  return `${x.cls} ${x.stage}, ${(x.mass / 100).toFixed(2)} suns, ${age}${marks ? ` (${marks})` : ''}${x.second ? `; second ${starLine(x.second)}` : ''}`;
}

/** What a lane crosses and what it adds (SPEC 5.10.4-5.10.5): ` (dark 20-60%, dust 70-80%; slow +2d)`. */
function laneWhy(s: Sector, l: Lane): string {
  const parts = (l.stretches ?? []).map((st) => `${s.sky!.regions[st.region]!.kind} ${st.from}-${st.to}%`);
  const adds = [l.slow ? `slow +${l.slow}d` : '', l.bend ? `bend +${l.bend}d` : ''].filter(Boolean);
  return parts.length || adds.length ? ` (${[parts.join(', '), adds.join(', ')].filter(Boolean).join('; ')})` : '';
}
