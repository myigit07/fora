function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function tcmbUrlFor(date: Date) {
  const isToday = isSameDay(date, new Date());
  if (isToday) {
    return "https://www.tcmb.gov.tr/kurlar/today.xml";
  }
  const yyyymm = `${date.getFullYear()}${pad(date.getMonth() + 1)}`;
  const ddmmyyyy = `${pad(date.getDate())}${pad(date.getMonth() + 1)}${date.getFullYear()}`;
  return `https://www.tcmb.gov.tr/kurlar/${yyyymm}/${ddmmyyyy}.xml`;
}

async function fetchTcmbXml(date: Date): Promise<string | null> {
  try {
    const res = await fetch(tcmbUrlFor(date), { cache: "no-store" });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

function parseTcmbRates(xml: string): Record<string, number> {
  const rates: Record<string, number> = {};
  const currencyBlocks = xml.match(/<Currency\b[^>]*>[\s\S]*?<\/Currency>/g) ?? [];
  for (const block of currencyBlocks) {
    const kodMatch = block.match(/Kod="([A-Z]+)"/);
    const rateMatch = block.match(/<ForexBuying>\s*([\d.]+)\s*<\/ForexBuying>/);
    if (kodMatch && rateMatch) {
      const rate = parseFloat(rateMatch[1]);
      if (Number.isFinite(rate) && rate > 0) {
        rates[kodMatch[1]] = rate;
      }
    }
  }
  return rates;
}

/**
 * Returns how many EUR one unit of `currencyCode` is worth, using TCMB's published
 * forex-buying rate for the given date. Walks backward up to 7 days to find the
 * nearest published rate when the date falls on a weekend/holiday.
 */
export async function getTcmbEurRate(
  date: Date,
  currencyCode: string
): Promise<number> {
  if (currencyCode === "EUR") {
    return 1;
  }

  for (let daysBack = 0; daysBack < 8; daysBack++) {
    const tryDate = new Date(date);
    tryDate.setDate(tryDate.getDate() - daysBack);
    if (tryDate > new Date()) continue;

    const xml = await fetchTcmbXml(tryDate);
    if (!xml) continue;

    const rates = parseTcmbRates(xml);
    const eurTry = rates.EUR;
    if (!eurTry) continue;

    if (currencyCode === "TRY") {
      return 1 / eurTry;
    }
    const currencyTry = rates[currencyCode];
    if (currencyTry) {
      return currencyTry / eurTry;
    }
    throw new Error(
      "Bu para birimi için Merkez Bankası kuru bulunamadı. Lütfen manuel kur girin."
    );
  }

  throw new Error(
    "Merkez Bankası kuru alınamadı. Lütfen manuel kur girin."
  );
}
