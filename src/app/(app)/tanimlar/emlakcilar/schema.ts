import { z } from "zod";

const optionalEmail = z
  .string()
  .email("Geçerli bir e-posta adresi girin.")
  .optional()
  .or(z.literal(""));

export const agentSchema = z.object({
  name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
  firmName: z.string().optional(),
  phone: z.string().optional(),
  email: optionalEmail,
});

export type AgentFormValues = z.infer<typeof agentSchema>;

// The full Acente Kartı form. `firmName` is the Ünvan (agency title, reused). The
// existing scalar fields (name/firmName/phone/email) plus the Step-6 additions
// are all editable here; the note, bank accounts and office addresses are their
// own append/add-remove flows (related tables), the signature circular is a file.
export const agentCardSchema = z.object({
  name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
  firmName: z.string().optional(),
  phone: z.string().optional(),
  email: optionalEmail,
  taxNo: z.string().optional(),
  owner: z.string().optional(),
  authorizedPerson: z.string().optional(),
  legalAddress: z.string().optional(),
  collectionAuthorizedPerson: z.string().optional(),
  commissionRateNote: z.string().optional(),
});

export type AgentCardValues = z.infer<typeof agentCardSchema>;

export const agentNoteSchema = z.object({
  content: z.string().trim().min(1, "Not içeriği boş olamaz."),
});

export type AgentNoteValues = z.infer<typeof agentNoteSchema>;

export const agentOfficeAddressSchema = z.object({
  label: z.string().optional(),
  address: z.string().trim().min(1, "Adres boş olamaz."),
});

export type AgentOfficeAddressValues = z.infer<typeof agentOfficeAddressSchema>;
