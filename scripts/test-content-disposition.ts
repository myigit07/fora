// Standalone tests for the shared Content-Disposition helper
// (src/lib/http/content-disposition.ts) used by every download route.
// Run with `npm run test:content-disposition` (tsx).
import assert from "node:assert/strict";
import { asciiFallbackFilename, contentDisposition } from "../src/lib/http/content-disposition";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// Bir yanıta başlık olarak yazılabiliyor mu? (Node/undici ByteString kontrolü —
// eski hata tam burada "Cannot convert argument to a ByteString" ile patlıyordu.)
function asResponseHeader(value: string): string | null {
  return new Response(null, { headers: { "Content-Disposition": value } }).headers.get(
    "content-disposition"
  );
}

// filename*=UTF-8''… kısmını çözer.
function decodedExtName(header: string): string | null {
  const m = header.match(/filename\*=UTF-8''([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

test("eski davranış: ham Türkçe ad başlığa yazılamıyordu (testin anlamlılığı)", () => {
  assert.throws(() => asResponseHeader(`attachment; filename="daire-listesi-Yiğit Suites.pdf"`));
});

test("ASCII adlar birebir aynı kalır (davranış değişmez)", () => {
  for (const name of [
    "satislar.xlsx",
    "acente-listesi.pdf",
    "musteri-fisi-2026-0001.pdf",
    "daire-listesi-Deniz Manzara Residence.pdf",
    "acente-fisi-YLMZ-Emlak.pdf",
  ]) {
    assert.equal(contentDisposition(name), `attachment; filename="${name}"`);
  }
});

const CASES: [string, string][] = [
  ["Yiğit Suites", "Yigit Suites"],
  ["Şeker İnşaat", "Seker Insaat"],
  ["Çağlar Ömür", "Caglar Omur"],
  ["IĞDIR ŞÜKRÜ ÖZÇELİK", "IGDIR SUKRU OZCELIK"],
  ["Kızılırmak Konutları", "Kizilirmak Konutlari"],
];

for (const [name, ascii] of CASES) {
  test(`Türkçe ad "${name}": hata yok, geçerli başlık, gerçek ad korunur`, () => {
    const file = `daire-listesi-${name}.pdf`;
    const header = contentDisposition(file);
    assert.ok([...header].every((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) <= 0x7e), header);
    assert.equal(asResponseHeader(header), header);
    assert.ok(header.startsWith(`attachment; filename="daire-listesi-${ascii}.pdf"; filename*=UTF-8''`), header);
    assert.equal(decodedExtName(header), file);
  });
}

test("tırnak / ters bölü / noktalı virgül başlığı bozamaz", () => {
  const file = 'daire-listesi-A "B" \\ C; D.pdf';
  const header = contentDisposition(file);
  assert.equal(asciiFallbackFilename(file), "daire-listesi-A -B- - C; D.pdf");
  assert.equal(asResponseHeader(header), header);
  assert.equal(decodedExtName(header), file);
  // filename* değeri ; ' ( ) * içermez (RFC 5987 attr-char)
  assert.doesNotMatch(header.split("filename*=UTF-8''")[1], /[;'()* "]/);
});

test("aksanlı Latin + ASCII dışı simgeler sadeleşir", () => {
  assert.equal(asciiFallbackFilename("Café Résidence €.pdf"), "Cafe Residence -.pdf");
  assert.equal(asResponseHeader(contentDisposition("Café Résidence €.pdf")) !== null, true);
});

test("inline seçeneği", () => {
  assert.equal(contentDisposition("a.pdf", "inline"), `inline; filename="a.pdf"`);
});

console.log(`\n${passed} test geçti.`);
