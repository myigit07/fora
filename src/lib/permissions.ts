// TEK yetki haritası — arayüz (menü, düğmeler), sunucu (action / route / sayfa
// guard'ları) ve edge (proxy.ts) aynı tabloyu okur. Kaynak: sahibin onayladığı
// YONETICI / FINANS / SATIS matrisi (bkz. CLAUDE.md "Roles").
//
// Saf modül: Prisma / next-auth / sunucu kodu import ETMEZ (yalnız tip). Böylece
// Client Component'ler ve edge-bundled proxy de güvenle import eder. Sunucu
// tarafı yaptırım fonksiyonları (requirePermission, requirePermissionPage,
// checkPermissionRoute) src/lib/guards.ts içindedir ve bu haritayı okur.
//
// Kural: her yazma/okuma noktası tam bir anahtarla korunur; UI gizleme tek başına
// yeterli değildir — sunucu otoritedir. Test: `npm run test:permissions`
// (matristen elle yazılmış bağımsız fikstüre karşı).

import type { Role } from "@/generated/prisma/enums";

export type { Role };

const Y = "YONETICI" as const;
const F = "FINANS" as const;
const S = "SATIS" as const;

export const PERMISSIONS = {
  // --- Raporlar / Log ---
  /** Genel Bakış (dashboard). */
  "dashboard.view": [Y, F],
  /** 5 rapor sayfası + Acente detay raporu (raporlar/emlakcilar/[agentId]). */
  "reports.view": [Y, F],
  /** Rapor Excel/PDF dışa aktarma (POST /api/raporlar/export-pdf dahil). */
  "reports.export": [Y, F],
  /** Log Kayıtları görüntüleme + Excel (/api/log-kayitlari/disa-aktar). */
  "auditLog.view": [Y, F],

  // --- Sözleşme ve satış ---
  /** Sözleşme listesi + Sözleşme Kartı (Satış Kartı dahil, ödeme tabloları salt-okunur). */
  "contract.view": [Y, F, S],
  /** Satış listesi Excel (/api/satislar/disa-aktar). */
  "sale.exportExcel": [Y, F, S],
  /** Yeni Satış / Hızlı Yeni Satış (sihirbazda tüm alanlar oluştururken girilir). */
  "sale.create": [F, S],
  /** Alıcı ekle/çıkar/sırala, mülkiyet payı, Daire Özellikleri (oluşturma sonrası). */
  "contract.buyersFeatures.edit": [F, S],
  /** Satış Fiyatı, Komisyon, Liste Fiyatı (Brüt/Net), taksit, ek iş/ceza, daire değişikliği. */
  "sale.edit": [F],
  /** Kur düzenle, para birimi değiştir, sözleşme iptali, daire ekle/çıkar. */
  "contract.manage": [F],
  /** Güncel Satış Temsilcisi ekle/çıkar (oluşturma sonrası). */
  "contract.salesRep.edit": [F],
  /** Word sözleşme oluştur (tekli + Toplu Sözleşme). */
  "contract.word.generate": [F, S],
  /** Üretilmiş / imzalı sözleşme indir. */
  "contract.download": [Y, F, S],
  /** İmzalı sözleşme yükle. */
  "contract.signed.upload": [F, S],
  /** Müşteri Fişi PDF + /musteri-fisi sayfası. */
  "contract.musteriFisi": [Y, F, S],
  /** Excel ile satış içe aktar + şablon indir. */
  "sale.import": [F],

  // --- Para ---
  /** Tahsilat (daire + ORTAK), Komisyon ödemesi, Ek iş tahsilatı: ekle/düzenle/sil. */
  "payment.write": [F],
  /** Hızlı Tahsilat Girişi + arama satırındaki Tahsilat düğmesi. */
  "payment.quickCollection": [F],
  /** Masraf kalemi ekle/sil. */
  "expense.write": [F],

  // --- Müşteri ---
  /** Müşteri liste + kart. */
  "customer.view": [Y, F, S],
  /** Müşteri oluştur/düzenle, fotoğraf/pasaport yükle-kaldır. */
  "customer.write": [F, S],
  /** Pasaport PDF indir. */
  "customer.passport.download": [Y, F, S],

  // --- Proje / Daire / Acente ---
  /** Liste + kartlar (Liste Fiyatı, IBAN, imza sirküleri, Komisyon tabloları). */
  "definitions.view": [Y, F, S],
  /** Oluştur/düzenle; daire planı, banka hesabı, ofis adresi, imza sirküleri. */
  "definitions.write": [F],
  /** Sil (proje, daire, acente). */
  "definitions.delete": [F],
  /** Daire toplu ekle, Excel içe aktar + şablon (daire). */
  "definitions.import": [F],
  /** Daireler / Acenteler Excel ve PDF. */
  "definitions.exportList": [Y, F, S],
  /** Acente Fişi PDF. */
  "agent.fisi": [Y, F, S],

  // --- Notlar (YONETICI'nin TEK yazma işlemi) ---
  /** Not ekle: Müşteri, Satış/Sözleşme, Daire, Acente kartları. Düzenleme/silme yok. */
  "note.add": [Y, F, S],

  // --- Firma ve diğer ---
  /** Firma Bilgileri görüntüle. */
  "company.view": [Y, F],
  /** Firma Bilgileri düzenle, banka hesabı, logo, Word şablonu. */
  "company.edit": [F],
  /** Arama çubuğu (ad, daire, sözleşme no). */
  "search.use": [Y, F, S],
} as const satisfies Record<string, readonly Role[]>;

export type PermissionKey = keyof typeof PERMISSIONS;

/** Tek anahtar ya da "herhangi biri yeterli" listesi. */
export type PermissionCheck = PermissionKey | readonly PermissionKey[];

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

export const NO_PERMISSION_ERROR = "Bu işlem için yetkiniz yok.";

function isRole(role: unknown): role is Role {
  return role === Y || role === F || role === S;
}

/**
 * Rol bu işlemi yapabilir mi? Liste verilirse anahtarlardan HERHANGİ BİRİ yeterli
 * (ör. kur önizlemesi hem sihirbazdan `sale.create` hem mevcut sözleşmeden
 * `contract.manage` ile çağrılır). Bilinmeyen / boş rol → false.
 */
export function can(role: string | null | undefined, check: PermissionCheck): boolean {
  if (!isRole(role)) return false;
  const keys: readonly PermissionKey[] = typeof check === "string" ? [check] : check;
  return keys.some((k) => (PERMISSIONS[k] as readonly Role[]).includes(role));
}

/** Girişten sonra / yetkisiz sayfadan dönülecek ana sayfa. */
export function homeFor(role: string | null | undefined): string {
  return can(role, "dashboard.view") ? "/" : "/satislar";
}

/**
 * Sayfa yolu → gereken anahtar (proxy.ts edge savunması + test). Asıl yaptırım
 * her sayfanın kendi requirePermissionPage çağrısıdır; bu liste yalnız erken
 * yönlendirme içindir. `exact` yoksa önek eşleşmesi (alt yollar dahil).
 */
export const PAGE_PERMISSIONS: readonly { path: string; exact?: boolean; key: PermissionKey }[] = [
  { path: "/", exact: true, key: "dashboard.view" },
  { path: "/raporlar", key: "reports.view" },
  { path: "/log-kayitlari", key: "auditLog.view" },
  { path: "/tanimlar/firma-ayarlari", key: "company.view" },
  { path: "/satislar/yeni", key: "sale.create" },
  { path: "/satislar/ice-aktar", key: "sale.import" },
  { path: "/tanimlar/daireler/ice-aktar", key: "definitions.import" },
];

/** Yol için gereken anahtar (listede yoksa null → sayfa kendi guard'ına bırakılır). */
export function pagePermissionFor(pathname: string): PermissionKey | null {
  for (const rule of PAGE_PERMISSIONS) {
    if (rule.exact ? pathname === rule.path : pathname === rule.path || pathname.startsWith(`${rule.path}/`)) {
      return rule.key;
    }
  }
  return null;
}
