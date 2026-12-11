// The page's entry. In the dev server: `?scene=<name>&seed=<seed>` goes to a scene; `?seed=<seed>` alone starts a
// run on that seed with no form; `?view=<cx>,<cy>,<ppc>` sets the starting view; `?still=1` holds animations.
// Otherwise the grant application, with a fresh reference number, and then the run.

import './ui/page.css';
import { say } from './content/text/index.ts';
import { startRun } from './platform/app.ts';
import { startScene } from './platform/dev.ts';
import { VERSION } from './platform/version.ts';
import type { View } from './render/camera.ts';
import { showForm } from './ui/form.ts';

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
      startRun(root, { setup: { seed: seed!, applicant: '' }, view: view ?? 'fit' });
    }
    if (q.get('still') === '1') window.rmv?.still(true);
    return;
  }
  showForm(root, { seed: freshSeed(), version: VERSION, onProceed: (setup) => startRun(root, { setup }) });
}

void main();
