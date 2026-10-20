// Standalone unit tests for client-facing error text (src/lib/action-error.ts):
// a UserError keeps its exact message; anything else becomes a generic Turkish
// message with a reference code, and the server log carries the same code with
// errorSummary only (never the raw message). Run with `npm run test:action-error`.
import assert from "node:assert/strict";
import { actionErrorMessage } from "../src/lib/action-error";
import { UserError } from "../src/lib/user-error";
import { TcmbUnavailableError } from "../src/lib/tcmb";
import { ActiveSaleConflictError } from "../src/lib/contract/apartment-availability";
import { NO_PERMISSION_ERROR } from "../src/lib/permissions";
import { deriveManualRate } from "../src/lib/money";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function captureConsoleError(fn: () => string): { result: string; logged: unknown[][] } {
  const logged: unknown[][] = [];
  const orig = console.error;
  console.error = (...args: unknown[]) => void logged.push(args);
  try {
    return { result: fn(), logged };
  } finally {
    console.error = orig;
  }
}

test("UserError ve alt sınıfları mesajı aynen döndürür, log yazmaz", () => {
  const { result, logged } = captureConsoleError(() => actionErrorMessage(new UserError(NO_PERMISSION_ERROR), "t"));
  assert.equal(result, "Bu işlem için yetkiniz yok.");
  assert.equal(logged.length, 0);
  assert.equal(actionErrorMessage(new TcmbUnavailableError(), "t"), "Merkez Bankası kuru alınamadı. Lütfen manuel kur girin.");
  assert.equal(actionErrorMessage(new ActiveSaleConflictError("Daire D-1 için aktif satış var."), "t"), "Daire D-1 için aktif satış var.");
});

test("lib doğrulama hataları (money) UserError olarak geçer", () => {
  let caught: unknown;
  try {
    deriveManualRate(-1, 1000);
  } catch (e) {
    caught = e;
  }
  assert.ok(caught instanceof UserError);
  assert.equal(actionErrorMessage(caught, "t"), "EUR karşılığı pozitif olmalıdır.");
});

test("beklenmeyen hata: genel mesaj + kod; log aynı kod + yalnız name/code", () => {
  const secret = new Error("connect ECONNREFUSED r2.internal:443 musteri=Ahmet Yılmaz");
  (secret as Error & { code: string }).code = "ECONNREFUSED";
  const { result, logged } = captureConsoleError(() => actionErrorMessage(secret, "satislar/actions:x"));
  const m = result.match(/^Bir hata oluştu \(kod: ([A-HJ-NP-Z2-9]{6})\)\. Sorun devam ederse bu kodu iletin\.$/);
  assert.ok(m, result);
  assert.equal(logged.length, 1);
  const line = JSON.stringify(logged[0]);
  assert.ok(line.includes(`kod: ${m[1]}`), "log aynı kodu taşır");
  assert.ok(line.includes("satislar/actions:x"));
  assert.ok(!line.includes("Ahmet") && !line.includes("r2.internal"), "ham mesaj loglanmaz");
  assert.deepEqual(logged[0][1], { name: "Error", code: "ECONNREFUSED" });
  assert.ok(!result.includes("ECONNREFUSED"));
});

test("anlamlı başlık + kod (ör. R2 yükleme hatası)", () => {
  const { result, logged } = captureConsoleError(() =>
    actionErrorMessage(new Error("PutObject failed for customers/x"), "storage:uploadFile", "Dosya yüklenemedi")
  );
  const m = result.match(/^Dosya yüklenemedi \(kod: ([A-HJ-NP-Z2-9]{6})\)\. Sorun devam ederse bu kodu iletin\.$/);
  assert.ok(m, result);
  assert.ok(JSON.stringify(logged[0]).includes(`kod: ${m[1]}`));
  assert.ok(!JSON.stringify(logged[0]).includes("customers/x"));
  assert.equal(actionErrorMessage(new UserError("Geçersiz dosya türü."), "t", "Dosya yüklenemedi"), "Geçersiz dosya türü.");
});

test("Error olmayan değerler de genel mesaja düşer", () => {
  const { result } = captureConsoleError(() => actionErrorMessage("boom", "t"));
  assert.match(result, /^Bir hata oluştu \(kod: /);
});

console.log(`\n${passed} test geçti.`);
