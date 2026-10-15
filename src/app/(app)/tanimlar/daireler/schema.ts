import { z } from "zod";

export const apartmentStatusEnum = z.enum(["MUSAIT", "SATILDI", "REZERVE"]);

export const apartmentSchema = z.object({
  unitNo: z.string().min(1, "Daire no gereklidir."),
  floor: z.number().int("Kat tam sayı olmalıdır."),
  type: z.string().min(1, "Tip gereklidir."),
  orientation: z.string().optional(),
  areaM2: z.number().positive("Alan pozitif olmalıdır."),
  // Liste Fiyatı (Brüt) — Apartment.listPrice, listPriceCurrency biriminde.
  // İsteğe bağlı (boş = fiyat yok); Daire Kartı alanıyla aynı kural.
  listPriceEur: z.number().nonnegative("Değer negatif olamaz.").optional(),
  status: apartmentStatusEnum,
});

export type ApartmentFormValues = z.infer<typeof apartmentSchema>;

export const bulkApartmentSchema = z.object({
  prefix: z.string().optional(),
  startNo: z.number().int("Tam sayı olmalıdır.").min(0),
  endNo: z.number().int("Tam sayı olmalıdır.").min(0),
  floor: z.number().int("Kat tam sayı olmalıdır."),
  type: z.string().min(1, "Tip gereklidir."),
  orientation: z.string().optional(),
  areaM2: z.number().positive("Alan pozitif olmalıdır."),
});

export type BulkApartmentFormValues = z.infer<typeof bulkApartmentSchema>;

// The full Daire Kartı form. `areaM2` is Brüt m² (required, from the existing
// column); netAreaM2/bathroomCount/balconyCount/listPriceEur are the optional
// Step-4 extras. Numeric inputs are normalised to a number or `undefined` in the
// client (empty -> undefined), so plain optionals keep resolver types aligned.
// Ada/Parsel/Adres are NOT here — they come from the linked project. The plan
// file is handled outside this schema (multipart upload), not as a form value.
export const apartmentCardSchema = z.object({
  unitNo: z.string().min(1, "Daire no gereklidir."),
  floor: z.number().int("Kat tam sayı olmalıdır."),
  type: z.string().min(1, "Tip gereklidir."),
  orientation: z.string().optional(),
  areaM2: z.number().positive("Brüt m² pozitif olmalıdır."),
  netAreaM2: z.number().positive("Net m² pozitif olmalıdır.").optional(),
  bathroomCount: z
    .number()
    .int("Tam sayı giriniz.")
    .nonnegative("Değer negatif olamaz.")
    .optional(),
  balconyCount: z
    .number()
    .int("Tam sayı giriniz.")
    .nonnegative("Değer negatif olamaz.")
    .optional(),
  listPriceEur: z.number().nonnegative("Değer negatif olamaz.").optional(),
  status: apartmentStatusEnum,
});

export type ApartmentCardFormValues = z.infer<typeof apartmentCardSchema>;

export const apartmentNoteSchema = z.object({
  content: z.string().trim().min(1, "Not içeriği boş olamaz."),
});

export type ApartmentNoteValues = z.infer<typeof apartmentNoteSchema>;
