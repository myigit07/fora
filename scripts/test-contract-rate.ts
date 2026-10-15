// Standalone unit tests for the contract rate resolver (src/lib/contract-rate.ts)
// and the list-price "manuel" rule (money.isListPriceManual). TCMB is faked
// (in-memory cache + fake fetch) — no network, no DB. Run: `npm run test:contract-rate`.
import assert from "node:assert/strict";
import {
  resolveContractRate,
  assertContractCurrencyAllowed,
  copyContractRateFields,
  EUR_CONTRACT_RATE,
} from "../src/lib/contract-rate";
import { contractEurTotal, isListPriceManual, CONTRACT_CURRENCY_SELECTION_ENABLED } from "../src/lib/money";
import type { TcmbCache, FetchResult } from "../src/lib/tcmb";
import type { TcmbBulletin } from "../src/lib/tcmb-core";

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function xml(ddmmyyyy: string) {
  const [dd, mm, yyyy] = [ddmmyyyy.slice(0, 2), ddmmyyyy.slice(2, 4), ddmmyyyy.slice(4)];
  return `<Tarih_Date Tarih="${dd}.${mm}.${yyyy}" Date="${mm}/${dd}/${yyyy}">
  <Currency Kod="USD"><Unit>1</Unit><ForexBuying>48.7900</ForexBuying></Currency>
  <Currency Kod="EUR"><Unit>1</Unit><ForexBuying>55.5878</ForexBuying></Currency>
</Tarih_Date>`;
}
function deps(existing: Record<string, string>, reachable = true) {
  const store = new Map<string, TcmbBulletin>();
  const cache: TcmbCache = {
    async get(k) { return store.get(k) ?? null; },
    async put(b) { store.set(b.bulletinDate, b); },
  };
  const fetchXml = async (url: string): Promise<FetchResult> => {
    if (!reachable) {
      const { TcmbUnavailableError } = await import("../src/lib/tcmb");
      throw new TcmbUnavailableError();
    }
    const file = url.split("/").pop()!.replace(".xml", "");
    return existing[file] ? { status: "ok", xml: existing[file] } : { status: "missing" };
  };
  return { cache, fetchXml, now: () => new Date("2026-09-28T12:00:00+03:00") };
}

const DATE = new Date("2026-09-26T00:00:00+03:00"); // Cumartesi → 25.09 bülteni

async function main() {
  console.log("resolveContractRate:");

  await test("EUR sözleşme → kur 1, kaynak/tarih yok (eski davranış)", async () => {
    const r = await resolveContractRate({ currency: "EUR", rateMode: "MERKEZ_BANKASI", contractDate: DATE, saleTotal: 250_000 });
    assert.deepEqual(r, EUR_CONTRACT_RATE);
  });

  await test("USD, TCMB: sözleşme tarihinin bülteni (hafta sonu → Cuma) — 48,79/55,5878", async () => {
    const r = await resolveContractRate(
      { currency: "USD", rateMode: "MERKEZ_BANKASI", contractDate: DATE, saleTotal: 125_000 },
      deps({ "25092026": xml("25092026") })
    );
    assert.equal(r.currency, "USD");
    assert.equal(r.eurRate, 48.79 / 55.5878);
    assert.equal(r.rateSource, "MERKEZ_BANKASI");
    assert.equal(r.rateDate!.toISOString(), "2026-09-25T00:00:00.000Z");
    assert.equal(r.manualEurTotal, null);
  });

  await test("TRY, MANUEL: 5.000.000 TRY için 100.000 € → kur 0,02; round(Σ × kur) = 100.000", async () => {
    const r = await resolveContractRate({
      currency: "TRY", rateMode: "MANUEL", contractDate: DATE, saleTotal: 5_000_000, manualEurTotal: 100_000,
    });
    assert.equal(r.eurRate, 0.02);
    assert.equal(r.rateSource, "MANUEL");
    assert.equal(r.rateDate, null);
    assert.equal(r.manualEurTotal, 100_000);
    assert.equal(contractEurTotal([3_000_000, 2_000_000], r.eurRate), 100_000);
  });

  await test("MANUEL ama EUR toplamı yok → açıklayıcı hata", async () => {
    await assert.rejects(
      resolveContractRate({ currency: "TRY", rateMode: "MANUEL", contractDate: DATE, saleTotal: 5_000_000 }),
      /EUR karşılığını girin/
    );
  });

  await test("TCMB'ye ulaşılamıyor → manuel moda yönlendiren hata", async () => {
    await assert.rejects(
      resolveContractRate(
        { currency: "USD", rateMode: "MERKEZ_BANKASI", contractDate: DATE, saleTotal: 125_000 },
        deps({}, false)
      ),
      /Manuel kura geçip/
    );
  });

  console.log("assertContractCurrencyAllowed (Faz 2 commit 10'da açıldı):");

  // EUR dışı yol firma kataloğunu veritabanından okur (katalog ∩ TCMB) — birim
  // testinde yalnız bayrak + DB'siz EUR yolu doğrulanır.
  await test(`bayrak açık (${CONTRACT_CURRENCY_SELECTION_ENABLED}) → EUR her zaman geçer`, async () => {
    assert.equal(CONTRACT_CURRENCY_SELECTION_ENABLED, true);
    await assertContractCurrencyAllowed("any-company", "EUR");
  });

  console.log("copyContractRateFields (daire sözleşmeden çıkarılırken):");

  await test("para birimi + kilitli kur taşınır; manualEurTotal taşınmaz", () => {
    const d = new Date("2026-09-25T00:00:00.000Z");
    assert.deepEqual(
      copyContractRateFields({ currency: "TRY", eurRate: "0.02", rateSource: "MANUEL", rateDate: d }),
      { currency: "TRY", eurRate: 0.02, rateSource: "MANUEL", rateDate: d, manualEurTotal: null }
    );
  });

  console.log("isListPriceManual (sarı uyarı):");

  await test("aynı birim, elle değişmedi → manuel değil (eski davranış)", () => {
    assert.equal(isListPriceManual(false, "EUR", "EUR"), false);
    assert.equal(isListPriceManual(false, "EUR", undefined), false); // eski daire: EUR
  });
  await test("elle değişti → manuel", () => {
    assert.equal(isListPriceManual(true, "EUR", "EUR"), true);
  });
  await test("sözleşme USD, daire EUR → manuel (fiyat çevrilmez, uyarı çıkar)", () => {
    assert.equal(isListPriceManual(false, "USD", "EUR"), true);
  });

  console.log(`\n${passed} test geçti.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
