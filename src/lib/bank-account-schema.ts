import { z } from "zod";

// Shared validation for a single bank-account record, used by both the Firma
// Kartı (CompanyBankAccount) and the Acente Kartı (AgentBankAccount). `currency`
// is a value from the CurrencyOption catalog; IBAN/SWIFT are normalised
// (uppercase, no spaces) in the action before storage.
export const bankAccountSchema = z.object({
  currency: z.string().trim().min(1, "Para birimi gereklidir."),
  bankNameBranch: z.string().trim().min(1, "Banka adı - şubesi gereklidir."),
  iban: z
    .string()
    .trim()
    .min(5, "Geçerli bir IBAN giriniz.")
    .max(40, "IBAN çok uzun."),
  swift: z.string().trim().optional(),
});

export type BankAccountValues = z.infer<typeof bankAccountSchema>;

// Normalises an IBAN/SWIFT to uppercase, no internal whitespace. Shared by the
// company/agent bank-account actions.
export function normalizeBankCode(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}
