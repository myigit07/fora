import {
  Document,
  Page,
  View,
  Text,
  Image,
  StyleSheet,
} from "@react-pdf/renderer";
import { formatEUR } from "@/lib/format";
import type { InstallmentStatus } from "@/lib/installment-status";
import { registerPdfFonts } from "./fonts";

registerPdfFonts();

// "Luxury Card Variant" Superdesign taslağının birebir portu. Tüm renkler,
// punto ve dolgu değerleri taslağın CSS'inden alındı (px → pt çevrimi ×0.75;
// CSS'te pt olarak yazılmış puntolar PDF pt'sine birebir denk gelir).
const NAVY = "#0f172a"; // slate-900
const SLATE_800 = "#1e293b";
const GOLD = "#d4af37";
const AMBER_500 = "#f59e0b"; // tablo başlığı alt çizgisi
const AMBER_700 = "#b45309"; // bant mikro etiketleri
const BORDER = "#e2e8f0"; // slate-200
const ROW_LINE = "#f1f5f9"; // slate-100
const PAGE_BG = "#f8fafc"; // slate-50
const CELL_BG = "#f8fafc";
const SLATE_500 = "#64748b";
const SLATE_400 = "#94a3b8";
const SLATE_300 = "#cbd5e1";
const ROSE_600 = "#e11d48";

// Tek sayfa hedefi: taksit tablosu satır bütçesini aşarsa kısaltılır
// (ilk satırlar + "... N Taksit Detayı Atlanmıştır ..." satırı + son taksit).
// Tahsilat listesi hiçbir zaman kısaltılmaz. Bu tasarımın ferah kart dolguları
// nedeniyle bütçe muhafazakâr tutuldu; Ek İşler kartı görünürse daha da düşer.
const MAX_INSTALLMENT_ROWS = 10;
const EXTRA_WORKS_ROW_COST = 2;

const styles = StyleSheet.create({
  page: {
    fontFamily: "Jakarta",
    fontSize: 9,
    // react-pdf'in varsayılan satır yüksekliği tarayıcıdan geniş; ~30 metin
    // satırında birikip belgeyi A4'ün üstüne taşırıyordu. Sıkı ama descender'ları
    // kırpmayan bir çarpanla, font boyutlarına dokunmadan A4'e sığdırıyoruz.
    lineHeight: 1.05,
    color: SLATE_800,
    backgroundColor: PAGE_BG,
    paddingTop: 0,
    // Mutlak konumlu footer alt ~40pt'yi kaplıyor; içerik onunla çakışmasın
    // diye bu kadar alt boşluk bırakılır (kullanılabilir yükseklik ≈ 800pt).
    paddingBottom: 42,
    paddingHorizontal: 0,
  },
  header: {
    backgroundColor: NAVY,
    color: "#ffffff",
    paddingHorizontal: 30,
    paddingVertical: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 3,
    borderBottomColor: GOLD,
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 12 },
  logoWrap: {
    width: 36,
    height: 36,
    borderRadius: 3,
    backgroundColor: GOLD,
    alignItems: "center",
    justifyContent: "center",
    padding: 6,
  },
  logo: { width: "100%", height: "100%", objectFit: "contain" },
  companyName: {
    fontFamily: "Zodiak",
    fontSize: 14,
    fontWeight: "bold",
    letterSpacing: 2.2,
    textTransform: "uppercase",
  },
  requestDateLabel: {
    fontSize: 7,
    color: SLATE_300,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    textAlign: "right",
  },
  requestDateValue: {
    fontSize: 7,
    color: SLATE_400,
    letterSpacing: 1.2,
    marginTop: 3,
    textAlign: "right",
  },
  titleWrap: {
    alignItems: "center",
    paddingVertical: 15,
    marginHorizontal: 30,
    borderBottomWidth: 1,
    borderBottomColor: GOLD,
  },
  titleInnerLine: {
    position: "absolute",
    bottom: 1.5,
    left: "20%",
    right: "20%",
    borderBottomWidth: 1,
    borderBottomColor: GOLD,
    opacity: 0.5,
  },
  title: {
    fontFamily: "Zodiak",
    fontSize: 18,
    color: NAVY,
    letterSpacing: 1.8,
    textTransform: "uppercase",
  },
  body: { paddingHorizontal: 30, paddingTop: 14 },
  card: {
    backgroundColor: "#ffffff",
    borderWidth: 0.5,
    borderColor: BORDER,
    borderRadius: 12,
    padding: 12,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 7,
  },
  sectionHeader: {
    fontFamily: "Zodiak",
    fontSize: 11,
    fontWeight: "bold",
    color: NAVY,
    letterSpacing: 0.55,
    textTransform: "uppercase",
  },
  highlightBand: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#ffffff",
    borderWidth: 0.5,
    borderColor: BORDER,
    borderRadius: 15,
    paddingHorizontal: 18,
    paddingVertical: 11,
    marginBottom: 13,
  },
  bandLabel: {
    fontSize: 7,
    fontWeight: 700,
    color: AMBER_700,
    letterSpacing: 1.4,
    textTransform: "uppercase",
  },
  bandCustomer: {
    fontFamily: "Zodiak",
    fontSize: 14,
    fontWeight: "bold",
    color: NAVY,
    marginTop: 2,
  },
  bandUnit: {
    fontSize: 12,
    fontWeight: 500,
    color: SLATE_800,
    marginTop: 3,
  },
  infoRow: {
    flexDirection: "row",
    borderBottomWidth: 0.75,
    borderBottomColor: BORDER,
  },
  infoLabelCell: {
    width: "45%",
    paddingHorizontal: 11,
    paddingVertical: 7.5,
    backgroundColor: CELL_BG,
    borderRightWidth: 0.75,
    borderRightColor: BORDER,
    justifyContent: "center",
  },
  infoValueCell: {
    width: "55%",
    paddingHorizontal: 11,
    paddingVertical: 7.5,
    justifyContent: "center",
  },
  infoLabel: {
    fontSize: 9,
    color: SLATE_500,
    letterSpacing: 0.2,
    textTransform: "uppercase",
  },
  infoValue: {
    fontSize: 10,
    fontWeight: 600,
    color: NAVY,
    textAlign: "right",
  },
  cardsRow: { flexDirection: "row", gap: 18, marginBottom: 13 },
  cardsCol: { flex: 1 },
  cardsColWide: { flex: 1.2 },
  priceRow: {
    flexDirection: "row",
    borderBottomWidth: 0.75,
    borderBottomColor: BORDER,
  },
  priceLabelCell: {
    width: "50%",
    padding: 6,
    backgroundColor: CELL_BG,
    borderRightWidth: 0.75,
    borderRightColor: BORDER,
    justifyContent: "center",
  },
  priceValueCell: {
    width: "50%",
    padding: 6,
    justifyContent: "center",
  },
  priceLabel: {
    fontSize: 8.5,
    color: SLATE_500,
    textTransform: "uppercase",
  },
  priceValue: {
    fontSize: 9.5,
    fontWeight: 500,
    color: SLATE_800,
    textAlign: "right",
  },
  priceRowFinal: {
    flexDirection: "row",
    backgroundColor: CELL_BG,
    borderTopWidth: 0.75,
    borderTopColor: GOLD,
  },
  priceFinalLabelCell: {
    width: "50%",
    padding: 9,
    justifyContent: "center",
  },
  priceFinalValueCell: {
    width: "50%",
    padding: 9,
    justifyContent: "center",
  },
  priceFinalLabel: {
    fontSize: 9,
    fontWeight: 700,
    color: NAVY,
    letterSpacing: 1.4,
    textTransform: "uppercase",
  },
  priceFinalValue: {
    fontSize: 11,
    fontWeight: 700,
    color: NAVY,
    textAlign: "right",
  },
  tableHeaderRow: {
    flexDirection: "row",
    backgroundColor: CELL_BG,
    borderBottomWidth: 1.2,
    borderBottomColor: AMBER_500,
  },
  th: {
    padding: 6,
    fontSize: 7,
    fontWeight: 700,
    color: NAVY,
    textTransform: "uppercase",
  },
  tableRow: { flexDirection: "row", alignItems: "center" },
  td: { paddingHorizontal: 6, paddingVertical: 3.8, fontSize: 8 },
  ellipsisRow: {
    backgroundColor: CELL_BG,
    borderTopWidth: 0.75,
    borderTopColor: ROW_LINE,
    borderBottomWidth: 0.75,
    borderBottomColor: ROW_LINE,
  },
  ellipsisText: {
    padding: 6,
    fontSize: 7.5,
    color: SLATE_400,
    textAlign: "center",
  },
  pinnedSummary: {
    marginTop: "auto",
    paddingTop: 9,
    borderTopWidth: 0.75,
    borderTopColor: ROW_LINE,
    gap: 6,
  },
  pinnedSummaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  pinnedSummaryLabel: {
    fontSize: 7.5,
    color: SLATE_500,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  pinnedSummaryValue: { fontSize: 10, fontWeight: 700, color: SLATE_800 },
  // Ek İşler — kompakt tek satır kart (referansta bu blok yok; tek sayfayı
  // korumak için minimum dikey yer kaplar).
  extraCard: {
    backgroundColor: "#ffffff",
    borderWidth: 0.5,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  extraTitle: {
    fontFamily: "Zodiak",
    fontSize: 9.5,
    fontWeight: "bold",
    color: NAVY,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  extraItems: { flexDirection: "row", gap: 20, alignItems: "baseline" },
  extraItem: { flexDirection: "row", alignItems: "baseline", gap: 5 },
  extraLabel: {
    fontSize: 7.5,
    color: SLATE_500,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  extraValue: { fontSize: 9.5, fontWeight: 700, color: NAVY },
  footer: {
    position: "absolute",
    bottom: 18,
    left: 30,
    right: 30,
    textAlign: "center",
    fontSize: 8,
    color: SLATE_500,
    borderTopWidth: 1,
    borderTopColor: GOLD,
    paddingTop: 9,
  },
});

const STATUS_ROW_COLOR: Record<InstallmentStatus, string> = {
  ODENDI: "#f9fdfb", // emerald-50 %30
  KISMI_ODENDI: "#fffdf5", // amber-50 (kısmi ödeme)
  KISMI_ODENDI_GECIKMIS: "#fff9fa", // gecikmiş ile aynı ton (kalanı vadesi geçmiş)
  GECIKMIS: "#fff9fa", // rose-50 %40
  BEKLIYOR: "#ffffff",
};

function fmtDate(d: Date) {
  return d.toLocaleDateString("tr-TR");
}

// Taksit/tahsilat tabloları için kısa tarih (gg.aa.yy) — yer kazandırır.
function fmtDateShort(d: Date) {
  return d.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

function fmtDateTime(d: Date) {
  return d.toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// react-pdf'in textTransform:"uppercase"'i Türkçe-duyarsız (i → I). Orijinal
// tasarım tarayıcıda lang="tr" ile doğru büyük harfe (i → İ) dönüşüyor; aynı
// sonucu bu yardımcıyla üretiyoruz. Stillerdeki textTransform kaldırıldı.
function trUp(s: string) {
  return s.toLocaleUpperCase("tr-TR");
}

function SectionHeader({ children }: { children: string }) {
  return (
    <View style={styles.sectionHeaderRow}>
      <Text style={styles.sectionHeader}>{trUp(children)}</Text>
    </View>
  );
}

// Taksit tutarının yazı ağırlığı duruma göre değişir (orijinal tasarım: ödendi
// = medium, gecikmiş = bold, bekliyor = normal) — bu, tablonun yumuşak/hafif
// görünmesini sağlar.
const AMOUNT_WEIGHT: Record<InstallmentStatus, 400 | 500 | 700> = {
  ODENDI: 500,
  KISMI_ODENDI: 500,
  KISMI_ODENDI_GECIKMIS: 700,
  GECIKMIS: 700,
  BEKLIYOR: 400,
};

function InstallmentRow({
  installment,
}: {
  installment: MusteriFisiData["installments"][number];
}) {
  // Durum sütunu kaldırıldı; ödendi/gecikmiş/bekliyor ayrımı satır zemin
  // tonuyla (STATUS_ROW_COLOR) ve tutar yazı ağırlığıyla korunuyor.
  return (
    <View
      style={[
        styles.tableRow,
        { backgroundColor: STATUS_ROW_COLOR[installment.status] },
      ]}
    >
      <Text style={[styles.td, { width: "14%" }]}>
        {String(installment.installmentNo).padStart(2, "0")}
      </Text>
      <Text style={[styles.td, { width: "43%" }]}>
        {fmtDateShort(installment.dueDate)}
      </Text>
      <Text
        style={[
          styles.td,
          { width: "43%", fontWeight: AMOUNT_WEIGHT[installment.status] },
        ]}
      >
        {formatEUR(installment.amountEur)}
      </Text>
    </View>
  );
}

function InstallmentsBlock({
  installments,
  maxRows,
}: {
  installments: MusteriFisiData["installments"];
  maxRows: number;
}) {
  const headCount = maxRows - 2;
  const isTruncated = installments.length > maxRows;
  const visibleHead = isTruncated
    ? installments.slice(0, headCount)
    : installments;
  const lastInstallment = isTruncated
    ? installments[installments.length - 1]
    : null;
  const hidden = isTruncated ? installments.slice(headCount, -1) : [];
  const hiddenTotal = hidden.reduce((sum, i) => sum + Number(i.amountEur), 0);

  return (
    <>
      <SectionHeader>Taksit Planı</SectionHeader>
      <View>
        <View style={styles.tableHeaderRow}>
          <Text style={[styles.th, { width: "14%" }]}>{trUp("No")}</Text>
          <Text style={[styles.th, { width: "43%" }]}>{trUp("Vade")}</Text>
          <Text style={[styles.th, { width: "43%" }]}>{trUp("Tutar")}</Text>
        </View>
        {installments.length === 0 ? (
          <View style={styles.tableRow}>
            <Text style={[styles.td, { width: "100%", textAlign: "center" }]}>
              Taksit planı yok.
            </Text>
          </View>
        ) : (
          <>
            {visibleHead.map((inst) => (
              <InstallmentRow key={inst.installmentNo} installment={inst} />
            ))}
            {isTruncated && lastInstallment && (
              <>
                <View style={styles.ellipsisRow}>
                  <Text style={styles.ellipsisText}>
                    ... {hidden.length} Taksit Detayı Atlanmıştır (Toplam{" "}
                    {formatEUR(hiddenTotal)}) ...
                  </Text>
                </View>
                <InstallmentRow installment={lastInstallment} />
              </>
            )}
          </>
        )}
      </View>
    </>
  );
}

function CollectionsBlock({
  collections,
  cashCollected,
  bankCollected,
}: {
  collections: MusteriFisiData["collections"];
  cashCollected: number;
  bankCollected: number;
}) {
  return (
    <>
      <SectionHeader>Tahsilat Özeti</SectionHeader>
      <View>
        <View style={styles.tableHeaderRow}>
          <Text style={[styles.th, { width: "22%" }]}>{trUp("Tarih")}</Text>
          <Text style={[styles.th, { width: "56%" }]}>{trUp("Tutar")}</Text>
          <Text style={[styles.th, { width: "22%", textAlign: "right" }]}>
            {trUp("Tür")}
          </Text>
        </View>
        {collections.length === 0 ? (
          <View style={styles.tableRow}>
            <Text style={[styles.td, { width: "100%", textAlign: "center" }]}>
              Henüz tahsilat yok.
            </Text>
          </View>
        ) : (
          collections.map((c, i) => (
            <View key={i} style={styles.tableRow}>
              <Text style={[styles.td, { width: "22%" }]}>
                {fmtDateShort(c.collectionDate)}
              </Text>
              <Text style={[styles.td, { width: "56%", fontWeight: 500 }]}>
                {collectionAmountLabel(c)}
              </Text>
              <Text
                style={[
                  styles.td,
                  { width: "22%", textAlign: "right", color: SLATE_500 },
                ]}
              >
                {c.paymentMethod === "BANKA" ? "Banka" : "Nakit"}
              </Text>
            </View>
          ))
        )}
      </View>
      {/* marginTop: "auto" bu bloğu kartın (bölümün) en altına sabitler. */}
      <View style={styles.pinnedSummary}>
        <View style={styles.pinnedSummaryRow}>
          <Text style={styles.pinnedSummaryLabel}>{trUp("Nakit Tahsilat")}</Text>
          <Text style={styles.pinnedSummaryValue}>
            {formatEUR(cashCollected)}
          </Text>
        </View>
        <View style={styles.pinnedSummaryRow}>
          <Text style={styles.pinnedSummaryLabel}>
            {trUp("Banka Transferi")}
          </Text>
          <Text style={styles.pinnedSummaryValue}>
            {formatEUR(bankCollected)}
          </Text>
        </View>
      </View>
    </>
  );
}

const CURRENCY_DISPLAY: Record<string, string> = {
  TRY: "TL",
  USD: "USD",
  GBP: "GBP",
  RUB: "RUB",
};

function formatOriginalAmount(amount: number | string, currency: string) {
  const n = typeof amount === "string" ? Number(amount) : amount;
  const formatted = new Intl.NumberFormat("tr-TR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(n));
  return `${formatted} ${CURRENCY_DISPLAY[currency] ?? currency}`;
}

function collectionAmountLabel(c: { amountEur: string; originalAmount: string; originalCurrency: string }) {
  if (c.originalCurrency === "EUR") {
    return formatEUR(c.amountEur);
  }
  return `${formatOriginalAmount(c.originalAmount, c.originalCurrency)} = ${formatEUR(c.amountEur)}`;
}

export type LogoImage = { data: Buffer; format: "png" | "jpg" } | null;

export type MusteriFisiData = {
  company: { name: string; logo: LogoImage };
  project: { name: string };
  apartment: {
    unitNo: string;
    type: string;
    floor: number;
    areaM2: string;
    orientation: string | null;
  };
  customer: { name: string; nationality: string | null };
  contractDate: Date;
  listPriceEur: string;
  companyDiscountEur: string;
  agentCommissionDiscountEur: string;
  salePriceEur: string;
  installments: {
    installmentNo: number;
    dueDate: Date;
    amountEur: string;
    status: InstallmentStatus;
  }[];
  collections: {
    collectionDate: Date;
    amountEur: string;
    originalAmount: string;
    originalCurrency: string;
    paymentMethod: "BANKA" | "NAKIT";
  }[];
  totalCollected: number;
  remainingBalance: number;
  overdueAmount: number;
  extraWorksAmountEur: number;
  extraWorksCollected: number;
  extraWorksRemaining: number;
  generatedAt: Date;
};

export function MusteriFisiDocument({ data }: { data: MusteriFisiData }) {
  const totalDiscount =
    Number(data.companyDiscountEur) + Number(data.agentCommissionDiscountEur);

  // Müşteri adı, proje ve daire no üstteki vurgulu bantta gösterildiği için
  // burada tekrarlanmaz.
  const infoFields: [string, string][] = [
    ["Sözleşme Tarihi", fmtDate(data.contractDate)],
    ["Cephe", data.apartment.orientation ?? "—"],
    ["Daire Tipi", data.apartment.type],
    ["Kat", String(data.apartment.floor)],
    ["M²", data.apartment.areaM2],
  ];

  const cashCollected = data.collections
    .filter((c) => c.paymentMethod === "NAKIT")
    .reduce((sum, c) => sum + Number(c.amountEur), 0);
  const bankCollected = data.collections
    .filter((c) => c.paymentMethod === "BANKA")
    .reduce((sum, c) => sum + Number(c.amountEur), 0);

  // Ek İşler kartı sayfada yer kapladığında taksit satır bütçesi düşürülür
  // ki belge tek sayfada kalsın.
  const maxInstallmentRows =
    data.extraWorksAmountEur > 0
      ? MAX_INSTALLMENT_ROWS - EXTRA_WORKS_ROW_COST
      : MAX_INSTALLMENT_ROWS;

  return (
    <Document>
      {/* Sabit A4 sayfa (595×842pt). İçerik dikey bütçeye göre (lineHeight +
          taksit satır kısıtı) A4'e sığacak biçimde ayarlandığından tek temiz
          A4 sayfa üretir. wrap=false KULLANMIYORUZ — o, sayfayı içerik boyutuna
          küçültüp/büyütüp standart A4'ten çıkarıyordu. */}
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            {data.company.logo && (
              <View style={styles.logoWrap}>
                {/* eslint-disable-next-line jsx-a11y/alt-text -- this is @react-pdf/renderer's Image (PDF primitive), not an HTML <img> */}
                <Image src={data.company.logo} style={styles.logo} />
              </View>
            )}
            <Text style={styles.companyName}>{trUp(data.company.name)}</Text>
          </View>
          <View>
            <Text style={styles.requestDateLabel}>{trUp("Talep Tarihi")}</Text>
            <Text style={styles.requestDateValue}>
              {fmtDateTime(data.generatedAt)}
            </Text>
          </View>
        </View>

        <View style={styles.titleWrap}>
          <View style={styles.titleInnerLine} />
          <Text style={styles.title}>{trUp("Müşteri Bilgilendirme Formu")}</Text>
        </View>

        <View style={styles.body}>
          <View style={styles.highlightBand}>
            <View>
              <Text style={styles.bandLabel}>{trUp("Müşteri")}</Text>
              <Text style={styles.bandCustomer}>{data.customer.name}</Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={styles.bandLabel}>{trUp("Proje & Daire")}</Text>
              <Text style={styles.bandUnit}>
                {data.project.name} — Daire {data.apartment.unitNo}
              </Text>
            </View>
          </View>

          <View style={[styles.card, { marginBottom: 13 }]}>
            <SectionHeader>Daire ve Sözleşme Bilgileri</SectionHeader>
            <View>
              {infoFields.map(([label, value], i) => (
                <View
                  key={label}
                  style={[
                    styles.infoRow,
                    i === infoFields.length - 1 ? { borderBottomWidth: 0 } : {},
                  ]}
                >
                  <View style={styles.infoLabelCell}>
                    <Text style={styles.infoLabel}>{trUp(label)}</Text>
                  </View>
                  <View style={styles.infoValueCell}>
                    <Text style={styles.infoValue}>{value}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.cardsRow}>
            <View style={[styles.card, styles.cardsCol]}>
              <SectionHeader>Fiyat Bilgileri</SectionHeader>
              <View>
                <View style={styles.priceRow}>
                  <View style={styles.priceLabelCell}>
                    <Text style={styles.priceLabel}>{trUp("Liste Fiyatı")}</Text>
                  </View>
                  <View style={styles.priceValueCell}>
                    <Text style={styles.priceValue}>
                      {formatEUR(data.listPriceEur)}
                    </Text>
                  </View>
                </View>
                <View style={styles.priceRow}>
                  <View style={styles.priceLabelCell}>
                    <Text style={styles.priceLabel}>{trUp("İndirim")}</Text>
                  </View>
                  <View style={styles.priceValueCell}>
                    <Text style={[styles.priceValue, { color: ROSE_600 }]}>
                      - {formatEUR(totalDiscount)}
                    </Text>
                  </View>
                </View>
                <View style={styles.priceRowFinal}>
                  <View style={styles.priceFinalLabelCell}>
                    <Text style={styles.priceFinalLabel}>
                      {trUp("Satış Fiyatı")}
                    </Text>
                  </View>
                  <View style={styles.priceFinalValueCell}>
                    <Text style={styles.priceFinalValue}>
                      {formatEUR(data.salePriceEur)}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
            <View style={[styles.card, styles.cardsCol]}>
              <SectionHeader>Tahsilat Bilgisi</SectionHeader>
              {/* Format Fiyat Bilgileri ile birebir aynı: iki normal satır +
                  altın üst çizgili kalın "final" satır (Kalan Borç). */}
              <View>
                <View style={styles.priceRow}>
                  <View style={styles.priceLabelCell}>
                    <Text style={styles.priceLabel}>{trUp("Toplam Tahsilat")}</Text>
                  </View>
                  <View style={styles.priceValueCell}>
                    <Text style={styles.priceValue}>
                      {formatEUR(data.totalCollected)}
                    </Text>
                  </View>
                </View>
                <View style={styles.priceRow}>
                  <View style={styles.priceLabelCell}>
                    <Text style={styles.priceLabel}>
                      {trUp("Vadesi Geçmiş Borç")}
                    </Text>
                  </View>
                  <View style={styles.priceValueCell}>
                    <Text style={[styles.priceValue, { color: ROSE_600 }]}>
                      {formatEUR(data.overdueAmount)}
                    </Text>
                  </View>
                </View>
                <View style={styles.priceRowFinal}>
                  <View style={styles.priceFinalLabelCell}>
                    <Text style={styles.priceFinalLabel}>{trUp("Kalan Borç")}</Text>
                  </View>
                  <View style={styles.priceFinalValueCell}>
                    <Text style={styles.priceFinalValue}>
                      {formatEUR(data.remainingBalance)}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          </View>

          <View style={styles.cardsRow}>
            <View style={[styles.card, styles.cardsColWide]}>
              <InstallmentsBlock
                installments={data.installments}
                maxRows={maxInstallmentRows}
              />
            </View>
            <View style={[styles.card, styles.cardsCol]}>
              <CollectionsBlock
                collections={data.collections}
                cashCollected={cashCollected}
                bankCollected={bankCollected}
              />
            </View>
          </View>

          {data.extraWorksAmountEur > 0 && (
            <View style={styles.extraCard}>
              <Text style={styles.extraTitle}>{trUp("Ek İşler")}</Text>
              <View style={styles.extraItems}>
                <View style={styles.extraItem}>
                  <Text style={styles.extraLabel}>{trUp("Tutar")}</Text>
                  <Text style={styles.extraValue}>
                    {formatEUR(data.extraWorksAmountEur)}
                  </Text>
                </View>
                <View style={styles.extraItem}>
                  <Text style={styles.extraLabel}>{trUp("Tahsil Edilen")}</Text>
                  <Text style={styles.extraValue}>
                    {formatEUR(data.extraWorksCollected)}
                  </Text>
                </View>
                <View style={styles.extraItem}>
                  <Text style={styles.extraLabel}>{trUp("Kalan")}</Text>
                  <Text style={styles.extraValue}>
                    {formatEUR(data.extraWorksRemaining)}
                  </Text>
                </View>
              </View>
            </View>
          )}
        </View>

        <Text style={styles.footer}>
          Oluşturulma Tarihi: {fmtDate(data.generatedAt)} — Bu belge bilgi
          amaçlıdır.
        </Text>
      </Page>
    </Document>
  );
}
