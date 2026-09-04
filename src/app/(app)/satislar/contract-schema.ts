import { z } from "zod";
import { SALES_CHANNELS, EXPENSE_PAYERS } from "@/lib/labels";
import { installmentSchema, COMMISSION_RATE } from "./sale-schema";

// Sözleşme (Contract) creation/edit form schema (v2). One Contract wraps 1..N
// daire line items (each its own Sale). Buyers are entered ONCE at the contract
// level (ContractCustomer) and apply uniformly to every daire — there are no
// per-apartment buyer subsets. Contract-level fields (channel, agent, reps,
// payment mode, negotiated commission, notes) are entered once. The single-daire
// common case collapses to today's simple form.

export const CONTRACT_PAYMENT_ENTRY_MODES = ["DAIRE_BAZLI", "ORTAK"] as const;

// A contract-level buyer. ownershipPercent is optional legal/display metadata
// (0-100) with NO forced sum-to-100 validation (product decision) — informational
// only. The first buyer (index 0) is mirrored onto every Sale.customerId.
export const contractBuyerSchema = z.object({
  customerId: z.string().min(1, "Müşteri seçiniz."),
  ownershipPercent: z.number().min(0).max(100).optional(),
});

// A daire (apartment) line item. Buyers are NOT here anymore (contract-level).
export const daireLineSchema = z.object({
  projectId: z.string().min(1, "Proje seçiniz."),
  apartmentId: z.string().min(1, "Daire seçiniz."),
  listPriceEur: z.number().positive("Liste fiyatı pozitif olmalıdır."),
  companyDiscountEur: z.number().min(0, "İndirim negatif olamaz."),
  agentCommissionDiscountEur: z.number().min(0, "İndirim negatif olamaz."),
  extraWorksAmountEur: z.number().min(0, "Tutar negatif olamaz."),
  deliveryDelayPenaltyEur: z.number().min(0, "Tutar negatif olamaz."),
  masrafKimOder: z.enum(EXPENSE_PAYERS).optional(),
  apartmentFeatures: z
    .array(z.string())
    .min(1, "Daire özelliği seçiniz (özellik yoksa 'Yok' seçin)."),
  // DAIRE_BAZLI mode: this daire's own schedule. Empty/ignored in ORTAK.
  installments: z
    .array(installmentSchema)
    .max(200, "Tek seferde en fazla 200 taksit eklenebilir."),
});

export const contractFormSchema = z
  .object({
    contractDate: z.date({ message: "Sözleşme tarihi gereklidir." }),
    salesChannel: z.enum(SALES_CHANNELS).optional(),
    agentId: z.string().optional(),
    agencyRepName: z.string().optional(),
    salesRepId: z.string().min(1, "Satış sorumlusu seçiniz."),
    salesManagerId: z.string().min(1, "Satış temsilcisi seçiniz."),
    companyAuthorityId: z.string().optional(),
    // Contract-level buyer list (applies to every daire). At least one buyer.
    buyers: z.array(contractBuyerSchema).min(1, "En az bir alıcı seçiniz."),
    // No zod .default() on purpose — a schema-level default makes the parsed
    // INPUT type diverge from the OUTPUT type, which breaks react-hook-form's
    // resolver typing. The form always seeds "DAIRE_BAZLI" in defaultValues.
    paymentEntryMode: z.enum(CONTRACT_PAYMENT_ENTRY_MODES),
    // ORTAK mode: one shared schedule attached to the Contract.
    sharedInstallments: z
      .array(installmentSchema)
      .max(200, "Tek seferde en fazla 200 taksit eklenebilir."),
    // Optional negotiated TOTAL commission (multi-daire ACENTE_ILE only).
    negotiatedCommissionTotalEur: z.number().min(0).optional(),
    notes: z.string().optional(),
    daires: z.array(daireLineSchema).min(1, "En az bir daire ekleyiniz."),
  })
  .superRefine((data, ctx) => {
    if (!data.salesChannel) {
      ctx.addIssue({ code: "custom", message: "Satış kanalı seçiniz.", path: ["salesChannel"] });
    }
    const isAgentChannel = data.salesChannel === "ACENTE_ILE";
    if (isAgentChannel && !data.agentId) {
      ctx.addIssue({ code: "custom", message: "Acente seçiniz.", path: ["agentId"] });
    }
    const negotiated =
      isAgentChannel &&
      data.daires.length >= 2 &&
      (data.negotiatedCommissionTotalEur ?? 0) > 0;

    // Duplicate buyer at the contract level.
    const seenBuyer = new Set<string>();
    data.buyers.forEach((b, bi) => {
      if (b.customerId) {
        if (seenBuyer.has(b.customerId)) {
          ctx.addIssue({
            code: "custom",
            message: "Aynı alıcı iki kez eklenemez.",
            path: ["buyers", bi, "customerId"],
          });
        }
        seenBuyer.add(b.customerId);
      }
    });

    // ORTAK mode requires every daire to belong to the SAME project.
    if (data.paymentEntryMode === "ORTAK") {
      const projectIds = new Set(data.daires.map((d) => d.projectId).filter(Boolean));
      if (projectIds.size > 1) {
        ctx.addIssue({
          code: "custom",
          message:
            "Ortak ödeme modu yalnızca tüm daireler aynı projedeyse seçilebilir. Farklı projeler için 'Daire Bazlı' kullanın.",
          path: ["paymentEntryMode"],
        });
      }
    }

    // Duplicate apartment across daires is not allowed.
    const seenApt = new Set<string>();
    data.daires.forEach((d, i) => {
      if (d.apartmentId) {
        if (seenApt.has(d.apartmentId)) {
          ctx.addIssue({
            code: "custom",
            message: "Aynı daire birden fazla eklenemez.",
            path: ["daires", i, "apartmentId"],
          });
        }
        seenApt.add(d.apartmentId);
      }
      // Per-daire discount validity (price stays positive). In negotiated mode the
      // commission discount is ignored for price, so exclude it there.
      const commissionDiscount = negotiated ? 0 : isAgentChannel ? d.agentCommissionDiscountEur : 0;
      if (d.listPriceEur - d.companyDiscountEur - commissionDiscount <= 0) {
        ctx.addIssue({
          code: "custom",
          message: "İndirimler liste fiyatından büyük olamaz.",
          path: ["daires", i, "companyDiscountEur"],
        });
      }
      if (isAgentChannel && !negotiated) {
        const maxCommissionDiscount = d.listPriceEur * COMMISSION_RATE;
        if (d.agentCommissionDiscountEur > maxCommissionDiscount) {
          ctx.addIssue({
            code: "custom",
            message: "Komisyon indirimi, komisyon tutarından büyük olamaz.",
            path: ["daires", i, "agentCommissionDiscountEur"],
          });
        }
      }
    });
  });

export type ContractFormValues = z.infer<typeof contractFormSchema>;
export type DaireLineValues = z.infer<typeof daireLineSchema>;
