import { Worker } from "node:worker_threads";

// Untrusted .xlsx parsing for the server-side importers. SheetJS parsing is
// synchronous and CPU/memory bound, so it runs in a worker_threads worker that is
// TERMINATED on a wall-clock timeout or when it exceeds its heap limit — a hostile
// file (forged <dimension>, decompression bomb, ReDoS) can only burn the worker,
// never block or crash the shared server process. Any prototype pollution inside
// the parser also stays in the worker's isolated heap.

export const MAX_XLSX_DECOMPRESSED_BYTES = 50 * 1024 * 1024;
export const MAX_XLSX_ZIP_ENTRIES = 2000;
export const MAX_XLSX_COLUMNS = 200;
export const XLSX_WORKER_TIMEOUT_MS = 10_000;
const XLSX_WORKER_HEAP_MB = 256;

export type SheetSpec = { name: string; maxRows: number };
export type SheetRows = Record<string, unknown>[];
export type SafeReadResult =
  | { ok: true; sheets: Record<string, SheetRows | null> }
  | { ok: false; error: string };

const ZIP_LOCAL = 0x04034b50;
const ZIP_CENTRAL = 0x02014b50;
const ZIP_EOCD = 0x06054b50;

export const XLSX_INVALID_ERROR = "Dosya okunamadı. Lütfen geçerli bir .xlsx dosyası yükleyin.";
const TOO_BIG_ERROR = "Dosyanın açılmış içeriği izin verilen boyutu aşıyor (en fazla 50 MB).";

/**
 * Cheap pre-check on the zip central directory (no inflation): .xlsx signature,
 * entry count and the DECLARED uncompressed total. Declared sizes can lie — the
 * worker re-measures by actually inflating with an output cap.
 */
export function precheckXlsxZip(buf: Uint8Array): string | null {
  if (buf.length < 22) return XLSX_INVALID_ERROR;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (view.getUint32(0, true) !== ZIP_LOCAL) {
    return "Geçersiz dosya formatı. Lütfen geçerli bir .xlsx dosyası yükleyin.";
  }
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === ZIP_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) return XLSX_INVALID_ERROR;
  const entries = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (entries === 0xffff || cdOffset === 0xffffffff) return XLSX_INVALID_ERROR; // ZIP64: never a legit import
  if (entries > MAX_XLSX_ZIP_ENTRIES) return XLSX_INVALID_ERROR;
  if (cdOffset + cdSize > buf.length) return XLSX_INVALID_ERROR;
  let p = cdOffset;
  let declared = 0;
  for (let n = 0; n < entries; n++) {
    if (p + 46 > buf.length || view.getUint32(p, true) !== ZIP_CENTRAL) return XLSX_INVALID_ERROR;
    declared += view.getUint32(p + 24, true);
    if (declared > MAX_XLSX_DECOMPRESSED_BYTES) return TOO_BIG_ERROR;
    p += 46 + view.getUint16(p + 28, true) + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  return null;
}

// Worker source (plain CommonJS, run with eval so no bundler path is involved;
// `xlsx` resolves from the app's node_modules via the process cwd).
const WORKER_SOURCE = String.raw`
const { parentPort, workerData } = require("node:worker_threads");
const zlib = require("node:zlib");
const appRequire = require("node:module").createRequire(process.cwd() + "/package.json");
const { buf, specs, maxBytes, maxCols } = workerData;
const fail = (code) => parentPort.postMessage({ ok: false, code });
const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
function main() {
try {
  const data = Buffer.from(buf);
  // 1) Real decompressed size: inflate every entry with an output cap (central directory walk).
  let eocd = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 22 - 0xffff); i--) {
    if (data.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) { fail("invalid"); return; }
  const entries = data.readUInt16LE(eocd + 10);
  let p = data.readUInt32LE(eocd + 16);
  let total = 0;
  for (let n = 0; n < entries; n++) {
    if (data.readUInt32LE(p) !== 0x02014b50) { fail("invalid"); return; }
    const method = data.readUInt16LE(p + 10);
    const csize = data.readUInt32LE(p + 20);
    const lho = data.readUInt32LE(p + 42);
    if (data.readUInt32LE(lho) !== 0x04034b50) { fail("invalid"); return; }
    const start = lho + 30 + data.readUInt16LE(lho + 26) + data.readUInt16LE(lho + 28);
    const chunk = data.subarray(start, start + csize);
    const remaining = maxBytes - total;
    if (method === 0) total += chunk.length;
    else if (method === 8) {
      try { total += zlib.inflateRawSync(chunk, { maxOutputLength: Math.max(1, remaining) }).length; }
      catch (e) { fail(e && e.code === "ERR_BUFFER_TOO_LARGE" ? "too_big" : "invalid"); return; }
    } else { fail("invalid"); return; }
    if (total > maxBytes) { fail("too_big"); return; }
    p += 46 + data.readUInt16LE(p + 28) + data.readUInt16LE(p + 30) + data.readUInt16LE(p + 32);
  }
  // 2) Parse only the requested sheets; sheetRows bounds work on a forged <dimension>.
  const XLSX = appRequire("xlsx");
  const maxRows = Math.max(...specs.map((s) => s.maxRows));
  const wb = XLSX.read(data, { type: "buffer", cellDates: true, sheets: specs.map((s) => s.name), sheetRows: maxRows + 2 });
  const out = {};
  for (const spec of specs) {
    const ws = wb.Sheets[spec.name];
    if (!ws) { out[spec.name] = null; continue; }
    // 3) Never trust the declared range: rebuild !ref from the cells that exist.
    let maxR = -1, maxC = -1;
    for (const key of Object.keys(ws)) {
      if (key[0] === "!") continue;
      const a = XLSX.utils.decode_cell(key);
      if (a.r > maxR) maxR = a.r;
      if (a.c > maxC) maxC = a.c;
    }
    if (maxR < 0) { out[spec.name] = []; continue; }
    if (maxC + 1 > maxCols) { parentPort.postMessage({ ok: false, code: "too_many_cols", sheet: spec.name }); return; }
    if (maxR > spec.maxRows) { parentPort.postMessage({ ok: false, code: "too_many_rows", sheet: spec.name, max: spec.maxRows }); return; }
    ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
    const grid = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: false, raw: true });
    const header = (grid[0] || []).map((h) => (h == null ? "" : String(h).trim()));
    const rows = [];
    for (let r = 1; r < grid.length; r++) {
      // 4) Null-prototype rows; prototype-polluting header names are dropped.
      const row = Object.create(null);
      let filled = false;
      header.forEach((h, c) => {
        if (!h || BAD_KEYS.has(h)) return;
        const v = grid[r][c] === undefined ? null : grid[r][c];
        row[h] = v;
        if (v !== null && v !== "") filled = true;
      });
      if (filled) rows.push(row);
    }
    if (rows.length > spec.maxRows) { parentPort.postMessage({ ok: false, code: "too_many_rows", sheet: spec.name, max: spec.maxRows }); return; }
    out[spec.name] = rows;
  }
  parentPort.postMessage({ ok: true, sheets: out });
} catch (e) {
  fail("invalid");
}
}
main();
`;

/**
 * Parses the given sheets of an untrusted .xlsx in an isolated worker. Rows come
 * back as plain objects keyed by the header row (empty rows skipped, cells null
 * when empty) — the same shape sheet_to_json({ defval: null }) produced before.
 */
export function readXlsxSheetsSafely(
  bytes: ArrayBuffer,
  specs: SheetSpec[],
  options: { timeoutMs?: number } = {}
): Promise<SafeReadResult> {
  const buf = new Uint8Array(bytes);
  const pre = precheckXlsxZip(buf);
  if (pre) return Promise.resolve({ ok: false, error: pre });

  return new Promise((resolve) => {
    let settled = false;
    const finish = (r: SafeReadResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      resolve(r);
    };
    const worker = new Worker(WORKER_SOURCE, {
      eval: true,
      workerData: { buf, specs, maxBytes: MAX_XLSX_DECOMPRESSED_BYTES, maxCols: MAX_XLSX_COLUMNS },
      resourceLimits: { maxOldGenerationSizeMb: XLSX_WORKER_HEAP_MB, maxYoungGenerationSizeMb: 32 },
    });
    const timer = setTimeout(
      () => finish({ ok: false, error: "Dosya işlenirken zaman aşımına uğradı. Dosyanın içeriğini kontrol edin." }),
      options.timeoutMs ?? XLSX_WORKER_TIMEOUT_MS
    );
    worker.on("message", (m: { ok: boolean; sheets?: Record<string, SheetRows | null>; code?: string; sheet?: string; max?: number }) => {
      if (m.ok) return finish({ ok: true, sheets: m.sheets ?? {} });
      if (m.code === "too_big") return finish({ ok: false, error: TOO_BIG_ERROR });
      if (m.code === "too_many_rows") {
        return finish({ ok: false, error: `"${m.sheet}" sayfasında en fazla ${m.max} satır içe aktarılabilir.` });
      }
      if (m.code === "too_many_cols") {
        return finish({ ok: false, error: `"${m.sheet}" sayfasında çok fazla sütun var (en fazla ${MAX_XLSX_COLUMNS}).` });
      }
      finish({ ok: false, error: XLSX_INVALID_ERROR });
    });
    // Heap limit exceeded (ERR_WORKER_OUT_OF_MEMORY) or any crash inside the worker.
    worker.on("error", () => finish({ ok: false, error: "Dosya işlenemedi: içerik çok büyük veya bozuk." }));
    worker.on("exit", () => finish({ ok: false, error: XLSX_INVALID_ERROR }));
  });
}
