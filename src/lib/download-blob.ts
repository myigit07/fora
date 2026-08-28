// Client-side file download helpers with mobile-safe timing.
//
// The naive pattern — create a blob URL, click a hidden `<a download>`, then
// immediately `URL.revokeObjectURL` — breaks on mobile: the browser reads the
// blob asynchronously (only AFTER the user confirms the native "download this
// file?" prompt), so revoking the URL right after `click()` aborts the download.
// We defer cleanup instead. Callers must ALSO defer any router.refresh() /
// revalidation by DOWNLOAD_REFRESH_DELAY_MS — an immediate RSC re-render races
// with (and on mobile can cancel) the still-pending download.

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// Long enough for a slow mobile download prompt to be confirmed and read.
const REVOKE_DELAY_MS = 60_000;

// Recommended wait before a post-download router.refresh() so the download
// prompt initiates first.
export const DOWNLOAD_REFRESH_DELAY_MS = 3000;

export function downloadBlob(
  bytes: BlobPart,
  fileName: string,
  mimeType: string
) {
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  // Defer cleanup — revoking synchronously aborts the async mobile download.
  window.setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, REVOKE_DELAY_MS);
}

// Decodes a base64 .docx payload (as returned by the contract-generation
// actions) and triggers a download.
export function downloadDocxBase64(fileBase64: string, fileName: string) {
  const binary = atob(fileBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  downloadBlob(bytes, fileName, DOCX_MIME);
}
