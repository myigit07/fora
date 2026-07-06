import { z } from "zod";

export const companyNameSchema = z.object({
  name: z.string().min(2, "Firma adı en az 2 karakter olmalıdır."),
});

export type CompanyNameValues = z.infer<typeof companyNameSchema>;
