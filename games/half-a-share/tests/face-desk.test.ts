// The face desk's content (src/ui/desk.ts, on `@html-games/faces/desk`): every kind, part, mark, ramp, and measure the
// game's faces have is a control on the desk; the three and a hundred seeds' people go to the page's address and come
// back the same; a person taken from the row leaves the row as it is and is marked, as the three are; the three and a
// made person are drawn in every state, painted, lit by every light, and as relief.
// Nothing here names a part, ramp, or measure: what the content has is read from it.

import { FaceDesk, fromAddress, PAINT, RELIEF, toAddress } from '@html-games/faces/desk';
import { describe, expect, it } from 'vitest';
import { FACES, KINDS, personFrom, THREE } from '../src/content/faces/index.ts';
import { FACE_ART } from '../src/render/faces.ts';
import { FACE_DESK } from '../src/ui/desk.ts';

const ids = (choices: { id: string }[]) => choices.map((c) => c.id);
const json = (v: unknown) => JSON.stringify(v);

describe('the face desk', () => {
  it('has a control for every kind, part, mark, ramp, and measure the faces have', () => {
    const desk = new FaceDesk(FACE_DESK);
    const c = desk.controls();
    const rows = Object.fromEntries([...c.parts.map((p) => [p.kind, ids(p.choices)]), [c.marks.kind, ids(c.marks.choices)]]);
    expect(Object.fromEntries(KINDS.map((k) => [k.kind, k.parts]))).toEqual(rows);
    expect(Object.fromEntries(c.colours.map((x) => [x.colour, ids(x.choices)]))).toEqual(Object.fromEntries(Object.entries(FACES.ramps).map(([colour, ramps]) => [colour, Object.keys(ramps)])));
    const builds = FACES.kinds[0]!;
    for (const [id, build] of Object.entries(FACES.parts[builds]!)) {
      desk.choose(builds, id);
      expect(desk.controls().measures.map((m) => [m.name, m.range]), id).toEqual(Object.entries(build.measures ?? {}).map(([name, m]) => [name, m.range]));
    }
  });

  it('the three and a hundred seeds\' people go to the address and back the same', () => {
    const people = [...Object.values(THREE), ...Array.from({ length: 100 }, (_, k) => personFrom(String(k + 1)))];
    for (const r of people) expect(json(fromAddress(toAddress(r))), toAddress(r)).toBe(json(r));
    const desk = new FaceDesk(FACE_DESK);
    for (const id of Object.keys(THREE)) {
      desk.person(id);
      const address = desk.address();
      desk.fromSeed('7');
      desk.goTo(address);
      expect(desk.recipe).toEqual(THREE[id as keyof typeof THREE]);
      expect(desk.who()).toBe(FACE_DESK.people.find((p) => p.id === id)!.label);
    }
  });

  it('a person taken from the row is shown and marked, the row and the seed left as they were; the three are marked', () => {
    const desk = new FaceDesk(FACE_DESK);
    desk.fromSeed('20');
    const seeds = desk.dozen().map((p) => p.seed);
    expect(seeds[0]).toBe('20');
    desk.fromRow(seeds[4]!);
    expect(desk.recipe).toEqual(personFrom(seeds[4]!));
    expect([desk.seed, desk.dozen().map((p) => p.seed), desk.shown().seed]).toEqual(['20', seeds, seeds[4]]);
    for (const id of Object.keys(THREE)) {
      desk.person(id);
      expect(desk.shown()).toEqual({ person: id, seed: null });
    }
    const [colour, ramps] = Object.entries(FACES.ramps)[0]!;
    desk.colour(colour, Object.keys(ramps).find((r) => r !== desk.recipe.colours[colour])!);
    expect(desk.shown().person).toBeNull();
    expect(desk.dozen().map((p) => p.seed)).toEqual(seeds);
  });

  it(
    'draws the three and a made person in every state, painted, lit by every light, and as relief',
    () => {
      const desk = new FaceDesk(FACE_DESK);
      const three = Object.values(THREE).map(json);
      let seed = 1;
      while (three.includes(json(personFrom(String(seed))))) seed++;
      const subjects: (() => void)[] = [...Object.keys(THREE).map((id) => () => desk.person(id)), () => desk.fromSeed(String(seed))];
      const views = [PAINT, RELIEF, ...FACE_DESK.lights.map((l) => l.id)];
      const start = { ...desk.state };
      const size = FACE_ART.w * FACE_ART.h * 4;
      for (const choose of subjects) {
        choose();
        for (const axis of FACE_DESK.states) {
          for (const option of axis.options) {
            desk.state = { ...start, [axis.id]: option.id };
            for (const still of [true, false]) {
              desk.still = still;
              for (const view of views) {
                desk.view = view;
                for (const t of [0, 2500, 7000]) {
                  const rgba = desk.picture(t);
                  expect(rgba.length).toBe(size);
                  // Something of the face shows: its alpha is the painted face's.
                  expect(rgba.some((v, i) => i % 4 === 3 && v > 0), `${view} ${axis.id} ${option.id}`).toBe(true);
                }
              }
            }
          }
        }
      }
      // A light from either side lights the face differently; held still, the same every frame.
      desk.person(Object.keys(THREE)[0]!);
      desk.state = start;
      desk.view = FACE_DESK.lights[0]!.id;
      desk.around = -90;
      const left = desk.picture(0);
      desk.around = 90;
      expect(desk.picture(0)).not.toEqual(left);
      desk.still = true;
      for (const [axis, option] of [['doing', 'struck'], ['body', 'standing']] as const) {
        desk.state = { ...start, [axis]: option };
        expect(desk.picture(5000)).toEqual(desk.picture(0));
      }
      // Struck, held still: the flinch, not the face at rest.
      desk.view = PAINT;
      const rest = desk.picture(0);
      desk.state = { ...start, doing: 'struck' };
      expect(desk.picture(0)).not.toEqual(rest);
    },
    30000,
  );
});
