import { z } from "zod";

// The full Firma Kartı form. `name` is the firma unvanı (reused Company.name).
// contactPhones/contactEmails are repeatable simple strings; salesContactUserIds
// are the ids of existing users designated as sales authorities (verified against
// the company server-side). Empty rows are filtered client-side before submit.
export const companyCardSchema = z.object({
  name: z.string().trim().min(2, "Firma unvanı en az 2 karakter olmalıdır."),
  address: z.string().trim().optional(),
  contactPhones: z.array(z.string().trim().min(1, "Telefon boş olamaz.")).optional(),
  contactEmails: z
    .array(z.string().trim().email("Geçerli bir e-posta adresi giriniz."))
    .optional(),
  salesContactUserIds: z.array(z.string().min(1)).optional(),
});

export type CompanyCardValues = z.infer<typeof companyCardSchema>;

// A single bank-account record, added via the Firma Kartı modal. `currency` is a
// value from the CurrencyOption catalog. IBAN/SWIFT are normalised (uppercase, no
// spaces) in the action before storage.
export const companyBankAccountSchema = z.object({
  currency: z.string().trim().min(1, "Para birimi gereklidir."),
  bankNameBranch: z.string().trim().min(1, "Banka adı - şubesi gereklidir."),
  iban: z
    .string()
    .trim()
    .min(5, "Geçerli bir IBAN giriniz.")
    .max(40, "IBAN çok uzun."),
  swift: z.string().trim().optional(),
});

export type CompanyBankAccountValues = z.infer<typeof companyBankAccountSchema>;

// Narrows an unknown JSON value (Company.contactPhones / contactEmails) to a
// clean string array, dropping non-strings and empties.
export function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}
