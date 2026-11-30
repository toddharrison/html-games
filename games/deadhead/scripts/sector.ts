// Print a sector (SPEC 5.2.9, 17.6): generated in Node from a seed and the setup form's sector part.
//
//   npm run sector -- [seed] [--seed s] [--years 100|200|300] [--size small|standard|large]
//                     [--settled sparse|standard|crowded] [--temper peaceful|mixed|warTorn]
//                     [--start asLeft|peace|war] [--why <name>] [--life <name>] [--brief] [--fame 0-3]
//
//   --why   the chain of causes behind one thing (a person, place, polity, organisation, ship, system)
//   --life  every entry one person or ship (or anything) appears in
//   --brief the summary without the chronicle; --fame N shows only entries at least that well known

import { DEFAULT_FORM, generateSector } from '../src/sim/sector/generate.ts';
import type { SectorForm } from '../src/sim/sector/types.ts';
import { chronicle, lifeReport, summary, whyReport } from '../src/tools/sectorReport.ts';

const args = process.argv.slice(2);
const flag = (name: string): string | null => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return null;
  const v = args[i + 1] ?? '';
  args.splice(i, 2);
  return v;
};
const has = (name: string): boolean => {
  const i = args.indexOf(`--${name}`);
  if (i >= 0) args.splice(i, 1);
  return i >= 0;
};
const brief = has('brief');
const whyName = flag('why');
const lifeName = flag('life');
const fame = Number(flag('fame') ?? 0);
const form: SectorForm = {
  size: (flag('size') ?? DEFAULT_FORM.size) as SectorForm['size'],
  settled: (flag('settled') ?? DEFAULT_FORM.settled) as SectorForm['settled'],
  years: Number(flag('years') ?? DEFAULT_FORM.years),
  temper: (flag('temper') ?? DEFAULT_FORM.temper) as SectorForm['temper'],
  start: (flag('start') ?? DEFAULT_FORM.start) as SectorForm['start'],
};
const seed = flag('seed') ?? args[0] ?? 'first-landing';

const t0 = performance.now();
const s = generateSector(seed, form);
const ms = Math.round(performance.now() - t0);
const out: string[] = [];
if (whyName) out.push(...whyReport(s, whyName));
else if (lifeName) out.push(...lifeReport(s, lifeName));
else {
  out.push(...summary(s));
  if (!brief) out.push(...chronicle(s, fame));
  out.push('', `Generated in ${ms} ms.`);
}
process.stdout.write(out.join('\n') + '\n');
