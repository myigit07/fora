import { headers } from "next/headers";

// The per-request CSP nonce set by src/proxy.ts (x-nonce request header), for our
// own inline <script>s. Reading headers() makes the calling page dynamic — every
// page already is (the root layout reads it), which a nonce requires anyway.
export async function getCspNonce(): Promise<string | undefined> {
  return (await headers()).get("x-nonce") ?? undefined;
}
