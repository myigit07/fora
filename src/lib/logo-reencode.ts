// Company logo re-encode (server-only). The upload is header-checked first
// (imageSizeError), then decoded ONCE here by sharp with an explicit pixel cap and
// re-encoded at ≤ LOGO_MAX_SIDE px — only this output is stored, so a crafted
// file (forged dimensions, odd chunks, metadata) never reaches the PDF renderer.
// sharp is imported lazily, like src/lib/contract/floor-plan.ts.

export const LOGO_MAX_SIDE = 1000;
export const LOGO_SHARP_INPUT_PIXEL_LIMIT = 25_000_000;

export async function reencodeLogo(
  bytes: Buffer,
  mime: "image/png" | "image/jpeg"
): Promise<{ ok: true; data: Buffer } | { ok: false; error: string }> {
  const sharp = (await import("sharp")).default;
  try {
    const pipeline = sharp(bytes, { limitInputPixels: LOGO_SHARP_INPUT_PIXEL_LIMIT, failOn: "error" })
      .rotate() // honour EXIF orientation, then metadata is dropped on output
      .resize(LOGO_MAX_SIDE, LOGO_MAX_SIDE, { fit: "inside", withoutEnlargement: true });
    const data =
      mime === "image/png"
        ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
        : await pipeline.jpeg({ quality: 90 }).toBuffer();
    return { ok: true, data };
  } catch {
    return { ok: false, error: "Logo işlenemedi. Lütfen geçerli bir PNG veya JPEG dosyası yükleyin." };
  }
}
