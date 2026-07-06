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
}
