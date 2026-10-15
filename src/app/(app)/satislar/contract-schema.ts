import { z } from "zod";
import { SALES_CHANNELS, EXPENSE_PAYERS } from "@/lib/labels";
import {
  installmentSchema,
  salePricingFields,
  refineListPriceNet,
  refineCommissionChannel,
} from "./sale-schema";
import { isNegotiatedCommission } from "@/lib/contract/plan";
import { ownershipSharesError } from "@/lib/contract/ownership-split";

// Sözleşme (Contract) creation/edit form schema (v2). One Contract wraps 1..N
// daire line items (each its own Sale). Buyers are entered ONCE at the contract
// level (ContractCustomer) and apply uniformly to every daire — there are no
// per-apartment buyer subsets. Contract-level fields (channel, agent, reps,
// payment mode, negotiated commission, notes) are entered once. The single-daire
// common case collapses to today's simple form.

export const CONTRACT_PAYMENT_ENTRY_MODES = ["DAIRE_BAZLI", "ORTAK"] as const;

// A contract-level buyer. ownershipPercent (mülkiyet payı) is display-only info —
// never part of any financial calculation — but for 2+ buyers every share is
// required (> 0, ≤ 100) and the total must be exactly 100 (`ownershipSharesError`,
// enforced by the list-level refinements below + server actions). Single buyer = 100.
export const contractBuyerSchema = z.object({
  customerId: z.string().min(1, "Müşteri seçiniz."),
  ownershipPercent: z.number().min(0).max(100).optional(),
});

// A daire (apartment) line item. Buyers are NOT here anymore (contract-level).
// The net-list-price rule lives here (channel-independent) so the standalone
// "add daire" path (addApartmentToContract) enforces it too.
export const daireLineSchema = z
  .object({
    projectId: z.string().min(1, "Proje seçiniz."),
    apartmentId: z.string().min(1, "Daire seçiniz."),
    ...salePricingFields,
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
  })
  .superRefine((d, ctx) => refineListPriceNet(d, ctx, []));

export const contractFormSchema = z
  .object({
    contractDate: z.date({ message: "Sözleşme tarihi gereklidir." }),
    // Çoklu para birimi: sözleşmenin TEK para birimi (tüm daire fiyatları, taksit,
    // masraf, komisyon bu birimde) + kilitli kurun kaynağı. EUR'da kur yoktur.
    // MANUEL: kullanıcı toplam Satış Fiyatı'nın EUR karşılığını girer, kur
    // sunucuda türetilir (src/lib/contract-rate.ts). Form "EUR" + "MERKEZ_BANKASI" ile başlar.
    currency: z.string().min(3, "Para birimi seçiniz."),
    rateMode: z.enum(["MERKEZ_BANKASI", "MANUEL"]),
    manualEurTotal: z.number().positive("EUR karşılığı pozitif olmalıdır.").optional(),
    salesChannel: z.enum(SALES_CHANNELS).optional(),
    agentId: z.string().optional(),
    agencyRepName: z.string().optional(),
    // İlk Satış Temsilcisi(leri) — sözleşmeyi yapan temsilci(ler), 1+ kişi. Güncel
    // Satış Temsilcisi formda YOK: oluşturulurken bunun kopyası olarak başlar.
    initialSalesRepIds: z
      .array(z.string().min(1))
      .min(1, "En az bir İlk Satış Temsilcisi seçiniz."),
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
    if (data.currency !== "EUR" && data.rateMode === "MANUEL" && !(data.manualEurTotal! > 0)) {
      ctx.addIssue({
        code: "custom",
        message: "Satış Fiyatı'nın EUR karşılığını girin.",
        path: ["manualEurTotal"],
      });
    }
    const isAgentChannel = data.salesChannel === "ACENTE_ILE";
    if (isAgentChannel && !data.agentId) {
      ctx.addIssue({ code: "custom", message: "Acente seçiniz.", path: ["agentId"] });
    }
    const negotiated = isNegotiatedCommission(
      data.salesChannel,
      data.daires.length,
      data.negotiatedCommissionTotalEur,
    );

    if (new Set(data.initialSalesRepIds).size !== data.initialSalesRepIds.length) {
      ctx.addIssue({
        code: "custom",
        message: "Aynı temsilci iki kez seçilemez.",
        path: ["initialSalesRepIds"],
      });
    }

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

    // Mülkiyet payları: 2+ alıcıda zorunlu, toplam tam %100.
    const sharesError = ownershipSharesError(data.buyers.map((b) => b.ownershipPercent));
    if (sharesError) {
      ctx.addIssue({ code: "custom", message: sharesError, path: ["buyers"] });
    }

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
      // In negotiated mode the per-daire commission is ignored (the negotiated
      // total is distributed), so it isn't checked.
      if (!negotiated) refineCommissionChannel(d, ctx, ["daires", i], isAgentChannel);
    });
  });

export type ContractFormValues = z.infer<typeof contractFormSchema>;
export type DaireLineValues = z.infer<typeof daireLineSchema>;
