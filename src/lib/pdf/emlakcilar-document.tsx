import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { registerPdfFonts } from "./fonts";
import { formatPhoneForDisplay } from "@/lib/phone";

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
  { key: "name", label: "Ad Soyad", width: "28%" },
  { key: "firmName", label: "Firma", width: "28%" },
  { key: "phone", label: "Telefon", width: "22%" },
  { key: "email", label: "E-posta", width: "22%" },
] as const;

export type EmlakciListData = {
  companyName: string;
  generatedAt: Date;
  agents: {
    name: string;
    firmName: string | null;
    phone: string | null;
    email: string | null;
  }[];
};

export function EmlakciListDocument({ data }: { data: EmlakciListData }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.companyName}>{data.companyName}</Text>
        </View>

        <View style={styles.titleWrap}>
          <Text style={styles.title}>ACENTE LİSTESİ</Text>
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
            {data.agents.length === 0 ? (
              <View style={styles.tableRow}>
                <Text style={[styles.td, { width: "100%", textAlign: "center" }]}>
                  Henüz acente eklenmemiş.
                </Text>
              </View>
            ) : (
              data.agents.map((a, i) => (
                <View key={i} style={styles.tableRow}>
                  <Text style={[styles.td, { width: COLS[0].width }]}>{a.name}</Text>
                  <Text style={[styles.td, { width: COLS[1].width }]}>
                    {a.firmName ?? "—"}
                  </Text>
                  <Text style={[styles.td, { width: COLS[2].width }]}>
                    {formatPhoneForDisplay(a.phone) || "—"}
                  </Text>
                  <Text style={[styles.td, { width: COLS[3].width }]}>
                    {a.email ?? "—"}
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
