import { getFileBytes } from "@/lib/storage";
import type { ContractImage } from "./fill";

// A4 printable area (page minus ~1" default Word margins), in px at 96 DPI —
// the image module converts px→EMU at 96 DPI, so the on-page size matches.
const MM_TO_PX = 96 / 25.4;
const MAX_W_PX = Math.round(165 * MM_TO_PX); // ~624
const MAX_H_PX = Math.round(245 * MM_TO_PX); // ~926
// Large architectural scans are fine (e.g. 8000 × 6000 = 48 MP); beyond this a
// plan is not embedded.
const PLAN_SHARP_INPUT_PIXEL_LIMIT = 60_000_000;

// Classify uploaded floor-plan bytes by content signature (magic bytes), not the
// stored key/extension. Only png/jpg embed; pdf is flagged (not embedded yet).
function detectPlanKind(bytes: Uint8Array): "image" | "pdf" | "other" {
  if (bytes.length >= 4) {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
      return "image"; // PNG
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image"; // JPEG
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)
      return "pdf"; // %PDF
  }
  return "other";
}

// Scale to fit within the printable area, preserving aspect ratio (no cropping).
function fitToPage(w0: number, h0: number): { width: number; height: number } {
  if (!w0 || !h0) return { width: MAX_W_PX, height: MAX_H_PX };
  const scale = Math.min(MAX_W_PX / w0, MAX_H_PX / h0);
  return { width: Math.max(1, Math.round(w0 * scale)), height: Math.max(1, Math.round(h0 * scale)) };
}

// label: optional human tag (e.g. daire no) so bundled warnings say WHICH daire.
export type FloorPlanApartment = { id: string; planKey: string | null; label?: string };

// For the given apartments, fetch each image floor plan from R2, size it
// fit-to-page, and return an images map (keyed by apartment id) plus non-blocking
// warnings (PDF plans / unreadable / non-image). Apartments with no planKey are
// skipped silently (the current norm). Never throws — a bad plan degrades to a
// warning so contract generation always completes.
export async function buildFloorPlanImages(
  apartments: FloorPlanApartment[]
): Promise<{ images: Record<string, ContractImage>; warnings: string[] }> {
  const images: Record<string, ContractImage> = {};
  const warnings: string[] = [];

  // Lazy sharp: the native module is loaded (and memoised) only when we actually
  // have an image plan to embed. A top-level `import sharp` would load the native
  // binary whenever this module sits anywhere in the import chain (e.g. the Müşteri
  // Kartı page imports the contract-fill graph), crashing the whole page if sharp
  // is broken/missing — even though that page never generates a contract. Loading
  // it here also means a broken sharp during real generation is caught by the
  // per-plan try/catch below and degrades to a warning instead of throwing.
  let sharp: typeof import("sharp").default | undefined;

  for (const apt of apartments) {
    if (!apt.planKey) continue; // no plan — normal, no warning
    const prefix = apt.label ? `Daire ${apt.label}: ` : "";
    let bytes: Uint8Array;
    try {
      bytes = await getFileBytes(apt.planKey);
    } catch {
      warnings.push(`${prefix}Kat planı okunamadı, sözleşmeye eklenemedi.`);
      continue;
    }
    const kind = detectPlanKind(bytes);
    if (kind === "pdf") {
      warnings.push(`${prefix}Kat planı PDF formatında, sözleşmeye eklenemedi.`);
      continue;
    }
    if (kind !== "image") {
      warnings.push(`${prefix}Kat planı desteklenmeyen formatta, sözleşmeye eklenemedi.`);
      continue;
    }
    try {
      if (!sharp) sharp = (await import("sharp")).default;
      // Explicit pixel cap (sharp's default is ~268 MP): a plan image declaring more
      // is rejected from its header before decode and lands in the warning below.
      const meta = await sharp(bytes, { limitInputPixels: PLAN_SHARP_INPUT_PIXEL_LIMIT }).metadata();
      const target = fitToPage(meta.width ?? 0, meta.height ?? 0);
      // Downscale-on-embed: re-encode at the fit-to-page pixel size instead of
      // embedding the original (up to 10 MB) full-res bytes — keeps the generated
      // .docx small so a large plan can't push it past the R2 upload limit. Same
      // format as the source; fit:"inside" preserves aspect (never crops/stretches),
      // and the resized buffer's ACTUAL dimensions are what we hand the image
      // module, so on-page size matches the embedded pixels exactly.
      const pipeline = sharp(bytes, { limitInputPixels: PLAN_SHARP_INPUT_PIXEL_LIMIT }).resize(target.width, target.height, {
        fit: "inside",
        withoutEnlargement: false,
      });
      const { data, info } = await (meta.format === "jpeg"
        ? pipeline.jpeg({ quality: 82 })
        : pipeline.png({ compressionLevel: 9 })
      ).toBuffer({ resolveWithObject: true });
      images[apt.id] = { buffer: data, width: info.width, height: info.height };
    } catch {
      warnings.push(`${prefix}Kat planı işlenemedi, sözleşmeye eklenemedi.`);
    }
  }

  return { images, warnings };
}
