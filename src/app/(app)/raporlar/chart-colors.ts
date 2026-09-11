// FORA Design System v2 — grafik paleti (design-system.md §1.4).
// TEK kromatik aile: mavi (aksan) + nötr slate. RAINBOW YOK — çok-hue kategorik
// palet, sistemin "tek aksan, dekoratif renk yok" disiplinini bozuyordu.
// Değerler mid-tone seçildi: hem light (#f7f8fa/beyaz kart) hem dark (#0b0e13)
// zeminde okunaklı. (Recharts fill'i bir SVG PRESENTATION ATTRIBUTE'u olarak
// yazar; SVG attribute'unda `var(--token)` güvenilir çözülmez, o yüzden burada
// tema-reaktif token yerine iki temada da çalışan sabit hex kullanılır.)
export const CATEGORICAL_PALETTE = [
  "#2563eb", // 1 blue-600
  "#60a5fa", // 2 blue-400
  "#1d4ed8", // 3 blue-700
  "#93c5fd", // 4 blue-300
  "#64748b", // 5 slate-500
  "#3b82f6", // 6 blue-500
  "#94a3b8", // 7 slate-400
  "#475569", // 8 slate-600
] as const;

// Tek serili çubuk/çizgi grafikleri: aksan mavisi. İki ayrı grafik (adet/tutar)
// aynı aileden hafif farklı tonla ayrışır — ikinci hue (eski yeşil "aqua")
// kaldırıldı çünkü semantik success-yeşiliyle karışıyordu.
export const CHART_BLUE = "#2563eb";
export const CHART_AQUA = "#60a5fa";
export const CHART_VIOLET = "#1d4ed8";

// Pasta/kategorik grafikler için AYIRT EDİLEBİLİR palet. Genel monokrom-mavi
// disiplininden (CATEGORICAL_PALETTE) bilinçli sapma: dilimler birbirinden net
// ayrışsın diye — ama yine de doygun/kurumsal tonlar (mavi + camgöbeği + kehribar
// + gül + mor + zümrüt + slate), pastel/neon değil. Sabit hex (SVG attribute'unda
// var() çözülmez → PDF SVG→PNG yakalamasında da renkler korunur).
export const PIE_PALETTE = [
  "#2563eb", // mavi
  "#0d9488", // camgöbeği (teal-600)
  "#f59e0b", // kehribar (amber-500)
  "#e11d48", // gül (rose-600)
  "#7c3aed", // mor (violet-600)
  "#059669", // zümrüt (emerald-600)
  "#64748b", // slate-500
  "#db2777", // pembe (pink-600)
] as const;
