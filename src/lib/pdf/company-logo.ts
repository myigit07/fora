import path from "node:path";
import { readFile } from "node:fs/promises";
import { imageSizeError, LOGO_RENDER_LIMITS } from "@/lib/image-size";

export type PdfLogo = { data: Buffer; format: "png" | "jpg" } | null;

async function defaultLogo(): Promise<PdfLogo> {
  try {
    const data = await readFile(path.join(process.cwd(), "public", "fora-logo.png"));
    return { data, format: "png" };
  } catch {
    return null;
  }
}

/**
 * The company logo for a PDF (Müşteri Fişi, Acente Fişi, report PDF). The stored
 * data URI is header-checked BEFORE @react-pdf decodes it: a logo whose declared
 * dimensions exceed LOGO_RENDER_LIMITS (e.g. a crafted PNG uploaded before the
 * upload-time re-encode existed) falls back to the default logo instead of making
 * png-js allocate width × height × 4 bytes on every render.
 */
export async function loadCompanyLogo(logoUrl: string | null): Promise<PdfLogo> {
  const m = logoUrl?.match(/^data:image\/(png|jpeg);base64,(.+)$/);
  if (m) {
    const data = Buffer.from(m[2], "base64");
    if (!imageSizeError(data, LOGO_RENDER_LIMITS)) {
      return { data, format: m[1] === "png" ? "png" : "jpg" };
    }
    console.warn("[pdf] stored company logo exceeds render limits; using default logo");
  }
  return defaultLogo();
}
