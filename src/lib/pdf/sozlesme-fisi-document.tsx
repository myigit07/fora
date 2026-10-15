import {
  Document,
  Page,
  View,
  Text,
  Image,
  StyleSheet,
} from "@react-pdf/renderer";
import { formatEUR, formatMarketRate, paymentRateNote } from "@/lib/format";
import { EUR, formatMoney, toEur } from "@/lib/money";
import { isOverdueStatus, type InstallmentStatus } from "@/lib/installment-status";
import { registerPdfFonts } from "./fonts";
import { trUp } from "./text";

registerPdfFonts();

// Contract-level "Müşteri Bilgilendirme Formu": ONE unified document for the whole
// Sözleşme regardless of apartment/buyer count — all buyers, per-apartment detail
// (attributes + price breakdown + collections + extra works + installment plan),
// contract-level totals, and a shared (ORTAK) or per-apartment (DAIRE_BAZLI)
// installment/collection plan. This is the ONLY Müşteri Fişi now — the legacy
// per-sale document was removed with the /satislar/[id] route (Faz 5b). NEVER
// shows commission (SATIS-downloadable).

const NAVY = "#0f172a";
const GOLD = "#d4af37";
const AMBER_700 = "#b45309";
const BORDER = "#e2e8f0";
const ROW_LINE = "#f1f5f9";
const PAGE_BG = "#f8fafc";
const CELL_BG = "#f8fafc";
const SLATE_800 = "#1e293b";
const SLATE_600 = "#475569";
const SLATE_500 = "#64748b";
const ROSE_600 = "#e11d48";
// Alıcı pay rozeti için koyu altın mürekkep (açık zeminde okunur).
// Tahsilat bloğu yeşil ailesi (ALT 7 tasarımı).
const GREEN_700 = "#15803d";
const GREEN_INK = "#166534";
const GREEN_BG = "#f0fdf4";
const GREEN_BORDER = "#bbf7d0";

export type LogoImage = { data: Buffer; format: "png" | "jpg" } | null;

// Tüm belge %80 ölçekte (yazı, boşluk, başlık, logo, tablo) — daha ince görünüm.
// Ölçek YALNIZ bu belgede; diğer PDF'ler değişmez. Kenarlık kalınlıkları ve
// yüzde genişlikler ölçeklenmez.
const SCALE = 0.8;
const z = (n: number) => n * SCALE;
const SCALED_KEY = /^(fontSize|letterSpacing|gap|height|padding\w*|margin\w*|border\w*Radius)$/;
function scaleStyles<T extends Record<string, Record<string, unknown>>>(sheet: T): T {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [name, style] of Object.entries(sheet)) {
    out[name] = Object.fromEntries(
      Object.entries(style).map(([k, v]) => [k, typeof v === "number" && SCALED_KEY.test(k) ? z(v) : v])
    );
  }
  return out as T;
}

type CollectionLine = {
  collectionDate: Date;
  amountEur: number;
  // Borçtan düşen tutar (sözleşme para birimi).
  contractAmount: number;
  originalAmount: number;
  originalCurrency: string;
  // Foreign→EUR stored rate (null for EUR collections). Shown inline, in the
  // market convention "1 EUR = X {cur}", next to non-EUR amounts (task 5).
  exchangeRate: number | null;
  /** MANUEL = Manuel Karşılık (sözleşme biriminde elle girilen tutar). */
  exchangeRateType: string;
  paymentMethod: "BANKA" | "NAKIT";
};

type InstallmentLine = {
  installmentNo: number;
  dueDate: Date;
  amountEur: number;
  // Remaining balance after FIFO allocation (0 when fully paid).
  remaining: number;
  status: InstallmentStatus;
};

export type ContractFisiData = {
  company: { name: string; logo: LogoImage };
  contractNumber: string;
  contractDate: Date;
  paymentEntryMode: "DAIRE_BAZLI" | "ORTAK";
  // Çoklu para birimi: tüm tutarlar sözleşme biriminde. EUR dışı sözleşmede satır
  // tablolarında tutarın altında küçük "(€ …)" karşılığı (sözleşme kuruyla) ve
  // başlıkta kilitli kur bilgisi (rateInfo). EUR sözleşmede belge aynen eskisi gibi.
  currency: string;
  eurRate: number;
  rateInfo: string | null;
  // Yalnız alıcı adları — sahiplik yüzdesi bu belgede gösterilmez (veri DB'de,
  // Sözleşme Kartı'nda ve Word şablon verisinde durur).
  buyers: { name: string }[];
  apartments: {
    projectName: string;
    unitNo: string;
    type: string;
    floor: number;
    areaM2: string;
    orientation: string | null;
    status: "AKTIF" | "IPTAL";
    // Müşteri Fişi shows ONLY the sale price — no Liste (Brüt/Net), Baz Fiyat,
    // Brüt/Net İndirim or commission (a customer-facing document).
    salePriceEur: number;
    penaltyEur: number;
    extraWorksAmountEur: number;
    extraWorksCollected: number;
    extraWorksRemaining: number;
    // Per-apartment collection/plan (DAIRE_BAZLI). Empty/ignored for ORTAK, whose
    // collections + plan live at the contract level (shared*).
    collected: number;
    remaining: number;
    // Collected beyond this daire's total installment plan (DAIRE_BAZLI). 0 for ORTAK.
    overpayment: number;
    installments: InstallmentLine[];
    collections: CollectionLine[];
  }[];
  totals: {
    sale: number;
    penalty: number;
    extraWorks: number;
    collected: number;
    remaining: number;
  };
  // Shared plan + collections (ORTAK only).
  sharedInstallments: { no: number; dueDate: Date; amountEur: number; remaining: number; status: InstallmentStatus }[];
  sharedCollections: CollectionLine[];
  // Contract-level overpayment for ORTAK (collected beyond the shared plan). 0 otherwise.
  sharedOverpayment: number;
  generatedAt: Date;
};

const styles = scaleStyles(StyleSheet.create({
  page: {
    fontFamily: "Jakarta",
    fontSize: 9,
    lineHeight: 1.15,
    color: SLATE_800,
    backgroundColor: PAGE_BG,
    // Reserve space for the fixed header (top) + fixed footer (bottom) on EVERY
    // page. Because the header is absolutely positioned + `fixed` (like the
    // footer), it no longer occupies flow space, so this padding is what keeps
    // both the first page's content AND every wrapped continuation page from
    // colliding with the repeated header/footer (tasks 3 & 4).
    paddingTop: 74,
    paddingBottom: 52,
  },
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: NAVY,
    color: "#ffffff",
    paddingHorizontal: 30,
    paddingVertical: 13,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  logo: { height: 26, marginRight: 10 },
  companyName: { fontSize: 13, fontWeight: 700, color: "#ffffff" },
  headerRight: { alignItems: "flex-end" },
  formTitle: { fontSize: 8, letterSpacing: 1.5, color: GOLD, fontWeight: 600 },
  contractDate: { fontSize: 8, color: "#cbd5e1", marginTop: 3 },
  body: { paddingHorizontal: 30 },
  sectionLabel: {
    fontSize: 8,
    letterSpacing: 1,
    color: AMBER_700,
    fontWeight: 600,
    marginBottom: 6,
  },
  buyerRow: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginBottom: 13 },
  // ALT 7: alıcı çipi biraz daha belirgin — sol altın aksan, ad + Sözleşme Tarihi.
  buyerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderWidth: 1,
    borderColor: BORDER,
    borderLeftWidth: 3,
    borderLeftColor: GOLD,
    backgroundColor: CELL_BG,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  buyerName: { fontSize: 10, fontWeight: 700, color: NAVY },
  buyerMeta: { fontSize: 7.5, color: SLATE_500, marginTop: 1 },
  table: { borderWidth: 1, borderColor: BORDER, borderRadius: 4, marginBottom: 14 },
  tHead: { flexDirection: "row", backgroundColor: NAVY, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  th: { color: "#ffffff", fontSize: 7.5, fontWeight: 600, paddingHorizontal: 6, paddingVertical: 5 },
  tRow: { flexDirection: "row", borderTopWidth: 1, borderTopColor: ROW_LINE },
  td: { fontSize: 8.5, paddingHorizontal: 6, paddingVertical: 4 },
  tTotal: { flexDirection: "row", borderTopWidth: 1.5, borderTopColor: GOLD, backgroundColor: CELL_BG },
  tdTotal: { fontSize: 9, fontWeight: 700, paddingHorizontal: 6, paddingVertical: 5 },
  right: { textAlign: "right" },
  overdue: { color: ROSE_600, fontWeight: 600 },
  planTitle: { fontSize: 9, fontWeight: 600, color: SLATE_600, marginBottom: 4, marginTop: 4 },
  // Per-apartment detail block
  aptBlock: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 6,
    marginBottom: 14,
    backgroundColor: "#ffffff",
  },
  aptHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: CELL_BG,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  aptTitle: { fontSize: 10, fontWeight: 700, color: NAVY },
  aptSub: { fontSize: 7.5, color: SLATE_500, marginTop: 2 },
  statusPill: { fontSize: 7.5, fontWeight: 700 },
  aptBody: { paddingHorizontal: 10, paddingVertical: 8 },
  twoCol: { flexDirection: "row", gap: 14 },
  col: { flex: 1 },
  subLabel: {
    fontSize: 7,
    letterSpacing: 0.8,
    color: SLATE_600,
    fontWeight: 700,
    marginBottom: 4,
  },
  kv: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 0.75,
    borderBottomColor: ROW_LINE,
    paddingVertical: 3,
  },
  kvLabel: { fontSize: 8.5, color: SLATE_500 },
  kvValue: { fontSize: 8.5, fontWeight: 600, color: SLATE_800, textAlign: "right" },
  kvStrong: { fontSize: 9.5, fontWeight: 700, color: NAVY },
  miniTableHead: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: GOLD,
    marginTop: 2,
  },
  miniTh: { fontSize: 7, fontWeight: 700, color: NAVY, paddingHorizontal: 4, paddingVertical: 3 },
  miniRow: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: ROW_LINE },
  miniTd: { fontSize: 8, paddingHorizontal: 4, paddingVertical: 2.5 },
  emptyNote: { fontSize: 8, color: SLATE_500, paddingVertical: 3 },
  // Compact "Ek İşler" card (right column) — a small boxed strip, deliberately
  // short so extra-works info never dominates the apartment block.
  ekIsCard: {
    borderWidth: 1,
    borderColor: GOLD,
    borderRadius: 4,
    backgroundColor: "#fffdf5",
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  ekIsTitle: {
    fontSize: 7,
    letterSpacing: 0.8,
    color: AMBER_700,
    fontWeight: 700,
    marginBottom: 4,
  },
  ekIsMetrics: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  ekIsMetric: { fontSize: 8.5, fontWeight: 700, color: SLATE_800 },
  ekIsMetricDim: { fontSize: 8.5, color: SLATE_600 },
  // Inline FX-rate note beneath a non-EUR collection amount — very small (ALT 7).
  rateNote: { fontSize: 6, color: SLATE_500, marginTop: 1 },
  // ALT 7 — Fiyat (nötr) ve Tahsilat (yeşil) renk blokları, yan yana.
  fiyBlock: {
    flex: 1,
    backgroundColor: CELL_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  tahBlock: {
    // NOT (Part H): `flex: 1` YOK. Bu blok dikey `col` konteynerinin içinde
    // render edilir (fiyBlock ise yatay satırın DOĞRUDAN çocuğu). Kolon ekseninde
    // flex:1 → flex-basis:0 yüksekliği sıfıra çökertip satırları (Tahsil Edilen/
    // Kalan/Gecikmiş/Fazla Ödeme) üst üste bindiriyordu. `col` zaten genişliği
    // verir; blok içeriğine göre uzasın (align-items:stretch ile tam genişlik).
    backgroundColor: GREEN_BG,
    borderWidth: 1,
    borderColor: GREEN_BORDER,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  // ALT 7 — alt kısım: iki ayrı kart (sol Taksit Planı | sağ Tahsilat).
  cards2: { flexDirection: "row", gap: 11, marginTop: 10 },
  planCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  // Yarım genişlik kartta iki kart alt alta: `flex: 1` YOK (kolon ekseninde
  // yüksekliği sıfıra çökertir — tahBlock notu ile aynı sebep).
  planCardStacked: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  // Bu iki tablonun veri satırları 7,5 px (kullanıcı isteği).
  miniTdSm: { fontSize: 7.5, paddingHorizontal: 4, paddingVertical: 2.5 },
  footer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 30,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  // Contract number moved here from the header (tasks 1 & 2): centered, small,
  // low visual weight, sitting just above the disclaimer row.
  footerContractNo: {
    fontSize: 7.5,
    color: SLATE_600,
    fontWeight: 600,
    textAlign: "center",
    marginBottom: 4,
  },
  footerRow: { flexDirection: "row", justifyContent: "space-between" },
  footerText: { fontSize: 7, color: SLATE_500 },
  // Çok daireli fişte "Daire Detayları": iki kart yan yana (tek kalan yarım genişlik).
  aptPairRow: { flexDirection: "row", gap: 11 },
  aptPairCell: { flex: 1 },
}));

function fmtDate(d: Date): string {
  return d.toLocaleDateString("tr-TR");
}

// Sözleşme para birimi + kuru (EUR karşılığı notları için).
type Fx = { currency: string; eurRate: number };

function m(fx: Fx, v: number): string {
  return formatMoney(v, fx.currency);
}

type CellStyle = { fontSize: number; paddingHorizontal: number; paddingVertical: number };

// Satır tablosu tutar hücresi: EUR sözleşmede eskisiyle birebir aynı tek <Text>;
// EUR dışında tutar + altında küçük soluk "(€ …)" (dar hücrede satır taşmasın diye
// parantez yan yana değil alt satırda).
function RowMoney({
  fx,
  value,
  label,
  cellStyle,
  width,
  padX,
}: {
  fx: Fx;
  value: number;
  label?: string;
  cellStyle: CellStyle;
  width: string;
  padX: number;
}) {
  const text = label ?? m(fx, value);
  if (fx.currency === EUR) {
    return <Text style={[cellStyle, styles.right, { width }]}>{text}</Text>;
  }
  return (
    <View style={{ width }}>
      <Text style={[cellStyle, styles.right, { paddingBottom: 0 }]}>{text}</Text>
      <Text style={[styles.rateNote, styles.right, { paddingHorizontal: padX, paddingBottom: z(2) }]}>
        ({formatEUR(toEur(value, fx.eurRate))})
      </Text>
    </View>
  );
}

const CURRENCY_DISPLAY: Record<string, string> = {
  TRY: "TL",
  USD: "USD",
  GBP: "GBP",
  RUB: "RUB",
};

function collectionAmountLabel(c: CollectionLine, fx: Fx): string {
  // EUR sözleşme: eskisiyle aynı (orijinal = EUR karşılığı).
  if (fx.currency === EUR) {
    if (c.originalCurrency === "EUR") return formatEUR(c.amountEur);
    const orig = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 }).format(
      Math.round(c.originalAmount)
    );
    return `${orig} ${CURRENCY_DISPLAY[c.originalCurrency] ?? c.originalCurrency} = ${formatEUR(c.amountEur)}`;
  }
  // EUR dışı sözleşme: borçtan düşen sözleşme tutarı; başka birimde ödendiyse önce orijinal.
  if (c.originalCurrency === fx.currency) return m(fx, c.contractAmount);
  return `${formatMoney(c.originalAmount, c.originalCurrency)} = ${m(fx, c.contractAmount)}`;
}

// The FX rate used, in the market convention "1 EUR = X {cur}" (display-only
// reciprocal of the stored foreign→EUR rate). Null for EUR / missing rate.
// Manuel Karşılık kaydı: ekranla aynı not — "Manuel karşılık (≈ 1 EUR = 55 TRY)".
// EUR dışı sözleşmede Merkez Bankası kuru satırı ("1 EUR = 1,1203 USD") yazılmaz:
// tutar zaten sözleşme biriminde + altında (€ …) karşılığı var.
function collectionRateLabel(c: CollectionLine, contractCurrency: string): string | null {
  if (c.exchangeRateType === "MANUEL" && c.originalCurrency !== contractCurrency) {
    // Ekranla aynı not; birim kodları bu belgenin gösterimine çevrilir (TRY → TL).
    const note = paymentRateNote(c, contractCurrency);
    return note?.replace(/\b[A-Z]{3}\b/g, (code) => CURRENCY_DISPLAY[code] ?? code) ?? null;
  }
  if (contractCurrency !== EUR) return null;
  if (c.originalCurrency === "EUR" || c.exchangeRate == null) return null;
  const cur = CURRENCY_DISPLAY[c.originalCurrency] ?? c.originalCurrency;
  return `1 EUR = ${formatMarketRate(c.exchangeRate)} ${cur}`;
}

// Amount cell for a collection row: the amount label plus, for a non-EUR
// collection, a small inline FX-rate note directly beneath it (task 5).
function CollectionAmountCell({
  c,
  fx,
  width,
  fontSize,
  paddingHorizontal,
  paddingVertical,
}: {
  c: CollectionLine;
  fx: Fx;
  width: string;
  fontSize: number;
  paddingHorizontal: number;
  paddingVertical: number;
}) {
  const rate = collectionRateLabel(c, fx.currency);
  return (
    <View style={{ width, paddingHorizontal, paddingVertical }}>
      <Text style={{ fontSize }}>{collectionAmountLabel(c, fx)}</Text>
      {fx.currency !== EUR && c.originalCurrency !== EUR && (
        <Text style={styles.rateNote}>({formatEUR(c.amountEur)})</Text>
      )}
      {rate && <Text style={styles.rateNote}>{rate}</Text>}
    </View>
  );
}

function statusLabel(s: InstallmentStatus): string {
  switch (s) {
    case "ODENDI":
      return "Ödendi";
    case "KISMI_ODENDI":
      return "Kısmi";
    case "KISMI_ODENDI_GECIKMIS":
      return "Kısmi/Gecikmiş";
    case "GECIKMIS":
      return "Gecikmiş";
    default:
      return "Bekliyor";
  }
}

// ALT 7 — Fiyat Bilgileri bloğu: YALNIZ Satış Fiyatı. Liste fiyatları, Baz Fiyat,
// indirimler ve komisyon müşteri belgesinde asla gösterilmez.
function PriceBlock({ a, fx }: { a: ContractFisiData["apartments"][number]; fx: Fx }) {
  return (
    <View style={styles.fiyBlock}>
      <Text style={styles.subLabel}>{trUp("Fiyat Bilgileri")}</Text>
      <View style={[styles.kv, { borderBottomWidth: 0 }]}>
        <Text style={styles.kvLabel}>Satış Fiyatı</Text>
        <Text style={styles.kvStrong}>{m(fx, a.salePriceEur)}</Text>
      </View>
    </View>
  );
}

// ALT 7 — Tahsilat bloğu (yeşil): Tahsil Edilen / Kalan Borç / Gecikmiş Borç.
// DAIRE_BAZLI daire bloğunda gösterilir (ORTAK'ta tahsilat sözleşme seviyesinde).
function TahsilatBlock({
  a,
  overdue,
  fx,
}: {
  a: ContractFisiData["apartments"][number];
  overdue: number;
  fx: Fx;
}) {
  return (
    <View style={styles.tahBlock}>
      <Text style={[styles.subLabel, { color: GREEN_INK }]}>{trUp("Tahsilat")}</Text>
      <View style={styles.kv}>
        <Text style={styles.kvLabel}>Tahsil Edilen</Text>
        <Text style={[styles.kvValue, { color: GREEN_700 }]}>{m(fx, a.collected)}</Text>
      </View>
      <View style={styles.kv}>
        <Text style={styles.kvLabel}>Kalan Borç</Text>
        <Text style={styles.kvStrong}>{m(fx, a.remaining)}</Text>
      </View>
      <View style={[styles.kv, a.overpayment > 0 ? {} : { borderBottomWidth: 0 }]}>
        <Text style={styles.kvLabel}>Gecikmiş Borç</Text>
        <Text style={[styles.kvValue, { color: overdue > 0 ? ROSE_600 : SLATE_800 }]}>
          {m(fx, overdue)}
        </Text>
      </View>
      {a.overpayment > 0 && (
        <View style={[styles.kv, { borderBottomWidth: 0 }]}>
          <Text style={[styles.kvLabel, { color: AMBER_700 }]}>Fazla Ödeme</Text>
          <Text style={[styles.kvValue, { color: AMBER_700 }]}>{m(fx, a.overpayment)}</Text>
        </View>
      )}
    </View>
  );
}

// ALT 7 — kompakt Ek İşler kartı (tahsilat bloğunun altında).
function ExtraWorksCard({ a, fx }: { a: ContractFisiData["apartments"][number]; fx: Fx }) {
  return (
    <View style={styles.ekIsCard}>
      <Text style={styles.ekIsTitle}>{trUp("Ek İşler")}</Text>
      <View style={styles.ekIsMetrics}>
        <Text style={styles.ekIsMetric}>Tutar: {m(fx, a.extraWorksAmountEur)}</Text>
        <Text style={styles.ekIsMetricDim}>Tahsil Edilen: {m(fx, a.extraWorksCollected)}</Text>
        <Text style={styles.ekIsMetricDim}>Kalan: {m(fx, a.extraWorksRemaining)}</Text>
      </View>
    </View>
  );
}

// ALT 7 — sol kart: Taksit Planı (No / Vade / Tutar / Durum — Kalan sütunu yok).
function PlanCard({ installments, fx, stacked }: { installments: InstallmentLine[]; fx: Fx; stacked: boolean }) {
  return (
    <View style={stacked ? styles.planCardStacked : styles.planCard}>
      <Text style={styles.subLabel}>{trUp("Taksit Planı")}</Text>
      <View style={styles.miniTableHead}>
        <Text style={[styles.miniTh, { width: "12%" }]}>{trUp("No")}</Text>
        <Text style={[styles.miniTh, { width: "38%" }]}>{trUp("Vade")}</Text>
        <Text style={[styles.miniTh, styles.right, { width: "28%" }]}>{trUp("Tutar")}</Text>
        <Text style={[styles.miniTh, { width: "22%", textAlign: "right" }]}>{trUp("Durum")}</Text>
      </View>
      {installments.length === 0 ? (
        <Text style={styles.emptyNote}>Taksit tanımlanmamış.</Text>
      ) : (
        installments.map((inst) => (
          <View key={inst.installmentNo} style={styles.miniRow} wrap={false}>
            <Text style={[styles.miniTdSm, { width: "12%" }]}>{inst.installmentNo}</Text>
            <Text style={[styles.miniTdSm, { width: "38%" }]}>{fmtDate(inst.dueDate)}</Text>
            <RowMoney fx={fx} value={inst.amountEur} cellStyle={styles.miniTdSm} width="28%" padX={z(4)} />
            <Text
              style={[
                styles.miniTdSm,
                { width: "22%", textAlign: "right" },
                isOverdueStatus(inst.status) ? styles.overdue : {},
              ]}
            >
              {statusLabel(inst.status)}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

// ALT 7 — sağ kart: Tahsilat (Tarih / Tutar[+kur notu] / Tür).
function CollectionsCard({ collections, fx, stacked }: { collections: CollectionLine[]; fx: Fx; stacked: boolean }) {
  return (
    <View style={stacked ? styles.planCardStacked : styles.planCard}>
      <Text style={styles.subLabel}>{trUp("Tahsilat")}</Text>
      <View style={styles.miniTableHead}>
        <Text style={[styles.miniTh, { width: "26%" }]}>{trUp("Tarih")}</Text>
        <Text style={[styles.miniTh, { width: "52%" }]}>{trUp("Tutar")}</Text>
        <Text style={[styles.miniTh, { width: "22%", textAlign: "right" }]}>{trUp("Tür")}</Text>
      </View>
      {collections.length === 0 ? (
        <Text style={styles.emptyNote}>Henüz tahsilat yok.</Text>
      ) : (
        collections.map((c, i) => (
          <View key={i} style={styles.miniRow} wrap={false}>
            <Text style={[styles.miniTdSm, { width: "26%" }]}>{fmtDate(c.collectionDate)}</Text>
            <CollectionAmountCell c={c} fx={fx} width="52%" fontSize={z(7.5)} paddingHorizontal={z(4)} paddingVertical={z(2.5)} />
            <Text style={[styles.miniTdSm, styles.right, { width: "22%", color: SLATE_500 }]}>
              {c.paymentMethod === "BANKA" ? "Banka" : "Nakit"}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

function ApartmentBlock({
  a,
  isOrtak,
  fx,
  half = false,
}: {
  a: ContractFisiData["apartments"][number];
  isOrtak: boolean;
  fx: Fx;
  /** Yarım genişlik kart (çok daireli fiş): Taksit Planı ve Tahsilat alt alta. */
  half?: boolean;
}) {
  const keepTogether = fitsOnPage(a, half, isOrtak, fx);
  const subParts = [
    a.type,
    `Kat ${a.floor}`,
    `${a.areaM2} m²`,
    a.orientation ?? null,
  ].filter(Boolean) as string[];
  // Gecikmiş borç = vadesi geçmiş taksitlerin KALAN toplamı (FIFO dağıtımı).
  const overdue = a.installments.reduce(
    (sum, i) => (isOverdueStatus(i.status) ? sum + i.remaining : sum),
    0
  );
  const hasExtra = a.extraWorksAmountEur > 0;
  return (
    <View style={styles.aptBlock} wrap={!keepTogether}>
      {/* Başlık sayfa dibinde tek başına kalmaz (ardından en az birkaç satır gelir). */}
      <View style={styles.aptHead} wrap={false} minPresenceAhead={z(120)}>
        <View>
          <Text style={styles.aptTitle}>
            {a.projectName} — Daire {a.unitNo}
          </Text>
          <Text style={styles.aptSub}>{subParts.join("  ·  ")}</Text>
        </View>
        <Text style={[styles.statusPill, { color: a.status === "AKTIF" ? SLATE_600 : ROSE_600 }]}>
          {a.status === "AKTIF" ? "AKTİF" : "İPTAL"}
        </Text>
      </View>
      <View style={styles.aptBody}>
        <View style={styles.twoCol}>
          {/* Sol: Fiyat Bilgileri (yalnız Satış Fiyatı). */}
          <PriceBlock a={a} fx={fx} />
          {/* Sağ: DAIRE_BAZLI'de yeşil Tahsilat bloğu + altında Ek İşler kartı.
              ORTAK'ta tahsilat sözleşme seviyesindedir → yalnız Ek İşler gösterilir. */}
          <View style={styles.col}>
            {!isOrtak && <TahsilatBlock a={a} overdue={overdue} fx={fx} />}
            {hasExtra && (
              <View style={{ marginTop: !isOrtak ? z(9) : 0 }}>
                <ExtraWorksCard a={a} fx={fx} />
              </View>
            )}
          </View>
        </View>

        {/* Alt: iki kart (sol Taksit Planı | sağ Tahsilat) — DAIRE_BAZLI only. */}
        {!isOrtak && (
          <View style={half ? [styles.cards2, { flexDirection: "column" }] : styles.cards2}>
            <PlanCard installments={a.installments} fx={fx} stacked={half} />
            <CollectionsCard collections={a.collections} fx={fx} stacked={half} />
          </View>
        )}
      </View>
    </View>
  );
}

// Kart bir sayfaya sığar mı (kaba üst sınır, ölçeksiz pt)? Sığan kart wrap={false}
// ile bütün kalır; sığmayan kart bölünür — react-pdf sayfadan uzun bölünmez bir
// bloğu sessizce KESER, bu yüzden tahmin bilerek cömert.
const PAGE_BODY_PT = (842 - (74 + 52) * SCALE) / SCALE; // başlık + altlık hariç
function fitsOnPage(
  a: ContractFisiData["apartments"][number],
  half: boolean,
  isOrtak: boolean,
  fx: Fx
): boolean {
  const extra = a.extraWorksAmountEur > 0 ? 70 : 0;
  let h = 50 + Math.max(60, (isOrtak ? 0 : 90) + extra);
  if (!isOrtak) {
    const instRow = fx.currency === EUR ? 16 : 24;
    const plan = 40 + Math.max(1, a.installments.length) * instRow;
    const coll = 40 + Math.max(1, a.collections.length) * 26;
    h += 14 + (half ? plan + 14 + coll : Math.max(plan, coll));
  }
  return h <= PAGE_BODY_PT * 0.8;
}

// Çok daireli fişte "Daire Detayları" satırları: sayfaya sığan kartlar sırayla
// ikişer; sığmayan kart kendi satırında (tam genişlik). Daire sırası korunur.
function groupDetailRows(
  apartments: ContractFisiData["apartments"],
  isOrtak: boolean,
  fx: Fx
): ContractFisiData["apartments"][] {
  const rows: ContractFisiData["apartments"][] = [];
  let pending: ContractFisiData["apartments"] = [];
  for (const a of apartments) {
    if (!fitsOnPage(a, true, isOrtak, fx)) {
      if (pending.length) rows.push(pending);
      pending = [];
      rows.push([a]);
      continue;
    }
    pending.push(a);
    if (pending.length === 2) {
      rows.push(pending);
      pending = [];
    }
  }
  if (pending.length) rows.push(pending);
  return rows;
}

// Column widths for the multi-apartment overview table.
const OV = { proje: "26%", daire: "14%", tip: "14%", fiyat: "16%", tahsilat: "15%", kalan: "15%" } as const;

export function ContractFisiDocument({ data }: { data: ContractFisiData }) {
  const isOrtak = data.paymentEntryMode === "ORTAK";
  const isMulti = data.apartments.length > 1;
  const fx: Fx = { currency: data.currency, eurRate: data.eurRate };
  // "Daire Detayları" satırları: tek dairede tek tam genişlik kart; çok dairede
  // sığan kartlar ikişer, sayfadan uzun kart tek başına tam genişlik.
  const detailRows = isMulti ? groupDetailRows(data.apartments, isOrtak, fx) : [data.apartments];
  const isWideRow = (row: ContractFisiData["apartments"]) =>
    !isMulti || (row.length === 1 && !fitsOnPage(row[0], true, isOrtak, fx));

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header} fixed>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            {data.company.logo && (
              // eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf/renderer Image (PDF primitive), not an HTML <img>
              <Image
                style={styles.logo}
                src={{ data: data.company.logo.data, format: data.company.logo.format }}
              />
            )}
            <Text style={styles.companyName}>{data.company.name}</Text>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.formTitle}>MÜŞTERİ BİLGİLENDİRME FORMU</Text>
            <Text style={styles.contractDate}>Tarih: {fmtDate(data.contractDate)}</Text>
            {data.rateInfo && <Text style={styles.contractDate}>Kur: {data.rateInfo}</Text>}
          </View>
        </View>

        <View style={styles.body}>
          {/* Buyers — ALT 7: ad + Sözleşme Tarihi (sahiplik yüzdesi gösterilmez). */}
          <Text style={styles.sectionLabel}>{trUp("Alıcı")}</Text>
          <View style={styles.buyerRow}>
            {data.buyers.map((b, i) => (
              <View key={i} style={styles.buyerChip}>
                <View>
                  <Text style={styles.buyerName}>{b.name}</Text>
                  <Text style={styles.buyerMeta}>Sözleşme Tarihi: {fmtDate(data.contractDate)}</Text>
                </View>
              </View>
            ))}
          </View>

          {/* Multi-apartment overview + Genel Toplam. Skipped for a single
              apartment (its full detail block below already says everything). */}
          {isMulti && (
            <>
              <Text style={styles.sectionLabel}>{trUp("Daireler — Genel Bakış")}</Text>
              <View style={styles.table}>
                <View style={styles.tHead}>
                  <Text style={[styles.th, { width: OV.proje }]}>Proje</Text>
                  <Text style={[styles.th, { width: OV.daire }]}>Daire No</Text>
                  <Text style={[styles.th, { width: OV.tip }]}>Tip</Text>
                  <Text style={[styles.th, styles.right, { width: OV.fiyat }]}>Satış Fiyatı</Text>
                  {!isOrtak && (
                    <>
                      <Text style={[styles.th, styles.right, { width: OV.tahsilat }]}>Tahsilat</Text>
                      <Text style={[styles.th, styles.right, { width: OV.kalan }]}>Kalan</Text>
                    </>
                  )}
                </View>
                {data.apartments.map((a, i) => (
                  <View key={i} style={styles.tRow}>
                    <Text style={[styles.td, { width: OV.proje }]}>{a.projectName}</Text>
                    <Text style={[styles.td, { width: OV.daire }]}>
                      {a.unitNo}
                      {a.status === "IPTAL" ? " (İptal)" : ""}
                    </Text>
                    <Text style={[styles.td, { width: OV.tip }]}>{a.type}</Text>
                    <RowMoney fx={fx} value={a.salePriceEur} cellStyle={styles.td} width={OV.fiyat} padX={z(6)} />
                    {!isOrtak && (
                      <>
                        <RowMoney fx={fx} value={a.collected} cellStyle={styles.td} width={OV.tahsilat} padX={z(6)} />
                        <RowMoney fx={fx} value={a.remaining} cellStyle={styles.td} width={OV.kalan} padX={z(6)} />
                      </>
                    )}
                  </View>
                ))}
                <View style={styles.tTotal}>
                  <Text style={[styles.tdTotal, { width: OV.proje }]}>GENEL TOPLAM</Text>
                  <Text style={[styles.tdTotal, { width: OV.daire }]} />
                  <Text style={[styles.tdTotal, { width: OV.tip }]} />
                  <Text style={[styles.tdTotal, styles.right, { width: OV.fiyat }]}>{m(fx, data.totals.sale)}</Text>
                  {!isOrtak && (
                    <>
                      <Text style={[styles.tdTotal, styles.right, { width: OV.tahsilat }]}>{m(fx, data.totals.collected)}</Text>
                      <Text style={[styles.tdTotal, styles.right, { width: OV.kalan }]}>{m(fx, data.totals.remaining)}</Text>
                    </>
                  )}
                </View>
              </View>

              {/* ORTAK: contract-level tahsilat summary (per-daire collected is
                  not defined; the plan/collections are shared). */}
              {isOrtak && (
                <View style={styles.table}>
                  <View style={styles.tRow}>
                    <Text style={[styles.td, { width: "70%" }]}>Toplam Satış Fiyatı</Text>
                    <Text style={[styles.td, styles.right, { width: "30%" }]}>{m(fx, data.totals.sale)}</Text>
                  </View>
                  <View style={styles.tRow}>
                    <Text style={[styles.td, { width: "70%" }]}>Toplam Tahsilat</Text>
                    <Text style={[styles.td, styles.right, { width: "30%" }]}>{m(fx, data.totals.collected)}</Text>
                  </View>
                  <View style={styles.tTotal}>
                    <Text style={[styles.tdTotal, { width: "70%" }]}>KALAN BORÇ</Text>
                    <Text style={[styles.tdTotal, styles.right, { width: "30%" }]}>{m(fx, data.totals.remaining)}</Text>
                  </View>
                  {data.sharedOverpayment > 0 && (
                    <View style={styles.tRow}>
                      <Text style={[styles.td, { width: "70%", color: AMBER_700 }]}>Fazla Ödeme</Text>
                      <Text style={[styles.td, styles.right, { width: "30%", color: AMBER_700 }]}>
                        {m(fx, data.sharedOverpayment)}
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </>
          )}

          {/* Per-apartment detail blocks (attributes + price breakdown + —for
              DAIRE_BAZLI— collections + plan + extra works). */}
          {/* Başlık ilk kart satırıyla aynı kutuda: sayfa dibinde yalnız kalmaz. */}
          {detailRows.map((row, i) => {
            const content = isWideRow(row) ? (
              // Tek daire ya da sayfadan uzun kart: tam genişlik (uzunsa sayfalar arasında bölünür).
              <ApartmentBlock a={row[0]} isOrtak={isOrtak} fx={fx} />
            ) : (
              // Sığan kartlar ikişer yan yana; satır bölünmez (birlikte sonraki
              // sayfaya geçer). Tek kalan yarım genişlikte.
              <View style={styles.aptPairRow} wrap={false}>
                {row.map((a, j) => (
                  <View key={j} style={styles.aptPairCell}>
                    <ApartmentBlock a={a} isOrtak={isOrtak} fx={fx} half />
                  </View>
                ))}
                {row.length === 1 && <View style={styles.aptPairCell} />}
              </View>
            );
            if (i > 0) return <View key={i}>{content}</View>;
            return (
              <View key={i} wrap={isWideRow(row) && !fitsOnPage(row[0], false, isOrtak, fx)}>
                <Text style={styles.sectionLabel}>{trUp("Daire Detayları")}</Text>
                {content}
              </View>
            );
          })}

          {/* ORTAK shared plan + shared collections (one for the whole contract). */}
          {isOrtak && (
            <>
              <Text style={styles.sectionLabel} minPresenceAhead={z(80)}>{trUp("Ödeme Planı")}</Text>
              <View style={styles.table}>
                <View style={styles.tHead}>
                  <Text style={[styles.th, { width: "10%" }]}>No</Text>
                  <Text style={[styles.th, { width: "34%" }]}>Vade Tarihi</Text>
                  <Text style={[styles.th, styles.right, { width: "20%" }]}>Tutar</Text>
                  <Text style={[styles.th, styles.right, { width: "18%" }]}>Kalan</Text>
                  <Text style={[styles.th, { width: "18%", textAlign: "right" }]}>Durum</Text>
                </View>
                {data.sharedInstallments.length === 0 ? (
                  <View style={styles.tRow}>
                    <Text style={[styles.td, { width: "100%", color: SLATE_500 }]}>Taksit tanımlanmamış.</Text>
                  </View>
                ) : (
                  data.sharedInstallments.map((inst) => (
                    <View key={inst.no} style={styles.tRow}>
                      <Text style={[styles.td, { width: "10%" }]}>{inst.no}</Text>
                      <Text style={[styles.td, { width: "34%" }]}>{fmtDate(inst.dueDate)}</Text>
                      <RowMoney fx={fx} value={inst.amountEur} cellStyle={styles.td} width="20%" padX={z(6)} />
                      {inst.remaining <= 0 ? (
                        <Text style={[styles.td, styles.right, { width: "18%" }]}>—</Text>
                      ) : (
                        <RowMoney fx={fx} value={inst.remaining} cellStyle={styles.td} width="18%" padX={z(6)} />
                      )}
                      <Text
                        style={[
                          styles.td,
                          { width: "18%", textAlign: "right" },
                          isOverdueStatus(inst.status) ? styles.overdue : {},
                        ]}
                      >
                        {statusLabel(inst.status)}
                      </Text>
                    </View>
                  ))
                )}
              </View>

              <Text style={styles.sectionLabel} minPresenceAhead={z(80)}>{trUp("Tahsilatlar")}</Text>
              <View style={styles.table}>
                <View style={styles.tHead}>
                  <Text style={[styles.th, { width: "26%" }]}>Tarih</Text>
                  <Text style={[styles.th, { width: "54%" }]}>Tutar</Text>
                  <Text style={[styles.th, styles.right, { width: "20%" }]}>Tür</Text>
                </View>
                {data.sharedCollections.length === 0 ? (
                  <View style={styles.tRow}>
                    <Text style={[styles.td, { width: "100%", color: SLATE_500 }]}>Henüz tahsilat yok.</Text>
                  </View>
                ) : (
                  data.sharedCollections.map((c, i) => (
                    <View key={i} style={styles.tRow}>
                      <Text style={[styles.td, { width: "26%" }]}>{fmtDate(c.collectionDate)}</Text>
                      <CollectionAmountCell c={c} fx={fx} width="54%" fontSize={z(8.5)} paddingHorizontal={z(6)} paddingVertical={z(4)} />
                      <Text style={[styles.td, styles.right, { width: "20%", color: SLATE_500 }]}>
                        {c.paymentMethod === "BANKA" ? "Banka" : "Nakit"}
                      </Text>
                    </View>
                  ))
                )}
              </View>
            </>
          )}
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerContractNo}>Sözleşme No: {data.contractNumber}</Text>
          <View style={styles.footerRow}>
            <Text style={styles.footerText}>
              Bu belge bilgilendirme amaçlıdır ve resmi bir sözleşme yerine geçmez.
            </Text>
            <Text style={styles.footerText}>Oluşturma: {data.generatedAt.toLocaleString("tr-TR")}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
