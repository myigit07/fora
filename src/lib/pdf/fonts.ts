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
