import { Document, Page, View, Text, Image, StyleSheet } from "@react-pdf/renderer";
import { formatEUR } from "@/lib/format";
import type { InstallmentStatus } from "@/lib/installment-status";
import { registerPdfFonts } from "./fonts";

registerPdfFonts();

const NAVY = "#1a2744";
const GOLD = "#c9a84c";
const BORDER = "#d9dde3";

// Tek sayfa hedefi: taksit tablosu satır bütçesini aşarsa kısaltılır
// (ilk satırlar + ara toplamlı "..." satırı + son taksit). Tahsilat listesi
// hiçbir zaman kısaltılmaz. Ek İşler bloğu gibi ilave bloklar sayfaya
// girdiğinde satır bütçesi azaltılır (MusteriFisiDocument içinde hesaplanır).
const MAX_INSTALLMENT_ROWS = 14;
const EXTRA_WORKS_ROW_COST = 3;

const styles = StyleSheet.create({
  page: {
    fontFamily: "Roboto",
    fontSize: 9,
    color: "#1f2430",
    paddingTop: 0,
    paddingBottom: 40,
    paddingHorizontal: 0,
  },
  header: {
    backgroundColor: NAVY,
    color: "#ffffff",
    paddingHorizontal: 28,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  logoWrap: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: GOLD,
    alignItems: "center",
    justifyContent: "center",
    padding: 5,
  },
  logo: { width: "100%", height: "100%", objectFit: "contain" },
  headerRight: { alignItems: "flex-end" },
  companyName: { fontSize: 13, fontWeight: "bold" },
  requestDate: { fontSize: 6.5, color: "#c8cfdd", marginTop: 3 },
  titleWrap: {
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: GOLD,
  },
  title: { fontSize: 15, fontWeight: "bold", color: NAVY, letterSpacing: 1.2 },
  body: { paddingHorizontal: 28, paddingTop: 14 },
  block: { marginBottom: 14 },
  blockTitle: {
    fontSize: 10,
    fontWeight: "bold",
    color: NAVY,
    marginBottom: 6,
  },
  highlightBand: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f7f8fa",
    borderLeftWidth: 3,
    borderLeftColor: GOLD,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 14,
  },
  highlightCustomer: { fontSize: 13, fontWeight: "bold", color: NAVY },
  highlightUnit: { fontSize: 11, fontWeight: "bold", color: NAVY },
  centeredTableWrap: { alignItems: "center" },
  infoTable: {
    width: "60%",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 2,
  },
  infoRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  infoLabelCell: {
    width: "45%",
    padding: 6,
    backgroundColor: "#f7f8fa",
    borderRightWidth: 1,
    borderRightColor: BORDER,
  },
  infoValueCell: { width: "55%", padding: 6 },
  infoLabel: { fontSize: 8.5, color: "#5b6472" },
  infoValue: { fontSize: 8.5, fontWeight: "bold", textAlign: "right" },
  twoColBlocksRow: { flexDirection: "row", gap: 16, marginBottom: 14 },
  twoColBlocksCol: { flex: 1 },
  sideTablesRow: {
    flexDirection: "row",
    gap: 16,
    marginBottom: 14,
    alignItems: "flex-start",
  },
  sideTablesCol: { flex: 1 },
  priceTable: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 2,
  },
  priceTableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  priceTableRowFinal: {
    flexDirection: "row",
    borderTopWidth: 1.5,
    borderTopColor: GOLD,
  },
  priceLabelCell: {
    width: "50%",
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: "#f7f8fa",
    borderRightWidth: 1,
    borderRightColor: BORDER,
    justifyContent: "center",
  },
  priceValueCell: {
    width: "50%",
    paddingHorizontal: 8,
    paddingVertical: 5,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  priceLabel: { fontSize: 8.5, color: "#5b6472" },
  priceValue: { fontSize: 9, fontWeight: "bold" },
  priceValueBold: { fontSize: 10.5, fontWeight: "bold", color: NAVY },
  table: { borderWidth: 1, borderColor: BORDER, borderRadius: 2 },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#f1f3f6",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  th: { padding: 5, fontSize: 8, fontWeight: "bold", color: NAVY },
  td: { padding: 5, fontSize: 8.5 },
  ellipsisRow: {
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    backgroundColor: "#f4f5f7",
  },
  ellipsisText: {
    padding: 4,
    fontSize: 8,
    color: "#5b6472",
    textAlign: "center",
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  summaryItem: { alignItems: "center" },
  summaryLabel: { fontSize: 8, color: "#5b6472", marginBottom: 2 },
  summaryValue: { fontSize: 10, fontWeight: "bold" },
  footer: {
    position: "absolute",
    bottom: 16,
    left: 28,
    right: 28,
    textAlign: "center",
    fontSize: 7.5,
    color: "#8a92a0",
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingTop: 6,
  },
});

const STATUS_ROW_COLOR: Record<InstallmentStatus, string> = {
  ODENDI: "#e5f4e9",
  GECIKMIS: "#fbe7e7",
  BEKLIYOR: "#f4f5f7",
};

const STATUS_LABEL: Record<InstallmentStatus, string> = {
  ODENDI: "Ödendi",
  GECIKMIS: "Gecikmiş",
  BEKLIYOR: "Bekliyor",
};

function fmtDate(d: Date) {
  return d.toLocaleDateString("tr-TR");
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

function InstallmentRow({
  installment,
}: {
  installment: MusteriFisiData["installments"][number];
}) {
  return (
    <View
      style={[
        styles.tableRow,
        { backgroundColor: STATUS_ROW_COLOR[installment.status] },
      ]}
    >
      <Text style={[styles.td, { width: "10%" }]}>
        {installment.installmentNo}
      </Text>
      <Text style={[styles.td, { width: "30%" }]}>
        {fmtDate(installment.dueDate)}
      </Text>
      <Text style={[styles.td, { width: "30%" }]}>
        {formatEUR(installment.amountEur)}
      </Text>
      <Text style={[styles.td, { width: "30%" }]}>
        {STATUS_LABEL[installment.status]}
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
      <Text style={styles.blockTitle}>TAKSİT PLANI</Text>
      <View style={styles.table}>
        <View style={styles.tableHeader}>
          <Text style={[styles.th, { width: "10%" }]}>#</Text>
          <Text style={[styles.th, { width: "30%" }]}>Vade Tarihi</Text>
          <Text style={[styles.th, { width: "30%" }]}>Taksit Tutarı</Text>
          <Text style={[styles.th, { width: "30%" }]}>Durum</Text>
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
                    ... ({hidden.length} taksit, {formatEUR(hiddenTotal)})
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
      <Text style={styles.blockTitle}>TAHSİLAT ÖZETİ</Text>
      <View style={styles.table}>
        <View style={styles.tableHeader}>
          <Text style={[styles.th, { width: "26%" }]}>Tarih</Text>
          <Text style={[styles.th, { width: "46%" }]}>Tutar</Text>
          <Text style={[styles.th, { width: "28%" }]}>Ödeme Yöntemi</Text>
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
              <Text style={[styles.td, { width: "26%" }]}>
                {fmtDate(c.collectionDate)}
              </Text>
              <Text style={[styles.td, { width: "46%" }]}>
                {collectionAmountLabel(c)}
              </Text>
              <Text style={[styles.td, { width: "28%" }]}>
                {c.paymentMethod === "BANKA" ? "Banka" : "Nakit"}
              </Text>
            </View>
          ))
        )}
      </View>
      {/* marginTop: "auto" bu satırı sütunun (bölümün) en altına sabitler. */}
      <View style={[styles.summaryRow, { marginTop: "auto" }]}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Toplam Nakit Tahsilat</Text>
          <Text style={styles.summaryValue}>{formatEUR(cashCollected)}</Text>
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Toplam Banka Tahsilatı</Text>
          <Text style={styles.summaryValue}>{formatEUR(bankCollected)}</Text>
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

  // Ek İşler bloğu sayfada yer kapladığında taksit satır bütçesi düşürülür
  // ki belge tek sayfada kalsın.
  const maxInstallmentRows =
    data.extraWorksAmountEur > 0
      ? MAX_INSTALLMENT_ROWS - EXTRA_WORKS_ROW_COST
      : MAX_INSTALLMENT_ROWS;

  const priceRows: {
    label: string;
    value: string;
    isFinal: boolean;
  }[] = [
    { label: "Liste Fiyatı", value: formatEUR(data.listPriceEur), isFinal: false },
    { label: "İndirim Tutarı", value: formatEUR(totalDiscount), isFinal: false },
    { label: "Satış Fiyatı", value: formatEUR(data.salePriceEur), isFinal: true },
  ];

  const collectionInfoRows: [string, string][] = [
    ["Toplam Tahsilat", formatEUR(data.totalCollected)],
    ["Vadesi Geçmiş Borç", formatEUR(data.overdueAmount)],
    ["Kalan Borç", formatEUR(data.remainingBalance)],
  ];

  return (
    <Document>
      {/* wrap=false: içerik ne olursa olsun ikinci sayfa oluşmaz (taşan birkaç
          punto boşluk yüzünden bomboş ikinci sayfa gelmesini de engeller). */}
      <Page size="A4" style={styles.page} wrap={false}>
        <View style={styles.header}>
          {data.company.logo ? (
            <View style={styles.logoWrap}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- this is @react-pdf/renderer's Image (PDF primitive), not an HTML <img> */}
              <Image src={data.company.logo} style={styles.logo} />
            </View>
          ) : (
            <View />
          )}
          <View style={styles.headerRight}>
            <Text style={styles.companyName}>{data.company.name}</Text>
            <Text style={styles.requestDate}>
              Talep Tarihi: {fmtDateTime(data.generatedAt)}
            </Text>
          </View>
        </View>

        <View style={styles.titleWrap}>
          <Text style={styles.title}>MÜŞTERİ BİLGİLENDİRME FORMU</Text>
        </View>

        <View style={styles.body}>
          <View style={styles.highlightBand}>
            <Text style={styles.highlightCustomer}>{data.customer.name}</Text>
            <Text style={styles.highlightUnit}>
              {data.project.name} — Daire {data.apartment.unitNo}
            </Text>
          </View>

          <View style={styles.block}>
            <Text style={[styles.blockTitle, { textAlign: "center" }]}>
              DAİRE VE SÖZLEŞME BİLGİLERİ
            </Text>
            <View style={styles.centeredTableWrap}>
              <View style={styles.infoTable}>
                {infoFields.map(([label, value], i) => (
                  <View
                    key={label}
                    style={[
                      styles.infoRow,
                      i === infoFields.length - 1 ? { borderBottomWidth: 0 } : {},
                    ]}
                  >
                    <View style={styles.infoLabelCell}>
                      <Text style={styles.infoLabel}>{label}</Text>
                    </View>
                    <View style={styles.infoValueCell}>
                      <Text style={styles.infoValue}>{value}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          </View>

          <View style={styles.sideTablesRow}>
            <View style={styles.sideTablesCol}>
              <Text style={styles.blockTitle}>FİYAT BİLGİLERİ</Text>
              <View style={styles.priceTable}>
                {priceRows.map((row, i) => (
                  <View
                    key={row.label}
                    style={
                      row.isFinal
                        ? styles.priceTableRowFinal
                        : [
                            styles.priceTableRow,
                            i === priceRows.length - 1
                              ? { borderBottomWidth: 0 }
                              : {},
                          ]
                    }
                  >
                    <View style={styles.priceLabelCell}>
                      <Text
                        style={row.isFinal ? styles.priceValueBold : styles.priceLabel}
                      >
                        {row.label}
                      </Text>
                    </View>
                    <View style={styles.priceValueCell}>
                      <Text
                        style={row.isFinal ? styles.priceValueBold : styles.priceValue}
                      >
                        {row.value}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
            <View style={styles.sideTablesCol}>
              <Text style={styles.blockTitle}>TAHSİLAT BİLGİSİ</Text>
              <View style={styles.priceTable}>
                {collectionInfoRows.map(([label, value], i) => (
                  <View
                    key={label}
                    style={[
                      styles.priceTableRow,
                      i === collectionInfoRows.length - 1
                        ? { borderBottomWidth: 0 }
                        : {},
                    ]}
                  >
                    <View style={styles.priceLabelCell}>
                      <Text style={styles.priceLabel}>{label}</Text>
                    </View>
                    <View style={styles.priceValueCell}>
                      <Text style={styles.priceValue}>{value}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          </View>

          <View style={styles.twoColBlocksRow}>
            <View style={styles.twoColBlocksCol}>
              <InstallmentsBlock
                installments={data.installments}
                maxRows={maxInstallmentRows}
              />
            </View>
            <View style={styles.twoColBlocksCol}>
              <CollectionsBlock
                collections={data.collections}
                cashCollected={cashCollected}
                bankCollected={bankCollected}
              />
            </View>
          </View>

          {data.extraWorksAmountEur > 0 && (
            <View style={styles.block}>
              <Text style={styles.blockTitle}>EK İŞLER</Text>
              <View style={styles.summaryRow}>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>Ek İşler Tutarı</Text>
                  <Text style={styles.summaryValue}>
                    {formatEUR(data.extraWorksAmountEur)}
                  </Text>
                </View>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>Tahsil Edilen</Text>
                  <Text style={styles.summaryValue}>
                    {formatEUR(data.extraWorksCollected)}
                  </Text>
                </View>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryLabel}>Kalan</Text>
                  <Text style={styles.summaryValue}>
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
