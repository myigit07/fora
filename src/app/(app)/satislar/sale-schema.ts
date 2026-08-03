import { z } from "zod";

export const installmentSchema = z.object({
  dueDate: z.date({ message: "Vade tarihi gereklidir." }),
  amountEur: z.number().positive("Tutar pozitif olmalıdır."),
});

export const COMMISSION_RATE = 0.15;

export const saleFormSchema = z
  .object({
    projectId: z.string().min(1, "Proje seçiniz."),
    apartmentId: z.string().min(1, "Daire seçiniz."),
    customerId: z.string().min(1, "Müşteri seçiniz."),
    agentId: z.string().optional(),
    salesRepId: z.string().min(1, "Satış temsilcisi seçiniz."),
    salesManagerId: z.string().min(1, "Satış sorumlusu seçiniz."),
    contractDate: z.date({ message: "Sözleşme tarihi gereklidir." }),

    listPriceEur: z.number().positive("Liste fiyatı pozitif olmalıdır."),
    companyDiscountEur: z.number().min(0, "İndirim negatif olamaz."),
    agentCommissionDiscountEur: z.number().min(0, "İndirim negatif olamaz."),
    extraWorksAmountEur: z.number().min(0, "Tutar negatif olamaz."),

    installments: z
      .array(installmentSchema)
      .max(200, "Tek seferde en fazla 200 taksit eklenebilir."),

    notes: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const commissionDiscount = data.agentId ? data.agentCommissionDiscountEur : 0;
    const discountTotal = data.companyDiscountEur + commissionDiscount;
    if (data.listPriceEur - discountTotal <= 0) {
      ctx.addIssue({
        code: "custom",
        message: "İndirimler liste fiyatından büyük olamaz.",
        path: ["companyDiscountEur"],
      });
    }
    if (data.agentId) {
      const maxCommissionDiscount = data.listPriceEur * COMMISSION_RATE;
      if (data.agentCommissionDiscountEur > maxCommissionDiscount) {
        ctx.addIssue({
          code: "custom",
          message: "Komisyon indirimi, komisyon tutarından büyük olamaz.",
          path: ["agentCommissionDiscountEur"],
        });
      }
    }
  });

export type SaleFormValues = z.infer<typeof saleFormSchema>;

export const customerQuickSchema = z.object({
  name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
  nationality: z.string().optional(),
  phone: z.string().optional(),
  email: z
    .string()
    .email("Geçerli bir e-posta adresi girin.")
    .optional()
    .or(z.literal("")),
  notes: z.string().optional(),
});

export type CustomerQuickValues = z.infer<typeof customerQuickSchema>;
