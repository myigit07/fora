// File-upload validation for R2 storage. Following the project convention
// (see the logo upload in firma-ayarlari/actions.ts and the .xlsx check in
// ice-aktar/actions.ts), uploaded bytes are validated by CONTENT SIGNATURE
// (magic bytes), not just a client-declared MIME type which can be spoofed.

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB (default)

// Tighter constraints for the Müşteri Kartı photo field (see storage/index.ts
// callers): image-only, max 3 MB. These reuse the same validator below rather
// than forking the signature-detection logic.
export const MAX_PHOTO_SIZE_BYTES = 3 * 1024 * 1024; // 3 MB
export const IMAGE_ONLY_TYPES = ["image/png", "image/jpeg"] as const;

// Real MIME type -> canonical stored file extension.
export const ALLOWED_UPLOAD_TYPES = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
} as const;

export type AllowedMimeType = keyof typeof ALLOWED_UPLOAD_TYPES;
export type AllowedExtension = (typeof ALLOWED_UPLOAD_TYPES)[AllowedMimeType];

// Optional per-call overrides. Defaults preserve the original behaviour
// (10 MB, pdf/png/jpg) so existing callers are unaffected.
export type UploadConstraints = {
  maxBytes?: number;
  allowedTypes?: readonly AllowedMimeType[];
};

export type FileValidationResult =
  | { ok: true; mimeType: AllowedMimeType; extension: AllowedExtension }
  | { ok: false; error: string };

const MIME_LABELS: Record<AllowedMimeType, string> = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPG",
};

/** "PNG veya JPG" / "PDF, PNG veya JPG" — a human list for error messages. */
function describeAllowedTypes(types: readonly AllowedMimeType[]): string {
  const labels = types.map((t) => MIME_LABELS[t]);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} veya ${labels[labels.length - 1]}`;
}

/** Detects an allowed type from the leading magic bytes, or null if unknown. */
function detectMimeFromSignature(bytes: Uint8Array): AllowedMimeType | null {
  // PDF: "%PDF-"
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  return null;
}

/**
 * Validates size and content signature. `declaredType` (e.g. a browser-supplied
 * File.type) is optional and, when present, must not contradict the real
 * signature — but the signature is always the source of truth. `constraints`
 * lets a caller tighten the size limit and/or restrict the accepted types
 * (e.g. image-only, 3 MB for the customer photo) without duplicating any of the
 * detection logic below.
 */
export function validateUploadFile(
  bytes: Uint8Array,
  declaredType?: string | null,
  constraints?: UploadConstraints
): FileValidationResult {
  const maxBytes = constraints?.maxBytes ?? MAX_FILE_SIZE_BYTES;
  const allowedTypes =
    constraints?.allowedTypes ??
    (Object.keys(ALLOWED_UPLOAD_TYPES) as AllowedMimeType[]);

  if (bytes.length === 0) {
    return { ok: false, error: "Dosya boş." };
  }
  if (bytes.length > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return { ok: false, error: `Dosya boyutu ${maxMb} MB sınırını aşıyor.` };
  }

  const mimeType = detectMimeFromSignature(bytes);
  if (!mimeType || !allowedTypes.includes(mimeType)) {
    return {
      ok: false,
      error: `Yalnızca ${describeAllowedTypes(allowedTypes)} dosyaları yüklenebilir.`,
    };
  }

  // Reject an obvious content-type/content mismatch (jpg/jpeg treated as equal).
  const normalizedDeclared = declaredType === "image/jpg" ? "image/jpeg" : declaredType;
  if (normalizedDeclared && normalizedDeclared !== mimeType) {
    return { ok: false, error: "Dosya türü içerikle uyuşmuyor." };
  }

  return { ok: true, mimeType, extension: ALLOWED_UPLOAD_TYPES[mimeType] };
}
