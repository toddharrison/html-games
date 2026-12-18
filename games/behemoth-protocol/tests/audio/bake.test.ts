import { barEvents, hz, timeline, type MusicInput } from '@html-games/sound/music';
import { describe, expect, it } from 'vitest';
import { BAKE, BAKE_VOICES, bakeLine, bakePiece, pieceNotes } from '../../src/audio/music/bake';
import { BAND, BUS } from '../../src/audio/music/orchestra';
import { LAST_STAND, SCORES } from '../../src/audio/music/scores';
import { bakeFromUrl } from '../../src/config';
import { paramDef } from '../../src/params';

const bars = (n: number, heat: number, themes: string[] = [], ended: string[] = []): MusicInput[] => Array.from({ length: n }, (_, i) => ({ heat, themes, ended: i === 0 ? ended : [] }));

/** A run through every level, a siege tank come and gone, and the last stand: what a battle can play, bar by bar. */
const RUN: MusicInput[] = [...bars(16, 0), ...bars(16, 0.3), ...bars(16, 0.5), ...bars(16, 1), ...bars(16, 1, ['siegeTank']), ...bars(4, 0.5, [], ['siegeTank']), ...bars(8, 0.1), ...bars(32, 1, [LAST_STAND])];

describe('the bake (?bake=legno)', () => {
  it('may bake the col legno alone, three takes of each note', () => {
    expect(BAKE_VOICES).toEqual(['legno']);
    expect(BAKE.legno.takes).toBe(3);
  });

  for (const { piece } of SCORES) {
    it(`${piece.id}: finds every col legno note the piece can play, at every level, in its themes and its stingers`, () => {
      const found = new Set(pieceNotes(piece, 'legno').map((n) => `${n.f} ${n.dyn} ${n.vel}`));
      const played = timeline(piece, RUN).notes;
      // Every stinger, the finale and the Monolith's fall among them, bar by bar.
      for (const [id, s] of Object.entries(piece.stingers)) {
        const length = Math.max(...s.parts.map((p) => p.bars.length));
        for (let bar = 0; bar < length; bar++) played.push(...barEvents(piece, { bar: 0, level: 0, layers: [], stingers: [{ id, bar }], leaving: [] }));
      }
      const legno = played.filter((n) => n.voice === 'legno');
      expect(legno.length).toBeGreaterThan(0);
      for (const n of legno) expect(found, `${n.track} ${n.pitch} ${n.dyn}`).toContain(`${hz(n.pitch)} ${n.dyn} ${n.vel}`);
    });
  }

  it('plays the band as it is but for the baked voice, its settings followed as they change', () => {
    const { band, bakes } = bakePiece(SCORES[0]!.piece, ['legno'], { seed: 1 });
    expect(bakes.map(([v]) => v)).toEqual(['legno']);
    expect(band.instruments.legno).not.toBe(BAND.instruments.legno);
    for (const v of Object.keys(BAND.instruments) as (keyof typeof BAND.instruments)[]) if (v !== 'legno') expect(band.instruments[v]).toBe(BAND.instruments[v]);
    const was = BUS.level;
    BUS.level = 0.2;
    expect(band.level).toBe(0.2);
    BUS.level = was;
    expect(band.seats).toBe(BAND.seats);
  });

  it("says on the overlay what it is doing: pending, with the notes made so far", () => {
    const { bakes } = bakePiece(SCORES[0]!.piece, ['legno'], { seed: 1 });
    expect(bakeLine(bakes)).toMatch(/^BAKE LEGNO PENDING 0\/\d+$/);
  });

  it('?bake names the voices to bake, none unless asked', () => {
    expect(bakeFromUrl(new URLSearchParams(''))).toEqual([]);
    expect(bakeFromUrl(new URLSearchParams('bake=legno'))).toEqual(['legno']);
    expect(bakeFromUrl(new URLSearchParams('bake=strings'))).toEqual([]);
    expect(bakeFromUrl(new URLSearchParams('bake=strings,legno'))).toEqual(['legno']);
    const def = paramDef('bake')!;
    expect(def.practice).toBe(false);
    expect(def.input.kind === 'select' && def.input.options()).toEqual([['legno', 'col legno']]);
  });
});
