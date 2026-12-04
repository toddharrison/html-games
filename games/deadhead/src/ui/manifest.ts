// The manifest (SPEC 18.2): the Aboard drawer's cargo: the open hold lot by lot, the mail, then what is behind the
// panels, compartment by compartment, and anything a fence put in the sacks.

import { CLASSES } from '../content/ships/classes.ts';
import { say } from '../content/text/text.ts';
import { DAY } from '../content/tuning.ts';
import type { GameState, Lot } from '../sim/state.ts';
import { sayIn } from './words.ts';

export interface ManifestRow {
  text: string;
  /** A head (the hold, behind the panels), a line under one, a line inside a compartment, or a note. */
  kind: 'head' | 'line' | 'sub' | 'note';
  hidden: boolean;
}

/** Lots of the same good, owner, and place, run together. */
function merged(lots: Lot[]): Lot[] {
  const out: Lot[] = [];
  for (const l of lots) {
    const same = out.find((o) => o.good === l.good && o.job === l.job && !!o.dark === !!l.dark && o.hidden === l.hidden);
    if (same) {
      same.cost = Math.round((same.cost * same.tons + l.cost * l.tons) / (same.tons + l.tons));
      same.tons += l.tons;
    } else out.push({ ...l });
  }
  return out;
}

function lotText(s: GameState, l: Lot): string {
  const good = `@good.${l.good}`;
  const job = l.job >= 0 ? s.contracts.find((j) => j.id === l.job) : undefined;
  if (job) {
    const days = Math.ceil((job.deadline - s.time) / DAY);
    const left = days > 0 ? say('manifest.left', { n: days }) : say('manifest.late');
    return sayIn(s, 'manifest.job', { tons: l.tons, good, place: `#l${job.to}`, left });
  }
  return say(l.dark ? 'manifest.dark' : 'manifest.own', { tons: l.tons, good, cost: l.cost.toLocaleString('en-GB') });
}

/** The manifest's rows, in the order they are read. */
export function manifest(s: GameState): ManifestRow[] {
  const rows: ManifestRow[] = [];
  const line = (text: string, hidden = false, kind: ManifestRow['kind'] = 'line'): void => void rows.push({ text, kind, hidden });
  const open = s.ship.cargo.filter((l) => l.hidden === undefined);
  const tons = open.reduce((n, l) => n + l.tons, 0);
  rows.push({ text: say('supply.hold', { n: tons, of: CLASSES[s.setup.applicant.shipClass].hold }), kind: 'head', hidden: false });
  for (const l of merged(open)) line(lotText(s, l));
  for (const b of s.ship.mail) line(sayIn(s, 'manifest.mail', { n: b.n, place: `#l${b.to}` }));
  if (!open.length && !s.ship.mail.length) rows.push({ text: say('manifest.empty'), kind: 'note', hidden: false });

  const inMail = s.ship.mail.filter((b) => b.hidden && !b.opened);
  if (!s.ship.compartments.length && !inMail.length) return rows;
  rows.push({ text: say('manifest.hidden'), kind: 'head', hidden: true });
  s.ship.compartments.forEach((c, i) => {
    const lots = s.ship.cargo.filter((l) => l.hidden === i);
    const used = lots.reduce((n, l) => n + l.tons, 0);
    line(say('manifest.compartment', { n: i + 1, used, tons: c.tons }), true);
    for (const l of merged(lots)) line(lotText(s, l), true, 'sub');
    if (!lots.length) line(say('manifest.compartmentEmpty'), true, 'sub');
  });
  for (const b of inMail) line(sayIn(s, 'manifest.inMail', { tons: b.hidden!.tons, good: `@good.${b.hidden!.good}`, place: `#l${b.to}` }), true);
  return rows;
}
