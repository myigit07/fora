// Shared, dependency-free block model for the generic report PDF export.
//
// Assembled on the CLIENT from the SAME already-filtered data the report renders
// on screen, then POSTed to `/api/raporlar/export-pdf`, where
// `ReportPdfDocument` renders it with @react-pdf/renderer in the app's brand
// styling. Charts are captured on the client as PNG data URLs (the recharts SVG
// only exists in the browser) and embedded as images. No server-only imports
// here, so both the client hook and the server route/document can import it.

export type ReportPdfTableColumn = {
  header: string;
  align?: "left" | "right";
  // Relative flex width. Defaults to 1.
  width?: number;
};

export type ReportPdfTable = {
  columns: ReportPdfTableColumn[];
  // Each row is an array of cells positionally matching `columns`.
  rows: (string | number)[][];
  // Optional gold-accented total/footer row (same column layout).
  totalRow?: (string | number)[];
};

export type ReportPdfChart = {
  // PNG data URL captured from the on-screen recharts SVG (data:image/png;base64,…).
  pngDataUrl: string;
  // Captured width / height, so the printed image preserves aspect ratio.
  aspectRatio: number;
};

export type ReportPdfKpi = { label: string; value: string };

// A pie/donut chart rendered NATIVELY as vector graphics by the PDF document
// (@react-pdf Svg/Path/Text) from this structured data — NOT a rasterized SVG
// capture. This is deliberately separate from `chart` (PNG): pie slice-outside
// labels don't survive the client SVG→PNG capture, so the pie is drawn
// server-side where the labels are guaranteed to render. Colors are the same
// fixed hex the on-screen pie uses, so the two match.
export type ReportPdfPieSlice = {
  label: string;
  count: number;
  percent: number;
  // Fill hex, e.g. "#2563eb" (from PIE_PALETTE).
  color: string;
};

export type ReportPdfPie = { slices: ReportPdfPieSlice[] };

// One card / sub-report. Any combination of kpis / chart / pie / table / note;
// the document renders whatever is present, in that order, under the heading.
export type ReportPdfSection = {
  heading: string;
  description?: string;
  kpis?: ReportPdfKpi[];
  chart?: ReportPdfChart;
  pie?: ReportPdfPie;
  table?: ReportPdfTable;
  note?: string;
};

export type ReportPdfModel = {
  title: string;
  subtitle?: string;
  sections: ReportPdfSection[];
};

// Defensive caps — enforced server-side before rendering an untrusted payload.
export const REPORT_PDF_LIMITS = {
  maxSections: 40,
  maxRowsPerTable: 5000,
  maxColumns: 16,
  maxCharts: 20,
  // Max slices in a natively-rendered pie (labels would collide beyond this).
  maxPieSlices: 40,
  // Per-chart PNG data URL byte length (~2 MB) and whole-payload byte length.
  maxChartChars: 2_800_000,
  maxTotalChars: 14_000_000,
  // Whole-document work budget. @react-pdf layout blocks the event loop for nearly
  // the whole render and grows super-linearly (measured: 300 rows × 8 cols ≈ 1.4 s,
  // 1500 rows ≈ 20 s, 40 × 100 rows ≈ 150 s), so the budget — not the per-object
  // caps above — bounds one render to ~2–3 s. Re-measure with
  // `npm run test:pdf-limits` before raising it.
  maxTotalRows: 400,
  maxTotalCells: 3200,
  maxTotalChartPixels: 60_000_000,
} as const;
