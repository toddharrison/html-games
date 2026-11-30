// The ship builder's page (SPEC 8.12, 17.6): `builder.html`, served by the dev server only. It talks to the
// dev server's ship endpoint (vite.config.ts) to list, load, and save `src/content/ships/<id>.ts`; the
// screen is ui/builder/, the model and checks are in sim/.

import type { DeckPlanData } from '../content/ships/format.ts';
import { openBuilder } from '../ui/builder/builder.ts';
import '../ui/builder/builder.css';

async function json<T>(r: Response): Promise<T> {
  const body = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? r.statusText);
  return body;
}

const io = {
  list: async () => json<string[]>(await fetch('/__ships')),
  load: async (id: string) => json<{ name: string; data: DeckPlanData }>(await fetch(`/__ships/${id}`)),
  save: async (id: string, source: string) => {
    await json<{ ok: true }>(await fetch(`/__ships/${id}`, { method: 'POST', body: JSON.stringify({ source }) }));
  },
};

const first = new URLSearchParams(window.location.search).get('ship') ?? 'dray';
void openBuilder(document.getElementById('builder')!, io, first);
