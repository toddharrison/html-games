import { describe, expect, it } from 'vitest';
import { openEnvelope, sealEnvelope } from '../src/index.ts';

interface Fields {
  state: { tick: number; cells: number[] };
  record: { at: number }[];
}

const FIELDS: Fields = { state: { tick: 12, cells: [1, 0, 3] }, record: [{ at: 4 }] };

describe('the save envelope', () => {
  it('round-trips the header and the fields', () => {
    const text = sealEnvelope({ game: 'tester', schema: 3, version: 'v1.2.0 abc1234' }, FIELDS);
    expect(JSON.parse(text)).toEqual({ game: 'tester', schema: 3, version: 'v1.2.0 abc1234', ...FIELDS });
    expect(openEnvelope<Fields>(text, 'tester', 3)).toEqual({ ok: true, version: 'v1.2.0 abc1234', fields: FIELDS });
  });

  it("reads Deadhead's own save as it is written today", () => {
    // Deadhead's `encodeSave` writes this shape (game, schema, version, then its fields), so it could move here
    // without its stored runs changing.
    const text = '{"game":"deadhead","schema":7,"version":"v0.9.0","state":{"tick":1},"recorded":[]}';
    expect(openEnvelope(text, 'deadhead', 7)).toEqual({ ok: true, version: 'v0.9.0', fields: { state: { tick: 1 }, recorded: [] } });
  });

  it('refuses another schema, older or newer, naming the version that wrote it', () => {
    const text = sealEnvelope({ game: 'tester', schema: 3, version: 'v1.2.0' }, FIELDS);
    expect(openEnvelope(text, 'tester', 4)).toEqual({ ok: false, why: 'older', version: 'v1.2.0' });
    expect(openEnvelope(text, 'tester', 2)).toEqual({ ok: false, why: 'newer', version: 'v1.2.0' });
  });

  it("refuses another game's save, naming the game", () => {
    const text = sealEnvelope({ game: 'other', schema: 3, version: 'v1' }, FIELDS);
    expect(openEnvelope(text, 'tester', 3)).toEqual({ ok: false, why: 'otherGame', game: 'other' });
  });

  it("refuses text that isn't a save", () => {
    const notSaves = [
      '',
      'not json',
      '{"game":"tester","schema":3',
      'null',
      '42',
      '"tester"',
      '[{"game":"tester","schema":3,"version":"v1"}]',
      '{"schema":3,"version":"v1"}',
      '{"game":"tester","version":"v1"}',
      '{"game":"tester","schema":"3","version":"v1"}',
      '{"game":"tester","schema":3.5,"version":"v1"}',
      '{"game":"tester","schema":3}',
    ];
    for (const t of notSaves) expect(openEnvelope(t, 'tester', 3), t).toEqual({ ok: false, why: 'notSave' });
  });

  it('leaves the fields to the game to check: a header alone opens, with none', () => {
    expect(openEnvelope('{"game":"tester","schema":3,"version":"v1"}', 'tester', 3)).toEqual({ ok: true, version: 'v1', fields: {} });
  });
});
