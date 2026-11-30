import zlib from 'node:zlib';

export class ImportError extends Error {
  constructor(code, message) { super(message || code); this.name = 'ImportError'; this.code = code; }
}

const u16 = (b, o) => b.readUInt16LE(o);
const u32 = (b, o) => b.readUInt32LE(o);

// Entry names are only Map keys; nothing here ever touches the filesystem.
// `usage`, when given, receives the entries counted and bytes inflated, so nested zips can share one budget.
export function readZip(buffer, { maxEntries = 2000, maxEntryBytes = 20 * 2 ** 20, maxTotalBytes = 200 * 2 ** 20 } = {}, usage = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22 || u32(buffer, 0) !== 0x04034b50) throw new ImportError('not-a-zip', 'Not a zip file.');
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 0xffff); i--) {
    if (u32(buffer, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ImportError('zip-corrupt', 'Zip end-of-directory record not found (truncated file?).');
  const count = u16(buffer, eocd + 10);
  const dirSize = u32(buffer, eocd + 12);
  let pos = u32(buffer, eocd + 16);
  if (count === 0xffff || dirSize === 0xffffffff || pos === 0xffffffff) throw new ImportError('zip-unsupported', 'ZIP64 is not supported.');
  if (count > maxEntries) throw new ImportError('zip-too-large', `Zip has more than ${maxEntries} entries.`);

  const out = new Map();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (pos + 46 > buffer.length || u32(buffer, pos) !== 0x02014b50) throw new ImportError('zip-corrupt', 'Bad central directory entry.');
    const flags = u16(buffer, pos + 8), method = u16(buffer, pos + 10);
    const csize = u32(buffer, pos + 20), usize = u32(buffer, pos + 24);
    const nameLen = u16(buffer, pos + 28), extraLen = u16(buffer, pos + 30), commentLen = u16(buffer, pos + 32);
    const local = u32(buffer, pos + 42);
    if (pos + 46 + nameLen > buffer.length) throw new ImportError('zip-corrupt', 'Bad central directory entry.');
    const name = buffer.toString('utf8', pos + 46, pos + 46 + nameLen);
    pos += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    if (flags & 0x41) throw new ImportError('zip-encrypted', 'Encrypted zip entries are not supported.');
    if (csize === 0xffffffff || usize === 0xffffffff || (method !== 0 && method !== 8)) throw new ImportError('zip-unsupported', 'Unsupported zip entry (ZIP64 or compression method).');
    if (usize > maxEntryBytes) throw new ImportError('zip-too-large', `Zip entry exceeds ${maxEntryBytes} bytes.`);
    if (out.has(name)) throw new ImportError('zip-corrupt', 'Duplicate zip entry name.');
    if (local + 30 > buffer.length || u32(buffer, local) !== 0x04034b50) throw new ImportError('zip-corrupt', 'Bad local header.');
    const start = local + 30 + u16(buffer, local + 26) + u16(buffer, local + 28);
    if (start + csize > buffer.length) throw new ImportError('zip-corrupt', 'Entry data runs past end of file.');
    const raw = buffer.subarray(start, start + csize);
    let data;
    if (method === 0) data = raw;
    else {
      try { data = zlib.inflateRawSync(raw, { maxOutputLength: maxEntryBytes }); }
      catch (e) {
        if (e && e.code === 'ERR_BUFFER_TOO_LARGE') throw new ImportError('zip-too-large', `Zip entry exceeds ${maxEntryBytes} bytes.`);
        throw new ImportError('zip-corrupt', 'Corrupt compressed data.');
      }
    }
    if (data.length !== usize) throw new ImportError('zip-corrupt', 'Entry size does not match its header.');
    total += data.length;
    if (total > maxTotalBytes) throw new ImportError('zip-too-large', `Zip contents exceed ${maxTotalBytes} bytes.`);
    out.set(name, Buffer.from(data));
  }
  Object.assign(usage, { entries: count, bytes: total });
  return out;
}
