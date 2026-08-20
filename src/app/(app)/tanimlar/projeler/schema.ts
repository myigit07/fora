import { z } from "zod";

// Used by the "Yeni Proje Ekle" quick dialog on the list — the full detail is
// filled in on the Proje Kartı afterwards.
export const projectSchema = z.object({
  name: z.string().min(2, "Proje adı en az 2 karakter olmalıdır."),
  description: z.string().optional(),
});

export type ProjectFormValues = z.infer<typeof projectSchema>;

// The full Proje Kartı form. `completionPercent` is required (0-100). Toplam
// daire adedi / Daire tipi kırılımı are NOT here — they are computed from linked
// Daire records, never entered. The numeric inputs are normalised to a number
// or `undefined` in the client (empty field -> undefined), so plain optional
// numbers keep the resolver input/output types aligned (no z.preprocess).
export const projectCardSchema = z.object({
  name: z.string().min(2, "Proje adı en az 2 karakter olmalıdır."),
  description: z.string().optional(),
  province: z.string().optional(),
  district: z.string().optional(),
  neighborhood: z.string().optional(),
  ada: z.string().optional(),
  parsel: z.string().optional(),
  address: z.string().optional(),
  landAreaM2: z.number().nonnegative("Değer negatif olamaz.").optional(),
  projectType: z.string().optional(),
  blockCount: z
    .number()
    .int("Tam sayı giriniz.")
    .nonnegative("Değer negatif olamaz.")
    .optional(),
  plannedCompletionDate: z.date().optional(),
  completionPercent: z
    .number()
    .int("Tam sayı giriniz.")
    .min(0, "0'dan küçük olamaz.")
    .max(100, "100'den büyük olamaz."),
  constructionStatus: z.string().optional(),
  // Free-form names now (was z.enum(SITE_FEATURES)): the option set is the
  // per-company SiteFeatureOption catalog, so the fixed enum would reject
  // admin-added names. Stored as-is (deduped via parseSiteFeatures in the
  // action), mirroring the new-sale apartmentFeatures multiselect.
  siteFeatures: z.array(z.string()).optional(),
  // "Dükkan özellikleri" — same free-form pattern as siteFeatures (option set is
  // the per-company StoreFeatureOption catalog; NO fixed z.enum so admin-added
  // names survive). Deduped via parseStoreFeatures in the action.
  storeFeatures: z.array(z.string()).optional(),
});

export type ProjectCardFormValues = z.infer<typeof projectCardSchema>;
