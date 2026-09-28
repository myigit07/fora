"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { getTcmbEurRate } from "@/lib/tcmb";
import { createAuditLog, toAuditJson } from "@/lib/audit-log";
import { sendWhatsAppNotification } from "@/lib/whatsapp-notify";
import { tahsilatEklendi, komisyonOdendi } from "@/lib/notification-templates";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import {
  uploadFile,
  getFileBytes,
  DOCX_ONLY_TYPES,
  MAX_DOCX_SIZE_BYTES,
} from "@/lib/storage";
import {
  buildContractTemplateData,
  fillContractTemplate,
} from "@/lib/contract/fill";
import {
  getFeatureNameRuMap,
  getSiteFeatureNameRuMap,
  getStoreFeatureNameRuMap,
} from "@/lib/contract/feature-name-ru";
import { buildFloorPlanImages } from "@/lib/contract/floor-plan";
import { saleBuyerDisplayName, type SaleBuyersShape } from "@/lib/contract/buyer-names";
import { CONTRACT_CANCELLED_ERROR, isContractCancelled } from "@/lib/contract/cancellation";
import {
  collectionSchema,
  extraWorksCollectionSchema,
  commissionPaymentSchema,
  saleExpenseItemSchema,
  saleApartmentFeaturesSchema,
  type CollectionFormValues,
  type ExtraWorksCollectionFormValues,
  type CommissionPaymentFormValues,
  type SaleExpenseItemValues,
  type SaleApartmentFeaturesValues,
} from "./schema";

async function getOwnedSale(saleId: string, companyId: string) {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    include: {
      // v2: buyer name(s) from the contract's uniform buyer list.
      // paymentEntryMode is read to reject per-Sale collection writes on an ORTAK
      // contract (tahsilat there is contract-level, not per-daire).
      contract: {
        select: {
          paymentEntryMode: true,
          // Faz 5c read-only lock — every mutation on this sale checks it.
          cancelledAt: true,
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customer: { select: { name: true } } },
          },
        },
      },
      apartment: { select: { unitNo: true } },
      project: { select: { name: true } },
      agent: { select: { name: true } },
    },
  });
  if (!sale || sale.companyId !== companyId) {
    return null;
  }
  return sale;
}

function saleAuditLabel(sale: SaleBuyersShape & { apartment: { unitNo: string } }) {
  return `${saleBuyerDisplayName(sale)} - ${sale.apartment.unitNo}`;
}

function serializeCollection(collection: {
  id: string;
  // v2: Collection.saleId is nullable (ORTAK collections attach to the Contract).
  // Sale-card collections always carry a saleId; the wider type just tracks schema.
  saleId: string | null;
  collectionDate: Date;
  amountEur: unknown;
  originalAmount: unknown;
  originalCurrency: string;
  exchangeRateType: string;
  exchangeRate: unknown;
  paymentMethod: string;
  notes: string | null;
}) {
  return {
    id: collection.id,
    saleId: collection.saleId,
    collectionDate: collection.collectionDate,
    amountEur: Number(collection.amountEur),
    originalAmount: Number(collection.originalAmount),
    originalCurrency: collection.originalCurrency,
    exchangeRateType: collection.exchangeRateType,
    exchangeRate:
      collection.exchangeRate === null ? null : Number(collection.exchangeRate),
    paymentMethod: collection.paymentMethod,
    notes: collection.notes,
  };
}

export type SerializedCollection = ReturnType<typeof serializeCollection>;

async function getOwnedCollection(saleId: string, collectionId: string, companyId: string) {
  const sale = await getOwnedSale(saleId, companyId);
  if (!sale) return null;
  const collection = await prisma.collection.findUnique({
    where: { id: collectionId },
  });
  if (!collection || collection.saleId !== saleId) return null;
  return { sale, collection };
}

export async function previewTcmbRate(date: Date, currencyCode: string) {
  try {
    const rate = await getTcmbEurRate(date, currencyCode);
    return { success: true as const, rate };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Kur alınamadı." };
  }
}

export async function createCollection(
  saleId: string,
  input: CollectionFormValues
) {
  try {
    const user = await requireFinans();
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    // Defense-in-depth: an ORTAK-mode contract keeps its taksit/tahsilat at the
    // Contract level (saleId null, contractId set). A per-Sale collection on such
    // a sale is invisible on the Sözleşme Kartı and corrupts the contract's
    // Kalan/Ortak Tahsilat totals, so reject it here regardless of any UI gap.
    if (sale.contract?.paymentEntryMode === "ORTAK") {
      return {
        error:
          "Bu daire, ORTAK ödeme planlı bir sözleşmeye ait. Tahsilat daire bazında değil, sözleşme seviyesinde girilir — lütfen Sözleşme Kartı'ndaki \"Tahsilat Ekle\" butonunu kullanın.",
      };
    }

    const parsed = collectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    let exchangeRate: number;
    if (data.originalCurrency === "EUR") {
      exchangeRate = 1;
    } else if (data.exchangeRateType === "MERKEZ_BANKASI") {
      exchangeRate = await getTcmbEurRate(data.collectionDate, data.originalCurrency);
    } else {
      // MANUEL: the user types the market rate (1 EUR = X foreign, e.g. 35,20).
      // Invert to keep the stored `exchangeRate` in the foreign→EUR direction —
      // schema, storage, and the amountEur formula below are all unchanged.
      exchangeRate = 1 / data.exchangeRate!;
    }
    const amountEur = data.originalAmount * exchangeRate;

    const created = await prisma.collection.create({
      data: {
        saleId,
        collectionDate: data.collectionDate,
        amountEur,
        // Geçiş (commit 3): tüm sözleşmeler EUR → borçtan düşen = EUR karşılığı.
        contractAmount: amountEur,
        contractRate: exchangeRate,
        originalAmount: data.originalAmount,
        originalCurrency: data.originalCurrency,
        exchangeRateType: data.exchangeRateType,
        exchangeRate,
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "COLLECTION_ADDED",
      entityType: "COLLECTION",
      entityId: created.id,
      entityName: saleAuditLabel(sale),
      newValues: toAuditJson(created),
    });

    await sendWhatsAppNotification(
      user.companyId,
      "TAHSILAT_EKLENDI",
      tahsilatEklendi({
        project: sale.project.name,
        unit: sale.apartment.unitNo,
        customer: saleBuyerDisplayName(sale),
        amountEur,
        method: PAYMENT_METHOD_LABELS[data.paymentMethod] ?? data.paymentMethod,
        date: data.collectionDate,
      })
    );

    return { success: true as const, collection: serializeCollection(created) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function updateCollection(
  saleId: string,
  collectionId: string,
  input: CollectionFormValues
) {
  try {
    const user = await requireFinans();
    const owned = await getOwnedCollection(saleId, collectionId, user.companyId);
    if (!owned) return { error: "Tahsilat bulunamadı." };
    const { sale, collection: existing } = owned;
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    const parsed = collectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    let exchangeRate: number;
    if (data.originalCurrency === "EUR") {
      exchangeRate = 1;
    } else if (data.exchangeRateType === "MERKEZ_BANKASI") {
      exchangeRate = await getTcmbEurRate(data.collectionDate, data.originalCurrency);
    } else {
      // MANUEL: the user types the market rate (1 EUR = X foreign, e.g. 35,20).
      // Invert to keep the stored `exchangeRate` in the foreign→EUR direction —
      // schema, storage, and the amountEur formula below are all unchanged.
      exchangeRate = 1 / data.exchangeRate!;
    }
    const amountEur = data.originalAmount * exchangeRate;

    const updated = await prisma.collection.update({
      where: { id: collectionId },
      data: {
        collectionDate: data.collectionDate,
        amountEur,
        // Geçiş (commit 3): tüm sözleşmeler EUR → borçtan düşen = EUR karşılığı.
        contractAmount: amountEur,
        contractRate: exchangeRate,
        originalAmount: data.originalAmount,
        originalCurrency: data.originalCurrency,
        exchangeRateType: data.exchangeRateType,
        exchangeRate,
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "COLLECTION",
      entityId: collectionId,
      entityName: saleAuditLabel(sale),
      oldValues: toAuditJson(existing),
      newValues: toAuditJson(updated),
    });

    return { success: true as const, collection: serializeCollection(updated) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function deleteCollection(saleId: string, collectionId: string) {
  try {
    const user = await requireFinans();
    const owned = await getOwnedCollection(saleId, collectionId, user.companyId);
    if (!owned) return { error: "Tahsilat bulunamadı." };
    const { sale, collection: existing } = owned;
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    await prisma.collection.delete({ where: { id: collectionId } });

    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "DELETE",
      entityType: "COLLECTION",
      entityId: collectionId,
      entityName: saleAuditLabel(sale),
      oldValues: toAuditJson(existing),
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// Sözleşme (contract-level) tahsilatı — ORTAK modda tahsilat tek bir daireye
// değil Contract'a bağlanır (saleId null, contractId set). createCollection'ın
// (sale-düzeyi) contract-düzeyi ikizidir; aynı şema + kur-çevirme mantığını kullanır.
export async function createContractCollection(
  contractId: string,
  input: CollectionFormValues
) {
  try {
    const user = await requireFinans();
    const contract = await prisma.contract.findFirst({
      where: { id: contractId, companyId: user.companyId },
      select: {
        id: true,
        contractNumber: true,
        cancelledAt: true,
        customers: {
          orderBy: { sortOrder: "asc" },
          select: { customer: { select: { name: true } } },
        },
        sales: {
          orderBy: { createdAt: "asc" },
          take: 1,
          select: { project: { select: { name: true } } },
        },
      },
    });
    if (!contract) return { error: "Sözleşme bulunamadı." };
    if (isContractCancelled(contract)) return { error: CONTRACT_CANCELLED_ERROR };

    const parsed = collectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    let exchangeRate: number;
    if (data.originalCurrency === "EUR") {
      exchangeRate = 1;
    } else if (data.exchangeRateType === "MERKEZ_BANKASI") {
      exchangeRate = await getTcmbEurRate(data.collectionDate, data.originalCurrency);
    } else {
      // MANUEL: kullanıcı piyasa kurunu (1 EUR = X) girer; foreign→EUR yönüne çevrilir.
      exchangeRate = 1 / data.exchangeRate!;
    }
    const amountEur = data.originalAmount * exchangeRate;

    const created = await prisma.collection.create({
      data: {
        contractId,
        collectionDate: data.collectionDate,
        amountEur,
        // Geçiş (commit 3): tüm sözleşmeler EUR → borçtan düşen = EUR karşılığı.
        contractAmount: amountEur,
        contractRate: exchangeRate,
        originalAmount: data.originalAmount,
        originalCurrency: data.originalCurrency,
        exchangeRateType: data.exchangeRateType,
        exchangeRate,
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath(`/sozlesmeler/${contractId}`);
    revalidatePath("/satislar");

    const buyerNames =
      contract.customers.map((c) => c.customer.name).join(", ") || "-";
    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "COLLECTION_ADDED",
      entityType: "COLLECTION",
      entityId: created.id,
      entityName: `Sözleşme ${contract.contractNumber}`,
      newValues: toAuditJson(created),
    });

    await sendWhatsAppNotification(
      user.companyId,
      "TAHSILAT_EKLENDI",
      tahsilatEklendi({
        project: contract.sales[0]?.project.name ?? "-",
        unit: `Sözleşme ${contract.contractNumber}`,
        customer: buyerNames,
        amountEur,
        method: PAYMENT_METHOD_LABELS[data.paymentMethod] ?? data.paymentMethod,
        date: data.collectionDate,
      })
    );

    return { success: true as const, collection: serializeCollection(created) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function createExtraWorksCollection(
  saleId: string,
  input: ExtraWorksCollectionFormValues
) {
  try {
    const user = await requireFinans();
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    const parsed = extraWorksCollectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    const created = await prisma.extraWorksCollection.create({
      data: {
        saleId,
        collectionDate: data.collectionDate,
        contractAmount: data.amountEur,
        // Geçiş (commit 3): EUR sözleşme → gerçek EUR = girilen EUR karşılığı.
        // EUR dışı orijinalde karşılık elle girildiği için MANUEL, kur türetilir.
        amountEur: data.amountEur,
        exchangeRateType: data.originalCurrency === "EUR" ? "MERKEZ_BANKASI" : "MANUEL",
        exchangeRate: data.originalCurrency === "EUR" ? 1 : data.amountEur / data.originalAmount,
        contractRate: data.originalCurrency === "EUR" ? 1 : data.amountEur / data.originalAmount,
        originalAmount: data.originalAmount,
        originalCurrency: data.originalCurrency,
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CREATE",
      entityType: "EXTRA_WORKS",
      entityId: created.id,
      entityName: saleAuditLabel(sale),
      newValues: toAuditJson(created),
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function createCommissionPayment(
  saleId: string,
  input: CommissionPaymentFormValues
) {
  try {
    const user = await requireFinans();
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };
    if (!sale.agentId) return { error: "Bu satışa bağlı bir acente yok." };

    const parsed = commissionPaymentSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    const created = await prisma.commissionPayment.create({
      data: {
        saleId,
        agentId: sale.agentId,
        companyId: user.companyId,
        paymentDate: data.paymentDate,
        contractAmount: data.amountEur,
        // Geçiş (commit 3): komisyon ödemesi henüz yalnız EUR girilir.
        amountEur: data.amountEur,
        originalAmount: data.amountEur,
        originalCurrency: "EUR",
        exchangeRateType: "MERKEZ_BANKASI",
        exchangeRate: 1,
        contractRate: 1,
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath("/satislar");
    // Keep the agent's "Satışlar ve Komisyonlar" table (Acente Kartı) fresh.
    revalidatePath(`/tanimlar/emlakcilar/${sale.agentId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "COMMISSION_PAID",
      entityType: "COMMISSION",
      entityId: created.id,
      entityName: saleAuditLabel(sale),
      newValues: toAuditJson(created),
    });

    await sendWhatsAppNotification(
      user.companyId,
      "KOMISYON_ODENDI",
      komisyonOdendi({
        agent: sale.agent?.name ?? "-",
        amountEur: data.amountEur,
        unit: sale.apartment.unitNo,
        customer: saleBuyerDisplayName(sale),
        date: data.paymentDate,
      })
    );

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// ── Satış Kartı: Masraf kalemleri (repeatable) ───────────────────────────────

export async function addSaleExpenseItem(saleId: string, input: SaleExpenseItemValues) {
  try {
    const user = await requireFinans();
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    const parsed = saleExpenseItemSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const d = parsed.data;

    // The masraf kalemi must be a known catalog value for THIS company (dropdown
    // feeds the company's active ones).
    const catalog = await prisma.expenseItemType.findUnique({
      where: { companyId_name: { companyId: user.companyId, name: d.expenseItem } },
    });
    if (!catalog) {
      return { error: "Geçersiz masraf kalemi." };
    }

    const last = await prisma.saleExpenseItem.findFirst({
      where: { saleId },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });

    const created = await prisma.saleExpenseItem.create({
      data: {
        saleId,
        expenseItem: d.expenseItem,
        payer: d.payer,
        amount: d.amountEur,
        sortOrder: (last?.sortOrder ?? -1) + 1,
      },
    });

    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "SALE",
      entityId: saleId,
      entityName: saleAuditLabel(sale),
      metadata: { field: "expenseItemAdded", expenseItemId: created.id },
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function deleteSaleExpenseItem(id: string) {
  try {
    const user = await requireFinans();
    const existing = await prisma.saleExpenseItem.findUnique({
      where: { id },
      include: {
        sale: {
          select: {
            companyId: true,
            id: true,
            contract: { select: { cancelledAt: true } },
          },
        },
      },
    });
    // sale is now an optional relation (a masraf line can be an "Ortak"
    // contract-level line with no saleId). This per-sale delete action only
    // handles daire-tagged lines; contract-level lines are F3's concern.
    if (!existing || existing.sale?.companyId !== user.companyId) {
      return { error: "Masraf kalemi bulunamadı." };
    }
    if (isContractCancelled(existing.sale.contract)) {
      return { error: CONTRACT_CANCELLED_ERROR };
    }

    await prisma.saleExpenseItem.delete({ where: { id } });
    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "SALE",
      entityId: existing.saleId,
      metadata: { field: "expenseItemRemoved", expenseItemId: id },
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// ── Satış Kartı: sale-specific Daire özellikleri checklist ───────────────────

export async function updateSaleApartmentFeatures(
  saleId: string,
  input: SaleApartmentFeaturesValues
) {
  try {
    const user = await requireFinans();
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    const parsed = saleApartmentFeaturesSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    await prisma.sale.update({
      where: { id: saleId },
      data: { apartmentFeatures: parsed.data.features },
    });

    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "SALE",
      entityId: saleId,
      entityName: saleAuditLabel(sale),
      metadata: { field: "apartmentFeatures" },
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

// Slugify a unit number for a filename (keep letters/digits, collapse the rest).
function slugifyUnit(unitNo: string): string {
  const slug = unitNo
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "daire";
}

// Phase 2: fills the company's active contract template with this sale's data,
// stores the result in R2, records a GeneratedContract row + audit log, and
// returns the .docx bytes (base64) for a direct browser download. Regenerating
// is allowed (the dialog warns first) — each call appends a new history row.
export async function generateContract(saleId: string) {
  try {
    const user = await requireFinans();

    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        company: {
          select: {
            name: true,
            address: true,
            contactPhones: true,
            contactEmails: true,
            bankAccounts: {
              select: {
                currency: true,
                bankNameBranch: true,
                bankName: true,
                branchName: true,
                accountName: true,
                bankAddress: true,
                iban: true,
                swift: true,
              },
              orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
            },
          },
        },
        project: true,
        apartment: true,
        agent: true,
        companyAuthority: { select: { name: true } },
        installments: { orderBy: { installmentNo: "asc" } },
        expenseItems: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
        // v2/Faz 2: the {#alicilar} loop + singular joined name read the contract's
        // uniform buyer list (Contract.customers), not the removed SaleCustomer.
        contract: {
          select: {
            cancelledAt: true,
            customers: {
              orderBy: { sortOrder: "asc" },
              select: {
                customerId: true,
                sortOrder: true,
                ownershipPercent: true,
                // Full detail: singular alici_* tags come from the first buyer (v2).
                customer: {
                  select: {
                    name: true,
                    nationality: true,
                    passportNo: true,
                    motherName: true,
                    fatherName: true,
                    address: true,
                    phone: true,
                    email: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!sale || sale.companyId !== user.companyId) {
      return { error: "Satış bulunamadı." };
    }
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };
    // v2: the buyer list must be populated (Faz 1 wraps every sale in a contract).
    // If it's somehow empty we stop rather than silently fall back to the primary.
    if (!sale.contract || sale.contract.customers.length === 0) {
      return { error: "Sözleşmenin alıcı listesi boş — sözleşme oluşturulamadı." };
    }

    // type: "TEKLI" is REQUIRED here — a company may also have an active TOPLU
    // (multi-apartment) template, which must never be picked up by the single-sale
    // flow. This is the only touch to the single-sale path (compat-critical).
    const template = await prisma.contractTemplate.findFirst({
      where: { companyId: user.companyId, type: "TEKLI", isActive: true },
      orderBy: { uploadedAt: "desc" },
    });
    if (!template) {
      return {
        error:
          "Aktif sözleşme şablonu bulunamadı. Firma Kartından bir sözleşme şablonu yükleyin.",
      };
    }

    let templateBytes: Uint8Array;
    try {
      templateBytes = await getFileBytes(template.fileKey);
    } catch {
      return { error: "Sözleşme şablonu dosyası okunamadı." };
    }

    const [featureNameRu, siteFeatureNameRu, storeFeatureNameRu] = await Promise.all([
      getFeatureNameRuMap(user.companyId),
      getSiteFeatureNameRuMap(user.companyId),
      getStoreFeatureNameRuMap(user.companyId),
    ]);

    // Floor plan: fetch + size the apartment's image plan (PDF/missing → skipped
    // with a non-blocking warning; generation always continues).
    const { images: planImages, warnings: planWarnings } = await buildFloorPlanImages([
      { id: sale.apartment.id, planKey: sale.apartment.planKey },
    ]);
    const imagePlanIds = new Set(Object.keys(planImages));

    let filled: Uint8Array;
    try {
      const data = buildContractTemplateData(
        sale,
        { featureNameRu, siteFeatureNameRu, storeFeatureNameRu },
        imagePlanIds
      );
      filled = fillContractTemplate(templateBytes, data, planImages);
    } catch {
      return {
        error:
          "Şablon doldurulurken bir hata oluştu. Şablondaki etiketlerin doğru yazıldığından emin olun.",
      };
    }

    const upload = await uploadFile({
      bytes: filled,
      keyPrefix: `companies/${user.companyId}/generated-contracts/${saleId}`,
      constraints: { maxBytes: MAX_DOCX_SIZE_BYTES, allowedTypes: DOCX_ONLY_TYPES },
    });
    if (!upload.ok) {
      return { error: upload.error };
    }

    const stamp = new Date()
      .toISOString()
      .slice(0, 16)
      .replace(/[-:T]/g, "")
      .replace(/(\d{8})(\d{4})/, "$1-$2");
    const fileName = `sozlesme-${slugifyUnit(sale.apartment.unitNo)}-${stamp}.docx`;

    const generated = await prisma.generatedContract.create({
      data: {
        saleId,
        // Tag with the Sözleşme so the Sözleşme Kartı can list its history by
        // contractId (the sale always has one going forward; null on legacy rows).
        contractId: sale.contractId,
        templateId: template.id,
        fileKey: upload.key,
        fileName,
        generatedByName: user.name,
      },
    });

    // NOTE: intentionally NO revalidatePath here. Calling it inside this action
    // makes Next auto-refetch the Sözleşme Kartı RSC payload the moment the action
    // resolves — which on mobile races with (and interrupts) the .docx download the
    // client kicks off next, producing a "This page couldn't load" flash. The
    // client re-renders the "Sözleşme Geçmişi" via a DELAYED router.refresh() AFTER
    // the download has initiated instead (see generate-contract-button.tsx). The
    // page is force-dynamic, so that refresh gets fresh data without revalidation.

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CONTRACT_GENERATED",
      entityType: "GENERATED_CONTRACT",
      entityId: generated.id,
      entityName: saleAuditLabel(sale),
      metadata: { saleId, templateId: template.id, fileKey: upload.key, fileName },
    });

    return {
      success: true as const,
      fileName,
      fileBase64: Buffer.from(filled).toString("base64"),
      warnings: planWarnings,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
