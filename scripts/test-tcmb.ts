// Standalone unit tests for the TCMB rate layer (src/lib/tcmb-core.ts + the
// cache/walk-back logic in src/lib/tcmb.ts with injected fetch + in-memory cache).
// No network, no DB, EXCEPT the single timeout test, which points at a
// non-routable address on purpose. Run with `npm run test:tcmb`.
//
// Expected values were computed BY HAND from the fixture numbers (shown inline).
import assert from "node:assert/strict";
import {
  addDaysKey,
  dbDateToKey,
  keyToDbDate,
  eurRateFromBulletin,
  istanbulDateKey,
  parseTcmbBulletin,
  tcmbUrl,
  TcmbCurrencyNotFoundError,
  type TcmbBulletin,
} from "../src/lib/tcmb-core";
import { getTcmbBulletin, TcmbUnavailableError, type TcmbCache, type FetchResult } from "../src/lib/tcmb";
import { resolvePaymentAmounts } from "../src/lib/money";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// Minimal real-shaped TCMB XML (values from the 25.09.2026 bulletin).
function bulletinXml(ddmmyyyy: string, eurTry = "55.5878"): string {
  const [dd, mm, yyyy] = [ddmmyyyy.slice(0, 2), ddmmyyyy.slice(2, 4), ddmmyyyy.slice(4)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<Tarih_Date Tarih="${dd}.${mm}.${yyyy}" Date="${mm}/${dd}/${yyyy}"  Bulten_No="2026/181" >
  <Currency CrossOrder="0" Kod="USD" CurrencyCode="USD"><Unit>1</Unit><ForexBuying>47.2000</ForexBuying></Currency>
  <Currency CrossOrder="5" Kod="JPY" CurrencyCode="JPY"><Unit>100</Unit><ForexBuying>30.8133</ForexBuying></Currency>
  <Currency CrossOrder="9" Kod="EUR" CurrencyCode="EUR"><Unit>1</Unit><ForexBuying>${eurTry}</ForexBuying></Currency>
</Tarih_Date>`;
}

function memoryCache(): TcmbCache & { store: Map<string, TcmbBulletin> } {
  const store = new Map<string, TcmbBulletin>();
  return {
    store,
    async get(key) {
      return store.get(key) ?? null;
    },
    async put(b) {
      store.set(b.bulletinDate, b);
    },
  };
}

/** Fake TCMB: only the listed archive days exist; everything else is 404. */
function fakeTcmb(existing: Record<string, string>) {
  const calls: string[] = [];
  const fetchXml = async (url: string): Promise<FetchResult> => {
    calls.push(url.replace("https://www.tcmb.gov.tr/kurlar/", ""));
    const file = url.split("/").pop()!.replace(".xml", "");
    const xml = existing[file];
    return xml ? { status: "ok", xml } : { status: "missing" };
  };
  return { fetchXml, calls };
}

const NOW = () => new Date("2026-09-28T12:00:00+03:00"); // Pazartesi öğle

async function main() {
  console.log("istanbulDateKey (saat dilimi kayması):");

  await test("TR gece yarısı (UTC'de önceki gün 21:00) → Türkiye günü", () => {
    // DatePicker 25.09.2026 yerel gece yarısını üretir = 24.09 21:00 UTC.
    const picked = new Date("2026-09-25T00:00:00+03:00");
    assert.equal(picked.toISOString(), "2026-09-24T21:00:00.000Z");
    assert.equal(istanbulDateKey(picked), "2026-09-25");
  });

  await test("günün son anı ve UTC gece yarısı da doğru güne düşer", () => {
    assert.equal(istanbulDateKey(new Date("2026-09-25T23:59:59+03:00")), "2026-09-25");
    // 25.09 00:00 UTC = 25.09 03:00 İstanbul
    assert.equal(istanbulDateKey(new Date("2026-09-25T00:00:00Z")), "2026-09-25");
    // 25.09 22:30 UTC = 26.09 01:30 İstanbul
    assert.equal(istanbulDateKey(new Date("2026-09-25T22:30:00Z")), "2026-09-26");
  });

  await test("sonuç sürecin saat diliminden bağımsız (Intl, Europe/Istanbul sabit)", () => {
    // New York'ta 24.09 17:00 = İstanbul 25.09 00:00
    assert.equal(istanbulDateKey(new Date("2026-09-24T17:00:00-04:00")), "2026-09-25");
  });

  await test("rateDate: 28.09 TR gece yarısı → DATE '2026-09-28' (27'ye kaymaz)", () => {
    const picked = new Date("2026-09-28T00:00:00+03:00");
    const key = istanbulDateKey(picked);
    assert.equal(key, "2026-09-28");
    // @db.Date değeri UTC gece yarısı olarak yazılır → Postgres DATE '2026-09-28'.
    assert.equal(keyToDbDate(key).toISOString(), "2026-09-28T00:00:00.000Z");
    assert.equal(dbDateToKey(keyToDbDate(key)), "2026-09-28");
  });

  await test("addDaysKey ay/yıl sınırı", () => {
    assert.equal(addDaysKey("2026-01-01", -1), "2025-12-31");
    assert.equal(addDaysKey("2026-03-01", -1), "2026-02-28");
  });

  await test("URL: bugün → today.xml, geçmiş → arşiv", () => {
    assert.equal(tcmbUrl("2026-09-28", "2026-09-28"), "https://www.tcmb.gov.tr/kurlar/today.xml");
    assert.equal(tcmbUrl("2026-09-25", "2026-09-28"), "https://www.tcmb.gov.tr/kurlar/202609/25092026.xml");
  });

  console.log("parseTcmbBulletin / eurRateFromBulletin (<Unit>):");

  const b = parseTcmbBulletin(bulletinXml("25092026"))!;

  await test("bülten tarihi XML'in kendi Date özniteliğinden", () => {
    assert.equal(b.bulletinDate, "2026-09-25");
    assert.deepEqual(b.rates.JPY, { forexBuying: 30.8133, unit: 100 });
  });

  await test("USD→EUR = 47,20 / 55,5878", () => {
    assert.equal(eurRateFromBulletin(b, "USD"), 47.2 / 55.5878);
  });

  await test("TRY→EUR = 1 / 55,5878; EUR → 1", () => {
    assert.equal(eurRateFromBulletin(b, "TRY"), 1 / 55.5878);
    assert.equal(eurRateFromBulletin(b, "EUR"), 1);
  });

  await test("JPY 100 birimlik: (30,8133 / 100) / 55,5878 — eski kod 100 kat büyük verirdi", () => {
    const r = eurRateFromBulletin(b, "JPY");
    assert.equal(r, 30.8133 / 100 / 55.5878);
    // 10.000 JPY ≈ 55,43 EUR (30,8133 × 100 / 55,5878 = 55,43)
    assert.equal(Math.round(10_000 * r * 100) / 100, 55.43);
    const oldBuggy = 30.8133 / 55.5878;
    assert.ok(Math.abs(oldBuggy / r - 100) < 1e-9);
  });

  await test("bültende olmayan kod → açıklayıcı hata", () => {
    assert.throws(() => eurRateFromBulletin(b, "XYZ"), TcmbCurrencyNotFoundError);
  });

  await test("geçersiz XML → null", () => {
    assert.equal(parseTcmbBulletin("<html>404</html>"), null);
  });

  console.log("getTcmbBulletin (geri yürüme + önbellek, sahte TCMB):");

  await test("hafta içi: ilk çağrı ağdan, ikinci çağrı önbellekten (0 istek)", async () => {
    const cache = memoryCache();
    const tcmb = fakeTcmb({ "25092026": bulletinXml("25092026") });
    const date = new Date("2026-09-25T00:00:00+03:00");
    const first = await getTcmbBulletin(date, { cache, fetchXml: tcmb.fetchXml, now: NOW });
    assert.equal(first.source, "network");
    assert.equal(first.bulletinDate, "2026-09-25");
    assert.deepEqual(tcmb.calls, ["202609/25092026.xml"]);
    const second = await getTcmbBulletin(date, { cache, fetchXml: tcmb.fetchXml, now: NOW });
    assert.equal(second.source, "cache");
    assert.equal(tcmb.calls.length, 1); // yeni istek yok
  });

  await test("hafta sonu (Cumartesi 26.09) → Cuma 25.09 bülteni", async () => {
    const cache = memoryCache();
    const tcmb = fakeTcmb({ "25092026": bulletinXml("25092026") });
    const r = await getTcmbBulletin(new Date("2026-09-26T00:00:00+03:00"), { cache, fetchXml: tcmb.fetchXml, now: NOW });
    assert.equal(r.bulletinDate, "2026-09-25");
    assert.deepEqual(tcmb.calls, ["202609/26092026.xml", "202609/25092026.xml"]);
  });

  await test("tatil (1 Ocak 2026, Perşembe) → 31.12.2025 bülteni", async () => {
    const cache = memoryCache();
    const tcmb = fakeTcmb({ "31122025": bulletinXml("31122025") });
    const r = await getTcmbBulletin(new Date("2026-01-01T00:00:00+03:00"), { cache, fetchXml: tcmb.fetchXml, now: NOW });
    assert.equal(r.bulletinDate, "2025-12-31");
  });

  await test("bugün 15:30'dan önce today.xml dünün bültenini döndürür → bülten tarihi dün", async () => {
    const cache = memoryCache();
    const tcmb = fakeTcmb({ today: bulletinXml("25092026") });
    const r = await getTcmbBulletin(NOW(), { cache, fetchXml: tcmb.fetchXml, now: NOW });
    assert.deepEqual(tcmb.calls, ["today.xml"]);
    assert.equal(r.bulletinDate, "2026-09-25");
  });

  await test("gelecek tarih → bugünden başlanır", async () => {
    const cache = memoryCache();
    const tcmb = fakeTcmb({ today: bulletinXml("28092026") });
    const r = await getTcmbBulletin(new Date("2026-10-15T00:00:00+03:00"), { cache, fetchXml: tcmb.fetchXml, now: NOW });
    assert.equal(r.bulletinDate, "2026-09-28");
    assert.deepEqual(tcmb.calls, ["today.xml"]);
  });

  await test("8 gün boyunca bülten yok → TcmbUnavailableError", async () => {
    const tcmb = fakeTcmb({});
    await assert.rejects(
      getTcmbBulletin(new Date("2026-09-25T00:00:00+03:00"), { cache: memoryCache(), fetchXml: tcmb.fetchXml, now: NOW }),
      TcmbUnavailableError
    );
    assert.equal(tcmb.calls.length, 8);
  });

  console.log("ulaşılamayan TCMB (gerçek zaman aşımı) + elle EUR yolu:");

  await test("yönlendirilemeyen adres → ~1,5 sn'de TcmbUnavailableError, geri yürüme durur", async () => {
    const started = Date.now();
    await assert.rejects(
      getTcmbBulletin(new Date("2026-09-25T00:00:00+03:00"), {
        cache: memoryCache(),
        baseUrl: "http://10.255.255.1/kurlar",
        timeoutMs: 1500,
        now: NOW,
      }),
      TcmbUnavailableError
    );
    const elapsed = Date.now() - started;
    console.log(`      (geçen süre ${elapsed} ms)`);
    assert.ok(elapsed >= 1400 && elapsed < 4000, `süre ${elapsed}`);
  });

  await test("TCMB yokken elle EUR girişi (Karar 4): kayıt MANUEL", () => {
    const r = resolvePaymentAmounts({
      originalAmount: 40_000,
      originalCurrency: "TRY",
      contractCurrency: "EUR",
      mode: "MERKEZ_BANKASI",
      dailyEurRates: { original: null, contract: null },
      manualAmountEur: 720,
    });
    assert.equal(r.amountEur, 720);
    assert.equal(r.contractAmount, 720);
    assert.equal(r.exchangeRateType, "MANUEL");
  });

  console.log(`\n${passed} test geçti.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
