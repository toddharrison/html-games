import { openPictureDesk } from '@html-games/light/desk';
import { BIOME_IDS, BIOMES, type BiomeId } from './content/biomes';
import { renderScale, RESOLUTION } from './config';
import { pictureDesk, type DeskLampKind } from './render/lit/desk';
import { LOOKS } from './render/looks';

// The picture desk's page (pictures.html, a dev page outside the build; FEATURES §1 "The picture
// desk"): the lit pictures on the light package's desk. Above it, the biome and look the terrain's
// frames and the ground are in, and which lamp is dragged; a change reloads the page with them, and
// the family, picture, and view open, in its address. `lightDesk` on `window` is the desk.

const q = new URLSearchParams(location.search);
const biome = (BIOME_IDS as readonly string[]).includes(q.get('biome') ?? '') ? (q.get('biome') as BiomeId) : 'temperate';
const look = LOOKS[biome].find((l) => l.id === q.get('look')) ?? LOOKS[biome][0]!;
const lamp: DeskLampKind = q.get('lamp') === 'headlight' ? 'headlight' : 'spotlight';
// A game pixel as the battle shows it on this screen, in whole CSS pixels.
const scale = Math.max(1, Math.round(renderScale(RESOLUTION).scale / devicePixelRatio));

const select = (label: string, options: readonly (readonly [string, string])[], value: string, onchange: (v: string) => void) => {
  const s = Object.assign(document.createElement('select'), { onchange: () => onchange(s.value) });
  s.append(...options.map(([v, text]) => Object.assign(document.createElement('option'), { value: v, textContent: text })));
  s.value = value;
  const l = document.createElement('label');
  l.append(label, s);
  return l;
};
const go = (p: Record<string, string>) => {
  const s = desk.state;
  location.search = new URLSearchParams({ biome, look: look.id, lamp, family: s.family, picture: s.picture, view: s.view, ...p }).toString();
};
const bar = Object.assign(document.createElement('div'), { className: 'ld ld-bar' });
bar.append(
  select('biome', BIOME_IDS.map((b) => [b, BIOMES[b].name] as const), biome, (b) => go({ biome: b, look: LOOKS[b as BiomeId][0]!.id })),
  select('look', LOOKS[biome].map((l) => [l.id, l.name] as const), look.id, (l) => go({ look: l })),
  select('lamp', [['spotlight', "the hull's spotlight"], ['headlight', 'a headlight']], lamp, (l) => go({ lamp: l })),
);
document.body.append(bar);

const content = pictureDesk(biome, look, lamp, scale);
const desk = openPictureDesk(document.body, content);
// The family open before the reload; in another biome or look, the part of the same family by its title (a terrain family's name there may differ).
const wanted = q.get('family') ?? '';
const titleOf = (name: string) => name.split(': ')[0];
const family = content.families.find((f) => f.name === wanted) ?? content.families.find((f) => titleOf(f.name) === titleOf(wanted));
const view = q.get('view');
desk.set({
  ...(family ? { family: family.name } : {}),
  ...(q.get('picture') ? { picture: q.get('picture')! } : {}),
  ...(view === 'family' || view === 'picture' ? { view } : {}),
});
Object.assign(window, { lightDesk: desk });
