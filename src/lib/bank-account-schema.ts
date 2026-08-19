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

// Firma Kartı (CompanyBankAccount) uses a richer 6-field shape (contract-linkage
// revision): the old combined `bankNameBranch` is split into separate Banka Adı /
// Şube Adı, plus new Hesap Adı and Banka Adresi. The Acente Kartı keeps the
// simpler `bankAccountSchema` above (its bank details don't feed contracts), so
// the two intentionally diverge here rather than overloading one schema.
export const companyBankAccountSchema = z.object({
  currency: z.string().trim().min(1, "Para birimi gereklidir."),
  bankName: z.string().trim().min(1, "Banka adı gereklidir."),
  branchName: z.string().trim().optional(),
  accountName: z.string().trim().optional(),
  bankAddress: z.string().trim().optional(),
  iban: z
    .string()
    .trim()
    .min(5, "Geçerli bir IBAN giriniz.")
    .max(40, "IBAN çok uzun."),
  swift: z.string().trim().optional(),
});

export type CompanyBankAccountValues = z.infer<typeof companyBankAccountSchema>;

// Normalises an IBAN/SWIFT to uppercase, no internal whitespace. Shared by the
// company/agent bank-account actions.
export function normalizeBankCode(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}
