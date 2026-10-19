import {
  Circle,
  Document,
  G,
  Image,
  Line,
  Page,
  Path,
  StyleSheet,
  Svg,
  Text,
  View,
} from "@react-pdf/renderer";
import type { LogoImage } from "./sozlesme-fisi-document";
import { trUp } from "./text";
import type {
  ReportPdfModel,
  ReportPdfPie,
  ReportPdfSection,
  ReportPdfTable,
} from "./report-pdf-model";

// Brand palette — mirrors sozlesme-fisi-document.tsx for a consistent language.
const NAVY = "#0f172a";
const GOLD = "#d4af37";
const BORDER = "#e2e8f0";
const ROW_LINE = "#f1f5f9";
const PAGE_BG = "#f8fafc";
const CELL_BG = "#f8fafc";
const SLATE_800 = "#1e293b";
const SLATE_600 = "#475569";
const SLATE_500 = "#64748b";

// A4 printable width: 595.28pt − 2×30 body padding ≈ 535pt.
const CONTENT_WIDTH = 535;
const CHART_MAX_HEIGHT = 235;

// Native (vector) donut chart layout — see PieView.
const PIE_W = CONTENT_WIDTH;
const PIE_H = 210;
const PIE_OUTER_R = 72;
const PIE_INNER_R = 42;
const PIE_LABEL_STYLE = { fontFamily: "Jakarta", fontSize: 8.5 } as const;

// @react-pdf 4.5.1 (#3416 / #3452): a RELATIVE lineHeight inherited by text inside a
// `fixed` element is re-resolved on every pagination pass — on long reports it
// overflows ("unsupported number" crash) and the footer text / `render` page number
// is never drawn even on short ones. So the Page carries no lineHeight; each text
// style sets the SAME absolute value the old Page-level 1.15 resolved to (9 pt × 1.15),
// which keeps the body layout pixel-identical. The footer texts must stay without one.
const TEXT_LH = "10.35pt";
const styles = StyleSheet.create({
  page: {
    fontFamily: "Jakarta",
    fontSize: 9,
    // NO lineHeight on the Page (see TEXT_LH).
    color: SLATE_800,
    backgroundColor: PAGE_BG,
    paddingTop: 84,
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
    paddingVertical: 18,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  logo: { height: 30, marginRight: 10 },
  companyName: { lineHeight: TEXT_LH, fontSize: 14, fontWeight: 700, color: "#ffffff" },
  headerRight: { alignItems: "flex-end", maxWidth: 260 },
  formTitle: { lineHeight: TEXT_LH, fontSize: 8, letterSpacing: 1.5, color: GOLD, fontWeight: 600 },
  headerSub: { lineHeight: TEXT_LH, fontSize: 7.5, color: "#cbd5e1", marginTop: 3, textAlign: "right" },
  body: { paddingHorizontal: 30 },

  section: { marginBottom: 16 },
  sectionHeading: { lineHeight: TEXT_LH, fontSize: 11, fontWeight: 700, color: NAVY, marginBottom: 2 },
  sectionDesc: { lineHeight: TEXT_LH, fontSize: 8, color: SLATE_500, marginBottom: 6 },
  note: { lineHeight: TEXT_LH, fontSize: 8, color: SLATE_500, marginTop: 4 },

  // KPI chips row
  kpiRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  kpiCard: {
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#ffffff",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minWidth: 150,
  },
  kpiLabel: {
    lineHeight: TEXT_LH,
    fontSize: 7,
    letterSpacing: 0.8,
    color: SLATE_600,
    fontWeight: 700,
  },
  kpiValue: { lineHeight: TEXT_LH, fontSize: 12, fontWeight: 700, color: NAVY, marginTop: 2 },

  chartWrap: { alignItems: "center", marginBottom: 8 },

  // Table
  table: { borderWidth: 1, borderColor: BORDER, borderRadius: 4, marginBottom: 4 },
  tHead: {
    flexDirection: "row",
    backgroundColor: NAVY,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  th: { lineHeight: TEXT_LH, color: "#ffffff", fontSize: 7.5, fontWeight: 600, paddingHorizontal: 6, paddingVertical: 5 },
  tRow: { flexDirection: "row", borderTopWidth: 1, borderTopColor: ROW_LINE },
  tRowAlt: { backgroundColor: CELL_BG },
  td: { lineHeight: TEXT_LH, fontSize: 8, paddingHorizontal: 6, paddingVertical: 4, color: SLATE_800 },
  tTotal: { flexDirection: "row", borderTopWidth: 1.5, borderTopColor: GOLD, backgroundColor: CELL_BG },
  tdTotal: { lineHeight: TEXT_LH, fontSize: 8.5, fontWeight: 700, paddingHorizontal: 6, paddingVertical: 5, color: NAVY },
  right: { textAlign: "right" },

  footer: {
    // Explicit height on a fixed, bottom-anchored element (@react-pdf #3416 pattern;
    // defensive — the crash itself came from the inherited lineHeight, see TEXT_LH).
    height: 34, // 1 border + 2 × 12 padding + one 7 pt text line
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

function TableView({ table }: { table: ReportPdfTable }) {
  const totalWeight =
    table.columns.reduce((sum, c) => sum + (c.width ?? 1), 0) || 1;
  const flexOf = (i: number) => (table.columns[i]?.width ?? 1) / totalWeight;

  return (
    <View style={styles.table}>
      <View style={styles.tHead} wrap={false}>
        {table.columns.map((c, i) => (
          <Text
            key={i}
            style={[
              styles.th,
              { width: `${flexOf(i) * 100}%` },
              c.align === "right" ? styles.right : {},
            ]}
          >
            {c.header}
          </Text>
        ))}
      </View>
      {table.rows.map((row, ri) => (
        <View key={ri} style={[styles.tRow, ri % 2 === 1 ? styles.tRowAlt : {}]} wrap={false}>
          {table.columns.map((c, ci) => (
            <Text
              key={ci}
              style={[
                styles.td,
                { width: `${flexOf(ci) * 100}%` },
                c.align === "right" ? styles.right : {},
              ]}
            >
              {String(row[ci] ?? "")}
            </Text>
          ))}
        </View>
      ))}
      {table.totalRow && (
        <View style={styles.tTotal} wrap={false}>
          {table.columns.map((c, ci) => (
            <Text
              key={ci}
              style={[
                styles.tdTotal,
                { width: `${flexOf(ci) * 100}%` },
                c.align === "right" ? styles.right : {},
              ]}
            >
              {String(table.totalRow?.[ci] ?? "")}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

// --- Native donut geometry (vector, server-rendered) ---
// 0° at the top, increasing clockwise (SVG y-down).
function polarPoint(cx: number, cy: number, radius: number, angleDeg: number) {
  const a = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) };
}
const round2 = (n: number) => Math.round(n * 100) / 100;

function donutSlicePath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const os = polarPoint(cx, cy, outerR, endAngle);
  const oe = polarPoint(cx, cy, outerR, startAngle);
  const is = polarPoint(cx, cy, innerR, endAngle);
  const ie = polarPoint(cx, cy, innerR, startAngle);
  const large = endAngle - startAngle <= 180 ? 0 : 1;
  return [
    "M", round2(os.x), round2(os.y),
    "A", outerR, outerR, 0, large, 0, round2(oe.x), round2(oe.y),
    "L", round2(ie.x), round2(ie.y),
    "A", innerR, innerR, 0, large, 1, round2(is.x), round2(is.y),
    "Z",
  ].join(" ");
}

const pieLabelText = (s: { label: string; count: number; percent: number }) =>
  `${s.label}: ${s.count} Adet (%${s.percent.toLocaleString("tr-TR")})`;

// Pasta grafiği PDF'te NATIVE (vektör) çizilir — istemci SVG→PNG yakalaması
// dilim-dışı etiketleri kaybettiği için. Dilimler + leader-line + dilim-dışı
// etiketler @react-pdf Svg/Path/Line/Text ile sunucuda çizilir; renkler ekrandaki
// PIE_PALETTE ile birebir aynı sabit hex.
function PieView({ pie }: { pie: ReportPdfPie }) {
  const slices = pie.slices.filter((s) => s.count > 0);
  const total = slices.reduce((sum, s) => sum + s.count, 0);
  if (slices.length === 0 || total <= 0) return null;
  const cx = PIE_W / 2;
  const cy = PIE_H / 2;

  // Tek dilim (%100) → tam halka; 360°'lik tek arc yolu dejenere olur.
  if (slices.length === 1) {
    const s = slices[0];
    const lp = polarPoint(cx, cy, PIE_OUTER_R + 12, 90);
    return (
      <View style={styles.chartWrap} wrap={false}>
        <Svg width={PIE_W} height={PIE_H} viewBox={`0 0 ${PIE_W} ${PIE_H}`}>
          <Circle cx={cx} cy={cy} r={PIE_OUTER_R} fill={s.color} />
          <Circle cx={cx} cy={cy} r={PIE_INNER_R} fill="#ffffff" />
          <Text x={round2(lp.x + 2)} y={round2(lp.y + 3)} fill={SLATE_800} textAnchor="start" style={PIE_LABEL_STYLE}>
            {pieLabelText(s)}
          </Text>
        </Svg>
      </View>
    );
  }

  // Kümülatif açılar mutasyonsuz: her dilimin başlangıcı önceki dilimlerin toplamı.
  const arcs = slices.map((s, i) => {
    const priorCount = slices
      .slice(0, i)
      .reduce((sum, x) => sum + x.count, 0);
    const start = (priorCount / total) * 360;
    const end = ((priorCount + s.count) / total) * 360;
    return { s, start, end, mid: (start + end) / 2 };
  });

  return (
    <View style={styles.chartWrap} wrap={false}>
      <Svg width={PIE_W} height={PIE_H} viewBox={`0 0 ${PIE_W} ${PIE_H}`}>
        {arcs.map((a, i) => (
          <Path
            key={`s${i}`}
            d={donutSlicePath(cx, cy, PIE_OUTER_R, PIE_INNER_R, a.start, a.end)}
            fill={a.s.color}
          />
        ))}
        {arcs.map((a, i) => {
          const edge = polarPoint(cx, cy, PIE_OUTER_R, a.mid);
          const knee = polarPoint(cx, cy, PIE_OUTER_R + 9, a.mid);
          const lp = polarPoint(cx, cy, PIE_OUTER_R + 12, a.mid);
          const toRight = lp.x >= cx;
          return (
            <G key={`l${i}`}>
              <Line
                x1={round2(edge.x)}
                y1={round2(edge.y)}
                x2={round2(knee.x)}
                y2={round2(knee.y)}
                stroke="#cbd5e1"
                strokeWidth={1}
              />
              <Text
                x={round2(toRight ? lp.x + 2 : lp.x - 2)}
                y={round2(lp.y + 3)}
                fill={SLATE_800}
                textAnchor={toRight ? "start" : "end"}
                style={PIE_LABEL_STYLE}
              >
                {pieLabelText(a.s)}
              </Text>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

function SectionView({
  section,
  isFirst,
}: {
  section: ReportPdfSection;
  isFirst: boolean;
}) {
  let chartW = CONTENT_WIDTH;
  let chartH = section.chart ? CONTENT_WIDTH / section.chart.aspectRatio : 0;
  if (section.chart && chartH > CHART_MAX_HEIGHT) {
    chartH = CHART_MAX_HEIGHT;
    chartW = chartH * section.chart.aspectRatio;
  }

  return (
    // Her bölüm yeni sayfada başlar (ilk hariç) — başlık/grafik/tablo bir sayfa
    // sınırında bölünmez, bölüm başlığı asla önceki sayfanın kuyruğunda kalmaz.
    <View style={styles.section} break={!isFirst} wrap={section.table ? true : false}>
      <Text style={styles.sectionHeading}>{section.heading}</Text>
      {section.description && (
        <Text style={styles.sectionDesc}>{section.description}</Text>
      )}

      {section.kpis && section.kpis.length > 0 && (
        <View style={styles.kpiRow}>
          {section.kpis.map((k, i) => (
            <View key={i} style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>{trUp(k.label)}</Text>
              <Text style={styles.kpiValue}>{k.value}</Text>
            </View>
          ))}
        </View>
      )}

      {section.chart && (
        <View style={styles.chartWrap} wrap={false}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf Image, not HTML <img> */}
          <Image src={section.chart.pngDataUrl} style={{ width: chartW, height: chartH }} />
        </View>
      )}

      {section.pie && <PieView pie={section.pie} />}

      {section.table && <TableView table={section.table} />}
      {section.note && <Text style={styles.note}>{section.note}</Text>}
    </View>
  );
}

export function ReportPdfDocument({
  model,
  company,
}: {
  model: ReportPdfModel;
  company: { name: string; logo: LogoImage };
}) {
  const generatedAt = new Date().toLocaleString("tr-TR");
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header} fixed>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            {company.logo && (
              // eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf Image, not HTML <img>
              <Image
                style={styles.logo}
                src={{ data: company.logo.data, format: company.logo.format }}
              />
            )}
            <Text style={styles.companyName}>{company.name}</Text>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.formTitle}>{trUp(model.title)}</Text>
            {model.subtitle && <Text style={styles.headerSub}>{model.subtitle}</Text>}
          </View>
        </View>

        <View style={styles.body}>
          {model.sections.map((section, i) => (
            <SectionView key={i} section={section} isFirst={i === 0} />
          ))}
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>Oluşturulma: {generatedAt}</Text>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) => `Sayfa ${pageNumber} / ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}
