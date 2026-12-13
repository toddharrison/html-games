// Two parts built side by side, checked against each other: what the notebook predicts of a device whose every page is
// inked (ui/papers/pages.ts `predictEnds`, from `known` alone) and what the effect engine lands (sim/hook/trial.ts,
// from the deal). A device is built by commands, its pages inked by the dev panel's ink cheat on a throwaway run
// (each as what it is dealt), mounted, and tried on rats: the principle the scale reads is the one predicted, and the
// steps it reads are the steps predicted for that dose, give or take the one step of spread (SPEC 10.9). The
// prediction is asked before each trial, of the device as its sources stand then (sim/hook/lines.ts `endsAt`), so a fed
// inlet counts by the volume the draw will give it: volumes 1, 2, and 3 are all met. Devices with a scale-read
// principle, so the scale gives the steps: the growth core fed and with a modifier, and a drive pairing whose dealt
// principle the scale reads. About a second here.

import { describe, expect, it } from 'vitest';
import type { ModifierId } from '../src/content/modifiers.ts';
import type { PrincipleId } from '../src/content/principles.ts';
import { PRINCIPLE_SIGNS as SIGNS } from '../src/content/signs.ts';
import { targetLoses } from '../src/sim/hook/effect.ts';
import { canUse, endsAt } from '../src/sim/hook/lines.ts';
import { endParts } from '../src/sim/hook/notebook.ts';
import { heldPieces, storeKinds } from '../src/sim/hook/pieces.ts';
import { arrange, type Want } from '../src/sim/hook/router.ts';
import { coreOf, modOf, pairingOf } from '../src/sim/laws.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { cheat } from '../src/tools/cheats.ts';
import { player, type Player } from '../src/tools/play.ts';
import { predictEnds } from '../src/ui/papers/pages.ts';

/** Modifiers whose landing is at the trial, on the subject alone: delay lands later, kin on others too. */
const AT_ONCE: readonly ModifierId[] = ['amplify', 'damp', 'fix', 'fade'];

/** The energies the held pieces of a kind take, in the order first met. */
function energies(s: GameState, kind: string) {
  const out: string[] = [];
  for (const p of heldPieces(s, kind)) for (const f of p.fittings) if (f.dir === 'in' && f.type !== 'charge' && !out.includes(f.type)) out.push(f.type);
  return out as Want['cores'][number]['feeds'];
}

/**
 * Build the first arrangement of `want(feed)` over the kind's energies, mount it, ink every page of it, and try it on
 * rats at each dose: the predicted and the landed, for each trial that fired and was read on the scale.
 */
function tried(p: Player, kind: string, want: (feed: Want['cores'][number]['feeds'][number]) => Want) {
  const s = p.s;
  const build = energies(s, kind).map((e) => arrange(heldPieces(s), want(e), s.hook.sources)).find((b) => b !== null);
  if (!build) return null;
  const d = p.make(build);
  p.mount();
  for (const key of s.known.devices.find((x) => x.n === d.n)!.parts) cheat(s, { k: 'ink', kind: key }, p.recorded.length);
  const out: { dose: number; will: number; principle: PrincipleId; sign: string | null; steps: number | null; volumes: number[] }[] = [];
  const rats = s.bodies.filter((b) => b.species === 'rat' && b.place === 'rack');
  for (const [i, dose] of ([1, 2, 3, 1, 2, 3, 3, 2] as const).entries()) {
    const rat = rats[i % rats.length]!;
    // Dry, the trial fills it first: what it will do then is not what its page says now.
    const fed = canUse(d.build, s.hook.pieces, s.hook.sources, dose);
    const [predicted] = predictEnds(s.known, d.ends, (n) => endsAt(d.build, s.hook.pieces, s.hook.sources, n));
    const t = p.trial(rat.id, dose);
    if (!t) break;
    if (!fed) continue;
    expect(predicted!.unknown).toEqual([]);
    const will = predicted!.will!;
    const line = s.known.lines.find((l) => l.trial === t.n)!.phrases;
    if (line.some((x) => x.key === 'hook.flaw.misfire.line')) continue;
    const mass = line.find((x) => x.key.startsWith('hook.obs.mass.'));
    const steps = line.find((x) => x.key === 'hook.obs.steps' || x.key === 'hook.obs.step');
    out.push({
      dose,
      will: will.steps[dose - 1]! - targetLoses(will.principle, rat),
      principle: will.principle,
      sign: mass ? mass.key.slice('hook.obs.mass.'.length) : null,
      steps: steps ? (steps.key === 'hook.obs.step' ? 1 : (steps.slots!.n as number)) : null,
      volumes: t.ends.flatMap((e) => endParts(e).feeds.flatMap((f) => f.volumes)),
    });
  }
  return out;
}

const SCALE: readonly PrincipleId[] = ['growth', 'shrink', 'lighten', 'weigh'];

describe('the notebook’s prediction against the engine', () => {
  it('a device whose every page is inked lands on a rat the principle and the steps predicted, give or take a step', () => {
    let read = 0;
    let pairings = 0;
    const volumes: number[] = [];
    for (let i = 1; i <= 8; i++) {
      const s = newGame({ seed: `predict-${i}`, applicant: '' });
      const growth = s.laws.cores.find((c) => c.principle === 'growth')!.look;
      const mod = storeKinds(s).find((k) => AT_ONCE.includes(modOf(s.laws, k)?.modifier as ModifierId));
      const other = storeKinds(s).find((k) => k !== growth && coreOf(s.laws, k) && SCALE.includes(pairingOf(s.laws, 'drive', growth, k)!));
      const devices: [string, (e: Want['cores'][number]['feeds'][number]) => Want][] = [[growth, (e) => ({ cores: [{ kind: growth, feeds: [e] }], mods: mod ? [mod] : [] })]];
      if (other) devices.push([growth, (e) => ({ cores: [{ kind: growth, feeds: [e] }, { kind: other, feeds: [] }], how: 'drive' })]);
      for (const [kind, want] of devices) {
        const p = player(newGame({ seed: `predict-${i}`, applicant: '' }));
        const out = tried(p, kind, want);
        if (!out) continue;
        if (want('galvanic').how) pairings++;
        for (const x of out) {
          // Nothing seen (the spread took the one step there was): nothing to compare.
          if (x.sign === null) continue;
          read++;
          volumes.push(...x.volumes);
          expect(x.sign, `seed predict-${i}`).toBe(SIGNS[x.principle].sign);
          expect(x.steps, `seed predict-${i}`).not.toBeNull();
          expect(Math.abs(x.steps! - Math.min(6, Math.max(0, x.will))), `seed predict-${i}, dose ${x.dose}: predicted ${x.will}, read ${x.steps}`).toBeLessThanOrEqual(1);
        }
      }
    }
    expect(read).toBeGreaterThan(40);
    expect(pairings).toBeGreaterThan(0);
    for (const v of [1, 2, 3]) expect(volumes.filter((x) => x === v).length, `trials read at volume ${v}`).toBeGreaterThan(3);
  }, 20_000);
});
