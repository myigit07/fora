import { z } from "zod";
import { SALES_CHANNELS, EXPENSE_PAYERS } from "@/lib/labels";

export const installmentSchema = z.object({
  dueDate: z.date({ message: "Vade tarihi gereklidir." }),
  amountEur: z.number().positive("Tutar pozitif olmalıdır."),
});

// Fiyat alanları (fiyat/indirim/komisyon modeli) — Sözleşme sihirbazının daire
// satırı ve tek-satış düzenleme formu ortak kullanır. Satış Fiyatı ve Komisyon
// MANUEL girilir; Liste Fiyatı (Brüt) Daire Kartı'ndan gelir, Liste Fiyatı (Net)
// varsayılan olarak Brüt × 0,85'tir. *Manual bayrakları sarı uyarıyı ve Net'in
// otomatik yeniden hesaplanıp hesaplanmayacağını belirler. Baz Fiyat ve
// indirimler burada YOK — pricing.ts'ten türetilir. İndirim negatif olabilir
// (satış > liste) — bu yüzden liste-vs-satış kısıtı bilerek konmadı.
export const salePricingFields = {
  listPriceGrossEur: z.number().positive("Liste fiyatı (brüt) pozitif olmalıdır."),
  listPriceGrossManual: z.boolean(),
  listPriceNetEur: z.number(),
  listPriceNetManual: z.boolean(),
  salePriceEur: z.number().positive("Satış fiyatı pozitif olmalıdır."),
  commissionAmountEur: z.number().min(0, "Komisyon negatif olamaz."),
};

type RefinePath = (string | number)[];

/** Elle girilen Liste Fiyatı (Net) pozitif olmalı (otomatik modda sunucu yeniden hesaplar). */
export function refineListPriceNet(
  data: { listPriceNetEur: number; listPriceNetManual: boolean },
  ctx: z.RefinementCtx,
  path: RefinePath,
): void {
  if (data.listPriceNetManual && data.listPriceNetEur <= 0) {
    ctx.addIssue({
      code: "custom",
      message: "Liste fiyatı (net) pozitif olmalıdır.",
      path: [...path, "listPriceNetEur"],
    });
  }
}

/** Komisyon yalnız Acente İle Satış kanalında pozitif olabilir. */
export function refineCommissionChannel(
  data: { commissionAmountEur: number },
  ctx: z.RefinementCtx,
  path: RefinePath,
  isAgentChannel: boolean,
): void {
  if (!isAgentChannel && data.commissionAmountEur > 0) {
    ctx.addIssue({
      code: "custom",
      message: "Komisyon yalnız Acente İle Satış kanalında girilebilir.",
      path: [...path, "commissionAmountEur"],
    });
  }
}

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

    ...salePricingFields,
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
    refineListPriceNet(data, ctx, []);
    refineCommissionChannel(data, ctx, [], isAgentChannel);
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
