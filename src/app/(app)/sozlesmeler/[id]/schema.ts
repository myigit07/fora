import { z } from "zod";

// Sözleşme Kartı "Sözleşme Notu" — Müşteri/Daire/Acente notlarıyla aynı kural.
export const contractNoteSchema = z.object({
  content: z
    .string()
    .min(1, "Not içeriği boş olamaz.")
    .max(5000, "Not en fazla 5000 karakter olabilir."),
});

export type ContractNoteValues = z.infer<typeof contractNoteSchema>;
