import { z } from "zod";

// NOT (Part C): createUserSchema / editUserSchema kaldırıldı — kullanıcı ekleme/
// düzenleme artık yalnızca /admin panelinde. Burada sadece satış formundaki
// "Yeni Satış Temsilcisi Ekle" hızlı kaydının şeması kalır.
export const quickSalesManagerSchema = z.object({
  name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
});

export type QuickSalesManagerValues = z.infer<typeof quickSalesManagerSchema>;
