// Weapon lab: measures every player weapon in the bare sim with the autopilot (src/dev/weaponLab.ts)
// and prints a table per slot, for balance work. Runs in parallel worker processes.
//
//   npm run lab [-- [--battles N] [--gallery N] [--only text] [--workers N] [--out file.json]]
//
//   --battles  battles per weapon (default 30): the stock Class II with one slot changed
//   --gallery  seeds per gallery group (default 3; 0 skips): the weapon alone against one kind of unit
//   --only     only configs whose label contains this (e.g. `turret:`, `spine:mortar`, `bay:` for the
//              trailer modules, each alone in a trailer behind the stock hull)
//   --workers  processes (default: CPU count less one)
//   --out      also write every result as JSON
//   --variants a JSON file of configs to run instead of every weapon: `{label, slot, weapon, shell?,
//              patch?, free?}` each, where `patch` is `{weapons: {id: {field: value}}, tuning: {TABLE: {…}}}`
//              (deep-merged for the run, e.g. `{"weapons": {"coilgun": {"projectile": {"damage": 18}}}}`)
//   --free     the autopilot fires missile weapons at every target, not only big ones
//   --set      which battles: mixed (default), urban (every battle a city district: cover everywhere),
//              mines (minefields in half the chunks)
//   --threats  the battles' threats in turn, comma-separated (default 7,9,11)
//   --demolition  seeds of the demolition run per weapon (default 0): the weapon alone in a city with
//              no defenders, shooting buildings; reports salvage from terrain a minute

import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? dflt : args[i + 1];
};

async function loadLab() {
  const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  return { server, lab: await server.ssrLoadModule('/src/dev/weaponLab.ts') };
}

if (process.env.LAB_WORKER) {
  // A worker: run the jobs it's sent, answer each with its result.
  const { server, lab } = await loadLab();
  process.on('message', (job) => {
    if (job === 'done') {
      server.close().then(() => process.exit(0));
      return;
    }
    const result =
      job.kind === 'battle'
        ? lab.runBattle(job.config, job.scenario)
        : job.kind === 'demolition'
          ? lab.runDemolition(job.config, job.seed)
          : lab.runGallery(job.config, job.target, job.count, job.seed);
    process.send({ kind: job.kind, result });
  });
  process.send('ready');
} else {
  const battles = Number(opt('battles', 30));
  const gallerySeeds = Number(opt('gallery', 3));
  const demolitionSeeds = Number(opt('demolition', 0));
  const set = opt('set', 'mixed');
  const threats = opt('threats', '7,9,11').split(',').map(Number);
  const only = opt('only', '');
  const workers = Number(opt('workers', Math.max(1, availableParallelism() - 1)));
  const out = opt('out', null);

  const { server, lab } = await loadLab();
  const variants = opt('variants', null);
  const free = args.includes('--free');
  const configs = (variants ? JSON.parse(readFileSync(variants, 'utf8')) : lab.labConfigs())
    .filter((c) => c.label.includes(only))
    .map((c) => (free ? { ...c, free: true } : c));
  // A variant's price and tons are its weapon's (unless its patch changes the tons).
  const known = new Map(lab.labConfigs().map((c) => [c.weapon, c]));
  for (const c of configs) {
    c.price ??= known.get(c.weapon)?.price;
    c.mass ??= c.patch?.weapons?.[c.weapon]?.mass ?? known.get(c.weapon)?.mass;
  }
  const jobs = [];
  for (const config of configs) {
    for (let i = 0; i < battles; i++) jobs.push({ kind: 'battle', config, scenario: lab.labScenario(i, set, threats) });
    for (let k = 0; k < demolitionSeeds; k++) jobs.push({ kind: 'demolition', config, seed: 300 + k * 97 });
    if (config.weapon) for (const g of lab.GALLERY) for (let k = 0; k < gallerySeeds; k++) jobs.push({ kind: 'gallery', config, target: g.target, count: g.count, seed: 500 + k * 131 });
  }
  await server.close();

  const t0 = performance.now();
  const results = { battle: [], gallery: [], demolition: [] };
  let next = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: Math.min(workers, jobs.length) }, () =>
      new Promise((ok) => {
        const child = fork(import.meta.filename, args, { env: { ...process.env, LAB_WORKER: '1' } });
        const feed = () => (next < jobs.length ? child.send(jobs[next++]) : child.send('done'));
        child.on('message', (m) => {
          if (m !== 'ready') {
            results[m.kind].push(m.result);
            if (++done % 100 === 0) process.stderr.write(`${done}/${jobs.length}\n`);
          }
          feed();
        });
        child.on('exit', ok);
      }),
    ),
  );
  console.log(report(results, configs));
  console.log(`\n${jobs.length} jobs in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  if (out) writeFileSync(out, JSON.stringify(results));
}

function report({ battle, gallery, demolition }, configs) {
  const info = new Map(configs.map((c) => [c.label, c]));
  const pad = (v, n) => String(v).padEnd(n);
  const lpad = (v, n) => String(v).padStart(n);
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const lines = [];
  const labels = [...new Set([...battle.map((r) => r.label), ...gallery.map((r) => r.label), ...demolition.map((r) => r.label)])];
  const slots = [...new Set(labels.map((l) => l.split(':')[0]))];
  for (const slot of slots) {
    lines.push('', `== ${slot} ==  price/tons | battles: ext% way% hull-dmg kills | weapon: inf/light/heavy hp a battle, kills, shots, ammo left, load | salvage (from terrain), mines fried/blown`);
    for (const label of labels.filter((l) => l.startsWith(`${slot}:`))) {
      const rs = battle.filter((r) => r.label === label);
      if (rs.length === 0) continue;
      const ext = (100 * rs.filter((r) => r.outcome === 'extracted').length) / rs.length;
      const ammo = rs.filter((r) => r.ammoLeft !== null);
      const ic = rs.reduce((t, r) => ({ tries: t.tries + r.intercepts.tries, hits: t.hits + r.intercepts.hits }), { tries: 0, hits: 0 });
      lines.push(
        `${pad(label.split(':')[1], 26)}${pad(info.get(label)?.weapon ? `${info.get(label).price}/${info.get(label).mass}` : '', 8)}|${lpad(ext.toFixed(0), 4)}${lpad(Math.round(100 * mean(rs.map((r) => r.progress))), 5)}${lpad(Math.round(mean(rs.map((r) => r.hullDamage))), 7)}${lpad(mean(rs.map((r) => r.kills)).toFixed(1), 7)} |` +
          `${lpad(Math.round(mean(rs.map((r) => r.dealt.infantry))), 6)}${lpad(Math.round(mean(rs.map((r) => r.dealt.light))), 6)}${lpad(Math.round(mean(rs.map((r) => r.dealt.heavy))), 6)}` +
          `${lpad(mean(rs.map((r) => r.testKills)).toFixed(1), 6)}${lpad(Math.round(mean(rs.map((r) => r.shots))), 6)}` +
          `${lpad(ammo.length ? `${Math.round(100 * mean(ammo.map((r) => r.ammoLeft)))}%` : '-', 6)}${lpad(mean(rs.map((r) => r.load)).toFixed(2), 6)} |` +
          `${lpad(Math.round(mean(rs.map((r) => r.salvage))), 5)} (${Math.round(mean(rs.map((r) => r.tileSalvage)))})${lpad(mean(rs.map((r) => r.minesFried)).toFixed(1), 5)}/${mean(rs.map((r) => r.minesBlown)).toFixed(1)}` +
          (ic.tries ? `  PD ${ic.hits}/${ic.tries} (${(ic.hits / rs.length).toFixed(1)}/battle)` : '') +
          (rs.some((r) => r.empCaught) ? `  EMP caught ${mean(rs.map((r) => r.empCaught)).toFixed(1)}/battle` : '') +
          (rs.some((r) => r.drones.intercepts.tries || r.drones.dealt || r.drones.lost)
            ? `  drones: sentinel PD ${mean(rs.map((r) => r.drones.intercepts.hits)).toFixed(1)}/${mean(rs.map((r) => r.drones.intercepts.tries)).toFixed(1)} a battle, hunters ${Math.round(mean(rs.map((r) => r.drones.dealt)))} hp ${mean(rs.map((r) => r.drones.kills)).toFixed(1)} kills a battle, lost ${mean(rs.map((r) => r.drones.lost)).toFixed(2)} a battle`
            : '') +
          `  enemy missiles on the hull ${Math.round(mean(rs.map((r) => r.ecm.missileHull)))} hp` +
          (rs.some((r) => r.ecm.jammed) ? `  ECM scattered ${mean(rs.map((r) => r.ecm.jammed)).toFixed(1)}/battle` : '') +
          (rs.some((r) => r.bfr.shots)
            ? `  BFR: ${mean(rs.map((r) => r.bfr.shots)).toFixed(2)} fired, ${(rs.reduce((n, r) => n + r.bfr.kills, 0) / Math.max(1, rs.reduce((n, r) => n + r.bfr.shots, 0))).toFixed(1)} kills and ${Math.round(rs.reduce((n, r) => n + r.bfr.dealt, 0) / Math.max(1, rs.reduce((n, r) => n + r.bfr.shots, 0)))} hp a shot, own hull ${Math.round(mean(rs.map((r) => r.bfr.ownHull)))} trailer ${Math.round(mean(rs.map((r) => r.bfr.ownTrailer)))} hp a battle`
            : '') +
          `  targets ${Math.round(100 * mean(rs.map((r) => r.objective)))}%  speed ${mean(rs.map((r) => r.speed)).toFixed(1)}` +
          (rs.some((r) => r.powerOut > 0.01) ? `  no power ${Math.round(100 * mean(rs.map((r) => r.powerOut)))}%` : ''),
      );
      if (info.get(label)?.loadout) {
        const ids = [...new Set(rs.flatMap((r) => Object.keys(r.byWeapon)))];
        lines.push(`    hp a battle by weapon: ${ids.map((id) => `${id} ${Math.round(mean(rs.map((r) => r.byWeapon[id] ?? 0)))}`).join(', ')}`);
      }
    }
  }
  if (demolition.length) {
    lines.push('', '== demolition: salvage from terrain a minute, buildings razed a minute, shots (the empty slot is the hull crushing alone) ==');
    for (const label of labels) {
      const rs = demolition.filter((r) => r.label === label);
      if (rs.length === 0) continue;
      const perMin = (f) => mean(rs.map((r) => (60 * f(r)) / Math.max(1, r.seconds)));
      lines.push(`${pad(label, 30)}${lpad(perMin((r) => r.tileSalvage).toFixed(0), 6)}${lpad(perMin((r) => r.razed).toFixed(0), 6)}${lpad(Math.round(mean(rs.map((r) => r.shots))), 7)}`);
    }
  }
  if (gallery.length) {
    const targets = [...new Set(gallery.map((r) => r.target))];
    lines.push('', `== gallery: seconds to clear the group (or the share killed when not every run cleared it), damage a second ==`);
    lines.push(pad('', 26) + targets.map((t) => pad(t.slice(0, 12), 14)).join(''));
    for (const label of labels) {
      const rs = gallery.filter((r) => r.label === label);
      if (rs.length === 0) continue;
      const cells = targets.map((t) => {
        const g = rs.filter((r) => r.target === t);
        const cleared = g.filter((r) => r.clearedIn !== null);
        const killed = mean(g.map((r) => r.killed / Math.max(1, r.count)));
        const time = cleared.length === g.length ? `${mean(cleared.map((r) => r.clearedIn)).toFixed(0)}s` : `${Math.round(100 * killed)}%`;
        const dps = mean(g.map((r) => r.dealt / r.seconds)).toFixed(0);
        return pad(`${time} ${dps}/s`, 14);
      });
      lines.push(pad(label, 26) + cells.join(''));
    }
  }
  return lines.join('\n');
}
