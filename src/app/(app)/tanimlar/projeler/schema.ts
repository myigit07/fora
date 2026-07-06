import { z } from "zod";

export const projectSchema = z.object({
  name: z.string().min(2, "Proje adı en az 2 karakter olmalıdır."),
  description: z.string().optional(),
});

export type ProjectFormValues = z.infer<typeof projectSchema>;
