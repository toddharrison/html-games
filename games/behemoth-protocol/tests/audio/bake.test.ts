import { barEvents, hz, timeline, type MusicInput } from '@html-games/sound/music';
import { describe, expect, it } from 'vitest';
import { BAKE, BAKE_DEFAULT, BAKE_VOICES, bakeLine, bakePiece, bakeVoices, pieceNotes } from '../../src/audio/music/bake';
import { BAND, BUS } from '../../src/audio/music/orchestra';
import { LAST_STAND, SCORES } from '../../src/audio/music/scores';
import { selectOptions } from '../../src/dev/scenario';
import { paramDef, paramValue } from '../../src/params';

const bars = (n: number, heat: number, themes: string[] = [], ended: string[] = []): MusicInput[] => Array.from({ length: n }, (_, i) => ({ heat, themes, ended: i === 0 ? ended : [] }));

/** A run through every level, a siege tank come and gone, and the last stand: what a battle can play, bar by bar. */
const RUN: MusicInput[] = [...bars(16, 0), ...bars(16, 0.3), ...bars(16, 0.5), ...bars(16, 1), ...bars(16, 1, ['siegeTank']), ...bars(4, 0.5, [], ['siegeTank']), ...bars(8, 0.1), ...bars(32, 1, [LAST_STAND])];

describe('the bake (?bake=)', () => {
  it('may bake the struck voices, three takes of each note (one of the timpani), and bakes the col legno unless told', () => {
    expect(BAKE_VOICES).toEqual(['legno', 'timpani', 'snare', 'anvil']);
    for (const v of BAKE_VOICES) expect(BAKE[v].takes).toBe(v === 'timpani' ? 1 : 3);
    expect(BAKE_DEFAULT).toEqual(['legno']);
  });

  for (const { piece } of SCORES) for (const voice of BAKE_VOICES) {
    it(`${piece.id}: finds every ${voice} note the piece can play, at every level, in its themes and its stingers`, () => {
      const found = new Set(pieceNotes(piece, voice).map((n) => `${n.f} ${n.dyn} ${n.vel}`));
      const played = timeline(piece, RUN).notes;
      // Every stinger, the finale and the Monolith's fall among them, bar by bar.
      for (const [id, s] of Object.entries(piece.stingers)) {
        const length = Math.max(...s.parts.map((p) => p.bars.length));
        for (let bar = 0; bar < length; bar++) played.push(...barEvents(piece, { bar: 0, level: 0, layers: [], stingers: [{ id, bar }], leaving: [] }));
      }
      const struck = played.filter((n) => n.voice === voice);
      if (voice === 'legno') expect(struck.length).toBeGreaterThan(0);
      for (const n of struck) expect(found, `${n.track} ${n.pitch} ${n.dyn}`).toContain(`${hz(n.pitch)} ${n.dyn} ${n.vel}`);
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
    const all = bakePiece(SCORES[0]!.piece, BAKE_VOICES, { seed: 1 });
    expect(bakeLine(all.bakes).split('\n').map((l) => l.split(' ').slice(0, 3).join(' '))).toEqual(BAKE_VOICES.map((v) => `BAKE ${v.toUpperCase()} PENDING`));
  });

  it('?bake names the voices to bake: the col legno unless asked, none, a list, or all', () => {
    expect(bakeVoices(paramValue('bake', new URLSearchParams('')), false)).toEqual(['legno']);
    expect(bakeVoices(paramValue('bake', new URLSearchParams('bake=none')), false)).toEqual([]);
    expect(bakeVoices(paramValue('bake', new URLSearchParams('bake=')), false)).toEqual([]);
    expect(bakeVoices(paramValue('bake', new URLSearchParams('bake=legno')), false)).toEqual(['legno']);
    expect(bakeVoices(paramValue('bake', new URLSearchParams('bake=strings')), false)).toEqual([]);
    expect(bakeVoices(paramValue('bake', new URLSearchParams('bake=strings,legno')), false)).toEqual(['legno']);
    expect(bakeVoices(paramValue('bake', new URLSearchParams('bake=anvil,timpani')), false)).toEqual(['timpani', 'anvil']);
    expect(bakeVoices(paramValue('bake', new URLSearchParams('bake=all')), false)).toEqual(BAKE_VOICES);
    // On the slow-machine tier, every voice unless the URL says.
    expect(bakeVoices(paramValue('bake', new URLSearchParams('')), true)).toEqual(BAKE_VOICES);
    expect(bakeVoices(paramValue('bake', new URLSearchParams('bake=none')), true)).toEqual([]);
    expect(bakeVoices(paramValue('bake', new URLSearchParams('bake=legno')), true)).toEqual(['legno']);
    const def = paramDef('bake')!;
    expect(def.practice).toBe(false);
    expect(def.input.kind === 'selectFrom' && selectOptions(def.input).slice(1).map(([v]) => v)).toEqual(['none', ...BAKE_VOICES, 'all']);
  });
});
