"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { createAuditLog, toAuditJson, toAuditJsonWithCurrency } from "@/lib/audit-log";
import { sendWhatsAppNotification } from "@/lib/whatsapp-notify";
import { yeniSatis, satisIptalEdildi } from "@/lib/notification-templates";
import { reserveContractNumber } from "@/lib/contract/contract-number";
import { planContract, type PlanContractInput } from "@/lib/contract/plan";
import { roundEur } from "@/lib/contract/pricing";
import { replaceContractBuyers } from "@/lib/contract/sync-customers";
import { CONTRACT_CANCELLED_ERROR, isContractCancelled } from "@/lib/contract/cancellation";
import { copyContractSalesReps, createContractSalesReps } from "@/lib/contract/sales-reps";
import { isListPriceManual, formatRate, toEur } from "@/lib/money";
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

// Build ContractCustomer create rows from the contract-level buyer list.
// sortOrder = add order (0 = the buyer mirrored onto every Sale.customerId).
// ownershipPercent is display-only metadata (no sum-to-100 validation, v2).
function contractCustomerCreates(
  buyers: { customerId: string; ownershipPercent?: number }[],
) {
  return buyers.map((b, i) => ({
    customerId: b.customerId,
    sortOrder: i,
    ownershipPercent: b.ownershipPercent ?? null,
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
    const user = await requireFinans();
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
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// ---------------------------------------------------------------------------
// Part C — editing an existing contract (buyers, add/remove daire).
// ---------------------------------------------------------------------------

export type ContractEditData = {
  contract: {
    id: string;
    contractNumber: string;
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
  // Contract-level buyer list (applies to every daire).
  buyers: { customerId: string; name: string; sortOrder: number; ownershipPercent: number | null }[];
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
    customers: { id: string; name: string; phone: string | null }[];
    apartmentFeatureOptions: string[];
  };
};

// Loads a contract + its sales + the option lists needed by the edit dialog.
export async function getContractEditData(contractId: string): Promise<ContractEditData | { error: string }> {
  try {
    const user = await requireFinans();
    const contract = await prisma.contract.findFirst({
      where: { id: contractId, companyId: user.companyId },
      select: {
        id: true,
        contractNumber: true,
        contractDate: true,
        paymentEntryMode: true,
        currency: true,
        negotiatedCommissionTotal: true,
        _count: { select: { installments: true } },
        customers: {
          orderBy: { sortOrder: "asc" },
          select: { customerId: true, sortOrder: true, ownershipPercent: true, customer: { select: { name: true } } },
        },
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
    });
    if (!contract) return { error: "Sözleşme bulunamadı." };

    const [projects, apartments, customers, featureOptions] = await Promise.all([
      prisma.project.findMany({ where: { companyId: user.companyId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.apartment.findMany({
        where: {
          project: { companyId: user.companyId },
          status: { in: ["MUSAIT", "REZERVE"] },
        },
        select: { id: true, projectId: true, unitNo: true, type: true, floor: true, listPrice: true, listPriceCurrency: true, status: true },
        orderBy: [{ floor: "asc" }, { unitNo: "asc" }],
      }),
      prisma.customer.findMany({ where: { companyId: user.companyId }, select: { id: true, name: true, phone: true }, orderBy: { name: "asc" } }),
      prisma.apartmentFeatureOption.findMany({ where: { companyId: user.companyId, isActive: true }, select: { name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    ]);

    // Contract-level installments (ORTAK) also count toward the mode lock.
    const projectIdSet = new Set(contract.sales.map((s) => s.projectId));
    const singleProjectId = projectIdSet.size === 1 ? [...projectIdSet][0] : null;

    return {
      contract: {
        id: contract.id,
        contractNumber: contract.contractNumber,
        contractDate: contract.contractDate.toISOString(),
        paymentEntryMode: contract.paymentEntryMode,
        currency: contract.currency,
        salesChannel: contract.sales[0]?.salesChannel ?? null,
        negotiated: contract.negotiatedCommissionTotal != null,
        modeLocked: contract._count.installments > 0,
        projectId: singleProjectId,
      },
      buyers: contract.customers.map((b) => ({
        customerId: b.customerId,
        name: b.customer.name,
        sortOrder: b.sortOrder,
        ownershipPercent: b.ownershipPercent == null ? null : Number(b.ownershipPercent),
      })),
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
        customers,
        apartmentFeatureOptions: featureOptions.map((o) => o.name),
      },
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// Replace the contract's buyer list (add/remove/reorder/percent in one call).
// Applies uniformly to every Sale (via ContractCustomer + Sale.customerId sync).
const setContractBuyersSchema = z.array(contractBuyerSchema).min(1, "En az bir alıcı seçiniz.");

export async function setContractBuyers(
  contractId: string,
  buyers: { customerId: string; ownershipPercent?: number | null }[],
) {
  try {
    const user = await requireFinans();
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
      await replaceContractBuyers(tx, contractId, parsed.data);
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
      newValues: { buyerIds: ids },
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// Adds one apartment (a new Sale) to an existing contract. The new daire inherits
// the contract's buyers (uniform) + its own MANUAL commission. Installment behaviour by
// mode: DAIRE_BAZLI → the new daire gets its OWN schedule (entered in the dialog);
// ORTAK → the daire joins the shared contract plan (no per-sale rows), and it MUST
// be in the same project as the existing apartments (blocked otherwise).
export async function addApartmentToContract(contractId: string, input: DaireLineValues) {
  try {
    const user = await requireFinans();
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
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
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
    const user = await requireFinans();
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
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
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
    const user = await requireFinans();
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
    return { error: e instanceof Error ? e.message : "Kur alınamadı." };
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
    const user = await requireFinans();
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
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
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
    const user = await requireFinans();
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
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
