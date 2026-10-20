// TCMB kurları — ağ + önbellek katmanı (yalnız sunucu). Saf yardımcılar
// src/lib/tcmb-core.ts'te (Europe/Istanbul takvim günü, <Unit>, çapraz kur).
//
// Akış (getTcmbBulletin): istenen tarihin Europe/Istanbul takvim gününden
// başlayarak en fazla 7 gün geri gidilir (hafta sonu / tatil → TCMB 404 döner).
// Her gün için önce TcmbRate önbelleğine bakılır; yoksa TCMB'den çekilir ve
// bültenin TAMAMI önbelleğe yazılır (geçmiş kurlar tekrar üretilebilir).
// İstek zaman aşımına uğrar ya da ağ hatası olursa geri yürüme durur ve
// TcmbUnavailableError fırlatılır — çağıran kullanıcıya elle giriş yolunu açar.
import { prisma } from "@/lib/prisma";
import {
  TCMB_BASE_URL,
  addDaysKey,
  dbDateToKey,
  eurRateFromBulletin,
  istanbulDateKey,
  keyToDbDate,
  parseTcmbBulletin,
  tcmbUrl,
  type TcmbBulletin,
  type TcmbRateRow,
} from "@/lib/tcmb-core";
import { UserError } from "@/lib/user-error";

export { TcmbCurrencyNotFoundError } from "@/lib/tcmb-core";

export const TCMB_TIMEOUT_MS = 5000;
/** İstenen günden geriye en fazla kaç gün bakılır (uzun bayram tatilleri dahil). */
export const TCMB_MAX_DAYS_BACK = 7;

export class TcmbUnavailableError extends UserError {
  constructor(message = "Merkez Bankası kuru alınamadı. Lütfen manuel kur girin.") {
    super(message);
    this.name = "TcmbUnavailableError";
  }
}

export type FetchResult = { status: "ok"; xml: string } | { status: "missing" };

export interface TcmbCache {
  get(key: string): Promise<TcmbBulletin | null>;
  put(bulletin: TcmbBulletin): Promise<void>;
}

export interface TcmbDeps {
  baseUrl?: string;
  timeoutMs?: number;
  cache?: TcmbCache;
  now?: () => Date;
  fetchXml?: (url: string, timeoutMs: number) => Promise<FetchResult>;
}

/** TCMB isteği: 404 (bülten yok) → missing; ağ hatası/zaman aşımı/5xx → TcmbUnavailableError. */
async function defaultFetchXml(url: string, timeoutMs: number): Promise<FetchResult> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new TcmbUnavailableError();
  }
  if (res.status === 404) return { status: "missing" };
  if (!res.ok) throw new TcmbUnavailableError();
  return { status: "ok", xml: await res.text() };
}

/** TcmbRate tablosu üzerinde önbellek (bülten başına tüm para birimleri). */
export const prismaTcmbCache: TcmbCache = {
  async get(key) {
    const rows = await prisma.tcmbRate.findMany({ where: { bulletinDate: keyToDbDate(key) } });
    if (!rows.some((r) => r.code === "EUR")) return null;
    const rates: Record<string, TcmbRateRow> = {};
    for (const r of rows) rates[r.code] = { forexBuying: Number(r.forexBuying), unit: r.unit };
    return { bulletinDate: dbDateToKey(rows[0].bulletinDate), rates };
  },
  async put(bulletin) {
    await prisma.tcmbRate.createMany({
      data: Object.entries(bulletin.rates).map(([code, r]) => ({
        bulletinDate: keyToDbDate(bulletin.bulletinDate),
        code,
        forexBuying: r.forexBuying,
        unit: r.unit,
      })),
      skipDuplicates: true,
    });
  },
};

export interface ResolvedBulletin extends TcmbBulletin {
  source: "cache" | "network";
}

/**
 * Verilen tarih için geçerli TCMB bülteni: o günün bülteni ya da (hafta sonu /
 * tatil ise) en yakın önceki bülten. Gelecek tarih → bugünden başlanır.
 */
export async function getTcmbBulletin(date: Date, deps: TcmbDeps = {}): Promise<ResolvedBulletin> {
  const cache = deps.cache ?? prismaTcmbCache;
  const fetchXml = deps.fetchXml ?? defaultFetchXml;
  const timeoutMs = deps.timeoutMs ?? TCMB_TIMEOUT_MS;
  const baseUrl = deps.baseUrl ?? TCMB_BASE_URL;
  const todayKey = istanbulDateKey(deps.now ? deps.now() : new Date());
  const requestedKey = istanbulDateKey(date);
  const startKey = requestedKey > todayKey ? todayKey : requestedKey;

  for (let back = 0; back <= TCMB_MAX_DAYS_BACK; back++) {
    const key = addDaysKey(startKey, -back);
    const cached = await cache.get(key);
    if (cached) return { ...cached, source: "cache" };

    const res = await fetchXml(tcmbUrl(key, todayKey, baseUrl), timeoutMs);
    if (res.status === "missing") continue;
    const bulletin = parseTcmbBulletin(res.xml);
    if (!bulletin) continue;
    await cache.put(bulletin);
    return { ...bulletin, source: "network" };
  }
  throw new TcmbUnavailableError();
}

/**
 * 1 birim `currencyCode` kaç EUR eder (X→EUR, saklama yönü) + kullanılan bülten
 * tarihi. EUR → 1 (bülten gerekmez).
 */
export async function getTcmbEurRate(
  date: Date,
  currencyCode: string,
  deps?: TcmbDeps
): Promise<{ rate: number; bulletinDate: string | null }> {
  if (currencyCode === "EUR") return { rate: 1, bulletinDate: null };
  const bulletin = await getTcmbBulletin(date, deps);
  return { rate: eurRateFromBulletin(bulletin, currencyCode), bulletinDate: bulletin.bulletinDate };
}
