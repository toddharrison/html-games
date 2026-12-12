// The page's entry. In the dev server: `?scene=<name>&seed=<seed>` goes to a scene (never saved); `?seed=<seed>`
// alone starts a fresh run on that seed with no form, saved into the one slot as a run from the form is (it never
// loads from it); `?view=<cx>,<cy>,<ppc>` sets the starting view; `?still=1` holds animations. Otherwise the run in
// the slot, paused where it was saved, with its pencilled guesses and the camera (SPEC 4.7); with none, the grant
// application with a fresh reference number, and then the run, opening on the whole island and moving in on the
// scientist (SPEC 19.2). A saved run refused is said on the form's blotter.

import './ui/page.css';
import { say } from './content/text/index.ts';
import { pageStore, startRun } from './platform/app.ts';
import { startScene } from './platform/dev.ts';
import { loadRun, readFile } from './platform/saves.ts';
import { VERSION } from './platform/version.ts';
import type { View } from './render/camera.ts';
import type { Loaded } from './sim/save.ts';
import { showForm } from './ui/form.ts';
import { setGuesses } from './ui/papers/pages.ts';

const root = document.getElementById('app')!;
const notice = root.querySelector<HTMLElement>('.notice')!;
notice.textContent = say('core.noticeShort');
notice.title = say('core.notice');

/** A fresh reference number: six digits. The page's own randomness, outside the sim. */
function freshSeed(): string {
  return String(100000 + Math.floor(Math.random() * 900000));
}

/** `cx,cy,ppc` as a view, or null. */
function parseView(text: string | null): View | null {
  const n = (text ?? '').split(',').map(Number);
  return n.length === 3 && n.every(Number.isFinite) ? { cx: n[0]!, cy: n[1]!, ppc: n[2]! } : null;
}

/** Take up a saved run (from the slot or a file): paused, its guesses pencilled back, the camera as it was left. */
function resume(run: Extract<Loaded, { ok: true }>): void {
  setGuesses(run.state.setup.seed, run.guesses);
  startRun(root, { setup: run.state.setup, state: run.state, record: run.record, view: pageStore.get<View | 'fit'>('view', 'fit'), paused: true, saves: true });
}

async function main(): Promise<void> {
  const q = new URLSearchParams(location.search);
  const scene = q.get('scene');
  const seed = q.get('seed');
  const view = parseView(q.get('view'));
  if (import.meta.env.DEV && (scene || seed)) {
    if (scene) {
      await startScene(root, scene, seed ?? undefined);
      if (view) window.rmv?.view(view);
    } else {
      startRun(root, { setup: { seed: seed!, applicant: '' }, view: view ?? 'fit', saves: true });
    }
    if (q.get('still') === '1') window.rmv?.still(true);
    return;
  }
  const saved = await loadRun();
  if (saved?.ok) return resume(saved);
  showForm(root, {
    seed: freshSeed(),
    version: VERSION,
    still: q.get('still') === '1',
    note: saved ? say(saved.key, saved.slots) : null,
    onProceed: (setup) => startRun(root, { setup, saves: true, opening: true }),
    async onFile(file) {
      const run = await readFile(file);
      if (!run.ok) return say(run.key, run.slots);
      resume(run);
      return null;
    },
  });
}

void main();
