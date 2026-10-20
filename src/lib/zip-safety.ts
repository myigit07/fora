import { inflateRawSync } from "node:zlib";

// Zip-bomb guards for untrusted OOXML (.xlsx imports, .docx contract templates).
// 1) zipCentralDirectoryCheck: cheap walk of the central directory (no inflation) —
//    signature, entry count, ZIP64 refusal and the DECLARED uncompressed total.
// 2) zipInflatedSizeCheck: declared sizes can lie, so actually inflate every entry
//    with an output cap; stops as soon as the running total passes the limit, so
//    the work is bounded by `maxBytes` no matter what the archive claims.
// The .xlsx importer does (2) inside its killable worker (src/lib/excel/safe-xlsx.ts);
// .docx templates are ≤ 10 MB and run (2) in-process.

const ZIP_LOCAL = 0x04034b50;
const ZIP_CENTRAL = 0x02014b50;
const ZIP_EOCD = 0x06054b50;

export type ZipLimits = { maxBytes: number; maxEntries: number };
export type ZipProblem = "invalid" | "too_big" | "too_many_entries";

type Entry = { method: number; csize: number; usize: number; localHeader: number };

function readCentralDirectory(buf: Uint8Array, limits: ZipLimits): Entry[] | ZipProblem {
  if (buf.length < 22) return "invalid";
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (view.getUint32(0, true) !== ZIP_LOCAL) return "invalid";
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === ZIP_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) return "invalid";
  const entries = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (entries === 0xffff || cdOffset === 0xffffffff) return "invalid"; // ZIP64: never legit here
  if (entries > limits.maxEntries) return "too_many_entries";
  if (cdOffset + cdSize > buf.length) return "invalid";
  const out: Entry[] = [];
  let p = cdOffset;
  let declared = 0;
  for (let n = 0; n < entries; n++) {
    if (p + 46 > buf.length || view.getUint32(p, true) !== ZIP_CENTRAL) return "invalid";
    const usize = view.getUint32(p + 24, true);
    declared += usize;
    if (declared > limits.maxBytes) return "too_big";
    out.push({
      method: view.getUint16(p + 10, true),
      csize: view.getUint32(p + 20, true),
      usize,
      localHeader: view.getUint32(p + 42, true),
    });
    p += 46 + view.getUint16(p + 28, true) + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  return out;
}

/** Central-directory-only check (no inflation). null = OK. */
export function zipCentralDirectoryCheck(buf: Uint8Array, limits: ZipLimits): ZipProblem | null {
  const r = readCentralDirectory(buf, limits);
  return typeof r === "string" ? r : null;
}

/** Central directory + real inflated size of every entry, capped at maxBytes. null = OK. */
export function zipInflatedSizeCheck(buf: Uint8Array, limits: ZipLimits): ZipProblem | null {
  const entries = readCentralDirectory(buf, limits);
  if (typeof entries === "string") return entries;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let total = 0;
  for (const e of entries) {
    const lho = e.localHeader;
    if (lho + 30 > buf.length || view.getUint32(lho, true) !== ZIP_LOCAL) return "invalid";
    const start = lho + 30 + view.getUint16(lho + 26, true) + view.getUint16(lho + 28, true);
    if (start + e.csize > buf.length) return "invalid";
    const chunk = buf.subarray(start, start + e.csize);
    const remaining = limits.maxBytes - total;
    if (e.method === 0) total += chunk.length;
    else if (e.method === 8) {
      try {
        total += inflateRawSync(chunk, { maxOutputLength: Math.max(1, remaining) }).length;
      } catch (err) {
        return (err as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" ? "too_big" : "invalid";
      }
    } else return "invalid";
    if (total > limits.maxBytes) return "too_big";
  }
  return null;
}

// Word (.docx) contract templates: ≤ 10 MB on upload (MAX_DOCX_SIZE_BYTES), a real
// template inflates to a few MB at most.
export const DOCX_ZIP_LIMITS: ZipLimits = { maxBytes: 50 * 1024 * 1024, maxEntries: 1000 };

/** Turkish user-facing reason a .docx must not be opened, or null when it is safe. */
export function docxZipError(buf: Uint8Array): string | null {
  const problem = zipInflatedSizeCheck(buf, DOCX_ZIP_LIMITS);
  if (problem === "too_big") return "Şablonun açılmış içeriği izin verilen boyutu aşıyor (en fazla 50 MB).";
  if (problem === "too_many_entries") return "Şablon dosyası çok fazla parça içeriyor (en fazla 1000).";
  if (problem === "invalid") return "Geçerli bir Word (.docx) şablonu yükleyin.";
  return null;
}
