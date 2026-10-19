/**
 * Post-login redirect target from an untrusted `callbackUrl` query param. Only a
 * same-origin path is accepted: it must start with a single "/" — never "//" or
 * "/\" (both are protocol-relative URLs to another host in browsers) — and carry
 * no control characters or backslashes. Anything else falls back to "/".
 */
export function safeCallbackUrl(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/")) return "/";
  if (raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return "/";
  return raw;
}
