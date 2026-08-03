import { z } from "zod";

export const userRoleEnum = z.enum(["YONETICI", "FINANS", "SATIS"]);

export const createUserSchema = z.object({
  name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
  email: z.string().email("Geçerli bir e-posta adresi girin."),
  role: userRoleEnum,
  isActive: z.boolean(),
  password: z.string().min(8, "Şifre en az 8 karakter olmalıdır."),
});

export const editUserSchema = z.object({
  name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
  email: z.string().email("Geçerli bir e-posta adresi girin."),
  role: userRoleEnum,
  isActive: z.boolean(),
  password: z
    .string()
    .min(8, "Şifre en az 8 karakter olmalıdır.")
    .optional()
    .or(z.literal("")),
});

export const quickSalesManagerSchema = z.object({
  name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
});

export type CreateUserValues = z.infer<typeof createUserSchema>;
export type EditUserValues = z.infer<typeof editUserSchema>;
export type QuickSalesManagerValues = z.infer<typeof quickSalesManagerSchema>;
