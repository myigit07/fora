// In-app links for sensitive R2 files. Pages never presign these: the link goes
// through src/app/api/dosyalar/[tur]/[id]/route.ts (permission + tenant check,
// one DOWNLOAD audit row, then a 60 s presigned redirect).
export type SensitiveFileKind = "pasaport" | "uretilen-sozlesme" | "imzali-sozlesme" | "imza-sirkuleri";

export function sensitiveFileLink(kind: SensitiveFileKind, id: string): string {
  return `/api/dosyalar/${kind}/${encodeURIComponent(id)}`;
}
