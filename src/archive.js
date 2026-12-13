import { inflateSync } from 'fflate';

const MiB = 1024 * 1024;
export const LIMITS = Object.freeze({
  bytes: 32 * MiB, entries: 4096, part: 12 * MiB, xml: 48 * MiB, depth: 128
});

export class InspectionError extends Error {}
export function requireThat(condition, error = 'invalid') {
  if (!condition) throw new InspectionError(error);
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) {
    value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  return value;
});
function crc32(data) {
  let crc = -1;
  for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ -1) >>> 0;
}

// Only inspect XML in memory. Never unpack a path or inflate embedded objects.
export function openPackage(bytes) {
  requireThat(bytes instanceof Uint8Array);
  requireThat(bytes.length <= LIMITS.bytes, 'limit');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = at => view.getUint16(at, true);
  const u32 = at => view.getUint32(at, true);
  const nameDecoder = new TextDecoder('utf-8', { fatal: true });
  const nameAt = (start, length) => nameDecoder.decode(bytes.subarray(start, start + length));

  requireThat(bytes.length >= 4, 'unsupported');
  if (u32(0) === 0xe011cfd0) throw new InspectionError('legacy');
  requireThat(u32(0) === 0x04034b50, 'unsupported');

  let end = bytes.length - 22;
  const lower = Math.max(0, end - 65535);
  while (end >= lower && !(u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length)) end--;
  requireThat(end >= lower);
  requireThat(u16(end + 4) === 0 && u16(end + 6) === 0 && u16(end + 8) === u16(end + 10));
  const entries = u16(end + 10);
  requireThat(entries <= LIMITS.entries, 'limit');
  const directory = u32(end + 16);
  requireThat(directory + u32(end + 12) === end);
  let cursor = directory;
  let total = 0;
  const ranges = [];
  const parts = new Map();

  for (let i = 0; i < entries; i++) {
    requireThat(cursor + 46 <= end && u32(cursor) === 0x02014b50);
    const flags = u16(cursor + 8);
    const method = u16(cursor + 10);
    const crc = u32(cursor + 16);
    const compressed = u32(cursor + 20);
    const size = u32(cursor + 24);
    const length = u16(cursor + 28);
    const local = u32(cursor + 42);
    requireThat(!(flags & 0x41), 'legacy');
    requireThat(method === 0 || method === 8, 'unsupported');
    requireThat(u16(cursor + 34) === 0 && length > 0 && length <= 1024);
    const raw = nameAt(cursor + 46, length);
    cursor += 46 + length + u16(cursor + 30) + u16(cursor + 32);
    requireThat(cursor <= end && local + 30 <= directory && u32(local) === 0x04034b50);
    requireThat(u16(local + 6) === flags && u16(local + 8) === method);
    requireThat(u16(local + 26) === length && nameAt(local + 30, length) === raw);
    if (!(flags & 8)) {
      requireThat(u32(local + 14) === crc && u32(local + 18) === compressed && u32(local + 22) === size);
    }
    const start = local + 30 + length + u16(local + 28);
    requireThat(start + compressed <= directory);
    ranges.push([local, start + compressed]);

    const path = raw.toLowerCase();
    requireThat(!/[\0\\]|^\/|\/\/|(?:^|\/)\.{1,2}(?:\/|$)/.test(path));
    if (path.endsWith('/')) continue;
    requireThat(!parts.has(path));
    if (/\.(xml|rels)$/.test(path)) {
      total += size;
      requireThat(size <= LIMITS.part && total <= LIMITS.xml, 'limit');
    }
    parts.set(path, { start, compressed, size, method, crc });
  }
  requireThat(cursor === end);
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++) requireThat(ranges[i][0] >= ranges[i - 1][1]);

  function xml(path) {
    const item = parts.get(path);
    requireThat(item && /\.(xml|rels)$/.test(path));
    const { start, compressed, size, method, crc } = item;
    const raw = bytes.subarray(start, start + compressed);
    // One sentinel byte makes a truncated, overlong expansion detectable.
    const data = method === 0 ? raw : inflateSync(raw, { out: new Uint8Array(size + 1) });
    requireThat(data.length === size && crc32(data) === crc);
    const encoding = data[0] === 0xff && data[1] === 0xfe ? 'utf-16le'
      : data[0] === 0xfe && data[1] === 0xff ? 'utf-16be' : 'utf-8';
    return new TextDecoder(encoding, { fatal: true }).decode(data);
  }
  return { paths: new Set(parts.keys()), xml };
}
