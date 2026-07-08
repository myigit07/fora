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
  twoCol: { flexDirection: "row", gap: 24 },
  col: { flex: 1 },
  fieldRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  fieldLabel: { color: "#5b6472" },
  fieldValue: { fontWeight: "bold" },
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
            <View style={styles.twoCol}>
              <View style={styles.col}>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Proje Adı</Text>
                  <Text style={styles.fieldValue}>{data.project.name}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Daire No</Text>
                  <Text style={styles.fieldValue}>{data.apartment.unitNo}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Daire Tipi</Text>
                  <Text style={styles.fieldValue}>{data.apartment.type}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Kat</Text>
                  <Text style={styles.fieldValue}>{data.apartment.floor}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>M²</Text>
                  <Text style={styles.fieldValue}>{data.apartment.areaM2}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Cephe</Text>
                  <Text style={styles.fieldValue}>
                    {data.apartment.orientation ?? "—"}
                  </Text>
                </View>
              </View>
              <View style={styles.col}>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Sözleşme Tarihi</Text>
                  <Text style={styles.fieldValue}>{fmtDate(data.contractDate)}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Müşteri Adı</Text>
                  <Text style={styles.fieldValue}>{data.customer.name}</Text>
                </View>
                <View style={styles.fieldRow}>
                  <Text style={styles.fieldLabel}>Uyruğu</Text>
                  <Text style={styles.fieldValue}>
                    {data.customer.nationality ?? "—"}
                  </Text>
                </View>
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

          <View style={styles.block}>
            <Text style={styles.blockTitle}>TAKSİT PLANI</Text>
            <View style={styles.table}>
              <View style={styles.tableHeader}>
                <Text style={[styles.th, { width: "10%" }]}>#</Text>
                <Text style={[styles.th, { width: "30%" }]}>Vade Tarihi</Text>
                <Text style={[styles.th, { width: "30%" }]}>Taksit Tutarı</Text>
                <Text style={[styles.th, { width: "30%" }]}>Durum</Text>
              </View>
              {data.installments.length === 0 ? (
                <View style={styles.tableRow}>
                  <Text style={[styles.td, { width: "100%", textAlign: "center" }]}>
                    Taksit planı yok.
                  </Text>
                </View>
              ) : (
                data.installments.map((inst) => (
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
          </View>

          <View style={styles.block}>
            <Text style={styles.blockTitle}>TAHSİLAT ÖZETİ</Text>
            <View style={styles.table}>
              <View style={styles.tableHeader}>
                <Text style={[styles.th, { width: "34%" }]}>Tarih</Text>
                <Text style={[styles.th, { width: "33%" }]}>Tutar (EUR)</Text>
                <Text style={[styles.th, { width: "33%" }]}>Ödeme Yöntemi</Text>
              </View>
              {data.collections.length === 0 ? (
                <View style={styles.tableRow}>
                  <Text style={[styles.td, { width: "100%", textAlign: "center" }]}>
                    Henüz tahsilat yok.
                  </Text>
                </View>
              ) : (
                data.collections.map((c, i) => (
                  <View key={i} style={styles.tableRow}>
                    <Text style={[styles.td, { width: "34%" }]}>
                      {fmtDate(c.collectionDate)}
                    </Text>
                    <Text style={[styles.td, { width: "33%" }]}>
                      {formatEUR(c.amountEur)}
                    </Text>
                    <Text style={[styles.td, { width: "33%" }]}>
                      {c.paymentMethod === "BANKA" ? "Banka" : "Nakit"}
                    </Text>
                  </View>
                ))
              )}
            </View>
            <View style={styles.summaryRow}>
              <View style={styles.summaryItem}>
                <Text style={styles.summaryLabel}>Toplam Tahsilat</Text>
                <Text style={styles.summaryValue}>
                  {formatEUR(data.totalCollected)}
                </Text>
              </View>
              <View style={styles.summaryItem}>
                <Text style={styles.summaryLabel}>Kalan Borç</Text>
                <Text style={styles.summaryValue}>
                  {formatEUR(data.remainingBalance)}
                </Text>
              </View>
              <View style={styles.summaryItem}>
                <Text style={styles.summaryLabel}>Vadesi Geçmiş Borç</Text>
                <Text style={styles.summaryValue}>
                  {formatEUR(data.overdueAmount)}
                </Text>
              </View>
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
