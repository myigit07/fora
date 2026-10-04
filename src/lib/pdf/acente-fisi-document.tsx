import {
  Document,
  Page,
  View,
  Text,
  Image,
  StyleSheet,
} from "@react-pdf/renderer";
import { formatEUR } from "@/lib/format";
import { EUR, formatMoney, formatMoneyPairText } from "@/lib/money";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { formatPhoneForDisplay } from "@/lib/phone";
import { registerPdfFonts } from "./fonts";

registerPdfFonts();

// Shared logo-image shape for the PDF document family (decoded bytes + format).
export type LogoImage = { data: Buffer; format: "png" | "jpg" } | null;

// Same navy/gold "luxury" palette as the customer-facing Müşteri Fişi so the
// documents read as one family (see sozlesme-fisi-document.tsx).
const NAVY = "#0f172a";
const GOLD = "#d4af37";
const AMBER_500 = "#f59e0b";
const AMBER_700 = "#b45309";
const BORDER = "#e2e8f0";
const ROW_LINE = "#f1f5f9";
const PAGE_BG = "#f8fafc";
const CELL_BG = "#f8fafc";
const SLATE_800 = "#1e293b";
const SLATE_500 = "#64748b";
const SLATE_400 = "#94a3b8";
const SLATE_300 = "#cbd5e1";
const ROSE_600 = "#e11d48";
const ROSE_50 = "#fff1f2";
const EMERALD_700 = "#047857";

const styles = StyleSheet.create({
  page: {
    fontFamily: "Jakarta",
    fontSize: 8,
    lineHeight: 1.1,
    color: SLATE_800,
    backgroundColor: PAGE_BG,
    paddingTop: 0,
    paddingBottom: 30,
    paddingHorizontal: 0,
  },
  header: {
    backgroundColor: NAVY,
    color: "#ffffff",
    paddingHorizontal: 28,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 3,
    borderBottomColor: GOLD,
  },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoWrap: {
    width: 32,
    height: 32,
    borderRadius: 3,
    backgroundColor: GOLD,
    alignItems: "center",
    justifyContent: "center",
    padding: 5,
  },
  logo: { width: "100%", height: "100%", objectFit: "contain" },
  companyName: {
    fontFamily: "Zodiak",
    fontSize: 13,
    fontWeight: "bold",
    letterSpacing: 2,
    color: "#ffffff",
  },
  requestDateLabel: {
    fontSize: 6.5,
    color: SLATE_300,
    letterSpacing: 1.2,
    textAlign: "right",
  },
  requestDateValue: {
    fontSize: 6.5,
    color: SLATE_400,
    letterSpacing: 1.2,
    marginTop: 3,
    textAlign: "right",
  },
  titleWrap: {
    alignItems: "center",
    paddingVertical: 12,
    marginHorizontal: 28,
    borderBottomWidth: 1,
    borderBottomColor: GOLD,
  },
  title: {
    fontFamily: "Zodiak",
    fontSize: 16,
    color: NAVY,
    letterSpacing: 1.6,
  },
  body: { paddingHorizontal: 28, paddingTop: 12 },
  card: {
    backgroundColor: "#ffffff",
    borderWidth: 0.5,
    borderColor: BORDER,
    borderRadius: 10,
    padding: 11,
    marginBottom: 12,
  },
  sectionHeader: {
    fontFamily: "Zodiak",
    fontSize: 10,
    fontWeight: "bold",
    color: NAVY,
    letterSpacing: 0.5,
    marginBottom: 7,
  },
  // Acente bilgileri — iki sütunlu etiket/değer ızgarası.
  infoGrid: { flexDirection: "row", flexWrap: "wrap" },
  infoItem: {
    width: "33.33%",
    flexDirection: "row",
    paddingVertical: 4,
    paddingRight: 10,
  },
  infoLabel: {
    width: "42%",
    fontSize: 8,
    color: SLATE_500,
  },
  infoValue: {
    width: "58%",
    fontSize: 8.5,
    fontWeight: 600,
    color: NAVY,
  },
  tableHeaderRow: {
    flexDirection: "row",
    backgroundColor: CELL_BG,
    borderBottomWidth: 1.2,
    borderBottomColor: AMBER_500,
  },
  th: {
    paddingHorizontal: 4,
    paddingVertical: 5,
    fontSize: 6.8,
    fontWeight: 700,
    color: NAVY,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 0.5,
    borderBottomColor: ROW_LINE,
  },
  td: { paddingHorizontal: 4, paddingVertical: 4, fontSize: 7.2 },
  totalRow: {
    flexDirection: "row",
    backgroundColor: CELL_BG,
    borderTopWidth: 1,
    borderTopColor: GOLD,
  },
  totalCell: {
    paddingHorizontal: 4,
    paddingVertical: 5,
    fontSize: 7.4,
    fontWeight: 700,
    color: NAVY,
  },
  overdueBadge: {
    marginTop: 2,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: ROSE_50,
    borderRadius: 3,
    paddingHorizontal: 3,
    paddingVertical: 1,
  },
  overdueDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: ROSE_600,
  },
  overdueText: { fontSize: 6, color: ROSE_600, fontWeight: 700 },
  rate: { color: SLATE_500, fontWeight: 400 },
  cancelledTag: { fontSize: 6, color: ROSE_600, fontWeight: 700 },
  filterNote: { fontSize: 6.8, color: SLATE_500, marginTop: 5 },
  // İmza kutuları.
  signatureRow: {
    flexDirection: "row",
    gap: 28,
    marginTop: 22,
  },
  signatureBox: {
    flex: 1,
    borderWidth: 0.75,
    borderColor: SLATE_300,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    minHeight: 90,
  },
  signatureLabel: {
    fontSize: 7,
    fontWeight: 700,
    color: AMBER_700,
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  signatureName: {
    fontFamily: "Zodiak",
    fontSize: 11,
    fontWeight: "bold",
    color: NAVY,
  },
  signatureLine: {
    marginTop: "auto",
    borderTopWidth: 0.75,
    borderTopColor: SLATE_400,
    paddingTop: 4,
    fontSize: 6.5,
    color: SLATE_500,
  },
  footer: {
    position: "absolute",
    bottom: 14,
    left: 28,
    right: 28,
    textAlign: "center",
    fontSize: 7,
    color: SLATE_500,
    borderTopWidth: 1,
    borderTopColor: GOLD,
    paddingTop: 7,
  },
});

function trUp(s: string) {
  return s.toLocaleUpperCase("tr-TR");
}

function fmtDate(d: Date) {
  return d.toLocaleDateString("tr-TR");
}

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

function fmtRate(rate: number) {
  return `%${(rate * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`;
}

export type AcenteFisiSale = {
  projectName: string;
  unitNo: string;
  contractDate: Date;
  customerName: string;
  apartmentType: string;
  salePriceEur: number;
  collectedEur: number;
  overdueEur: number;
  remainingCollectionEur: number;
  commissionAmountEur: number;
  commissionRate: number;
  commissionPaidEur: number;
  commissionRemainingEur: number;
  // Çoklu para birimi: satırlar SÖZLEŞME biriminde + altında küçük "(€ …)";
  // TOPLAM satırı EUR (farklı birimler toplanmaz). EUR sözleşmede eski EUR değerleri.
  currency: string;
  salePrice: number;
  collected: number;
  overdue: number;
  remainingCollection: number;
  commissionAmount: number;
  commissionPaid: number;
  commissionRemaining: number;
};

// Satır tutarı: EUR sözleşmede eskisi gibi EUR; diğerlerinde sözleşme birimi +
// alt satırda soluk EUR karşılığı.
function RowAmount({
  currency,
  value,
  eur,
}: {
  currency: string;
  value: number;
  eur: number;
}) {
  if (currency === EUR) return <>{formatEUR(eur)}</>;
  return (
    <>
      {formatMoney(value, currency)}
      <Text style={{ fontSize: 6, color: SLATE_500 }}>{"\n"}({formatEUR(eur)})</Text>
    </>
  );
}

export type AcenteFisiData = {
  company: { name: string; logo: LogoImage };
  agent: {
    firmName: string | null;
    name: string;
    taxNo: string | null;
    phone: string | null;
    email: string | null;
    legalAddress: string | null;
  };
  // Signature-box names: left = company, right = agent owner.
  firmaSignatureName: string;
  acenteSignatureName: string;
  sales: AcenteFisiSale[];
  // "Komisyon Ödemeleri" — ekranda süzülen satırlar (iptal edilmiş sözleşmeler
  // dahil, etiketli). Toplam satırı YOK (üstteki toplamlarla çelişmesin).
  payments: AcenteFisiPayment[];
  /** Ekranda seçili filtrelerin kısa notu; filtre yoksa null (not basılmaz). */
  paymentFilterNote: string | null;
  generatedAt: Date;
};

export type AcenteFisiPayment = {
  paymentDate: Date;
  projectName: string;
  unitNo: string;
  customerName: string;
  originalAmount: number;
  originalCurrency: string;
  amountEur: number;
  paymentMethod: "BANKA" | "NAKIT";
  cancelled: boolean;
};

// Komisyon Ödemeleri sütunları (toplam = 100%).
const PAY_COLS = {
  tarih: "12%",
  daire: "30%",
  musteri: "26%",
  tutar: "18%",
  yontem: "14%",
} as const;

// Column widths (sum = 100%).
const COLS = {
  proje: "11%",
  daire: "6%",
  tarih: "7%",
  musteri: "12%",
  tip: "6%",
  satis: "10%",
  tahsilat: "11%",
  kalanTahsilat: "10%",
  komisyon: "12%",
  odenen: "8%",
  kalan: "7%",
} as const;

export function AcenteFisiDocument({ data }: { data: AcenteFisiData }) {
  const totals = data.sales.reduce(
    (acc, s) => ({
      sale: acc.sale + s.salePriceEur,
      commission: acc.commission + s.commissionAmountEur,
      paid: acc.paid + s.commissionPaidEur,
      remaining: acc.remaining + s.commissionRemainingEur,
    }),
    { sale: 0, commission: 0, paid: 0, remaining: 0 }
  );

  const info: [string, string][] = [
    ["Acente Ünvanı", data.agent.firmName || "—"],
    ["Acente Sahibi", data.agent.name],
    ["Vergi No", data.agent.taxNo || "—"],
    ["Telefon", formatPhoneForDisplay(data.agent.phone) || "—"],
    ["E-posta", data.agent.email || "—"],
    ["Adres", data.agent.legalAddress || "—"],
  ];

  return (
    <Document>
      <Page size="A4" orientation="landscape" style={styles.page}>
        <View style={styles.header} fixed>
          <View style={styles.headerLeft}>
            {data.company.logo && (
              <View style={styles.logoWrap}>
                {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf Image */}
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
          <Text style={styles.title}>{trUp("Acente Bilgilendirme Formu")}</Text>
        </View>

        <View style={styles.body}>
          <View style={styles.card}>
            <Text style={styles.sectionHeader}>{trUp("Acente Bilgileri")}</Text>
            <View style={styles.infoGrid}>
              {info.map(([label, value]) => (
                <View key={label} style={styles.infoItem}>
                  <Text style={styles.infoLabel}>{label}</Text>
                  <Text style={styles.infoValue}>{value}</Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionHeader}>{trUp("Satış Bilgileri")}</Text>
            <View style={styles.tableHeaderRow} fixed>
              <Text style={[styles.th, { width: COLS.proje }]}>Proje Adı</Text>
              <Text style={[styles.th, { width: COLS.daire }]}>Daire No</Text>
              <Text style={[styles.th, { width: COLS.tarih }]}>Söz. Tarihi</Text>
              <Text style={[styles.th, { width: COLS.musteri }]}>Müşteri Adı</Text>
              <Text style={[styles.th, { width: COLS.tip }]}>Tip</Text>
              <Text style={[styles.th, { width: COLS.satis }]}>Satış Fiyatı</Text>
              <Text style={[styles.th, { width: COLS.tahsilat }]}>Tahsilat</Text>
              <Text style={[styles.th, { width: COLS.kalanTahsilat }]}>
                Kalan Tahsilat
              </Text>
              <Text style={[styles.th, { width: COLS.komisyon }]}>
                Komisyon Tutarı
              </Text>
              <Text style={[styles.th, { width: COLS.odenen }]}>Ödenen Kom.</Text>
              <Text style={[styles.th, { width: COLS.kalan }]}>Kalan Kom.</Text>
            </View>

            {data.sales.length === 0 ? (
              <View style={styles.tableRow}>
                <Text
                  style={[styles.td, { width: "100%", textAlign: "center", color: SLATE_500 }]}
                >
                  Bu acenteye ait aktif satış bulunmuyor.
                </Text>
              </View>
            ) : (
              data.sales.map((s, i) => (
                <View key={i} style={styles.tableRow} wrap={false}>
                  <Text style={[styles.td, { width: COLS.proje }]}>
                    {s.projectName}
                  </Text>
                  <Text style={[styles.td, { width: COLS.daire }]}>{s.unitNo}</Text>
                  <Text style={[styles.td, { width: COLS.tarih }]}>
                    {fmtDateShort(s.contractDate)}
                  </Text>
                  <Text style={[styles.td, { width: COLS.musteri }]}>
                    {s.customerName}
                  </Text>
                  <Text style={[styles.td, { width: COLS.tip }]}>
                    {s.apartmentType}
                  </Text>
                  <Text style={[styles.td, { width: COLS.satis }]}>
                    <RowAmount currency={s.currency} value={s.salePrice} eur={s.salePriceEur} />
                  </Text>
                  <View style={[styles.td, { width: COLS.tahsilat }]}>
                    <Text>
                      <RowAmount currency={s.currency} value={s.collected} eur={s.collectedEur} />
                    </Text>
                    {s.overdueEur > 0 && (
                      <View style={styles.overdueBadge}>
                        <View style={styles.overdueDot} />
                        <Text style={styles.overdueText}>
                          Vadesi geçmiş:{" "}
                          {s.currency === EUR
                            ? formatEUR(s.overdueEur)
                            : formatMoney(s.overdue, s.currency)}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.td, { width: COLS.kalanTahsilat }]}>
                    <RowAmount
                      currency={s.currency}
                      value={s.remainingCollection}
                      eur={s.remainingCollectionEur}
                    />
                  </Text>
                  <Text style={[styles.td, { width: COLS.komisyon }]}>
                    {s.currency === EUR
                      ? formatEUR(s.commissionAmountEur)
                      : formatMoney(s.commissionAmount, s.currency)}{" "}
                    <Text style={styles.rate}>({fmtRate(s.commissionRate)})</Text>
                    {s.currency !== EUR && (
                      <Text style={{ fontSize: 6, color: SLATE_500 }}>
                        {"\n"}({formatEUR(s.commissionAmountEur)})
                      </Text>
                    )}
                  </Text>
                  <Text style={[styles.td, { width: COLS.odenen }]}>
                    <RowAmount currency={s.currency} value={s.commissionPaid} eur={s.commissionPaidEur} />
                  </Text>
                  <Text
                    style={[
                      styles.td,
                      {
                        width: COLS.kalan,
                        color: s.commissionRemainingEur > 0.01 ? ROSE_600 : EMERALD_700,
                      },
                    ]}
                  >
                    <RowAmount
                      currency={s.currency}
                      value={s.commissionRemaining}
                      eur={s.commissionRemainingEur}
                    />
                  </Text>
                </View>
              ))
            )}

            {data.sales.length > 0 && (
              <View style={styles.totalRow} wrap={false}>
                <Text
                  style={[
                    styles.totalCell,
                    {
                      width: `${
                        parseFloat(COLS.proje) +
                        parseFloat(COLS.daire) +
                        parseFloat(COLS.tarih) +
                        parseFloat(COLS.musteri) +
                        parseFloat(COLS.tip)
                      }%`,
                    },
                  ]}
                >
                  TOPLAM
                </Text>
                <Text style={[styles.totalCell, { width: COLS.satis }]}>
                  {formatEUR(totals.sale)}
                </Text>
                <Text style={[styles.totalCell, { width: COLS.tahsilat }]} />
                <Text style={[styles.totalCell, { width: COLS.kalanTahsilat }]} />
                <Text style={[styles.totalCell, { width: COLS.komisyon }]}>
                  {formatEUR(totals.commission)}
                </Text>
                <Text style={[styles.totalCell, { width: COLS.odenen }]}>
                  {formatEUR(totals.paid)}
                </Text>
                <Text style={[styles.totalCell, { width: COLS.kalan }]}>
                  {formatEUR(totals.remaining)}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionHeader}>{trUp("Komisyon Ödemeleri")}</Text>
            <View style={styles.tableHeaderRow}>
              <Text style={[styles.th, { width: PAY_COLS.tarih }]}>Tarih</Text>
              <Text style={[styles.th, { width: PAY_COLS.daire }]}>Proje / Daire</Text>
              <Text style={[styles.th, { width: PAY_COLS.musteri }]}>Müşteri</Text>
              <Text style={[styles.th, { width: PAY_COLS.tutar }]}>Tutar</Text>
              <Text style={[styles.th, { width: PAY_COLS.yontem }]}>Ödeme Yöntemi</Text>
            </View>
            {data.payments.length === 0 ? (
              <View style={styles.tableRow}>
                <Text style={[styles.td, { width: "100%", textAlign: "center", color: SLATE_500 }]}>
                  {data.paymentFilterNote
                    ? "Seçilen filtrelere uyan komisyon ödemesi bulunmuyor."
                    : "Bu acenteye yapılmış komisyon ödemesi bulunmuyor."}
                </Text>
              </View>
            ) : (
              data.payments.map((p, i) => (
                <View key={i} style={styles.tableRow} wrap={false}>
                  <Text style={[styles.td, { width: PAY_COLS.tarih }]}>{fmtDate(p.paymentDate)}</Text>
                  <View style={[styles.td, { width: PAY_COLS.daire }]}>
                    <Text>
                      {p.projectName} — {p.unitNo}
                    </Text>
                    {p.cancelled && <Text style={styles.cancelledTag}>İptal edilmiş sözleşme</Text>}
                  </View>
                  <Text style={[styles.td, { width: PAY_COLS.musteri }]}>{p.customerName}</Text>
                  {/* Gerçekte ödenen tutar + birim; EUR dışıysa alt satırda (€ …). */}
                  <Text style={[styles.td, { width: PAY_COLS.tutar }]}>
                    {formatMoneyPairText(p.originalAmount, p.originalCurrency, p.amountEur, EUR)}
                  </Text>
                  <Text style={[styles.td, { width: PAY_COLS.yontem }]}>
                    {PAYMENT_METHOD_LABELS[p.paymentMethod] ?? p.paymentMethod}
                  </Text>
                </View>
              ))
            )}
            {data.paymentFilterNote && (
              <Text style={styles.filterNote}>{data.paymentFilterNote}</Text>
            )}
          </View>

          <View style={styles.signatureRow} wrap={false}>
            <View style={styles.signatureBox}>
              <Text style={styles.signatureLabel}>{trUp("Firma")}</Text>
              <Text style={styles.signatureName}>{data.firmaSignatureName}</Text>
              <Text style={styles.signatureLine}>{trUp("Kaşe / İmza")}</Text>
            </View>
            <View style={styles.signatureBox}>
              <Text style={styles.signatureLabel}>{trUp("Acente")}</Text>
              <Text style={styles.signatureName}>{data.acenteSignatureName}</Text>
              <Text style={styles.signatureLine}>{trUp("Kaşe / İmza")}</Text>
            </View>
          </View>
        </View>

        <Text style={styles.footer} fixed>
          Oluşturulma Tarihi: {fmtDate(data.generatedAt)} — Bu belge bilgi amaçlıdır.
        </Text>
      </Page>
    </Document>
  );
}
