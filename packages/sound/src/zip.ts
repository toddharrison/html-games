// A zip archive, written and read: several files as one, for what has to travel together (a desk's
// session with its sound files). Written stored, with no compression: sound files are packed already,
// and it needs no library. Read stored or deflated, so an archive that was unpacked and packed again by
// someone's own tool still opens.
//
// No Node API. Reading a deflated entry uses `DecompressionStream`, which browsers and Node both have.

export interface ZipEntry {
  /** Its path in the archive, with `/` between folders. */
  name: string;
  data: Uint8Array;
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
/** Names are UTF-8. */
const UTF8 = 0x0800;
/** 1 January 2000, as a zip's date: an archive of the same files is the same bytes. */
const DATE = (20 << 9) | (1 << 5) | 1;

/** The entries as one archive. */
export function zip(entries: readonly ZipEntry[]): Uint8Array {
  const names = entries.map((e) => new TextEncoder().encode(e.name));
  const size = entries.reduce((sum, e, i) => sum + 30 + 46 + 2 * names[i]!.length + e.data.length, 22);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let at = 0;
  const u16 = (v: number) => (view.setUint16(at, v, true), (at += 2));
  const u32 = (v: number) => (view.setUint32(at, v, true), (at += 4));
  const bytes = (b: Uint8Array) => (out.set(b, at), (at += b.length));
  /** What a local header and its central record share, after their versions. */
  const common = (e: ZipEntry, name: Uint8Array, crc: number) => {
    u16(UTF8);
    u16(0);
    u16(0);
    u16(DATE);
    u32(crc);
    u32(e.data.length);
    u32(e.data.length);
    u16(name.length);
    u16(0);
  };
  const crcs = entries.map((e) => crc32(e.data));
  const offsets = entries.map((e, i) => {
    const offset = at;
    u32(LOCAL);
    u16(20);
    common(e, names[i]!, crcs[i]!);
    bytes(names[i]!);
    bytes(e.data);
    return offset;
  });
  const directory = at;
  entries.forEach((e, i) => {
    u32(CENTRAL);
    u16(20);
    u16(20);
    common(e, names[i]!, crcs[i]!);
    u16(0);
    u16(0);
    u16(0);
    u32(0);
    u32(offsets[i]!);
    bytes(names[i]!);
  });
  const end = at;
  u32(END);
  u16(0);
  u16(0);
  u16(entries.length);
  u16(entries.length);
  u32(end - directory);
  u32(directory);
  u16(0);
  return out;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** An archive's files (its folders left out). Throws, saying why, for what isn't a zip this reads. */
export async function unzip(archive: Uint8Array): Promise<ZipEntry[]> {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  let end = archive.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END) end--;
  if (end < 0) throw new Error('not a zip archive');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== CENTRAL) throw new Error('a zip archive with a damaged directory');
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(archive.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (name.endsWith('/')) continue;
    const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = archive.subarray(from, from + packed);
    if (method === 0) out.push({ name, data: data.slice() });
    else if (method === 8) out.push({ name, data: await inflate(data) });
    else throw new Error(`${name}: packed in a way this can't read (method ${method})`);
  }
  return out;
}
