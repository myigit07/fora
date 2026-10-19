// Standalone tests for the PDF/image DoS limits: header-only image dimensions
// (src/lib/image-size.ts), logo re-encode (src/lib/logo-reencode.ts), the stored-
// logo fallback (src/lib/pdf/company-logo.ts), the render semaphore
// (src/lib/pdf/render-slot.ts) and the report work budget — including the
// measured render time at the budget. PoCs are tiny; the one real png-js decode
// runs in a separate short-lived process at a modest size.
// Run with `npm run test:pdf-limits` (tsx).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { deflateSync } from "node:zlib";
import sharp from "sharp";
import { renderToBuffer } from "@react-pdf/renderer";
import {
  CHART_IMAGE_LIMITS,
  imageSizeError,
  LOGO_RENDER_LIMITS,
  LOGO_UPLOAD_LIMITS,
  readImageSize,
} from "../src/lib/image-size";
import { LOGO_MAX_SIDE, reencodeLogo } from "../src/lib/logo-reencode";
import { loadCompanyLogo } from "../src/lib/pdf/company-logo";
import {
  acquirePdfRenderSlot,
  MAX_CONCURRENT_PDF_RENDERS,
  PDF_RENDER_FAILED_MESSAGE,
  withPdfRenderSlot,
} from "../src/lib/pdf/render-slot";
import { ensurePdfFontsReady } from "../src/lib/pdf/fonts";
import { ReportPdfDocument } from "../src/lib/pdf/report-pdf-document";
import { REPORT_PDF_LIMITS, type ReportPdfModel } from "../src/lib/pdf/report-pdf-model";

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** A tiny, structurally valid PNG that DECLARES width × height (RGBA, 8-bit). */
export function forgedPng(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.alloc(16))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function main() {
  const realPng = await sharp({ create: { width: 3000, height: 2000, channels: 4, background: "#3366cc" } }).png().toBuffer();
  const realJpg = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#cc6633" } }).jpeg().toBuffer();

  await test("başlıktan boyut: PNG ve JPEG (çözmeden)", () => {
    assert.deepEqual(readImageSize(realPng), { format: "png", width: 3000, height: 2000 });
    assert.deepEqual(readImageSize(realJpg), { format: "jpeg", width: 1200, height: 800 });
    assert.equal(readImageSize(Buffer.from("not an image")), null);
  });

  const bomb = forgedPng(50_000, 50_000);
  await test(`sahte PNG (${bomb.length} bayt, 50000×50000 beyan) her sınırda reddedilir`, () => {
    assert.deepEqual(readImageSize(bomb), { format: "png", width: 50_000, height: 50_000 });
    for (const limits of [LOGO_UPLOAD_LIMITS, LOGO_RENDER_LIMITS, CHART_IMAGE_LIMITS]) {
      assert.match(imageSizeError(bomb, limits)!, /çok büyük \(50000×50000/);
    }
    assert.equal(imageSizeError(realPng, LOGO_UPLOAD_LIMITS), null);
  });

  await test("N-4 kanıtı: eski yol (png-js) küçük dosyadan genişlik×yükseklik×4 bayt ayırıyor", () => {
    // Separate short-lived process, modest 8000×8000 (≈256 MB) so the host is safe.
    const b64 = forgedPng(8000, 8000).toString("base64");
    const out = execFileSync(process.execPath, ["-e", `
      const PNG = require(process.cwd() + "/node_modules/png-js/lib/png-js.cjs");
      const before = process.memoryUsage().arrayBuffers;
      const png = new PNG(Buffer.from("${b64}", "base64"));
      png.decodePixels((pixels) => {
        const grown = process.memoryUsage().arrayBuffers - before;
        console.log(Math.round(Math.max(grown, pixels.length) / 1048576));
      });
    `], { encoding: "utf8", timeout: 60_000 }).trim();
    const mb = Number(out);
    assert.ok(mb >= 200, `${mb} MB`);
    console.log(`    (${Math.round(forgedPng(8000, 8000).length)} baytlık dosya → ${mb} MB ayrıldı; 50000×50000 ≈ ${Math.round(50000 * 50000 * 4 / 1073741824)} GB olurdu)`);
  });

  await test(`logo yeniden kodlama: ≤ ${LOGO_MAX_SIDE} px, aynı biçim, metadata yok`, async () => {
    const png = await reencodeLogo(realPng, "image/png");
    assert.ok(png.ok);
    if (png.ok) {
      const m = await sharp(png.data).metadata();
      assert.equal(m.format, "png");
      assert.equal(Math.max(m.width!, m.height!), LOGO_MAX_SIDE);
    }
    const jpg = await reencodeLogo(realJpg, "image/jpeg");
    assert.ok(jpg.ok);
    if (jpg.ok) assert.equal((await sharp(jpg.data).metadata()).format, "jpeg");
  });

  await test("logo yeniden kodlama: sahte PNG sharp piksel sınırında reddedilir (çözülmeden)", async () => {
    const before = process.memoryUsage().rss;
    const r = await reencodeLogo(bomb, "image/png");
    assert.equal(r.ok, false);
    assert.ok(process.memoryUsage().rss - before < 100 * 1048576);
  });

  await test("kayıtlı sahte logo PDF'te varsayılan logoya düşer", async () => {
    const forged = await loadCompanyLogo(`data:image/png;base64,${bomb.toString("base64")}`);
    assert.ok(forged && !forged.data.equals(bomb));
    const ok = await loadCompanyLogo(`data:image/png;base64,${realPng.toString("base64")}`);
    assert.ok(ok && ok.data.equals(realPng));
  });

  await test(`semafor: en fazla ${MAX_CONCURRENT_PDF_RENDERS} eşzamanlı render, bekleyen sıra alır, süre dolunca null`, async () => {
    const a = await acquirePdfRenderSlot();
    const b = await acquirePdfRenderSlot();
    assert.ok(a && b);
    assert.equal(await acquirePdfRenderSlot(50), null, "dolu → meşgul");
    const waiter = acquirePdfRenderSlot(2000);
    a!();
    const c = await waiter;
    assert.ok(c, "boşalan slot bekleyene geçer");
    b!(); c!();
    const d = await acquirePdfRenderSlot(10);
    assert.ok(d); d!();
  });

  await test("render hatası boş 500 değil, temiz Türkçe mesaj döner", async () => {
    const res = await withPdfRenderSlot(async () => {
      throw new Error("unsupported number: -1e22 (müşteri adı gibi belge metni)");
    });
    assert.ok(res instanceof Response);
    assert.equal(res.status, 500);
    assert.equal(await res.text(), PDF_RENDER_FAILED_MESSAGE);
    // the slot is released after a failure
    const slot = await acquirePdfRenderSlot(10);
    assert.ok(slot); slot!();
  });

  await test("bütçe sınırındaki rapor PDF'inin render süresi (event-loop bloğu) sınırlı", async () => {
    await ensurePdfFontsReady();
    const cols = Math.floor(REPORT_PDF_LIMITS.maxTotalCells / REPORT_PDF_LIMITS.maxTotalRows);
    const model: ReportPdfModel = {
      title: "Bütçe testi",
      sections: [{
        heading: "Bölüm",
        table: {
          columns: Array.from({ length: cols }, (_, c) => ({ header: `Sütun ${c + 1}` })),
          rows: Array.from({ length: REPORT_PDF_LIMITS.maxTotalRows }, (_, r) => Array.from({ length: cols }, (_, c) => (c % 2 ? r * c : `Hücre ${r}-${c}`))),
        },
      }],
    };
    let maxBlock = 0;
    let last = Date.now();
    const iv = setInterval(() => { const now = Date.now(); maxBlock = Math.max(maxBlock, now - last - 20); last = now; }, 20);
    const t0 = Date.now();
    const pdf = await renderToBuffer(ReportPdfDocument({ model, company: { name: "Test", logo: null } }));
    clearInterval(iv);
    const ms = Date.now() - t0;
    console.log(`    (${REPORT_PDF_LIMITS.maxTotalRows} satır × ${cols} sütun: ${ms} ms, en uzun blok ${maxBlock} ms, ${Math.round(pdf.length / 1024)} KB)`);
    assert.ok(pdf.length > 1000);
    assert.ok(ms < 6000, `${ms} ms`);
  });

  console.log(`\n${passed} test geçti.`);
}

void main();
