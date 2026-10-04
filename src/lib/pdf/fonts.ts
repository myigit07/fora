import path from "path";
import { Font } from "@react-pdf/renderer";

let registered = false;

/**
 * @react-pdf/renderer's built-in Helvetica font uses WinAnsi encoding, which is
 * missing Turkish characters (ş, ğ, ı, İ) — they render as garbled placeholder
 * glyphs. Roboto (bundled locally, not fetched at render time) covers the full
 * Turkish alphabet correctly.
 */
export function registerPdfFonts() {
  if (registered) return;
  registered = true;

  Font.register({
    family: "Roboto",
    fonts: [
      { src: path.join(process.cwd(), "src/assets/fonts/Roboto-Regular.woff") },
      {
        src: path.join(process.cwd(), "src/assets/fonts/Roboto-Bold.woff"),
        fontWeight: "bold",
      },
    ],
  });

  // Müşteri Bilgilendirme Formu (Luxury Card Variant) fontları — ikisi de
  // Türkçe karakterlerin tamamını kapsar (fontkit ile doğrulandı).
  // Zodiak: serif başlıklar; Plus Jakarta Sans: gövde (uygulamanın UI fontu).
  Font.register({
    family: "Zodiak",
    fonts: [
      { src: path.join(process.cwd(), "src/assets/fonts/Zodiak-Regular.ttf") },
      {
        src: path.join(process.cwd(), "src/assets/fonts/Zodiak-Bold.ttf"),
        fontWeight: "bold",
      },
    ],
  });

  Font.register({
    family: "Jakarta",
    fonts: [
      {
        src: path.join(
          process.cwd(),
          "src/assets/fonts/PlusJakartaSans-Regular.ttf"
        ),
        fontWeight: 400,
      },
      {
        src: path.join(
          process.cwd(),
          "src/assets/fonts/PlusJakartaSans-Medium.ttf"
        ),
        fontWeight: 500,
      },
      {
        src: path.join(
          process.cwd(),
          "src/assets/fonts/PlusJakartaSans-SemiBold.ttf"
        ),
        fontWeight: 600,
      },
      {
        src: path.join(
          process.cwd(),
          "src/assets/fonts/PlusJakartaSans-Bold.ttf"
        ),
        fontWeight: 700,
      },
    ],
  });
}

// ── Font ısıtma (PDF'lerde harf kaybı düzeltmesi) ───────────────────────────
// fontkit her glifi İLK istendiği anki karakterlerle süreç boyunca önbelleğe
// alır. Türkçe bileşik harflerin (Ş, Ğ, İ, ü…) temel parçası (S, G, I, u…)
// önce alt küme üretiminde bileşen olarak yüklenirse önbelleğe karakter
// bilgisi BOŞ girer; sonraki her PDF o harfi düşürür (görsel + metin katmanı).
// Kayıttan hemen sonra her font dosyası tam alfabeyle bir kez yerleştirilince
// her glif kendi karakteriyle önbelleğe girer. Her PDF rotası render'dan önce
// `ensurePdfFontsReady()`'yi bekler. Test: `npm run test:pdf-text`.
export const PDF_WARM_UP_CHARS =
  "ABCÇDEFGĞHIİJKLMNOÖPQRSŞTUÜVWXYZabcçdefgğhıijklmnoöpqrsştuüvwxyzÂâÎîÛû" +
  "0123456789 .,;:!?%&()[]{}+-–—=/\*@#'\"<>|~_^€₺$£·•…≈×÷²³°§";

type WarmableSource = {
  load: () => Promise<unknown>;
  data: { layout?: (text: string) => unknown } | null;
};

const warmedSources = new WeakSet<object>();
let warmUp: Promise<void> | null = null;

async function warmRegisteredFonts() {
  const families = Font.getRegisteredFonts() as unknown as Record<
    string,
    { sources: WarmableSource[] }
  >;
  for (const family of Object.values(families)) {
    for (const source of family.sources) {
      if (warmedSources.has(source)) continue;
      await source.load();
      source.data?.layout?.(PDF_WARM_UP_CHARS);
      warmedSources.add(source);
    }
  }
}

/** Fontları kaydeder ve (süreç başına bir kez) ısıtır. Her PDF render'ından önce bekleyin. */
export function ensurePdfFontsReady(): Promise<void> {
  registerPdfFonts();
  if (!warmUp) {
    warmUp = warmRegisteredFonts().catch((err) => {
      warmUp = null; // bir sonraki istekte yeniden denensin
      throw err;
    });
  }
  return warmUp;
}
