// Standalone tests for the untrusted-.xlsx reader (src/lib/excel/safe-xlsx.ts):
// valid parse parity, forged <dimension>, decompression bombs (declared and lying
// sizes), row/column caps, prototype-polluting headers and the kill-on-timeout
// worker; plus the same zip-bomb guards for .docx contract templates
// (src/lib/zip-safety.ts). PoC files are tiny/in-memory and every heavy xlsx path runs
// in a memory-limited worker. Run with `npm run test:xlsx-safety` (tsx).
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import * as XLSX from "xlsx";
import PizZip from "pizzip";
import {
  MAX_XLSX_DECOMPRESSED_BYTES,
  readXlsxSheetsSafely,
  type SheetSpec,
} from "../src/lib/excel/safe-xlsx";
import { DOCX_ZIP_LIMITS, docxZipError, zipCentralDirectoryCheck } from "../src/lib/zip-safety";

let passed = 0;
async function test(name: string, fn: () => Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const SPECS: SheetSpec[] = [
  { name: "Satışlar", maxRows: 1000 },
  { name: "Taksitler", maxRows: 20_000 },
];

function workbook(sheets: Record<string, unknown[][]>): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const [name, aoa] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), name);
  return new Uint8Array(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}
const toAb = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

function rezip(bytes: Uint8Array, edit: (zip: PizZip) => void): Uint8Array {
  const zip = new PizZip(bytes);
  edit(zip);
  return zip.generate({ type: "uint8array", compression: "DEFLATE" });
}

const VALID = workbook({
  Satışlar: [
    ["Sıra No", "Proje Adı", "Daire No", "Sözleşme Tarihi", "Satış Fiyatı"],
    [1, "Deniz", "A1", new Date(Date.UTC(2026, 9, 1)), 95000],
    [2, "Deniz", "A2", new Date(Date.UTC(2026, 9, 2)), 105000],
  ],
  Taksitler: [
    ["Satış Sıra No", "Taksit No", "Vade Tarihi", "Tutar"],
    [1, 1, new Date(Date.UTC(2026, 11, 1)), 95000],
    [2, 1, new Date(Date.UTC(2026, 11, 2)), 105000],
  ],
});

async function main() {
  await test("geçerli dosya: eski sheet_to_json({defval:null}) ile aynı satırlar", async () => {
    const r = await readXlsxSheetsSafely(toAb(VALID), SPECS);
    assert.equal(r.ok, true, r.ok ? "" : r.error);
    if (!r.ok) return;
    const legacy = XLSX.read(VALID, { type: "array", cellDates: true });
    for (const name of ["Satışlar", "Taksitler"]) {
      const expected = XLSX.utils.sheet_to_json(legacy.Sheets[name], { defval: null });
      assert.deepEqual(JSON.parse(JSON.stringify(r.sheets[name])), JSON.parse(JSON.stringify(expected)));
    }
    assert.ok(r.sheets["Satışlar"]![0]["Sözleşme Tarihi"] instanceof Date);
  });

  await test("eksik sayfa null döner", async () => {
    const r = await readXlsxSheetsSafely(toAb(VALID), [{ name: "Yok", maxRows: 10 }]);
    assert.equal(r.ok && r.sheets["Yok"], null);
  });

  const FORGED = rezip(VALID, (zip) => {
    const f = "xl/worksheets/sheet1.xml";
    zip.file(f, zip.file(f)!.asText().replace(/<dimension ref="[^"]+"\/>/, '<dimension ref="A1:XFD1048576"/>'));
  });

  await test("N-2: sahte <dimension ref=A1:XFD1048576> hızlı ve doğru okunur", async () => {
    const t0 = Date.now();
    const r = await readXlsxSheetsSafely(toAb(FORGED), SPECS);
    const ms = Date.now() - t0;
    assert.equal(r.ok, true, r.ok ? "" : r.error);
    if (r.ok) assert.equal(r.sheets["Satışlar"]!.length, 2);
    assert.ok(ms < 5000, `${ms} ms`);
    console.log(`    (güvenli okuyucu: ${ms} ms, ${FORGED.length} bayt dosya)`);
  });

  await test("N-2 kanıtı: aynı dosya eski yöntemle (izole, 3 sn) bitmiyor", async () => {
    // Old code path: XLSX.read + sheet_to_json({defval:null}) on the forged range.
    const src = `const { parentPort, workerData } = require("node:worker_threads");
      const XLSX = require("node:module").createRequire(process.cwd() + "/package.json")("xlsx");
      const wb = XLSX.read(Buffer.from(workerData), { type: "buffer", cellDates: true });
      XLSX.utils.sheet_to_json(wb.Sheets["Satışlar"], { defval: null });
      parentPort.postMessage("done");`;
    const outcome = await new Promise<string>((resolve) => {
      const w = new Worker(src, { eval: true, workerData: FORGED, resourceLimits: { maxOldGenerationSizeMb: 256 } });
      const t = setTimeout(() => { void w.terminate(); resolve("timeout"); }, 3000);
      w.on("message", () => { clearTimeout(t); void w.terminate(); resolve("finished"); });
      w.on("error", (e) => { clearTimeout(t); resolve(`crashed (${(e as NodeJS.ErrnoException).code ?? e.name})`); });
    });
    assert.notEqual(outcome, "finished");
    console.log(`    (eski yöntem: ${outcome})`);
  });

  const BOMB = rezip(VALID, (zip) => {
    zip.file("xl/bomb.xml", "<a>" + "0".repeat(MAX_XLSX_DECOMPRESSED_BYTES + 1024) + "</a>");
  });

  await test("N-3: açılmış boyutu 50 MB'ı aşan dosya (beyan edilen boyutla) reddedilir", async () => {
    const r = await readXlsxSheetsSafely(toAb(BOMB), SPECS);
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /50 MB/);
    console.log(`    (sıkıştırılmış ${BOMB.length} bayt)`);
  });

  await test("N-3: merkez dizinde boyutu yalan söyleyen bomba da reddedilir", async () => {
    const lying = new Uint8Array(BOMB);
    const view = new DataView(lying.buffer);
    let patched = 0;
    for (let i = 0; i + 46 < lying.length; i++) {
      if (view.getUint32(i, true) !== 0x02014b50) continue;
      const nameLen = view.getUint16(i + 28, true);
      const name = Buffer.from(lying.subarray(i + 46, i + 46 + nameLen)).toString();
      if (name === "xl/bomb.xml") { view.setUint32(i + 24, 100, true); patched++; }
    }
    assert.equal(patched, 1);
    const r = await readXlsxSheetsSafely(toAb(lying), SPECS);
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /50 MB/);
  });

  await test("N-3: Satışlar 1000 satır sınırı", async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => [i + 1, "P", `D${i}`]);
    const r = await readXlsxSheetsSafely(toAb(workbook({ Satışlar: [["Sıra No", "Proje Adı", "Daire No"], ...rows] })), SPECS);
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /"Satışlar" sayfasında en fazla 1000 satır/);
  });

  await test("N-3: Taksitler 20.000 satır sınırı", async () => {
    const rows = Array.from({ length: 20_001 }, (_, i) => [1, i + 1, 100]);
    const r = await readXlsxSheetsSafely(
      toAb(workbook({ Satışlar: [["Sıra No"], [1]], Taksitler: [["Satış Sıra No", "Taksit No", "Tutar"], ...rows] })),
      SPECS
    );
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /"Taksitler" sayfasında en fazla 20000 satır/);
  });

  await test("çok geniş sayfa (201 sütun) reddedilir", async () => {
    const header = Array.from({ length: 201 }, (_, i) => `K${i}`);
    const r = await readXlsxSheetsSafely(toAb(workbook({ Satışlar: [header, header.map(() => 1)] })), SPECS);
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /çok fazla sütun/);
  });

  await test("O-6: __proto__/constructor/prototype başlıkları kirletmez", async () => {
    const file = workbook({ Satışlar: [["__proto__", "constructor", "prototype", "Sıra No"], ['{"polluted":true}', "x", "y", 1]] });
    const r = await readXlsxSheetsSafely(toAb(file), SPECS);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    const row = r.sheets["Satışlar"]![0];
    assert.deepEqual(Object.keys(row), ["Sıra No"]);
    assert.equal(Object.getPrototypeOf(row), Object.prototype);
    assert.equal((({}) as Record<string, unknown>).polluted, undefined);
    assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, "polluted"), false);
  });

  await test("zaman aşımında worker sonlandırılır, süreç yanıt vermeye devam eder", async () => {
    const r = await readXlsxSheetsSafely(toAb(VALID), SPECS, { timeoutMs: 1 });
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /zaman aşımı/);
    const again = await readXlsxSheetsSafely(toAb(VALID), SPECS);
    assert.equal(again.ok, true);
  });

  await test("zip olmayan / bozuk dosya reddedilir", async () => {
    const r1 = await readXlsxSheetsSafely(toAb(new TextEncoder().encode("Sıra No,Proje\n1,P")), SPECS);
    assert.equal(r1.ok, false);
    const r2 = await readXlsxSheetsSafely(toAb(VALID.slice(0, 200)), SPECS);
    assert.equal(r2.ok, false);
  });

  // --- Word (.docx) sözleşme şablonları: aynı zip korumaları (src/lib/zip-safety.ts) ---
  const docx = (files: Record<string, string>) => {
    const z = new PizZip();
    for (const [name, body] of Object.entries(files)) z.file(name, body);
    return z.generate({ type: "uint8array", compression: "DEFLATE" });
  };
  const DOCX_OK = docx({ "[Content_Types].xml": "<Types/>", "word/document.xml": "<w:document>{musteri_adi}</w:document>" });
  const DOCX_BOMB = docx({ "word/document.xml": "<w:document/>", "word/bomb.xml": "0".repeat(DOCX_ZIP_LIMITS.maxBytes + 1024) });

  await test("D-9: geçerli .docx şablonu geçer", async () => {
    assert.equal(docxZipError(DOCX_OK), null);
  });

  await test("D-9: açılmış boyutu 50 MB'ı aşan .docx reddedilir", async () => {
    assert.match(docxZipError(DOCX_BOMB) ?? "", /50 MB/);
    console.log(`    (sıkıştırılmış ${DOCX_BOMB.length} bayt)`);
  });

  await test("D-9: merkez dizinde boyutu yalan söyleyen .docx bombası da reddedilir (gerçek açma)", async () => {
    const lying = new Uint8Array(DOCX_BOMB);
    const view = new DataView(lying.buffer);
    for (let i = 0; i + 46 < lying.length; i++) {
      if (view.getUint32(i, true) !== 0x02014b50) continue;
      view.setUint32(i + 24, 10, true); // every entry claims 10 bytes
    }
    assert.equal(zipCentralDirectoryCheck(lying, DOCX_ZIP_LIMITS), null, "beyan edilen boyut geçer");
    assert.match(docxZipError(lying) ?? "", /50 MB/);
  });

  await test("D-9: çok fazla parça / zip olmayan dosya reddedilir", async () => {
    const many: Record<string, string> = {};
    for (let i = 0; i <= DOCX_ZIP_LIMITS.maxEntries; i++) many[`word/p${i}.xml`] = "x";
    assert.match(docxZipError(docx(many)) ?? "", /çok fazla parça/);
    assert.match(docxZipError(new TextEncoder().encode("not a zip at all, just text")) ?? "", /Geçerli bir Word/);
  });

  console.log(`\n${passed} test geçti.`);
}

void main();
