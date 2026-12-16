import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { crc32, unzip, zip } from '../src/zip.ts';

const text = (s: string) => new TextEncoder().encode(s);

describe('zip', () => {
  it('works out the checksum every zip tool does', () => {
    expect(crc32(text('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('reads back what it writes, names in any script and files of any size', async () => {
    const big = new Uint8Array(200_000).map((_, i) => (i * 31) & 0xff);
    const entries = [
      { name: 'session.json', data: text('{"version":1}') },
      { name: 'recordings/Tiefe Töne.wav', data: big },
      { name: 'empty.txt', data: new Uint8Array() },
    ];
    const archive = zip(entries);
    expect(await unzip(archive)).toEqual(entries);
    // The same files are the same archive.
    expect(zip(entries)).toEqual(archive);
  });

  it('reads an entry another tool deflated, and passes over folders', async () => {
    // One deflated entry and a folder, laid out by hand as a zip tool would.
    const data = text('a recording, a recording, a recording, a recording');
    const packed = new Uint8Array(deflateRawSync(data));
    const stored = zip([
      { name: 'recordings/', data: new Uint8Array() },
      { name: 'recordings/bed.txt', data: packed },
    ]);
    const view = new DataView(stored.buffer);
    // The second entry's local header and central record: method 8, and its unpacked size.
    const local = 30 + 'recordings/'.length;
    view.setUint16(local + 8, 8, true);
    view.setUint32(local + 22, data.length, true);
    const central = local + 30 + 'recordings/bed.txt'.length + packed.length + 46 + 'recordings/'.length;
    view.setUint16(central + 10, 8, true);
    view.setUint32(central + 24, data.length, true);
    expect(await unzip(stored)).toEqual([{ name: 'recordings/bed.txt', data }]);
  });

  it('says so for what is not a zip', async () => {
    await expect(unzip(text('{"version":1}'))).rejects.toThrow('not a zip archive');
  });
});
