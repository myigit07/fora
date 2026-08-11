import { z } from "zod";

// Müşteri Kartı scalar fields. Only `name` is required; everything else is
// optional and stored as null when blank. `nationality` is the "Ana uyruk"
// field. Photo / passport PDF uploads are handled by dedicated actions, not
// this form, and the note is history-tracked separately (see customerNoteSchema).
export const customerSchema = z.object({
  name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
  nationality: z.string().optional(),
  dateOfBirth: z.date().optional(),
  motherName: z.string().optional(),
  fatherName: z.string().optional(),
  passportNo: z.string().optional(),
  passportCountry: z.string().optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z
    .string()
    .email("Geçerli bir e-posta adresi girin.")
    .optional()
    .or(z.literal("")),
});

export type CustomerFormValues = z.infer<typeof customerSchema>;

export const customerNoteSchema = z.object({
  content: z
    .string()
    .min(1, "Not içeriği boş olamaz.")
    .max(5000, "Not en fazla 5000 karakter olabilir."),
});

export type CustomerNoteValues = z.infer<typeof customerNoteSchema>;
