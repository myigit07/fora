import { Document, Page, View, Text, Image, StyleSheet } from "@react-pdf/renderer";
import { formatEUR } from "@/lib/format";
import type { InstallmentStatus } from "@/lib/installment-status";
import { registerPdfFonts } from "./fonts";

registerPdfFonts();

const NAVY = "#1a2744";
const GOLD = "#c9a84c";
const BORDER = "#d9dde3";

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
  companyName: { fontSize: 13, fontWeight: "bold" },
  titleWrap: {
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 2,
    borderBottomColor: GOLD,
  },
  title: { fontSize: 17, fontWeight: "bold", color: NAVY, letterSpacing: 1.5 },
  body: { paddingHorizontal: 28, paddingTop: 16 },
  block: { marginBottom: 16 },
  blockTitle: {
    fontSize: 10,
    fontWeight: "bold",
    color: NAVY,
    marginBottom: 6,
  },
  infoTableWrap: { alignItems: "center" },
  infoTable: {
    width: "85%",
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
  twoColBlocksRow: { flexDirection: "row", gap: 16, marginBottom: 16 },
  twoColBlocksCol: { flex: 1 },
  priceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3,
  },
  priceRowFinal: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 6,
    marginTop: 3,
    borderTopWidth: 1.5,
    borderTopColor: GOLD,
  },
  priceLabel: { fontSize: 10 },
  priceValue: { fontSize: 10 },
  priceValueBold: { fontSize: 12, fontWeight: "bold", color: NAVY },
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

function InstallmentsBlock({
  installments,
}: {
  installments: MusteriFisiData["installments"];
}) {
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
          installments.map((inst) => (
            <View
              key={inst.installmentNo}
              style={[
                styles.tableRow,
                { backgroundColor: STATUS_ROW_COLOR[inst.status] },
              ]}
            >
              <Text style={[styles.td, { width: "10%" }]}>
                {inst.installmentNo}
              </Text>
              <Text style={[styles.td, { width: "30%" }]}>
                {fmtDate(inst.dueDate)}
              </Text>
              <Text style={[styles.td, { width: "30%" }]}>
                {formatEUR(inst.amountEur)}
              </Text>
              <Text style={[styles.td, { width: "30%" }]}>
                {STATUS_LABEL[inst.status]}
              </Text>
            </View>
          ))
        )}
      </View>
    </>
  );
}

function CollectionsBlock({
  collections,
  totalCollected,
  remainingBalance,
  overdueAmount,
  cashCollected,
  bankCollected,
}: {
  collections: MusteriFisiData["collections"];
  totalCollected: number;
  remainingBalance: number;
  overdueAmount: number;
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
      <View style={styles.summaryRow}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Toplam Tahsilat</Text>
          <Text style={styles.summaryValue}>{formatEUR(totalCollected)}</Text>
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Kalan Borç</Text>
          <Text style={styles.summaryValue}>{formatEUR(remainingBalance)}</Text>
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Vadesi Geçmiş Borç</Text>
          <Text style={styles.summaryValue}>{formatEUR(overdueAmount)}</Text>
        </View>
      </View>
      <View style={styles.summaryRow}>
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

  const infoFields: [string, string][] = [
    ["Proje Adı", data.project.name],
    ["Daire No", data.apartment.unitNo],
    ["Daire Tipi", data.apartment.type],
    ["Kat", String(data.apartment.floor)],
    ["M²", data.apartment.areaM2],
    ["Cephe", data.apartment.orientation ?? "—"],
    ["Sözleşme Tarihi", fmtDate(data.contractDate)],
    ["Müşteri Adı", data.customer.name],
    ["Uyruğu", data.customer.nationality ?? "—"],
  ];

  const cashCollected = data.collections
    .filter((c) => c.paymentMethod === "NAKIT")
    .reduce((sum, c) => sum + Number(c.amountEur), 0);
  const bankCollected = data.collections
    .filter((c) => c.paymentMethod === "BANKA")
    .reduce((sum, c) => sum + Number(c.amountEur), 0);

  const sideBySide = data.installments.length <= 8 && data.collections.length <= 8;

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          {data.company.logo ? (
            <View style={styles.logoWrap}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- this is @react-pdf/renderer's Image (PDF primitive), not an HTML <img> */}
              <Image src={data.company.logo} style={styles.logo} />
            </View>
          ) : (
            <View />
          )}
          <Text style={styles.companyName}>{data.company.name}</Text>
        </View>

        <View style={styles.titleWrap}>
          <Text style={styles.title}>MÜŞTERİ FİŞİ</Text>
        </View>

        <View style={styles.body}>
          <View style={styles.block}>
            <Text style={styles.blockTitle}>DAİRE VE SÖZLEŞME BİLGİLERİ</Text>
            <View style={styles.infoTableWrap}>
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

          <View style={styles.block}>
            <Text style={styles.blockTitle}>FİYAT BİLGİLERİ</Text>
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>Liste Fiyatı</Text>
              <Text style={styles.priceValue}>{formatEUR(data.listPriceEur)}</Text>
            </View>
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>İndirim Tutarı</Text>
              <Text style={styles.priceValue}>{formatEUR(totalDiscount)}</Text>
            </View>
            <View style={styles.priceRowFinal}>
              <Text style={styles.priceValueBold}>Satış Fiyatı</Text>
              <Text style={styles.priceValueBold}>
                {formatEUR(data.salePriceEur)}
              </Text>
            </View>
          </View>

          {sideBySide ? (
            <View style={styles.twoColBlocksRow}>
              <View style={styles.twoColBlocksCol}>
                <InstallmentsBlock installments={data.installments} />
              </View>
              <View style={styles.twoColBlocksCol}>
                <CollectionsBlock
                  collections={data.collections}
                  totalCollected={data.totalCollected}
                  remainingBalance={data.remainingBalance}
                  overdueAmount={data.overdueAmount}
                  cashCollected={cashCollected}
                  bankCollected={bankCollected}
                />
              </View>
            </View>
          ) : (
            <>
              <View style={styles.block}>
                <InstallmentsBlock installments={data.installments} />
              </View>
              <View style={styles.block}>
                <CollectionsBlock
                  collections={data.collections}
                  totalCollected={data.totalCollected}
                  remainingBalance={data.remainingBalance}
                  overdueAmount={data.overdueAmount}
                  cashCollected={cashCollected}
                  bankCollected={bankCollected}
                />
              </View>
            </>
          )}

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
