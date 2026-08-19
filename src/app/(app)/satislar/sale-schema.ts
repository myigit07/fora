import { z } from "zod";
import { SALES_CHANNELS, EXPENSE_PAYERS } from "@/lib/labels";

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
    // Acente is REQUIRED only for the "Acente İle Satış" channel (enforced in the
    // superRefine below); for the two direct-sale channels it is hidden/cleared.
    // The DB column stays nullable so pre-existing sales are untouched.
    agentId: z.string().optional(),
    // Relabeled in the UI: salesRepId = "Satış Sorumlusu",
    // salesManagerId = "Satış Temsilcisi". No functional change (column names stay).
    salesRepId: z.string().min(1, "Satış sorumlusu seçiniz."),
    salesManagerId: z.string().min(1, "Satış temsilcisi seçiniz."),
    // Firma Yetkilisi — bu satışa özel firma yetkilisi; firmanın "Firma
    // Yetkilileri" havuzundan (CompanySalesContact) seçilir. OPSİYONEL: hiç
    // "Firma Yetkilisi" tanımlamamış bir firma yeni satış oluşturmaktan
    // engellenmesin (havuz boşsa dropdown boş kalır, satış yine açılabilir).
    companyAuthorityId: z.string().optional(),
    // Satış Kanalı is required (enforced in the superRefine below so the field
    // can start unset in the form state) — it drives Acente visibility and
    // commission.
    salesChannel: z.enum(SALES_CHANNELS).optional(),
    // Acente temsilcisi (free text) — same visibility rule as Acente.
    agencyRepName: z.string().optional(),
    contractDate: z.date({ message: "Sözleşme tarihi gereklidir." }),

    listPriceEur: z.number().positive("Liste fiyatı pozitif olmalıdır."),
    companyDiscountEur: z.number().min(0, "İndirim negatif olamaz."),
    agentCommissionDiscountEur: z.number().min(0, "İndirim negatif olamaz."),
    extraWorksAmountEur: z.number().min(0, "Tutar negatif olamaz."),
    deliveryDelayPenaltyEur: z.number().min(0, "Tutar negatif olamaz."),
    // Masrafları kim öder (Alıcı/Satıcı) — tek genel atama, opsiyonel. Sözleşme
    // {masraf_kim_oder} etiketini besler.
    masrafKimOder: z.enum(EXPENSE_PAYERS).optional(),

    installments: z
      .array(installmentSchema)
      .max(200, "Tek seferde en fazla 200 taksit eklenebilir."),

    // Zorunlu "Daire Özellikleri" çoklu seçimi. Değerler katalog seçenek adları;
    // özellik yoksa "Yok" sentinel'i (NO_FEATURES_VALUE) seçilir — depolamada boş
    // diziye çevrilir. En az bir seçim gerekir (Yok ya da ≥1 özellik).
    apartmentFeatures: z
      .array(z.string())
      .min(1, "Daire özelliği seçiniz (özellik yoksa 'Yok' seçin)."),

    notes: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    // Satış kanalı is required.
    if (!data.salesChannel) {
      ctx.addIssue({
        code: "custom",
        message: "Satış kanalı seçiniz.",
        path: ["salesChannel"],
      });
    }
    // Commission (and the acente requirement) are driven by the sales channel,
    // NOT by agentId presence.
    const isAgentChannel = data.salesChannel === "ACENTE_ILE";
    if (isAgentChannel && !data.agentId) {
      ctx.addIssue({
        code: "custom",
        message: "Acente seçiniz.",
        path: ["agentId"],
      });
    }
    const commissionDiscount = isAgentChannel ? data.agentCommissionDiscountEur : 0;
    const discountTotal = data.companyDiscountEur + commissionDiscount;
    if (data.listPriceEur - discountTotal <= 0) {
      ctx.addIssue({
        code: "custom",
        message: "İndirimler liste fiyatından büyük olamaz.",
        path: ["companyDiscountEur"],
      });
    }
    if (isAgentChannel) {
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
