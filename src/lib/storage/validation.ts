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

// Word (.docx) — an OOXML file, i.e. a ZIP archive. Only the Firma Kartı
// contract-template upload opts into this type via DOCX_ONLY_TYPES; it is
// deliberately NOT part of DEFAULT_ALLOWED_TYPES so the existing photo/PDF
// fields keep rejecting it.
export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const MAX_DOCX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

// Real MIME type -> canonical stored file extension.
export const ALLOWED_UPLOAD_TYPES = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  [DOCX_MIME]: "docx",
} as const;

export type AllowedMimeType = keyof typeof ALLOWED_UPLOAD_TYPES;
export type AllowedExtension = (typeof ALLOWED_UPLOAD_TYPES)[AllowedMimeType];

// The default accepted set (pdf/png/jpg) — unchanged from the original three so
// every existing caller behaves exactly as before. docx is opt-in only.
export const DEFAULT_ALLOWED_TYPES: readonly AllowedMimeType[] = [
  "application/pdf",
  "image/png",
  "image/jpeg",
];

export const DOCX_ONLY_TYPES = [DOCX_MIME] as const;

// PDF-only opt-in (Sözleşme Kartı "İmzalı Sözleşme" upload — scans must be PDF,
// photos/images are rejected). Uses the default 10 MB limit.
export const PDF_ONLY_TYPES = ["application/pdf"] as const;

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
  [DOCX_MIME]: "Word (.docx)",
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
  // DOCX (OOXML) is a ZIP archive: "PK\x03\x04". The ZIP signature alone can't
  // distinguish .docx from other OOXML/zip files, so this is a first-pass gate —
  // callers that accept docx pair it with a structural check (word/document.xml)
  // before trusting the file (see the contract-template upload action).
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    return DOCX_MIME;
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
  const allowedTypes = constraints?.allowedTypes ?? DEFAULT_ALLOWED_TYPES;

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
