import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { APARTMENT_STATUS_LABELS } from "@/lib/labels";
import { formatMoney } from "@/lib/money";
import { calcListPriceNet } from "@/lib/contract/pricing";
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
    paddingBottom: 40,
  },
  header: {
    backgroundColor: NAVY,
    color: "#ffffff",
    paddingHorizontal: 28,
    paddingVertical: 16,
  },
  companyName: { fontSize: 13, fontWeight: "bold" },
  titleWrap: {
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 2,
    borderBottomColor: GOLD,
  },
  title: { fontSize: 17, fontWeight: "bold", color: NAVY, letterSpacing: 1.5 },
  subtitle: { fontSize: 10, color: "#5b6472", marginTop: 4 },
  body: { paddingHorizontal: 28, paddingTop: 16 },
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
  th: { padding: 6, fontSize: 8, fontWeight: "bold", color: NAVY },
  td: { padding: 6, fontSize: 8.5 },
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

const COLS = [
  { key: "unitNo", label: "Daire No", width: "11%" },
  { key: "floor", label: "Kat", width: "7%" },
  { key: "type", label: "Tip", width: "12%" },
  { key: "orientation", label: "Cephe", width: "13%" },
  { key: "areaM2", label: "Alan (m²)", width: "10%" },
  { key: "listPriceGross", label: "Liste Fiyatı (Brüt)", width: "16%" },
  { key: "listPriceNet", label: "Liste Fiyatı (Net)", width: "16%" },
  { key: "status", label: "Durum", width: "15%" },
] as const;

export type DaireListData = {
  companyName: string;
  projectName: string;
  generatedAt: Date;
  apartments: {
    unitNo: string;
    floor: number;
    type: string;
    orientation: string | null;
    areaM2: string;
    /** Liste Fiyatı (Brüt) = Daire Kartı fiyatı, listPriceCurrency biriminde; null = yok. */
    listPrice: number | null;
    listPriceCurrency: string;
    status: "MUSAIT" | "SATILDI" | "REZERVE";
  }[];
};

export function DaireListDocument({ data }: { data: DaireListData }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.companyName}>{data.companyName}</Text>
        </View>

        <View style={styles.titleWrap}>
          <Text style={styles.title}>DAİRE LİSTESİ</Text>
          <Text style={styles.subtitle}>{data.projectName}</Text>
        </View>

        <View style={styles.body}>
          <View style={styles.table}>
            <View style={styles.tableHeader}>
              {COLS.map((col) => (
                <Text key={col.key} style={[styles.th, { width: col.width }]}>
                  {col.label}
                </Text>
              ))}
            </View>
            {data.apartments.length === 0 ? (
              <View style={styles.tableRow}>
                <Text style={[styles.td, { width: "100%", textAlign: "center" }]}>
                  Bu projede daire bulunmuyor.
                </Text>
              </View>
            ) : (
              data.apartments.map((a) => (
                <View key={a.unitNo} style={styles.tableRow}>
                  <Text style={[styles.td, { width: COLS[0].width }]}>{a.unitNo}</Text>
                  <Text style={[styles.td, { width: COLS[1].width }]}>{a.floor}</Text>
                  <Text style={[styles.td, { width: COLS[2].width }]}>{a.type}</Text>
                  <Text style={[styles.td, { width: COLS[3].width }]}>
                    {a.orientation ?? "—"}
                  </Text>
                  <Text style={[styles.td, { width: COLS[4].width }]}>{a.areaM2}</Text>
                  <Text style={[styles.td, { width: COLS[5].width }]}>
                    {a.listPrice !== null ? formatMoney(a.listPrice, a.listPriceCurrency) : "—"}
                  </Text>
                  <Text style={[styles.td, { width: COLS[6].width }]}>
                    {a.listPrice !== null
                      ? formatMoney(calcListPriceNet(a.listPrice), a.listPriceCurrency)
                      : "—"}
                  </Text>
                  <Text style={[styles.td, { width: COLS[7].width }]}>
                    {APARTMENT_STATUS_LABELS[a.status]}
                  </Text>
                </View>
              ))
            )}
          </View>
        </View>

        <Text style={styles.footer}>
          Oluşturulma Tarihi: {data.generatedAt.toLocaleDateString("tr-TR")} — Bu
          belge bilgi amaçlıdır.
        </Text>
      </Page>
    </Document>
  );
}
