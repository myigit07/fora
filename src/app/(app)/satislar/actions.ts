"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { requirePermission } from "@/lib/guards";
import { createAuditLog, toAuditJsonWithCurrency } from "@/lib/audit-log";
import { reconcileContractPrimaryBuyer } from "@/lib/contract/sync-customers";
import { CONTRACT_CANCELLED_ERROR, isContractCancelled } from "@/lib/contract/cancellation";
import {
  ActiveSaleConflictError,
  activeSaleConflictMessage,
  lockApartmentsForActiveSale,
} from "@/lib/contract/apartment-availability";
import { planContract, type CommissionSource } from "@/lib/contract/plan";
import { roundEur } from "@/lib/contract/pricing";
import { EUR, isListPriceManual } from "@/lib/money";
import { normalizePhoneInput } from "@/lib/phone-validation";
import { toStoredApartmentFeatures } from "./apartment-features";
import {
  saleFormSchema,
  customerQuickSchema,
  type SaleFormValues,
  type CustomerQuickValues,
} from "./sale-schema";
import { actionErrorMessage } from "@/lib/action-error";

export async function createCustomerQuick(input: CustomerQuickValues) {
  try {
    const user = await requirePermission("customer.write");
    const parsed = customerQuickSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    // Müşteri telefonu: girilirse ülke kodu zorunlu (Müşteri Kartı ile aynı kural).
    const phone = normalizePhoneInput(parsed.data.phone, "COUNTRY_CODE_REQUIRED");
    if (!phone.ok) return { error: phone.error };

    const initialNote = parsed.data.notes?.trim();
    const customer = await prisma.customer.create({
      data: {
        companyId: user.companyId,
        name: parsed.data.name,
        nationality: parsed.data.nationality || null,
        phone: phone.value,
        email: parsed.data.email || null,
        // The note is history-tracked (CustomerNote), so persist any initial
        // note as the first history entry rather than a scalar column.
        notes: initialNote
          ? {
              create: {
                content: initialNote,
                createdById: user.id,
                createdByName: user.name,
              },
            }
          : undefined,
      },
    });

    return {
      success: true as const,
      customer: { id: customer.id, name: customer.name, phone: customer.phone },
    };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/actions:createCustomerQuick") };
  }
}

// Kaydedilecek fiyat KAYNAK alanları — tek-daireli bir planContract ile çözülür
// (aynı yuvarlama + "komisyon yalnız ACENTE_ILE" + Liste Net otomatik/manuel
// kuralı; formül tekrarı yok). Baz fiyat / indirimler saklanmaz.
// Dönen anahtarlar DOĞRUDAN Prisma Sale alan adlarıdır (sale.update data'sına
// yayılır). Tip açıkça Prisma'dan alınır: TypeScript yayılan (spread) nesnede
// fazla anahtarı yakalamaz — 2026-09-28 yeniden adlandırmasında buradaki eski
// "...Eur" anahtarları derleyiciden kaçıp satış düzenlemeyi bozmuştu.
function computeSalePricing(data: SaleFormValues): Pick<
  Prisma.SaleUncheckedUpdateInput,
  "listPriceGross" | "listPriceGrossManual" | "listPriceNet" | "listPriceNetManual" | "salePrice" | "commissionAmount"
> & { commissionAmount: number } {
  const [planned] = planContract({
    salesChannel: data.salesChannel ?? "FIRMA_DIREKT",
    paymentEntryMode: "DAIRE_BAZLI",
    sharedInstallments: [],
    negotiatedCommissionTotalEur: null,
    daires: [{ key: "0", ...data, installments: [] }],
  }).daires;
  return {
    listPriceGross: roundEur(data.listPriceGrossEur),
    listPriceGrossManual: data.listPriceGrossManual,
    listPriceNet: planned.listPriceNetEur,
    listPriceNetManual: data.listPriceNetManual,
    salePrice: planned.salePriceEur,
    commissionAmount: planned.commissionAmountEur,
  };
}

async function validateSaleReferences(
  data: SaleFormValues,
  companyId: string,
  options: { allowApartmentId?: string } = {}
) {
  const [project, apartment, customer, agent, companyAuthority] =
    await Promise.all([
    prisma.project.findUnique({ where: { id: data.projectId } }),
    prisma.apartment.findUnique({ where: { id: data.apartmentId } }),
    prisma.customer.findUnique({ where: { id: data.customerId } }),
    data.agentId
      ? prisma.agent.findUnique({ where: { id: data.agentId } })
      : Promise.resolve(null),
    // Firma Yetkilisi: yalnızca firmanın "Firma Yetkilileri" havuzundan
    // (CompanySalesContact) seçilebilir — herhangi bir kullanıcı değil.
    data.companyAuthorityId
      ? prisma.companySalesContact.findUnique({
          where: {
            companyId_userId: { companyId, userId: data.companyAuthorityId },
          },
        })
      : Promise.resolve(null),
  ]);

  if (!project || project.companyId !== companyId) {
    return { error: "Proje bulunamadı." } as const;
  }
  if (!apartment || apartment.projectId !== project.id) {
    return { error: "Daire bulunamadı." } as const;
  }
  // MUSAIT + REZERVE seçilebilir (SATILDI hariç); ayrıca mevcut satışın kendi
  // dairesine (allowApartmentId) her durumda izin verilir. Rezerve daire bilinçli
  // bir karardır (form non-blocking uyarır).
  if (apartment.status === "SATILDI" && apartment.id !== options.allowApartmentId) {
    return { error: "Bu daire artık müsait değil." } as const;
  }
  if (!customer || customer.companyId !== companyId) {
    return { error: "Müşteri bulunamadı." } as const;
  }
  if (data.agentId && (!agent || agent.companyId !== companyId)) {
    return { error: "Acente bulunamadı." } as const;
  }
  // companyAuthority OPSİYONEL — ama seçildiyse Firma Kartındaki havuzda olmalı.
  if (data.companyAuthorityId && !companyAuthority) {
    return {
      error: "Firma yetkilisi geçersiz — Firma Kartında 'Firma Yetkilileri' olarak tanımlı olmalı.",
    } as const;
  }

  return {
    project,
    apartment,
    customer,
    agent,
    companyAuthority,
  } as const;
}

// NOTE (Madde 3): `createSale` was REMOVED — every new sale is created through
// the Sözleşme wizard (`createContract` in contract-actions.ts), which also writes
// the contract-level İlk/Güncel Satış Temsilcisi. SaleForm is edit-only.

export async function updateSale(saleId: string, input: SaleFormValues) {
  try {
    const user = await requirePermission("sale.edit");
    const existingSale = await prisma.sale.findUnique({ where: { id: saleId } });
    if (!existingSale || existingSale.companyId !== user.companyId) {
      return { error: "Satış bulunamadı." };
    }
    // Faz 5c: an İPTAL contract is read-only — reject edits to its sales.
    // Sözleşme para birimi de okunur (sarı uyarı kuralı, aşağıda).
    let contractCurrency = EUR;
    let isOrtak = false;
    if (existingSale.contractId) {
      const parentContract = await prisma.contract.findUnique({
        where: { id: existingSale.contractId },
        select: { cancelledAt: true, currency: true, paymentEntryMode: true },
      });
      if (isContractCancelled(parentContract)) {
        return { error: CONTRACT_CANCELLED_ERROR };
      }
      contractCurrency = parentContract?.currency ?? EUR;
      isOrtak = parentContract?.paymentEntryMode === "ORTAK";
    }

    const parsed = saleFormSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    // ORTAK: the shared plan lives on the Contract (never per-Sale installments) and
    // every daire must stay in the contract's single project. Price/commission and
    // the other per-daire fields stay editable — ORTAK per-daire figures are derived
    // on read from the price ratio, nothing per-daire is persisted from them.
    if (isOrtak) {
      if (data.installments.length > 0) {
        return {
          error:
            "Bu daire ORTAK ödeme planlı bir sözleşmeye ait; taksitler sözleşme seviyesindedir, daire bazında taksit girilemez.",
        };
      }
      if (data.projectId !== existingSale.projectId) {
        return { error: "ORTAK ödeme planlı sözleşmede daire yalnız aynı projeden seçilebilir." };
      }
    }

    const refs = await validateSaleReferences(data, user.companyId, {
      allowApartmentId: existingSale.apartmentId,
    });
    if ("error" in refs) return refs;

    const pricing = computeSalePricing(data);
    // Sarı uyarı: elle değişti YA DA sözleşme birimi ≠ dairenin liste fiyatı birimi.
    pricing.listPriceGrossManual = isListPriceManual(
      data.listPriceGrossManual,
      contractCurrency,
      refs.apartment.listPriceCurrency
    );
    // A negotiated-total (CONTRACT_DISTRIBUTED) commission stays so only while the
    // user leaves it untouched; editing it here makes it a MANUAL figure.
    const commissionSource: CommissionSource =
      existingSale.commissionSource === "CONTRACT_DISTRIBUTED" &&
      roundEur(Number(existingSale.commissionAmount)) === pricing.commissionAmount
        ? "CONTRACT_DISTRIBUTED"
        : "MANUAL";
    const isAgentChannel = data.salesChannel === "ACENTE_ILE";

    const updated = await prisma.$transaction(async (tx) => {
      if (existingSale.apartmentId !== data.apartmentId) {
        const taken = await lockApartmentsForActiveSale(tx, [data.apartmentId], {
          exceptSaleId: saleId,
        });
        if (taken) throw new ActiveSaleConflictError(taken);
        await tx.apartment.update({
          where: { id: existingSale.apartmentId },
          data: { status: "MUSAIT" },
        });
        await tx.apartment.update({
          where: { id: data.apartmentId },
          data: { status: "SATILDI" },
        });
      }

      await tx.installment.deleteMany({ where: { saleId } });

      const updatedSale = await tx.sale.update({
        where: { id: saleId },
        data: {
          projectId: data.projectId,
          apartmentId: data.apartmentId,
          agentId: isAgentChannel ? data.agentId || null : null,
          companyAuthorityId: data.companyAuthorityId || null,
          salesChannel: data.salesChannel,
          agencyRepName: isAgentChannel ? data.agencyRepName || null : null,
          contractDate: data.contractDate,
          ...pricing,
          commissionSource,
          extraWorksAmount: data.extraWorksAmountEur,
          deliveryDelayPenalty: data.deliveryDelayPenaltyEur,
          masrafKimOder: data.masrafKimOder ?? null,
          // "Yok" -> [] ; otherwise the selected catalog option names.
          apartmentFeatures: toStoredApartmentFeatures(data.apartmentFeatures),
          notes: data.notes || null,
          installments: {
            create: data.installments.map((inst, index) => ({
              installmentNo: index + 1,
              dueDate: inst.dueDate,
              amount: inst.amountEur,
            })),
          },
        },
      });

      // v2: the single "Müşteri" field maps to the contract's PRIMARY buyer.
      // Reconcile it at the contract level (ContractCustomer). Full buyer add/remove
      // is the contract-level Sözleşme Düzenle flow, not this single-field form.
      if (existingSale.contractId) {
        await reconcileContractPrimaryBuyer(tx, existingSale.contractId, data.customerId);
      }

      return updatedSale;
    });

    revalidatePath("/satislar");
    revalidatePath("/tanimlar/daireler");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "SALE",
      entityId: saleId,
      entityName: `${refs.customer.name} - ${refs.apartment.unitNo}`,
      oldValues: toAuditJsonWithCurrency(existingSale, contractCurrency),
      newValues: toAuditJsonWithCurrency(updated, contractCurrency),
    });

    return { success: true as const, saleId };
  } catch (e) {
    const conflict = activeSaleConflictMessage(e);
    if (conflict) return { error: conflict };
    return { error: actionErrorMessage(e, "satislar/actions:updateSale") };
  }
}

// NOTE (Faz 5c): per-apartment cancellation (`cancelSale`) was REMOVED. There is
// now a SINGLE cancellation mechanism — contract-level `cancelContract`
// (contract-actions.ts), which İPTAL's every sale in the contract atomically and
// locks the contract read-only. To cancel one apartment, cancel the whole contract
// and create a new one for the apartment(s) to keep.

