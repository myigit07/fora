import { randomInt } from "node:crypto";
import { errorSummary } from "@/lib/log-safe";
import { UserError } from "@/lib/user-error";

// Error text that reaches the client from a server action or route. Only a
// UserError — an intentional, user-facing business/validation message — is shown
// verbatim. Anything else (Prisma, R2/AWS SDK, runtime bugs) may carry internals
// or customer data in its message, so the client gets a generic Turkish text with
// a short reference code and the server logs that code with errorSummary only.

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I

function errorRef(): string {
  let ref = "";
  for (let i = 0; i < 6; i++) ref += REF_ALPHABET[randomInt(REF_ALPHABET.length)];
  return ref;
}

/**
 * The text for an unexpected error with its reference code. `lead` may name what
 * failed in user terms (e.g. "Dosya yüklenemedi") — never internals.
 */
export function unexpectedErrorMessage(ref: string, lead = "Bir hata oluştu"): string {
  return `${lead} (kod: ${ref}). Sorun devam ederse bu kodu iletin.`;
}

/**
 * The message to return as `{ error }` from a catch. `scope` names the
 * action/area in the server log (never personal data); `lead` optionally names
 * the failed operation for the user (default "Bir hata oluştu").
 */
export function actionErrorMessage(e: unknown, scope: string, lead?: string): string {
  if (e instanceof UserError) return e.message;
  const ref = errorRef();
  console.error(`[${scope}] beklenmeyen hata (kod: ${ref})`, errorSummary(e));
  return unexpectedErrorMessage(ref, lead);
}
