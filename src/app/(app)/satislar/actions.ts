"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { createAuditLog, getSaleAuditLabel, toAuditJson } from "@/lib/audit-log";
import { sendWhatsAppNotification } from "@/lib/whatsapp-notify";
import { yeniSatis, satisIptalEdildi } from "@/lib/notification-templates";
import { reserveContractNumber } from "@/lib/contract/contract-number";
import { reconcileContractPrimaryBuyer } from "@/lib/contract/sync-customers";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import { toStoredApartmentFeatures } from "./apartment-features";
import {
  saleFormSchema,
  customerQuickSchema,
  COMMISSION_RATE,
  type SaleFormValues,
  type CustomerQuickValues,
} from "./sale-schema";

export async function createCustomerQuick(input: CustomerQuickValues) {
  try {
    const user = await requireFinans();
    const parsed = customerQuickSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const initialNote = parsed.data.notes?.trim();
    const customer = await prisma.customer.create({
      data: {
        companyId: user.companyId,
        name: parsed.data.name,
        nationality: parsed.data.nationality || null,
        phone: parsed.data.phone || null,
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
      customer: { id: customer.id, name: customer.name },
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// Commission is driven by the SALES CHANNEL — only "Acente İle Satış" carries a
// commission; the two direct-sale channels have commission 0 (and no acente).
function computeSalePricing(data: SaleFormValues) {
  const isAgentChannel = data.salesChannel === "ACENTE_ILE";
  const commissionDiscount = isAgentChannel ? data.agentCommissionDiscountEur : 0;
  const discountTotal = data.companyDiscountEur + commissionDiscount;
  const salePriceEur = data.listPriceEur - discountTotal;
  const commissionAmountEur = isAgentChannel
    ? data.listPriceEur * COMMISSION_RATE - commissionDiscount
    : 0;
  const basePriceEur = salePriceEur - commissionAmountEur;
  const commissionRate = salePriceEur > 0 ? commissionAmountEur / salePriceEur : 0;
  return {
    salePriceEur,
    commissionRate,
    commissionAmountEur,
    basePriceEur,
    agentCommissionDiscountEur: commissionDiscount,
  };
}

async function validateSaleReferences(
  data: SaleFormValues,
  companyId: string,
  options: { allowApartmentId?: string } = {}
) {
  const [project, apartment, customer, agent, salesRep, salesManager, companyAuthority] =
    await Promise.all([
    prisma.project.findUnique({ where: { id: data.projectId } }),
    prisma.apartment.findUnique({ where: { id: data.apartmentId } }),
    prisma.customer.findUnique({ where: { id: data.customerId } }),
    data.agentId
      ? prisma.agent.findUnique({ where: { id: data.agentId } })
      : Promise.resolve(null),
    data.salesRepId
      ? prisma.user.findUnique({ where: { id: data.salesRepId } })
      : Promise.resolve(null),
    data.salesManagerId
      ? prisma.user.findUnique({ where: { id: data.salesManagerId } })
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
  if (apartment.status !== "MUSAIT" && apartment.id !== options.allowApartmentId) {
    return { error: "Bu daire artık müsait değil." } as const;
  }
  if (!customer || customer.companyId !== companyId) {
    return { error: "Müşteri bulunamadı." } as const;
  }
  if (data.agentId && (!agent || agent.companyId !== companyId)) {
    return { error: "Acente bulunamadı." } as const;
  }
  // Satış sorumlusu (salesRepId) ve satış temsilcisi (salesManagerId) her rolden
  // olabilir — yalnızca varlık + şirket doğrulanır. İkisi de zorunludur (zod
  // min(1) garanti eder), tenant kontrolü burada yapılır.
  if (!salesRep || salesRep.companyId !== companyId) {
    return { error: "Satış sorumlusu bulunamadı." } as const;
  }
  if (!salesManager || salesManager.companyId !== companyId) {
    return { error: "Satış temsilcisi bulunamadı." } as const;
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
    salesRep,
    salesManager,
    companyAuthority,
  } as const;
}

export async function createSale(input: SaleFormValues) {
  try {
    const user = await requireFinans();
    const parsed = saleFormSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    const refs = await validateSaleReferences(data, user.companyId);
    if ("error" in refs) return refs;
    const { apartment } = refs;

    const {
      salePriceEur,
      commissionRate,
      commissionAmountEur,
      basePriceEur,
      agentCommissionDiscountEur,
    } = computeSalePricing(data);
    // Direct-sale channels carry no acente — null both agent fields server-side
    // (defense in depth; the form also clears them).
    const isAgentChannel = data.salesChannel === "ACENTE_ILE";

    const sale = await prisma.$transaction(async (tx) => {
      // Sözleşme sarmalama (F2 Part A): HER yeni satış — tek daireli olsa bile —
      // gerçek bir Contract altında oluşturulur. Numara aynı transaction içinde
      // gap-free rezerve edilir (reserveContractNumber). Basit tek-daire durumu
      // için kullanıcıya görünmez: tek satır kalemli bir sözleşme + tek alıcı
      // (ContractCustomer, sortOrder 0 = birincil alıcı). Sözleşme yılı, satışın
      // sözleşme tarihine göre belirlenir.
      const { contractNumber } = await reserveContractNumber(
        tx,
        user.companyId,
        data.contractDate
      );
      const contract = await tx.contract.create({
        data: {
          companyId: user.companyId,
          contractNumber,
          contractDate: data.contractDate,
          paymentEntryMode: "DAIRE_BAZLI",
          customers: {
            create: { customerId: data.customerId, sortOrder: 0 },
          },
        },
      });

      const created = await tx.sale.create({
        data: {
          companyId: user.companyId,
          contractId: contract.id,
          projectId: data.projectId,
          apartmentId: data.apartmentId,
          agentId: isAgentChannel ? data.agentId || null : null,
          salesRepId: data.salesRepId || null,
          salesManagerId: data.salesManagerId || null,
          companyAuthorityId: data.companyAuthorityId || null,
          salesChannel: data.salesChannel,
          agencyRepName: isAgentChannel ? data.agencyRepName || null : null,
          contractDate: data.contractDate,
          listPriceEur: data.listPriceEur,
          companyDiscountEur: data.companyDiscountEur,
          agentCommissionDiscountEur,
          salePriceEur,
          commissionRate,
          commissionAmountEur,
          basePriceEur,
          extraWorksAmountEur: data.extraWorksAmountEur,
          deliveryDelayPenaltyEur: data.deliveryDelayPenaltyEur,
          masrafKimOder: data.masrafKimOder ?? null,
          // "Yok" -> [] ; otherwise the selected catalog option names.
          apartmentFeatures: toStoredApartmentFeatures(data.apartmentFeatures),
          notes: data.notes || null,
          createdById: user.id,
          installments: {
            create: data.installments.map((inst, index) => ({
              installmentNo: index + 1,
              dueDate: inst.dueDate,
              amountEur: inst.amountEur,
            })),
          },
        },
      });

      await tx.apartment.update({
        where: { id: apartment.id },
        data: { status: "SATILDI" },
      });

      return created;
    });

    revalidatePath("/satislar");
    revalidatePath("/tanimlar/daireler");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CREATE",
      entityType: "SALE",
      entityId: sale.id,
      entityName: `${refs.customer.name} - ${refs.apartment.unitNo}`,
      newValues: toAuditJson(sale),
    });

    await sendWhatsAppNotification(
      user.companyId,
      "YENI_SATIS",
      yeniSatis({
        project: refs.project.name,
        unit: refs.apartment.unitNo,
        type: refs.apartment.type,
        floor: refs.apartment.floor,
        customer: refs.customer.name,
        priceEur: salePriceEur,
        rep: refs.salesRep?.name ?? null,
        date: data.contractDate,
      })
    );

    return { success: true as const, saleId: sale.id };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function updateSale(saleId: string, input: SaleFormValues) {
  try {
    const user = await requireFinans();
    const existingSale = await prisma.sale.findUnique({ where: { id: saleId } });
    if (!existingSale || existingSale.companyId !== user.companyId) {
      return { error: "Satış bulunamadı." };
    }

    const parsed = saleFormSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    const refs = await validateSaleReferences(data, user.companyId, {
      allowApartmentId: existingSale.apartmentId,
    });
    if ("error" in refs) return refs;

    const {
      salePriceEur,
      commissionRate,
      commissionAmountEur,
      basePriceEur,
      agentCommissionDiscountEur,
    } = computeSalePricing(data);
    const isAgentChannel = data.salesChannel === "ACENTE_ILE";

    const updated = await prisma.$transaction(async (tx) => {
      if (existingSale.apartmentId !== data.apartmentId) {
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
          salesRepId: data.salesRepId || null,
          salesManagerId: data.salesManagerId || null,
          companyAuthorityId: data.companyAuthorityId || null,
          salesChannel: data.salesChannel,
          agencyRepName: isAgentChannel ? data.agencyRepName || null : null,
          contractDate: data.contractDate,
          listPriceEur: data.listPriceEur,
          companyDiscountEur: data.companyDiscountEur,
          agentCommissionDiscountEur,
          salePriceEur,
          commissionRate,
          commissionAmountEur,
          basePriceEur,
          extraWorksAmountEur: data.extraWorksAmountEur,
          deliveryDelayPenaltyEur: data.deliveryDelayPenaltyEur,
          masrafKimOder: data.masrafKimOder ?? null,
          // "Yok" -> [] ; otherwise the selected catalog option names.
          apartmentFeatures: toStoredApartmentFeatures(data.apartmentFeatures),
          notes: data.notes || null,
          installments: {
            create: data.installments.map((inst, index) => ({
              installmentNo: index + 1,
              dueDate: inst.dueDate,
              amountEur: inst.amountEur,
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

    revalidatePath(`/satislar/${saleId}`);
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
      oldValues: toAuditJson(existingSale),
      newValues: toAuditJson(updated),
    });

    return { success: true as const, saleId };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function cancelSale(saleId: string) {
  try {
    const user = await requireFinans();
    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        project: { select: { name: true } },
        apartment: { select: { unitNo: true } },
        // v2: buyer name(s) from the contract's uniform buyer list.
        contract: {
          select: {
            customers: {
              orderBy: { sortOrder: "asc" },
              select: { customer: { select: { name: true } } },
            },
          },
        },
      },
    });
    if (!sale || sale.companyId !== user.companyId) {
      return { error: "Satış bulunamadı." };
    }
    if (sale.status === "IPTAL") {
      return { error: "Satış zaten iptal edilmiş." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.sale.update({
        where: { id: saleId },
        data: { status: "IPTAL" },
      });
      await tx.apartment.update({
        where: { id: sale.apartmentId },
        data: { status: "MUSAIT" },
      });
    });

    revalidatePath(`/satislar/${saleId}`);
    revalidatePath("/satislar");
    revalidatePath("/tanimlar/daireler");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "SALE_CANCELLED",
      entityType: "SALE",
      entityId: saleId,
      entityName: await getSaleAuditLabel(saleId),
      oldValues: { status: sale.status },
      newValues: { status: "IPTAL" },
    });

    await sendWhatsAppNotification(
      user.companyId,
      "SATIS_IPTAL_EDILDI",
      satisIptalEdildi({
        project: sale.project.name,
        unit: sale.apartment.unitNo,
        customer: saleBuyerDisplayName(sale),
        amountEur: Number(sale.salePriceEur),
        date: new Date(),
      })
    );

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
