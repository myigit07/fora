// Client-side chart capture for PDF export. recharts renders an SVG in the
// browser; we serialize it, draw it onto a 2× canvas and read a PNG data URL.
// Chart colors are fixed hex (see chart-colors.ts), so serialization is safe —
// the only fidelity caveat is axis-label fonts falling back to a system sans.

const SVG_NS = "http://www.w3.org/2000/svg";

// Find the recharts root <svg> inside a wrapper element (class "recharts-surface").
export function findChartSvg(container: HTMLElement | null): SVGSVGElement | null {
  return container?.querySelector<SVGSVGElement>("svg.recharts-surface") ?? null;
}

export type CapturedChart = { pngDataUrl: string; aspectRatio: number };

export async function svgToPng(
  svg: SVGSVGElement,
  scale = 2
): Promise<CapturedChart> {
  const svgRect = svg.getBoundingClientRect();
  // recharts sets numeric width/height attributes (= container px, viewBox
  // "0 0 W H" → user units are 1:1 with rendered px). Use them as the base
  // viewport; fall back to the rendered rect if absent.
  const baseW = Number(svg.getAttribute("width")) || Math.max(1, Math.round(svgRect.width));
  const baseH = Number(svg.getAttribute("height")) || Math.max(1, Math.round(svgRect.height));

  // Pasta grafiğinin dilim-dışı etiketleri (renderPieLabel) recharts-surface'ın
  // kendi width/height'ini AŞAR. SVG rasterizasyonu viewport'a katı uyduğundan bu
  // etiketler PDF'te kırpılıyordu. Her <text> öğesinin GERÇEK yerleşim kutusunu
  // getBoundingClientRect ile ölçüp (ekranda kırpılsa bile tam kutuyu verir, root
  // getBBox'ın içerik-vs-viewport belirsizliğine tabi değil) taban viewport ile
  // BİRLEŞTİRİYORUZ: taşan etiketler capture kutusuna girer, grafik asla küçülmez.
  // Ölçüm px cinsinden ama svg 1:1 olduğundan doğrudan kullanıcı birimine denk gelir
  // (yakalama anında framer-motion animasyonu oturmuş: scale 1, translate 0). Bar
  // grafiklerinde eksen etiketleri sınır içinde olduğundan kutu değişmez.
  const pad = 2;
  let minX = 0;
  let minY = 0;
  let maxX = baseW;
  let maxY = baseH;
  svg.querySelectorAll("text").forEach((t) => {
    const r = t.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return; // gizli/boş etiketleri atla
    const x0 = r.left - svgRect.left;
    const y0 = r.top - svgRect.top;
    minX = Math.min(minX, Math.floor(x0 - pad));
    minY = Math.min(minY, Math.floor(y0 - pad));
    maxX = Math.max(maxX, Math.ceil(x0 + r.width + pad));
    maxY = Math.max(maxY, Math.ceil(y0 + r.height + pad));
  });
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);

  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", SVG_NS);
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  // viewBox'u genişletilmiş kutuya sabitle (1:1 ölçek korunur, viewport taşmayı kapsar).
  clone.setAttribute("viewBox", `${minX} ${minY} ${width} ${height}`);
  // Keep a sane sans-serif so axis/tick labels don't fall back to a serif.
  clone.style.fontFamily = "'Plus Jakarta Sans', system-ui, Arial, sans-serif";

  // White backing rect — the on-screen svg is transparent over a white card.
  const bg = document.createElementNS(SVG_NS, "rect");
  bg.setAttribute("x", String(minX));
  bg.setAttribute("y", String(minY));
  bg.setAttribute("width", String(width));
  bg.setAttribute("height", String(height));
  bg.setAttribute("fill", "#ffffff");
  clone.insertBefore(bg, clone.firstChild);

  const xml = new XMLSerializer().serializeToString(clone);
  const svgUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);

  const img = new Image();
  img.width = width;
  img.height = height;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Grafik SVG'si yüklenemedi"));
    img.src = svgUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D bağlamı alınamadı");
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);

  return { pngDataUrl: canvas.toDataURL("image/png"), aspectRatio: width / height };
}

// Convenience: capture the chart inside a wrapper ref, or undefined if the
// chart isn't currently rendered (e.g. a list view is active).
export async function captureChart(
  container: HTMLElement | null
): Promise<CapturedChart | undefined> {
  const svg = findChartSvg(container);
  if (!svg) return undefined;
  return svgToPng(svg);
}
