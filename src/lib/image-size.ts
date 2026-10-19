// Image dimensions straight from the file header — NO decoding. A tiny PNG/JPEG
// can declare e.g. 50 000 × 50 000 px; decoders (png-js inside @react-pdf, sharp)
// allocate width × height × channels up front, so the size must be checked
// before any decode. Pure module (Buffer only).

export type ImageSize = { format: "png" | "jpeg"; width: number; height: number };

export function readImageSize(buf: Uint8Array): ImageSize | null {
  // PNG: 8-byte signature, then the IHDR chunk (length, "IHDR", width, height).
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[12] === 0x49 && buf[13] === 0x48 && buf[14] === 0x44 && buf[15] === 0x52
  ) {
    const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return { format: "png", width: v.getUint32(16), height: v.getUint32(20) };
  }
  // JPEG: walk the marker segments to the first SOFn (C0–CF except C4/C8/CC).
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let p = 2;
    while (p + 9 < buf.length) {
      if (buf[p] !== 0xff) return null;
      const marker = buf[p + 1];
      if (marker === 0xff) { p += 1; continue; } // fill byte
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { p += 2; continue; }
      const len = (buf[p + 2] << 8) | buf[p + 3];
      if (len < 2) return null;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = (buf[p + 5] << 8) | buf[p + 6];
        const width = (buf[p + 7] << 8) | buf[p + 8];
        return { format: "jpeg", width, height };
      }
      if (marker === 0xd9 || marker === 0xda) return null; // EOI / scan data before any SOF
      p += 2 + len;
    }
  }
  return null;
}

export type ImageLimits = { maxSide: number; maxPixels: number };

/** Turkish error when the image is unreadable or too large, else null. */
export function imageSizeError(buf: Uint8Array, limits: ImageLimits, label = "Görsel"): string | null {
  const size = readImageSize(buf);
  if (!size || size.width < 1 || size.height < 1) return `${label} okunamadı (yalnız PNG veya JPEG).`;
  if (size.width > limits.maxSide || size.height > limits.maxSide || size.width * size.height > limits.maxPixels) {
    return `${label} boyutu çok büyük (${size.width}×${size.height} piksel).`;
  }
  return null;
}

// Logo upload: what we accept before re-encoding with sharp (output ≤ 1000 px).
export const LOGO_UPLOAD_LIMITS: ImageLimits = { maxSide: 8000, maxPixels: 25_000_000 };
// Stored logos at PDF render time (re-encoded ones are ≤ 1000 px; older uploads
// may be larger) — beyond this the PDF falls back to the default logo.
export const LOGO_RENDER_LIMITS: ImageLimits = { maxSide: 4000, maxPixels: 16_000_000 };
// Client chart captures in the report PDF (≈ on-screen width × 2).
export const CHART_IMAGE_LIMITS: ImageLimits = { maxSide: 6000, maxPixels: 12_000_000 };
