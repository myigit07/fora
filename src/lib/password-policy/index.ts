import { COMMON_PASSWORDS } from "./common-passwords";

// Server-side password rules for every place a password is set (today: the
// /admin create/update user actions). Pure module — no DB, no bcrypt.
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 72; // bcrypt ignores bytes beyond 72
export const BCRYPT_COST = 12;

const COMMON = new Set(COMMON_PASSWORDS);

/** Returns a Turkish error message, or null when the password is acceptable. */
export function passwordPolicyError(
  password: string,
  context: { email?: string; name?: string } = {}
): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Şifre en az ${MIN_PASSWORD_LENGTH} karakter olmalıdır.`;
  }
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_LENGTH) {
    return `Şifre en fazla ${MAX_PASSWORD_LENGTH} bayt olabilir.`;
  }
  const lower = password.toLocaleLowerCase("tr-TR");
  if (COMMON.has(password.toLowerCase()) || COMMON.has(lower)) {
    return "Bu şifre çok yaygın; daha tahmin edilmesi zor bir şifre seçin.";
  }
  if (new Set(password).size < 5) {
    return "Şifre en az 5 farklı karakter içermelidir.";
  }
  const emailLocal = context.email?.split("@")[0]?.toLocaleLowerCase("tr-TR");
  if (emailLocal && emailLocal.length >= 4 && lower.includes(emailLocal)) {
    return "Şifre e-posta adresini içermemelidir.";
  }
  const nameParts = (context.name ?? "")
    .toLocaleLowerCase("tr-TR")
    .split(/\s+/)
    .filter((p) => p.length >= 4);
  if (nameParts.some((p) => lower.includes(p))) {
    return "Şifre kullanıcının adını içermemelidir.";
  }
  return null;
}
