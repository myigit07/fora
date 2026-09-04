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

// Contract-level "Müşteri Bilgilendirme Formu": ONE unified document for the whole
// Sözleşme regardless of apartment/buyer count — all buyers, one row per apartment,
// contract-level totals, and a shared (TEK_GIRIS) or per-apartment (DAIRE_BAZLI)
// installment plan. Distinct from the per-sale musteri-fisi-document (luxury card).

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

export type LogoImage = { data: Buffer; format: "png" | "jpg" } | null;

export type ContractFisiData = {
  company: { name: string; logo: LogoImage };
  contractNumber: string;
  contractDate: Date;
  paymentEntryMode: "DAIRE_BAZLI" | "ORTAK";
  buyers: { name: string; nationality: string | null }[];
  apartments: {
    projectName: string;
    unitNo: string;
    type: string;
    salePriceEur: number;
    collected: number;
    remaining: number;
    status: "AKTIF" | "IPTAL";
    // Per-apartment plan (used for DAIRE_BAZLI display).
    installments: { installmentNo: number; dueDate: Date; amountEur: number; status: InstallmentStatus }[];
  }[];
  totals: { sale: number; collected: number; remaining: number };
  // Shared plan (TEK_GIRIS only).
  sharedInstallments: { no: number; dueDate: Date; amountEur: number }[];
  generatedAt: Date;
};

const styles = StyleSheet.create({
  page: {
    fontFamily: "Jakarta",
    fontSize: 9,
    lineHeight: 1.15,
    color: SLATE_800,
    backgroundColor: PAGE_BG,
    paddingBottom: 42,
  },
  header: {
    backgroundColor: NAVY,
    color: "#ffffff",
    paddingHorizontal: 30,
    paddingVertical: 18,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  logo: { height: 30, marginRight: 10 },
  companyName: { fontSize: 14, fontWeight: 700, color: "#ffffff" },
  headerRight: { alignItems: "flex-end" },
  formTitle: { fontSize: 8, letterSpacing: 1.5, color: GOLD, fontWeight: 600 },
  contractNo: { fontSize: 13, fontWeight: 700, color: "#ffffff", marginTop: 2 },
  contractDate: { fontSize: 8, color: "#cbd5e1", marginTop: 1 },
  body: { paddingHorizontal: 30, paddingTop: 16 },
  sectionLabel: {
    fontSize: 8,
    letterSpacing: 1,
    color: AMBER_700,
    fontWeight: 600,
    marginBottom: 6,
    textTransform: "uppercase",
  },
  buyerRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 14 },
  buyerChip: {
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: CELL_BG,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  buyerName: { fontSize: 9, fontWeight: 600 },
  buyerNat: { fontSize: 7, color: SLATE_500 },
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
  footer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 30,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: BORDER,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  footerText: { fontSize: 7, color: SLATE_500 },
});

function fmtDate(d: Date): string {
  return d.toLocaleDateString("tr-TR");
}

// Column widths for the apartment table (sum ~ 1).
const COL = { proje: "22%", daire: "12%", tip: "12%", fiyat: "18%", tahsilat: "16%", kalan: "16%", durum: "0%" } as const;

export function ContractFisiDocument({ data }: { data: ContractFisiData }) {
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
            <Text style={styles.contractNo}>Sözleşme {data.contractNumber}</Text>
            <Text style={styles.contractDate}>
              Tarih: {fmtDate(data.contractDate)} ·{" "}
              {data.paymentEntryMode === "ORTAK" ? "Ortak" : "Daire Bazlı"}
            </Text>
          </View>
        </View>

        <View style={styles.body}>
          {/* Buyers */}
          <Text style={styles.sectionLabel}>Alıcı(lar)</Text>
          <View style={styles.buyerRow}>
            {data.buyers.map((b, i) => (
              <View key={i} style={styles.buyerChip}>
                <Text style={styles.buyerName}>{b.name}</Text>
                {b.nationality && <Text style={styles.buyerNat}>{b.nationality}</Text>}
              </View>
            ))}
          </View>

          {/* Apartments */}
          <Text style={styles.sectionLabel}>Daireler</Text>
          <View style={styles.table}>
            <View style={styles.tHead}>
              <Text style={[styles.th, { width: COL.proje }]}>Proje</Text>
              <Text style={[styles.th, { width: COL.daire }]}>Daire No</Text>
              <Text style={[styles.th, { width: COL.tip }]}>Tip</Text>
              <Text style={[styles.th, styles.right, { width: COL.fiyat }]}>Satış Fiyatı</Text>
              <Text style={[styles.th, styles.right, { width: COL.tahsilat }]}>Tahsilat</Text>
              <Text style={[styles.th, styles.right, { width: COL.kalan }]}>Kalan</Text>
            </View>
            {data.apartments.map((a, i) => (
              <View key={i} style={styles.tRow}>
                <Text style={[styles.td, { width: COL.proje }]}>{a.projectName}</Text>
                <Text style={[styles.td, { width: COL.daire }]}>
                  {a.unitNo}
                  {a.status === "IPTAL" ? " (İptal)" : ""}
                </Text>
                <Text style={[styles.td, { width: COL.tip }]}>{a.type}</Text>
                <Text style={[styles.td, styles.right, { width: COL.fiyat }]}>{formatEUR(a.salePriceEur)}</Text>
                <Text style={[styles.td, styles.right, { width: COL.tahsilat }]}>{formatEUR(a.collected)}</Text>
                <Text style={[styles.td, styles.right, { width: COL.kalan }]}>{formatEUR(a.remaining)}</Text>
              </View>
            ))}
            <View style={styles.tTotal}>
              <Text style={[styles.tdTotal, { width: COL.proje }]}>TOPLAM</Text>
              <Text style={[styles.tdTotal, { width: COL.daire }]} />
              <Text style={[styles.tdTotal, { width: COL.tip }]} />
              <Text style={[styles.tdTotal, styles.right, { width: COL.fiyat }]}>{formatEUR(data.totals.sale)}</Text>
              <Text style={[styles.tdTotal, styles.right, { width: COL.tahsilat }]}>{formatEUR(data.totals.collected)}</Text>
              <Text style={[styles.tdTotal, styles.right, { width: COL.kalan }]}>{formatEUR(data.totals.remaining)}</Text>
            </View>
          </View>

          {/* Payment plan */}
          <Text style={styles.sectionLabel}>Ödeme Planı</Text>
          {data.paymentEntryMode === "ORTAK" ? (
            <View style={styles.table}>
              <View style={styles.tHead}>
                <Text style={[styles.th, { width: "12%" }]}>No</Text>
                <Text style={[styles.th, { width: "58%" }]}>Vade Tarihi</Text>
                <Text style={[styles.th, styles.right, { width: "30%" }]}>Tutar</Text>
              </View>
              {data.sharedInstallments.map((inst) => (
                <View key={inst.no} style={styles.tRow}>
                  <Text style={[styles.td, { width: "12%" }]}>{inst.no}</Text>
                  <Text style={[styles.td, { width: "58%" }]}>{fmtDate(inst.dueDate)}</Text>
                  <Text style={[styles.td, styles.right, { width: "30%" }]}>{formatEUR(inst.amountEur)}</Text>
                </View>
              ))}
            </View>
          ) : (
            data.apartments.map((a, ai) => (
              <View key={ai} wrap={false}>
                <Text style={styles.planTitle}>
                  Daire {a.unitNo} — {a.installments.length} taksit
                </Text>
                <View style={styles.table}>
                  <View style={styles.tHead}>
                    <Text style={[styles.th, { width: "12%" }]}>No</Text>
                    <Text style={[styles.th, { width: "46%" }]}>Vade Tarihi</Text>
                    <Text style={[styles.th, styles.right, { width: "24%" }]}>Tutar</Text>
                    <Text style={[styles.th, { width: "18%" }]}>Durum</Text>
                  </View>
                  {a.installments.length === 0 ? (
                    <View style={styles.tRow}>
                      <Text style={[styles.td, { width: "100%", color: SLATE_500 }]}>Taksit tanımlanmamış.</Text>
                    </View>
                  ) : (
                    a.installments.map((inst) => (
                      <View key={inst.installmentNo} style={styles.tRow}>
                        <Text style={[styles.td, { width: "12%" }]}>{inst.installmentNo}</Text>
                        <Text style={[styles.td, { width: "46%" }]}>{fmtDate(inst.dueDate)}</Text>
                        <Text style={[styles.td, styles.right, { width: "24%" }]}>{formatEUR(inst.amountEur)}</Text>
                        <Text
                          style={[
                            styles.td,
                            { width: "18%" },
                            inst.status === "GECIKMIS" ? styles.overdue : {},
                          ]}
                        >
                          {inst.status === "ODENDI" ? "Ödendi" : inst.status === "GECIKMIS" ? "Gecikmiş" : "Bekliyor"}
                        </Text>
                      </View>
                    ))
                  )}
                </View>
              </View>
            ))
          )}
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>
            Bu belge bilgilendirme amaçlıdır ve resmi bir sözleşme yerine geçmez.
          </Text>
          <Text style={styles.footerText}>Oluşturma: {data.generatedAt.toLocaleString("tr-TR")}</Text>
        </View>
      </Page>
    </Document>
  );
}
