// The bot's report (SPEC 18.9), renders/bot/report.txt: per seed and in sum, which kinds inked, on which day, after
// how many trials by kind of subject; rats spent; tests gone wrong; how runs ended; learning and told side by side.
// Numbers are reported, not acted on.

import type { SpeciesId } from '../content/species.ts';
import { TICKS_PER_DAY } from '../sim/clock.ts';
import { MODES, POLICIES, type BotMode, type BotPolicy, type BotRun, type Inked } from './bot.ts';

/** Kinds of subject as the report abbreviates them. */
const SHORT: Record<SpeciesId, string> = { rat: 'r', boar: 'b', human: 'a' };
const SPECIES_ORDER: readonly SpeciesId[] = ['rat', 'boar', 'human'];

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[s.length >> 1]! : 0;
};
const mean = (xs: number[]): string => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '-');
const day = (r: BotRun) => Math.floor(r.tick / TICKS_PER_DAY) + 1;

function trials(t: Partial<Record<SpeciesId, number>>): string {
  return SPECIES_ORDER.filter((sp) => t[sp]).map((sp) => `${SHORT[sp]}${t[sp]}`).join(' ');
}

function inkedList(r: BotRun): string {
  return r.inked.length ? r.inked.map((i) => `${i.as} d${i.day} (${trials(i.trials)})`).join(', ') : 'nothing inked';
}

function wrongs(r: BotRun): string {
  const w = r.wrong;
  const out = [w.breakouts && `breakout ${w.breakouts}`, w.attacked && `attacked ${w.attacked}`, w.kickbacks && `kickback ${w.kickbacks}`, w.swaps && `swapped ${w.swaps}`].filter(Boolean);
  return out.length ? out.join(', ') : 'none';
}

function ending(r: BotRun): string {
  return r.ended === 'going' ? `going at day ${r.o.days}` : `${r.ended}, day ${day(r)}`;
}

/** Two columns, learning and told, after a label. */
function row(label: string, learning: string, told: string): string {
  return `  ${label.padEnd(54)}${learning.padEnd(30)}${told}`;
}

/** The report for runs of the bot over pinned seeds: each seed in both modes and all three policies. */
export function botReport(runs: BotRun[], pins: Record<string, string>): string {
  const seeds = [...new Set(runs.map((r) => r.seed))];
  const days = runs[0]?.o.days ?? 0;
  const named = (seed: string) => Object.keys(pins).filter((k) => pins[k] === seed).join(', ') || seed;
  const lines: string[] = [];
  lines.push(`The bot (SPEC 18.9): ${seeds.length} pinned seeds, each played learning and told, careful, bold, and reckless: ${runs.length} runs.`);
  lines.push(`A run ends when the applicant is killed, when no station has been reached for a game day (stuck), or at the end of day ${days} (going).`);
  lines.push('Inked: what the page inked as, the day, and the trials that counted for it by kind of subject (r rats, b the boar, a the applicant).');
  lines.push('Rats spent: dead, or loose. Gone wrong (SPEC 11.8): breakouts, a body attacking the applicant, kickbacks, the applicant swapped.');
  lines.push('');
  lines.push('== Per seed ==');
  for (const seed of seeds) {
    const of = runs.filter((r) => r.seed === seed);
    const c = of[0]!.cabinet;
    lines.push('');
    lines.push(`${named(seed)} (${seed}). The cabinet: cores ${c.cores.join(', ')}; modifiers ${c.mods.join(', ')}.`);
    for (const policy of POLICIES) {
      for (const mode of MODES) {
        const r = of.find((x) => x.o.policy === policy && x.o.mode === mode);
        if (!r) continue;
        const head = `  ${(mode === 'learning' ? policy : '').padEnd(10)}${mode.padEnd(10)}`;
        lines.push(`${head}${inkedList(r)}`);
        lines.push(`${' '.repeat(head.length)}rats spent ${r.rats.dead + r.rats.lost}; gone wrong: ${wrongs(r)}; ${ending(r)}.`);
      }
    }
  }

  lines.push('');
  lines.push('== In sum ==');
  lines.push(row('', 'learning', 'told'));
  const cell = (policy: BotPolicy | null, mode: BotMode) => runs.filter((r) => r.o.mode === mode && (policy === null || r.o.policy === policy));
  const both = (policy: BotPolicy | null, f: (rs: BotRun[]) => string) => [f(cell(policy, 'learning')), f(cell(policy, 'told'))] as const;
  for (const policy of [...POLICIES, null]) {
    lines.push(policy ?? 'every policy');
    const pr = (r: BotRun) => r.inked.filter((i) => i.role === 'core');
    lines.push(row('runs that inked a principle', ...both(policy, (rs) => `${rs.filter((r) => pr(r).length > 0).length}/${rs.length}`)));
    lines.push(row('principles inked a run (mean)', ...both(policy, (rs) => mean(rs.map((r) => pr(r).length)))));
    lines.push(row('modifiers inked a run (mean)', ...both(policy, (rs) => mean(rs.map((r) => r.inked.length - pr(r).length)))));
    const first = (rs: BotRun[]) => rs.filter((r) => r.inked.length).map((r) => Math.min(...r.inked.map((i) => i.day)));
    lines.push(row('first ink, day (median)', ...both(policy, (rs) => String(median(first(rs))))));
    lines.push(row('trials to ink a kind, by subject (mean)', ...both(policy, (rs) => perSubject(rs.flatMap((r) => r.inked)))));
    lines.push(row('trials a run, by subject (mean)', ...both(policy, (rs) => SPECIES_ORDER.map((sp) => `${SHORT[sp]}${mean(rs.map((r) => r.trials[sp] ?? 0))}`).join(' '))));
    lines.push(row('rats spent: dead, loose (total)', ...both(policy, (rs) => `${sum(rs, (r) => r.rats.dead)}, ${sum(rs, (r) => r.rats.lost)}`)));
    lines.push(row('gone wrong: breakouts, attacked, kickbacks, swapped', ...both(policy, (rs) => [sum(rs, (r) => r.wrong.breakouts), sum(rs, (r) => r.wrong.attacked), sum(rs, (r) => r.wrong.kickbacks), sum(rs, (r) => r.wrong.swaps)].join(', '))));
    lines.push(row('ended: killed, stuck, going', ...both(policy, (rs) => ['killed', 'stuck', 'going'].map((e) => rs.filter((r) => r.ended === e).length).join(', '))));
    lines.push(row('days played (mean)', ...both(policy, (rs) => mean(rs.map((r) => (r.ended === 'going' ? r.o.days : day(r)))))));
  }

  lines.push('');
  lines.push('== By kind, every policy == (runs that inked it of runs whose cabinet held it; the day, median; trials that counted, mean)');
  lines.push(row('', 'learning', 'told'));
  const kinds = [...new Set(runs.flatMap((r) => [...r.cabinet.cores, ...r.cabinet.mods]))];
  for (const kind of kinds) {
    const col = (mode: BotMode) => {
      const rs = cell(null, mode).filter((r) => (r.cabinet.cores as string[]).includes(kind) || (r.cabinet.mods as string[]).includes(kind));
      const ink = rs.flatMap((r) => r.inked.filter((i) => i.as === kind));
      return `${ink.length}/${rs.length}${ink.length ? `, d${median(ink.map((i) => i.day))}, ${perSubject(ink)}` : ''}`;
    };
    lines.push(row(kind, col('learning'), col('told')));
  }
  return lines.join('\n') + '\n';
}

const sum = (rs: BotRun[], f: (r: BotRun) => number) => rs.reduce((a, r) => a + f(r), 0);

/** Mean trials that counted toward an ink, by kind of subject. */
function perSubject(ink: Inked[]): string {
  if (!ink.length) return '-';
  return SPECIES_ORDER.map((sp) => `${SHORT[sp]}${mean(ink.map((i) => i.trials[sp] ?? 0))}`).join(' ');
}
