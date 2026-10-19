"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { requirePermission } from "@/lib/guards";
import { can } from "@/lib/permissions";
import { createAuditLog, toAuditJson, toAuditJsonWithCurrency } from "@/lib/audit-log";
import { sendWhatsAppNotification } from "@/lib/whatsapp-notify";
import { yeniSatis, satisIptalEdildi } from "@/lib/notification-templates";
import { reserveContractNumber } from "@/lib/contract/contract-number";
import { planContract, type PlanContractInput } from "@/lib/contract/plan";
import { roundEur, resolveListPriceNet } from "@/lib/contract/pricing";
import { distributeByPriceRatio } from "@/lib/contract/distribute";
import { validateCurrencyChange, type CurrencyChangeShape } from "@/lib/contract/currency-change";
import { replaceContractBuyers } from "@/lib/contract/sync-customers";
import { ownershipSharesError, ownershipSharesForWrite } from "@/lib/contract/ownership-split";
import { CONTRACT_CANCELLED_ERROR, isContractCancelled } from "@/lib/contract/cancellation";
import {
  ActiveSaleConflictError,
  activeSaleConflictMessage,
  lockApartmentsForActiveSale,
} from "@/lib/contract/apartment-availability";
import { copyContractSalesReps, createContractSalesReps } from "@/lib/contract/sales-reps";
import { formatMoney, isListPriceManual, formatRate, toEur } from "@/lib/money";
import { getPaymentCurrencyOptions } from "@/lib/payments";
import {
  assertContractCurrencyAllowed,
  copyContractRateFields,
  resolveContractRate,
  type ContractRateMode,
} from "@/lib/contract-rate";
import { toStoredApartmentFeatures } from "./apartment-features";
import {
  contractFormSchema,
  daireLineSchema,
  contractBuyerSchema,
  type ContractFormValues,
  type DaireLineValues,
} from "./contract-schema";
import { z } from "zod";
import { UserError } from "@/lib/user-error";
import { actionErrorMessage } from "@/lib/action-error";

// Build ContractCustomer create rows from the contract-level buyer list.
// sortOrder = add order. Mülkiyet payı bilgi amaçlıdır; şema 2+ alıcıda toplamı
// %100'e zorlar (ownershipSharesError), tek alıcı her zaman 100 yazılır.
function contractCustomerCreates(
  buyers: { customerId: string; ownershipPercent?: number }[],
) {
  const shares = ownershipSharesForWrite(buyers.map((b) => b.ownershipPercent));
  return buyers.map((b, i) => ({
    customerId: b.customerId,
    sortOrder: i,
    ownershipPercent: shares[i],
  }));
}

// Validate every cross-entity reference against the tenant. Bulk-fetches so a
// multi-daire contract stays a handful of queries. Returns resolved lookup maps.
async function validateContractReferences(
  data: ContractFormValues,
  companyId: string,
) {
  const isAgentChannel = data.salesChannel === "ACENTE_ILE";

  const projectIds = [...new Set(data.daires.map((d) => d.projectId))];
  const apartmentIds = [...new Set(data.daires.map((d) => d.apartmentId))];
  const customerIds = [...new Set(data.buyers.map((b) => b.customerId))];

  const [projects, apartments, customers, agent, initialSalesReps, companyAuthority] =
    await Promise.all([
      prisma.project.findMany({ where: { id: { in: projectIds }, companyId } }),
      prisma.apartment.findMany({
        where: { id: { in: apartmentIds } },
        select: { id: true, projectId: true, status: true, unitNo: true, type: true, floor: true, listPriceCurrency: true, project: { select: { companyId: true, name: true } } },
      }),
      prisma.customer.findMany({ where: { id: { in: customerIds }, companyId }, select: { id: true, name: true } }),
      isAgentChannel && data.agentId
        ? prisma.agent.findFirst({ where: { id: data.agentId, companyId } })
        : Promise.resolve(null),
      // Yeni atama → yalnız firmanın AKTİF kullanıcıları (rol kısıtı yok).
      prisma.user.findMany({
        where: { id: { in: data.initialSalesRepIds }, companyId, isActive: true },
        select: { id: true, name: true },
      }),
      data.companyAuthorityId
        ? prisma.companySalesContact.findUnique({
            where: { companyId_userId: { companyId, userId: data.companyAuthorityId } },
          })
        : Promise.resolve(null),
    ]);

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const apartmentMap = new Map(apartments.map((a) => [a.id, a]));
  const customerMap = new Map(customers.map((c) => [c.id, c]));

  if (initialSalesReps.length !== new Set(data.initialSalesRepIds).size) {
    return { error: "Satış temsilcisi bulunamadı veya aktif değil." } as const;
  }
  // Keep the form's pick order (sortOrder) for the İlk list.
  const repById = new Map(initialSalesReps.map((u) => [u.id, u]));
  const orderedSalesReps = data.initialSalesRepIds.map((id) => repById.get(id)!);
  if (isAgentChannel && data.agentId && !agent) return { error: "Acente bulunamadı." } as const;
  if (data.companyAuthorityId && !companyAuthority) {
    return {
      error: "Firma yetkilisi geçersiz — Firma Kartında 'Firma Yetkilileri' olarak tanımlı olmalı.",
    } as const;
  }
  if (customerIds.some((id) => !customerMap.has(id))) {
    return { error: "Alıcı (müşteri) bulunamadı." } as const;
  }

  for (const d of data.daires) {
    const project = projectMap.get(d.projectId);
    if (!project) return { error: "Proje bulunamadı." } as const;
    const apt = apartmentMap.get(d.apartmentId);
    if (!apt || apt.projectId !== d.projectId || apt.project.companyId !== companyId) {
      return { error: "Daire bulunamadı." } as const;
    }
    // MUSAIT + REZERVE seçilebilir; yalnız SATILDI reddedilir. Rezerve daire
    // için sözleşme oluşturmak bilinçli bir karardır (istemci non-blocking uyarır).
    if (apt.status === "SATILDI") {
      return { error: `Daire ${apt.unitNo} artık müsait değil.` } as const;
    }
  }

  return { projectMap, apartmentMap, customerMap, agent, salesReps: orderedSalesReps, companyAuthority } as const;
}

export async function createContract(input: ContractFormValues) {
  try {
    const user = await requirePermission("sale.create");
    const parsed = contractFormSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    const refs = await validateContractReferences(data, user.companyId);
    if ("error" in refs) return refs;
    const { apartmentMap } = refs;

    const isAgentChannel = data.salesChannel === "ACENTE_ILE";

    // Defense in depth: ORTAK mode requires all daires in the same project.
    const isOrtak = data.paymentEntryMode === "ORTAK";
    if (isOrtak) {
      const projectIds = new Set(data.daires.map((d) => d.projectId));
      if (projectIds.size > 1) {
        return { error: "Ortak ödeme modu yalnızca tüm daireler aynı projedeyse kullanılabilir." };
      }
    }

    // The contract's first buyer — used only for the per-sale audit label below.
    const primaryCustomerId = data.buyers[0].customerId;

    // Pure plan — sale price/commission per daire + the shared ORTAK schedule
    // (attaches to the Contract). No installment split, no ContractPaymentEntry.
    const planInput: PlanContractInput = {
      salesChannel: data.salesChannel!,
      paymentEntryMode: data.paymentEntryMode,
      sharedInstallments: data.sharedInstallments,
      negotiatedCommissionTotalEur: data.negotiatedCommissionTotalEur ?? null,
      daires: data.daires.map((d, i) => ({
        key: String(i),
        listPriceGrossEur: d.listPriceGrossEur,
        listPriceNetEur: d.listPriceNetEur,
        listPriceNetManual: d.listPriceNetManual,
        salePriceEur: d.salePriceEur,
        commissionAmountEur: d.commissionAmountEur,
        installments: d.installments,
      })),
    };
    const plan = planContract(planInput);

    const negotiatedUsed = plan.daires.some((d) => d.commissionSource === "CONTRACT_DISTRIBUTED");

    // Çoklu para birimi: sözleşmenin tek para birimi + kilitli kuru. Kur, TÜM
    // dairelerin Satış Fiyatı toplamına göre türetilir (MANUEL) ya da sözleşme
    // tarihinin TCMB bülteninden alınır; transaction'dan ÖNCE (ağ çağrısı).
    await assertContractCurrencyAllowed(user.companyId, data.currency);
    const rate = await resolveContractRate({
      currency: data.currency,
      rateMode: data.rateMode,
      contractDate: data.contractDate,
      saleTotal: plan.daires.reduce((sum, d) => sum + d.salePriceEur, 0),
      manualEurTotal: data.manualEurTotal ?? null,
    });

    const result = await prisma.$transaction(async (tx) => {
      // Re-check availability under row locks: the check above ran outside this tx.
      const taken = await lockApartmentsForActiveSale(tx, data.daires.map((d) => d.apartmentId));
      if (taken) throw new ActiveSaleConflictError(taken);

      const { contractNumber } = await reserveContractNumber(tx, user.companyId, data.contractDate);

      const contract = await tx.contract.create({
        data: {
          companyId: user.companyId,
          contractNumber,
          contractDate: data.contractDate,
          paymentEntryMode: data.paymentEntryMode,
          ...rate,
          negotiatedCommissionTotal: negotiatedUsed
            ? data.negotiatedCommissionTotalEur ?? null
            : null,
          // Contract-level buyer list (applies uniformly to every daire).
          customers: { create: contractCustomerCreates(data.buyers) },
          // ORTAK: the shared installment plan attaches to the Contract itself.
          installments: isOrtak
            ? {
                create: plan.sharedInstallments.map((inst) => ({
                  installmentNo: inst.installmentNo,
                  dueDate: inst.dueDate,
                  amount: inst.amountEur,
                })),
              }
            : undefined,
        },
      });

      const createdSales: { id: string; daireIndex: number }[] = [];
      for (let i = 0; i < plan.daires.length; i++) {
        const pd = plan.daires[i];
        const src = data.daires[i];
        const sale = await tx.sale.create({
          data: {
            companyId: user.companyId,
            contractId: contract.id,
            projectId: src.projectId,
            apartmentId: src.apartmentId,
            agentId: isAgentChannel ? data.agentId || null : null,
            companyAuthorityId: data.companyAuthorityId || null,
            salesChannel: data.salesChannel,
            agencyRepName: isAgentChannel ? data.agencyRepName || null : null,
            contractDate: data.contractDate,
            listPriceGross: roundEur(src.listPriceGrossEur),
            // Sarı uyarı: elle değişti YA DA sözleşme birimi ≠ dairenin liste fiyatı birimi.
            listPriceGrossManual: isListPriceManual(
              src.listPriceGrossManual,
              data.currency,
              apartmentMap.get(src.apartmentId)?.listPriceCurrency
            ),
            listPriceNet: pd.listPriceNetEur,
            listPriceNetManual: src.listPriceNetManual,
            salePrice: pd.salePriceEur,
            commissionAmount: pd.commissionAmountEur,
            commissionSource: pd.commissionSource,
            extraWorksAmount: src.extraWorksAmountEur,
            deliveryDelayPenalty: src.deliveryDelayPenaltyEur,
            masrafKimOder: src.masrafKimOder ?? null,
            apartmentFeatures: toStoredApartmentFeatures(src.apartmentFeatures),
            notes: data.notes || null,
            createdById: user.id,
            // DAIRE_BAZLI: this daire's own installments (saleId-attached). ORTAK
            // installments live on the Contract, so none are created per-sale.
            installments: isOrtak
              ? undefined
              : {
                  create: pd.installments.map((inst) => ({
                    installmentNo: inst.installmentNo,
                    dueDate: inst.dueDate,
                    amount: inst.amountEur,
                  })),
                },
          },
        });
        createdSales.push({ id: sale.id, daireIndex: i });

        await tx.apartment.update({
          where: { id: src.apartmentId },
          data: { status: "SATILDI" },
        });
      }

      // İlk + Güncel (İlk'in kopyası) + Güncel tarihçesinin ilk ADDED satırları.
      await createContractSalesReps(tx, contract.id, refs.salesReps, user);

      return { contract, createdSales };
    });

    revalidatePath("/satislar");
    revalidatePath("/tanimlar/daireler");

    // Audit + notify per sale (each apartment is a distinct sale). Best-effort.
    for (const cs of result.createdSales) {
      const src = data.daires[cs.daireIndex];
      const apt = apartmentMap.get(src.apartmentId)!;
      const primary = refs.customerMap.get(primaryCustomerId);
      const fullSale = await prisma.sale.findUnique({ where: { id: cs.id } });
      await createAuditLog({
        companyId: user.companyId,
        userId: user.id,
        userEmail: user.email,
        userRole: user.role,
        action: "CREATE",
        entityType: "SALE",
        entityId: cs.id,
        entityName: `${primary?.name ?? "?"} - ${apt.unitNo} (${result.contract.contractNumber})`,
        newValues: fullSale ? toAuditJsonWithCurrency(fullSale, data.currency) : undefined,
      });
      await sendWhatsAppNotification(
        user.companyId,
        "YENI_SATIS",
        yeniSatis({
          project: apt.project.name,
          unit: apt.unitNo,
          type: apt.type,
          floor: apt.floor,
          customer: primary?.name ?? "?",
          price: plan.daires[cs.daireIndex].salePriceEur,
          currency: data.currency,
          priceEur: toEur(plan.daires[cs.daireIndex].salePriceEur, rate.eurRate),
          rep: refs.salesReps.map((r) => r.name).join(", "),
          date: data.contractDate,
        })
      );
    }

    return {
      success: true as const,
      saleId: result.createdSales[0]?.id,
      contractId: result.contract.id,
      contractNumber: result.contract.contractNumber,
    };
  } catch (e) {
    const conflict = activeSaleConflictMessage(e);
    if (conflict) return { error: conflict };
    return { error: actionErrorMessage(e, "satislar/contract-actions:createContract") };
  }
}

// ---------------------------------------------------------------------------
// Part C — editing an existing contract (buyers, add/remove daire).
// ---------------------------------------------------------------------------

// "Sözleşmeyi Düzenle" — TEK action, iki bölüm, iki yetki (sunucu otoritedir):
//   • Alıcılar & Mülkiyet Payları → contract.buyersFeatures.edit (FINANS, SATIS) — her zaman.
//   • Daireler (ekle/çıkar)        → yalnız can(role, "contract.manage") (FINANS); aksi hâlde
//     daire/proje/katalog/mod-kilidi verisi HİÇ sorgulanmaz ve `apartments: null` döner.
// Tek istek: Next aynı istemciden gelen action'ları sıraya koyduğu için iki ayrı action
// diyaloğu bir gidiş-dönüş yavaşlatıyordu. İstemci bayrağına güvenilmez; rol sunucuda okunur.
export type ContractEditApartments = {
  contract: {
    contractDate: string;
    paymentEntryMode: "DAIRE_BAZLI" | "ORTAK";
    currency: string;
    salesChannel: string | null;
    negotiated: boolean;
    // v2: the mode is permanently locked once any installment exists.
    modeLocked: boolean;
    // The contract's single project id, or null if it spans multiple (blocks ORTAK).
    projectId: string | null;
  };
  sales: {
    id: string;
    unitNo: string;
    projectId: string;
    projectName: string;
    status: "AKTIF" | "IPTAL";
    installmentCount: number;
    collectionCount: number;
  }[];
  options: {
    projects: { id: string; name: string }[];
    apartments: { id: string; projectId: string; unitNo: string; type: string; floor: number; listPriceEur: number | null; listPriceCurrency: string; status: "MUSAIT" | "SATILDI" | "REZERVE" }[];
    apartmentFeatureOptions: string[];
  };
};

export type ContractEditData = {
  contract: { id: string; contractNumber: string };
  // Contract-level buyer list (applies to every daire).
  buyers: { customerId: string; name: string; sortOrder: number; ownershipPercent: number | null }[];
  customers: { id: string; name: string; phone: string | null }[];
  /** Yalnız contract.manage yetkisinde dolu; diğer rollerde null (sorgu yapılmaz). */
  apartments: ContractEditApartments | null;
};

async function loadContractEditApartments(contractId: string, companyId: string): Promise<ContractEditApartments | null> {
  const [contract, projects, apartments, featureOptions] = await Promise.all([
    prisma.contract.findFirst({
      where: { id: contractId, companyId },
      select: {
        contractDate: true,
        paymentEntryMode: true,
        currency: true,
        negotiatedCommissionTotal: true,
        _count: { select: { installments: true } },
        sales: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            status: true,
            salesChannel: true,
            projectId: true,
            apartment: { select: { unitNo: true } },
            project: { select: { name: true } },
            _count: { select: { installments: true, collections: true } },
          },
        },
      },
    }),
    prisma.project.findMany({ where: { companyId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.apartment.findMany({
      where: {
        project: { companyId },
        status: { in: ["MUSAIT", "REZERVE"] },
      },
      select: { id: true, projectId: true, unitNo: true, type: true, floor: true, listPrice: true, listPriceCurrency: true, status: true },
      orderBy: [{ floor: "asc" }, { unitNo: "asc" }],
    }),
    prisma.apartmentFeatureOption.findMany({ where: { companyId, isActive: true }, select: { name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  if (!contract) return null;

  // Contract-level installments (ORTAK) also count toward the mode lock.
  const projectIdSet = new Set(contract.sales.map((s) => s.projectId));
  const singleProjectId = projectIdSet.size === 1 ? [...projectIdSet][0] : null;

  return {
    contract: {
      contractDate: contract.contractDate.toISOString(),
      paymentEntryMode: contract.paymentEntryMode,
      currency: contract.currency,
      salesChannel: contract.sales[0]?.salesChannel ?? null,
      negotiated: contract.negotiatedCommissionTotal != null,
      modeLocked: contract._count.installments > 0,
      projectId: singleProjectId,
    },
    sales: contract.sales.map((s) => ({
      id: s.id,
      unitNo: s.apartment.unitNo,
      projectId: s.projectId,
      projectName: s.project.name,
      status: s.status,
      installmentCount: s._count.installments,
      collectionCount: s._count.collections,
    })),
    options: {
      projects,
      apartments: apartments.map(({ listPrice, ...a }) => ({ ...a, listPriceEur: listPrice == null ? null : Number(listPrice) })),
      apartmentFeatureOptions: featureOptions.map((o) => o.name),
    },
  };
}

export async function getContractEditData(contractId: string): Promise<ContractEditData | { error: string }> {
  try {
    const user = await requirePermission("contract.buyersFeatures.edit");
    const withApartments = can(user.role, "contract.manage");
    const [contract, customers, apartments] = await Promise.all([
      prisma.contract.findFirst({
        where: { id: contractId, companyId: user.companyId },
        select: {
          id: true,
          contractNumber: true,
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customerId: true, sortOrder: true, ownershipPercent: true, customer: { select: { name: true } } },
          },
        },
      }),
      prisma.customer.findMany({
        where: { companyId: user.companyId },
        select: { id: true, name: true, phone: true },
        orderBy: { name: "asc" },
      }),
      withApartments ? loadContractEditApartments(contractId, user.companyId) : Promise.resolve(null),
    ]);
    if (!contract) return { error: "Sözleşme bulunamadı." };

    return {
      contract: { id: contract.id, contractNumber: contract.contractNumber },
      buyers: contract.customers.map((b) => ({
        customerId: b.customerId,
        name: b.customer.name,
        sortOrder: b.sortOrder,
        ownershipPercent: b.ownershipPercent == null ? null : Number(b.ownershipPercent),
      })),
      customers,
      apartments,
    };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/contract-actions:getContractEditData") };
  }
}

// Replace the contract's buyer list (add/remove/reorder/percent in one call).
// Applies uniformly to every Sale. 2+ alıcıda paylar zorunlu ve toplam tam %100.
const setContractBuyersSchema = z
  .array(contractBuyerSchema)
  .min(1, "En az bir alıcı seçiniz.")
  .superRefine((buyers, ctx) => {
    const err = ownershipSharesError(buyers.map((b) => b.ownershipPercent));
    if (err) ctx.addIssue({ code: "custom", message: err });
  });

export async function setContractBuyers(
  contractId: string,
  buyers: { customerId: string; ownershipPercent?: number | null }[],
) {
  try {
    const user = await requirePermission("contract.buyersFeatures.edit");
    const parsed = setContractBuyersSchema.safeParse(
      buyers.map((b) => ({ customerId: b.customerId, ownershipPercent: b.ownershipPercent ?? undefined })),
    );
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Geçersiz alıcı listesi." };

    const contract = await prisma.contract.findFirst({
      where: { id: contractId, companyId: user.companyId },
      select: { id: true, contractNumber: true, cancelledAt: true },
    });
    if (!contract) return { error: "Sözleşme bulunamadı." };
    if (isContractCancelled(contract)) return { error: CONTRACT_CANCELLED_ERROR };

    // No duplicate buyers.
    const ids = parsed.data.map((b) => b.customerId);
    if (new Set(ids).size !== ids.length) return { error: "Aynı alıcı iki kez eklenemez." };

    // Every buyer must belong to the tenant.
    const found = await prisma.customer.count({
      where: { id: { in: ids }, companyId: user.companyId },
    });
    if (found !== ids.length) return { error: "Alıcı (müşteri) bulunamadı." };

    await prisma.$transaction(async (tx) => {
      const shares = ownershipSharesForWrite(parsed.data.map((b) => b.ownershipPercent));
      await replaceContractBuyers(
        tx,
        contractId,
        parsed.data.map((b, i) => ({ customerId: b.customerId, ownershipPercent: shares[i] })),
      );
    });

    revalidatePath(`/sozlesmeler/${contractId}`);
    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "CONTRACT",
      entityId: contractId,
      entityName: `${contract.contractNumber} · alıcılar güncellendi`,
      newValues: { buyerIds: ids, ownershipPercents: ownershipSharesForWrite(parsed.data.map((b) => b.ownershipPercent)) },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/contract-actions:setContractBuyers") };
  }
}

// Adds one apartment (a new Sale) to an existing contract. The new daire inherits
// the contract's buyers (uniform) + its own MANUAL commission. Installment behaviour by
// mode: DAIRE_BAZLI → the new daire gets its OWN schedule (entered in the dialog);
// ORTAK → the daire joins the shared contract plan (no per-sale rows), and it MUST
// be in the same project as the existing apartments (blocked otherwise).
export async function addApartmentToContract(contractId: string, input: DaireLineValues) {
  try {
    const user = await requirePermission("contract.manage");
    const parsed = daireLineSchema.safeParse(input);
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    const d = parsed.data;

    const contract = await prisma.contract.findFirst({
      where: { id: contractId, companyId: user.companyId },
      include: { sales: { orderBy: { createdAt: "asc" } } },
    });
    if (!contract) return { error: "Sözleşme bulunamadı." };
    if (isContractCancelled(contract)) return { error: CONTRACT_CANCELLED_ERROR };
    const rep = contract.sales[0];
    if (!rep) return { error: "Sözleşmeye ait bir satış bulunamadı." };
    const isAgentChannel = rep.salesChannel === "ACENTE_ILE";
    const isOrtak = contract.paymentEntryMode === "ORTAK";

    // ORTAK: the new apartment must be in the same project as the existing ones.
    if (isOrtak) {
      const existingProjectIds = new Set(contract.sales.map((s) => s.projectId));
      if (!existingProjectIds.has(d.projectId)) {
        return {
          error:
            "Ortak ödemeli sözleşmeye yalnızca aynı projeden daire eklenebilir. Farklı proje için 'Daire Bazlı' bir sözleşme kullanın.",
        };
      }
    }

    // Validate refs for this one daire.
    const [project, apartment] = await Promise.all([
      prisma.project.findFirst({ where: { id: d.projectId, companyId: user.companyId } }),
      prisma.apartment.findFirst({
        where: { id: d.apartmentId },
        select: { id: true, projectId: true, status: true, unitNo: true, listPriceCurrency: true, project: { select: { companyId: true } } },
      }),
    ]);
    if (!project) return { error: "Proje bulunamadı." };
    if (!apartment || apartment.projectId !== d.projectId || apartment.project.companyId !== user.companyId) {
      return { error: "Daire bulunamadı." };
    }
    // MUSAIT + REZERVE eklenebilir; yalnız SATILDI reddedilir (bkz. createContract).
    if (apartment.status === "SATILDI")
      return { error: `Daire ${apartment.unitNo} artık müsait değil.` };

    // Single-daire plan → MANUAL commission + (DAIRE_BAZLI) its own installments.
    const plan = planContract({
      salesChannel: (rep.salesChannel ?? "FIRMA_DIREKT") as PlanContractInput["salesChannel"],
      paymentEntryMode: "DAIRE_BAZLI",
      sharedInstallments: [],
      negotiatedCommissionTotalEur: null,
      daires: [
        {
          key: "0",
          listPriceGrossEur: d.listPriceGrossEur,
          listPriceNetEur: d.listPriceNetEur,
          listPriceNetManual: d.listPriceNetManual,
          salePriceEur: d.salePriceEur,
          commissionAmountEur: d.commissionAmountEur,
          installments: d.installments,
        },
      ],
    });
    const pd = plan.daires[0];

    const sale = await prisma.$transaction(async (tx) => {
      const taken = await lockApartmentsForActiveSale(tx, [d.apartmentId]);
      if (taken) throw new ActiveSaleConflictError(taken);

      const created = await tx.sale.create({
        data: {
          companyId: user.companyId,
          contractId: contract.id,
          projectId: d.projectId,
          apartmentId: d.apartmentId,
          agentId: isAgentChannel ? rep.agentId : null,
          companyAuthorityId: rep.companyAuthorityId,
          salesChannel: rep.salesChannel,
          agencyRepName: isAgentChannel ? rep.agencyRepName : null,
          contractDate: contract.contractDate,
          listPriceGross: roundEur(d.listPriceGrossEur),
          // Sarı uyarı: elle değişti YA DA sözleşme birimi ≠ dairenin liste fiyatı birimi.
          listPriceGrossManual: isListPriceManual(
            d.listPriceGrossManual,
            contract.currency,
            apartment.listPriceCurrency
          ),
          listPriceNet: pd.listPriceNetEur,
          listPriceNetManual: d.listPriceNetManual,
          salePrice: pd.salePriceEur,
          commissionAmount: pd.commissionAmountEur,
          commissionSource: pd.commissionSource,
          extraWorksAmount: d.extraWorksAmountEur,
          deliveryDelayPenalty: d.deliveryDelayPenaltyEur,
          masrafKimOder: d.masrafKimOder ?? null,
          apartmentFeatures: toStoredApartmentFeatures(d.apartmentFeatures),
          createdById: user.id,
          // ORTAK contracts keep the plan on the Contract; new daire gets no rows.
          installments: isOrtak
            ? undefined
            : {
                create: pd.installments.map((inst) => ({
                  installmentNo: inst.installmentNo,
                  dueDate: inst.dueDate,
                  amount: inst.amountEur,
                })),
              },
        },
      });
      await tx.apartment.update({ where: { id: d.apartmentId }, data: { status: "SATILDI" } });
      return created;
    });

    revalidatePath("/satislar");
    revalidatePath(`/sozlesmeler/${contract.id}`);
    revalidatePath("/tanimlar/daireler");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "CONTRACT",
      entityId: contract.id,
      entityName: `${contract.contractNumber} · daire ${apartment.unitNo} eklendi`,
      newValues: { addedSaleId: sale.id, apartmentId: d.apartmentId },
    });

    return { success: true as const, saleId: sale.id };
  } catch (e) {
    const conflict = activeSaleConflictMessage(e);
    if (conflict) return { error: conflict };
    return { error: actionErrorMessage(e, "satislar/contract-actions:addApartmentToContract") };
  }
}

// Removes a daire from a contract WITHOUT deleting the Sale: it is moved to its
// own new single-line Contract (fresh contractNumber, DAIRE_BAZLI), inheriting a
// copy of the contract's buyer list. The Sale's own ledger (installments/
// collections/commission — keyed by saleId) travels with it.
//
// v2: ORTAK-mode contracts BLOCK apartment removal — their installments are
// contract-level (shared), so pulling one apartment out needs the controlled
// ORTAK→DAIRE_BAZLI conversion flow (a later phase). Blocking here keeps the data
// consistent until that exists.
export async function removeApartmentFromContract(saleId: string) {
  try {
    const user = await requirePermission("contract.manage");
    const sale = await prisma.sale.findFirst({
      where: { id: saleId, companyId: user.companyId },
      select: {
        id: true,
        contractId: true,
        contractDate: true,
        contract: {
          select: {
            id: true,
            contractDate: true,
            paymentEntryMode: true,
            currency: true,
            eurRate: true,
            rateSource: true,
            rateDate: true,
            cancelledAt: true,
            _count: { select: { sales: true } },
            customers: { orderBy: { sortOrder: "asc" }, select: { customerId: true, sortOrder: true, ownershipPercent: true } },
          },
        },
      },
    });
    if (!sale || !sale.contract || !sale.contractId) return { error: "Satış bir sözleşmeye bağlı değil." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };
    if (sale.contract.paymentEntryMode === "ORTAK") {
      return {
        error:
          "Ortak ödemeli sözleşmeden daire çıkarılamaz (ortak taksit planı). Bu işlem, daire iptali ile birlikte gelen dönüştürme akışında yapılacaktır.",
      };
    }
    if (sale.contract._count.sales <= 1) {
      return { error: "Tek daireli sözleşmeden daire çıkarılamaz." };
    }
    const oldContractId = sale.contractId;
    const buyers = sale.contract.customers;

    const result = await prisma.$transaction(async (tx) => {
      const { contractNumber } = await reserveContractNumber(tx, user.companyId, sale.contract!.contractDate);
      const newContract = await tx.contract.create({
        data: {
          companyId: user.companyId,
          contractNumber,
          contractDate: sale.contract!.contractDate,
          paymentEntryMode: "DAIRE_BAZLI",
          // Para birimi + KİLİTLİ kur aynen taşınır (fiyatlar sözleşme birimindedir).
          ...copyContractRateFields(sale.contract!),
          // Copy the contract's buyer list onto the new standalone contract.
          customers: {
            create: buyers.map((b) => ({
              customerId: b.customerId,
              sortOrder: b.sortOrder,
              ownershipPercent: b.ownershipPercent,
            })),
          },
        },
      });
      // Same people on the split-off contract (İlk + Güncel, with ADDED history).
      await copyContractSalesReps(tx, oldContractId, newContract.id, user);
      // Move the sale (its saleId-attached installments/collections travel with it).
      await tx.sale.update({ where: { id: saleId }, data: { contractId: newContract.id } });
      return newContract;
    });

    revalidatePath("/satislar");
    revalidatePath(`/sozlesmeler/${oldContractId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "CONTRACT",
      entityId: oldContractId,
      entityName: `Daire yeni sözleşmeye taşındı: ${result.contractNumber}`,
      newValues: { movedSaleId: saleId, newContractId: result.id },
    });

    return { success: true as const, newContractNumber: result.contractNumber };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/contract-actions:removeApartmentFromContract") };
  }
}

// ---------------------------------------------------------------------------
// Çoklu para birimi — sözleşme kuru önizlemesi + "Kuru düzenle".
// ---------------------------------------------------------------------------

/**
 * Sihirbaz / "Kuru düzenle" önizlemesi: kaydedilecek kurun aynısını çözer
 * (resolveContractRate). saleTotal = tüm dairelerin Satış Fiyatı toplamı.
 */
export async function previewContractRate(input: {
  currency: string;
  rateMode: ContractRateMode;
  contractDate: Date;
  saleTotal: number;
  manualEurTotal?: number | null;
}) {
  try {
    const user = await requirePermission(["sale.create", "contract.manage"]);
    await assertContractCurrencyAllowed(user.companyId, input.currency);
    const r = await resolveContractRate(input);
    return {
      success: true as const,
      eurRate: r.eurRate,
      rateLabel: formatRate(r.eurRate, r.currency),
      rateDate: r.rateDate ? r.rateDate.toISOString().slice(0, 10) : null,
      rateSource: r.rateSource,
    };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/contract-actions:previewContractRate") };
  }
}

const updateContractRateSchema = z.object({
  rateMode: z.enum(["MERKEZ_BANKASI", "MANUEL"]),
  manualEurTotal: z.number().positive("EUR karşılığı pozitif olmalıdır.").optional(),
});

/**
 * "Kuru düzenle" (Karar 8): kilitli sözleşme kurunu yeniden belirler — TCMB
 * (sözleşme tarihinin bülteni) ya da manuel EUR toplamı. Yalnız gerçekleşmemiş
 * tutarların (satış, kalan, vadesi geçmiş) EUR'sunu etkiler; ödemelerin kendi
 * kurları vardır ve değişmez. EUR sözleşmede kur yoktur; iptal edilmiş sözleşmede
 * kapalıdır. Eski/yeni değerler audit log'a yazılır.
 */
export async function updateContractRate(
  contractId: string,
  input: { rateMode: ContractRateMode; manualEurTotal?: number | null }
) {
  try {
    const user = await requirePermission("contract.manage");
    const parsed = updateContractRateSchema.safeParse({
      rateMode: input.rateMode,
      manualEurTotal: input.manualEurTotal ?? undefined,
    });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };

    const contract = await prisma.contract.findFirst({
      where: { id: contractId, companyId: user.companyId },
      select: {
        id: true,
        contractNumber: true,
        contractDate: true,
        currency: true,
        eurRate: true,
        rateSource: true,
        rateDate: true,
        manualEurTotal: true,
        cancelledAt: true,
        // Kur türetme ağırlığı: iptaller dahil TÜM daireler.
        sales: { select: { salePrice: true } },
      },
    });
    if (!contract) return { error: "Sözleşme bulunamadı." };
    if (isContractCancelled(contract)) return { error: CONTRACT_CANCELLED_ERROR };
    if (contract.currency === "EUR") return { error: "EUR sözleşmede kur yoktur." };

    const rate = await resolveContractRate({
      currency: contract.currency,
      rateMode: parsed.data.rateMode,
      contractDate: contract.contractDate,
      saleTotal: contract.sales.reduce((sum, s) => sum + Number(s.salePrice), 0),
      manualEurTotal: parsed.data.manualEurTotal ?? null,
    });

    await prisma.contract.update({
      where: { id: contractId },
      data: {
        eurRate: rate.eurRate,
        rateSource: rate.rateSource,
        rateDate: rate.rateDate,
        manualEurTotal: rate.manualEurTotal,
      },
    });

    revalidatePath(`/sozlesmeler/${contractId}`);
    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "CONTRACT",
      entityId: contractId,
      entityName: `${contract.contractNumber} · kur güncellendi`,
      oldValues: toAuditJson({
        currency: contract.currency,
        eurRate: contract.eurRate,
        rateSource: contract.rateSource,
        rateDate: contract.rateDate,
        manualEurTotal: contract.manualEurTotal,
      }),
      newValues: toAuditJson(rate),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/contract-actions:updateContractRate") };
  }
}

// ---------------------------------------------------------------------------
// Çoklu para birimi — sözleşme para birimini değiştirme (Faz 2 commit 9).
// ---------------------------------------------------------------------------
// Kural (CLAUDE.md "Changing the contract currency"): tahsilat/komisyon ödemesi
// yoksa serbest; varsa tüm tahsilatlar (daire + ORTAK sözleşme seviyesi), ek iş
// tahsilatları ve komisyon ödemeleri SİLİNİR (diyalogda tek tek listelenir),
// özetleri audit log'a yazılır. Tutarlar ASLA kurla çevrilmez ve aynı rakamla da
// taşınmaz: kullanıcı yeni birimde daire başına Satış Fiyatı + Liste Fiyatı (Brüt)
// (+ manuelse Net, Komisyon / pazarlıklı toplam, ek işler, ceza, masraf kalemleri)
// ve önizlemesi oranla ölçeklenmiş taksitleri girer; sunucu hepsini
// `validateCurrencyChange` (src/lib/contract/currency-change.ts) ile yeniden
// doğrular. Daire Kartı liste fiyatı (EUR) dokunulmaz. İptal edilmiş sözleşmede kapalı.

// Sözleşmenin silinecek ödeme kayıtları: daire tahsilatları + ORTAK (sözleşme
// seviyesi) tahsilatlar, ek iş tahsilatları, komisyon ödemeleri.
function contractPaymentWhere(contractId: string): {
  collections: Prisma.CollectionWhereInput;
  extraWorks: Prisma.ExtraWorksCollectionWhereInput;
  commissions: Prisma.CommissionPaymentWhereInput;
} {
  return {
    collections: { OR: [{ contractId }, { sale: { contractId } }] },
    extraWorks: { sale: { contractId } },
    commissions: { sale: { contractId } },
  };
}

// Para birimi değişikliği için sözleşmenin okunan yapısı (diyalog + sunucu
// doğrulaması aynı sorguyu kullanır).
async function loadCurrencyChangeContract(contractId: string, companyId: string) {
  return prisma.contract.findFirst({
    where: { id: contractId, companyId },
    select: {
      id: true,
      contractNumber: true,
      contractDate: true,
      currency: true,
      eurRate: true,
      rateSource: true,
      rateDate: true,
      manualEurTotal: true,
      cancelledAt: true,
      paymentEntryMode: true,
      negotiatedCommissionTotal: true,
      installments: { orderBy: { installmentNo: "asc" }, select: { id: true, installmentNo: true, dueDate: true, amount: true } },
      expenseItems: {
        orderBy: { sortOrder: "asc" },
        select: { id: true, expenseItem: true, amount: true, saleId: true },
      },
      // Kur türetme ağırlığı + düzenleme: iptaller dahil TÜM daireler.
      sales: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          salePrice: true,
          listPriceGross: true,
          listPriceNet: true,
          listPriceNetManual: true,
          commissionAmount: true,
          commissionSource: true,
          extraWorksAmount: true,
          deliveryDelayPenalty: true,
          salesChannel: true,
          project: { select: { name: true } },
          apartment: { select: { unitNo: true, listPrice: true, listPriceCurrency: true } },
          installments: {
            orderBy: { installmentNo: "asc" },
            select: { id: true, installmentNo: true, dueDate: true, amount: true },
          },
          expenseItems: {
            where: { contractId: null },
            orderBy: { sortOrder: "asc" },
            select: { id: true, expenseItem: true, amount: true, saleId: true },
          },
        },
      },
    },
  });
}

type CurrencyChangeContract = NonNullable<Awaited<ReturnType<typeof loadCurrencyChangeContract>>>;

const saleLabel = (s: { project: { name: string }; apartment: { unitNo: string } }) =>
  `${s.project.name} · ${s.apartment.unitNo}`;

// Yeniden girilecek masraf kalemleri: sözleşme satırları + (eski) yalnız satışa
// bağlı satırlar; tutarı 0 olanlar sorulmaz, aynen kalır.
function currencyChangeExpenseItems(c: CurrencyChangeContract) {
  const labelBySale = new Map(c.sales.map((s) => [s.id, s.apartment.unitNo]));
  return [...c.expenseItems, ...c.sales.flatMap((s) => s.expenseItems)]
    .filter((e) => Number(e.amount) !== 0)
    .map((e) => ({
      id: e.id,
      label: `${e.expenseItem} — ${e.saleId ? `Daire ${labelBySale.get(e.saleId) ?? "?"}` : "Ortak"}`,
      amount: Number(e.amount),
    }));
}

function currencyChangeShape(c: CurrencyChangeContract): CurrencyChangeShape {
  return {
    paymentEntryMode: c.paymentEntryMode,
    negotiated: c.negotiatedCommissionTotal != null && c.sales.some((s) => s.commissionSource === "CONTRACT_DISTRIBUTED"),
    sales: c.sales.map((s) => ({
      saleId: s.id,
      label: s.apartment.unitNo,
      isAgentChannel: s.salesChannel === "ACENTE_ILE",
      listPriceNetManual: s.listPriceNetManual,
      extraWorksAmount: Number(s.extraWorksAmount),
      deliveryDelayPenalty: Number(s.deliveryDelayPenalty),
      installmentIds: c.paymentEntryMode === "ORTAK" ? [] : s.installments.map((i) => i.id),
    })),
    sharedInstallmentIds: c.paymentEntryMode === "ORTAK" ? c.installments.map((i) => i.id) : [],
    expenseItemIds: currencyChangeExpenseItems(c).map((e) => e.id),
  };
}

// Silinecek ödeme kayıtları — diyalogda tek tek listelenir, sunucu da aynı kümeyi siler.
async function loadDeletablePayments(contractId: string) {
  const w = contractPaymentWhere(contractId);
  const daire = { select: { project: { select: { name: true } }, apartment: { select: { unitNo: true } } } };
  const [collections, extraWorks, commissions] = await Promise.all([
    prisma.collection.findMany({ where: w.collections, orderBy: { collectionDate: "asc" }, include: { sale: daire } }),
    prisma.extraWorksCollection.findMany({ where: w.extraWorks, orderBy: { collectionDate: "asc" }, include: { sale: daire } }),
    prisma.commissionPayment.findMany({
      where: w.commissions,
      orderBy: { paymentDate: "asc" },
      include: { sale: daire, agent: { select: { name: true, firmName: true } } },
    }),
  ]);
  return { collections, extraWorks, commissions };
}

export type CurrencyChangeDeletion = {
  kind: "Tahsilat" | "Ek İş Tahsilatı" | "Komisyon Ödemesi";
  date: string;
  /** "Ortak" ya da "Proje · Daire". */
  target: string;
  /** Ödenen tutar (orijinal birim) + sözleşme birimindeki karşılığı. */
  original: string;
  contractAmount: string;
  agent: string | null;
};

/** "Para birimini değiştir" diyaloğu: seçenekler, yeniden girilecek değerler, silinecek kayıtlar. */
export async function getContractCurrencyChangeContext(contractId: string) {
  try {
    const user = await requirePermission("contract.manage");
    const contract = await loadCurrencyChangeContract(contractId, user.companyId);
    if (!contract) return { error: "Sözleşme bulunamadı." };
    if (isContractCancelled(contract)) return { error: CONTRACT_CANCELLED_ERROR };
    const [payments, options] = await Promise.all([
      loadDeletablePayments(contractId),
      getPaymentCurrencyOptions(user.companyId),
    ]);
    const cur = contract.currency;
    const target = (s: { project: { name: string }; apartment: { unitNo: string } } | null) => (s ? saleLabel(s) : "Ortak");
    const line = (
      kind: CurrencyChangeDeletion["kind"],
      p: { originalAmount: unknown; originalCurrency: string; contractAmount: unknown; sale: Parameters<typeof target>[0] },
      date: Date,
      agent: string | null
    ): CurrencyChangeDeletion => ({
      kind,
      date: date.toISOString(),
      target: target(p.sale),
      original: formatMoney(Number(p.originalAmount), p.originalCurrency, 2),
      contractAmount: formatMoney(Number(p.contractAmount), cur, 2),
      agent,
    });
    const deletions: CurrencyChangeDeletion[] = [
      ...payments.collections.map((c) => line("Tahsilat", c, c.collectionDate, null)),
      ...payments.extraWorks.map((c) => line("Ek İş Tahsilatı", c, c.collectionDate, null)),
      ...payments.commissions.map((c) =>
        line("Komisyon Ödemesi", c, c.paymentDate, c.agent ? c.agent.firmName || c.agent.name : null)
      ),
    ];
    const shape = currencyChangeShape(contract);
    return {
      success: true as const,
      currencyOptions: options.filter((c) => c !== contract.currency),
      paymentEntryMode: contract.paymentEntryMode,
      negotiatedCommissionTotal: shape.negotiated ? Number(contract.negotiatedCommissionTotal) : null,
      sales: contract.sales.map((s) => ({
        saleId: s.id,
        label: saleLabel(s),
        unitNo: s.apartment.unitNo,
        isAgentChannel: s.salesChannel === "ACENTE_ILE",
        salePrice: Number(s.salePrice),
        listPriceGross: Number(s.listPriceGross),
        listPriceNet: Number(s.listPriceNet),
        listPriceNetManual: s.listPriceNetManual,
        commissionAmount: Number(s.commissionAmount),
        extraWorksAmount: Number(s.extraWorksAmount),
        deliveryDelayPenalty: Number(s.deliveryDelayPenalty),
        installments:
          contract.paymentEntryMode === "ORTAK"
            ? []
            : s.installments.map((i) => ({ id: i.id, no: i.installmentNo, dueDate: i.dueDate.toISOString(), amount: Number(i.amount) })),
      })),
      sharedInstallments:
        contract.paymentEntryMode === "ORTAK"
          ? contract.installments.map((i) => ({ id: i.id, no: i.installmentNo, dueDate: i.dueDate.toISOString(), amount: Number(i.amount) }))
          : [],
      expenseItems: currencyChangeExpenseItems(contract),
      deletions,
    };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/contract-actions:getContractCurrencyChangeContext") };
  }
}

const moneyInput = z.number().finite().nullable().optional();
const changeContractCurrencySchema = z.object({
  currency: z.string().min(1, "Para birimi seçin."),
  rateMode: z.enum(["MERKEZ_BANKASI", "MANUEL"]),
  manualEurTotal: z.number().positive("EUR karşılığı pozitif olmalıdır.").optional(),
  confirmDeletion: z.boolean(),
  sales: z.array(
    z.object({
      saleId: z.string().min(1),
      salePrice: z.number().finite(),
      listPriceGross: z.number().finite(),
      listPriceNet: moneyInput,
      commissionAmount: moneyInput,
      extraWorksAmount: moneyInput,
      deliveryDelayPenalty: moneyInput,
      installments: z.array(z.object({ id: z.string().min(1), amount: z.number().finite() })),
    })
  ),
  sharedInstallments: z.array(z.object({ id: z.string().min(1), amount: z.number().finite() })),
  negotiatedCommissionTotal: moneyInput,
  expenseItems: z.array(z.object({ id: z.string().min(1), amount: z.number().finite() })),
});

export type ChangeContractCurrencyInput = z.input<typeof changeContractCurrencySchema>;

export async function changeContractCurrency(contractId: string, input: ChangeContractCurrencyInput) {
  try {
    const user = await requirePermission("contract.manage");
    const parsed = changeContractCurrencySchema.safeParse({
      ...input,
      manualEurTotal: input.manualEurTotal ?? undefined,
    });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    const d = parsed.data;

    const contract = await loadCurrencyChangeContract(contractId, user.companyId);
    if (!contract) return { error: "Sözleşme bulunamadı." };
    if (isContractCancelled(contract)) return { error: CONTRACT_CANCELLED_ERROR };
    if (d.currency === contract.currency) return { error: "Sözleşme zaten bu para biriminde." };
    await assertContractCurrencyAllowed(user.companyId, d.currency);

    // Yeni tutarlar (istemcide de aynı modülle doğrulandı) — sunucu yeniden doğrular.
    const shape = currencyChangeShape(contract);
    const invalid = validateCurrencyChange(shape, d);
    if (invalid) return { error: invalid };

    // Yeni değerler — kuruşa yuvarlı; komisyon: doğrudan satışta 0, pazarlıklıda
    // yeni toplam yeni Satış Fiyatı oranıyla dağıtılır (planContract ile aynı kural).
    const bySale = new Map(d.sales.map((s) => [s.saleId, s]));
    const negotiatedTotal = shape.negotiated ? roundEur(d.negotiatedCommissionTotal ?? 0) : null;
    const distributed = negotiatedTotal != null
      ? new Map(
          distributeByPriceRatio(
            negotiatedTotal,
            contract.sales.map((s) => ({ id: s.id, priceEur: roundEur(bySale.get(s.id)!.salePrice) }))
          ).map((x) => [x.id, x.amountEur])
        )
      : null;
    const next = contract.sales.map((s) => {
      const v = bySale.get(s.id)!;
      const gross = roundEur(v.listPriceGross);
      const commission =
        s.salesChannel !== "ACENTE_ILE"
          ? 0
          : distributed && s.commissionSource === "CONTRACT_DISTRIBUTED"
            ? distributed.get(s.id)!
            : roundEur(v.commissionAmount ?? 0);
      // Daire Kartı fiyatı (EUR) DOKUNULMAZ; sarı "manuel" uyarısı birim farklıysa
      // ya da girilen Brüt dairenin liste fiyatından farklıysa açık kalır.
      const sameAsCard =
        s.apartment.listPrice != null &&
        (s.apartment.listPriceCurrency ?? "EUR") === d.currency &&
        roundEur(Number(s.apartment.listPrice)) === gross;
      return {
        sale: s,
        data: {
          salePrice: roundEur(v.salePrice),
          listPriceGross: gross,
          listPriceGrossManual: isListPriceManual(!sameAsCard, d.currency, s.apartment.listPriceCurrency),
          listPriceNet: resolveListPriceNet(gross, v.listPriceNet ?? 0, s.listPriceNetManual),
          commissionAmount: commission,
          extraWorksAmount: Number(s.extraWorksAmount) !== 0 ? roundEur(v.extraWorksAmount ?? 0) : 0,
          deliveryDelayPenalty: Number(s.deliveryDelayPenalty) !== 0 ? roundEur(v.deliveryDelayPenalty ?? 0) : 0,
        },
        installments: v.installments.map((i) => ({ id: i.id, amount: roundEur(i.amount) })),
      };
    });

    // Kur transaction'dan ÖNCE (ağ çağrısı — TCMB); ağırlık = YENİ Satış Fiyatı toplamı.
    const rate = await resolveContractRate({
      currency: d.currency,
      rateMode: d.rateMode,
      contractDate: contract.contractDate,
      saleTotal: next.reduce((sum, n) => sum + n.data.salePrice, 0),
      manualEurTotal: d.manualEurTotal ?? null,
    });

    const w = contractPaymentWhere(contractId);
    const deleted = await prisma.$transaction(async (tx) => {
      const [collections, extraWorks, commissions] = await Promise.all([
        tx.collection.findMany({ where: w.collections, orderBy: { collectionDate: "asc" } }),
        tx.extraWorksCollection.findMany({ where: w.extraWorks, orderBy: { collectionDate: "asc" } }),
        tx.commissionPayment.findMany({ where: w.commissions, orderBy: { paymentDate: "asc" } }),
      ]);
      const total = collections.length + extraWorks.length + commissions.length;
      if (total > 0 && !d.confirmDeletion) {
        throw new UserError("Kayıtların silineceğini onaylayın.");
      }
      if (collections.length) {
        await tx.collection.deleteMany({ where: { id: { in: collections.map((c) => c.id) } } });
      }
      if (extraWorks.length) {
        await tx.extraWorksCollection.deleteMany({ where: { id: { in: extraWorks.map((c) => c.id) } } });
      }
      if (commissions.length) {
        await tx.commissionPayment.deleteMany({ where: { id: { in: commissions.map((c) => c.id) } } });
      }
      for (const n of next) {
        await tx.sale.update({ where: { id: n.sale.id }, data: n.data });
        for (const i of n.installments) {
          await tx.installment.update({ where: { id: i.id }, data: { amount: i.amount } });
        }
      }
      for (const i of d.sharedInstallments) {
        await tx.installment.update({ where: { id: i.id }, data: { amount: roundEur(i.amount) } });
      }
      for (const e of d.expenseItems) {
        await tx.saleExpenseItem.update({ where: { id: e.id }, data: { amount: roundEur(e.amount) } });
      }
      await tx.contract.update({
        where: { id: contractId },
        data: {
          currency: rate.currency,
          eurRate: rate.eurRate,
          rateSource: rate.rateSource,
          rateDate: rate.rateDate,
          manualEurTotal: rate.manualEurTotal,
          ...(negotiatedTotal != null ? { negotiatedCommissionTotal: negotiatedTotal } : {}),
        },
      });
      return { collections, extraWorks, commissions };
      // Daire + taksit + masraf başına ayrı update: varsayılan 5 sn'lik etkileşimli
      // transaction sınırı uzak DB'de aşılıyordu (staging'de ~6,5 sn). Tek seferlik işlem.
    }, { timeout: 30_000, maxWait: 10_000 });

    revalidatePath(`/sozlesmeler/${contractId}`);
    revalidatePath("/satislar");
    revalidatePath("/tanimlar/emlakcilar", "layout");

    // Silinen kayıtların özeti (audit metadata, düz alanlar — log ekranı iç içe
    // nesneleri kısaltır): tür başına "adet · ESKİ birimde toplam (EUR toplamı)"
    // + tek tek "tarih · orijinal tutar" listesi. Boş türler yazılmaz.
    type PaymentRow = { contractAmount: unknown; amountEur: unknown; originalAmount: unknown; originalCurrency: string };
    const summary: Record<string, string> = {};
    const summarize = (key: string, rows: PaymentRow[], dates: Date[]) => {
      if (rows.length === 0) return;
      const total = rows.reduce((s, r) => s + Number(r.contractAmount), 0);
      const totalEur = rows.reduce((s, r) => s + Number(r.amountEur), 0);
      summary[key] =
        `${rows.length} kayıt · ${formatMoney(total, contract.currency, 2)}` +
        (contract.currency === "EUR" ? "" : ` (${formatMoney(totalEur, "EUR", 2)})`);
      summary[`${key}Items`] = rows
        .map((r, i) => `${dates[i].toLocaleDateString("tr-TR")} · ${formatMoney(Number(r.originalAmount), r.originalCurrency, 2)}`)
        .join("; ");
    };
    summarize("deletedCollections", deleted.collections, deleted.collections.map((c) => c.collectionDate));
    summarize("deletedExtraWorksCollections", deleted.extraWorks, deleted.extraWorks.map((c) => c.collectionDate));
    summarize("deletedCommissionPayments", deleted.commissions, deleted.commissions.map((c) => c.paymentDate));
    const planText = (rows: { amount: unknown }[], currency: string) =>
      rows.map((r, i) => `${i + 1}: ${formatMoney(Number(r.amount), currency, 2)}`).join("; ");
    const sharedNew = new Map(d.sharedInstallments.map((i) => [i.id, roundEur(i.amount)]));
    const expenseNew = new Map(d.expenseItems.map((e) => [e.id, roundEur(e.amount)]));
    const expenseText = (currency: string, amountOf: (e: { id: string; amount: unknown }) => number) =>
      currencyChangeExpenseItems(contract)
        .map((e) => `${e.label}: ${formatMoney(amountOf(e), currency, 2)}`)
        .join("; ") || undefined;
    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "CONTRACT",
      entityId: contractId,
      entityName: `${contract.contractNumber} · para birimi değiştirildi`,
      oldValues: toAuditJson({
        currency: contract.currency,
        eurRate: contract.eurRate,
        rateSource: contract.rateSource,
        rateDate: contract.rateDate,
        manualEurTotal: contract.manualEurTotal,
        negotiatedCommissionTotal: shape.negotiated ? contract.negotiatedCommissionTotal : undefined,
        installmentsSummary: contract.paymentEntryMode === "ORTAK" ? planText(contract.installments, contract.currency) : undefined,
        expenseItemsSummary: expenseText(contract.currency, (e) => Number(e.amount)),
        _currency: contract.currency,
      }),
      newValues: toAuditJson({
        ...rate,
        negotiatedCommissionTotal: negotiatedTotal ?? undefined,
        installmentsSummary:
          contract.paymentEntryMode === "ORTAK"
            ? planText(contract.installments.map((i) => ({ amount: sharedNew.get(i.id) })), d.currency)
            : undefined,
        expenseItemsSummary: expenseText(d.currency, (e) => expenseNew.get(e.id) ?? 0),
        _currency: d.currency,
      }),
      metadata: Object.keys(summary).length > 0 ? summary : undefined,
    });
    // Daire başına eski → yeni tutarlar (her daire ayrı log satırı; birimler ayrı).
    for (const n of next) {
      const s = n.sale;
      const pick = (v: {
        salePrice: unknown;
        listPriceGross: unknown;
        listPriceNet: unknown;
        commissionAmount: unknown;
        extraWorksAmount: unknown;
        deliveryDelayPenalty: unknown;
      }) => ({
        salePrice: v.salePrice,
        listPriceGross: v.listPriceGross,
        listPriceNet: v.listPriceNet,
        commissionAmount: v.commissionAmount,
        extraWorksAmount: v.extraWorksAmount,
        deliveryDelayPenalty: v.deliveryDelayPenalty,
      });
      await createAuditLog({
        companyId: user.companyId,
        userId: user.id,
        userEmail: user.email,
        userRole: user.role,
        action: "UPDATE",
        entityType: "SALE",
        entityId: s.id,
        entityName: `${saleLabel(s)} (${contract.contractNumber}) · para birimi ${contract.currency} → ${d.currency}`,
        oldValues: toAuditJsonWithCurrency(
          {
            ...pick(s),
            installmentsSummary: n.installments.length ? planText(s.installments, contract.currency) : undefined,
          },
          contract.currency
        ),
        newValues: toAuditJsonWithCurrency(
          { ...pick(n.data), installmentsSummary: n.installments.length ? planText(n.installments, d.currency) : undefined },
          d.currency
        ),
      });
    }

    return {
      success: true as const,
      deletedCount: deleted.collections.length + deleted.extraWorks.length + deleted.commissions.length,
    };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/contract-actions:changeContractCurrency") };
  }
}

// ---------------------------------------------------------------------------
// Faz 5c — Sözleşme iptali (TEK iptal mekanizması).
// ---------------------------------------------------------------------------
// Cancels the WHOLE contract atomically, independent of apartment count/mode:
//   • every AKTIF Sale → İPTAL, its apartment → MUSAIT (freed, re-sellable);
//   • Contract.cancelledAt = now(), cancelledById = current user (→ read-only).
// Installment/collection/commission records are PRESERVED (archive/audit) — never
// deleted, mirroring the removed per-sale cancel. IRREVERSIBLE (no un-cancel).
// Exactly ONE CONTRACT_CANCELLED audit entry is written (not one per Sale).
export async function cancelContract(contractId: string) {
  try {
    const user = await requirePermission("contract.manage");
    const contract = await prisma.contract.findFirst({
      where: { id: contractId, companyId: user.companyId },
      select: {
        id: true,
        contractNumber: true,
        cancelledAt: true,
        currency: true,
        eurRate: true,
        customers: {
          orderBy: { sortOrder: "asc" },
          select: { customer: { select: { name: true } } },
        },
        sales: {
          select: {
            id: true,
            status: true,
            apartmentId: true,
            salePrice: true,
            project: { select: { name: true } },
          },
        },
      },
    });
    if (!contract) return { error: "Sözleşme bulunamadı." };
    if (contract.cancelledAt) return { error: "Bu sözleşme zaten iptal edilmiş." };

    const activeSales = contract.sales.filter((s) => s.status === "AKTIF");

    // Single atomic transaction: İPTAL every active sale, free its apartment, then
    // lock the contract. Ledgers (installments/collections/commission) untouched.
    await prisma.$transaction(async (tx) => {
      for (const s of activeSales) {
        await tx.sale.update({ where: { id: s.id }, data: { status: "IPTAL" } });
        await tx.apartment.update({
          where: { id: s.apartmentId },
          data: { status: "MUSAIT" },
        });
      }
      await tx.contract.update({
        where: { id: contractId },
        data: { cancelledAt: new Date(), cancelledById: user.id },
      });
    });

    revalidatePath("/satislar");
    revalidatePath(`/sozlesmeler/${contractId}`);
    revalidatePath("/tanimlar/daireler");

    const buyerNames = contract.customers.map((c) => c.customer.name).join(", ") || "-";
    // salePrice sözleşme para biriminde; EUR karşılığı sözleşme kuruyla.
    const totalPrice = contract.sales.reduce((sum, s) => sum + Number(s.salePrice), 0);

    // ONE CONTRACT_CANCELLED entry per contract cancellation (not per Sale).
    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CONTRACT_CANCELLED",
      entityType: "CONTRACT",
      entityId: contractId,
      entityName: `Sözleşme ${contract.contractNumber}`,
      oldValues: { cancelledAt: null },
      newValues: {
        cancelledAt: new Date().toISOString(),
        cancelledSaleCount: activeSales.length,
      },
    });

    // One contract-level cancellation notification (best-effort, never throws).
    await sendWhatsAppNotification(
      user.companyId,
      "SATIS_IPTAL_EDILDI",
      satisIptalEdildi({
        project: contract.sales[0]?.project.name ?? "-",
        unit: `Sözleşme ${contract.contractNumber} (${activeSales.length} daire)`,
        customer: buyerNames,
        amount: totalPrice,
        currency: contract.currency,
        amountEur: toEur(totalPrice, Number(contract.eurRate)),
        date: new Date(),
      }),
    );

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/contract-actions:cancelContract") };
  }
}
